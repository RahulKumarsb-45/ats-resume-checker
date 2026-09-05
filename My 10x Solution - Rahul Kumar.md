# My 10x Solution — ATS Resume Checker

By Rahul Kumar

## 1. What is the problem you are solving?

Resumes are often rejected by an Applicant Tracking System (ATS) before a
human recruiter ever sees them — filtered out for missing keywords, unusual
formatting, or layout choices that confuse automated parsers. Job seekers
rarely get feedback on *why* an application went nowhere, and manually
comparing a resume against a job description — checking keyword overlap,
guessing at formatting risk, rewriting bullet points — takes about 1–2 hours
per application when done carefully by hand. Most people don't do it, and
apply "blind" instead.

**10x claim:** what takes 1–2 hours of manual comparison and guesswork, this
tool does in under a minute, with a concrete score and specific fixes instead
of a vague feeling that "the resume should probably be better."

## 2. How did you implement your solution?

The system is a small Node.js/Express backend. A logged-in user uploads a
resume PDF and pastes a job description to `POST /api/analyze`. The server
extracts the resume's text, immediately hands the request back with a job
id (status `queued`), and does the actual analysis in a background worker so
the HTTP request itself stays fast. The worker checks a cache first — if the
exact same resume text + job description was analyzed before, it reuses that
result instead of paying for another LLM call. Otherwise it calls the Claude
API with a prompt that asks for a structured JSON verdict: a 0–100 score,
matched and missing keywords, formatting risks, and rewrite suggestions. Each
call's token usage and estimated cost is logged. The client polls
`GET /api/analyze/:id` until the job is done, and can then either read the
JSON result directly or download a formatted PDF report of it.

### Concepts implemented (7 of 7 — no swaps used)

1. **API endpoints** — `/api/auth/*`, `/api/analyze`, `/api/reports/*`, all
   with input validation and correct HTTP status codes (400/401/404/409/422).
2. **Database** — SQLite, persisted to a file on disk; users, jobs, cache,
   and cost-log tables survive a server restart.
3. **Authentication** — JWT-based login; `/api/analyze` and `/api/reports`
   are protected and scoped to the logged-in user.
4. **Background jobs** — the LLM call runs in an in-process worker off the
   request path; the client polls for the result instead of blocking.
5. **Reporting (PDF)** — a completed analysis can be downloaded as a
   formatted PDF report.
6. **Caching** — a SHA-256 hash of (resume text + job description) is used
   as a cache key, so re-submitting the same pair skips the LLM call.
7. **LLM integration** — one narrow job (score this resume against this job
   description) behind an endpoint, with strict JSON-only output and a cost
   log per call.

### How to run it

```bash
npm install
cp .env.example .env        # then set JWT_SECRET (and optionally ANTHROPIC_API_KEY)
npm run seed                # creates a demo user + one sample report
npm start                   # http://localhost:3000
```

Demo login: `demo@example.com` / `password123`. Full API reference and a
5-minute demo walkthrough are in `README.md`.
