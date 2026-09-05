require('dotenv').config();
const { validateConfig } = require('./config');

// Fail fast on missing/insecure configuration rather than silently running
// authentication with an invalid JWT_SECRET.
validateConfig();

const express = require('express');
const cors = require('cors');

const db = require('./db');
const authRoutes = require('./routes/auth');
const analyzeRoutes = require('./routes/analyze');
const reportRoutes = require('./routes/reports');
const queue = require('./services/queue');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api/reports', reportRoutes);

// Multer/general error handler (keeps error responses consistent JSON, not HTML)
app.use((err, req, res, next) => {
  console.error(err);
  const isClientError = err.name === 'MulterError' || /only pdf/i.test(err.message || '');
  const status = err.status || (isClientError ? 400 : 500);
  res.status(status).json({ error: err.message || 'Internal server error' });
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Any job that was mid-flight ("processing") when the process last stopped
// (crash or restart) is not actually being worked on anymore — put it back
// in the queue so it gets retried instead of hanging forever.
queue.recoverStuckJobs();
queue.start();

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`ATS Resume Checker running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  queue.stop();
  server.close((err) => {
    if (err) {
      console.error('Error while closing HTTP server:', err);
    }
    try {
      db.close();
    } catch (err2) {
      console.error('Error while closing database:', err2);
    }
    process.exit(err ? 1 : 0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
