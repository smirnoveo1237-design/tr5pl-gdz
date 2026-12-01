/**
 * Cloudflare Workers build of tr5pl (GDZ) (static assets + AI API).
 * Build: bun build worker/index.js --outfile dist/worker.js --format=esm --minify
 */
import { aiConfig, isAiConfigured, streamSolve } from '../server/lib/ai.js';
import { findTextbook } from '../server/lib/textbook.js';

const hits = new Map();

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
  async fetch(request, env) {
    const url = new URL(request.url);
    const cfg = aiConfig(env);

    if (url.pathname === '/api/health') {
      return json({ ok: true, ai: isAiConfigured(cfg), telegram: false });
    }
    if (url.pathname === '/api/config') {
      return json({ ai: isAiConfigured(cfg), model: isAiConfigured(cfg) ? cfg.model : null, telegram: null });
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
