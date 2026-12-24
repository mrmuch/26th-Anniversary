/**
 * Subisu 26th Anniversary Celebration — Zero-Dependency Full-Stack Server
 * Runs on Node.js 18+ with no external npm packages required.
 *
 * Features:
 *  - Public Virtual Audience Portal (no login required, SSE live updates)
 *  - Admin Studio (scrypt auth, HttpOnly cookie, CSRF header check)
 *  - Full Active/Inactive visibility filtering enforced server-side
 *  - Draft / Published workflow for Award Nominees & Winners
 *  - Real image upload saved to ./uploads/
 *  - Live Stage Spotlight (/stage.html) synced via SSE
 *  - CSV & JSON export/import and Excel re-seeding
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const db = require('./lib/db');

const PORT = Number(process.env.PORT || 3026);
const IS_VERCEL = Boolean(process.env.VERCEL);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const STORAGE_ROOT = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : (IS_VERCEL ? path.join(os.tmpdir(), 'subisu-anniversary') : ROOT);
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(STORAGE_ROOT, 'data');
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(STORAGE_ROOT, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const SEED_TEMPLATE_PATH = path.join(ROOT, 'data', 'seed-template.json');

const UPLOAD_FOLDERS = {
  'executives-photo': 'executives/photos',
  'executives-video': 'executives/videos',
  'nominee-photo': 'awards/nominees',
  'winner-photo': 'awards/winners',
  'service-photo': 'service-awardees',
  general: 'general'
};

function safeEnsureDir(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    return true;
  } catch (err) {
    console.error('Could not create dir:', dirPath, err.message);
    return false;
  }
}

safeEnsureDir(DATA_DIR);
safeEnsureDir(UPLOADS_DIR);
for (const sub of Object.values(UPLOAD_FOLDERS)) {
  safeEnsureDir(path.join(UPLOADS_DIR, sub));
}

let store;
let initError = null;
try {
  if (fs.existsSync(STORE_PATH)) {
    store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
  } else if (fs.existsSync(SEED_TEMPLATE_PATH)) {
    const template = JSON.parse(fs.readFileSync(SEED_TEMPLATE_PATH, 'utf-8'));
    const initialPass = process.env.SUBISU_ADMIN_PASSWORD || 'Subisu@26';
    template.admin = {
      username: process.env.SUBISU_ADMIN_USERNAME || 'admin',
      passwordHash: hashPassword(initialPass),
      sessions: {}
    };
    try {
      fs.writeFileSync(STORE_PATH, JSON.stringify(template, null, 2), 'utf-8');
      console.log(`Initialized ${STORE_PATH} from seed-template.json`);
    } catch (writeErr) {
      console.error('Warning: running in-memory (cannot write store):', writeErr.message);
    }
    store = template;
  } else {
    throw new Error('Neither store.json nor seed-template.json found.');
  }
} catch (err) {
  initError = err.message;
  console.error('Store initialization error:', err);
  store = {
    meta: { appName: 'Subisu 26th Anniversary Celebration', organization: 'Subisu Limited', eventStatus: 'upcoming', tributeBanner: { active: false } },
    sections: {},
    liveStream: { active: true, isLive: false },
    stageSpotlight: { active: false, type: 'idle' },
    reactions: { clap: 0, heart: 0, trophy: 0, sparkle: 0, party: 0 },
    executives: [], awardCategories: [], serviceGroups: [], serviceAwardees: [], itinerary: [], wishes: [], feedback: [],
    authConfig: { googleClientId: '', requireGoogleAuth: true, allowedDomain: '', sessionSecret: '' },
    admin: { username: 'admin', passwordHash: hashPassword(process.env.SUBISU_ADMIN_PASSWORD || 'Subisu@26'), sessions: {} }
  };
}

// Ensure all expected keys exist
store.admin = store.admin || { username: 'admin', passwordHash: '', sessions: {} };
store.admin.sessions = store.admin.sessions || {};
store.reactions = store.reactions || { clap: 0, heart: 0, trophy: 0, sparkle: 0, party: 0 };
store.wishes = store.wishes || [];
store.feedback = store.feedback || [];
store.executives = store.executives || [];
store.awardCategories = store.awardCategories || [];
store.serviceGroups = store.serviceGroups || [];
store.serviceAwardees = store.serviceAwardees || [];
store.itinerary = store.itinerary || [];
store.authConfig = store.authConfig || { googleClientId: '', requireGoogleAuth: true, allowedDomain: '', sessionSecret: '' };
if (store.authConfig.requireGoogleAuth === undefined) store.authConfig.requireGoogleAuth = true;

let saveTimer = null;
async function syncStoreFromDb() {
  if (!db.isDbEnabled()) return;
  const dbState = await db.loadStateFromDb();
  if (dbState && typeof dbState === 'object') {
    store = dbState;
  } else {
    store.admin = store.admin || {
      username: process.env.SUBISU_ADMIN_USERNAME || 'admin',
      passwordHash: hashPassword(process.env.SUBISU_ADMIN_PASSWORD || 'Subisu@26'),
      sessions: {}
    };
    await db.saveStateToDb(store);
    console.log('Seeded Neon Postgres anniversary_state table.');
  }
  store.admin = store.admin || { username: 'admin', passwordHash: '', sessions: {} };
  store.admin.sessions = store.admin.sessions || {};
  store.reactions = store.reactions || { clap: 0, heart: 0, trophy: 0, sparkle: 0, party: 0 };
  store.wishes = store.wishes || [];
  store.feedback = store.feedback || [];
  store.executives = store.executives || [];
  store.awardCategories = store.awardCategories || [];
  store.serviceGroups = store.serviceGroups || [];
  store.serviceAwardees = store.serviceAwardees || [];
  store.itinerary = store.itinerary || [];
  store.authConfig = store.authConfig || { googleClientId: '', requireGoogleAuth: true, allowedDomain: '', sessionSecret: '' };
  if (store.authConfig.requireGoogleAuth === undefined) store.authConfig.requireGoogleAuth = true;
}

async function persistStore(immediate = false) {
  store.meta.updatedAt = new Date().toISOString();
  if (db.isDbEnabled()) {
    await db.saveStateToDb(store);
    return;
  }
  const writeNow = () => {
    safeEnsureDir(DATA_DIR);
    const tmp = STORE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  };
  if (immediate || IS_VERCEL) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try { writeNow(); } catch (err) { console.error('Failed to persist store:', err); }
    return;
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeNow();
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }, 80);
}

// SSE connected clients
const sseClients = new Set();

function broadcast(event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function broadcastStateUpdate() {
  broadcast('state_update', {
    updatedAt: store.meta.updatedAt,
    viewerCount: getViewerCount()
  });
}

function getViewerCount() {
  return sseClients.size + Number(store.liveStream?.currentViewerBoost || 0);
}

// Periodic keep-alive & viewer count sync (disabled on serverless Vercel)
if (!IS_VERCEL) {
  setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
}

// Password verification (matches seed_from_excel.py scrypt format)
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const dk = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${dk.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(String(password), salt, expected.length, { N: 16384, r: 8, p: 1 });
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function getSessionToken(req) {
  const cookies = parseCookies(req);
  if (cookies.subisu_admin) return cookies.subisu_admin;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

function isAuthenticated(req) {
  const token = getSessionToken(req);
  if (!token) return false;
  const session = store.admin.sessions[token];
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    delete store.admin.sessions[token];
    persistStore();
    return false;
  }
  return true;
}

function requireAdmin(req, res, checkCsrf = true) {
  if (!isAuthenticated(req)) {
    sendJson(res, 401, { error: 'Unauthorized. Please log in.' });
    return false;
  }
  if (checkCsrf && req.method !== 'GET' && req.method !== 'HEAD') {
    const hdr = req.headers['x-requested-with'];
    if (hdr !== 'SubisuAdmin') {
      sendJson(res, 403, { error: 'Invalid request origin header.' });
      return false;
    }
  }
  return true;
}

// ==================== GOOGLE SIGN-IN FOR FEEDBACK ====================
let googleCertsCache = { keys: [], expiresAt: 0 };

function getGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || store.authConfig?.googleClientId || '').trim();
}

function getGoogleAllowedDomain() {
  return String(process.env.GOOGLE_ALLOWED_DOMAIN || store.authConfig?.allowedDomain || '').trim().toLowerCase().replace(/^@/, '');
}

function isFeedbackGoogleAuthRequired() {
  if (process.env.REQUIRE_GOOGLE_AUTH_FOR_FEEDBACK === 'false') return false;
  if (process.env.REQUIRE_GOOGLE_AUTH_FOR_FEEDBACK === 'true') return true;
  return store.authConfig?.requireGoogleAuth !== false;
}

async function getFeedbackSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!store.authConfig) store.authConfig = { googleClientId: '', requireGoogleAuth: true, allowedDomain: '', sessionSecret: '' };
  if (!store.authConfig.sessionSecret) {
    store.authConfig.sessionSecret = crypto.randomBytes(32).toString('hex');
    await persistStore(true);
  }
  return store.authConfig.sessionSecret;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

async function signGoogleUserCookie(userPayload) {
  const secret = await getFeedbackSessionSecret();
  const data = base64UrlEncode(JSON.stringify(userPayload));
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${data}.${sig}`;
}

function getGoogleUserFromRequest(req) {
  const cookies = parseCookies(req);
  const raw = cookies.subisu_guser;
  if (!raw) return null;
  const secret = process.env.SESSION_SECRET || store.authConfig?.sessionSecret;
  if (!secret) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const data = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(data).toString('utf-8'));
    if (!payload || !payload.email || Date.now() > Number(payload.exp || 0)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function fetchGooglePublicKeys() {
  if (googleCertsCache.keys.length && Date.now() < googleCertsCache.expiresAt) {
    return googleCertsCache.keys;
  }
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!resp.ok) throw new Error('Could not reach Google token verification keys.');
  const data = await resp.json();
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(300, Math.min(86400, Number(maxAgeMatch[1]))) * 1000 : 3600 * 1000;
  googleCertsCache = {
    keys: Array.isArray(data.keys) ? data.keys : [],
    expiresAt: Date.now() + ttlMs
  };
  return googleCertsCache.keys;
}

async function verifyGoogleIdToken(idToken, expectedClientId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed Google credential token.');
  const [headerB64, payloadB64, sigB64] = parts;
  let header, payload;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8'));
  } catch {
    throw new Error('Unable to parse Google credential token.');
  }
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Google token signing algorithm.');
  }
  const keys = await fetchGooglePublicKeys();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    googleCertsCache.expiresAt = 0; // force refresh on next attempt
    throw new Error('Google signing key not recognized. Please try signing in again.');
  }
  const pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    pubKey,
    base64UrlDecode(sigB64)
  );
  if (!verified) throw new Error('Google token signature verification failed.');

  const validIss = payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com';
  if (!validIss) throw new Error('Invalid Google token issuer.');
  if (payload.aud !== expectedClientId) throw new Error('Google token audience does not match this app.');
  if (Number(payload.exp || 0) * 1000 < Date.now() - 30000) throw new Error('Google sign-in session expired. Please try again.');
  if (!payload.email || payload.email_verified !== true) throw new Error('Your Google account email must be verified.');

  const allowedDomain = getGoogleAllowedDomain();
  if (allowedDomain) {
    const emailDomain = String(payload.email).split('@')[1]?.toLowerCase() || '';
    const hd = String(payload.hd || '').toLowerCase();
    if (emailDomain !== allowedDomain && hd !== allowedDomain) {
      throw new Error(`Please sign in with your @${allowedDomain} Google account.`);
    }
  }

  return {
    sub: String(payload.sub || ''),
    email: String(payload.email).toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0]).slice(0, 100),
    picture: sanitizeUrl(payload.picture || '')
  };
}

function getFeedbackAuthPublicConfig() {
  return {
    enabled: Boolean(getGoogleClientId()),
    clientId: getGoogleClientId(),
    requireGoogleAuth: isFeedbackGoogleAuthRequired(),
    allowedDomain: getGoogleAllowedDomain()
  };
}

function findUserFeedback(googleUser) {
  if (!googleUser) return null;
  return (store.feedback || []).find(
    (f) => (googleUser.sub && f.googleSub === googleUser.sub) || (googleUser.email && String(f.email || '').toLowerCase() === googleUser.email)
  ) || null;
}

function cookieSecurityAttr(req) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  return IS_VERCEL || proto === 'https' ? '; Secure' : '';
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(text);
}

function readJsonBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return s;
  } catch {
    return '';
  }
  return '';
}

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function getFeedbackSummary() {
  const list = store.feedback || [];
  if (!list.length) {
    return {
      count: 0,
      avgOverall: 0,
      avgStream: 0,
      avgProgram: 0,
      avgAwards: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    };
  }
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sumO = 0, sumS = 0, cntS = 0, sumP = 0, cntP = 0, sumA = 0, cntA = 0;
  for (const f of list) {
    const r = Math.min(5, Math.max(1, Math.round(Number(f.rating) || 0)));
    if (r >= 1 && r <= 5) {
      dist[r]++;
      sumO += r;
    }
    if (f.streamRating) { sumS += Number(f.streamRating); cntS++; }
    if (f.programRating) { sumP += Number(f.programRating); cntP++; }
    if (f.awardsRating) { sumA += Number(f.awardsRating); cntA++; }
  }
  return {
    count: list.length,
    avgOverall: Number((sumO / list.length).toFixed(2)),
    avgStream: cntS ? Number((sumS / cntS).toFixed(2)) : 0,
    avgProgram: cntP ? Number((sumP / cntP).toFixed(2)) : 0,
    avgAwards: cntA ? Number((sumA / cntA).toFixed(2)) : 0,
    distribution: dist
  };
}

// Build strictly filtered public view (respects EVERY active & published flag)
function buildPublicState() {
  const secs = store.sections || {};
  const isSecActive = (key) => secs[key]?.active !== false;

  const executives = isSecActive('executives')
    ? store.executives
        .filter((e) => e.active !== false)
        .sort((a, b) => (a.order || 99) - (b.order || 99))
        .map((e) => ({
          ...e,
          videoUrl: e.videoActive !== false ? (e.videoUrl || '') : '',
          videoActive: e.videoActive !== false && Boolean(e.videoUrl)
        }))
    : [];

  const awardCategories = isSecActive('awards')
    ? store.awardCategories
        .filter((c) => c.active !== false)
        .sort((a, b) => (a.order || 99) - (b.order || 99))
        .map((c) => ({
          id: c.id,
          order: c.order,
          name: c.name,
          department: c.department,
          amount: c.amount,
          currency: c.currency || 'NPR',
          tier: c.tier || 'excellence',
          presenter: c.presenter || '',
          scheduleTime: c.scheduleTime || '',
          description: c.description || '',
          frameStyle: c.frameStyle || 'royal-blue',
          nomineesPublished: Boolean(c.nomineesPublished && isSecActive('nominees')),
          winnerPublished: Boolean(c.winnerPublished && isSecActive('winners')),
          nominees:
            c.nomineesPublished && isSecActive('nominees')
              ? (c.nominees || []).filter((n) => n.active !== false)
              : [],
          winner:
            c.winnerPublished && isSecActive('winners') && c.winner && c.winner.active !== false
              ? c.winner
              : null
        }))
        .filter((c) => Boolean(c.winner || (c.nomineesPublished && c.nominees.length > 0)))
    : [];

  const serviceGroups = isSecActive('serviceAwards')
    ? store.serviceGroups.filter((g) => g.active !== false)
    : [];
  const activeGroupYears = new Set(serviceGroups.map((g) => Number(g.years)));
  const serviceAwardees = isSecActive('serviceAwards')
    ? store.serviceAwardees.filter((s) => s.active !== false && activeGroupYears.has(Number(s.years)))
    : [];

  const itinerary = isSecActive('itinerary')
    ? store.itinerary
        .filter((it) => it.active !== false)
        .sort((a, b) => (a.sn || 0) - (b.sn || 0))
    : [];

  const wishes = isSecActive('wishes')
    ? store.wishes
        .filter((w) => w.active !== false)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 60)
        .map((w) => ({
          id: w.id,
          name: w.name,
          department: w.department,
          message: w.message,
          createdAt: w.createdAt,
          active: w.active
        }))
    : [];

  const liveIt = store.itinerary.find((it) => it.active !== false && it.status === 'live') || null;
  const totalPrizePool = store.awardCategories
    .filter((c) => c.active !== false)
    .reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const publishedWinnersCount = awardCategories.filter((c) => c.winner).length;

  return {
    meta: {
      ...store.meta,
      tributeBanner: store.meta.tributeBanner
    },
    sections: secs,
    liveStream: {
      ...store.liveStream,
      active: isSecActive('liveFeed') && store.liveStream.active !== false,
      viewerCount: getViewerCount()
    },
    stageSpotlight: store.stageSpotlight,
    reactions: store.reactions,
    currentProgramItem: liveIt,
    stats: {
      totalCategories: store.awardCategories.filter((c) => c.active !== false).length,
      totalPrizePool,
      totalServiceAwardees: serviceAwardees.length,
      publishedWinnersCount
    },
    feedbackSummary: getFeedbackSummary(),
    feedbackAuth: getFeedbackAuthPublicConfig(),
    executives,
    awardCategories,
    serviceGroups,
    serviceAwardees,
    itinerary,
    wishes
  };
}

function buildAdminState() {
  return {
    meta: store.meta,
    sections: store.sections,
    liveStream: {
      ...store.liveStream,
      connectedSseClients: sseClients.size,
      viewerCount: getViewerCount()
    },
    stageSpotlight: store.stageSpotlight,
    reactions: store.reactions,
    executives: [...store.executives].sort((a, b) => (a.order || 99) - (b.order || 99)),
    awardCategories: [...store.awardCategories].sort((a, b) => (a.order || 99) - (b.order || 99)),
    serviceGroups: store.serviceGroups,
    serviceAwardees: store.serviceAwardees,
    itinerary: [...store.itinerary].sort((a, b) => (a.sn || 0) - (b.sn || 0)),
    wishes: [...store.wishes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    feedback: [...store.feedback].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    feedbackSummary: getFeedbackSummary(),
    feedbackAuth: {
      ...getFeedbackAuthPublicConfig(),
      envOverride: Boolean(process.env.GOOGLE_CLIENT_ID),
      storedClientId: String(store.authConfig?.googleClientId || ''),
      storedRequireGoogleAuth: store.authConfig?.requireGoogleAuth !== false,
      storedAllowedDomain: String(store.authConfig?.allowedDomain || '')
    },
    adminUsername: store.admin.username
  };
}

function csvCell(val) {
  let s = String(val ?? '');
  // Neutralize CSV / Excel formula injection (CWE-1236)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

// Security helper: strip prototype pollution keys recursively
function stripUnsafeKeys(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => stripUnsafeKeys(item, depth + 1));
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = stripUnsafeKeys(v, depth + 1);
  }
  return clean;
}

// Security helper: verify magic bytes match declared media extension
function matchesMediaSignature(buf, ext) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  switch (ext) {
    case '.png':
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47
        && buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A;
    case '.jpg':
    case '.jpeg':
      return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    case '.gif':
      return buf.subarray(0, 6).toString('ascii') === 'GIF87a'
        || buf.subarray(0, 6).toString('ascii') === 'GIF89a';
    case '.webp':
      return buf.subarray(0, 4).toString('ascii') === 'RIFF'
        && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case '.mp4':
    case '.mov':
      return buf.subarray(4, 8).toString('ascii') === 'ftyp';
    case '.webm':
      return buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3;
    case '.ogg':
      return buf.subarray(0, 4).toString('ascii') === 'OggS';
    default:
      return false;
  }
}

// Security helper: strict same-origin check when Origin header is present
function isSameOriginRequest(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin navigation / non-browser client
  try {
    const o = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return Boolean(host) && o.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

// Security helper: extract client IP safely
function getClientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (xff || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

// Security helper: timing-safe string compare
function safeEqualString(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Prune expired admin sessions (prevents unbounded growth)
function pruneAdminSessions() {
  const now = Date.now();
  for (const [tok, sess] of Object.entries(store.admin.sessions || {})) {
    if (!sess || now > Number(sess.expiresAt || 0)) {
      delete store.admin.sessions[tok];
    }
  }
  const entries = Object.entries(store.admin.sessions || {});
  if (entries.length > 25) {
    entries
      .sort((a, b) => Number(a[1]?.createdAt || 0) - Number(b[1]?.createdAt || 0))
      .slice(0, entries.length - 25)
      .forEach(([tok]) => delete store.admin.sessions[tok]);
  }
}

// Content Security Policy (zero unsafe-eval, zero inline scripts; compatible with GIS + video embeds)
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.facebook.com https://accounts.google.com",
  "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join('; ');

function applySecurityHeaders(req, res, isUpload = false) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Content-Security-Policy', isUpload ? 'sandbox' : APP_CSP);
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  if (IS_VERCEL || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
}

// MIME map
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime'
};

function serveStaticFile(res, baseDir, relPath, req = null) {
  const rootDir = path.resolve(baseDir);
  const safePath = path.resolve(rootDir, '.' + path.posix.normalize('/' + relPath));
  if (safePath !== rootDir && !safePath.startsWith(rootDir + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  fs.stat(safePath, (err, stats) => {
    if (err || !stats.isFile()) {
      sendText(res, 404, 'Not Found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cache = baseDir === UPLOADS_DIR ? 'public, max-age=86400' : 'no-store, must-revalidate';

    // Support HTTP Range requests for smooth video playback & seeking
    const range = req?.headers?.range;
    if (range && contentType.startsWith('video/')) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const total = stats.size;
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': contentType,
            'Cache-Control': cache
          });
          fs.createReadStream(safePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Accept-Ranges': contentType.startsWith('video/') ? 'bytes' : 'none',
      'Cache-Control': cache
    });
    fs.createReadStream(safePath).pipe(res);
  });
}

// Bounded rate limiters (auto-evicting to prevent memory exhaustion DoS)
const rateLimitBuckets = new Map();
function allowPublicAction(key, minMs = 250) {
  const now = Date.now();
  if (rateLimitBuckets.size > 5000) {
    for (const [k, v] of rateLimitBuckets) {
      if (typeof v === 'number' && now - v > 60000) rateLimitBuckets.delete(k);
    }
  }
  const prev = rateLimitBuckets.get(key) || 0;
  if (now - prev < minMs) return false;
  rateLimitBuckets.set(key, now);
  return true;
}

function checkRateLimit(bucket, key, maxHits, windowMs) {
  const mapKey = `${bucket}:${key}`;
  const now = Date.now();
  if (rateLimitBuckets.size > 5000) {
    for (const [k, v] of rateLimitBuckets) {
      if (Array.isArray(v) && (!v.length || now - v[v.length - 1] > 3600000)) rateLimitBuckets.delete(k);
    }
  }
  const prev = rateLimitBuckets.get(mapKey);
  const hits = Array.isArray(prev) ? prev.filter((ts) => now - ts < windowMs) : [];
  if (hits.length >= maxHits) {
    rateLimitBuckets.set(mapKey, hits);
    return false;
  }
  hits.push(now);
  rateLimitBuckets.set(mapKey, hits);
  return true;
}

const handleRequest = async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const rewritePath = parsedUrl.searchParams.get('__path');
    let pathname;
    try {
      pathname = decodeURIComponent(rewritePath ? rewritePath.split('?')[0] : parsedUrl.pathname);
    } catch {
      sendJson(res, 400, { error: 'Invalid request path encoding.' });
      return;
    }
    if (pathname.includes('\0')) {
      sendJson(res, 400, { error: 'Invalid request path.' });
      return;
    }
    const method = req.method || 'GET';

    // Apply hardened HTTP security headers to every response
    applySecurityHeaders(req, res, pathname.startsWith('/uploads/'));

    // Reject cross-origin state-changing requests (defense against CSRF)
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && !isSameOriginRequest(req)) {
      sendJson(res, 403, { error: 'Cross-origin request denied.' });
      return;
    }

    // Always load authoritative latest state from Neon Postgres when connected
    if (db.isDbEnabled() && pathname.startsWith('/api/')) {
      await syncStoreFromDb();
    }

    // Health check endpoint (minimal non-sensitive diagnostics only)
    if (pathname === '/api/health' && method === 'GET') {
      const mediaCount = db.isDbEnabled() ? await db.countMediaInDb() : 0;
      sendJson(res, 200, {
        ok: true,
        storage: db.isDbEnabled() ? 'neon-postgres' : 'local-file',
        mediaCount,
        initError: initError ? 'initialization_error' : null,
        counts: {
          awards: store.awardCategories.length,
          serviceAwardees: store.serviceAwardees.length,
          itinerary: store.itinerary.length,
          executives: store.executives.length
        }
      });
      return;
    }

    // ==================== SSE STREAM ====================
    if (pathname === '/api/events' && method === 'GET') {
      if (IS_VERCEL) {
        // Serverless functions cannot keep SSE sockets open indefinitely
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform'
        });
        res.write(`retry: 10000\n`);
        res.write(
          `event: connected\ndata: ${JSON.stringify({ viewerCount: Math.max(1, getViewerCount()), updatedAt: store.meta.updatedAt })}\n\n`
        );
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(`retry: 3000\n\n`);
      sseClients.add(res);
      res.write(
        `event: connected\ndata: ${JSON.stringify({ viewerCount: getViewerCount(), updatedAt: store.meta.updatedAt })}\n\n`
      );
      broadcast('viewer_count', { viewerCount: getViewerCount() });

      req.on('close', () => {
        sseClients.delete(res);
        broadcast('viewer_count', { viewerCount: getViewerCount() });
      });
      return;
    }

    // ==================== PUBLIC API ====================
    if (pathname === '/api/public/state' && method === 'GET') {
      sendJson(res, 200, buildPublicState());
      return;
    }

    if (pathname === '/api/public/reaction' && method === 'POST') {
      const ip = req.socket.remoteAddress || 'anon';
      if (!allowPublicAction(`rx:${ip}`, 120)) {
        sendJson(res, 429, { error: 'Slow down slightly' });
        return;
      }
      const body = await readJsonBody(req, 8192);
      const type = String(body.type || '');
      if (!['clap', 'heart', 'trophy', 'sparkle', 'party'].includes(type)) {
        sendJson(res, 400, { error: 'Invalid reaction type' });
        return;
      }
      if (store.sections?.reactions?.active === false) {
        sendJson(res, 403, { error: 'Reactions are currently paused' });
        return;
      }
      store.reactions[type] = (store.reactions[type] || 0) + 1;
      await persistStore();
      broadcast('reaction', { type, counts: store.reactions });
      sendJson(res, 200, { ok: true, counts: store.reactions });
      return;
    }

    // ==================== GOOGLE AUTH FOR FEEDBACK ====================
    if (pathname === '/api/public/auth/me' && method === 'GET') {
      const cfg = getFeedbackAuthPublicConfig();
      const user = getGoogleUserFromRequest(req);
      const prev = user ? findUserFeedback(user) : null;
      sendJson(res, 200, {
        ...cfg,
        user: user ? { email: user.email, name: user.name, picture: user.picture } : null,
        existingFeedback: prev
          ? {
              rating: prev.rating,
              streamRating: prev.streamRating,
              programRating: prev.programRating,
              awardsRating: prev.awardsRating,
              name: prev.name,
              empCode: prev.empCode,
              department: prev.department,
              comment: prev.comment,
              updatedAt: prev.updatedAt || prev.createdAt
            }
          : null
      });
      return;
    }

    if (pathname === '/api/public/auth/google' && method === 'POST') {
      if (!checkRateLimit('gauth', getClientIp(req), 20, 5 * 60 * 1000)) {
        sendJson(res, 429, { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
        return;
      }
      const clientId = getGoogleClientId();
      if (!clientId) {
        sendJson(res, 503, { error: 'Google Sign-In is not configured yet. Ask the admin to add a Google Client ID in Settings.' });
        return;
      }
      const body = await readJsonBody(req, 16384);
      const credential = String(body.credential || '').trim();
      if (!credential) {
        sendJson(res, 400, { error: 'Missing Google sign-in credential.' });
        return;
      }
      try {
        const verifiedUser = await verifyGoogleIdToken(credential, clientId);
        const exp = Date.now() + 24 * 60 * 60 * 1000;
        const token = await signGoogleUserCookie({ ...verifiedUser, exp });
        const prev = findUserFeedback(verifiedUser);
        sendJson(
          res,
          200,
          {
            ok: true,
            user: { email: verifiedUser.email, name: verifiedUser.name, picture: verifiedUser.picture },
            existingFeedback: prev
              ? {
                  rating: prev.rating,
                  streamRating: prev.streamRating,
                  programRating: prev.programRating,
                  awardsRating: prev.awardsRating,
                  name: prev.name,
                  empCode: prev.empCode,
                  department: prev.department,
                  comment: prev.comment,
                  updatedAt: prev.updatedAt || prev.createdAt
                }
              : null
          },
          {
            'Set-Cookie': `subisu_guser=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${cookieSecurityAttr(req)}`
          }
        );
      } catch (err) {
        sendJson(res, 401, { error: err.message || 'Google authentication failed.' });
      }
      return;
    }

    if (pathname === '/api/public/auth/logout' && method === 'POST') {
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `subisu_guser=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${cookieSecurityAttr(req)}` }
      );
      return;
    }

    if (pathname === '/api/public/feedback' && method === 'POST') {
      if (!checkRateLimit('feedback', getClientIp(req), 15, 10 * 60 * 1000)) {
        sendJson(res, 429, { error: 'Too many feedback requests. Please try again in a few minutes.' });
        return;
      }
      const body = await readJsonBody(req, 32768);
      if (store.sections?.feedback?.active === false) {
        sendJson(res, 403, { error: 'Feedback form is currently closed.' });
        return;
      }
      const googleUser = getGoogleUserFromRequest(req);
      if (isFeedbackGoogleAuthRequired() && !googleUser) {
        const msg = getGoogleClientId()
          ? 'Please sign in with Google before submitting feedback.'
          : 'Google Sign-In is required to submit feedback. Please ask the administrator to configure the Google Client ID in Admin Studio → Settings.';
        sendJson(res, 401, { error: msg, authRequired: true });
        return;
      }
      const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 0)));
      if (!rating) {
        sendJson(res, 400, { error: 'Please select an overall rating (1 to 5 stars).' });
        return;
      }
      const comment = String(body.comment || '').trim().slice(0, 1000);
      const displayName = String(body.name || googleUser?.name || 'Anonymous Colleague').trim().slice(0, 100) || (googleUser?.name || 'Anonymous Colleague');
      const nowIso = new Date().toISOString();
      const existing = googleUser ? findUserFeedback(googleUser) : null;
      let entry;
      let isUpdate = false;
      if (existing) {
        isUpdate = true;
        existing.name = displayName;
        existing.empCode = String(body.empCode || '').trim().slice(0, 30);
        existing.department = String(body.department || '').trim().slice(0, 100);
        existing.rating = rating;
        existing.streamRating = body.streamRating ? Math.min(5, Math.max(1, Number(body.streamRating))) : null;
        existing.programRating = body.programRating ? Math.min(5, Math.max(1, Number(body.programRating))) : null;
        existing.awardsRating = body.awardsRating ? Math.min(5, Math.max(1, Number(body.awardsRating))) : null;
        existing.comment = comment;
        existing.shareAsWish = Boolean(body.shareAsWish);
        existing.email = googleUser.email;
        existing.picture = googleUser.picture;
        existing.googleSub = googleUser.sub;
        existing.googleVerified = true;
        existing.updatedAt = nowIso;
        entry = existing;
      } else {
        entry = {
          id: newId('fb'),
          name: displayName,
          empCode: String(body.empCode || '').trim().slice(0, 30),
          department: String(body.department || '').trim().slice(0, 100),
          rating,
          streamRating: body.streamRating ? Math.min(5, Math.max(1, Number(body.streamRating))) : null,
          programRating: body.programRating ? Math.min(5, Math.max(1, Number(body.programRating))) : null,
          awardsRating: body.awardsRating ? Math.min(5, Math.max(1, Number(body.awardsRating))) : null,
          comment,
          shareAsWish: Boolean(body.shareAsWish),
          email: googleUser ? googleUser.email : '',
          picture: googleUser ? googleUser.picture : '',
          googleSub: googleUser ? googleUser.sub : '',
          googleVerified: Boolean(googleUser),
          createdAt: nowIso
        };
        store.feedback.push(entry);
      }
      let wishQueued = false;
      if (entry.shareAsWish && comment.length >= 4) {
        const dupWish = store.wishes.find(
          (w) => w.message === comment.slice(0, 320) && (googleUser ? w.email === googleUser.email : w.name === entry.name)
        );
        if (!dupWish) {
          store.wishes.push({
            id: newId('wish'),
            name: entry.name,
            department: entry.department || 'Subisu Family',
            message: comment.slice(0, 320),
            email: googleUser ? googleUser.email : '',
            createdAt: nowIso,
            active: false // Held for admin moderation before appearing publicly
          });
          wishQueued = true;
        }
      }
      await persistStore(true);
      broadcastStateUpdate();
      sendJson(res, isUpdate ? 200 : 201, {
        ok: true,
        updated: isUpdate,
        summary: getFeedbackSummary(),
        wishQueued
      });
      return;
    }

    if (pathname === '/api/public/wish' && method === 'POST') {
      if (!checkRateLimit('wish', getClientIp(req), 8, 10 * 60 * 1000)) {
        sendJson(res, 429, { error: 'Too many wishes posted recently. Please wait a few minutes.' });
        return;
      }
      const body = await readJsonBody(req, 16384);
      const message = String(body.message || '').trim().slice(0, 320);
      if (message.length < 3) {
        sendJson(res, 400, { error: 'Please write a short anniversary wish (at least 3 characters).' });
        return;
      }
      const wish = {
        id: newId('wish'),
        name: String(body.name || 'Subisu Team Member').trim().slice(0, 80) || 'Subisu Team Member',
        department: String(body.department || 'Subisu Family').trim().slice(0, 80) || 'Subisu Family',
        message,
        createdAt: new Date().toISOString(),
        active: false // Pending admin approval so wishes wall stays clean
      };
      store.wishes.push(wish);
      await persistStore(true);
      broadcastStateUpdate();
      sendJson(res, 201, { ok: true, pendingApproval: true });
      return;
    }

    // ==================== ADMIN AUTH ====================
    if (pathname === '/api/admin/login' && method === 'POST') {
      const clientIp = getClientIp(req);
      if (!checkRateLimit('admin_login', clientIp, 8, 15 * 60 * 1000)) {
        sendJson(res, 429, { error: 'Too many login attempts. Please wait 15 minutes and try again.' });
        return;
      }
      const body = await readJsonBody(req, 8192);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const userMatch = safeEqualString(username, store.admin.username);
      const passMatch = verifyPassword(password, store.admin.passwordHash);
      if (!userMatch || !passMatch) {
        console.warn(`[SECURITY] Failed admin login attempt from ${clientIp}`);
        sendJson(res, 401, { error: 'Invalid username or password.' });
        return;
      }
      pruneAdminSessions();
      const token = crypto.randomBytes(32).toString('hex');
      const maxAgeSec = 60 * 60 * 12; // 12 hours
      store.admin.sessions[token] = {
        username: store.admin.username,
        createdAt: Date.now(),
        expiresAt: Date.now() + maxAgeSec * 1000
      };
      await persistStore(true);
      sendJson(
        res,
        200,
        { ok: true, username: store.admin.username },
        {
          'Set-Cookie': `subisu_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${cookieSecurityAttr(req)}`
        }
      );
      return;
    }

    if (pathname === '/api/admin/logout' && method === 'POST') {
      const token = getSessionToken(req);
      if (token && store.admin.sessions[token]) {
        delete store.admin.sessions[token];
        await persistStore(true);
      }
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `subisu_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${cookieSecurityAttr(req)}` }
      );
      return;
    }

    if (pathname === '/api/admin/me' && method === 'GET') {
      const authd = isAuthenticated(req);
      sendJson(res, 200, authd ? { authenticated: true, username: store.admin.username } : { authenticated: false });
      return;
    }

    // ==================== ADMIN PROTECTED ROUTES ====================
    if (pathname.startsWith('/api/admin/')) {
      if (!requireAdmin(req, res)) return;

      if (pathname === '/api/admin/state' && method === 'GET') {
        sendJson(res, 200, buildAdminState());
        return;
      }

      if (pathname === '/api/admin/password' && method === 'POST') {
        const body = await readJsonBody(req, 8192);
        const cur = String(body.currentPassword || '');
        const next = String(body.newPassword || '');
        if (!verifyPassword(cur, store.admin.passwordHash)) {
          sendJson(res, 400, { error: 'Current password is incorrect.' });
          return;
        }
        if (next.length < 8) {
          sendJson(res, 400, { error: 'New password must be at least 8 characters.' });
          return;
        }
        const currentToken = getSessionToken(req);
        store.admin.passwordHash = hashPassword(next);
        // Revoke all other admin sessions after password rotation
        store.admin.sessions = currentToken && store.admin.sessions[currentToken]
          ? { [currentToken]: store.admin.sessions[currentToken] }
          : {};
        console.info('[SECURITY] Admin password updated; other sessions revoked.');
        await persistStore(true);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/admin/meta' && method === 'PATCH') {
        const body = await readJsonBody(req, 32768);
        const allowed = [
          'appName', 'organization', 'tagline', 'eventDate', 'eventDisplayDate',
          'venueName', 'inPersonCapacity', 'virtualAudienceTarget', 'dressCode',
          'registrationTime', 'vipNote', 'tickerText', 'eventStatus'
        ];
        for (const k of allowed) {
          if (body[k] !== undefined) store.meta[k] = body[k];
        }
        if (body.tributeBanner && typeof body.tributeBanner === 'object') {
          store.meta.tributeBanner = {
            ...store.meta.tributeBanner,
            title: String(body.tributeBanner.title ?? store.meta.tributeBanner.title).slice(0, 120),
            message: String(body.tributeBanner.message ?? store.meta.tributeBanner.message).slice(0, 400),
            active: Boolean(body.tributeBanner.active)
          };
          store.sections.tribute.active = Boolean(body.tributeBanner.active);
        }
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true, meta: store.meta });
        return;
      }

      if (pathname === '/api/admin/sections' && method === 'PATCH') {
        const body = await readJsonBody(req, 16384);
        for (const [key, val] of Object.entries(body)) {
          if (store.sections[key]) {
            if (typeof val === 'boolean') {
              store.sections[key].active = val;
            } else if (val && typeof val === 'object' && typeof val.active === 'boolean') {
              store.sections[key].active = val.active;
            }
          }
        }
        if (typeof body.tribute === 'boolean' || typeof body.tribute?.active === 'boolean') {
          store.meta.tributeBanner.active = store.sections.tribute.active;
        }
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true, sections: store.sections });
        return;
      }

      if (pathname === '/api/admin/live-stream' && method === 'PATCH') {
        const body = await readJsonBody(req, 16384);
        if (body.active !== undefined) store.liveStream.active = Boolean(body.active);
        if (body.isLive !== undefined) store.liveStream.isLive = Boolean(body.isLive);
        if (body.streamTitle !== undefined) store.liveStream.streamTitle = String(body.streamTitle).slice(0, 160);
        if (body.streamSubtitle !== undefined) store.liveStream.streamSubtitle = String(body.streamSubtitle).slice(0, 240);
        if (body.sourceType !== undefined) store.liveStream.sourceType = String(body.sourceType);
        if (body.url !== undefined) store.liveStream.url = sanitizeUrl(body.url);
        if (body.backupUrl !== undefined) store.liveStream.backupUrl = sanitizeUrl(body.backupUrl);
        if (body.posterText !== undefined) store.liveStream.posterText = String(body.posterText).slice(0, 240);
        if (body.currentViewerBoost !== undefined) store.liveStream.currentViewerBoost = Math.max(0, Number(body.currentViewerBoost) || 0);
        if (body.showViewerCount !== undefined) store.liveStream.showViewerCount = Boolean(body.showViewerCount);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true, liveStream: store.liveStream });
        return;
      }

      if (pathname === '/api/admin/spotlight' && method === 'POST') {
        const body = await readJsonBody(req, 16384);
        store.stageSpotlight = {
          active: Boolean(body.active),
          type: String(body.type || 'idle'),
          title: String(body.title || '').slice(0, 160),
          subtitle: String(body.subtitle || '').slice(0, 240),
          targetId: body.targetId || null,
          categoryId: body.categoryId || null,
          frameStyle: String(body.frameStyle || 'royal-blue'),
          showConfetti: Boolean(body.showConfetti),
          updatedAt: new Date().toISOString()
        };
        await persistStore(true);
        broadcast('spotlight', store.stageSpotlight);
        sendJson(res, 200, { ok: true, stageSpotlight: store.stageSpotlight });
        return;
      }

      // Streaming raw binary file upload into organized uploads/<subfolder>/
      if (pathname === '/api/admin/upload-file' && method === 'POST') {
        const folderKey = String(parsedUrl.searchParams.get('folder') || 'general');
        const subFolder = UPLOAD_FOLDERS[folderKey];
        if (!subFolder) {
          sendJson(res, 400, { error: 'Invalid upload folder.' });
          return;
        }
        const origName = String(parsedUrl.searchParams.get('filename') || 'file');
        const rawExt = path.extname(origName).toLowerCase();
        const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();

        const imgMap = {
          'image/png': '.png',
          'image/jpeg': '.jpg',
          'image/jpg': '.jpg',
          'image/webp': '.webp',
          'image/gif': '.gif'
        };
        const vidMap = {
          'video/mp4': '.mp4',
          'video/webm': '.webm',
          'video/ogg': '.ogg',
          'video/quicktime': '.mov'
        };
        const isVideoFolder = folderKey === 'executives-video';
        let ext = '';
        let maxBytes = 10 * 1024 * 1024; // 10 MB images

        if (isVideoFolder) {
          ext = vidMap[ctype] || (['.mp4', '.webm', '.ogg', '.mov'].includes(rawExt) ? rawExt : '');
          maxBytes = 150 * 1024 * 1024; // 150 MB videos
          if (!ext) {
            sendJson(res, 400, { error: 'Unsupported video format. Please upload MP4, WEBM, OGG, or MOV.' });
            return;
          }
        } else {
          ext = imgMap[ctype] || (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(rawExt) ? (rawExt === '.jpeg' ? '.jpg' : rawExt) : '');
          if (!ext) {
            sendJson(res, 400, { error: 'Unsupported image format. Please upload PNG, JPG, WEBP, or GIF.' });
            return;
          }
        }

        const safeBase = path.basename(origName, rawExt).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'media';
        const filename = `${safeBase}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
        const mediaKey = `${subFolder}/${filename}`;
        const resolvedMime = MIME_TYPES[ext] || ctype || 'application/octet-stream';

        // Store permanently in Neon Postgres when connected (for Vercel serverless!)
        if (db.isDbEnabled()) {
          const dbMaxBytes = 4 * 1024 * 1024;
          const chunks = [];
          let total = 0;
          let aborted = false;
          await new Promise((resolve) => {
            req.on('data', (chunk) => {
              total += chunk.length;
              if (total > dbMaxBytes) {
                aborted = true;
                req.destroy();
                resolve();
                return;
              }
              chunks.push(chunk);
            });
            req.on('end', resolve);
            req.on('error', () => { aborted = true; resolve(); });
          });
          if (aborted) {
            if (!res.headersSent) sendJson(res, 413, { error: 'On Vercel, uploaded files must be 4 MB or smaller. Please compress the image/video.' });
            return;
          }
          if (total === 0) {
            sendJson(res, 400, { error: 'Empty file uploaded.' });
            return;
          }
          const buffer = Buffer.concat(chunks);
          if (!matchesMediaSignature(buffer, ext)) {
            sendJson(res, 400, { error: 'File content does not match the declared image/video format.' });
            return;
          }
          await db.saveMediaToDb({ mediaPath: mediaKey, contentType: resolvedMime, buffer });
          sendJson(res, 201, {
            ok: true,
            url: `/uploads/${mediaKey}`,
            folder: `uploads/${subFolder}`,
            size: buffer.length,
            kind: isVideoFolder ? 'video' : 'image',
            storedIn: 'neon-postgres'
          });
          return;
        }

        const destDir = path.join(UPLOADS_DIR, subFolder);
        safeEnsureDir(destDir);
        const destPath = path.join(destDir, filename);

        let received = 0;
        let failed = false;
        let headerChecked = false;
        let headBuf = Buffer.alloc(0);
        const ws = fs.createWriteStream(destPath);

        const cleanupFail = (status, msg) => {
          if (failed) return;
          failed = true;
          ws.destroy();
          fs.unlink(destPath, () => {});
          if (!res.headersSent) sendJson(res, status, { error: msg });
        };

        req.on('data', (chunk) => {
          received += chunk.length;
          if (received > maxBytes) {
            cleanupFail(413, isVideoFolder ? 'Video exceeds 150 MB limit.' : 'Image exceeds 10 MB limit.');
            req.destroy();
            return;
          }
          if (!headerChecked) {
            headBuf = Buffer.concat([headBuf, chunk]);
            if (headBuf.length >= 16) {
              headerChecked = true;
              if (!matchesMediaSignature(headBuf, ext)) {
                cleanupFail(400, 'File content does not match the declared image/video format.');
                req.destroy();
                return;
              }
            }
          }
          if (!failed) ws.write(chunk);
        });
        req.on('end', () => {
          if (failed) return;
          if (received === 0) {
            cleanupFail(400, 'Empty file uploaded.');
            return;
          }
          if (!headerChecked && !matchesMediaSignature(headBuf, ext)) {
            cleanupFail(400, 'File content does not match the declared image/video format.');
            return;
          }
          ws.end(() => {
            sendJson(res, 201, {
              ok: true,
              url: `/uploads/${mediaKey}`,
              folder: `uploads/${subFolder}`,
              size: received,
              kind: isVideoFolder ? 'video' : 'image'
            });
          });
        });
        req.on('error', () => cleanupFail(500, 'Upload interrupted.'));
        ws.on('error', () => cleanupFail(500, 'Failed to save uploaded file.'));
        return;
      }

      // Legacy image upload via base64 JSON dataUrl (supports optional folder)
      if (pathname === '/api/admin/upload' && method === 'POST') {
        const body = await readJsonBody(req, 12 * 1024 * 1024);
        const dataUrl = String(body.dataUrl || '');
        const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
        if (!m) {
          sendJson(res, 400, { error: 'Unsupported image format. Please upload PNG, JPG, WEBP, or GIF.' });
          return;
        }
        const subFolder = UPLOAD_FOLDERS[String(body.folder || 'general')] || 'general';
        const mime = m[1];
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 10 * 1024 * 1024) {
          sendJson(res, 400, { error: 'Image size exceeds 10 MB limit.' });
          return;
        }
        const extMap = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
        const ext = extMap[mime] || '.png';
        if (!matchesMediaSignature(buf, ext)) {
          sendJson(res, 400, { error: 'Image content does not match the declared file format.' });
          return;
        }
        const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
        const mediaKey = `${subFolder}/${filename}`;
        if (db.isDbEnabled()) {
          await db.saveMediaToDb({ mediaPath: mediaKey, contentType: mime, buffer: buf });
          sendJson(res, 201, { ok: true, url: `/uploads/${mediaKey}`, folder: `uploads/${subFolder}`, size: buf.length, storedIn: 'neon-postgres' });
          return;
        }
        const destDir = path.join(UPLOADS_DIR, subFolder);
        safeEnsureDir(destDir);
        fs.writeFileSync(path.join(destDir, filename), buf);
        sendJson(res, 201, { ok: true, url: `/uploads/${mediaKey}`, folder: `uploads/${subFolder}`, size: buf.length });
        return;
      }

      // -------- Executives CRUD --------
      if (pathname === '/api/admin/executives' && method === 'POST') {
        const body = await readJsonBody(req, 32768);
        const item = {
          id: newId('exec'),
          name: String(body.name || '').trim().slice(0, 120),
          role: String(body.role || '').trim().slice(0, 120),
          department: String(body.department || '').trim().slice(0, 120),
          photoUrl: sanitizeUrl(body.photoUrl),
          videoUrl: sanitizeUrl(body.videoUrl),
          videoActive: body.videoActive !== false,
          tagline: String(body.tagline || '').trim().slice(0, 160),
          shortQuote: String(body.shortQuote || '').trim().slice(0, 320),
          fullMessage: String(body.fullMessage || '').trim().slice(0, 5000),
          order: Number(body.order) || store.executives.length + 1,
          accent: ['gold', 'blue', 'cyan', 'navy'].includes(body.accent) ? body.accent : 'blue',
          active: body.active !== false
        };
        if (!item.name || !item.role) {
          sendJson(res, 400, { error: 'Executive name and role are required.' });
          return;
        }
        store.executives.push(item);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item });
        return;
      }

      let match = pathname.match(/^\/api\/admin\/executives\/([^/]+)$/);
      if (match) {
        const id = match[1];
        const idx = store.executives.findIndex((e) => e.id === id);
        if (idx === -1) { sendJson(res, 404, { error: 'Executive not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 32768);
          const cur = store.executives[idx];
          for (const k of ['name', 'role', 'department', 'tagline', 'shortQuote', 'fullMessage', 'accent']) {
            if (body[k] !== undefined) cur[k] = String(body[k]);
          }
          if (body.photoUrl !== undefined) cur.photoUrl = sanitizeUrl(body.photoUrl);
          if (body.videoUrl !== undefined) cur.videoUrl = sanitizeUrl(body.videoUrl);
          if (body.videoActive !== undefined) cur.videoActive = Boolean(body.videoActive);
          if (body.order !== undefined) cur.order = Number(body.order) || cur.order;
          if (body.active !== undefined) cur.active = Boolean(body.active);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item: cur });
          return;
        }
        if (method === 'DELETE') {
          store.executives.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Awards Bulk Publish --------
      if (pathname === '/api/admin/awards/publish-all' && method === 'POST') {
        const body = await readJsonBody(req, 4096);
        const val = Boolean(body.value);
        const target = String(body.target || 'both');
        for (const cat of store.awardCategories) {
          if (target === 'nominees' || target === 'both') cat.nomineesPublished = val;
          if (target === 'winners' || target === 'both') cat.winnerPublished = val;
        }
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true });
        return;
      }

      // -------- Awards Categories CRUD --------
      if (pathname === '/api/admin/awards' && method === 'POST') {
        const body = await readJsonBody(req, 32768);
        const name = String(body.name || '').trim().slice(0, 200);
        if (!name) { sendJson(res, 400, { error: 'Category name is required.' }); return; }
        const cat = {
          id: newId('aw'),
          order: Number(body.order) || store.awardCategories.length + 1,
          name,
          department: String(body.department || 'Subisu Limited').trim().slice(0, 120),
          amount: Math.max(0, Number(body.amount) || 0),
          currency: 'NPR',
          tier: ['grand', 'premier', 'excellence'].includes(body.tier) ? body.tier : 'excellence',
          presenter: String(body.presenter || 'Management Team').trim().slice(0, 120),
          scheduleTime: String(body.scheduleTime || '').trim().slice(0, 60),
          description: String(body.description || '').trim().slice(0, 400),
          frameStyle: ['royal-blue', 'silver-jubilee', 'trophy-gold'].includes(body.frameStyle) ? body.frameStyle : 'royal-blue',
          active: body.active !== false,
          nomineesPublished: Boolean(body.nomineesPublished),
          winnerPublished: Boolean(body.winnerPublished),
          nominees: [],
          winner: null
        };
        store.awardCategories.push(cat);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item: cat });
        return;
      }

      match = pathname.match(/^\/api\/admin\/awards\/([^/]+)$/);
      if (match) {
        const catId = match[1];
        const idx = store.awardCategories.findIndex((c) => c.id === catId);
        if (idx === -1) { sendJson(res, 404, { error: 'Award category not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 32768);
          const cat = store.awardCategories[idx];
          for (const k of ['name', 'department', 'tier', 'presenter', 'scheduleTime', 'description', 'frameStyle']) {
            if (body[k] !== undefined) cat[k] = String(body[k]);
          }
          if (body.amount !== undefined) cat.amount = Math.max(0, Number(body.amount) || 0);
          if (body.order !== undefined) cat.order = Number(body.order) || cat.order;
          if (body.active !== undefined) cat.active = Boolean(body.active);
          if (body.nomineesPublished !== undefined) cat.nomineesPublished = Boolean(body.nomineesPublished);
          if (body.winnerPublished !== undefined) {
            cat.winnerPublished = Boolean(body.winnerPublished);
            if (cat.winnerPublished && (cat.nominees || []).length) {
              cat.nomineesPublished = true;
            }
          }
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item: cat });
          return;
        }
        if (method === 'DELETE') {
          store.awardCategories.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Nominees inside an Award Category --------
      match = pathname.match(/^\/api\/admin\/awards\/([^/]+)\/nominees$/);
      if (match && method === 'POST') {
        const cat = store.awardCategories.find((c) => c.id === match[1]);
        if (!cat) { sendJson(res, 404, { error: 'Award category not found' }); return; }
        const body = await readJsonBody(req, 16384);
        const name = String(body.name || '').trim().slice(0, 120);
        if (!name) { sendJson(res, 400, { error: 'Nominee name is required.' }); return; }
        const nom = {
          id: newId('nom'),
          empCode: String(body.empCode || '').trim().slice(0, 30),
          name,
          department: String(body.department || cat.department || '').trim().slice(0, 120),
          designation: String(body.designation || '').trim().slice(0, 120),
          photoUrl: sanitizeUrl(body.photoUrl),
          citation: String(body.citation || '').trim().slice(0, 400),
          active: body.active !== false
        };
        cat.nominees = cat.nominees || [];
        cat.nominees.push(nom);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item: nom, category: cat });
        return;
      }

      match = pathname.match(/^\/api\/admin\/awards\/([^/]+)\/nominees\/([^/]+)$/);
      if (match) {
        const cat = store.awardCategories.find((c) => c.id === match[1]);
        if (!cat) { sendJson(res, 404, { error: 'Award category not found' }); return; }
        const idx = (cat.nominees || []).findIndex((n) => n.id === match[2]);
        if (idx === -1) { sendJson(res, 404, { error: 'Nominee not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 16384);
          const nom = cat.nominees[idx];
          for (const k of ['empCode', 'name', 'department', 'designation', 'citation']) {
            if (body[k] !== undefined) nom[k] = String(body[k]);
          }
          if (body.photoUrl !== undefined) nom.photoUrl = sanitizeUrl(body.photoUrl);
          if (body.active !== undefined) nom.active = Boolean(body.active);
          // Auto-sync winner details if this nominee is selected as the category winner
          if (cat.winner && cat.winner.nomineeId === nom.id) {
            cat.winner.empCode = nom.empCode;
            cat.winner.name = nom.name;
            cat.winner.department = nom.department || cat.department;
            cat.winner.designation = nom.designation || '';
            cat.winner.photoUrl = nom.photoUrl || '';
          }
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item: nom });
          return;
        }
        if (method === 'DELETE') {
          cat.nominees.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Winner inside an Award Category --------
      match = pathname.match(/^\/api\/admin\/awards\/([^/]+)\/winner$/);
      if (match) {
        const cat = store.awardCategories.find((c) => c.id === match[1]);
        if (!cat) { sendJson(res, 404, { error: 'Award category not found' }); return; }
        if (method === 'PUT') {
          const body = await readJsonBody(req, 16384);
          let sourceNom = null;
          if (body.nomineeId) {
            sourceNom = (cat.nominees || []).find((n) => n.id === String(body.nomineeId)) || null;
            if (!sourceNom) {
              sendJson(res, 404, { error: 'Selected nominee was not found in this category.' });
              return;
            }
          }
          const name = String(sourceNom ? sourceNom.name : (body.name || '')).trim().slice(0, 120);
          if (!name) { sendJson(res, 400, { error: 'Please select a nominee for the winner frame.' }); return; }
          cat.winner = {
            id: cat.winner?.id || newId('win'),
            nomineeId: sourceNom ? sourceNom.id : (body.nomineeId || null),
            empCode: String(sourceNom ? (sourceNom.empCode || '') : (body.empCode || '')).trim().slice(0, 30),
            name,
            department: String(sourceNom ? (sourceNom.department || cat.department || '') : (body.department || cat.department || '')).trim().slice(0, 120),
            designation: String(sourceNom ? (sourceNom.designation || '') : (body.designation || '')).trim().slice(0, 120),
            photoUrl: sanitizeUrl(sourceNom ? sourceNom.photoUrl : body.photoUrl),
            congratsMessage: String(body.congratsMessage || `Heartiest Congratulations to ${name} for winning ${cat.name}!`).trim().slice(0, 500),
            frameStyle: ['royal-blue', 'silver-jubilee', 'trophy-gold'].includes(body.frameStyle) ? body.frameStyle : cat.frameStyle,
            active: body.active !== false
          };
          if (body.winnerPublished !== undefined) {
            cat.winnerPublished = Boolean(body.winnerPublished);
            if (cat.winnerPublished && (cat.nominees || []).length) {
              cat.nomineesPublished = true;
            }
          }
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, winner: cat.winner, category: cat });
          return;
        }
        if (method === 'DELETE') {
          cat.winner = null;
          cat.winnerPublished = false;
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Service Award Groups --------
      match = pathname.match(/^\/api\/admin\/service-groups\/([^/]+)$/);
      if (match && method === 'PATCH') {
        const g = store.serviceGroups.find((x) => x.id === match[1]);
        if (!g) { sendJson(res, 404, { error: 'Service group not found' }); return; }
        const body = await readJsonBody(req, 8192);
        for (const k of ['label', 'awardItem', 'start', 'end', 'presenter', 'team', 'remarks']) {
          if (body[k] !== undefined) g[k] = String(body[k]);
        }
        if (body.active !== undefined) g.active = Boolean(body.active);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true, item: g });
        return;
      }

      // -------- Service Awardees CRUD --------
      if (pathname === '/api/admin/service-awardees' && method === 'POST') {
        const body = await readJsonBody(req, 16384);
        const name = String(body.name || '').trim().slice(0, 120);
        if (!name) { sendJson(res, 400, { error: 'Employee name is required.' }); return; }
        const item = {
          id: newId('sa'),
          years: Number(body.years) || 10,
          anniversaryDate: String(body.anniversaryDate || '').trim(),
          empCode: String(body.empCode || '').trim().slice(0, 30),
          name,
          department: String(body.department || '').trim().slice(0, 120),
          handoverBy: String(body.handoverBy || '').trim().slice(0, 120),
          photoUrl: sanitizeUrl(body.photoUrl),
          quote: String(body.quote || '').trim().slice(0, 300),
          frameStyle: ['royal-blue', 'silver-jubilee', 'trophy-gold'].includes(body.frameStyle) ? body.frameStyle : 'royal-blue',
          active: body.active !== false
        };
        store.serviceAwardees.push(item);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item });
        return;
      }

      match = pathname.match(/^\/api\/admin\/service-awardees\/([^/]+)$/);
      if (match) {
        const idx = store.serviceAwardees.findIndex((s) => s.id === match[1]);
        if (idx === -1) { sendJson(res, 404, { error: 'Service awardee not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 16384);
          const item = store.serviceAwardees[idx];
          for (const k of ['anniversaryDate', 'empCode', 'name', 'department', 'handoverBy', 'quote', 'frameStyle']) {
            if (body[k] !== undefined) item[k] = String(body[k]);
          }
          if (body.years !== undefined) item.years = Number(body.years) || item.years;
          if (body.photoUrl !== undefined) item.photoUrl = sanitizeUrl(body.photoUrl);
          if (body.active !== undefined) item.active = Boolean(body.active);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item });
          return;
        }
        if (method === 'DELETE') {
          store.serviceAwardees.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Itinerary CRUD & Set Live --------
      if (pathname === '/api/admin/itinerary' && method === 'POST') {
        const body = await readJsonBody(req, 16384);
        const title = String(body.title || '').trim().slice(0, 240);
        if (!title) { sendJson(res, 400, { error: 'Program item title is required.' }); return; }
        const item = {
          id: newId('it'),
          sn: Number(body.sn) || store.itinerary.length + 1,
          time: String(body.time || '').trim().slice(0, 60),
          duration: Number(body.duration) || 0,
          title,
          team: String(body.team || '').trim().slice(0, 120),
          presenter: String(body.presenter || '').trim().slice(0, 120),
          status: ['upcoming', 'live', 'done'].includes(body.status) ? body.status : 'upcoming',
          active: body.active !== false
        };
        store.itinerary.push(item);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item });
        return;
      }

      match = pathname.match(/^\/api\/admin\/itinerary\/([^/]+)\/set-live$/);
      if (match && method === 'POST') {
        const sorted = [...store.itinerary].sort((a, b) => (a.sn || 0) - (b.sn || 0));
        const targetIdx = sorted.findIndex((i) => i.id === match[1]);
        if (targetIdx === -1) { sendJson(res, 404, { error: 'Itinerary item not found' }); return; }
        sorted.forEach((it, idx) => {
          if (idx < targetIdx) it.status = 'done';
          else if (idx === targetIdx) it.status = 'live';
          else it.status = 'upcoming';
        });
        store.meta.eventStatus = 'live';
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true, liveItem: sorted[targetIdx] });
        return;
      }

      match = pathname.match(/^\/api\/admin\/itinerary\/([^/]+)$/);
      if (match) {
        const idx = store.itinerary.findIndex((i) => i.id === match[1]);
        if (idx === -1) { sendJson(res, 404, { error: 'Itinerary item not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 16384);
          const item = store.itinerary[idx];
          for (const k of ['time', 'title', 'team', 'presenter']) {
            if (body[k] !== undefined) item[k] = String(body[k]);
          }
          if (body.status && ['upcoming', 'live', 'done'].includes(body.status)) item.status = body.status;
          if (body.sn !== undefined) item.sn = Number(body.sn) || item.sn;
          if (body.duration !== undefined) item.duration = Number(body.duration) || 0;
          if (body.active !== undefined) item.active = Boolean(body.active);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item });
          return;
        }
        if (method === 'DELETE') {
          store.itinerary.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Wishes Moderation --------
      if (pathname === '/api/admin/wishes' && method === 'POST') {
        const body = await readJsonBody(req, 8192);
        const message = String(body.message || '').trim().slice(0, 320);
        if (!message) { sendJson(res, 400, { error: 'Message is required.' }); return; }
        const wish = {
          id: newId('wish'),
          name: String(body.name || 'Subisu Team').trim().slice(0, 80),
          department: String(body.department || '').trim().slice(0, 80),
          message,
          createdAt: new Date().toISOString(),
          active: body.active !== false
        };
        store.wishes.push(wish);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 201, { ok: true, item: wish });
        return;
      }

      match = pathname.match(/^\/api\/admin\/wishes\/([^/]+)$/);
      if (match) {
        const idx = store.wishes.findIndex((w) => w.id === match[1]);
        if (idx === -1) { sendJson(res, 404, { error: 'Wish not found' }); return; }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 8192);
          if (body.active !== undefined) store.wishes[idx].active = Boolean(body.active);
          if (body.message !== undefined) store.wishes[idx].message = String(body.message).slice(0, 320);
          if (body.name !== undefined) store.wishes[idx].name = String(body.name).slice(0, 80);
          if (body.department !== undefined) store.wishes[idx].department = String(body.department).slice(0, 80);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, item: store.wishes[idx] });
          return;
        }
        if (method === 'DELETE') {
          store.wishes.splice(idx, 1);
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // -------- Feedback Management & Exports --------
      match = pathname.match(/^\/api\/admin\/feedback\/([^/]+)$/);
      if (match && method === 'DELETE') {
        const idx = store.feedback.findIndex((f) => f.id === match[1]);
        if (idx === -1) { sendJson(res, 404, { error: 'Feedback not found' }); return; }
        store.feedback.splice(idx, 1);
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/admin/feedback-auth' && method === 'PATCH') {
        const body = await readJsonBody(req, 8192);
        store.authConfig = store.authConfig || { googleClientId: '', requireGoogleAuth: true, allowedDomain: '', sessionSecret: '' };
        if (body.googleClientId !== undefined) {
          store.authConfig.googleClientId = String(body.googleClientId || '').trim().slice(0, 200);
        }
        if (body.requireGoogleAuth !== undefined) {
          store.authConfig.requireGoogleAuth = Boolean(body.requireGoogleAuth);
        }
        if (body.allowedDomain !== undefined) {
          store.authConfig.allowedDomain = String(body.allowedDomain || '').trim().toLowerCase().replace(/^@/, '').slice(0, 120);
        }
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, {
          ok: true,
          feedbackAuth: {
            ...getFeedbackAuthPublicConfig(),
            envOverride: Boolean(process.env.GOOGLE_CLIENT_ID),
            storedClientId: store.authConfig.googleClientId,
            storedRequireGoogleAuth: store.authConfig.requireGoogleAuth,
            storedAllowedDomain: store.authConfig.allowedDomain
          }
        });
        return;
      }

      if (pathname === '/api/admin/feedback.csv' && method === 'GET') {
        const header = ['Date', 'Name', 'Email', 'Verified', 'EmpCode', 'Department', 'OverallRating', 'StreamRating', 'ProgramRating', 'AwardsRating', 'Comment'];
        const lines = [header.map(csvCell).join(',')];
        for (const f of store.feedback) {
          lines.push([f.createdAt, f.name, f.email || '', f.googleVerified ? 'YES' : 'NO', f.empCode, f.department, f.rating, f.streamRating ?? '', f.programRating ?? '', f.awardsRating ?? '', f.comment].map(csvCell).join(','));
        }
        sendText(res, 200, lines.join('\r\n'), 'text/csv; charset=utf-8', {
          'Content-Disposition': 'attachment; filename="subisu-26-feedback.csv"'
        });
        return;
      }

      if (pathname === '/api/admin/awards.csv' && method === 'GET') {
        const header = ['Category', 'PrizeNPR', 'Department', 'NomineesPublished', 'Nominees', 'WinnerPublished', 'WinnerName', 'WinnerEmpCode', 'WinnerDept'];
        const lines = [header.map(csvCell).join(',')];
        for (const c of store.awardCategories) {
          const nomList = (c.nominees || []).map((n) => `${n.name} (${n.empCode || '-'})`).join('; ');
          lines.push([
            c.name, c.amount, c.department, c.nomineesPublished ? 'YES' : 'NO', nomList,
            c.winnerPublished ? 'YES' : 'NO', c.winner?.name || '', c.winner?.empCode || '', c.winner?.department || ''
          ].map(csvCell).join(','));
        }
        sendText(res, 200, lines.join('\r\n'), 'text/csv; charset=utf-8', {
          'Content-Disposition': 'attachment; filename="subisu-26-awards.csv"'
        });
        return;
      }

      if (pathname === '/api/admin/export.json' && method === 'GET') {
        const copy = buildAdminState();
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="subisu-26-backup.json"',
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify(copy, null, 2));
        return;
      }

      if (pathname === '/api/admin/import.json' && method === 'POST') {
        const rawBody = await readJsonBody(req, 10 * 1024 * 1024);
        const body = stripUnsafeKeys(rawBody);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { error: 'Invalid backup JSON object.' });
          return;
        }
        const objKeys = ['meta', 'sections', 'liveStream', 'reactions'];
        const arrKeys = ['executives', 'awardCategories', 'serviceGroups', 'serviceAwardees', 'itinerary', 'wishes', 'feedback'];
        for (const k of objKeys) {
          if (body[k] !== undefined && body[k] && typeof body[k] === 'object' && !Array.isArray(body[k])) {
            store[k] = body[k];
          }
        }
        for (const k of arrKeys) {
          if (body[k] !== undefined && Array.isArray(body[k])) {
            store[k] = body[k];
          }
        }
        await persistStore(true);
        broadcastStateUpdate();
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/admin/reseed-excel' && method === 'POST') {
        if (IS_VERCEL) {
          sendJson(res, 403, { error: 'Excel re-seeding is disabled on serverless deployments.' });
          return;
        }
        const savedAdmin = store.admin;
        const savedAuthConfig = store.authConfig;
        const savedFeedback = store.feedback;
        const savedWishes = store.wishes;
        execFile('python', [path.join(ROOT, 'seed_from_excel.py')], { cwd: ROOT }, async (err, stdout) => {
          if (err) {
            console.error('Re-seed error:', err);
            sendJson(res, 500, { error: 'Failed to re-seed from data.xlsx.' });
            return;
          }
          store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
          store.admin = savedAdmin;
          store.authConfig = savedAuthConfig;
          store.feedback = savedFeedback;
          store.wishes = savedWishes;
          await persistStore(true);
          broadcastStateUpdate();
          sendJson(res, 200, { ok: true, output: stdout.trim() });
        });
        return;
      }

      sendJson(res, 404, { error: 'Admin endpoint not found' });
      return;
    }

    // ==================== UPLOADS & STATIC ====================
    if (pathname.startsWith('/uploads/')) {
      const mediaKey = pathname.slice('/uploads/'.length);
      if (db.isDbEnabled()) {
        const media = await db.loadMediaFromDb(mediaKey);
        if (media) {
          const range = req?.headers?.range;
          const total = media.buffer.length;
          if (range && media.contentType.startsWith('video/')) {
            const m = range.match(/bytes=(\d*)-(\d*)/);
            if (m) {
              const start = m[1] ? parseInt(m[1], 10) : 0;
              const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
              if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
                res.writeHead(206, {
                  'Content-Range': `bytes ${start}-${end}/${total}`,
                  'Accept-Ranges': 'bytes',
                  'Content-Length': end - start + 1,
                  'Content-Type': media.contentType,
                  'Cache-Control': 'public, max-age=86400'
                });
                res.end(media.buffer.subarray(start, end + 1));
                return;
              }
            }
          }
          res.writeHead(200, {
            'Content-Type': media.contentType,
            'Content-Length': total,
            'Accept-Ranges': media.contentType.startsWith('video/') ? 'bytes' : 'none',
            'Cache-Control': 'public, max-age=86400'
          });
          res.end(media.buffer);
          return;
        }
      }
      serveStaticFile(res, UPLOADS_DIR, mediaKey, req);
      return;
    }

    if (pathname === '/' || pathname === '') {
      serveStaticFile(res, PUBLIC_DIR, 'index.html');
      return;
    }
    if (pathname === '/admin') {
      serveStaticFile(res, PUBLIC_DIR, 'admin.html');
      return;
    }
    if (pathname === '/stage') {
      serveStaticFile(res, PUBLIC_DIR, 'stage.html');
      return;
    }

    serveStaticFile(res, PUBLIC_DIR, pathname.slice(1));
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      const msg = err?.message === 'Payload too large' ? 'Payload too large' : err?.message === 'Invalid JSON payload' ? 'Invalid JSON payload' : 'Internal Server Error';
      const code = err?.message === 'Payload too large' ? 413 : err?.message === 'Invalid JSON payload' ? 400 : 500;
      sendJson(res, code, { error: msg });
    }
  }
};

const server = http.createServer(handleRequest);

if (!IS_VERCEL && require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  ====================================================`);
    console.log(`   Subisu 26th Anniversary Celebration Portal`);
    console.log(`   Public Audience : http://localhost:${PORT}`);
    console.log(`   Admin Studio    : http://localhost:${PORT}/admin`);
    console.log(`   LED Stage Mode  : http://localhost:${PORT}/stage`);
    if (!process.env.SUBISU_ADMIN_PASSWORD) {
      console.log(`   [SECURITY] Set SUBISU_ADMIN_PASSWORD env var or rotate password in Admin Studio.`);
    }
    console.log(`  ====================================================\n`);
  });
}

module.exports = handleRequest;
module.exports.default = handleRequest;
