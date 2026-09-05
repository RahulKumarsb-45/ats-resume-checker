// Concept 1: API endpoints — real HTTP API with status codes + validation.
const express = require('express');
const multer = require('multer');
const { extractText } = require('../services/pdfExtract');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const queue = require('../services/queue');
const { safeJsonParse, SafeJsonError, isValidId } = require('../utils');

// PDF files start with this byte sequence ("%PDF-"). Checking it catches a
// renamed .txt/.exe/etc. file that merely claims to be application/pdf via
// its MIME type or filename, which multer's fileFilter alone cannot catch.
const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');

function hasPdfMagicHeader(buffer) {
  return buffer.length >= PDF_MAGIC.length && buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
}

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('Only PDF resumes are accepted'));
    }
    cb(null, true);
  },
});

// POST /api/analyze  (multipart/form-data: resume=<file>, jobDescription=<text>)
router.post('/', requireAuth, upload.single('resume'), async (req, res) => {
  const { jobDescription } = req.body || {};

  if (!req.file) {
    return res.status(400).json({ error: 'resume PDF file is required (field name: resume)' });
  }
  if (!hasPdfMagicHeader(req.file.buffer)) {
    return res.status(400).json({ error: 'File is not a valid PDF (failed magic-header check)' });
  }
  if (!jobDescription || jobDescription.trim().length < 20) {
    return res.status(400).json({ error: 'jobDescription is required and must be meaningful' });
  }

  let resumeText;
  try {
    resumeText = await extractText(req.file.buffer);
  } catch (err) {
    return res.status(400).json({ error: 'Could not read text from that PDF' });
  }

  if (!resumeText || resumeText.trim().length < 50) {
    return res
      .status(422)
      .json({ error: 'Resume PDF has too little extractable text (is it a scanned image?)' });
  }

  const info = db
    .prepare(
      `INSERT INTO jobs (user_id, status, resume_filename, job_description, resume_text)
       VALUES (?, 'queued', ?, ?, ?)`
    )
    .run(req.user.id, req.file.originalname, jobDescription.trim(), resumeText);

  queue.enqueue();

  return res.status(202).json({ jobId: info.lastInsertRowid, status: 'queued' });
});

// GET /api/analyze/:id  -> poll job status / result
router.get('/:id', requireAuth, (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a positive integer' });
  }

  const job = db
    .prepare('SELECT * FROM jobs WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!job) return res.status(404).json({ error: 'Job not found' });

  let result;
  try {
    result = job.result_json ? safeJsonParse(job.result_json) : undefined;
  } catch (err) {
    if (err instanceof SafeJsonError) {
      console.error(`Corrupted result_json for job ${job.id}:`, err.message);
      return res.status(500).json({ error: 'Stored result for this job is corrupted' });
    }
    throw err;
  }

  return res.json({
    id: job.id,
    status: job.status,
    createdAt: job.created_at,
    completedAt: job.completed_at,
    error: job.error || undefined,
    result,
  });
});

module.exports = router;
