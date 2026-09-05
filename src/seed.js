require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'password123';

function seed() {
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(DEMO_EMAIL);
  if (!user) {
    const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
    const info = db
      .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)')
      .run(DEMO_EMAIL, hash);
    user = { id: info.lastInsertRowid, email: DEMO_EMAIL };
    console.log(`Created demo user: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  } else {
    console.log('Demo user already exists, skipping.');
  }

  const existingJob = db.prepare('SELECT id FROM jobs WHERE user_id = ?').get(user.id);
  if (existingJob) {
    console.log('Demo report already exists, skipping.');
    return;
  }

  const sampleResult = {
    score: 62,
    matched_keywords: ['node.js', 'rest api', 'sql', 'git', 'docker'],
    missing_keywords: ['kubernetes', 'graphql', 'ci/cd', 'typescript'],
    formatting_issues: ['Resume uses a two-column layout, which some ATS parsers read out of order'],
    suggestions: [
      'Add a "TypeScript" bullet if you have any experience with it — it appears twice in the job description',
      'Mention CI/CD tools by name (e.g. GitHub Actions) instead of just "automated deployments"',
      'Switch to a single-column layout so keyword order is preserved when parsed',
      'Move your most recent, most relevant role to the top of the experience section',
    ],
    summary:
      'Solid backend overlap with the role, but missing a few keywords the job description emphasizes and uses a layout that can confuse ATS parsers.',
  };

  db.prepare(
    `INSERT INTO jobs (user_id, status, resume_filename, job_description, resume_text, result_json, completed_at)
     VALUES (?, 'done', ?, ?, ?, ?, datetime('now'))`
  ).run(
    user.id,
    'demo-resume.pdf',
    'Backend Engineer — Node.js, REST APIs, SQL, Docker, TypeScript, CI/CD pipelines, Kubernetes a plus.',
    'Backend engineer with 3 years experience building REST APIs in Node.js, working with SQL databases, using Git and Docker daily...',
    JSON.stringify(sampleResult)
  );

  console.log('Inserted one sample completed report for the demo user.');
}

seed();
