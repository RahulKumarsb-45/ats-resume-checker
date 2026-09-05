# ATS Resume Checker

Upload a resume (PDF) + a job description, get back an ATS compatibility
score, matched/missing keywords, formatting issues, and concrete rewrite
suggestions — as JSON immediately, and as a downloadable PDF report.

**10x claim:** Manually researching what a job posting's ATS is likely
looking for and tailoring a resume by hand takes roughly 1–2 hours per
application. This tool produces a scored, actionable report in under a
minute.

**Non-goal:** This does not rewrite or auto-edit your resume for you, and it
does not guess at which specific ATS software a company uses — it estimates
generic ATS-style keyword/formatting risk.

## Concepts implemented (7 of 7 — no swaps needed)

| # | Concept | Where it lives in the code |
|---|---------|------------------------------|
| 1 | API endpoints | `src/routes/*.js` — auth, analyze, reports, all with status codes + validation |
| 2 | Database | `src/db.js` — SQLite file (`data/app.db`), survives restarts |
| 3 | Authentication | `src/middleware/auth.js`, `src/routes/auth.js` — JWT, protected routes |
| 4 | Background jobs | `src/services/queue.js` — analysis runs off the request path, client polls |
| 5 | Reporting (PDF) | `src/services/pdfReport.js`, `GET /api/reports/:id/pdf` |
| 6 | Caching | `src/services/cache.js` — identical resume+JD hash reuses the prior result |
| 7 | LLM integration | `src/services/llm.js` — score + suggestions, with a cost log in `cost_log` table |

## Tech stack

Node.js, Express, SQLite (`better-sqlite3`), JWT (`jsonwebtoken`), `pdfjs-dist`
(resume text extraction), `pdfkit` (PDF report generation), Claude API
(`ANTHROPIC_API_KEY`) for the LLM analysis.

Everything runs locally for $0. No credit card required — if you don't set an
`ANTHROPIC_API_KEY`, the app falls back to a deterministic keyword-overlap
mock analyzer so the whole flow is still demoable.

## How to run it

```bash
npm install
cp .env.example .env
# open .env and set JWT_SECRET to any random string
# (optional) set ANTHROPIC_API_KEY for real LLM analysis instead of mock mode
npm run seed     # creates a demo user + one sample completed report
npm start        # starts on http://localhost:3000
```

Demo login (created by `npm run seed`):
- email: `demo@example.com`
- password: `password123`

## 5-minute demo path

1. `npm install && cp .env.example .env` (set `JWT_SECRET`), `npm run seed`, `npm start`.
2. `POST /api/auth/login` with the demo credentials above → copy the `token`.
3. `GET /api/reports` with `Authorization: Bearer <token>` → see the one
   seeded report already sitting there (score `62`) — note its `id` from the
   response, it will not always be `1` (e.g. if you've run the app before).
4. `GET /api/reports/<id>/pdf` with the same header, using the id from step 3,
   → downloads a real PDF report. Open it.
5. To see the live flow instead of the seeded data: `POST /api/analyze`
   (multipart form, fields `resume` = a PDF file, `jobDescription` = text) →
   get back a `jobId` immediately → `GET /api/analyze/:jobId` a couple of
   seconds later to see the completed score.

## API reference

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | – | `{email, password}` → token |
| POST | `/api/auth/login` | – | `{email, password}` → token |
| POST | `/api/analyze` | Bearer | multipart: `resume` (PDF), `jobDescription` (text) → `{jobId, status}` |
| GET | `/api/analyze/:id` | Bearer | poll job status/result |
| GET | `/api/reports` | Bearer | list your past reports |
| GET | `/api/reports/:id/pdf` | Bearer | download a completed report as PDF |
| GET | `/api/health` | – | health check |

## Future ideas (not built — out of scope for this capstone)

- Auto-generate a rewritten resume draft, not just suggestions
- Browser extension to run this against a job posting you're currently viewing
- Support for `.docx` resumes, not just PDF
- Multi-page/version comparison ("which of my 3 resume versions fits best?")

## Notes

- Anthropic model names, pricing, and API details change over time — the
  model string and per-token pricing in `src/services/llm.js` are current as
  of when this was written; check https://docs.claude.com before relying on
  them for anything beyond a demo cost estimate.
- The background job queue is a small in-process poller — fine for a $0,
  single-instance deployment. Swap it for a real queue (e.g. BullMQ + Redis)
  if this ever needs to run with multiple workers.
