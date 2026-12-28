import express from 'express';
import os from 'os';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import studentRoutes from './src/routes/student.js';
import adminAuthRoutes from './src/routes/adminAuth.js';
import adminRoutes from './src/routes/admin.js';
import { loadStore, loadEventControl } from './src/store.js';
import { loadQuestions, ensureImported } from './src/questions.js';
import { loadResults } from './src/results.js';

const PORT = parseInt(process.env.PORT || '5001', 10);
const HOST = process.env.HOST || '0.0.0.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const CLIENT_DIST = join(__dirname, '..', 'client', 'dist');
const CLIENT_INDEX = join(CLIENT_DIST, 'index.html');
const hasClientBuild = existsSync(CLIENT_INDEX);

const app = express();
app.use(express.json({ limit: '100kb' }));

// Health check — tells you whether the built client is being served
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: Date.now(), servingClient: hasClientBuild });
});

// API routes first — nothing static should shadow them
app.use('/api', studentRoutes);
app.use('/api/admin', adminAuthRoutes); // login/bootstrap/me (must precede guarded routes)
app.use('/api/admin', adminRoutes);

// Unknown /api path → clean JSON 404
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'not_found' });
});

// Production: serve built client + SPA fallback
if (hasClientBuild) {
  app.use(express.static(CLIENT_DIST, { index: false }));

  // Any GET/HEAD that is not /api → index.html
  // Works in both Express 4 and 5 ('*' wildcard syntax issues avoided)
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api')) return next();
    res.sendFile(CLIENT_INDEX);
  });
}

// Catch-all error handler — logs, doesn't crash the server
app.use((err, req, res, next) => {
  console.error('[hawkins] server error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'server_error' });
});

// Boot: questions.json -> Supabase sync -> store/event/results -> listen
async function boot() {
  loadQuestions();
  await ensureImported();
  await loadStore();
  await loadEventControl();
  await loadResults();

  app.listen(PORT, HOST, () => {
    console.log(`[hawkins] server listening on http://${HOST}:${PORT}`);
    console.log(`[hawkins] local:  http://localhost:${PORT}`);
    if (hasClientBuild) {
      console.log(`[hawkins] serving built client from ${CLIENT_DIST}`);
      console.log(`[hawkins] admin:  http://localhost:${PORT}/admin`);
    } else {
      console.log('[hawkins] no client build (client/dist missing) — API only.');
      console.log('[hawkins] dev mode: run client separately with "npm run dev" in client/ (port 5173).');
    }

    // Print LAN URLs so you can write them on the board
    const nets = os.networkInterfaces();
    const ips = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
      }
    }
    if (ips.length) {
      ips.forEach(ip => {
        console.log(`[hawkins] LAN:    http://${ip}:${PORT}`);
        if (hasClientBuild) console.log(`[hawkins] LAN ad: http://${ip}:${PORT}/admin`);
      });
    } else {
      console.log('[hawkins] no LAN IPv4 found — are you connected to a network?');
    }
  });
}

boot().catch((err) => {
  console.error('[hawkins] failed to start:', err.message || err);
  process.exit(1);
});
