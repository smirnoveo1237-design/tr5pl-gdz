# tr5pl (GDZ) — сайт, Telegram-бот и Android-приложение

Решебник нового поколения: решает домашние задания **по тексту и по фото**, объясняет шаги, проверяет ответ. Один ИИ-движок на три платформы, без единой npm-зависимости, с PWA, каталогом, поиском и кэшированием.

```
gdza/
├─ public/            # сайт (PWA): HTML/CSS/JS, иконки, service worker
├─ server/            # Node/Bun HTTP-сервер без зависимостей + Telegram-бот
│  └─ lib/ai.js       # общий клиент ИИ (OpenAI-совместимый, vision, стриминг)
├─ worker/index.js    # та же логика для Cloudflare Workers (Sites)
├─ android/           # нативное Android-приложение (Java + WebView, сборка APK)
├─ .github/workflows/ # CI: APK + деплой на Render
├─ render.yaml        # блюпринт Render
└─ Dockerfile         # для Render/Fly/Railway/любого Docker-хоста
```

## Живая версия

**Render (основной хостинг): https://tr5pl-gdz.onrender.com** — Node-сервер, полный набор API, Telegram-бот и встроенный авто-пингер, который не даёт free-инстансу заснуть.

Репозиторий: https://github.com/smirnoveo1237-design/tr5pl-gdz (Render собирает его автоматически при каждом пуше в `main`).

Демо-стенд на Cloudflare Workers (Freebuff Sites): **https://ai-by74jj-preview.freebuff.site** — статика и API, но без Telegram-бота.

Реальный ИИ включён на обоих стендах: текст решается через OpenRouter, фото — через vision-модель OpenRouter, Gemini работает резервом. Ключи лежат в переменных окружения хостинга (Render → Environment, Sites → Secrets), в браузер и в репозиторий они не попадают.

Telegram-бот на Workers не работает — для него нужен Render/Docker (long polling).

## Что умеет

- **Решение по тексту и фото.** Фото сжимается на телефоне (canvas, до 1400 px) и уходит в vision-модель; ответ приходит потоком (SSE) и рендерится по мере генерации.
- **Формат ответа:** краткий ответ → пошаговое решение → проверка. Промпт настроен на 1–11 класс и русский язык.
- **Каталог разборов** с поиском по предмету/теме и кнопкой «Искать в Google».
- **История** решений в `localStorage` (до 30 задач, фото-миниатюры).
- **PWA:** установка на телефон, офлайн-оболочка, service worker со stale-while-revalidate.
- **Telegram-бот:** текст и фото, `/start`, `/help`, длинные ответы делятся на части.
- **Android:** WebView-приложение с брендовым splash, экраном ошибки сети, выбором фото/камерой, внешними ссылками в браузере и прогресс-баром.
- **Оптимизации:** 0 зависимостей, gzip/brotli + ETag + immutable-кэш статики, инлайн-иконки, системные шрифты, отсутствие внешних запросов, rate limit API, строгий CSP.

## Учебники и темы

Вкладка **«Учебники»** ищет книгу по метаданным и даёт проверить результат перед сохранением:

1. Укажите название, **авторов, год издания, издательство**, класс и предмет → **«Найти учебник»**.
2. Сервер ищет оглавление двумя ветками параллельно: быстрая модель (Gemini/GPT) собирает 10–16 тем с краткими конспектами за 2–6 секунд, а веб-поиск OpenRouter в фоне ищет ссылки на источники. Ответ появляется через 3–10 секунд — этапы видны в блоке прогресса («Ищу оглавление» → «Проверяю источники» → «Собираю темы»). Если веб-поиск успел, в карточке появится «веб-поиск · 90%» и ссылки; если нет — «без ссылок» и предупреждение проверить темы. Ссылки, пришедшие с задержкой, дописываются в уже открытую карточку.
3. Проверьте текст в блоке «Найденный учебник»: можно исправить, удалить или дописать темы. Затем — **«Добавить учебник»**. Только после этого книга попадает в список.
4. Ручной вариант тоже остался: вставьте содержание с заголовками (`§ 12 …`) или загрузите `.txt` и нажмите «Сохранить вручную».
5. В решателе выберите тему или оставьте «Авто» — нужный параграф подберётся по тексту задачи.

ИИ получает фрагмент учебника (до 7000 символов) и обязан следовать его терминам, обозначениям и порядку рассуждений, указывая параграф в ответе.

Скорость поиска настраивается: `TEXTBOOK_WEB_BUDGET_MS` (по умолчанию 6000) — сколько ждать ссылки, прежде чем показать быстрый результат, `TEXTBOOK_TIMEOUT_MS` (20000) — общий таймаут веб-поиска, `TEXTBOOK_MAX_TOKENS` (1800) — лимит ответа модели.

Найденное содержание — конспект по открытым оглавлениям и описаниям, а не скан книги; поэтому шаг проверки обязателен. Учебники хранятся локально в браузере: до 5 книг по 200 000 символов, на сервер уходит только выбранный фрагмент.

## Быстрый старт

Нужен Node.js 18+ **или** Bun.

```bash
cd gdza
cp .env.example .env      # Windows: copy .env.example .env
npm start                 # или: bun server/server.js
```

Откройте http://127.0.0.1:3000. Без ключа ИИ сайт работает в **демо-режиме** (показывает формат ответа и подсказывает, что настроить).

### Ключи ИИ

Используется цепочка OpenAI-совместимых провайдеров с автоматическим фолбэком:

| Задача | Порядок |
|---|---|
| Текст | Groq → OpenRouter → Gemini → `OPENAI_*` |
| Фото | OpenRouter (vision) → Gemini → `OPENAI_*` |

Достаточно одного рабочего ключа. Значения — в `.env` (локально) или в секретах хостинга:

```env
GROQ_API_KEY=...          # https://console.groq.com/keys
GROQ_MODEL=openai/gpt-oss-120b

OPENROUTER_API_KEY=...    # https://openrouter.ai/keys
OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
OPENROUTER_VISION_MODEL=nvidia/nemotron-3.5-super-vl:free

GEMINI_API_KEY=...        # https://aistudio.google.com/apikey
GEMINI_MODEL=gemini-3.5-flash-lite

# необязательно: скорость поиска учебника
TEXTBOOK_WEB_BUDGET_MS=6000
TEXTBOOK_TIMEOUT_MS=20000
TEXTBOOK_MAX_TOKENS=1500
```

Модель для фото должна поддерживать изображения. Подойдёт и любой другой OpenAI-совместимый API — через `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`.

## Telegram-бот

1. В Telegram откройте [@BotFather](https://t.me/BotFather) → `/newbot` → получите токен.
2. Добавьте в `.env`:

```env
TELEGRAM_BOT_TOKEN=123456:AA...
TELEGRAM_BOT_USERNAME=ваш_бот
```

3. Запустите `npm start` (бот стартует вместе с сервером) или отдельно: `npm run bot`.

Локально бот работает через long polling — вебхуки и публичный HTTPS не нужны. Пришлите текст или фото; при необходимости добавьте предмет: `физика: ...`.

### Бот в проде: вебхук на Worker (уже настроен)

На боевом стенде бот **@Tr5plGDZbot** живёт в Cloudflare Worker и принимает апдейты вебхуком: `POST /api/telegram` (в `worker/index.js`). Так бот работает круглосуточно без polling-процесса и без платного инстанса.

- адрес вебхука: `https://ai-by74jj-preview.freebuff.site/api/telegram`;
- секреты (Sites → Secrets): `TELEGRAM_BOT_TOKEN` и `TELEGRAM_WEBHOOK_SECRET` — второй приходит в заголовке `X-Telegram-Bot-Api-Secret-Token`, без него эндпоинт отдаёт 403;
- Telegram ждёт быстрый ответ, поэтому Worker сразу отвечает 200, а решение считает в `ctx.waitUntil` и присылает `sendMessage` отдельно.

Поставить/переставить вебхук вручную:

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H 'content-type: application/json' \
  -d "{\"url\":\"https://ваш-домен/api/telegram\",\"secret_token\":\"$TELEGRAM_WEBHOOK_SECRET\",\"allowed_updates\":[\"message\",\"edited_message\"]}"
```

> На Render бот включается только при заданном `TELEGRAM_BOT_TOKEN`, и работает через long polling. Включать его одновременно с вебхуком нельзя — Telegram отдаёт такому боту 409. Если нужен бот именно на Render: задайте токен в Environment, удалите вебхук (`?url=`) и перезапустите сервис.

В ответ на `/start` бот показывает inline-кнопку **Web-app** «📚 Открыть tr5pl (GDZ)» — она открывает сайт прямо внутри Telegram (Mini App) и ведёт на `PUBLIC_URL`. Вторая кнопка открывает сайт в браузере. Для кнопки нужен HTTPS-адрес; локально `PUBLIC_URL` можно указать только с туннелем (ngrok/cloudflared).

## Хостинг

### Render (рекомендуется, уже настроено)

Сервис **`tr5pl-gdz`** создан из репозитория `smirnoveo1237-design/tr5pl-gdz` (Blueprint `render.yaml`), регион Frankfurt, free-план.

**Автодеплой по пушу.** Сервис подключён к публичному репозиторию без GitHub App, поэтому вебхук Render не ставится: после пуша нажмите **Manual Deploy → Deploy latest commit** в панели Render. Чтобы деплой шёл сам, возьмите в Render → Settings → **Deploy Hook** ссылку и положите её в секрет репозитория `RENDER_DEPLOY_HOOK` — готовый workflow `.github/workflows/render.yml` запускается вручную и дёргает этот хук.

1. Пуш в `main` (или Render → **Manual Deploy**).
2. Build Command `echo "no build step"` (зависимостей нет), Start Command `node server/server.js`, health-check `/api/health`.
3. Ключи ИИ — Render → **Environment**: `OPENROUTER_API_KEY`, `GEMINI_API_KEY` (или `GROQ_API_KEY`), плюс `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` для бота.

**Порт и хост.** Render отдаёт порт в `PORT` (у него это 10000) и требует слушать `0.0.0.0`. Сервер сам определяет платформу по переменной `RENDER` и биндится на `0.0.0.0`; локально остаётся `127.0.0.1`.

**Авто-пингер (чтобы не засыпал).** Free-инстанс Render засыпает после 15 минут без входящих запросов. Работают два пояса:

- встроенный в сервер: раз в `KEEP_ALIVE_INTERVAL_MS` (по умолчанию 240 000 мс = 4 мин) он запрашивает свой `/api/health` через `PUBLIC_URL` — трафик идёт через прокси Render, поэтому простой не наступает. Отключается `KEEP_ALIVE=off`;
- внешний: GitHub Actions workflow `.github/workflows/keepalive.yml` пингует `/api/health` каждые 10 минут — будит сервис, даже если тот всё-таки уснул. Адрес можно переопределить переменной репозитория `GDZ_URL` (Settings → Variables).

Если free-лимиты Render закончатся, сервис всё равно поднимется сам при первом заходе (~50 с) — оба пингера разбудят его.

Вручную: New → Web Service → Runtime **Node** → Build Command `echo ok` → Start Command `node server/server.js` → Environment `HOST=0.0.0.0`, `PUBLIC_URL=https://ваш-сервис.onrender.com/`.

### Docker (Fly.io / Railway / VPS)

```bash
docker build -t gdz-ai .
docker run -p 3000:3000 --env-file .env gdz-ai
```

`HOST` в образе уже `0.0.0.0`.

### Cloudflare Workers / Freebuff Sites

В `worker/index.js` — та же логика на Fetch API, статика отдаётся из `public/`:

```bash
npm run build:worker        # bun build → dist/worker.js
```

Манифест деплоя: `sites.manifest.json`. Секреты (ключ ИИ) задаются в панели хостинга, не в коде.

### GitHub

```bash
cd gdza
git init
git add .
git commit -m "tr5pl (GDZ): сайт, бот и Android-приложение"
git branch -M main
git remote add origin https://github.com/ВАШ_ЛОГИН/gdz-ai.git
git push -u origin main
```

Секреты репозитория (Settings → Secrets → Actions): `RENDER_DEPLOY_HOOK` для workflow `Deploy to Render`.

## Дизайн и бренд

Бренд — **tr5pl (GDZ)**: светло-голубая тема на всех трёх платформах (сайт, PWA-манифест, Android) и фирменный знак — голубая плитка с белой страницей, галочкой и «плюсом».

- `public/logo.svg` — горизонтальный логотип (знак + слово `tr5pl` + бейдж `GDZ`), `public/favicon.svg` — только знак;
- `scripts/make_icons.py` — перерисовывает PNG-иконки PWA и launcher-иконки Android (WebP) из того же знака;
- палитра сайта — переменные `--accent`, `--bg`, `--stroke` в начале `public/styles.css`; те же цвета в `android/app/src/main/res/values/colors.xml` и в сплэше `MainActivity.java`.

## APK

Готовый файл: **`tr5pl-gdz-1.2.0.apk`** в корне проекта (52 КБ) — подписан debug-ключом, устанавливается на телефон сразу (разрешите установку из неизвестных источников).

### Что внутри

- Нативная оболочка на **Java** + WebView, `minSdk 24` (Android 7.0+), `targetSdk 35`: телефоны и планшеты, все плотности экрана, нет нативных библиотек — нет привязки к процессору (arm64, armv7, x86).
- Брендовый splash с логотипом, тонкая полоса загрузки, экран «Нет подключения» с кнопкой «Повторить».
- Фото из галереи или камеры, системная кнопка «Назад» (двойное нажатие — выход), внешние ссылки в браузере.
- Все функции сайта: решение по тексту и фото, учебники с поиском и выбором темы, каталог, история, офлайн-кэш.

### Сборка без Android Studio и Gradle

`android/build-apk.sh` собирает APK напрямую: **aapt2 → javac → d8 → zipalign → apksigner**. Нужны JDK 17, Android build-tools 35 и platform android-35; скрипт ищет их в `.toolchain/`, либо задайте `JAVA_HOME`, `BUILD_TOOLS_DIR`, `PLATFORM_DIR`.

```bash
android/build-apk.sh                 # → tr5pl-gdz-1.2.0.apk
GDZ_START_URL=https://ваш-домен/ android/build-apk.sh   # другой адрес сайта
```

### Сборка через Gradle / CI

1. Запушьте репозиторий.
2. Actions → **Android APK** → Run workflow.
3. Скачайте артефакт `gdz-ai-debug-apk` (внутри `app-debug.apk`).

Локально (Android Studio или Gradle 8.9 + JDK 17 + Android SDK 35):

```bash
cd android
gradle assembleDebug
# APK: app/build/outputs/apk/debug/app-debug.apk
```

Адрес сайта, который открывает приложение, задаётся в `android/app/build.gradle.kts` (`gdzStartUrl`) или параметром:

```bash
gradle assembleDebug -PgdzStartUrl=https://ваш-домен/
```

По умолчанию приложение открывает живой демо-стенд `https://ai-by74jj-preview.freebuff.site/`.

Для публикации в Google Play нужен release-keystore и подпись:

```bash
keytool -genkey -v -keystore gdz-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias gdz
gradle assembleRelease   # затем подпишите APK/AAB своим keystore
```

## Поиск в Chrome

Сайт отдаёт OpenSearch-дескриптор `/opensearch.xml` и поддерживает `?q=`. Добавить вручную:

Chrome → Настройки → Поиск → Управление поисковыми системами → **Добавить**:

- Название: `tr5pl (GDZ)`
- Ключевое слово: `гдз`
- URL: `https://ваш-домен/?q=%s`

Теперь в адресной строке: `гдз` → Tab → запрос. Кнопка «Искать в Google» в каталоге открывает обычный поиск в браузере.

## Обновление статики

`/app.js` и `/styles.css` подключаются с версией (`?v=5`), а service worker хранит версию кэша (`gdzai-v5`). После изменений в `public/`:

1. увеличьте `?v=N` в `index.html` (подключения CSS/JS и список `CORE` в `sw.js`);
2. увеличьте `VERSION` в `public/sw.js`;
3. пересоберите worker и задеплойте.

Это исключает ситуацию, когда браузер или SW отдаёт старый интерфейс после обновления.

## API

| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/health` | статус, режим ИИ |
| `GET` | `/api/config` | `{ ai, model, telegram }` для клиента |
| `POST` | `/api/solve` | `{ text, image?, subject?, grade?, textbook? }` → SSE `data: {"delta":"..."}` |
| `POST` | `/api/textbook/find` | `{ title, authors?, year?, publisher?, grade?, subject? }` → темы, источники, confidence |
| `POST` | `/api/textbook/find/stream` | то же, но SSE: `stage` → `result` → `sources` (ссылки догоняют позже) |
| `POST` | `/api/telegram` | вебхук бота (только Worker), нужен заголовок `X-Telegram-Bot-Api-Secret-Token` |

Ограничения: текст ≤ 8000 символов, фото ≤ ~6 МБ (data URL), 30 запросов / 10 минут на IP.

## Безопасность

- Ключ ИИ живёт только на сервере, в браузер не попадает.
- Строгий CSP без inline-скриптов, `X-Frame-Options`, `nosniff`, `Referrer-Policy`.
- Пользовательский текст экранируется перед вставкой в HTML (защита от XSS).
- Rate limit и лимиты тела запроса.
- История хранится локально у пользователя, базы данных нет.

## Ограничения

- ИИ может ошибаться — интерфейс предупреждает об этом.
- Каталог содержит оригинальные авторские разборы типовых заданий, а не сканы учебников.
- Демо-режим включается автоматически, только если не задан ни один ключ провайдера.
- Бесплатные модели OpenRouter имеют суточные лимиты; при 429 запрос автоматически уходит в Gemini.
- APK собирается без Gradle через `android/build-apk.sh`; release-версия для Google Play требует своего keystore.
- Веб-поиск учебника через OpenRouter сейчас отвечает медленно (30–50 с), поэтому по умолчанию через 6 с отдаётся ответ модели без ссылок.
