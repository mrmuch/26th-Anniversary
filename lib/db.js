/**
 * Optional Neon Postgres persistence adapter for Vercel serverless deployments.
 * Automatically activates whenever DATABASE_URL / POSTGRES_URL / NEON_DATABASE_URL is set.
 * Falls back cleanly to local JSON + uploads/ disk when no database URL is configured.
 */

const { neon } = require('@neondatabase/serverless');

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ''
  ).trim();
}

function getDetectedEnvKeys() {
  return ['DATABASE_URL', 'POSTGRES_URL', 'POSTGRES_URL_NON_POOLING', 'NEON_DATABASE_URL', 'POSTGRES_PRISMA_URL']
    .filter((k) => Boolean(process.env[k]));
}

let sqlClient = null;
let schemaReady = false;

function getSql() {
  const url = getDatabaseUrl();
  if (!url) return null;
  if (!sqlClient) sqlClient = neon(url);
  return sqlClient;
}

function isDbEnabled() {
  return Boolean(getDatabaseUrl());
}

async function ensureSchema() {
  const sql = getSql();
  if (!sql || schemaReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS anniversary_state (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS anniversary_media (
      path TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  schemaReady = true;
}

async function loadStateFromDb() {
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  const rows = await sql`SELECT data FROM anniversary_state WHERE id = 'main' LIMIT 1`;
  return rows?.[0]?.data || null;
}

async function saveStateToDb(stateObj) {
  const sql = getSql();
  if (!sql) return false;
  await ensureSchema();
  const payload = JSON.stringify(stateObj);
  await sql`
    INSERT INTO anniversary_state (id, data, updated_at)
    VALUES ('main', ${payload}::jsonb, NOW())
    ON CONFLICT (id)
    DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
  `;
  return true;
}

async function saveMediaToDb({ mediaPath, contentType, buffer }) {
  const sql = getSql();
  if (!sql) return false;
  await ensureSchema();
  const b64 = buffer.toString('base64');
  await sql`
    INSERT INTO anniversary_media (path, content_type, size, data_base64, created_at)
    VALUES (${mediaPath}, ${contentType}, ${buffer.length}, ${b64}, NOW())
    ON CONFLICT (path)
    DO UPDATE SET content_type = EXCLUDED.content_type, size = EXCLUDED.size, data_base64 = EXCLUDED.data_base64, created_at = NOW()
  `;
  return true;
}

async function loadMediaFromDb(mediaPath) {
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  const rows = await sql`
    SELECT content_type, size, data_base64
    FROM anniversary_media
    WHERE path = ${mediaPath}
    LIMIT 1
  `;
  if (!rows?.[0]) return null;
  return {
    contentType: rows[0].content_type,
    size: rows[0].size,
    buffer: Buffer.from(rows[0].data_base64, 'base64')
  };
}

async function countMediaInDb() {
  const sql = getSql();
  if (!sql) return 0;
  await ensureSchema();
  const rows = await sql`SELECT COUNT(*)::int AS cnt FROM anniversary_media`;
  return rows?.[0]?.cnt || 0;
}

module.exports = {
  isDbEnabled,
  getDetectedEnvKeys,
  ensureSchema,
  loadStateFromDb,
  saveStateToDb,
  saveMediaToDb,
  loadMediaFromDb,
  countMediaInDb
};
