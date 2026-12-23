// Vercel Serverless Function entrypoint with safe error diagnostics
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
    res.end(JSON.stringify({
      error: 'Server module failed to load',
      message: loadError.message,
      code: loadError.code || null,
      stack: String(loadError.stack || '').split('\n').slice(0, 8)
    }));
    return;
  }
  try {
    return await appHandler(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({
      error: 'Handler execution error',
      message: err.message,
      stack: String(err.stack || '').split('\n').slice(0, 8)
    }));
  }
};
