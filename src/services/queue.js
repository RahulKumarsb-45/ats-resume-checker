// Concept 4: Background jobs — the slow part (PDF parsing already happened,
// but the LLM call can take several seconds) runs off the request/response
// cycle. The client gets a jobId immediately and polls for the result.
//
// This is a small in-process queue, which is honest about being a $0/local
// solution. Swap it for BullMQ + Redis if you ever need multiple workers.
const db = require('../db');
const cache = require('./cache');
const llm = require('./llm');

const POLL_INTERVAL_MS = 1000;
let timer = null;
// Guards against two ticks overlapping if a single job takes longer than
// POLL_INTERVAL_MS to process (e.g. a slow LLM call).
let processing = false;

function enqueue() {
  // Jobs are already written to the DB with status='queued' by the route
  // handler; this just makes sure the worker loop is running.
  start();
}

// If the process crashed or was restarted while a job was mid-flight, that
// job is stuck in 'processing' forever (nothing is actually working on it
// anymore). Put any such jobs back to 'queued' so the worker retries them.
function recoverStuckJobs() {
  const info = db.prepare("UPDATE jobs SET status = 'queued' WHERE status = 'processing'").run();
  if (info.changes > 0) {
    console.log(`Recovered ${info.changes} job(s) stuck in 'processing' back to 'queued'.`);
  }
  return info.changes;
}

async function processNextJob() {
  if (processing) return; // previous tick's job is still running, skip this tick
  processing = true;

  try {
    await runOneJob();
  } finally {
    processing = false;
  }
}

async function runOneJob() {
  const job = db.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1").get();
  if (!job) return;

  db.prepare("UPDATE jobs SET status = 'processing' WHERE id = ?").run(job.id);

  try {
    const cacheKey = cache.makeCacheKey(job.resume_text, job.job_description);
    let result = cache.get(cacheKey);
    let cacheHit = !!result;
    let usage = null;

    if (!result) {
      const out = await llm.analyzeResume(job.resume_text, job.job_description);
      result = out.result;
      usage = out.usage;
      cache.set(cacheKey, result);
    }

    const { inputTokens, outputTokens, cost } = llm.estimateCost(usage || {});
    db.prepare(
      `INSERT INTO cost_log (job_id, cache_hit, input_tokens, output_tokens, estimated_cost_usd)
       VALUES (?, ?, ?, ?, ?)`
    ).run(job.id, cacheHit ? 1 : 0, inputTokens, outputTokens, cost);

    db.prepare(
      `UPDATE jobs SET status = 'done', cache_key = ?, result_json = ?, completed_at = datetime('now')
       WHERE id = ?`
    ).run(cacheKey, JSON.stringify(result), job.id);
  } catch (err) {
    db.prepare(
      `UPDATE jobs SET status = 'failed', error = ?, completed_at = datetime('now') WHERE id = ?`
    ).run(String(err.message || err), job.id);
  }
}

function start() {
  if (timer) return; // already running — never start a second overlapping timer
  timer = setInterval(() => {
    processNextJob().catch((err) => console.error('Queue error:', err));
  }, POLL_INTERVAL_MS);
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { enqueue, start, stop, recoverStuckJobs };
