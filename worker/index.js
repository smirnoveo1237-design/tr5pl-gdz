/**
 * Cloudflare Workers build of tr5pl (GDZ) (static assets + AI API).
 * Build: bun build worker/index.js --outfile dist/worker.js --format=esm --minify
 */
import { aiConfig, isAiConfigured, solveText, streamSolve } from '../server/lib/ai.js';
import { findTextbook } from '../server/lib/textbook.js';

const hits = new Map();
const TG_API = 'https://api.telegram.org/bot';
const TG_MAX_MESSAGE = 4000;
const SITE_URL = 'https://tr5pl-gdz.onrender.com/';

/** Inline-клавиатура с кнопкой Web-app на сайт (Telegram требует HTTPS). */
function telegramMenu(publicUrl) {
  const url = /^https:\/\//i.test(publicUrl || '') ? publicUrl : SITE_URL;
  return {
    inline_keyboard: [
      [{ text: '📚 Открыть tr5pl (GDZ)', web_app: { url } }],
      [{ text: '🌐 Открыть в браузере', url }],
    ],
  };
}

function tgCall(token, method, payload) {
  return fetch(`${TG_API}${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((res) => res.json());
}

function chunkText(text, limit = TG_MAX_MESSAGE) {
  const chunks = [];
  let rest = text;
  while (rest.length > 0) {
    if (rest.length <= limit) {
      chunks.push(rest);
      break;
    }
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  return chunks;
}

async function tgSend(token, chatId, text, replyMarkup) {
  const chunks = chunkText(text);
  for (let i = 0; i < chunks.length; i++) {
    const payload = { chat_id: chatId, text: chunks[i], disable_web_page_preview: true };
    if (replyMarkup && i === chunks.length - 1) payload.reply_markup = replyMarkup;
    await tgCall(token, 'sendMessage', payload).catch(() => {});
  }
}

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function tgPhoto(token, fileId) {
  const info = await tgCall(token, 'getFile', { file_id: fileId });
  if (!info.ok) throw new Error('Не удалось скачать фото');
  if (info.result.file_size && info.result.file_size > 12 * 1024 * 1024) {
    throw new Error('Фото слишком большое (максимум 12 МБ)');
  }
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`);
  if (!res.ok) throw new Error('Не удалось скачать фото');
  const bytes = new Uint8Array(await res.arrayBuffer());
  return `data:${res.headers.get('content-type') || 'image/jpeg'};base64,${toBase64(bytes)}`;
}

/** Обработка одного update из вебхука Telegram. */
async function handleTelegramUpdate(env, cfg, update) {
  const token = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const publicUrl = (env.PUBLIC_URL || SITE_URL).trim();
  const msg = update.message || update.edited_message;
  if (!msg || !token) return;
  const chatId = msg.chat.id;
  const text = (msg.text || msg.caption || '').trim();

  if (text === '/start' || text === '/help' || text === '/помощь') {
    await tgSend(
      token,
      chatId,
      '👋 Привет! Я tr5pl (GDZ) — решаю домашние задания.\n\n' +
        '• Пришлите текст задачи сообщением\n' +
        '• Или отправьте фото задания\n' +
        '• Можно добавить предмет: «физика: ...»\n\n' +
        'Я отвечу кратким ответом, пошаговым решением и проверкой.',
      telegramMenu(publicUrl),
    );
    return;
  }
  if (!text && !msg.photo) {
    await tgSend(token, chatId, 'Пришлите текст задачи или фотографию — и я решу её по шагам.');
    return;
  }

  await tgCall(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  try {
    const image = msg.photo ? await tgPhoto(token, msg.photo[msg.photo.length - 1].file_id) : '';
    const answer = await solveText(cfg, {
      text: text.replace(/^\/(solve|реши)\s*/i, ''),
      image,
      subject: '',
      grade: '',
    });
    await tgSend(token, chatId, answer);
  } catch (err) {
    await tgSend(token, chatId, '😔 Не получилось решить. Попробуйте ещё раз через минуту или пришлите текст задачи.');
  }
}

function rateLimit(ip, max = 30, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 2000) hits.delete(hits.keys().next().value);
  return true;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function validate(body) {
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const image = typeof body?.image === 'string' ? body.image : '';
  const subject = typeof body?.subject === 'string' ? body.subject.slice(0, 60) : '';
  const grade = typeof body?.grade === 'string' ? body.grade.slice(0, 20) : '';
  let textbook = null;
  const tb = body?.textbook;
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
  if (!text && !image) throw new Error('Пришлите текст задачи или фотографию');
  if (text.length > 8000) throw new Error('Текст слишком длинный (максимум 8000 символов)');
  if (image) {
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(image)) throw new Error('Неподдерживаемый формат изображения');
    if (image.length > 8 * 1024 * 1024) throw new Error('Изображение слишком большое (максимум ~6 МБ)');
  }
  return { text, image, subject, grade, textbook };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cfg = aiConfig(env);

    if (url.pathname === '/api/telegram') {
      if (request.method !== 'POST') return json({ error: 'Метод не поддерживается' }, 405);
      const secret = (env.TELEGRAM_WEBHOOK_SECRET || '').trim();
      if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
        return json({ error: 'Forbidden' }, 403);
      }
      if (!env.TELEGRAM_BOT_TOKEN) return json({ ok: false, error: 'Бот не настроен' }, 200);
      let update;
      try {
        update = await request.json();
      } catch {
        return json({ ok: true });
      }
      // Отвечаем Telegram не позже 50 с (его таймаут — 60 с), но само решение
      // досылаем до ответа: в Workers фон после ответа не гарантирован.
      const work = handleTelegramUpdate(env, cfg, update).catch(() => {});
      const timeout = new Promise((resolve) => setTimeout(resolve, 50_000));
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work);
      await Promise.race([work, timeout]);
      return json({ ok: true });
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true, ai: isAiConfigured(cfg), telegram: Boolean(env.TELEGRAM_BOT_TOKEN) });
    }
    if (url.pathname === '/api/config') {
      return json({
        ai: isAiConfigured(cfg),
        model: isAiConfigured(cfg) ? cfg.model : null,
        telegram: env.TELEGRAM_BOT_USERNAME || null,
      });
    }
    if (url.pathname === '/api/textbook/find' || url.pathname === '/api/textbook/find/stream') {
      if (request.method !== 'POST') return json({ error: 'Метод не поддерживается' }, 405);
      const ip = request.headers.get('cf-connecting-ip') || 'anon';
      if (!rateLimit(`book:${ip}`, 12)) {
        return json({ error: 'Слишком много поисков учебников. Подождите пару минут.' }, 429);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Некорректный JSON' }, 400);
      }
      const meta = {
        title: typeof body?.title === 'string' ? body.title.trim().slice(0, 200) : '',
        authors: typeof body?.authors === 'string' ? body.authors.trim().slice(0, 200) : '',
        year: typeof body?.year === 'string' ? body.year.trim().slice(0, 20) : '',
        publisher: typeof body?.publisher === 'string' ? body.publisher.trim().slice(0, 160) : '',
        grade: typeof body?.grade === 'string' ? body.grade.trim().slice(0, 20) : '',
        subject: typeof body?.subject === 'string' ? body.subject.trim().slice(0, 60) : '',
      };
      if (meta.title.length < 2) return json({ error: 'Укажите название учебника' }, 400);
      if (url.pathname.endsWith('/stream')) {
        const encoder = new TextEncoder();
        const body = new ReadableStream({
          async start(controller) {
            const send = (event, data) =>
              controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            try {
              const result = await findTextbook(cfg, meta, undefined, (progress) => send('stage', progress));
              const late = result.lateSources;
              send('result', result);
              if (late) {
                const extra = await Promise.race([
                  late,
                  new Promise((resolve) => setTimeout(() => resolve(null), 12000)),
                ]);
                if (extra && extra.sources && extra.sources.length) send('sources', extra);
              }
            } catch (err) {
              send('error', { error: err?.message || 'Не удалось найти учебник' });
            }
            controller.close();
          },
        });
        return new Response(body, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
          },
        });
      }
      try {
        return json(await findTextbook(cfg, meta));
      } catch (err) {
        return json({ error: err?.message || 'Не удалось найти учебник' }, 502);
      }
    }

    if (url.pathname === '/api/solve') {
      if (request.method !== 'POST') return json({ error: 'Метод не поддерживается' }, 405);
      const ip = request.headers.get('cf-connecting-ip') || 'anon';
      if (!rateLimit(ip)) return json({ error: 'Слишком много запросов. Подождите пару минут.' }, 429);

      let task;
      try {
        task = validate(await request.json());
      } catch (err) {
        return json({ error: err.message }, 400);
      }

      const encoder = new TextEncoder();
      const body = new ReadableStream({
        async start(controller) {
          const send = (obj) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          try {
            for await (const delta of streamSolve(cfg, task)) send({ delta });
            send({ done: true });
          } catch (err) {
            send({ error: err?.message || 'Ошибка сервера' });
          }
          controller.close();
        },
      });

      return new Response(body, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        },
      });
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'Не найдено' }, 404);

    return env.ASSETS.fetch(request);
  },
};
