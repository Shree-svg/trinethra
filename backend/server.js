const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
require('dotenv').config();
const analyzeRouter = require('./analyzeRoute');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5001;
// Local tool by default: bind loopback so the unauthenticated LLM endpoint is
// not reachable from the LAN/internet. Set HOST=0.0.0.0 only behind a
// reverse proxy / with API_KEY set (the Dockerfile does this explicitly).
const HOST = process.env.HOST || '127.0.0.1';
const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434';

// CORS: only the local frontend origins by default (was: any origin, so any
// website a visitor opened could drive this backend from their browser).
const allowedOrigins = (process.env.CORS_ORIGINS ||
  'http://localhost:3000,http://127.0.0.1:3000,http://localhost:4114,http://127.0.0.1:4114')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    // Non-browser clients send no Origin; CORS is not auth, so allow those
    // through to the API-key / loopback / rate-limit controls below.
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
}));

// Basic security headers (no extra dependency).
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  next();
});

// Cap body size (transcripts are text; default was already 100kb, be explicit).
app.use(express.json({ limit: '64kb' }));

// Optional shared-secret auth: if API_KEY is set, /api requires it.
// Required before exposing HOST beyond loopback.
if (process.env.API_KEY) {
  const expected = Buffer.from(process.env.API_KEY);
  app.use('/api', (req, res, next) => {
    const given = Buffer.from(req.get('x-api-key') || '');
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return next();
    return res.status(401).json({ error: 'Unauthorized' });
  });
} else if (HOST !== '127.0.0.1' && HOST !== 'localhost') {
  console.warn('WARNING: HOST is not loopback and API_KEY is unset - /api/analyze is unauthenticated.');
}

// In-memory rate limit for the expensive LLM endpoint (per IP).
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE || 10);
const hits = new Map();
app.use('/api/analyze', (req, res, next) => {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (hits.get(req.ip) || []).filter((t) => t > windowStart);
  if (list.length >= RATE_LIMIT) {
    return res.status(429).json({ error: 'Too many requests, please retry in a minute.' });
  }
  list.push(now);
  hits.set(req.ip, list);
  if (hits.size > 1000) { // bound memory
    for (const [ip, ts] of hits) if (!ts.some((t) => t > windowStart)) hits.delete(ip);
  }
  return next();
});

// Make OLLAMA_HOST available to routes via locals
app.use((req, res, next) => { req.ollamaHost = OLLAMA_HOST; next(); });

// Routes
app.use('/api', analyzeRouter);

// GET route at /
app.get('/', (req, res) => {
  res.json({ message: "Trinethra API is running" });
});

// JSON body-parse errors etc.: generic message, no stack/details leak.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err && err.type === 'entity.too.large' ? 413 : 400;
  res.status(status).json({ error: status === 413 ? 'Request body too large.' : 'Bad request.' });
});

// Start the server
if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Server is running on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
