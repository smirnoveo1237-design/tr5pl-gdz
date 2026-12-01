/** Standalone Telegram bot process (for Render Background Worker or a second service). */
import { aiConfig } from './lib/ai.js';
import { startTelegramBot } from './lib/telegram.js';

const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN не задан. Добавьте токен от @BotFather в .env и запустите снова.');
  process.exit(1);
}

const cfg = aiConfig();
console.log(`ИИ: ${cfg.apiKey ? `включён (${cfg.model})` : 'демо-режим — задайте OPENAI_API_KEY'}`);
startTelegramBot({
  token,
  cfg,
  publicUrl: (process.env.PUBLIC_URL || 'https://ai-by74jj-preview.freebuff.site/').trim(),
  log: console.log,
});

const keepAlive = setInterval(() => {}, 1 << 30);
process.on('SIGINT', () => {
  clearInterval(keepAlive);
  process.exit(0);
});
process.on('SIGTERM', () => {
  clearInterval(keepAlive);
  process.exit(0);
});
