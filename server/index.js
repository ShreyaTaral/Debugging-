import express from 'express';
import studentRoutes from './src/routes/student.js';
import adminRoutes from './src/routes/admin.js';
import { loadStore } from './src/store.js';
import { loadQuestions } from './src/questions.js';

import { loadResults } from './src/results.js';

const PORT = parseInt(process.env.PORT || '5001', 10);
const HOST = process.env.HOST || '0.0.0.0';

// Load data files into memory at startup
loadQuestions();
loadStore();
loadResults();

const app = express();
app.use(express.json({ limit: '100kb' }));

// Health check — visit http://localhost:5001/api/health in a browser
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: Date.now() });
});

// Student routes: /api/join, /api/state, /api/begin, /api/submit
app.use('/api', studentRoutes);

// Admin routes: /api/admin/overview, /api/admin/reset
app.use('/api/admin', adminRoutes);

// Unknown /api path → clean JSON 404
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'not_found' });
});

// Catch-all error handler — logs, doesn't crash the server
app.use((err, req, res, next) => {
  console.error('[hawkins] server error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'server_error' });
});

app.listen(PORT, HOST, () => {
  console.log(`[hawkins] server listening on http://${HOST}:${PORT}`);
  console.log(`[hawkins] local:  http://localhost:${PORT}/api/health`);
  console.log(`[hawkins] LAN:    http://<your-ip>:${PORT}/api/health`);
});