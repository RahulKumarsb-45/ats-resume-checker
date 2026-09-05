// Concept 6: Caching — an expensive-to-compute result (the LLM analysis) is
// stored keyed by a hash of its inputs, and reused if the same resume + job
// description combination is submitted again.
const crypto = require('crypto');
const db = require('../db');
const { safeJsonParse, SafeJsonError } = require('../utils');

function makeCacheKey(resumeText, jobDescription) {
  return crypto
    .createHash('sha256')
    .update(resumeText.trim())
    .update('||')
    .update(jobDescription.trim())
    .digest('hex');
}

function get(cacheKey) {
  const row = db.prepare('SELECT result_json FROM cache WHERE cache_key = ?').get(cacheKey);
  if (!row) return null;

  try {
    return safeJsonParse(row.result_json);
  } catch (err) {
    if (err instanceof SafeJsonError) {
      // Corrupted cache row — treat as a cache miss rather than crashing the
      // job; the caller will recompute and overwrite this row.
      console.error(`Corrupted cache entry for key ${cacheKey}:`, err.message);
      return null;
    }
    throw err;
  }
}

function set(cacheKey, result) {
  db.prepare(
    `INSERT INTO cache (cache_key, result_json) VALUES (?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET result_json = excluded.result_json`
  ).run(cacheKey, JSON.stringify(result));
}

module.exports = { makeCacheKey, get, set };
