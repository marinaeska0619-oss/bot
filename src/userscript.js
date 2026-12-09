// ==UserScript==
// @name         Учи.ру — адаптивный решатель карточек
// @namespace    https://arena.ai/uchi-bot
// @version      1.0.0
// @description  Автоматически читает карточки на Учи.ру, решает их и отмечает ответы. Есть безопасный режим, подсказки и статистика.
// @author       you
// @match        *://uchi.ru/*
// @match        *://*.uchi.ru/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

/* global __SOLVER__ */

(function () {
  'use strict';

  /* ============================================================== *
   * 0. Окружение                                                   *
   * ============================================================== */

  const Solver = window.__SOLVER__;
  if (!Solver) {
    console.error('[uchi-bot] Ядро не загружено: соберите скрипт через `npm run build`.');
    return;
  }

  /** Версия сборки: видна в панели и первой строкой диагностики */
  const BUILD_VERSION = (() => {
    try {
      return chrome.runtime.getManifest().version;
    } catch {
      return 'userscript';
    }
  })();

  const STORE_KEY = 'uchi-bot:v1';
  const LOG_MAX = 300;

  const DEFAULTS = {
    enabled: false,          // включать только осознанно
    dryRun: true,            // по умолчанию только подсказывает, не кликает
    minConfidence: 0.6,      // ниже — пропускать
    intervalMs: 900,         // период проверки страницы
    clickDelayMs: 450,       // пауза перед кликом
    maxAnswersPerMinute: 12, // защита от «пулемёта»
    autoNext: true,          // нажимать «Дальше/Далее» после верного ответа
    skipSolved: true,        // не отвечать дважды на одинаковое задание
    log: [],
    custom: {},              // свои пары «условие → ответ»
    selectors: {},           // свои CSS-селекторы, если вёрстка изменилась
    requireDigits: true,     // не отвечать, если в задании нет ни одного числа
    stats: { solved: 0, skipped: 0, errors: 0 },
  };

  // Настройки сохраняются в localStorage, а внутри расширения — ещё и в
  // chrome.storage.local, чтобы окно расширения и страница видели одно и то же.
  const EXT = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return { ...JSON.parse(JSON.stringify(DEFAULTS)), ...raw, log: [] };
    } catch {
      return { ...JSON.parse(JSON.stringify(DEFAULTS)) };
    }
  }

  let cfg = loadCfg();
  let saveTimer = null;
  function saveCfg() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const { log, ...rest } = cfg;
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(rest));
      } catch (e) {
        console.warn('[uchi-bot] не удалось сохранить настройки', e);
      }
      if (EXT) {
        try {
          EXT.set({ [STORE_KEY]: rest });
        } catch {
          /* расширение недоступно — остаёмся на localStorage */
        }
      }
      notifyBadge();
    }, 250);
  }

  /** Сообщить расширению, включён ли помощник (для значка на иконке) */
  function notifyBadge() {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      chrome.runtime.sendMessage({ type: 'uchi-bot:state', enabled: !!cfg.enabled });
    } catch {
      /* обычная страница без расширения */
    }
  }

  /** Подтянуть настройки из chrome.storage (их меняет окно расширения) */
  function pullExtCfg() {
    if (!EXT) return;
    try {
      EXT.get(STORE_KEY, (data) => {
        const raw = data && data[STORE_KEY];
        if (!raw) return;
        const { log, custom, stats, ...rest } = raw;
        Object.assign(cfg, rest);
        syncPanel();
        notifyBadge();
      });
    } catch {
      /* нет доступа */
    }
  }

  if (EXT && EXT.onChanged) {
    try {
      EXT.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[STORE_KEY]) return;
        const raw = changes[STORE_KEY].newValue || {};
        const { log, custom, stats, ...rest } = raw;
        Object.assign(cfg, rest);
        syncPanel();
      });
    } catch {
      /* ignore */
    }
  }

  const logBox = [];
  function log(msg, kind = 'info') {
    const line = { t: new Date().toLocaleTimeString('ru-RU'), msg, kind };
    logBox.unshift(line);
    if (logBox.length > LOG_MAX) logBox.length = LOG_MAX;
    renderLog();
    (kind === 'error' ? console.warn : console.log)('[uchi-bot]', msg);
  }

  /* ============================================================== *
   * 1. DOM-утилиты                                                 *
   * ============================================================== */

  const SEL = {
    // Селекторы подобраны так, чтобы работать «из коробки» и на старом,
    // и на новом интерфейсе учи.ру. Если вёрстка поменяется — их можно
    // переопределить в настройках (поле selectorTask/selectorOption).
    task: [
      '[class*="task" i]', '[class*="exercise" i]', '[class*="quest" i]', '[class*="problem" i]',
      '[class*="card" i]', '[class*="title" i]', '[id*="task" i]', '[id*="quest" i]',
      'h1', 'h2', 'h3', 'legend',
    ].join(','),
    option: [
      'button', '[role="button"]', '[role="radio"]', '[role="option"]', '[role="checkbox"]',
      '.btn', '[class*="option" i]', '[class*="answer" i]', '[class*="variant" i]',
      '[class*="choice" i]', '[class*="card" i]', 'li',
    ].join(','),
    input: 'input[type="text"], input:not([type]), textarea, [contenteditable="true"]',
    submit: 'button, [role="button"], .btn, [class*="submit" i], [class*="check" i]',
  };

  /** Пользовательские селекторы из настроек (если автоопределение не справилось) */
  function sel(key) {
    const custom = (cfg.selectors || {})[key];
    return custom && String(custom).trim() ? custom : SEL[key];
  }

  /* ---------- «миры»: страница, iframe'ы и shadow DOM ----------
   * Учи.ру грузит задания в iframe (и иногда в web-component с shadow root).
   * Панель живёт в верхнем документе, поэтому все поиски идут не по
   * document, а по списку корней documentRoots(): так работают и обычные
   * страницы, и вложенные фреймы со своим DOM.
   */

  /** Все доступные корни документов: верхний + вложенные iframe (рекурсивно) */
  function documentRoots() {
    const out = [];
    const seen = new Set();
    const queue = [document];
    while (queue.length && out.length < 12) {
      const doc = queue.shift();
      if (!doc || seen.has(doc)) continue;
      seen.add(doc);
      out.push(doc);
      let frames = [];
      try {
        frames = [...doc.querySelectorAll('iframe, frame')];
      } catch {
        frames = [];
      }
      for (const f of frames) {
        try {
          const sub = f.contentDocument;
          if (sub && sub.documentElement && !seen.has(sub)) queue.push(sub);
        } catch {
          /* cross-origin фрейм — молча пропускаем */
        }
      }
    }
    return out;
  }

  /** Все видимые shadow root'ы на странице (web components) */
  function shadowRoots() {
    const out = [];
    for (const doc of documentRoots()) {
      let all = [];
      try {
        all = [...doc.querySelectorAll('*')];
      } catch {
        all = [];
      }
      for (const el of all) {
        if (el.shadowRoot && !out.includes(el.shadowRoot)) out.push(el.shadowRoot);
        // панель бота живёт в светлом DOM — её shadow не трогаем
      }
    }
    return out;
  }

  const isVisible = (el) => {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    const opacity = st.opacity === '' || st.opacity == null ? 1 : Number(st.opacity);
    return st.visibility !== 'hidden' && st.display !== 'none' && opacity > 0.05;
  };

  const textOf = (el) => {
    if (!el) return '';
    const raw = typeof el.innerText === 'string' && el.innerText ? el.innerText : el.textContent || '';
    return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  };

  /** Текст, который принадлежит именно этому блоку, а не его потомкам-вариантам */
  const ownTextLength = (el) => {
    let len = 0;
    for (const node of el.childNodes) {
      if (node.nodeType === 3) len += node.textContent.trim().length;
    }
    return len;
  };

  const shortText = (el, max = 48) => {
    const t = textOf(el);
    return t.length > 0 && t.length <= max ? t : '';
  };

  const alive = (el) => !!el && document.contains(el);

  /** Текст кнопки без стрелок и значков: «Дальше →» -> «дальше» */
  const buttonLabel = (el) =>
    textOf(el).toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim();

  /** «Вариант ответа» — короткий кликабельный блок, а не кнопка управления */
  const CONTROL_WORDS = /^(далее|дальше|продолжить|ответить|проверить|готово|назад|next|submit|check|отмена|пропустить|начать|старт|выйти|закрыть|меню|профиль|настройки)$/;

  const scopeLimit = () => (state.lastScopeTop > 0 ? state.lastScopeTop - 8 : Infinity);

  /** Элементы по селектору во всех корнях (страница + iframe + shadow) */
  function qsa(selector, { visible = true, skipPanel = true, roots = null } = {}) {
    const out = [];
    const seen = new Set();
    const list = roots || [...documentRoots(), ...shadowRoots()];
    for (const root of list) {
      let found = [];
      try {
        found = [...root.querySelectorAll(selector)];
      } catch {
        continue;
      }
      for (const el of found) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (skipPanel && el.closest('.uchi-bot-panel')) continue;
        if (visible && !isVisible(el)) continue;
        el.__ubiScope = root instanceof Document ? 'doc' : 'shadow';
        out.push(el);
      }
    }
    return out;
  }

  /** Есть ли внутри iframe'ов текст, то есть живут ли задания во фрейме */
  const hasFrames = () => documentRoots().length > 1 || shadowRoots().length > 0;


  function isOptionNode(el) {
    if (!isVisible(el)) return false;
    if (el.closest('.uchi-bot-panel')) return false;
    const t = textOf(el);
    if (!t || t.length > 80) return false;
    if (CONTROL_WORDS.test(t.toLowerCase())) return false;
    const label = buttonLabel(el);
    if (CONTROL_WORDS.test(label)) return false;
    // «Урок 4», «Задание 7» — подписи, а не варианты ответа
    if (/^(урок|задание|вопрос|тема|номер|шаг|part|step)\b/i.test(t)) return false;
    return true;
  }

  /**
   * Видимые элементы-варианты. Группируем по общему предку и берём самую
   * крупную группу из 2–8 элементов — это и есть список ответов.
   */
  function collectOptionNodes() {
    const nodes = qsa(sel('option')).filter(isOptionNode);
    const groups = new Map();
    for (const el of nodes) {
      const parent = el.parentElement;
      if (!parent) continue;
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(el);
    }
    let best = null;
    for (const [parent, list] of groups) {
      const uniq = [...new Set(list)];
      if (uniq.length < 2 || uniq.length > 8) continue;
      // вложенные кнопки внутри варианта не считаем отдельными вариантами
      const top = uniq.filter((el) => !uniq.some((o) => o !== el && o.contains(el)));
      if (top.length < 2) continue;
      const cls = String(parent.className || '');
      const score =
        top.length +
        (/answer|option|variant|choice|card|grid/i.test(cls) ? 6 : 0) +
        (top.every((el) => /^(button|[a-z]*)$/i.test(el.tagName) || el.getAttribute('role')) ? 1 : 0);
      if (!best || score > best.score) best = { parent, items: top, score };
    }
    return best ? best.items : [];
  }

  /** Собрать видимые кнопки-варианты (тексты нужны для сверки) */
  function collectOptions() {
    return collectOptionNodes();
  }

  function collectInputs() {
    return qsa(sel('input'));
  }

  /* ---------- распознавание текста задания ---------- */

  const JUNK_EXACT = new Set([
    'далее', 'дальше', 'продолжить', 'ответить', 'проверить', 'готово', 'назад', 'next',
    'submit', 'check', 'верно', 'неверно', 'молодец', 'отлично', 'попробуй ещё', 'попробуй еще',
    'задание', 'задания', 'вопрос', 'задача', 'ответ', 'урок', 'тема', 'начать', 'старт',
    'пропустить', 'выбрать', 'выберите', 'введите', 'заполните', 'показать', 'скрыть',
  ]);

  /** Строка похожа на реальный текст задания (а не на номер/кнопку/служебное слово) */
  function looksLikeTask(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length < 4) return false;
    if (JUNK_EXACT.has(t.toLowerCase())) return false;
    // «4», «12)», «№ 3», «1.», «задание 4» — это номера, а не условие
    if (/^(№|#)?\s*\d{1,3}[.)]?$/.test(t)) return false;
    if (/^(задание|вопрос|номер|задача|урок|шаг|part|step|страница)\s*№?\s*\d+$/i.test(t)) return false;
    // «x + 5 = 12», «7 · 8», «2/3 + 1/6» — это условие, даже если слов нет
    if (/(=|＋|\+|-|−|·|\*|\/|:|<|>)/.test(t) && (t.match(/\d/g) || []).length >= 2) return true;
    const words = t.split(' ').filter((w) => /[a-zа-яё]{2,}/i.test(w));
    const digits = (t.match(/\d/g) || []).length;
    // либо есть настоящие слова, либо много цифр (числовое выражение)
    if (words.length === 0 && digits < 2) return false;
    if (words.length === 1 && t.length < 6 && digits < 2) return false;
    return true;
  }

  /** Собрать текст элемента без текстов вариантов и без кнопок */
  /**
   * Текст блока без поддеревьев вариантов/кнопок.
   * Вычитать строки нельзя: вариант «5» встречается внутри «45».
   */
  function textWithout(el, exclude) {
    if (!el) return '';
    const skip = (node) => {
      const p = node.parentElement;
      if (!p) return true;
      if (p.closest('.uchi-bot-panel')) return true;
      const tag = p.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return true;
      if (exclude.some((ex) => ex === p || ex.contains(p))) return true;
      return false;
    };
    try {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      const parts = [];
      let n;
      let guard = 0;
      while ((n = walk.nextNode()) && guard++ < 3000) {
        const v = n.nodeValue;
        if (v && v.trim()) parts.push(v.trim());
      }
      return parts.join(' ').replace(/\s+/g, ' ').trim();
    } catch {
      return textOf(el);
    }
  }

  /** Убрать из текста номера заданий: «4 Вычисли…» -> «Вычисли…» */
  function stripNumerals(text, optionTexts) {
    let t = ` ${text} `;
    // варианты — только целыми словами, иначе «5» съест «45»
    for (const ot of optionTexts) {
      if (!ot || ot.length > 40) continue;
      const esc = ot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(^|\\s)${esc}(?=\\s|$)`, 'g'), ' ');
    }
    return t
      .replace(/^(№|#)?\s*\d{1,3}[.)]?\s+/g, ' ')     // номер в начале
      .replace(/\s+(№|#)?\s*\d{1,3}[.)]?$/g, ' ')     // номер в конце
      .replace(/\s+/g, ' ')
      .trim();
  }

  function coreTextOf(el, optionTexts) {
    let text = textOf(el);
    for (const ot of optionTexts) {
      if (ot.length >= 2) text = text.split(ot).join(' ');
    }
    return text
      .replace(/\b(далее|дальше|продолжить|ответить|проверить|готово|назад|next|submit|check)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Разметка формул в тексте — признак, что условие с формулой уже есть */
  const FORMULA_RE = /\$|class\{|\\frac|\\cdot|\\text|=|[+\-−]\s*[a-zа-я(]/i;

  /** Текст формулы из DOM (MathQuill/KaTeX), в том числе внутри iframe */
  function formulaText() {
    const parts = [];
    for (const el of qsa(
      'annotation,.mq-root-block,.mq-editable-field,[class*="mathquill" i],[class*="katex" i],[class*="mq-" i],[class*="formula" i]',
      { needsSize: false },
    )) {
      const t = textOf(el);
      if (t && /[=+\-−]/.test(t) && t.length < 120) parts.push(t);
    }
    return parts.length ? parts.sort((a, b) => b.length - a.length)[0] : '';
  }

  /* ---------- сборка карточки из нескольких корней ---------- */

  /**
   * «Карточка» — блок, внутри которого лежит и условие, и варианты/поле ввода.
   * Ищем ближайшего общего предка для пар «вариант ↔ другой вариант»,
   * «поле ввода ↔ подпись рядом». Если такого блока нет — берём body
   * того документа, где нашлись варианты.
   *
   * Это главный путь: он не зависит от имён классов учи.ру.
   */
  function findTaskCard(optionEls, inputEls) {
    const anchors = [...optionEls, ...inputEls];
    if (!anchors.length) return null;
    const optionTexts = optionEls.map(textOf).filter((t) => t && t.length <= 80);

    // поднимаемся от варианта к родителям: первый уровень, где текста больше,
    // чем самих вариантов (то есть появилось условие), — и есть карточка
    let node = anchors[0].parentElement;
    let guard = 0;
    while (node && guard++ < 14) {
      const inside = anchors.filter((el) => node.contains(el));
      if (inside.length >= 2) {
        const raw = textWithout(node, optionEls);
        const core = stripNumerals(raw, optionTexts);
        // «5 8 6» — это только варианты; «Вычисли: 45 : 9 + 3» — уже условие
        if (looksLikeTask(core)) return node;
      }
      if (node === node.ownerDocument.body) break;
      node = node.parentElement;
    }

    // одиночное поле ввода: условие обычно рядом, в том же «блоке»
    const input = inputEls[0];
    if (input) {
      let cur = input.parentElement;
      let best = null;
      let depth = 0;
      while (cur && depth++ < 6) {
        const t = coreTextOf(cur, []);
        if (looksLikeTask(t)) best = cur;
        if (t.length > 200) break;
        cur = cur.parentElement;
      }
      if (best) return best;
    }

    return null;
  }

  /**
   * Заголовок без формулы («Вынеси минус за скобки») решается только вместе
   * с формулой («x − y = −( )»), которая нарисована отдельным блоком.
   */
  function withFormula(text) {
    if (!text) return text;
    if (FORMULA_RE.test(text)) return text;
    const f = formulaText();
    if (!f || text.includes(f)) return text;
    return `${text}. ${f}`;
  }

  /**
   * Текст задания.
   *
   * Порядок:
   *  1) карточка (общий предок вариантов/поля) — читаем её текст без
   *     вариантов и кнопок: это почти всегда условие;
   *  2) если карточка не дала осмысленного текста — перебираем блоки
   *     по всем документам (включая iframe) и shadow root'ам;
   *  3) номера заданий, кнопки и подписи отбрасываются.
   */
  function collectTaskText() {
    const optionEls = collectOptionNodes();
    const inputEls = collectInputs();
    const optionTexts = optionEls.map(textOf).filter((t) => t && t.length <= 80);

    const card = findTaskCard(optionEls, inputEls);
    if (card) {
      const core = stripNumerals(textWithout(card, optionEls), optionTexts);
      if (looksLikeTask(core) && core.length <= 600) {
        state.lastScopeTop = card.getBoundingClientRect().top > 0 ? card.getBoundingClientRect().top : 0;
        return withFormula(core);
      }
    }

    // запасной путь: перебор блоков-кандидатов по всем корням
    const raw = qsa(sel('task'));
    const hasDigits = (el) => /\d/.test(textOf(el));

    const leafy = raw.filter(
      (el) => !raw.some(
        (o) => o !== el && el.contains(o) && hasDigits(o) && textOf(o).length >= 8 && textOf(o) !== textOf(el),
      ),
    );

    let optionBoxTop = Infinity;
    if (optionEls.length) {
      const tops = optionEls.map((el) => el.getBoundingClientRect().top).filter((v) => v > 0);
      if (tops.length) optionBoxTop = Math.min(...tops);
    }
    const scopeTop = scopeLimit();

    const scored = [];
    for (const el of leafy) {
      if (el.querySelector('input, textarea, [contenteditable="true"]')) continue;
      const core = stripNumerals(textWithout(el, optionEls), optionTexts);
      if (!looksLikeTask(core)) continue;
      if (core.length > 500) continue;

      const digits = (core.match(/\d/g) || []).length;
      const questiony = /[?？]|выбери|вычисли|найди|сколько|чему|реши|сравни|поставь|переведи|напиши|вставь|определи|запиши/i.test(core) ? 6 : 0;
      const own = ownTextLength(el) > 0 ? 2 : 0;

      // просроченные/скрытые верхние блоки (заголовок урока, счётчик) отсекаем
      const rect = el.getBoundingClientRect();
      if (rect.top > 0 && rect.top < scopeTop - 400) continue;

      let proximity = 0;
      if (optionBoxTop !== Infinity && rect.top > 0 && rect.top <= optionBoxTop) {
        proximity = Math.max(0, 8 - (optionBoxTop - rect.top) / 40);
      }
      const score = digits * 2.5 + questiony + own + proximity - core.length / 60;
      scored.push({ core, score });
    }

    scored.sort((a, b) => b.score - a.score);
    if (scored.length) return withFormula(scored[0].core);

    // универсальный проход: классы учи.ру могут быть случайными
    // (styled-components), поэтому ищем ЛЮБОЙ блок со своим текстом
    const generic = [];
    for (const doc of documentRoots()) {
      let all = [];
      try {
        all = [...doc.querySelectorAll('main *, section *, article *, div, p, span, label, td, li')];
      } catch {
        all = [];
      }
      for (const el of all) {
        if (el.closest('.uchi-bot-panel')) continue;
        if (el.children.length > 3) continue; // нужны «листовые» блоки
        if (el.querySelector('input,textarea,[contenteditable="true"],button')) continue;
        const own = ownTextLength(el);
        if (own < 12) continue;
        if (!isVisible(el)) continue;
        const core = stripNumerals(textWithout(el, optionEls), optionTexts);
        if (!looksLikeTask(core) || core.length > 300) continue;
        const digits = (core.match(/\d/g) || []).length;
        const q = /[?？]/.test(core) ? 3 : 0;
        const tagBonus = /^(P|LABEL|TD|LI)$/.test(el.tagName) ? 2 : 0;
        generic.push({ core, score: digits * 2 + q + tagBonus + Math.min(own, 120) / 40 - core.length / 80 });
      }
    }
    generic.sort((a, b) => b.score - a.score);
    if (generic.length) return withFormula(generic[0].core);

    // последняя попытка: весь текст документа, где есть варианты/поля
    const hosts = [optionEls[0], inputEls[0]].filter(Boolean);
    for (const host of hosts) {
      const doc = host.ownerDocument;
      const t = coreTextOf(doc.body, optionTexts);
      if (looksLikeTask(t) && t.length <= 400) return t;
    }

    return '';
  }

  /** Найти кнопку подтверждения по тексту */
  function findSubmitButton() {
    const words = /^(ответить|проверить|готово|проверить ответ|ответ)$/;
    return qsa(sel('submit'), { visible: true }).find(
      (el) => isVisible(el) && words.test(buttonLabel(el)) && !el.closest('.uchi-bot-panel'),
    );
  }

  function findNextButton() {
    const words = /^(далее|дальше|продолжить|next|следующее|следующая|следующий|дальше по уроку)$/;
    return qsa(sel('submit'), { visible: true }).find(
      (el) => isVisible(el) && words.test(buttonLabel(el)) && !el.closest('.uchi-bot-panel'),
    );
  }

  /** Ввод значения «как человек» (React/Vue слушают input-события) */
  function setInputValue(el, value) {
    if (el.isContentEditable) {
      el.focus();
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
      return;
    }
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    el.focus();
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter' }));
  }

  const clickHuman = (el) => {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  };

  /* ============================================================== *
   * 2. Обратная связь: верно/неверно                              *
   * ============================================================== */

  /** Текст страницы без скриптов/стилей и без нашей панели (по всем корням) */
  function pageText(root = null) {
    const parts = [];
    const docs = root ? [root] : documentRoots();
    for (const doc of docs) {
      if (!doc || !doc.body) continue;
      if (root && typeof doc.body.innerText === 'string' && doc.body.innerText) {
        parts.push(doc.body.innerText);
        continue;
      }
      try {
        const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            const p = node.parentElement;
            if (!p) return NodeFilter.FILTER_REJECT;
            const tag = p.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') {
              return NodeFilter.FILTER_REJECT;
            }
            if (p.closest('.uchi-bot-panel')) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          },
        });
        let n;
        let guard = 0;
        while ((n = walk.nextNode()) && guard++ < 4000) parts.push(n.nodeValue);
      } catch {
        /* ignore */
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Вердикт страницы: «верно» / «неверно» / null.
   * Смотрим все документы (включая iframe с заданием) и текст рядом с
   * выбранным вариантом — у учи.ру вердикт часто именно локальный.
   */
  function feedback() {
    const texts = [];
    for (const doc of documentRoots()) {
      if (!doc || !doc.body || !isVisible(doc.body)) continue;
      texts.push(pageText(doc).slice(-1500));
    }
    if (shadowRoots().length) texts.push(pageText().slice(-1500));
    const body = texts.join(' \n ');
    if (!body.trim()) return null;
    if (/неверно|неправильно|ошибка|попробуй ещё|попробуй еще|не совсем|подумай/i.test(body)) return 'wrong';
    if (/верно|правильно|молодец|отлично|супер|всё получилось|все получилось/i.test(body)) return 'correct';
    return null;
  }

  /* ============================================================== *
   * 3. Основной цикл                                               *
   * ============================================================== */

  const state = {
    lastTaskKey: '',
    attempts: new Map(),   // taskKey -> сколько раз пытались
    solvedKeys: new Set(),
    answerTimes: [],
    pendingKey: '',
    pendingUntil: 0,
    lastActionAt: 0,
    lastClickedNextAt: 0,
    timer: null,
    lastResult: null,
    hintOnly: false,
    blockedKey: '',
    blockedUntil: 0,
    diagnostics: '',
    frameAnswered: false,
    frameAnsweredAt: 0,
    lastScopeTop: 0,
    pendingAt: 0,
  };

  const keyOf = (t) => t.slice(0, 220).replace(/\s+/g, ' ').toLowerCase();

  function rateLimited() {
    const now = Date.now();
    state.answerTimes = state.answerTimes.filter((t) => now - t < 60_000);
    return state.answerTimes.length >= cfg.maxAnswersPerMinute;
  }

  /**
   * Решение с учётом вариантов ответа: иногда вопрос без списка
   * («в каком слове пишется жи?») решается только вместе с вариантами.
   */
  function solveWithOptions(taskText, optionTexts) {
    const direct = Solver.solve(taskText);
    if (direct && direct.confidence >= 0.6) return direct;
    if (!optionTexts || optionTexts.length < 2) return direct;

    const joined = `${taskText} : ${optionTexts.join(', ')}`;
    const withOptions = Solver.solve(joined);
    if (!withOptions) return direct;
    if (direct && direct.confidence >= withOptions.confidence) return direct;

    // ответ должен быть одним из вариантов, иначе это не тот случай
    const idx = Solver.pickOption(withOptions, optionTexts);
    return idx >= 0 ? { ...withOptions, explain: `${withOptions.explain || ''} (по вариантам)`.trim() } : direct;
  }

  function customAnswer(text) {
    const t = keyOf(text);
    for (const [k, v] of Object.entries(cfg.custom || {})) {
      if (!k.trim()) continue;
      if (t.includes(keyOf(k))) return v;
    }
    return null;
  }

  function tick() {
    if (!cfg.enabled) return;

    // 1) Есть ли задание в самом документе?
    let taskText = collectTaskText();
    const localOk = looksLikeTask(taskText);

    // 2) Если нет — ищем во фреймах и решаем «руками» фрейма.
    if (!localOk) {
      const frames = frameTasks().filter(
        (f) => looksLikeTask(f.taskText) && (f.options.length || f.hasMathField || f.signSlots),
      );
      if (frames.length) {
        const best = frames.sort((a, b) => b.taskText.length - a.taskText.length)[0];
        solveInFrame(best);
        return;
      }
      // ни тут, ни во фреймах: показываем честное «не нашёл»
      state.lastResult = null;
      setHint(null, taskText, hasFrames()
        ? 'Задание во фрейме — жду его текст (обновите страницу)'
        : 'Не нашёл текст задания на странице');
      return;
    }

    const key = keyOf(taskText);
    if (!key) return;

    if (cfg.skipSolved && state.solvedKeys.has(key)) {
      maybeNext();
      return;
    }

    if (state.attempts.get(key) >= 3) return; // сдаёмся, чтобы не спамить
    if (state.blockedKey === key && Date.now() < state.blockedUntil) return;

    // этот текст не похож на условие задачи (номер задания, кнопка и т.п.)
    if (!looksLikeTask(taskText)) {
      state.lastResult = null;
      setHint(null, taskText, 'Не нашёл текст задания на странице');
      return;
    }

    const custom = customAnswer(taskText);
    const options = collectOptions();
    const inputs = collectInputs();
    const optionTexts = options.map(textOf);

    const solved = custom
      ? { answer: custom, alt: [], kind: 'custom', confidence: 1, explain: 'своё правило' }
      : solveWithOptions(taskText, optionTexts);

    if (!solved) {
      state.lastResult = null;
      setHint(null, taskText, taskText
        ? 'Не смог распознать — откройте панель и нажмите «Запомнить ответ»'
        : 'На странице не нашёл текст задания');
      return;
    }

    if (solved.confidence < cfg.minConfidence) {
      state.lastResult = { ...solved, lowConfidence: true };
      setHint(solved, taskText, `Низкая уверенность (${solved.confidence.toFixed(2)}) — пропускаю`);
      cfg.stats.skipped++;
      saveCfg();
      syncPanel();
      return;
    }

    // Выбор варианта
    let optionIndex = -1;
    if (options.length) optionIndex = Solver.pickOption(solved, optionTexts);
    if (options.length && optionIndex === -1) {
      state.lastResult = { ...solved, noOptionMatch: true };
      setHint(solved, taskText, 'Ответ не совпал ни с одним вариантом');
      return;
    }

    setHint(solved, taskText, cfg.dryRun ? 'Подсказка (клики выключены)' : 'Отвечаю…');
    state.lastResult = solved;

    if (cfg.dryRun || state.hintOnly) return;

    // по одному заданию не кликаем повторно, пока ждём реакцию страницы
    if (state.pendingKey === key && Date.now() < state.pendingUntil) return;
    if (state.pendingKey === key && Date.now() >= state.pendingUntil) {
      // Реакции страницы не было. Раньше здесь задание помечалось решённым,
      // хотя ответ мог не уйти — теперь честно считаем попытку и пробуем иначе.
      log('Страница не отреагировала на ответ — пробую ещё раз', 'warn');
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      state.pendingKey = '';
      state.pendingUntil = 0;
      if ((state.attempts.get(key) || 0) >= 4) {
        state.blockedKey = key;
        state.blockedUntil = Date.now() + 60_000;
        setHint(null, taskText, 'Не удалось ответить — нажмите «Диагностика страницы»');
      }
      return;
    }

    if (rateLimited()) {
      log('Лимит ответов в минуту — пауза', 'warn');
      return;
    }

    setTimeout(() => act(solved, options, optionIndex, inputs, key), cfg.clickDelayMs);
  }

  /** Решение готово и задание поменялось — отвечаем, не дожидаясь тика */
  function actSoon() {
    if (!cfg.enabled || cfg.dryRun || state.hintOnly) return;
    if (state.pendingKey && Date.now() - state.pendingAt < 1200) return;
    setTimeout(() => tick(), 120);
  }

  /**
   * Знаки для карточек «Раскрой скобки»: в условии дано выражение, а в ответе
   * нужно расставить «+ / −» между теми же слагаемыми.
   *
   * Возвращает массив [1, -1, ...] (по одному на кружок) или null.
   */
  function signsForSlots(taskText, count) {
    if (!count) return null;
    const solved = Solver.solve(taskText);
    if (!solved || !/^algebra_/.test(solved.rule || '')) return null;

    const terms = Solver.parseAnswerTerms(solved.answer);
    if (!terms.length) return null;

    // беззнаковая последовательность слагаемых из ответа и из условия
    const answerBodies = terms.map((t) => t.body.replace(/[^0-9a-zа-я]/gi, ''));
    const taskBodies = Solver.signFree(taskText);

    // слагаемые ответа должны идти в том же порядке, что и в карточке
    let pos = 0;
    const ordered = [];
    for (const body of answerBodies) {
      const at = taskBodies.indexOf(body, pos);
      if (at === -1) return null;
      ordered.push({ body, at });
      pos = at + body.length;
    }
    ordered.sort((a, b) => a.at - b.at);

    const signs = ordered.map((o) => (terms.find((t) => t.body === o.body) || {}).sign || 1);
    return signs.length === count ? signs : null;
  }

  /** Решение задачи, найденной во фрейме: считаем здесь, отвечаем там */
  function solveInFrame(frame, { force = false } = {}) {
    const key = keyOf(frame.taskText);
    if (state.solvedKeys.has(key)) return;
    if (state.blockedKey === key && Date.now() < state.blockedUntil) return;
    if (state.attempts.get(key) >= 3) return;

    const custom = customAnswer(frame.taskText);
    const solved = custom
      ? { answer: custom, alt: [], kind: 'custom', confidence: 1, explain: 'своё правило' }
      : solveWithOptions(frame.taskText, frame.options);

    if (!solved) {
      state.lastResult = null;
      setHint(null, frame.taskText, 'Задание во фрейме не распознано');
      return;
    }

    if (solved.confidence < cfg.minConfidence) {
      state.lastResult = { ...solved, lowConfidence: true };
      setHint(solved, frame.taskText, `Низкая уверенность (${solved.confidence.toFixed(2)}) — пропускаю`);
      return;
    }

    // карточка со знаками «+ / −»: вместо вариантов расставляем знаки
    const signs = signsForSlots(frame.taskText, frame.signSlots || 0);
    if (signs) {
      setHint(
        { ...solved, answer: signs.map((x) => (x > 0 ? '+' : '−')).join(' ') },
        frame.taskText,
        cfg.dryRun ? 'Подсказка (клики выключены)' : 'Ставлю знаки…',
      );
      state.lastResult = solved;
      if (cfg.dryRun || state.hintOnly) return;
      if (!force && state.pendingKey === key && Date.now() - state.pendingAt < 4000) return;
      state.pendingKey = key;
      state.pendingAt = Date.now();
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      state.answerTimes.push(Date.now());
      log(`Ставлю знаки: ${signs.map((x) => (x > 0 ? '+' : '−')).join(' ')}`);
      broadcast('uchi-bot:frame-answer', {
        answer: solved.answer,
        answerSigns: signs,
        taskText: frame.taskText,
      });
      return;
    }

    let optionText = '';
    if (frame.options.length) {
      const idx = Solver.pickOption(solved, frame.options);
      if (idx === -1) {
        state.lastResult = { ...solved, noOptionMatch: true };
        setHint(solved, frame.taskText, 'Ответ не совпал ни с одним вариантом');
        return;
      }
      optionText = frame.options[idx];
    }

    if (!frame.options.length && !frame.hasMathField) {
      // нечего нажимать в этом фрейме — но не блокируем, возможно,
      // поле появится после фокуса; frames.js попробует сам
      log('Во фрейме нет ни вариантов, ни поля — пробую ввод в формулу', 'warn');
    }

    setHint(solved, frame.taskText, cfg.dryRun ? 'Подсказка (клики выключены)' : 'Отвечаю во фрейме…');
    state.lastResult = solved;
    if (cfg.dryRun || state.hintOnly) return;

    if (!force && state.pendingKey === key && Date.now() - state.pendingAt < 4000) return;
    if (rateLimited()) {
      log('Лимит ответов в минуту — пауза', 'warn');
      return;
    }

    state.pendingKey = key;
    state.pendingAt = Date.now();
    state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
    state.answerTimes.push(Date.now());
    log(`Отправляю ответ во фрейм: «${optionText || solved.answer}»`);

    broadcast('uchi-bot:frame-answer', {
      answer: solved.answer,
      optionText,
      taskText: frame.taskText,
    });

    // фрейм мог не ответить (нет нашего скрипта в нём) — открываем клавиатуру сами
    if (!frame.keyboardOpen) {
      setTimeout(() => {
        if (!state.frameAnswered) pokeFrame();
      }, 1500);
    }

    // фрейм мог не ответить — считаем, что задание закрыто после проверки
    setTimeout(() => {
      const fb = feedback();
      if (fb === 'correct') {
        cfg.stats.solved++;
        state.solvedKeys.add(key);
        saveCfg();
        syncPanel();
        log('Верно ✔', 'ok');
        if (cfg.autoNext) setTimeout(maybeNext, 600);
      }
    }, 2500);
  }

  function act(solved, options, optionIndex, inputs, key) {
    if (!cfg.enabled || cfg.dryRun) return;
    const before = feedback();
    state.pendingKey = key;
    state.pendingAt = Date.now();
    state.pendingUntil = Date.now() + 6000;

    if (options.length && optionIndex >= 0) {
      const el = options[optionIndex];
      if (!alive(el)) return;
      clickHuman(el);
      state.answerTimes.push(Date.now());
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      log(`Клик по варианту «${textOf(el).slice(0, 30)}» (${solved.explain || solved.kind})`);
      finishAfterDelay(key, before);
      return;
    }

    if (inputs.length) {
      const target = inputs[0];
      if (!alive(target)) return;
      setInputValue(target, solved.answer);
      state.answerTimes.push(Date.now());
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      log(`Ввёл ответ: ${solved.answer}`);
      setTimeout(() => {
        const btn = findSubmitButton();
        if (btn) {
          clickHuman(btn);
          log('Нажал «Ответить»');
        }
        finishAfterDelay(key, before);
      }, 250);
      return;
    }

    // Ответить некуда. Раньше бот в этом случае молча помечал задание
    // решённым — из-за этого пользователь видел «успех» без ответа.
    state.lastResult = null;
    state.blockedKey = state.taskKey;
    state.blockedUntil = Date.now() + 60_000;
    setHint(null, taskText, 'Не нашёл варианты ответа или поле ввода');
    log('Не нашёл ни вариантов, ни полей ввода — пропускаю это задание', 'warn');
    log('Что видит бот — кнопка «Диагностика страницы»', 'warn');
  }

  function finishAfterDelay(key, beforeFeedback) {
    state.pendingKey = key;
    state.pendingUntil = Math.max(state.pendingUntil, Date.now() + 3000);
    setTimeout(() => {
      const after = feedback();
      if (after === 'correct' && after !== beforeFeedback) {
        cfg.stats.solved++;
        state.solvedKeys.add(key);
        saveCfg();
        syncPanel();
        log('Верно ✔', 'ok');
        if (cfg.autoNext) setTimeout(maybeNext, 600);
      } else if (after === 'wrong' && after !== beforeFeedback) {
        cfg.stats.errors++;
        saveCfg();
        syncPanel();
        log('Неверно ✘ — больше не пробую это задание', 'error');
        state.solvedKeys.add(key);
      }
    }, 1200);
  }

  function maybeNext() {
    if (!cfg.enabled || !cfg.autoNext) return;
    // страница ещё не сменила задание — не жмём «Далее» повторно
    if (state.lastClickedNextAt && Date.now() - state.lastClickedNextAt < 2500) return;
    const btn = findNextButton();
    if (btn && Date.now() - state.lastActionAt > 1500) {
      state.lastActionAt = Date.now();
      clickHuman(btn);
      state.lastClickedNextAt = Date.now();
      log('Переход к следующему заданию');
    }
  }

  /* ============================================================== *
   * 4. Панель управления                                           *
   * ============================================================== */

  const css = document.createElement('style');
  css.textContent = `
  .uchi-bot-panel{position:fixed;z-index:2147483000;right:16px;bottom:16px;width:330px;
    font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;
    color:#e9eef5;background:#151a24;border:1px solid #2b3547;border-radius:14px;
    box-shadow:0 18px 50px rgba(0,0,0,.45);overflow:hidden;user-select:none}
  .uchi-bot-panel *{box-sizing:border-box}
  .ubi-head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#1b2231;cursor:move}
  .ubi-dot{width:9px;height:9px;border-radius:50%;background:#5b6678;flex:0 0 auto}
  .ubi-dot.on{background:#39d98a;box-shadow:0 0 8px #39d98a}
  .ubi-title{font-weight:600;flex:1}
  .ubi-icon{background:none;border:0;color:#93a1b5;cursor:pointer;font-size:15px;padding:2px 5px;border-radius:6px}
  .ubi-icon:hover{background:#26303f;color:#fff}
  .ubi-body{padding:10px 12px 12px;max-height:60vh;overflow:auto}
  .ubi-body.hidden{display:none}
  .ubi-row{display:flex;align-items:center;gap:8px;margin:7px 0}
  .ubi-row label{flex:1;color:#b9c4d4}
  .ubi-row input[type=number]{width:66px}
  .ubi-row input[type=text],.ubi-row input[type=number]{background:#0e131b;border:1px solid #2b3547;
    color:#e9eef5;border-radius:7px;padding:4px 7px;font:inherit}
  .ubi-switch{appearance:none;width:38px;height:21px;background:#2b3547;border-radius:20px;position:relative;
    cursor:pointer;transition:.15s;flex:0 0 auto}
  .ubi-switch:checked{background:#39d98a}
  .ubi-switch:after{content:"";position:absolute;top:3px;left:3px;width:15px;height:15px;border-radius:50%;
    background:#fff;transition:.15s}
  .ubi-switch:checked:after{left:20px}
  .ubi-card{margin-top:10px;padding:9px 10px;border-radius:10px;background:#0f141d;border:1px solid #232c3b}
  .ubi-label{color:#7d8ba1;font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px}
  .ubi-answer{font:600 20px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:#8ef0bb;word-break:break-all}
  .ubi-muted{color:#7d8ba1;font-size:12px;margin-top:3px}
  .ubi-task{color:#aebbd0;font-size:12px;max-height:56px;overflow:hidden;margin-bottom:6px}
  .ubi-btns{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
  .ubi-btn{flex:1;min-width:88px;background:#22304a;border:1px solid #33456a;color:#dce6f5;border-radius:8px;
    padding:6px 8px;cursor:pointer;font:inherit}
  .ubi-btn:hover{background:#2b3c5b}
  .ubi-btn.primary{background:#2f7d5b;border-color:#3f9b71}
  .ubi-btn.primary:hover{background:#37956b}
  .ubi-log{font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;max-height:120px;overflow:auto;
    color:#93a1b5;margin-top:8px}
  .ubi-log .ok{color:#5ee49b}
  .ubi-log .error{color:#ff8a8a}
  .ubi-log .warn{color:#ffd479}
  .ubi-badge{display:inline-block;padding:1px 6px;border-radius:6px;background:#26303f;color:#9fb0c8;font-size:11px}
  .ubi-stats{display:flex;gap:10px;font-size:12px;color:#9fb0c8;margin-top:6px}
  .ubi-diag{display:none;margin:8px 0 0;padding:9px 10px;border-radius:9px;background:#0b1119;
    border:1px solid #22303f;color:#9fb0c8;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;
    max-height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word}
  .ubi-diag.show{display:block}
  `;
  document.documentElement.appendChild(css);

  const panel = document.createElement('div');
  panel.className = 'uchi-bot-panel';
  panel.innerHTML = `
    <div class="ubi-head">
      <span class="ubi-dot" id="ubi-dot"></span>
      <span class="ubi-title">Помощник Учи.ру</span>
      <span class="ubi-badge" id="ubi-ver" title="Версия расширения">v—</span>
      <span class="ubi-badge" id="ubi-mode">пауза</span>
      <button class="ubi-icon" id="ubi-min" title="Свернуть">—</button>
    </div>
    <div class="ubi-body" id="ubi-body">
      <div class="ubi-row">
        <label for="ubi-en">Включить</label>
        <input class="ubi-switch" type="checkbox" id="ubi-en">
      </div>
      <div class="ubi-row">
        <label for="ubi-dry">Только подсказки (без кликов)</label>
        <input class="ubi-switch" type="checkbox" id="ubi-dry">
      </div>
      <div class="ubi-row">
        <label for="ubi-conf">Порог уверенности</label>
        <input type="number" id="ubi-conf" min="0" max="1" step="0.05">
      </div>
      <div class="ubi-row">
        <label for="ubi-int">Проверка, мс</label>
        <input type="number" id="ubi-int" min="300" max="5000" step="100">
      </div>
      <div class="ubi-row">
        <label for="ubi-next">Само «Далее»</label>
        <input class="ubi-switch" type="checkbox" id="ubi-next">
      </div>

      <div class="ubi-card">
        <div class="ubi-label">Задание</div>
        <div class="ubi-task" id="ubi-task">—</div>
        <div class="ubi-label">Предлагаемый ответ</div>
        <div class="ubi-answer" id="ubi-ans">—</div>
        <div class="ubi-muted" id="ubi-meta">Ожидание страницы с заданием…</div>
        <div class="ubi-btns">
          <button class="ubi-btn" id="ubi-solve">Решить сейчас</button>
          <button class="ubi-btn primary" id="ubi-answer">Ответить</button>
        </div>
        <div class="ubi-btns">
          <button class="ubi-btn" id="ubi-copy">Скопировать</button>
          <button class="ubi-btn" id="ubi-rule">Запомнить ответ</button>
        </div>
        <div class="ubi-btns">
          <button class="ubi-btn" id="ubi-diag">Диагностика страницы</button>
          <button class="ubi-btn" id="ubi-diagcopy">Скопировать диагностику</button>
        </div>
        <div class="ubi-btns">
          <button class="ubi-btn" id="ubi-poke">Открыть клавиатуру (клик по фрейму)</button>
        </div>
        <pre class="ubi-diag" id="ubi-diagout"></pre>
      </div>

      <div class="ubi-stats">
        <span>✔ <b id="ubi-ok">0</b></span>
        <span>✘ <b id="ubi-err">0</b></span>
        <span>⏭ <b id="ubi-skip">0</b></span>
      </div>
      <div class="ubi-log" id="ubi-log"></div>
    </div>`;
  document.documentElement.appendChild(panel);

  const $ = (id) => panel.querySelector('#' + id);
  const els = {
    dot: $('ubi-dot'), mode: $('ubi-mode'), body: $('ubi-body'), min: $('ubi-min'), ver: $('ubi-ver'),
    en: $('ubi-en'), dry: $('ubi-dry'), conf: $('ubi-conf'), int: $('ubi-int'), next: $('ubi-next'),
    task: $('ubi-task'), ans: $('ubi-ans'), meta: $('ubi-meta'),
    solve: $('ubi-solve'), answer: $('ubi-answer'), copy: $('ubi-copy'), rule: $('ubi-rule'),
    diag: $('ubi-diag'), diagout: $('ubi-diagout'), diagcopy: $('ubi-diagcopy'), poke: $('ubi-poke'),
    ok: $('ubi-ok'), err: $('ubi-err'), skip: $('ubi-skip'), log: $('ubi-log'),
  };

  function syncPanel() {
    if (els.ver) els.ver.textContent = 'v' + BUILD_VERSION;
    els.en.checked = cfg.enabled;
    els.dry.checked = cfg.dryRun;
    els.conf.value = cfg.minConfidence;
    els.int.value = cfg.intervalMs;
    els.next.checked = cfg.autoNext;
    els.dot.classList.toggle('on', cfg.enabled);
    els.mode.textContent = !cfg.enabled ? 'пауза' : cfg.dryRun ? 'подсказки' : 'авто';
    els.mode.style.color = !cfg.enabled ? '#9fb0c8' : cfg.dryRun ? '#ffd479' : '#5ee49b';
    els.ok.textContent = cfg.stats.solved;
    els.err.textContent = cfg.stats.errors;
    els.skip.textContent = cfg.stats.skipped;
  }

  let lastHint = null;
  function setHint(solved, taskText, note) {
    lastHint = { solved, taskText };
    els.task.textContent = taskText.slice(0, 300);
    els.ans.textContent = solved ? solved.answer : '—';
    els.meta.textContent = solved
      ? `${note || ''} · ${solved.kind} · уверенность ${(solved.confidence ?? 0).toFixed(2)}`
      : note || '';
  }

  function renderLog() {
    if (!els.log) return;
    els.log.innerHTML = logBox
      .slice(0, 40)
      .map((l) => `<div class="${l.kind}">${l.t} — ${l.msg}</div>`)
      .join('');
  }

  els.en.addEventListener('change', () => {
    cfg.enabled = els.en.checked;
    saveCfg();
    syncPanel();
    log(cfg.enabled ? 'Помощник включён' : 'Помощник выключен');
  });
  els.dry.addEventListener('change', () => {
    cfg.dryRun = els.dry.checked;
    saveCfg();
    syncPanel();
  });
  els.conf.addEventListener('change', () => {
    cfg.minConfidence = Math.min(1, Math.max(0, Number(els.conf.value) || 0));
    saveCfg();
  });
  els.int.addEventListener('change', () => {
    cfg.intervalMs = Math.min(5000, Math.max(300, Number(els.int.value) || 900));
    saveCfg();
    restartLoop();
  });
  els.next.addEventListener('change', () => {
    cfg.autoNext = els.next.checked;
    saveCfg();
  });

  els.min.addEventListener('click', () => {
    els.body.classList.toggle('hidden');
    els.min.textContent = els.body.classList.contains('hidden') ? '+' : '—';
  });

  els.solve.addEventListener('click', () => {
    const text = collectTaskText();
    const solved = solveWithOptions(text, collectOptions().map(textOf));
    if (!solved) {
      setHint(null, text, 'Не распознал задание — попробуйте «Запомнить ответ»');
      return;
    }
    setHint(solved, text, 'Ручной запуск');
    log(`Решение: ${solved.answer} (${solved.rule || solved.kind})`, 'ok');
  });

  els.answer.addEventListener('click', () => {
    const text = collectTaskText();

    // 1) задание в самом документе: варианты/поле ввода тут же
    const options = collectOptions();
    const inputs = collectInputs();
    if (options.length || inputs.length) {
      const solved = solveWithOptions(text, options.map(textOf)) || (lastHint?.solved ?? null);
      if (!solved) return log('Нечего отвечать', 'warn');
      const idx = options.length ? Solver.pickOption(solved, options.map(textOf)) : -1;
      if (options.length && idx === -1) return log('Ответ не найден среди вариантов', 'warn');
      act(solved, options, idx, inputs, keyOf(text));
      return;
    }

    // 2) задание во фрейме: решаем и передаём ответ внутрь фрейма
    const frames = frameTasks().filter((f) => looksLikeTask(f.taskText));
    if (frames.length) {
      const best = frames.sort((a, b) => b.taskText.length - a.taskText.length)[0];
      log('Задание во фрейме — отправляю ответ внутрь', 'info');
      solveInFrame(best, { force: true });
      return;
    }

    // 3) последний шанс: показать хотя бы решение
    const solved = solveWithOptions(text, []) || (lastHint?.solved ?? null);
    if (!solved) return log('Нечего отвечать', 'warn');
    log(`Ответ: ${solved.answer}. Поля ввода не нашёл — нажмите «Открыть клавиатуру»`, 'warn');
  });

  /** Копирование текста в буфер (с запасным путём для http и старых браузеров) */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.documentElement.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  els.copy.addEventListener('click', async () => {
    const text = lastHint?.solved?.answer || collectTaskText();
    if (!text) return;
    const ok = await copyText(text);
    log(ok ? 'Скопировано — можно вставить в чат' : 'Буфер обмена недоступен', ok ? 'ok' : 'warn');
  });

  /** Диагностика: что именно бот видит на странице */
  function buildDiagnostics() {
    const task = collectTaskText();
    const options = collectOptionNodes();
    const inputs = collectInputs();
    const submit = findSubmitButton();
    const next = findNextButton();
    const solved = task ? Solver.solve(task) : null;

    // кандидаты в текст задания — чтобы видеть, что бот отбросил
    const cands = qsa(sel('task'))
      .map((el) => ({ t: textOf(el).slice(0, 90), ok: looksLikeTask(coreTextOf(el, [])) }))
      .slice(0, 12);

    const roots = documentRoots();
    const shadows = shadowRoots();
    const card = findTaskCard(options, inputs);

    const lines = [];
    lines.push(`ВЕРСИЯ РАСШИРЕНИЯ: ${BUILD_VERSION}`);
    lines.push('URL: ' + location.href.slice(0, 120));
    lines.push(`iframe: ${roots.length - 1}, shadow DOM: ${shadows.length}`);
    const framesSeen = frameTasks();
    if (roots.length > 1 || framesSeen.length) {
      lines.push(`фреймов с текстом задания: ${framesSeen.length}`);
      for (const f of framesSeen) {
      lines.push(` · ${f.taskText.slice(0, 80)}`);
      lines.push(
        `   вариантов во фрейме: ${f.options.length}, поле ввода: ${f.hasMathField ? 'да' : 'нет'}, ` +
          `клавиатура: ${f.keyboardOpen ? 'открыта' : 'закрыта'}`,
      );
      if (f.keys && f.keys.length) lines.push(`   клавиши: ${f.keys.join(' ')}`);
      if (f.href) lines.push(`   адрес фрейма: ${f.href}`);
      if (f.domHint) lines.push(`   элементы: ${String(f.domHint).slice(0, 300)}`);
    }
      if (roots.length > 1 && !framesSeen.length) {
        lines.push(' ! задание во фрейме, но frames.js не прислал текст — проверьте, что расширение обновлено (⟳)');
      }
    }
    lines.push(`карточка задания: ${card ? '<' + card.tagName.toLowerCase() + ' class="' + String(card.className || '').slice(0, 40) + '">' : '— не найдена —'}`);
    for (let i = 1; i < roots.length; i++) {
      const d = roots[i];
      const bodyLen = (d.body && (d.body.innerText || d.body.textContent) || '').trim().length;
      lines.push(` фрейм ${i}: ${String(d.location && d.location.href || '').slice(0, 90)} · текста ${bodyLen} симв.`);
    }
    lines.push('');
    lines.push('ЗАДАНИЕ: ' + (task || '— не найдено —'));
    lines.push('похоже на задание: ' + (looksLikeTask(task) ? 'да' : 'НЕТ'));
    lines.push('решение: ' + (solved ? `${solved.answer} (${solved.rule}, ${solved.confidence})` : 'не распознано'));
    lines.push('');
    lines.push(`ВАРИАНТЫ (${options.length}): ` + (options.map((o) => textOf(o)).join(' | ') || '—'));
    lines.push(`ПОЛЯ ВВОДА (${inputs.length}): ` + inputs.map((i) => i.tagName.toLowerCase()).join(', '));
    lines.push(`КНОПКА ОТВЕТА: ${submit ? textOf(submit) : '—'} | ДАЛЕЕ: ${next ? textOf(next) : '—'}`);
    lines.push('');
    lines.push('ТЕКСТ ДОКУМЕНТОВ:');
    for (let i = 0; i < roots.length && i < 4; i++) {
      const d = roots[i];
      let t = '';
      try {
        t = (d.body && (d.body.innerText || d.body.textContent) || '').replace(/\s+/g, ' ').trim();
      } catch {
        t = '(нет доступа)';
      }
      lines.push(` документ ${i}: ` + JSON.stringify(t.slice(0, 400)));
    }
    lines.push('');
    lines.push('КАНДИДАТЫ В ТЕКСТ ЗАДАНИЯ:');
    for (const c of cands) lines.push(` ${c.ok ? '✓' : '✗'} ${JSON.stringify(c.t)}`);
    return lines.join('\n');
  }

  els.diag.addEventListener('click', () => {
    const out = buildDiagnostics();
    state.diagnostics = out;
    els.diagout.textContent = out;
    els.diagout.classList.add('show');
    log('Диагностика собрана — нажмите «Скопировать диагностику»', 'ok');
  });

  els.diagcopy.addEventListener('click', async () => {
    const out = state.diagnostics || buildDiagnostics();
    state.diagnostics = out;
    const ok = await copyText(out);
    log(ok ? 'Диагностика скопирована — вставьте её в чат' : 'Не удалось скопировать', ok ? 'ok' : 'warn');
  });

  els.poke.addEventListener('click', () => {
    const done = pokeFrame();
    log(done ? 'Кликнул по фрейму — клавиатура должна появиться' : 'Фрейм не найден', done ? 'ok' : 'warn');
    setTimeout(() => log('Если клавиатура появилась — нажмите «Ответить»'), 600);
  });

  els.rule.addEventListener('click', () => {
    if (!lastHint?.solved) return;
    const cond = (prompt('При каком условии (фрагмент текста задания) использовать ответ?', lastHint.taskText.slice(0, 40)) || '').trim();
    if (!cond) return;
    const val = (prompt('Ответ:', lastHint.solved.answer) || '').trim();
    if (!val) return;
    cfg.custom[cond] = val;
    saveCfg();
    log(`Запомнил правило «${cond}» → ${val}`, 'ok');
  });

  // перетаскивание
  (() => {
    const head = panel.querySelector('.ubi-head');
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;
    let dragging = false;
    head.addEventListener('pointerdown', (e) => {
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      const r = panel.getBoundingClientRect();
      ox = r.left;
      oy = r.top;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.left = ox + 'px';
      panel.style.top = oy + 'px';
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      panel.style.left = Math.max(0, ox + e.clientX - sx) + 'px';
      panel.style.top = Math.max(0, oy + e.clientY - sy) + 'px';
    });
    window.addEventListener('pointerup', () => (dragging = false));
  })();

  /* ============================================================== *
   * 5. Запуск                                                      *
   * ============================================================== */

  function restartLoop() {
    clearInterval(state.timer);
    state.timer = setInterval(tick, cfg.intervalMs);
  }

  // горячая клавиша Alt+U — пауза/старт
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'u') {
      cfg.enabled = !cfg.enabled;
      saveCfg();
      syncPanel();
      log(cfg.enabled ? 'Старт (Alt+U)' : 'Пауза (Alt+U)');
    }
  });

  // сброс «уже решённых» при смене страницы
  window.addEventListener('popstate', () => {
    state.solvedKeys.clear();
    state.attempts.clear();
  });

  // отладочный доступ (в консоли браузера): __uchiBot.state / .feedback() / .cfg
  /* ============================================================== *
   * 4.1 Связь с фреймами (задания внутри iframe)                   *
   * ============================================================== */

  const framePeek = new Map(); // frameId -> {taskText, options, at}

  /**
   * Запасной путь: если фрейм не ответил на сообщение (например, в нём
   * нет нашего скрипта), открываем клавиатуру кликом по фрейму из верхнего
   * документа. Тогда учи.ру показывает кнопки в самом фрейме, и они
   * становятся частью его DOM — дальше работает обычный путь.
   */
  function pokeFrame() {
    const frames = [...document.querySelectorAll('iframe')].filter((f) => f.getBoundingClientRect().height > 150);
    if (!frames.length) return false;
    const f = frames.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
    try {
      const r = f.getBoundingClientRect();
      const opts = {
        bubbles: true,
        cancelable: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + Math.min(r.height * 0.45, 260),
      };
      f.dispatchEvent(new PointerEvent('pointerdown', opts));
      f.dispatchEvent(new MouseEvent('mousedown', opts));
      f.dispatchEvent(new PointerEvent('pointerup', opts));
      f.dispatchEvent(new MouseEvent('mouseup', opts));
      f.click();
      log('Кликнул по фрейму, чтобы открыть клавиатуру', 'info');
      return true;
    } catch {
      return false;
    }
  }

  /** Отправить настройки и ответ во фреймы (кликать нужно там, где DOM задания) */
  function broadcast(type, payload) {
    const targets = [...document.querySelectorAll('iframe')];
    const msg = { type, cfg: { ...cfg, custom: undefined }, ...payload };
    for (const f of targets) {
      try {
        f.contentWindow.postMessage(msg, '*');
      } catch {
        /* cross-origin / отсоединён */
      }
    }
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'uchi-bot:frame-peek') {
      if (!data.taskText) return;
      framePeek.set(data.frameId || 'frame', {
        taskText: data.taskText,
        options: data.options || [],
        at: Date.now(),
      });
      return;
    }

    if (data.type === 'uchi-bot:frame-answer-done') {
      state.frameAnswered = true;
      state.frameAnsweredAt = Date.now();
      log(
        data.ok === false
          ? 'Фрейм не смог ввести ответ — нужен клик по формуле'
          : `Фрейм ввёл ответ: ${data.answer || ''}${data.okPressed ? ' (нажал OK)' : ''}`,
        data.ok === false ? 'warn' : 'ok',
      );
    }
  });

  /** Живые снимки из фреймов (последние 15 секунд) */
  function frameTasks() {
    const now = Date.now();
    for (const [id, v] of framePeek) if (now - v.at > 15_000) framePeek.delete(id);
    return [...framePeek.values()];
  }

  window.__uchiBot = {
    state, cfg, feedback, collectOptions, collectTaskText, solveWithOptions,
    solve: (t) => Solver.solve(t || collectTaskText()),
    diagnostics: () => buildDiagnostics(),
    looksLikeTask,
    saveCfg,
  };

  /**
   * Мост для окна расширения (popup): peek / solve / answer / config / toggle.
   * Доступен только если страница открыта как content script расширения.
   */
  function peekResult() {
    const text = collectTaskText();
    const options = collectOptions();
    const optionTexts = options.map(textOf);
    const solved = customAnswer(text) || solveWithOptions(text, optionTexts);
    if (!solved) return { task: text, answer: '', confidence: 0, note: 'не распознал задание' };
    return {
      task: text,
      answer: solved.answer,
      confidence: solved.confidence,
      kind: solved.kind,
      note: '',
      optionIndex: Solver.pickOption(solved, optionTexts),
    };
  }

  function applyExternalCfg(partial) {
    if (!partial || typeof partial !== 'object') return;
    const { log, custom, stats, ...rest } = partial;
    Object.assign(cfg, rest);
    saveCfg();
    syncPanel();
    restartLoop();
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      switch (msg && msg.type) {
        case 'uchi-bot:peek':
          sendResponse(peekResult());
          return true;
        case 'uchi-bot:solve': {
          const res = peekResult();
          if (res.answer) setHint(res, res.task, 'Ручной запуск');
          sendResponse(res);
          return true;
        }
        case 'uchi-bot:answer': {
          const text = collectTaskText();
          const options = collectOptions();
          const optionTexts = options.map(textOf);
          const solved = customAnswer(text) || solveWithOptions(text, optionTexts);
          if (!solved) {
            sendResponse({ task: text, answer: '', note: 'нечего отвечать' });
            return true;
          }
          const idx = options.length ? Solver.pickOption(solved, optionTexts) : -1;
          const inputs = collectInputs();
          if (options.length && idx === -1) {
            sendResponse({ task: text, answer: solved.answer, confidence: solved.confidence, note: 'ответа нет среди вариантов' });
            return true;
          }
          act(solved, options, idx, inputs, keyOf(text));
          sendResponse({ task: text, answer: solved.answer, confidence: solved.confidence, kind: solved.kind, note: 'отправлено' });
          return true;
        }
        case 'uchi-bot:config':
          applyExternalCfg(msg.cfg);
          sendResponse({ ok: true });
          return true;
        case 'uchi-bot:toggle':
          cfg.enabled = !cfg.enabled;
          saveCfg();
          syncPanel();
          log(cfg.enabled ? 'Помощник включён (Alt+U)' : 'Помощник выключен (Alt+U)');
          sendResponse({ ok: true, enabled: cfg.enabled });
          return true;
        default:
          return false;
      }
    });
  }

  syncPanel();
  restartLoop();
  pullExtCfg();
  broadcast('uchi-bot:frame-config', {});
  setInterval(() => broadcast('uchi-bot:frame-config', {}), 5000);
  notifyBadge();
  log('Панель загружена. Alt+U — старт/пауза. По умолчанию включены только подсказки.');
})();
