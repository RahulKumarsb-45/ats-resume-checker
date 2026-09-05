// Concept 7 (LLM integration): one narrow AI job behind an endpoint —
// "score this resume against this job description" — with input validation
// and a cost log (see db.cost_log, written by the queue after each call).
//
// Pricing below is an approximation for logging/demo purposes only.
// Check https://docs.claude.com for current model names and pricing before
// relying on these numbers for anything real.
const PRICE_PER_MTOK = {
  input: 3.0,
  output: 15.0,
};

const SYSTEM_PROMPT = `You are an ATS (Applicant Tracking System) resume screener.
Given a resume and a job description, evaluate how well the resume matches.
Respond with ONLY a JSON object (no markdown fences, no commentary) in this exact shape:

{
  "score": <integer 0-100, how well the resume matches the job description>,
  "matched_keywords": [<important keywords/skills from the job description that ARE present in the resume>],
  "missing_keywords": [<important keywords/skills from the job description that are MISSING from the resume>],
  "formatting_issues": [<short strings describing anything likely to break an ATS parser, e.g. tables, headers in images, unusual fonts>],
  "suggestions": [<3-6 short, concrete, actionable rewrite suggestions>],
  "summary": <one or two sentence plain-English summary of the fit>
}`;

function validateInputs(resumeText, jobDescription) {
  if (!resumeText || resumeText.trim().length < 50) {
    throw new ValidationError('Resume text is too short or could not be extracted from the PDF');
  }
  if (!jobDescription || jobDescription.trim().length < 20) {
    throw new ValidationError('Job description is too short');
  }
  if (resumeText.length > 20000 || jobDescription.length > 8000) {
    throw new ValidationError('Resume or job description is too long');
  }
}

class ValidationError extends Error {}

// Validates the *shape* of an analysis result (whether it came from the real
// LLM or the mock fallback) before it is ever cached or stored. We never
// trust JSON.parse() output blindly — a model can return malformed,
// incomplete, or subtly wrong JSON.
function validateAnalysisResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new ValidationError('Model output is not a JSON object');
  }

  if (!Number.isInteger(result.score) || result.score < 0 || result.score > 100) {
    throw new ValidationError(`"score" must be an integer 0-100, got: ${JSON.stringify(result.score)}`);
  }

  for (const field of ['matched_keywords', 'missing_keywords', 'formatting_issues', 'suggestions']) {
    if (!Array.isArray(result[field])) {
      throw new ValidationError(`"${field}" must be an array, got: ${typeof result[field]}`);
    }
  }

  if (typeof result.summary !== 'string' || result.summary.trim().length === 0) {
    throw new ValidationError('"summary" must be a non-empty string');
  }

  if (result.suggestions.length < 3 || result.suggestions.length > 6) {
    throw new ValidationError(
      `"suggestions" should contain 3-6 items, got ${result.suggestions.length}`
    );
  }

  return result;
}

function estimateCost(usage) {
  const inputTokens = usage?.input_tokens || 0;
  const outputTokens = usage?.output_tokens || 0;
  const cost =
    (inputTokens / 1_000_000) * PRICE_PER_MTOK.input +
    (outputTokens / 1_000_000) * PRICE_PER_MTOK.output;
  return { inputTokens, outputTokens, cost };
}

function parseModelJson(text) {
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned);
}

// Deterministic, no-API-key fallback so the app is demoable without a paid
// key. Real analysis (ANTHROPIC_API_KEY set) is always preferred.
function mockAnalyze(resumeText, jobDescription) {
  const words = (s) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9+.# ]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3)
    );
  const jdWords = [...words(jobDescription)];
  const resumeWordSet = words(resumeText);
  const matched = jdWords.filter((w) => resumeWordSet.has(w)).slice(0, 15);
  const missing = jdWords.filter((w) => !resumeWordSet.has(w)).slice(0, 10);
  const score = Math.round((matched.length / Math.max(jdWords.length, 1)) * 100);

  return {
    score,
    matched_keywords: matched,
    missing_keywords: missing,
    formatting_issues: ['MOCK MODE: set ANTHROPIC_API_KEY for a real LLM-based review'],
    suggestions: [
      'Set ANTHROPIC_API_KEY in .env to get real, LLM-generated suggestions',
      'This is a simple keyword-overlap fallback, not an actual ATS review',
      'Re-run this analysis once a real API key is configured for accurate advice',
    ],
    summary: `Mock analysis: ${matched.length} of ${jdWords.length} tracked keywords found in the resume.`,
  };
}

async function analyzeResume(resumeText, jobDescription) {
  validateInputs(resumeText, jobDescription);

  if (!process.env.ANTHROPIC_API_KEY) {
    const mockResult = validateAnalysisResult(mockAnalyze(resumeText, jobDescription));
    return { result: mockResult, usage: null };
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5-20250929',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `JOB DESCRIPTION:\n${jobDescription}\n\nRESUME:\n${resumeText}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Anthropic API error ${response.status}: ${text}`);
  }

  const data = await response.json();
  const textBlock = data.content.find((c) => c.type === 'text');

  if (!textBlock || !textBlock.text) {
    throw new ValidationError('Model response contained no text content to parse');
  }

  let parsed;
  try {
    parsed = parseModelJson(textBlock.text);
  } catch (err) {
    throw new ValidationError(`Model did not return valid JSON: ${err.message}`);
  }

  const result = validateAnalysisResult(parsed);

  return { result, usage: data.usage };
}

module.exports = { analyzeResume, estimateCost, ValidationError, validateAnalysisResult };
