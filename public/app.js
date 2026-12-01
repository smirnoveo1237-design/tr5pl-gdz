/* tr5pl (GDZ) — client app. No frameworks, no external requests. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const HISTORY_KEY = 'gdzai.history.v2';
  const BOOKS_KEY = 'gdzai.textbooks.v1';
  const ACTIVE_BOOK_KEY = 'gdzai.activeBook.v1';
  const TOPICS_KEY = 'gdzai.topics.v1';
  const MAX_HISTORY = 30;
  const MAX_BOOKS = 5;
  const state = {
    tab: 'solve',
    image: '',
    thumb: '',
    busy: false,
    raw: '',
    history: [],
    chip: 'Все',
    lastPayload: null,
    textbooks: [],
    activeBookId: '',
    topics: {},
    foundBook: null,
  };

  /* ------------------------------------------------------------------ */
  /* Catalog (original, hand-written worked examples)                    */
  /* ------------------------------------------------------------------ */
  const CATALOG = [
    {
      id: 'alg-quadratic',
      subject: 'Алгебра',
      grade: '8 класс',
      title: 'Квадратное уравнение 2x² − 7x + 3 = 0',
      task: 'Решите уравнение 2x² − 7x + 3 = 0.',
      solution: `### Краткий ответ
x₁ = 3, x₂ = 0,5.

### Решение
1. Выписываем коэффициенты: a = 2, b = −7, c = 3.
2. Дискриминант: D = b² − 4ac = 49 − 4 · 2 · 3 = 49 − 24 = 25.
3. D > 0, значит два корня: x = (−b ± √D) / (2a).
4. x₁ = (7 + 5) / 4 = 12 / 4 = 3; x₂ = (7 − 5) / 4 = 2 / 4 = 0,5.

### Проверка
2 · 3² − 7 · 3 + 3 = 18 − 21 + 3 = 0. Верно.`,
    },
    {
      id: 'geo-pythagoras',
      subject: 'Геометрия',
      grade: '8 класс',
      title: 'Гипотенуза и площадь прямоугольного треугольника',
      task: 'Катеты прямоугольного треугольника равны 6 см и 8 см. Найдите гипотенузу и площадь.',
      solution: `### Краткий ответ
Гипотенуза 10 см, площадь 24 см².

### Решение
1. Теорема Пифагора: c² = a² + b² = 36 + 64 = 100.
2. c = √100 = 10 см.
3. Площадь: S = (a · b) / 2 = (6 · 8) / 2 = 24 см².

### Проверка
6² + 8² = 10² → 36 + 64 = 100. Верно.`,
    },
    {
      id: 'phys-work',
      subject: 'Физика',
      grade: '7 класс',
      title: 'Работа и мощность при подъёме груза',
      task: 'Груз массой 2 кг подняли на высоту 10 м за 4 с. Найдите работу и мощность (g ≈ 10 Н/кг).',
      solution: `### Краткий ответ
A = 200 Дж, N = 50 Вт.

### Решение
1. Сила тяжести: F = mg = 2 · 10 = 20 Н.
2. Работа: A = F · h = 20 · 10 = 200 Дж.
3. Мощность: N = A / t = 200 / 4 = 50 Вт.

### Проверка
N · t = 50 · 4 = 200 Дж = A. Верно.`,
    },
    {
      id: 'phys-ohm',
      subject: 'Физика',
      grade: '8 класс',
      title: 'Закон Ома: сила тока в резисторе',
      task: 'Напряжение на резисторе 12 В, сопротивление 4 Ом. Найдите силу тока.',
      solution: `### Краткий ответ
I = 3 А.

### Решение
1. Закон Ома: I = U / R.
2. Подставляем: I = 12 / 4 = 3 А.

### Проверка
U = I · R = 3 · 4 = 12 В. Верно.`,
    },
    {
      id: 'chem-water-mass',
      subject: 'Химия',
      grade: '8 класс',
      title: 'Масса 0,5 моль воды',
      task: 'Найдите массу 0,5 моль воды H₂O.',
      solution: `### Краткий ответ
m = 9 г.

### Решение
1. Молярная масса воды: M(H₂O) = 2·1 + 16 = 18 г/моль.
2. Масса: m = n · M = 0,5 · 18 = 9 г.

### Проверка
n = m / M = 9 / 18 = 0,5 моль. Верно.`,
    },
    {
      id: 'chem-hydrogen',
      subject: 'Химия',
      grade: '9 класс',
      title: 'Горение водорода: уравнение реакции',
      task: 'Запишите уравнение горения водорода в кислороде и расставьте коэффициенты.',
      solution: `### Краткий ответ
2H₂ + O₂ → 2H₂O.

### Решение
1. Записываем реагенты и продукт: H₂ + O₂ → H₂O.
2. Уравниваем кислород: справа 1 атом O, слева 2 → ставим 2 перед H₂O.
3. Уравниваем водород: справа 4 атома H → ставим 2 перед H₂.
4. Проверяем: слева 4 H и 2 O, справа 4 H и 2 O.

### Проверка
Коэффициенты 2 : 1 : 2 — соотношение объёмов водорода и кислорода 2:1.`,
    },
    {
      id: 'math-fractions',
      subject: 'Математика',
      grade: '5 класс',
      title: 'Сложение дробей с разными знаменателями',
      task: 'Вычислите 3/4 + 5/6.',
      solution: `### Краткий ответ
19/12 = 1 7/12.

### Решение
1. Общий знаменатель 12: 3/4 = 9/12, 5/6 = 10/12.
2. Складываем числители: 9/12 + 10/12 = 19/12.
3. Выделяем целую часть: 19/12 = 1 7/12.

### Проверка
19/12 ≈ 1,583; 0,75 + 0,833 ≈ 1,583. Верно.`,
    },
    {
      id: 'rus-spelling',
      subject: 'Русский язык',
      grade: '6 класс',
      title: 'Правописание «не» с глаголами',
      task: 'Как пишется «не» с глаголами? Приведите примеры.',
      solution: `### Краткий ответ
«Не» с глаголами пишется раздельно, кроме слов, которые без «не» не употребляются.

### Решение
1. Основное правило: частица «не» с глаголом — раздельно: не знаю, не пришёл, не буду.
2. Исключения — глаголы, без «не» не существующие: ненавидеть, недомогать, недоумевать.
3. В приставке «недо-» значение неполноты пишется слитно: недоесть, недоспать.

### Проверка
«Он не пришёл» — раздельно; «Он ненавидит» — слитно.`,
    },
    {
      id: 'eng-present-simple',
      subject: 'Английский язык',
      grade: '5 класс',
      title: 'Present Simple: форма he/she/it',
      task: 'Раскройте скобки: He (go) to school every day.',
      solution: `### Краткий ответ
He goes to school every day.

### Решение
1. Время Present Simple, подлежащее he (3-е лицо, единственное число).
2. К глаголу добавляется окончание -es: go → goes.
3. Остальные слова не меняются.

### Проверка
Отрицание: He doesn't go. Вопрос: Does he go? — окончание -es уходит.`,
    },
    {
      id: 'inf-binary',
      subject: 'Информатика',
      grade: '9 класс',
      title: 'Перевод из двоичной системы в десятичную',
      task: 'Переведите число 1011₂ в десятичную систему счисления.',
      solution: `### Краткий ответ
1011₂ = 11₁₀.

### Решение
1. Нумеруем разряды справа налево: 2⁰, 2¹, 2², 2³.
2. 1·2³ + 0·2² + 1·2¹ + 1·2⁰ = 8 + 0 + 2 + 1.
3. Сумма: 11.

### Проверка
11₁₀ = 8 + 2 + 1 = 1011₂. Верно.`,
    },
    {
      id: 'inf-units',
      subject: 'Информатика',
      grade: '7 класс',
      title: 'Сколько байт в килобайте',
      task: 'Сколько байт и бит содержится в 1 Кбайте?',
      solution: `### Краткий ответ
1 Кбайт = 1024 байта = 8192 бита.

### Решение
1. 1 байт = 8 бит.
2. 1 Кбайт = 2¹⁰ байт = 1024 байта.
3. В битах: 1024 · 8 = 8192 бита.

### Проверка
8192 / 8 = 1024 байта. Верно.`,
    },
    {
      id: 'bio-photosynthesis',
      subject: 'Биология',
      grade: '6 класс',
      title: 'Фотосинтез: что происходит в листе',
      task: 'Объясните процесс фотосинтеза.',
      solution: `### Краткий ответ
Фотосинтез — образование органических веществ из воды и углекислого газа на свету с выделением кислорода.

### Решение
1. В хлоропластах листа находится хлорофилл, который поглощает свет.
2. Из углекислого газа и воды под действием света образуется глюкоза.
3. Побочный продукт — кислород, он выделяется в атмосферу.
4. Суммарно: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂.

### Проверка
Фотосинтез идёт только на свету и только в зелёных частях растения.`,
    },
    {
      id: 'hist-kulikovo',
      subject: 'История',
      grade: '6 класс',
      title: 'Куликовская битва: дата и итог',
      task: 'Когда произошла Куликовская битва и каково её значение?',
      solution: `### Краткий ответ
8 сентября 1380 года; победа русских войск над Ордой укрепила авторитет Москвы.

### Решение
1. Битва произошла на Куликовом поле у Дона.
2. Войско Дмитрия Донского разбило армию Мамая.
3. Победа показала возможность успешной борьбы с Ордой и усилила роль Москвы как центра объединения.

### Проверка
Дата — 1380 год, князь — Дмитрий Иванович (Донской).`,
    },
    {
      id: 'geo-scale',
      subject: 'География',
      grade: '6 класс',
      title: 'Масштаб карты: расстояние на местности',
      task: 'Масштаб карты 1:100 000. Отрезок на карте 4 см. Найдите расстояние на местности.',
      solution: `### Краткий ответ
4 км.

### Решение
1. Масштаб 1:100 000 означает, что 1 см на карте = 100 000 см на местности.
2. 4 см → 400 000 см.
3. Переводим в метры и километры: 400 000 см = 4000 м = 4 км.

### Проверка
4 км = 400 000 см; делим на 100 000 → 4 см. Верно.`,
    },
    {
      id: 'soc-rights',
      subject: 'Обществознание',
      grade: '7 класс',
      title: 'Права и обязанности школьника',
      task: 'Назовите основные права и обязанности школьника.',
      solution: `### Краткий ответ
Права: на образование, безопасность, уважение, отдых. Обязанности: учиться, соблюдать устав и правила, беречь имущество.

### Решение
1. Права школьника закреплены в законе об образовании и уставе школы.
2. Обязанности — посещать занятия, выполнять домашние задания, соблюдать дисциплину.
3. Права одного человека заканчиваются там, где начинаются права других.

### Проверка
Право на образование не отменяет обязанность учиться — они связаны.`,
    },
  ];

  const EXAMPLE_TEXTBOOK = `§ 1. Линейные уравнения
Линейное уравнение — уравнение вида ax + b = 0, где a ≠ 0. Решение: переносим свободный член в правую часть, затем делим обе части на коэффициент при x. Пример: 2x + 5 = 13 → 2x = 8 → x = 4. Проверка: подставляем найденный корень в исходное уравнение.

§ 2. Квадратные уравнения
Квадратное уравнение имеет вид ax² + bx + c = 0, a ≠ 0. Дискриминант D = b² − 4ac. Если D > 0, корней два: x = (−b ± √D) / (2a). Если D = 0, корень один: x = −b / (2a). Если D < 0, действительных корней нет. Пример оформления: 2x² − 7x + 3 = 0, D = 49 − 24 = 25, x₁ = (7 + 5)/4 = 3, x₂ = (7 − 5)/4 = 0,5.

§ 3. Теорема Виета
Для приведённого уравнения x² + px + q = 0 сумма корней x₁ + x₂ = −p, произведение x₁ · x₂ = q. Теорему удобно применять для устранения ошибок при проверке найденных корней.
`;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  }

  function inline(text) {
    return escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  }

  const SUBSCRIPTS = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', x: 'ₓ' };
  const SUPERSCRIPTS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', '+': '⁺', '-': '⁻' };

  // Модели иногда добавляют LaTeX — превращаем его в читаемый текст.
  function humanizeMath(value) {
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

  function renderMarkdown(markdown) {
    const lines = humanizeMath(markdown).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let list = null;
    let paragraph = [];
    let inCode = false;
    let code = [];

    const flushParagraph = () => {
      if (paragraph.length) {
        out.push(`<p>${inline(paragraph.join(' '))}</p>`);
        paragraph = [];
      }
    };
    const closeList = () => {
      if (list) {
        out.push(`</${list}>`);
        list = null;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.replace(/\s+$/, '');

      if (line.trim().startsWith('```')) {
        if (inCode) {
          out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
          code = [];
          inCode = false;
        } else {
          flushParagraph();
          closeList();
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        code.push(raw);
        continue;
      }
      if (!line.trim()) {
        flushParagraph();
        closeList();
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushParagraph();
        closeList();
        out.push(`<h3>${inline(heading[2])}</h3>`);
        continue;
      }

      if (/^>\s?/.test(line)) {
        flushParagraph();
        closeList();
        out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`);
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
        flushParagraph();
        closeList();
        out.push('<hr>');
        continue;
      }

      if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
        flushParagraph();
        closeList();
        const rows = [];
        let j = i;
        while (j < lines.length && lines[j].trim().startsWith('|') && lines[j].trim().endsWith('|')) {
          const cells = lines[j].trim().slice(1, -1).split('|').map((c) => c.trim());
          if (!cells.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) rows.push(cells);
          j++;
        }
        i = j - 1;
        if (rows.length) {
          const [head, ...body] = rows;
          out.push(
            `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` +
              `<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
          );
        }
        continue;
      }

      const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ordered) {
        flushParagraph();
        if (list !== 'ol') {
          closeList();
          out.push('<ol>');
          list = 'ol';
        }
        out.push(`<li>${inline(ordered[1])}</li>`);
        continue;
      }

      const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
      if (bullet) {
        flushParagraph();
        if (list !== 'ul') {
          closeList();
          out.push('<ul>');
          list = 'ul';
        }
        out.push(`<li>${inline(bullet[1])}</li>`);
        continue;
      }

      paragraph.push(line);
    }

    if (inCode) out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
    flushParagraph();
    closeList();
    return out.join('\n');
  }

  let toastTimer = 0;
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Скопировано');
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      toast('Скопировано');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tabs                                                                */
  /* ------------------------------------------------------------------ */
  function switchTab(tab, { scroll = true } = {}) {
    const allowed = ['solve', 'textbooks', 'catalog', 'history'];
    state.tab = allowed.includes(tab) ? tab : 'solve';
    $$('.nav__link').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === state.tab));
    $$('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== state.tab;
    });
    try {
      history.replaceState(null, '', `#${state.tab}`);
    } catch {
      /* ignore */
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------ */
  /* Image handling                                                      */
  /* ------------------------------------------------------------------ */
  function resizeImage(file, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ dataUrl, width, height, bytes: Math.round((dataUrl.length * 3) / 4) });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Не удалось прочитать изображение'));
      };
      img.src = url;
    });
  }

  async function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Нужен файл изображения');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast('Файл больше 25 МБ — сделайте фото поменьше');
      return;
    }
    try {
      const full = await resizeImage(file, 1400, 0.82);
      const thumb = await resizeImage(file, 400, 0.6);
      state.image = full.dataUrl;
      state.thumb = thumb.dataUrl;
      $('#previewImg').src = full.dataUrl;
      $('#previewSize').textContent = `${full.width}×${full.height} · ${Math.round(full.bytes / 1024)} КБ`;
      $('#preview').hidden = false;
      toast('Фото добавлено');
    } catch (err) {
      toast(err.message || 'Не удалось обработать фото');
    }
  }

  function clearPhoto() {
    state.image = '';
    state.thumb = '';
    $('#preview').hidden = true;
    $('#previewImg').removeAttribute('src');
    $('#fileInput').value = '';
  }

  /* ------------------------------------------------------------------ */
  /* Result rendering                                                    */
  /* ------------------------------------------------------------------ */
  function showResult(markdown, streaming, meta) {
    const card = $('#result');
    const body = $('#resultBody');
    card.hidden = false;
    $('#resultSkeleton').hidden = true;
    if (meta) $('#resultMeta').textContent = meta;
    body.innerHTML = renderMarkdown(markdown);
    body.classList.toggle('cursor', Boolean(streaming));
  }

  let rafPending = false;
  let pendingText = '';
  function scheduleRender(text) {
    pendingText = text;
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      showResult(pendingText, true);
    });
  }

  function setBusy(busy) {
    state.busy = busy;
    const btn = $('#solveBtn');
    btn.disabled = busy;
    $('#solveSpinner').hidden = !busy;
    $('#solveBtnText').textContent = busy ? 'Решаю…' : 'Решить задачу';
  }

  function scrollToResult() {
    const card = $('#result');
    if (card.hidden) return;
    const top = card.getBoundingClientRect().top + window.scrollY - 86;
    window.scrollTo({ top, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------ */
  /* History                                                             */
  /* ------------------------------------------------------------------ */
  function loadHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      state.history = Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
    } catch {
      state.history = [];
    }
  }

  function persistHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, MAX_HISTORY)));
    } catch {
      // quota exceeded: retry without thumbnails
      try {
        const slim = state.history.map(({ thumb, ...rest }) => rest).slice(0, 15);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(slim));
      } catch {
        /* give up silently */
      }
    }
  }

  function addHistory(payload, answer) {
    state.history.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      subject: payload.subject || '',
      grade: payload.grade || '',
      textbook: payload.textbook ? payload.textbook.title : '',
      topic: payload.textbook ? payload.textbook.topic : '',
      text: payload.text || '',
      thumb: state.thumb || '',
      answer,
    });
    state.history = state.history.slice(0, MAX_HISTORY);
    persistHistory();
    renderHistory();
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function renderHistory() {
    const list = $('#historyList');
    const empty = $('#historyEmpty');
    list.innerHTML = '';
    if (!state.history.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const item of state.history) {
      const el = document.createElement('article');
      el.className = 'hitem';
      el.innerHTML =
        `<div class="hitem__body">` +
        `<div class="hitem__meta">${escapeHtml([item.subject, item.grade, item.textbook, item.topic, formatDate(item.ts)].filter(Boolean).join(' · '))}</div>` +
        `<h2>${escapeHtml((item.text || 'Задача по фото').slice(0, 90))}</h2>` +
        `<p>${escapeHtml((item.answer || '').replace(/[#*`>]/g, ' ').replace(/\s+/g, ' ').slice(0, 180))}</p>` +
        `</div>` +
        `<div class="hitem__actions">` +
        `<button class="btn btn--ghost btn--sm" data-open="${item.id}" type="button">Открыть</button>` +
        `<button class="icon-btn" data-remove="${item.id}" type="button" aria-label="Удалить">×</button>` +
        `</div>`;
      fragment.appendChild(el);
    }
    list.appendChild(fragment);
  }

  function openHistoryItem(id) {
    const item = state.history.find((entry) => entry.id === id);
    if (!item) return;
    switchTab('solve', { scroll: false });
    $('#taskText').value = item.text || '';
    $('#subject').value = item.subject || '';
    $('#grade').value = item.grade || '';
    updateCharCount();
    clearPhoto();
    if (item.thumb) {
      $('#previewImg').src = item.thumb;
      $('#previewSize').textContent = 'Фото из истории';
      $('#preview').hidden = false;
    }
    showResult(item.answer, false, [item.subject, item.grade, item.textbook, item.topic].filter(Boolean).join(' · ') || 'Из истории');
    scrollToResult();
  }

  /* ------------------------------------------------------------------ */
  /* Textbooks                                                           */
  /* ------------------------------------------------------------------ */
  function loadTextbooks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(BOOKS_KEY) || '[]');
      state.textbooks = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.textbooks = [];
    }
    try {
      state.activeBookId = localStorage.getItem(ACTIVE_BOOK_KEY) || '';
    } catch {
      state.activeBookId = '';
    }
    try {
      const topics = JSON.parse(localStorage.getItem(TOPICS_KEY) || '{}');
      state.topics = topics && typeof topics === 'object' ? topics : {};
    } catch {
      state.topics = {};
    }
    if (!state.textbooks.some((book) => book.id === state.activeBookId)) state.activeBookId = '';
  }

  function persistTextbooks() {
    localStorage.setItem(BOOKS_KEY, JSON.stringify(state.textbooks));
    localStorage.setItem(ACTIVE_BOOK_KEY, state.activeBookId || '');
    localStorage.setItem(TOPICS_KEY, JSON.stringify(state.topics));
  }

  function parseTextbook(raw) {
    const headingRe = /^(?:§|параграф|глава|тема|раздел|урок|chapter|unit|lesson)\s*[\dIVXА-ЯA-Z]+(?:[.\-–]\s*\d+)*[.:)]?\s*.*$/i;
    const numberedRe = /^\d+(?:[.\s]\d+){0,3}[.)]?\s+\S.{0,90}$/;
    const lines = raw.replace(/\r\n/g, '\n').split('\n');
    const sections = [];
    let current = null;

    const flush = () => {
      if (!current) return;
      sections.push({
        title: (current.title || 'Содержание').slice(0, 160),
        body: current.body.trim().slice(0, 20000),
      });
      current = null;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (current) current.body += '\n';
        continue;
      }
      const isHeading = line.length <= 140 && (headingRe.test(line) || (numberedRe.test(line) && line.length <= 100));
      if (isHeading) {
        flush();
        current = { title: line.replace(/\s+/g, ' '), body: '' };
        continue;
      }
      if (!current) current = { title: 'Содержание', body: '' };
      current.body += line + '\n';
    }
    flush();
    if (!sections.length && raw.trim()) sections.push({ title: 'Содержание', body: raw.trim().slice(0, 20000) });
    return sections.slice(0, 150);
  }

  function activeBook() {
    return state.textbooks.find((book) => book.id === state.activeBookId) || null;
  }

  function activeTopicTitle() {
    return state.activeBookId ? state.topics[state.activeBookId] || '' : '';
  }

  function renderTextbookBar() {
    const bar = $('#textbookBar');
    if (!bar) return;
    const book = activeBook();
    if (!book) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    $('#activeTextbookName').textContent = [book.title, book.grade].filter(Boolean).join(' · ');
    const select = $('#topicSelect');
    const current = activeTopicTitle();
    const options = ['<option value="">Авто (подберу по задаче)</option>'];
    for (const section of book.sections || []) {
      options.push(`<option value="${escapeHtml(section.title)}">${escapeHtml(section.title)}</option>`);
    }
    select.innerHTML = options.join('');
    select.value = current;
  }

  function renderTextbookList() {
    const list = $('#textbookList');
    if (!list) return;
    const empty = $('#textbookEmpty');
    if (empty) empty.hidden = state.textbooks.length > 0;
    list.innerHTML = '';

    for (const book of state.textbooks) {
      const active = book.id === state.activeBookId;
      const sections = book.sections || [];
      const topics = sections
        .map(
          (section) =>
            `<button class="chip chip--sm" type="button" data-book-id="${book.id}" data-topic="${escapeHtml(section.title)}">${escapeHtml(section.title)}</button>`,
        )
        .join('');
      const el = document.createElement('article');
      el.className = `tbook${active ? ' is-active' : ''}`;
      el.innerHTML =
        `<div class="tbook__head"><div><h2>${escapeHtml(book.title)}</h2>` +
        `<div class="tbook__meta">${escapeHtml([book.authors, book.year].filter(Boolean).join(' · ') || 'Автор не указан')}</div>` +
        `<div class="tbook__meta">${escapeHtml([book.subject, book.grade, book.publisher].filter(Boolean).join(' · ') || 'Без предмета')} · ${sections.length} тем · ${Math.round((book.chars || 0) / 1000)} тыс. симв.</div></div>` +
        `${active ? '<span class="tbook__badge">Активен</span>' : ''}</div>` +
        `<div class="tbook__actions">` +
        `<button class="btn btn--sm ${active ? 'btn--ghost' : 'btn--primary'}" type="button" data-book-use="${book.id}">${active ? 'Выбран' : 'Выбрать'}</button>` +
        `<button class="btn btn--ghost btn--sm" type="button" data-book-del="${book.id}">Удалить</button></div>` +
        `<details class="tbook__topics"><summary>Темы (${sections.length})</summary><div class="topic-grid">${topics || '<span class="muted muted--sm">Нет тем</span>'}</div></details>`;
      list.appendChild(el);
    }
  }

  function setActiveBook(id) {
    state.activeBookId = id;
    try {
      persistTextbooks();
    } catch {
      toast('Не хватает места в браузере');
    }
    renderTextbookBar();
    renderTextbookList();
  }

  function buildTextbookPayload(query) {
    const book = activeBook();
    if (!book) return null;
    const sections = (book.sections || []).filter((section) => section.title || section.body);
    if (!sections.length) return null;

    const topic = activeTopicTitle();
    let chosen = topic ? sections.filter((section) => section.title === topic) : [];

    if (!chosen.length) {
      const tokens = Array.from(new Set((query || '').toLowerCase().match(/[a-zа-яё0-9]{4,}/g) || []));
      chosen = sections
        .map((section) => {
          const haystack = `${section.title} ${section.body}`.toLowerCase();
          let score = 0;
          for (const token of tokens) if (haystack.includes(token)) score++;
          return { section, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map((entry) => entry.section);
      if (!chosen.length) chosen = sections.slice(0, 1);
    }

    const context = chosen
      .map((section) => `${section.title}\n${section.body}`)
      .join('\n\n')
      .slice(0, 7000);
    if (!context.trim()) return null;

    return {
      title: book.title,
      authors: book.authors || '',
      year: book.year || '',
      publisher: book.publisher || '',
      subject: book.subject || '',
      grade: book.grade || '',
      topic: topic || chosen[0].title || '',
      context,
    };
  }

  function fillBookFields(book) {
    if (!book) return;
    const fields = {
      '#tbTitle': 'title',
      '#tbAuthors': 'authors',
      '#tbYear': 'year',
      '#tbPublisher': 'publisher',
      '#tbGrade': 'grade',
      '#tbSubject': 'subject',
    };
    for (const [selector, key] of Object.entries(fields)) {
      const input = $(selector);
      if (input && !input.value.trim() && book[key]) input.value = String(book[key]);
    }
  }

  function resetFound() {
    state.foundBook = null;
    const review = $('#tbReview');
    if (review) review.hidden = true;
    const text = $('#tbReviewText');
    if (text) text.value = '';
  }

  function addTextbook({ raw, sections, sources = [], found = null }) {
    const title = $('#tbTitle').value.trim() || (found && found.title) || '';
    if (!title) {
      toast('Укажите название учебника');
      $('#tbTitle').focus();
      return false;
    }
    if (!sections.length) {
      toast('Не удалось найти темы учебника');
      return false;
    }
    if (raw.length > 200000) {
      toast('Слишком большой текст: максимум 200 000 символов');
      return false;
    }
    if (state.textbooks.length >= MAX_BOOKS) {
      toast(`Можно хранить не больше ${MAX_BOOKS} учебников`);
      return false;
    }

    const book = {
      id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 120),
      authors: ($('#tbAuthors').value.trim() || (found && found.authors) || '').slice(0, 200),
      year: ($('#tbYear').value.trim() || (found && found.year) || '').slice(0, 20),
      publisher: ($('#tbPublisher').value.trim() || (found && found.publisher) || '').slice(0, 160),
      subject: ($('#tbSubject').value.trim() || (found && found.subject) || '').slice(0, 60),
      grade: ($('#tbGrade').value.trim() || (found && found.grade) || '').slice(0, 20),
      sources: (sources || []).slice(0, 8),
      sections,
      chars: raw.length,
      createdAt: Date.now(),
    };

    state.textbooks.push(book);
    state.activeBookId = book.id;
    delete state.topics[book.id];

    try {
      persistTextbooks();
    } catch {
      state.textbooks = state.textbooks.filter((item) => item.id !== book.id);
      state.activeBookId = '';
      toast('Не хватает места в браузере: сократите содержание или удалите учебник');
      return false;
    }

    renderTextbookList();
    renderTextbookBar();
    toast(`Учебник добавлен: ${sections.length} тем`);
    return true;
  }

  const TB_STEPS = [
    { stage: 'search', label: 'Отправляю запрос в веб-поиск' },
    { stage: 'sources', label: 'Проверяю источники и издательство' },
    { stage: 'building', label: 'Собираю темы и конспекты' },
  ];
  let tbProgressTimer = 0;
  let tbProgressStarted = 0;

  function tbProgressStart() {
    const box = $('#tbProgress');
    if (!box) return;
    box.hidden = false;
    const list = $('#tbProgressSteps');
    list.innerHTML = '';
    for (const step of TB_STEPS) {
      const item = document.createElement('li');
      item.dataset.stage = step.stage;
      item.textContent = step.label;
      list.appendChild(item);
    }
    $('#tbProgressLabel').textContent = 'Ищу учебник…';
    $('#tbProgressHint').hidden = true;
    $('#tbProgressBar').style.width = '8%';
    tbProgressStage('search');
    tbProgressStarted = Date.now();
    clearInterval(tbProgressTimer);
    const tick = () => {
      const seconds = Math.round((Date.now() - tbProgressStarted) / 1000);
      $('#tbProgressTime').textContent = `${seconds} с`;
      if (seconds >= 20) $('#tbProgressHint').hidden = false;
    };
    tick();
    tbProgressTimer = setInterval(tick, 500);
  }

  function tbProgressStage(stage) {
    const index = TB_STEPS.findIndex((step) => step.stage === stage);
    if (index === -1) return;
    const list = $('#tbProgressSteps');
    if (!list) return;
    [...list.children].forEach((item, i) => {
      item.className = i < index ? 'is-done' : i === index ? 'is-active' : '';
    });
    const bar = $('#tbProgressBar');
    if (bar) bar.style.width = `${15 + index * 32}%`;
  }

  function tbProgressFinish(ok) {
    clearInterval(tbProgressTimer);
    const bar = $('#tbProgressBar');
    if (bar) bar.style.width = '100%';
    const list = $('#tbProgressSteps');
    if (ok && list) [...list.children].forEach((item) => (item.className = 'is-done'));
    const box = $('#tbProgress');
    if (!ok && box) box.classList.add('is-error');
    setTimeout(() => {
      if (box) {
        box.hidden = true;
        box.classList.remove('is-error');
      }
    }, ok ? 450 : 1200);
  }

  async function readSse(body, onEvent) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) !== -1) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        let event = 'message';
        const dataLines = [];
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        try {
          onEvent(event, JSON.parse(dataLines.join('\n')));
        } catch {
          /* игнорируем битый чанк */
        }
      }
    }
  }

  async function findTextbookByMeta() {
    const title = $('#tbTitle').value.trim();
    if (title.length < 2) {
      toast('Введите название учебника');
      $('#tbTitle').focus();
      return;
    }
    const button = $('#tbFind');
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Ищу…';
    tbProgressStart();

    let settled = false;
    const settle = (ok, message) => {
      if (settled) return;
      settled = true;
      button.disabled = false;
      button.textContent = label;
      if (ok) {
        tbProgressFinish(true);
      } else {
        tbProgressFinish(false);
        toast(message || 'Не удалось найти учебник');
      }
    };

    try {
      const res = await fetch('/api/textbook/find/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          authors: $('#tbAuthors').value.trim(),
          year: $('#tbYear').value.trim(),
          publisher: $('#tbPublisher').value.trim(),
          grade: $('#tbGrade').value.trim(),
          subject: $('#tbSubject').value.trim(),
        }),
      });

      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('event-stream') || !res.body) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
        found = data;
      } else {
        await readSse(res.body, (event, data) => {
          if (event === 'stage') {
            if (data.label) $('#tbProgressLabel').textContent = data.label;
            if (data.stage) tbProgressStage(data.stage);
          } else if (event === 'result') {
            if (!data || !data.sections) {
              settle(false, 'Сервер не вернул темы учебника');
              return;
            }
            settle(true);
            showFoundBook(data);
          } else if (event === 'sources') {
            applyLateSources(data);
          } else if (event === 'error') {
            settle(false, data.error);
          }
        });
        if (!settled) settle(false, 'Сервер закрыл поиск без результата');
        return;
      }

      if (!settled) settle(false, 'Сервер не вернул результат поиска');
    } catch (err) {
      settle(false, err.message);
    }
  }

  function renderSources(list) {
    const box = $('#tbReviewSources');
    box.innerHTML = '';
    for (const source of (list || []).slice(0, 8)) {
      if (!source || !/^https?:\/\//i.test(source.url || '')) continue;
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = source.title || source.url;
      box.appendChild(link);
    }
    box.hidden = box.children.length === 0;
  }

  /** Ссылки из веб-поиска приходят после ответа — дописываем их в блок проверки. */
  function applyLateSources(data) {
    const book = state.foundBook;
    if (!book) return;
    const known = new Set((book.sources || []).map((item) => item && item.url));
    const incoming = (data.sources || []).filter(
      (item) => item && /^https?:\/\//i.test(item.url || '') && !known.has(item.url),
    );
    if (!incoming.length) return;

    book.sources = [...(book.sources || []), ...incoming].slice(0, 8);
    book.grounded = true;
    renderSources(book.sources);

    const confidence = Math.round((Number(book.textbook && book.textbook.confidence) || 0) * 100);
    const badge = $('#tbReviewBadge');
    badge.hidden = false;
    badge.textContent = `веб-поиск · ${confidence}%`;

    const note = $('#tbReviewNote');
    note.hidden = true;
    note.textContent = '';
    toast(`Подтянулись ссылки на источники: ${book.sources.length}`);
  }

  function showFoundBook(data) {
    const book = data.textbook || {};
    state.foundBook = data;
    fillBookFields(book);
    $('#tbReviewText').value = (data.sections || [])
      .map((section) => `${section.title}\n${section.summary || ''}`)
      .join('\n\n');
    $('#tbReview').hidden = false;

    const confidence = Math.round((Number(book.confidence) || 0) * 100);
    const badge = $('#tbReviewBadge');
    badge.hidden = false;
    badge.textContent = `${data.grounded ? 'веб-поиск' : 'без ссылок'} · ${confidence}%`;
    $('#tbReviewMeta').textContent = [book.title, book.authors, book.publisher, book.year].filter(Boolean).join(' · ');

    const note = $('#tbReviewNote');
    if (data.note) {
      note.hidden = false;
      note.textContent = data.note;
    } else {
      note.hidden = true;
      note.textContent = '';
    }

    renderSources(data.sources);
    $('#tbReview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    toast(`Найдено тем: ${(data.sections || []).length}. Проверьте и добавьте.`);
  }

  /* ------------------------------------------------------------------ */
  /* Solve                                                               */
  /* ------------------------------------------------------------------ */
  async function solve() {
    if (state.busy) return;
    const text = $('#taskText').value.trim();
    if (!text && !state.image) {
      toast('Вставьте текст задачи или добавьте фото');
      $('#taskText').focus();
      return;
    }

    const payload = {
      text,
      image: state.image,
      subject: $('#subject').value,
      grade: $('#grade').value,
    };
    const textbook = buildTextbookPayload(text);
    if (textbook) payload.textbook = textbook;
    state.lastPayload = payload;
    state.raw = '';
    setBusy(true);
    $('#result').hidden = false;
    $('#resultSkeleton').hidden = true;
    $('#resultBody').classList.add('cursor');
    $('#resultBody').innerHTML = '';
    $('#resultMeta').textContent = 'ИИ думает…';
    scrollToResult();

    let acc = '';
    let failure = '';
    try {
      const res = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Ошибка сервера (${res.status})`);
      }
      if (!res.body) throw new Error('Браузер не поддерживает потоковый ответ');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const event of events) {
          const line = event.trim();
          if (!line.startsWith('data:')) continue;
          let data;
          try {
            data = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (data.error) throw new Error(data.error);
          if (data.delta) {
            acc += data.delta;
            scheduleRender(acc);
          }
        }
      }
      if (!acc.trim()) throw new Error('ИИ вернул пустой ответ, попробуйте ещё раз');
    } catch (err) {
      failure = err.message || 'Не удалось получить решение';
    } finally {
      setBusy(false);
    }

    if (failure) {
      showResult(`### Не получилось\n${failure}\n\nПроверьте соединение и попробуйте снова.`, false, 'Ошибка');
      $('#resultBody').classList.remove('cursor');
      return;
    }

    state.raw = acc;
    const meta = [
      payload.subject,
      payload.grade,
      payload.textbook ? `учебник: ${payload.textbook.title}` : '',
      payload.textbook ? payload.textbook.topic : '',
    ]
      .filter(Boolean)
      .join(' · ');
    showResult(acc, false, meta || 'Решение ИИ');
    addHistory(payload, acc);
  }

  /* ------------------------------------------------------------------ */
  /* Catalog                                                             */
  /* ------------------------------------------------------------------ */
  function renderChips() {
    const subjects = ['Все', ...new Set(CATALOG.map((item) => item.subject))];
    const wrap = $('#chips');
    wrap.innerHTML = '';
    for (const subject of subjects) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${state.chip === subject ? ' is-active' : ''}`;
      btn.textContent = subject;
      btn.dataset.chip = subject;
      wrap.appendChild(btn);
    }
  }

  function filteredCatalog() {
    const query = $('#catalogSearch').value.trim().toLowerCase();
    return CATALOG.filter((item) => {
      if (state.chip !== 'Все' && item.subject !== state.chip) return false;
      if (!query) return true;
      return `${item.title} ${item.task} ${item.subject} ${item.grade} ${item.solution}`.toLowerCase().includes(query);
    });
  }

  function renderCatalog() {
    const grid = $('#catalogGrid');
    const empty = $('#catalogEmpty');
    const items = filteredCatalog();
    grid.innerHTML = '';
    empty.hidden = items.length > 0;
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'gcard';
      card.innerHTML =
        `<div class="gcard__top"><span>${escapeHtml(item.subject)}</span><span>${escapeHtml(item.grade)}</span></div>` +
        `<h2>${escapeHtml(item.title)}</h2>` +
        `<p>${escapeHtml(item.task)}</p>` +
        `<button class="btn btn--ghost btn--sm gcard__open" type="button" data-open-solution="${item.id}">Открыть разбор</button>`;
      fragment.appendChild(card);
    }
    grid.appendChild(fragment);
  }

  function openCatalogItem(id) {
    const item = CATALOG.find((entry) => entry.id === id);
    if (!item) return;
    switchTab('solve', { scroll: false });
    $('#taskText').value = item.task;
    $('#subject').value = item.subject;
    $('#grade').value = item.grade;
    updateCharCount();
    showResult(item.solution, false, `${item.subject} · ${item.grade} · каталог`);
    state.raw = item.solution;
    state.lastPayload = { text: item.task, image: '', subject: item.subject, grade: item.grade };
    scrollToResult();
  }

  function googleSearch(query) {
    const q = (query || '').trim() || 'гдз';
    const url = `https://www.google.com/search?q=${encodeURIComponent(`${q} гдз`)}`;
    window.open(url, '_blank', 'noopener');
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */
  function updateCharCount() {
    $('#charCount').textContent = `${$('#taskText').value.length} / 8000`;
  }

  function bind() {
    $$('.nav__link').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

    $('#solveForm').addEventListener('submit', (event) => {
      event.preventDefault();
      solve();
    });

    $('#taskText').addEventListener('input', updateCharCount);
    $('#fileInput').addEventListener('change', (event) => handleFile(event.target.files[0]));
    $('#removePhoto').addEventListener('click', clearPhoto);
    $('#copyBtn').addEventListener('click', () => copyText(state.raw));
    $('#againBtn').addEventListener('click', () => {
      if (!state.busy) solve();
    });

    // paste a photo anywhere on the page
    document.addEventListener('paste', (event) => {
      const items = Array.from(event.clipboardData?.items || []);
      const imageItem = items.find((item) => item.type.startsWith('image/'));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (file) {
        event.preventDefault();
        handleFile(file);
      }
    });

    // drag & drop
    const form = $('#solveForm');
    ['dragenter', 'dragover'].forEach((type) =>
      form.addEventListener(type, (event) => {
        event.preventDefault();
        form.classList.add('is-dropping');
      }),
    );
    ['dragleave', 'drop'].forEach((type) =>
      form.addEventListener(type, (event) => {
        event.preventDefault();
        form.classList.remove('is-dropping');
        if (type === 'drop') handleFile(event.dataTransfer?.files?.[0]);
      }),
    );

    $('#catalogSearch').addEventListener('input', renderCatalog);
    $('#googleBtn').addEventListener('click', () => googleSearch($('#catalogSearch').value));
    $('#chips').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-chip]');
      if (!btn) return;
      state.chip = btn.dataset.chip;
      renderChips();
      renderCatalog();
    });
    $('#catalogGrid').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-open-solution]');
      if (btn) openCatalogItem(btn.dataset.openSolution);
    });
    $('#emptySolve').addEventListener('click', () => switchTab('solve'));
    $('#emptyGoogle').addEventListener('click', () => googleSearch($('#catalogSearch').value));

    $('#copyChromeUrl').addEventListener('click', () => copyText($('#chromeUrl').textContent));
    $('#chromeUrl').textContent = `${location.origin}/?q=%s`;

    $('#historyList').addEventListener('click', (event) => {
      const openBtn = event.target.closest('[data-open]');
      const removeBtn = event.target.closest('[data-remove]');
      if (openBtn) openHistoryItem(openBtn.dataset.open);
      if (removeBtn) {
        state.history = state.history.filter((item) => item.id !== removeBtn.dataset.remove);
        persistHistory();
        renderHistory();
      }
    });
    $('#clearHistory').addEventListener('click', () => {
      if (!state.history.length) return;
      state.history = [];
      persistHistory();
      renderHistory();
      toast('История очищена');
    });
    $('#historySolve').addEventListener('click', () => switchTab('solve'));

    $('#textbookForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const raw = $('#tbText').value.trim();
      if (raw.length < 40) {
        toast('Вставьте содержание вручную или найдите учебник по автору и году');
        $('#tbText').focus();
        return;
      }
      if (addTextbook({ raw, sections: parseTextbook(raw) })) {
        event.target.reset();
        resetFound();
      }
    });

    $('#tbFile').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        toast('Файл больше 2 МБ');
        return;
      }
      try {
        const text = await file.text();
        $('#tbText').value = text.slice(0, 200000);
        if (!$('#tbTitle').value.trim()) $('#tbTitle').value = file.name.replace(/\.txt$/i, '');
        toast('Текст загружен — проверьте заголовки и сохраните');
      } catch {
        toast('Не удалось прочитать файл');
      }
    });

    $('#tbExample').addEventListener('click', () => {
      $('#tbTitle').value = 'Алгебра, 8 класс (пример)';
      $('#tbAuthors').value = 'Ю. Н. Макарычев, Н. Г. Миндюк, К. И. Нешков';
      $('#tbYear').value = '2021';
      $('#tbPublisher').value = 'Просвещение';
      $('#tbSubject').value = 'Алгебра';
      $('#tbGrade').value = '8 класс';
      $('#tbText').value = EXAMPLE_TEXTBOOK;
      toast('Пример подставлен — нажмите «Сохранить вручную»');
    });

    $('#tbFind').addEventListener('click', findTextbookByMeta);

    $('#tbSaveFound').addEventListener('click', () => {
      if (!state.foundBook) {
        toast('Сначала найдите учебник');
        return;
      }
      const raw = $('#tbReviewText').value.trim();
      if (raw.length < 20) {
        toast('Содержание пустое — добавьте темы вручную');
        return;
      }
      const sections = parseTextbook(raw);
      const found = state.foundBook.textbook || null;
      if (addTextbook({ raw, sections, sources: state.foundBook.sources || [], found })) {
        resetFound();
        $('#textbookForm').reset();
      }
    });

    $('#tbDiscardFound').addEventListener('click', resetFound);

    $('#textbookList').addEventListener('click', (event) => {
      const use = event.target.closest('[data-book-use]');
      if (use) {
        setActiveBook(use.dataset.bookUse);
        toast('Учебник выбран');
        return;
      }

      const remove = event.target.closest('[data-book-del]');
      if (remove) {
        if (!window.confirm('Удалить учебник? Это действие нельзя отменить.')) return;
        const id = remove.dataset.bookDel;
        state.textbooks = state.textbooks.filter((book) => book.id !== id);
        delete state.topics[id];
        if (state.activeBookId === id) state.activeBookId = '';
        try {
          persistTextbooks();
        } catch {
          /* ignore */
        }
        renderTextbookList();
        renderTextbookBar();
        toast('Учебник удалён');
        return;
      }

      const topicBtn = event.target.closest('[data-book-topic]');
      if (topicBtn) {
        const id = topicBtn.dataset.bookId;
        state.activeBookId = id;
        state.topics[id] = topicBtn.dataset.topic;
        try {
          persistTextbooks();
        } catch {
          /* ignore */
        }
        renderTextbookBar();
        renderTextbookList();
        switchTab('solve');
        $('#taskText').focus();
        toast(`Тема: ${topicBtn.dataset.topic}`);
      }
    });

    $('#topicSelect').addEventListener('change', (event) => {
      if (!state.activeBookId) return;
      const value = event.target.value;
      if (value) state.topics[state.activeBookId] = value;
      else delete state.topics[state.activeBookId];
      try {
        persistTextbooks();
      } catch {
        /* ignore */
      }
      renderTextbookList();
    });

    $('#clearTextbook').addEventListener('click', () => {
      state.activeBookId = '';
      try {
        persistTextbooks();
      } catch {
        /* ignore */
      }
      renderTextbookBar();
      renderTextbookList();
      toast('Учебник отвязан');
    });

    window.addEventListener('hashchange', () => {
      const tab = location.hash.replace('#', '');
      if (['solve', 'textbooks', 'catalog', 'history'].includes(tab)) switchTab(tab, { scroll: false });
    });

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      let deferred = event;
      const btn = $('#installBtn');
      btn.hidden = false;
      btn.addEventListener(
        'click',
        async () => {
          btn.hidden = true;
          deferred.prompt();
          await deferred.userChoice.catch(() => null);
          deferred = null;
        },
        { once: true },
      );
    });
    window.addEventListener('appinstalled', () => {
      $('#installBtn').hidden = true;
      toast('Приложение установлено');
    });
  }

  async function loadConfig() {
    try {
      const res = await fetch('/api/config');
      if (!res.ok) return;
      const cfg = await res.json();
      if (cfg.telegram) {
        const url = `https://t.me/${cfg.telegram}`;
        for (const id of ['#tgLink', '#footerTg']) {
          const link = $(id);
          link.href = url;
          link.hidden = false;
        }
      }
      if (!cfg.ai) {
        $('.solver__note').textContent =
          'Демо-режим: ключ ИИ не настроен, поэтому вместо решения показывается образец. Добавьте OPENAI_API_KEY — и ИИ заработает.';
      } else if (cfg.model) {
        $('#resultMeta').textContent = `Решение · ${cfg.model}`;
      }
    } catch {
      /* offline — fine */
    }
  }

  function init() {
    $('#year').textContent = String(new Date().getFullYear());
    loadHistory();
    renderHistory();
    loadTextbooks();
    renderTextbookList();
    renderTextbookBar();
    renderChips();
    renderCatalog();
    updateCharCount();
    bind();
    loadConfig();

    const params = new URLSearchParams(location.search);
    const hashTab = location.hash.replace('#', '');
    const startTab = ['solve', 'textbooks', 'catalog', 'history'].includes(hashTab) ? hashTab : params.get('tab');
    if (startTab) switchTab(startTab, { scroll: false });

    const q = params.get('q');
    if (q) {
      $('#catalogSearch').value = q;
      renderCatalog();
      switchTab('catalog', { scroll: false });
    }

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
