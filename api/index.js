// Vercel Serverless Function entrypoint with sanitized error responses
let appHandler = null;
let loadError = null;

try {
  appHandler = require('../server.js');
} catch (err) {
  loadError = err;
  console.error('Failed to load ../server.js:', err);
}

module.exports = async (req, res) => {
  if (loadError) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify({ error: 'Service temporarily unavailable.' }));
    return;
  }
  try {
    return await appHandler(req, res);
  } catch (err) {
    console.error('Handler execution error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
    }
  }
};
