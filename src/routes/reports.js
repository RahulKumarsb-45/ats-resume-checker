const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const pdfReport = require('../services/pdfReport');
const { safeJsonParse, SafeJsonError, isValidId } = require('../utils');

const router = express.Router();

// GET /api/reports -> list this user's past analyses
router.get('/', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, status, resume_filename, created_at, completed_at, result_json
       FROM jobs WHERE user_id = ? ORDER BY id DESC`
    )
    .all(req.user.id);

  const reports = rows.map((r) => {
    let score;
    if (r.result_json) {
      try {
        score = safeJsonParse(r.result_json).score;
      } catch (err) {
        if (!(err instanceof SafeJsonError)) throw err;
        console.error(`Corrupted result_json for job ${r.id}:`, err.message);
        score = undefined;
      }
    }
    return {
      id: r.id,
      status: r.status,
      resumeFilename: r.resume_filename,
      createdAt: r.created_at,
      completedAt: r.completed_at,
      score,
    };
  });

  res.json({ reports });
});

// GET /api/reports/:id/pdf -> download the ATS report as a PDF
router.get('/:id/pdf', requireAuth, (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a positive integer' });
  }

  const job = db
    .prepare('SELECT * FROM jobs WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!job) return res.status(404).json({ error: 'Report not found' });
  if (job.status !== 'done') {
    return res.status(409).json({ error: `Report is not ready yet (status: ${job.status})` });
  }

  let result;
  try {
    result = safeJsonParse(job.result_json);
  } catch (err) {
    if (err instanceof SafeJsonError) {
      console.error(`Corrupted result_json for job ${job.id}:`, err.message);
      return res.status(500).json({ error: 'Stored result for this report is corrupted' });
    }
    throw err;
  }

  pdfReport.streamReport(res, job, result);
});

module.exports = router;
