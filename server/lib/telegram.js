/**
 * Telegram bot: long polling, text + photo tasks, AI answers.
 * Started from server.js when TELEGRAM_BOT_TOKEN is set, or standalone: node server/telegram-standalone.js
 */
import { solveText } from './ai.js';

const API = 'https://api.telegram.org/bot';
const MAX_MESSAGE = 4000;

/** Inline keyboard with a Telegram Web App button (HTTPS required by Telegram). */
export function webAppMenu(publicUrl) {
  const url = /^https:\/\//i.test(publicUrl || '') ? publicUrl : 'https://ai-by74jj-preview.freebuff.site/';
  return {
    inline_keyboard: [
      [{ text: '📚 Открыть tr5pl (GDZ)', web_app: { url } }],
      [{ text: '🌐 Открыть в браузере', url }],
    ],
  };
}

export function startTelegramBot({ token, cfg, log = console.log, publicUrl = '' }) {
  if (!token) return { stop() {} };
  let stopped = false;
  let offset = 0;
  const controller = new AbortController();

  async function call(method, payload) {
    const res = await fetch(`${API}${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return res.json();
  }

  async function send(chatId, text, replyMarkup) {
    const chunks = [];
    let rest = text;
    while (rest.length > 0) {
      if (rest.length <= MAX_MESSAGE) {
        chunks.push(rest);
        break;
      }
      let cut = rest.lastIndexOf('\n', MAX_MESSAGE);
      if (cut < MAX_MESSAGE * 0.5) cut = MAX_MESSAGE;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut).replace(/^\n/, '');
    }
    for (let i = 0; i < chunks.length; i++) {
      const payload = { chat_id: chatId, text: chunks[i], disable_web_page_preview: true };
      if (replyMarkup && i === chunks.length - 1) payload.reply_markup = replyMarkup;
      await call('sendMessage', payload).catch(() => {});
    }
  }

  async function downloadPhoto(fileId) {
    const info = await call('getFile', { file_id: fileId });
    if (!info.ok) throw new Error('Не удалось скачать фото');
    if (info.result.file_size && info.result.file_size > 12 * 1024 * 1024) {
      throw new Error('Фото слишком большое (максимум 12 МБ)');
    }
    const url = `https://api.telegram.org/file/bot${token}/${info.result.file_path}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('Не удалось скачать фото');
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = res.headers.get('content-type') || 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  }

  async function handle(update) {
    const msg = update.message || update.edited_message;
    if (!msg) return;
    const chatId = msg.chat.id;
    const text = (msg.text || msg.caption || '').trim();

    if (text === '/start' || text === '/help' || text === '/помощь') {
      await send(
        chatId,
        '👋 Привет! Я tr5pl (GDZ) — решаю домашние задания.\n\n' +
          '• Пришлите текст задачи сообщением\n' +
          '• Или отправьте фото задания\n' +
          '• Можно добавить предмет: «физика: ...»\n\n' +
          'Я отвечу кратким ответом, пошаговым решением и проверкой.\n\n' +
          'В приложении можно добавить свой учебник и выбрать тему — ответы будут по его параграфам.',
        webAppMenu(publicUrl),
      );
      return;
    }
    if (!text && !msg.photo) {
      await send(chatId, 'Пришлите текст задачи или фотографию — и я решу её по шагам.');
      return;
    }

    await call('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
    try {
      const image = msg.photo ? await downloadPhoto(msg.photo[msg.photo.length - 1].file_id) : '';
      const answer = await solveText(
        cfg,
        { text: text.replace(/^\/(solve|реши)\s*/i, ''), image, subject: '', grade: '' },
        controller.signal,
      );
      await send(chatId, answer);
    } catch (err) {
      log('[bot] solve failed:', err?.message || err);
      await send(chatId, '😔 Не получилось решить. Попробуйте ещё раз через минуту или пришлите текст задачи.');
    }
  }

  (async () => {
    const me = await call('getMe', {}).catch(() => null);
    if (me?.ok) log(`[bot] @${me.result.username} запущен`);
    else log('[bot] не удалось проверить токен, продолжаю попытки');

    while (!stopped) {
      try {
        const res = await call('getUpdates', {
          offset,
          timeout: 30,
          allowed_updates: ['message', 'edited_message'],
        });
        if (!res.ok) {
          log('[bot] telegram error:', res.description || res.error_code);
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }
        for (const update of res.result || []) {
          offset = update.update_id + 1;
          handle(update);
        }
      } catch (err) {
        if (stopped) break;
        log('[bot] polling error:', err?.message || err);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  })();

  return {
    stop() {
      stopped = true;
      controller.abort();
    },
  };
}
