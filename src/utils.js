// Small shared helpers used across routes/services.

class SafeJsonError extends Error {}

// Parses JSON that is expected to already be valid (e.g. our own stored
// result_json). If the stored data is somehow malformed, this throws a
// SafeJsonError instead of letting a raw JSON.parse SyntaxError bubble up
// with a confusing message — callers should catch SafeJsonError and return
// a controlled error response instead of crashing.
function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (err) {
    throw new SafeJsonError(`Stored data is not valid JSON: ${err.message}`);
  }
}

// A valid job/report id is a positive integer with no extra characters
// (rejects things like "1abc", "-1", "1.5", "01e2", empty string, etc.)
function isValidId(value) {
  return /^[1-9][0-9]*$/.test(String(value));
}

module.exports = { safeJsonParse, SafeJsonError, isValidId };
