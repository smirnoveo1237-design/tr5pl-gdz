import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { aiConfig, isAiConfigured, streamSolve } from './lib/ai.js';
import { findTextbook } from './lib/textbook.js';
import { startTelegramBot } from './lib/telegram.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

// ---------- tiny .env loader (no dependencies) ----------
function loadEnv() {
  for (const name of ['.env', '.env.local']) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let value = m[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[m[1]]) process.env[m[1]] = value;
    }
  }
}
loadEnv();

const cfg = aiConfig();
const rawPort = Number(process.env.PORT || 3000);
const PORT = Number.isInteger(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : 3000;
// На Render/Heroku/PaaS порт выдаёт платформа, и слушать нужно 0.0.0.0.
const PLATFORM = Boolean(process.env.RENDER || process.env.DYNO || process.env.FLY_APP_NAME || process.env.RAILWAY_ENVIRONMENT);
const HOST = process.env.HOST || (PLATFORM ? '0.0.0.0' : '127.0.0.1');
const TELEGRAM_BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TELEGRAM_BOT_USERNAME = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; connect-src 'self'; style-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
};

// ---------- static files (cached + compressed) ----------
const staticCache = new Map();

async function loadStatic(relPath) {
  const filePath = path.join(PUBLIC, relPath);
  const stat = await fsp.stat(filePath);
  if (!stat.isFile()) throw new Error('not a file');
  const key = `${filePath}:${stat.mtimeMs}:${stat.size}`;
  const cached = staticCache.get(filePath);
  if (cached && cached.key === key) return cached;

  const raw = await fsp.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const compressible = /^(text\/|application\/(json|manifest\+json|xml|javascript)|image\/svg)/.test(type);
  const entry = {
    key,
    type,
    etag: `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`,
    raw,
    gzip: compressible && raw.length > 1024 ? zlib.gzipSync(raw, { level: 6 }) : null,
    brotli: compressible && raw.length > 1024 ? zlib.brotliCompressSync(raw) : null,
  };
  staticCache.set(filePath, entry);
  if (staticCache.size > 200) staticCache.delete(staticCache.keys().next().value);
  return entry;
}

function cacheControl(relPath) {
  if (relPath === 'sw.js' || relPath.endsWith('.html') || relPath === '') return 'no-cache';
  if (relPath.startsWith('icons/') || relPath.endsWith('.webmanifest')) return 'public, max-age=604800';
  if (relPath.endsWith('.js') || relPath.endsWith('.css')) return 'public, max-age=300';
  return 'public, max-age=3600';
}

async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  if (rel.includes('\0')) return sendText(res, 400, 'Bad request');

  let entry;
  try {
    entry = await loadStatic(rel);
  } catch {
    // SPA fallback for extension-less paths, 404 for assets
    if (!path.extname(rel)) {
      try {
        entry = await loadStatic('index.html');
        rel = 'index.html';
      } catch {
        return sendText(res, 404, 'Not found');
      }
    } else {
      return sendText(res, 404, 'Not found');
    }
  }

  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': entry.type,
    'Cache-Control': cacheControl(rel),
    ETag: entry.etag,
    Vary: 'Accept-Encoding',
  };

  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, headers);
    return res.end();
  }

  let body = entry.raw;
  const accept = String(req.headers['accept-encoding'] || '');
  if (entry.brotli && /\bbr\b/.test(accept)) {
    body = entry.brotli;
    headers['Content-Encoding'] = 'br';
  } else if (entry.gzip && /\bgzip\b/.test(accept)) {
    body = entry.gzip;
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
  });
  res.end(body);
}

function sendText(res, status, text) {
  const body = Buffer.from(text);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
  });
  res.end(body);
}

function readBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Слишком большое изображение (максимум 12 МБ)'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(Object.assign(new Error('Некорректный JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// ---------- simple per-IP rate limit ----------
const hits = new Map();
function rateLimit(ip, max = 30, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value);
  return true;
}

function validateTask(body) {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const image = typeof body.image === 'string' ? body.image : '';
  const subject = typeof body.subject === 'string' ? body.subject.slice(0, 60) : '';
  const grade = typeof body.grade === 'string' ? body.grade.slice(0, 20) : '';

  let textbook = null;
  const tb = body.textbook;
  if (tb && typeof tb === 'object' && typeof tb.context === 'string' && tb.context.trim()) {
    textbook = {
      title: typeof tb.title === 'string' ? tb.title.slice(0, 200) : 'Учебник',
      authors: typeof tb.authors === 'string' ? tb.authors.slice(0, 200) : '',
      year: typeof tb.year === 'string' ? tb.year.slice(0, 20) : '',
      publisher: typeof tb.publisher === 'string' ? tb.publisher.slice(0, 160) : '',
      subject: typeof tb.subject === 'string' ? tb.subject.slice(0, 60) : '',
      grade: typeof tb.grade === 'string' ? tb.grade.slice(0, 20) : '',
      topic: typeof tb.topic === 'string' ? tb.topic.slice(0, 200) : '',
      context: tb.context.slice(0, 7000),
    };
  }

  if (!text && !image) throw Object.assign(new Error('Пришлите текст задачи или фотографию'), { status: 400 });
  if (text.length > 8000) throw Object.assign(new Error('Текст слишком длинный (максимум 8000 символов)'), { status: 400 });
  if (image) {
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(image)) {
      throw Object.assign(new Error('Неподдерживаемый формат изображения'), { status: 400 });
    }
    if (image.length > 8 * 1024 * 1024) {
      throw Object.assign(new Error('Изображение слишком большое (максимум ~6 МБ)'), { status: 413 });
    }
  }
  return { text, image, subject, grade, textbook };
}

function readTextbookMeta(body) {
  return {
    title: typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '',
    authors: typeof body.authors === 'string' ? body.authors.trim().slice(0, 200) : '',
    year: typeof body.year === 'string' ? body.year.trim().slice(0, 20) : '',
    publisher: typeof body.publisher === 'string' ? body.publisher.trim().slice(0, 160) : '',
    grade: typeof body.grade === 'string' ? body.grade.trim().slice(0, 20) : '',
    subject: typeof body.subject === 'string' ? body.subject.trim().slice(0, 60) : '',
  };
}

async function handleTextbookStream(req, res, meta) {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 15000);

  try {
    const result = await findTextbook(cfg, meta, controller.signal, (progress) => send('stage', progress));
    const late = result.lateSources;
    send('result', result);
    if (late) {
      // Ссылки из веб-поиска догоняют уже после ответа — клиент допишет их сам.
      const extra = await Promise.race([late, new Promise((resolve) => setTimeout(() => resolve(null), 14000))]);
      if (extra && extra.sources && extra.sources.length) send('sources', extra);
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error('[textbook]', err?.message || err);
      send('error', { error: err?.message || 'Не удалось найти учебник' });
    }
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}

async function handleSolve(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
  if (!rateLimit(ip)) {
    return sendJson(res, 429, { error: 'Слишком много запросов. Подождите пару минут.' });
  }

  const body = await readBody(req);
  const task = validateTask(body);

  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    for await (const delta of streamSolve(cfg, task, controller.signal)) {
      res.write(`data: ${JSON.stringify({ delta })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error('[solve]', err?.message || err);
      res.write(`data: ${JSON.stringify({ error: err?.message || 'Ошибка сервера' })}\n\n`);
    }
  }
  res.end();
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        ai: isAiConfigured(cfg),
        telegram: Boolean(TELEGRAM_BOT_USERNAME),
        uptime: Math.round(process.uptime()),
      });
    }

    if (pathname === '/api/config') {
      return sendJson(res, 200, {
        ai: isAiConfigured(cfg),
        model: isAiConfigured(cfg) ? cfg.model : null,
        telegram: TELEGRAM_BOT_USERNAME || null,
      });
    }

    if (pathname === '/api/textbook/find' || pathname === '/api/textbook/find/stream') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Метод не поддерживается' });
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
      if (!rateLimit(`book:${ip}`, 12)) {
        return sendJson(res, 429, { error: 'Слишком много поисков учебников. Подождите пару минут.' });
      }
      const body = await readBody(req, 64 * 1024);
      const meta = readTextbookMeta(body);
      if (meta.title.length < 2) return sendJson(res, 400, { error: 'Укажите название учебника' });
      if (pathname.endsWith('/stream')) return await handleTextbookStream(req, res, meta);
      try {
        return sendJson(res, 200, await findTextbook(cfg, meta));
      } catch (err) {
        console.error('[textbook]', err?.message || err);
        return sendJson(res, 502, { error: err?.message || 'Не удалось найти учебник' });
      }
    }

    if (pathname === '/api/solve') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Метод не поддерживается' });
      return await handleSolve(req, res);
    }

    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Не найдено' });

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'Метод не поддерживается' });
    }

    await serveStatic(req, res, pathname);
    if (process.env.NODE_ENV !== 'production') {
      console.log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`);
    }
  } catch (err) {
    console.error('[http]', err?.message || err);
    if (!res.headersSent) sendJson(res, err?.status || 500, { error: err?.message || 'Внутренняя ошибка' });
    else res.end();
  }
});

server.headersTimeout = 65_000;
server.requestTimeout = 120_000;

// ---------- авто-пингер для бесплатных хостингов ----------
// Render усыпляет free-инстанс после 15 минут без входящих запросов. Раз в
// KEEP_ALIVE_INTERVAL_MS сервер сам дёргает свой /api/health через публичный URL —
// запрос идёт через прокси хостинга и считается активностью.
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://tr5pl-gdz.onrender.com/').trim();
const KEEP_ALIVE = String(process.env.KEEP_ALIVE ?? 'on').toLowerCase() !== 'off';
const KEEP_ALIVE_INTERVAL_MS = Math.max(60_000, Number(process.env.KEEP_ALIVE_INTERVAL_MS) || 240_000);

function startKeepAlive() {
  if (!KEEP_ALIVE || !/^https?:\/\//i.test(PUBLIC_URL)) return;
  let target;
  try {
    target = new URL('api/health', PUBLIC_URL.endsWith('/') ? PUBLIC_URL : `${PUBLIC_URL}/`).toString();
  } catch {
    return;
  }
  let failures = 0;
  const timer = setInterval(async () => {
    try {
      const res = await fetch(target, {
        headers: { 'user-agent': 'tr5pl-keepalive' },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        if (failures) console.log(`[keep-alive] снова на связи (${failures} промахов)`);
        failures = 0;
      } else {
        failures += 1;
      }
    } catch {
      failures += 1;
    }
  }, KEEP_ALIVE_INTERVAL_MS);
  timer.unref();
  console.log(`[keep-alive] ${target} каждые ${Math.round(KEEP_ALIVE_INTERVAL_MS / 60000)} мин`);
}

server.listen(PORT, HOST, () => {
  const address = server.address();
  const shownPort = address && typeof address === 'object' ? address.port : PORT;
  console.log(`tr5pl (GDZ): http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${shownPort}`);
  console.log(`ИИ: ${isAiConfigured(cfg) ? `включён (${cfg.model})` : 'демо-режим — задайте OPENAI_API_KEY'}`);
  console.log(`Telegram: ${TELEGRAM_BOT_TOKEN ? 'запускаю бота' : 'выключен'}`);
  if (TELEGRAM_BOT_TOKEN) {
    startTelegramBot({
      token: TELEGRAM_BOT_TOKEN,
      cfg,
      publicUrl: PUBLIC_URL,
      log: console.log,
    });
  }
  startKeepAlive();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
