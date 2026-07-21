import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { getAsset, isSea } from 'node:sea';
import {
  execute,
  isExpired,
  makeApi,
  normalizeToken,
  questView
} from './quest-runner.mjs';

const HOST = '127.0.0.1';
const appKey = randomBytes(24).toString('hex');
const htmlSource = isSea() ? getAsset('gui.html', 'utf8') : readFileSync(new URL('./gui.html', import.meta.url), 'utf8');
const html = htmlSource.replaceAll('%%APP_KEY%%', appKey);
let session = null;
let running = false;
let runController = null;

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('Request too large');
  }
  return raw ? JSON.parse(raw) : {};
}

function publicState() {
  if (!session) return { connected: false, running };
  return {
    connected: true,
    running,
    user: session.user,
    quests: session.quests.map(quest => questView(quest))
  };
}

async function loadSession(token) {
  const api = makeApi(token, () => {});
  const user = await api('/users/@me');
  const response = await api('/quests/@me');
  let orbs = null;
  try {
    orbs = (await api('/users/@me/virtual-currency/balance', { version: 'v9' }))?.balance ?? null;
  } catch {}
  return {
    token,
    user: {
      id: user.id,
      name: user.global_name || user.username,
      username: user.username,
      avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.webp?size=96` : null,
      orbs
    },
    quests: (response?.quests ?? []).filter(quest => !isExpired(quest) && !quest?.user_status?.claimed_at)
  };
}

function requireKey(req, res) {
  if (req.headers['x-app-key'] === appKey) return true;
  sendJson(res, 403, { error: 'Forbidden' });
  return false;
}

async function streamRun(req, res) {
  if (!session) return sendJson(res, 401, { error: 'Not connected' });
  if (running) return sendJson(res, 409, { error: 'A run is already active' });

  const { ids = [] } = await readJson(req);
  const selectedIds = new Set(ids.map(String));
  const selected = session.quests.filter(quest => !selectedIds.size || selectedIds.has(quest.id));
  if (!selected.length) return sendJson(res, 400, { error: 'No quests selected' });

  running = true;
  runController = new AbortController();
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Content-Type-Options': 'nosniff'
  });

  const send = event => {
    if (!res.destroyed) res.write(`${JSON.stringify({ time: new Date().toISOString(), ...event })}\n`);
  };
  const api = makeApi(session.token, message => send({ type: 'log', message }));
  let failures = 0;

  send({ type: 'run', state: 'started', total: selected.length });
  try {
    for (const quest of selected) {
      if (runController.signal.aborted) break;
      send({ type: 'quest', quest: questView(quest, 'running') });
      const log = message => {
        send({ type: 'log', questId: quest.id, message });
        send({ type: 'quest', quest: questView(quest, 'running') });
      };
      try {
        await execute(api, quest, log, runController.signal);
        send({ type: 'quest', quest: questView(quest, 'completed') });
      } catch (error) {
        const stopped = runController.signal.aborted;
        if (!stopped) failures++;
        send({ type: 'log', questId: quest.id, level: stopped ? 'warn' : 'error', message: error.message });
        send({ type: 'quest', quest: questView(quest, stopped ? 'stopped' : 'failed') });
      }
    }
  } finally {
    const stopped = runController.signal.aborted;
    running = false;
    runController = null;
    send({ type: 'run', state: stopped ? 'stopped' : 'finished', failures });
    res.end();
  }
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`);

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    });
    return res.end(html);
  }

  if (!url.pathname.startsWith('/api/') || !requireKey(req, res)) return;

  if (req.method === 'GET' && url.pathname === '/api/state') return sendJson(res, 200, publicState());

  if (req.method === 'POST' && url.pathname === '/api/connect') {
    const token = normalizeToken((await readJson(req)).token);
    if (!token) return sendJson(res, 400, { error: 'Token is required' });
    session = await loadSession(token);
    return sendJson(res, 200, publicState());
  }

  if (req.method === 'POST' && url.pathname === '/api/disconnect') {
    runController?.abort();
    session = null;
    return sendJson(res, 200, { connected: false });
  }

  if (req.method === 'POST' && url.pathname === '/api/stop') {
    runController?.abort();
    return sendJson(res, 200, { stopped: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/run') return streamRun(req, res);
  sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(error => {
    const status = /401/.test(error.message) ? 401 : 500;
    if (!res.headersSent) sendJson(res, status, { error: error.message });
    else res.end();
  });
});

server.listen(0, HOST, () => {
  const { port } = server.address();
  const url = `http://${HOST}:${port}/`;
  console.log(`Quest Deck dang chay tai ${url}`);
  console.log('Dong cua so nay de tat GUI va xoa token khoi bo nho.');
  if (!process.argv.includes('--no-open')) {
    execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true });
  }
});

function shutdown() {
  runController?.abort();
  session = null;
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
