/**
 * Runtime-agnostic AI client (Node 18+, Bun, Cloudflare Workers).
 * Multi-provider chain, all OpenAI-compatible:
 *   text:   Groq → OpenRouter → Gemini → generic OpenAI
 *   vision: OpenRouter → Gemini → generic OpenAI
 * Falls back automatically on invalid key, rate limit or provider outage.
 */

const DEFAULT_OPENAI_BASE = 'https://freebuff.com/api/v1/paid';
const OPENROUTER_VISION_DEFAULT = 'nvidia/nemotron-3.5-super-vl:free';
const GROQ_DEFAULT = 'openai/gpt-oss-120b';
const OPENROUTER_DEFAULT = 'nvidia/nemotron-3-ultra-550b-a55b:free';
const GEMINI_DEFAULT = 'gemini-3.5-flash-lite';

function envValue(name, env) {
  if (env && env[name]) return String(env[name]).trim();
  if (typeof process !== 'undefined' && process.env && process.env[name]) return String(process.env[name]).trim();
  return '';
}

function provider({ name, base, key, model, visionModel, vision = false, headers = {} }) {
  const cleanBase = (base || '').replace(/\/+$/, '');
  return { name, base: cleanBase, key, model: model || '', visionModel: visionModel || model || '', vision, headers };
}

export function aiConfig(env = {}) {
  const providers = [];

  const groqKey = envValue('GROQ_API_KEY', env);
  if (groqKey) {
    providers.push(
      provider({
        name: 'groq',
        base: envValue('GROQ_BASE_URL', env) || 'https://api.groq.com/openai/v1',
        key: groqKey,
        model: envValue('GROQ_MODEL', env) || GROQ_DEFAULT,
        vision: false,
      }),
    );
  }

  const openrouterKey = envValue('OPENROUTER_API_KEY', env);
  if (openrouterKey) {
    providers.push(
      provider({
        name: 'openrouter',
        base: 'https://openrouter.ai/api/v1',
        key: openrouterKey,
        model: envValue('OPENROUTER_MODEL', env) || OPENROUTER_DEFAULT,
        visionModel: envValue('OPENROUTER_VISION_MODEL', env) || OPENROUTER_VISION_DEFAULT,
        vision: true,
        headers: { 'HTTP-Referer': 'https://ai-by74jj-preview.freebuff.site', 'X-Title': 'GDZ AI' },
      }),
    );
  }

  const geminiKey = envValue('GEMINI_API_KEY', env);
  if (geminiKey) {
    const geminiModel = envValue('GEMINI_MODEL', env) || envValue('GEMINI_MODELS', env).split(',')[0].trim() || GEMINI_DEFAULT;
    providers.push(
      provider({
        name: 'gemini',
        base: 'https://generativelanguage.googleapis.com/v1beta/openai',
        key: geminiKey,
        model: geminiModel,
        vision: true,
      }),
    );
  }

  const openaiKey = envValue('OPENAI_API_KEY', env);
  if (openaiKey) {
    providers.push(
      provider({
        name: 'openai',
        base: envValue('OPENAI_BASE_URL', env) || DEFAULT_OPENAI_BASE,
        key: openaiKey,
        model: envValue('OPENAI_MODEL', env) || 'gpt-4o-mini',
        vision: true,
      }),
    );
  }

  return { providers, model: providers[0]?.model || null };
}

export function isAiConfigured(cfg) {
  return Boolean(cfg && Array.isArray(cfg.providers) && cfg.providers.length);
}

export const SYSTEM_PROMPT = `Ты — «ГДЗ AI», опытный школьный учитель-эксперт по всем предметам (1–11 класс).
Твоя задача — решать домашние задания по тексту или фотографии.

Правила ответа:
1. Начни с раздела «### Краткий ответ» — одна строка с итогом.
2. Затем «### Решение» — пошагово, с формулами и вычислениями. Каждый шаг нумеруй.
3. Затем «### Проверка» — короткая проверка результата.
4. Если на фото несколько задач — реши каждую по порядку, подписывая «Задача 1», «Задача 2».
5. Если условие нечитаемо или его не хватает — задай один короткий уточняющий вопрос вместо выдумывания.
6. Пиши по-русски (кроме заданий по иностранному языку). Формулы — обычным текстом или Unicode (×, ÷, √, ², ³, π).
7. Категорически запрещён LaTeX: никаких \( \), \[ \], \frac, \dfrac, \sqrt, \cdot, x_{1}. Пиши так: x₁ = 3, x₂ = 0,5, √25 = 5, D = b² − 4ac.
8. Будь кратким и точным: без воды, без повторения условия целиком.`;

export function buildMessages({ text, image, subject, grade, textbook }) {
  const meta = [];
  if (subject) meta.push(`Предмет: ${subject}`);
  if (grade) meta.push(`Класс: ${grade}`);

  const parts = [];
  if (text) {
    parts.push({ type: 'text', text: `${meta.join('\n')}${meta.length ? '\n\n' : ''}Задача:\n${text}` });
  } else {
    parts.push({
      type: 'text',
      text: `${meta.join('\n')}${meta.length ? '\n\n' : ''}Реши задачу с фотографии. Сначала перепиши условие, затем реши по шагам.`,
    });
  }
  if (image) parts.push({ type: 'image_url', image_url: { url: image } });

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];

  if (textbook && textbook.context) {
    const heading = [
      `Учебник: «${textbook.title || 'без названия'}»`,
      textbook.authors ? `Авторы: ${textbook.authors}` : '',
      textbook.year ? `Год: ${textbook.year}` : '',
      textbook.publisher ? `Издательство: ${textbook.publisher}` : '',
      textbook.grade ? `Класс: ${textbook.grade}` : '',
      textbook.topic ? `Тема/параграф: ${textbook.topic}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    messages.push({
      role: 'system',
      content: `${heading}\n\nМатериал учебника (фрагмент):\n${textbook.context}\n\nОпирайся на этот материал: используй его термины, обозначения, порядок рассуждений и оформление. В ответе укажи, по какому параграфу/теме решаешь. Если в материале нет нужных данных — реши стандартным способом и явно отметь, что вышло за рамки фрагмента.`,
    });
  }

  messages.push({ role: 'user', content: parts });
  return messages;
}

function providersFor(cfg, input) {
  const list = cfg.providers || [];
  return input && input.image ? list.filter((p) => p.vision) : list.slice();
}

async function postChat(p, body, signal) {
  let res;
  try {
    res = await fetch(`${p.base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${p.key}`,
        ...p.headers,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    const e = new Error(`Сеть недоступна (${p.name})`);
    e.status = 503;
    throw e;
  }

  if (!res.ok) {
    let detail = '';
    try {
      const raw = await res.text();
      const parsed = JSON.parse(raw);
      detail = parsed?.error?.message || parsed?.message || raw.slice(0, 200);
    } catch {
      /* ignore */
    }
    const e = new Error(
      res.status === 401
        ? `Ключ провайдера ${p.name} недействителен`
        : res.status === 429
          ? `Лимит запросов ${p.name}`
          : res.status === 404
            ? `Модель ${p.name} недоступна`
            : `Ошибка ${p.name} (${res.status})`,
    );
    e.status = res.status;
    e.detail = String(detail || '').slice(0, 200);
    throw e;
  }
  return res;
}

function requestBody(p, input, stream) {
  const useVision = Boolean(input.image) && p.vision;
  const model = useVision && p.visionModel ? p.visionModel : p.model;
  return {
    model,
    stream,
    temperature: 0.2,
    max_tokens: 2400,
    messages: buildMessages(input),
  };
}

/** Streams solution text chunks, switching providers before the first token if one fails. */
export async function* streamSolve(cfg, input, signal) {
  if (!isAiConfigured(cfg)) {
    yield* demoStream(input, signal);
    return;
  }

  const providers = providersFor(cfg, input);
  if (!providers.length) {
    throw new Error('Для решения по фото нужен vision-провайдер: добавьте OPENROUTER_API_KEY или GEMINI_API_KEY.');
  }

  const errors = [];
  for (const p of providers) {
    let started = false;
    try {
      const res = await postChat(p, requestBody(p, input, true), signal);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload);
            const delta = json?.choices?.[0]?.delta?.content;
            if (delta) {
              started = true;
              yield delta;
            }
          } catch {
            /* partial JSON */
          }
        }
      }
      if (started) return;
      errors.push(`${p.name}: пустой ответ`);
    } catch (err) {
      if (signal?.aborted) return;
      if (started) throw err;
      errors.push(`${p.name}: ${err?.message || err}`);
      console.warn('[ai] fallback after', p.name, '-', err?.message || err, err?.detail ? `(${err.detail})` : '');
    }
  }

  throw new Error('ИИ временно недоступен: все провайдеры не ответили. Попробуйте через минуту.');
}

/** Non-streaming completion (used by the Telegram bot). */
  /** Generic non-streaming completion with custom messages (used for textbook lookup). */
export async function completeText(cfg, { system, user, maxTokens = 3000, temperature = 0.2 }, signal) {
  if (!isAiConfigured(cfg)) throw new Error('ИИ не настроен: добавьте ключ провайдера');
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: user });

  for (const p of cfg.providers || []) {
    try {
      const res = await postChat(p, { model: p.model, temperature, max_tokens: maxTokens, messages }, signal);
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (text) return text;
    } catch (err) {
      if (signal?.aborted) throw err;
      console.warn('[ai] completeText fallback after', p.name, '-', err?.message || err);
    }
  }
  throw new Error('ИИ временно недоступен');
}

const SUBSCRIPTS = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', x: 'ₓ' };
const SUPERSCRIPTS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', '+': '⁺', '-': '⁻' };

/** Converts stray LaTeX into readable Unicode text (used for Telegram/plain output). */
export function humanizeMath(value) {
  return String(value)
    .replace(/\\\[|\\\]|\\\(|\\\)/g, '')
    .replace(/\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\pi/g, 'π')
    .replace(/\\left|\\right/g, '')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/_\{([^{}]+)\}/g, (_, sub) => Array.from(sub).map((ch) => SUBSCRIPTS[ch] || ch).join(''))
    .replace(/_([0-9a-z])/g, (_, sub) => SUBSCRIPTS[sub] || sub)
    .replace(/\^\{([^{}]+)\}/g, (_, sup) => Array.from(sup).map((ch) => SUPERSCRIPTS[ch] || ch).join(''))
    .replace(/\^([0-9n])/g, (_, sup) => SUPERSCRIPTS[sup] || sup)
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '')
    .replace(/\\[,;:!]/g, ' ');
}

export async function solveText(cfg, input, signal) {
  if (!isAiConfigured(cfg)) {
    let out = '';
    for await (const chunk of demoStream(input, signal)) out += chunk;
    return out;
  }

  const providers = providersFor(cfg, input);
  if (!providers.length) {
    throw new Error('Для решения по фото нужен vision-провайдер: добавьте OPENROUTER_API_KEY или GEMINI_API_KEY.');
  }

  for (const p of providers) {
    try {
      const res = await postChat(p, requestBody(p, input, false), signal);
      const json = await res.json();
      const answer = json?.choices?.[0]?.message?.content?.trim();
      if (answer) return humanizeMath(answer);
    } catch (err) {
      if (signal?.aborted) return '';
      console.warn('[ai] solveText fallback after', p.name, '-', err?.message || err);
    }
  }
  throw new Error('ИИ временно недоступен. Попробуйте через минуту.');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function* demoStream({ text, subject }, signal) {
  const task = (text || '').trim().replace(/\s+/g, ' ').slice(0, 280);
  const answer = `### ⚠️ Демо-режим
ИИ-ключ пока не настроен, поэтому это демонстрация формата ответа, а не решение вашей задачи.

### Краткий ответ
Подключите ключ провайдера — и здесь появится точный ответ по вашей задаче.

### Решение
1. Условие распознаётся с текста или фотографии.
2. ИИ (vision-модель) разбирает данные, выбирает формулы и решает по шагам.
3. Ответ приходит с проверкой — можно сразу переписать в тетрадь.

### Проверка
${task ? `Ваша задача принята: «${task}${task.length >= 280 ? '…' : ''}»${subject ? ` (${subject})` : ''}.` : 'Фотография принята и передана в обработку.'}

### Что уже работает
- сайт, PWA-установка и офлайн-каталог;
- каталог готовых разборов с поиском;
- этот же движок в Telegram-боте и Android-приложении.

**Как включить ИИ:** добавьте ключ провайдера в переменные окружения (см. README).`;

  for (let i = 0; i < answer.length; i += 14) {
    if (signal?.aborted) return;
    yield answer.slice(i, i + 14);
    await sleep(8);
  }
}
