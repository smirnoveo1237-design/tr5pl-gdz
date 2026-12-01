/**
 * Замер скорости поиска учебника.
 * Запуск: node scripts/bench-textbook.mjs "Алгебра" "Макарычев" "2021" "Просвещение" "8 класс" "Алгебра"
 */
import fs from 'node:fs';
import path from 'node:path';
import { aiConfig } from '../server/lib/ai.js';
import { findTextbook } from '../server/lib/textbook.js';

const envFile = process.env.GDZ_ENV_FILE || path.resolve('.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const [title, authors, year, publisher, grade, subject] = process.argv.slice(2);
if (!title) {
  console.error('Использование: node scripts/bench-textbook.mjs "Название" "Авторы" "Год" "Издательство" "Класс" "Предмет"');
  process.exit(1);
}

const cfg = aiConfig();
if (!cfg.providers.length) {
  console.error('Нет ключей ИИ в окружении/.env');
  process.exit(1);
}

const started = Date.now();
const marks = [];
try {
  const result = await findTextbook(cfg, { title, authors, year, publisher, grade, subject }, undefined, (progress) => {
    marks.push(`${((Date.now() - started) / 1000).toFixed(1)}s ${progress.stage}: ${progress.label}`);
  });
  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(marks.join('\n'));
  console.log(`\nВсего: ${total}s · тем: ${result.sections.length} · источников: ${result.sources.length} · grounded: ${result.grounded}`);
  console.log(`confidence: ${result.textbook.confidence} · note: ${result.note || '—'}`);
  console.log(result.sections.slice(0, 3).map((s) => `- ${s.title} — ${s.summary}`).join('\n'));
} catch (err) {
  console.error(marks.join('\n'));
  console.error(`Провал через ${((Date.now() - started) / 1000).toFixed(1)}s:`, err?.message || err);
  process.exit(1);
}
