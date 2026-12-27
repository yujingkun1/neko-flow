import { spawn } from 'node:child_process';
import { unlink } from 'node:fs/promises';

const port = 8798;
const dbPath = `/tmp/neko-flow-social-smoke-${process.pid}.sqlite3`;
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: dbPath },
  stdio: 'ignore',
});

const api = async (path, options = {}) => {
  const response = await fetch(base + path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(body)}`);
  return body;
};

try {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      if ((await api('/healthz')).status === 'ok') break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (attempt === 49) throw new Error('social server did not become ready');
  }
  const alice = await api('/v1/auth/anonymous', { method: 'POST', body: JSON.stringify({ displayName: 'Alice' }) });
  const bob = await api('/v1/auth/anonymous', { method: 'POST', body: JSON.stringify({ displayName: 'Bob' }) });
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const search = await api('/v1/users/search?q=Bob', { headers: auth(alice.token) });
  await api('/v1/friends/requests', { method: 'POST', headers: auth(alice.token), body: JSON.stringify({ userId: search.users[0].id }) });
  const incoming = await api('/v1/friends/requests', { headers: auth(bob.token) });
  await api(`/v1/friends/requests/${incoming.requests[0].id}`, { method: 'POST', headers: auth(bob.token), body: JSON.stringify({ action: 'decline' }) });
  await api('/v1/friends/requests', { method: 'POST', headers: auth(alice.token), body: JSON.stringify({ userId: bob.user.id }) });
  const retry = await api('/v1/friends/requests', { headers: auth(bob.token) });
  await api(`/v1/friends/requests/${retry.requests[0].id}`, { method: 'POST', headers: auth(bob.token), body: JSON.stringify({ action: 'accept' }) });
  await api('/v1/presence', {
    method: 'POST',
    headers: auth(alice.token),
    body: JSON.stringify({ focusStatus: 'running', petLevel: 4, petMood: 'focused', todayFocusMinutes: 32, petState: { species: 'mimi', hunger: 61, affection: 17, energy: 84, coins: 123, action: 'focus' } }),
  });
  const bobBeforeInteraction = await api('/v1/me', { headers: auth(bob.token) });
  const interactionResult = await api('/v1/interactions', { method: 'POST', headers: auth(alice.token), body: JSON.stringify({ toUserId: bob.user.id, type: 'cheer', message: '加油' }) });
  const bobAfterInteraction = await api('/v1/me', { headers: auth(bob.token) });
  const friends = await api('/v1/friends', { headers: auth(bob.token) });
  const interactions = await api('/v1/interactions', { headers: auth(bob.token) });
  if (friends.friends.length !== 1 || friends.friends[0].pet.species !== 'mimi' || interactions.interactions[0].type !== 'cheer' || interactionResult.petState.affection <= bobBeforeInteraction.user.pet.affection || bobAfterInteraction.user.pet.affection <= bobBeforeInteraction.user.pet.affection || bobAfterInteraction.user.pet.action !== 'cheer') throw new Error('social smoke assertion failed');
  console.log('social smoke passed');
} finally {
  child.kill('SIGTERM');
  await new Promise((resolve) => child.once('exit', resolve));
  await unlink(dbPath).catch(() => undefined);
  await unlink(`${dbPath}-wal`).catch(() => undefined);
  await unlink(`${dbPath}-shm`).catch(() => undefined);
}
