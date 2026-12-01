import { completeText } from './ai.js';

const SYSTEM = `Ты — редактор образовательного каталога. По названию, авторам, году, издательству, классу и предмету ты находишь структуру школьного учебника в открытых источниках.
Возвращай только то, что можно подтвердить: официальное оглавление, страницы издательства, каталоги библиотек.
Не выдумывай ISBN, годы и номера параграфов. Не копируй текст учебника дословно: summary — краткий конспект своими словами.
Ответ — строго один JSON-объект без markdown-разметки и пояснений.
Полнота важнее краткости: в JSON должно быть 12–16 разделов, даже если для этого нужно перечислить параграфы по номерам.`;

function buildPrompt(meta) {
  return `Данные учебника:
- Название: ${meta.title}
- Авторы: ${meta.authors || 'не указаны'}
- Год издания: ${meta.year || 'не указан'}
- Издательство: ${meta.publisher || 'не указано'}
- Класс: ${meta.grade || 'не указан'}
- Предмет: ${meta.subject || 'не указан'}

Найди официальное оглавление (1–2 запроса достаточно) и верни JSON:
{
  "title": "уточнённое название",
  "authors": "авторы",
  "year": "год",
  "publisher": "издательство",
  "grade": "класс",
  "subject": "предмет",
  "confidence": 0.0,
  "sections": [{ "title": "§ 1. Название темы", "summary": "одно предложение: что изучается и ключевые формулы" }],
  "sources": [{ "title": "Источник", "url": "https://..." }]
}

Требования:
- 12–16 разделов. Обязательно разбей главы на параграфы: заголовок в формате «§ 7. Квадратные корни», а не только «Глава 2».
- Только реальные темы этой книги, порядок — как в учебнике.
- summary — одно предложение, не длиннее 16 слов, без вводных слов.
- Если уверенность низкая — меньше разделов и confidence меньше 0.5.
- В sources — не больше 3 реально открытых страниц.
- Если учебник не найден, верни "sections": [] и "confidence": 0.`;
}

function envNumber(name, fallback) {
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    const value = Number(process.env[name]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return fallback;
}

/** Насколько ждём веб-поиск, прежде чем собрать структуру по знаниям модели. */
const WEB_TIMEOUT_MS = envNumber('TEXTBOOK_TIMEOUT_MS', 20000);
/** Сколько ждём веб-поиск, прежде чем отдать быстрый ответ модели без ссылок. */
const WEB_BUDGET_MS = envNumber('TEXTBOOK_WEB_BUDGET_MS', 6000);
const MAX_TOKENS = envNumber('TEXTBOOK_MAX_TOKENS', 1800);

function parseJson(text) {
  if (!text) return null;
  const cleaned = String(text)
    .replace(/```json/gi, '```')
    .split('```')
    .join('\n')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function cleanText(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeSections(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((section) => ({
      title: cleanText(section?.title, 160),
      summary: cleanText(section?.summary || section?.body, 400),
    }))
    .filter((section) => section.title)
    .slice(0, 16);
}

function normalizeSources(list) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const url = typeof item === 'string' ? item : item?.url;
    if (!url || !/^https?:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      title: cleanText(typeof item === 'string' ? url : item?.title || url, 160),
      url: String(url).slice(0, 500),
    });
    if (out.length >= 8) break;
  }
  return out;
}

async function askOpenRouterWeb(cfg, prompt, signal, onProgress) {
  const provider = (cfg.providers || []).find((item) => item.name === 'openrouter');
  if (!provider) return null;

  const timeout = AbortSignal.timeout(WEB_TIMEOUT_MS);
  const combined = typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout].filter(Boolean)) : signal || timeout;

  onProgress?.({ stage: 'search', label: 'Ищу оглавление в открытых источниках…' });

  const res = await fetch(`${provider.base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.key}`,
      ...provider.headers,
    },
    body: JSON.stringify({
      model: provider.model,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: prompt },
      ],
      plugins: [{ id: 'web', max_results: 3 }],
      temperature: 0.1,
      max_tokens: MAX_TOKENS,
    }),
    signal: combined,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Веб-поиск недоступен (${res.status}) ${detail.slice(0, 120)}`);
  }

  const json = await res.json();
  const message = json?.choices?.[0]?.message;
  const annotations = Array.isArray(message?.annotations) ? message.annotations : [];
  const sources = annotations
    .map((item) => item?.url_citation)
    .filter(Boolean)
    .map((citation) => ({ title: citation.title || citation.url, url: citation.url }));

  return { text: message?.content || '', sources };
}

function delay(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/** Быстрые модели — первыми: веб-плагин OpenRouter сейчас отвечает дольше, чем нужно. */
function fastConfig(cfg) {
  const rank = (provider) =>
    provider.name === 'gemini' ? 0 : provider.name === 'openai' ? 1 : provider.name === 'groq' ? 2 : 3;
  return { ...cfg, providers: [...(cfg.providers || [])].sort((a, b) => rank(a) - rank(b)) };
}

/** Модель любит отдавать 5–6 глав — добиваем до параграфов вторым коротким запросом. */
async function expandSections(cfg, meta, base, signal) {
  try {
    const text = await completeText(
      fastConfig(cfg),
      {
        system: 'Ты — редактор оглавления школьного учебника. Отвечай одним JSON-объектом без markdown.',
        user: `Учебник: ${meta.title}${meta.authors ? `, ${meta.authors}` : ''}${meta.year ? `, ${meta.year}` : ''}.\nУже есть разделы:\n${base
          .map((section) => `- ${section.title}`)
          .join('\n')}\n\nРазбей их на 12–16 отдельных параграфов в порядке книги. Заголовки — «§ N. Тема». В каждом — summary одним предложением до 14 слов. JSON: {"sections":[{"title":"","summary":""}]}`,
        maxTokens: MAX_TOKENS,
      },
      signal,
    );
    const parsed = parseJson(text);
    return normalizeSections(parsed && parsed.sections);
  } catch {
    return [];
  }
}

function toResult(meta, parsed, sections, sources, grounded) {
  return {
    textbook: {
      title: meta.title || cleanText(parsed.title, 200),
      authors: meta.authors || cleanText(parsed.authors, 200),
      year: meta.year || cleanText(parsed.year, 20),
      publisher: meta.publisher || cleanText(parsed.publisher, 160),
      grade: meta.grade || cleanText(parsed.grade, 20),
      subject: meta.subject || cleanText(parsed.subject, 60),
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5)),
    },
    sections,
    sources,
    grounded,
    note: '',
  };
}

/**
 * Finds a textbook's structure by metadata.
 *
 * Две ветки идут параллельно: быстрый ответ модели и веб-поиск со ссылками.
 * Веб-поиску даётся WEB_BUDGET_MS — если он не успел, отдаём быстрый результат
 * (обычно 2–6 с вместо 40–90 с), а ссылки оставляем пустыми.
 *
 * onProgress получает { stage, label } — сервер отдаёт этапы клиенту в SSE.
 * Returns { textbook, sections, sources, grounded, note } for the user to review.
 */
export async function findTextbook(cfg, meta, signal, onProgress) {
  const prompt = buildPrompt(meta);
  const webController = new AbortController();
  const fastController = new AbortController();
  const abortAll = () => {
    webController.abort();
    fastController.abort();
  };
  if (signal) {
    if (signal.aborted) abortAll();
    else signal.addEventListener('abort', abortAll, { once: true });
  }

  onProgress?.({ stage: 'search', label: 'Ищу оглавление в открытых источниках…' });

  const webTask = (async () => {
    try {
      const web = await askOpenRouterWeb(cfg, prompt, webController.signal);
      if (!web || !web.text) return null;
      const parsed = parseJson(web.text);
      if (!parsed) return null;
      const sections = normalizeSections(parsed.sections);
      if (!sections.length) return null;
      const sources = normalizeSources([
        ...(Array.isArray(parsed.sources) ? parsed.sources : []),
        ...web.sources,
      ]);
      return { parsed, sections, sources, grounded: Boolean(web.sources.length), web: true };
    } catch (err) {
      if (!webController.signal.aborted) console.warn('[textbook] web search failed:', err?.message || err);
      return null;
    }
  })();

  const fastTask = (async () => {
    try {
      const text = await completeText(
        fastConfig(cfg),
        {
          system: SYSTEM,
          user: `${prompt}\n\nВеб-поиск может быть недоступен — используй свои знания об этом учебнике. sources оставь пустым.`,
          maxTokens: MAX_TOKENS,
        },
        fastController.signal,
      );
      const parsed = parseJson(text);
      if (!parsed) return null;
      let sections = normalizeSections(parsed.sections);
      if (!sections.length) return null;
      if (sections.length < 10) {
        onProgress?.({ stage: 'building', label: 'Разбиваю главы на параграфы…' });
        const expanded = await expandSections(cfg, meta, sections, fastController.signal);
        if (expanded.length > sections.length) sections = expanded;
      }
      return { parsed, sections, sources: normalizeSources(parsed.sources), grounded: false, web: false };
    } catch (err) {
      if (!fastController.signal.aborted) console.warn('[textbook] fast outline failed:', err?.message || err);
      return null;
    }
  })();

  let picked = await Promise.race([webTask, delay(WEB_BUDGET_MS, signal).then(() => null)]);
  let lateSources = null;

  if (picked) {
    fastController.abort();
    onProgress?.({
      stage: 'sources',
      label: picked.grounded
        ? `Нашёл ${picked.sources.length} источник(ов), проверяю темы…`
        : 'Проверяю темы по найденному оглавлению…',
    });
  } else {
    onProgress?.({ stage: 'building', label: 'Собираю темы по учебнику…' });
    picked = await fastTask;
    if (picked) {
      // Ответ уже есть — оставляем веб-поиск догонять, чтобы приклеить ссылки позже.
      lateSources = webTask.then((late) =>
        late && late.grounded && late.sources.length ? { sources: late.sources } : null,
      );
    } else {
      picked = await webTask;
    }
  }

  if (!picked) {
    if (signal?.aborted) throw new Error('Поиск отменён');
    throw new Error('Не удалось найти учебник. Уточните автора, год или издательство и попробуйте снова.');
  }

  onProgress?.({ stage: 'done', label: 'Готово' });

  const result = toResult(meta, picked.parsed, picked.sections, picked.sources, picked.grounded);
  if (!picked.grounded) {
    result.note = picked.web
      ? 'Ответ получен без ссылок на источники — проверьте содержание особенно внимательно.'
      : 'Структура собрана по данным модели без веб-поиска. Сверьте темы с учебником перед добавлением.';
  }
  // Не попадает в JSON, но позволяет серверу дослать ссылки в открытый SSE-поток.
  Object.defineProperty(result, 'lateSources', { value: lateSources, enumerable: false });
  return result;
}
