const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/firestore.rules',
  '/firebase-blueprint.json',
  '/security_spec.md',
  '/eslint.config.mjs',
  '/.env',
  '/.env.example'
]);

app.use((req, res, next) => {
  if (BLOCKED_FILES.has(req.path)) {
    return res.status(404).end();
  }
  next();
});

app.use(express.static(__dirname));

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ZEEMBA server listening on http://0.0.0.0:${PORT}`);
});
