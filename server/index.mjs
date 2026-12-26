import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_PATH = resolve(process.env.DB_PATH ?? './.data/neko-flow-server.sqlite3');
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';
const ONLINE_WINDOW_MS = 90_000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    avatar_seed TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    focus_status TEXT NOT NULL DEFAULT 'idle',
    pet_level INTEGER NOT NULL DEFAULT 1,
    pet_mood TEXT NOT NULL DEFAULT 'content',
    today_focus_minutes INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
  CREATE TABLE IF NOT EXISTS friend_requests (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_request_pair
    ON friend_requests(requester_id, addressee_id);
  CREATE TABLE IF NOT EXISTS friendships (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY(user_id, friend_id)
  );
  CREATE TABLE IF NOT EXISTS interactions (
    id TEXT PRIMARY KEY,
    from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK(type IN ('wave', 'cheer', 'gift', 'poke')),
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_interactions_to_user ON interactions(to_user_id, created_at);
`);

const streams = new Map();
const allowedInteractionTypes = new Set(['wave', 'cheer', 'gift', 'poke']);

const nowIso = () => new Date().toISOString();
const isOnline = (lastSeenAt) => Date.now() - Date.parse(lastSeenAt) <= ONLINE_WINDOW_MS;
const json = (res, status, payload) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(payload));
};
const fail = (res, status, message) => json(res, status, { error: message });

const normalizeName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
const safeName = (value) => normalizeName(value) || `Neko ${Math.floor(1000 + Math.random() * 9000)}`;

const getUserById = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const publicUser = (user) => ({
  id: user.id,
  displayName: user.display_name,
  avatarSeed: user.avatar_seed,
  focusStatus: user.focus_status,
  petLevel: user.pet_level,
  petMood: user.pet_mood,
  todayFocusMinutes: user.today_focus_minutes,
  lastSeenAt: user.last_seen_at,
  online: isOnline(user.last_seen_at),
});

const tokenFromRequest = (req) => {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return undefined;
  return header.slice('Bearer '.length).trim();
};

const authenticatedUser = (req) => {
  const token = tokenFromRequest(req);
  if (!token) return undefined;
  const session = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?').get(token);
  if (!session || Date.parse(session.expires_at) <= Date.now()) return undefined;
  return getUserById(session.user_id);
};

const readBody = async (req) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('request body too large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

const emit = (userId, event, payload) => {
  const recipients = streams.get(userId);
  if (!recipients) return;
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const response of recipients) response.write(message);
};

const addStream = (userId, response) => {
  const current = streams.get(userId) ?? new Set();
  current.add(response);
  streams.set(userId, current);
  return () => {
    current.delete(response);
    if (current.size === 0) streams.delete(userId);
  };
};

const requireUser = (req, res) => {
  const user = authenticatedUser(req);
  if (!user) {
    fail(res, 401, 'valid bearer token required');
    return undefined;
  }
  return user;
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': CORS_ORIGIN,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return;
  }
  if (url.pathname === '/healthz') {
    json(res, 200, { status: 'ok', service: 'neko-flow-social', time: nowIso() });
    return;
  }

  try {
    if (req.method === 'POST' && url.pathname === '/v1/auth/anonymous') {
      const body = await readBody(req);
      const createdAt = nowIso();
      const user = {
        id: randomUUID(),
        displayName: safeName(body.displayName),
        avatarSeed: randomUUID().slice(0, 8),
      };
      db.prepare(
        `INSERT INTO users(id, display_name, avatar_seed, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(user.id, user.displayName, user.avatarSeed, createdAt, createdAt);
      const token = randomUUID() + randomUUID().replaceAll('-', '');
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      db.prepare('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(token, user.id, createdAt, expiresAt);
      json(res, 201, { token, expiresAt, user: publicUser(getUserById(user.id)) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/events') {
      const user = requireUser(req, res);
      if (!user) return;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': CORS_ORIGIN,
      });
      res.write(`event: ready\ndata: ${JSON.stringify({ userId: user.id })}\n\n`);
      const remove = addStream(user.id, res);
      req.on('close', remove);
      return;
    }

    const user = requireUser(req, res);
    if (!user) return;

    if (req.method === 'GET' && url.pathname === '/v1/me') {
      json(res, 200, { user: publicUser(user) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/presence') {
      const body = await readBody(req);
      const focusStatus = ['idle', 'running', 'paused', 'finished'].includes(body.focusStatus) ? body.focusStatus : 'idle';
      const petLevel = Math.max(1, Math.min(999, Number(body.petLevel) || 1));
      const todayFocusMinutes = Math.max(0, Math.min(1440, Number(body.todayFocusMinutes) || 0));
      const updatedAt = nowIso();
      db.prepare(
        `UPDATE users SET last_seen_at = ?, focus_status = ?, pet_level = ?, pet_mood = ?, today_focus_minutes = ? WHERE id = ?`,
      ).run(updatedAt, focusStatus, petLevel, String(body.petMood ?? 'content').slice(0, 24), todayFocusMinutes, user.id);
      json(res, 200, { user: publicUser(getUserById(user.id)) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/users/search') {
      const query = normalizeName(url.searchParams.get('q')).toLowerCase();
      if (query.length < 2) {
        json(res, 200, { users: [] });
        return;
      }
      const users = db.prepare(
        `SELECT * FROM users WHERE id != ? AND lower(display_name) LIKE ? ORDER BY last_seen_at DESC LIMIT 20`,
      ).all(user.id, `%${query}%`);
      json(res, 200, { users: users.map(publicUser) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/friends') {
      const friends = db.prepare(
        `SELECT u.* FROM users u JOIN friendships f ON f.friend_id = u.id WHERE f.user_id = ? ORDER BY u.last_seen_at DESC`,
      ).all(user.id);
      json(res, 200, { friends: friends.map(publicUser) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/friends/requests') {
      const requests = db.prepare(
        `SELECT r.*, u.display_name, u.avatar_seed FROM friend_requests r
         JOIN users u ON u.id = CASE WHEN r.requester_id = ? THEN r.addressee_id ELSE r.requester_id END
         WHERE (r.requester_id = ? OR r.addressee_id = ?) AND r.status = 'pending'
         ORDER BY r.created_at DESC`,
      ).all(user.id, user.id, user.id);
      json(res, 200, {
        requests: requests.map((request) => ({
          id: request.id,
          direction: request.requester_id === user.id ? 'outgoing' : 'incoming',
          status: request.status,
          createdAt: request.created_at,
          user: {
            id: request.requester_id === user.id ? request.addressee_id : request.requester_id,
            displayName: request.display_name,
            avatarSeed: request.avatar_seed,
          },
        })),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/friends/requests') {
      const body = await readBody(req);
      const target = getUserById(String(body.userId ?? ''));
      if (!target || target.id === user.id) {
        fail(res, 400, 'friend target is invalid');
        return;
      }
      const alreadyFriends = db.prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?').get(user.id, target.id);
      if (alreadyFriends) {
        fail(res, 409, 'already friends');
        return;
      }
      const existing = db.prepare(
        `SELECT * FROM friend_requests WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?) ORDER BY created_at DESC LIMIT 1`,
      ).get(user.id, target.id, target.id, user.id);
      if (existing?.status === 'pending') {
        fail(res, 409, 'friend request already pending');
        return;
      }
      const createdAt = nowIso();
      const requestId = existing?.id ?? randomUUID();
      if (existing) {
        db.prepare(
          `UPDATE friend_requests SET requester_id = ?, addressee_id = ?, status = 'pending', updated_at = ? WHERE id = ?`,
        ).run(user.id, target.id, createdAt, existing.id);
      } else {
        db.prepare(
          `INSERT INTO friend_requests(id, requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)`,
        ).run(requestId, user.id, target.id, createdAt, createdAt);
      }
      emit(target.id, 'friend-request', { id: requestId, from: publicUser(user) });
      json(res, 201, { id: requestId, status: 'pending' });
      return;
    }

    const requestMatch = url.pathname.match(/^\/v1\/friends\/requests\/([^/]+)$/);
    if (req.method === 'POST' && requestMatch) {
      const body = await readBody(req);
      const action = body.action === 'accept' ? 'accepted' : body.action === 'decline' ? 'declined' : undefined;
      const request = db.prepare('SELECT * FROM friend_requests WHERE id = ? AND addressee_id = ? AND status = \'pending\'').get(requestMatch[1], user.id);
      if (!request || !action) {
        fail(res, 400, 'friend request action is invalid');
        return;
      }
      const updatedAt = nowIso();
      db.exec('BEGIN');
      try {
        db.prepare('UPDATE friend_requests SET status = ?, updated_at = ? WHERE id = ?').run(action, updatedAt, request.id);
        if (action === 'accepted') {
          db.prepare('INSERT OR IGNORE INTO friendships(user_id, friend_id, created_at) VALUES (?, ?, ?)').run(user.id, request.requester_id, updatedAt);
          db.prepare('INSERT OR IGNORE INTO friendships(user_id, friend_id, created_at) VALUES (?, ?, ?)').run(request.requester_id, user.id, updatedAt);
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      emit(request.requester_id, 'friend-request-updated', { id: request.id, status: action, user: publicUser(user) });
      json(res, 200, { id: request.id, status: action });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/interactions') {
      const since = url.searchParams.get('since') ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const interactions = db.prepare(
        `SELECT i.*, u.display_name, u.avatar_seed FROM interactions i JOIN users u ON u.id = i.from_user_id
         WHERE i.to_user_id = ? AND i.created_at > ? ORDER BY i.created_at DESC LIMIT 100`,
      ).all(user.id, since);
      json(res, 200, {
        interactions: interactions.map((item) => ({
          id: item.id,
          type: item.type,
          message: item.message,
          createdAt: item.created_at,
          from: { id: item.from_user_id, displayName: item.display_name, avatarSeed: item.avatar_seed },
        })),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/interactions') {
      const body = await readBody(req);
      const target = getUserById(String(body.toUserId ?? ''));
      const type = String(body.type ?? 'wave');
      if (!target || target.id === user.id || !allowedInteractionTypes.has(type)) {
        fail(res, 400, 'interaction is invalid');
        return;
      }
      const friends = db.prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?').get(user.id, target.id);
      if (!friends) {
        fail(res, 403, 'you can interact with friends only');
        return;
      }
      const interaction = { id: randomUUID(), type, message: normalizeName(body.message).slice(0, 120), createdAt: nowIso() };
      db.prepare(
        `INSERT INTO interactions(id, from_user_id, to_user_id, type, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(interaction.id, user.id, target.id, interaction.type, interaction.message, interaction.createdAt);
      emit(target.id, 'interaction', { ...interaction, from: publicUser(user) });
      json(res, 201, interaction);
      return;
    }

    fail(res, 404, 'route not found');
  } catch (error) {
    console.error('[neko-flow-social]', error);
    fail(res, 400, error instanceof SyntaxError ? 'invalid JSON' : error.message ?? 'request failed');
  }
});

const keepAlive = setInterval(() => {
  for (const recipients of streams.values()) {
    for (const response of recipients) response.write(': keep-alive\n\n');
  }
}, 25_000);

server.on('close', () => clearInterval(keepAlive));
server.listen(PORT, HOST, () => {
  console.log(`Neko Flow social server listening on http://${HOST}:${PORT}`);
  console.log(`SQLite database at ${DB_PATH}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
