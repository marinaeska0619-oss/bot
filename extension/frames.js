/* Сгенерировано 2026-12-09 — правьте src/ и запускайте npm run build */
/* Помощник Учи.ру — модуль для вложенных фреймов */
/**
 * Тестовый модуль расширения: запускается в КАЖДОМ фрейме (all_frames).
 *
 * Зачем: учи.ру часто рисует задание внутри iframe, а панель расширения
 * живёт в верхнем документе. Здесь мы:
 *   1) ждём, пока в этом документе появится осмысленное задание;
 *   2) отправляем его наверх (postMessage) — content.js соберёт всё в кучу;
 *   3) принимаем обратно готовый ответ и кликаем вариант / вводим текст.
 *
 * Панель здесь не создаётся — только работа с DOM.
 */
(function () {
  'use strict';

  const BOT = 'uchi-bot';
  const FRAME_ID = (() => {
    try {
      return `${window.name || ''}|${location.href}`.slice(0, 200);
    } catch {
      return 'frame';
    }
  })();

  // Настройки приходят от content.js верхнего документа
  const cfg = {
    enabled: false,
    dryRun: false,
    minConfidence: 0.6,
    clickDelayMs: 250,
    selectors: {},
  };

  const state = {
    lastKey: '',
    lastSent: 0,
    solvedKeys: new Set(),
    attempts: new Map(),
    pendingKey: '',
    pendingUntil: 0,
  };

  /* ---------------- утилиты DOM ---------------- */

  const isVisible = (el) => {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    const op = st.opacity === '' || st.opacity == null ? 1 : Number(st.opacity);
    return st.visibility !== 'hidden' && st.display !== 'none' && op > 0.05;
  };

  const textOf = (el) => {
    if (!el) return '';
    const raw = typeof el.innerText === 'string' && el.innerText ? el.innerText : el.textContent || '';
    return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  };

  const buttonLabel = (el) =>
    textOf(el).toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim();

  const isVisibleAny = (el) => isVisible(el);

  /** Мягкая проверка: элемент в DOM и не скрыт display:none/visibility:hidden */
  function isAttachedVisible(el) {
    if (!el || !el.isConnected) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }

  /** shadow-корни этого документа */
  function shadowRoots() {
    const out = [];
    let all = [];
    try {
      all = [...document.querySelectorAll('*')];
    } catch {
      all = [];
    }
    for (const el of all) if (el.shadowRoot) out.push(el.shadowRoot);
    return out;
  }

  function qsa(selector, { needsSize = true } = {}) {
    const out = [];
    const seen = new Set();
    for (const root of [document, ...shadowRoots()]) {
      let found = [];
      try {
        found = [...root.querySelectorAll(selector)];
      } catch {
        continue;
      }
      for (const el of found) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (needsSize ? isVisibleAny(el) : isAttachedVisible(el)) out.push(el);
      }
    }
    return out;
  }

  const sel = (key) => {
    const custom = (cfg.selectors || {})[key];
    if (custom && String(custom).trim()) return custom;
    return DEFAULT_SEL[key];
  };

  const DEFAULT_SEL = {
    task: 'h1,h2,h3,legend,[class*="task" i],[class*="exercise" i],[class*="quest" i],[class*="problem" i],[class*="card" i],[class*="text" i],[class*="title" i]',
    option: 'button,[role="button"],[role="radio"],[role="option"],.btn,li,[class*="option" i],[class*="answer" i],[class*="variant" i],[class*="choice" i],[class*="card" i]',
    input: 'input[type="text"],input:not([type]),textarea,[contenteditable="true"]',
    submit: 'button,[role="button"],.btn,[class*="submit" i],[class*="check" i]',
  };

  const CONTROL_WORDS =
    /^(далее|дальше|продолжить|ответить|проверить|готово|назад|next|submit|check|отмена|пропустить|начать|старт|выйти|закрыть|меню|профиль|настройки)$/;

  function collectOptionNodes() {
    const nodes = qsa(sel('option')).filter((el) => {
      if (!isVisible(el)) return false;
      const t = textOf(el);
      if (!t || t.length > 80) return false;
      if (CONTROL_WORDS.test(t.toLowerCase())) return false;
      if (CONTROL_WORDS.test(buttonLabel(el))) return false;
      if (/^(урок|задание|вопрос|тема|номер|шаг|part|step)\b/i.test(t)) return false;
      return true;
    });
    const groups = new Map();
    for (const el of nodes) {
      const p = el.parentElement;
      if (!p) continue;
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p).push(el);
    }
    let best = null;
    for (const [parent, list] of groups) {
      const uniq = [...new Set(list)];
      if (uniq.length < 2 || uniq.length > 8) continue;
      const top = uniq.filter((el) => !uniq.some((o) => o !== el && o.contains(el)));
      if (top.length < 2) continue;
      const cls = String(parent.className || '');
      const score = top.length + (/answer|option|variant|choice|card|grid/i.test(cls) ? 6 : 0);
      if (!best || score > best.score) best = { items: top, score };
    }
    return best ? best.items : [];
  }

  /**
   * Поля ввода: обычные input/textarea + MathQuill (учи.ру использует его
   * для формул: `<span class="mq-textarea"><textarea>` + скрытая панель
   * с кнопками `+ − · a b x y 1 2 3 … OK`), а также contenteditable.
   */
  const MATHQUILl_SEL = [
    '.mq-textarea textarea',
    'textarea[class*="mq" i]',
    'input[class*="mq" i]',
    '[class*="editable" i][class*="field" i]',
    '.mq-textarea',
    'textarea.mq',
    '[class*="mathquill" i] textarea',
    '.MathQuill',
    '.mq-root-block',
    '[class*="mq-" i] textarea',
    '[contenteditable="true"]',
  ].join(',');

  /** Кликабельное «поле» MathQuill — по нему открывается клавиатура */
  function findMathField() {
    const root = qsa(MATHQUILl_SEL, { needsSize: false })[0];
    if (!root) return null;
    if (root.tagName === 'TEXTAREA' || root.tagName === 'INPUT') return root;
    const area = root.querySelector('textarea');
    return area || root;
  }

  /** Виртуальная клавиатура учи.ру: кнопки с символами */
  function keyboardButtons() {
    const keys = [
      ...qsa('button,[role="button"]'),
      ...qsa('[class*="key" i],[class*="keyboard" i] *,[class*="kb" i] *', { needsSize: false }),
    ];
    return keys.filter((el) => {
      const t = textOf(el);
      return t && t.length <= 4 && !/^(OK|ок|далее|дальше)$/i.test(t);
    });
  }

  /** Набрать выражение, кликая по клавишам виртуальной клавиатуры */
  function typeOnVirtualKeyboard(expression) {
    const keys = keyboardButtons();
    if (!keys.length) return 0;
    const bySymbol = new Map();
    for (const el of keys) {
      const t = textOf(el).replace(/\s+/g, '');
      if (!bySymbol.has(t)) bySymbol.set(t, el);
    }
    let typed = 0;
    for (const ch of String(expression).replace(/\s+/g, '').replace(/−/g, '-')) {
      const el = bySymbol.get(ch) || bySymbol.get(ch === '-' ? '−' : ch);
      if (!el) continue;
      clickHuman(el);
      typed++;
    }
    return typed;
  }

  const collectInputs = () => {
    const plain = qsa(sel('input')).filter((el) => !el.readOnly && !el.disabled);
    if (plain.length) return plain;
    const mq = findMathField();
    return mq ? [mq] : [];
  };

  /** Контейнеры виртуальной клавиатуры (много односимвольных кнопок) */
  function keyboardContainers() {
    const out = [];
    for (const el of qsa('div,section,span,ul', { needsSize: false })) {
      const kids = [...el.children];
      if (kids.length < 8) continue;
      const single = kids.filter((k) => {
        const t = textOf(k).replace(/\s+/g, '');
        return t.length === 1 || /^(OK|ок|⌫|←)$/i.test(t);
      });
      if (single.length >= 8) out.push(el);
    }
    return out;
  }

  function textWithout(el, exclude) {
    if (!el) return '';
    const parts = [];
    try {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const p = node.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          const tag = p.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') {
            return NodeFilter.FILTER_REJECT;
          }
          if (exclude.some((ex) => ex === p || ex.contains(p))) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let n;
      let guard = 0;
      while ((n = walk.nextNode()) && guard++ < 3000) if (n.nodeValue.trim()) parts.push(n.nodeValue.trim());
    } catch {
      return textOf(el);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function stripNumerals(text, optionTexts) {
    let t = ` ${text} `;
    for (const ot of optionTexts) {
      if (!ot || ot.length > 40) continue;
      const esc = ot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(^|\\s)${esc}(?=\\s|$)`, 'g'), ' ');
    }
    return t
      .replace(/^(№|#)?\s*\d{1,3}[.)]?\s+/g, ' ')
      .replace(/\s+(№|#)?\s*\d{1,3}[.)]?$/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const JUNK_EXACT = new Set([
    'далее', 'дальше', 'продолжить', 'ответить', 'проверить', 'готово', 'назад',
    'верно', 'неверно', 'молодец', 'отлично', 'задание', 'вопрос', 'задача', 'урок',
  ]);

  function looksLikeTask(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length < 4) return false;
    if (JUNK_EXACT.has(t.toLowerCase())) return false;
    if (/^(№|#)?\s*\d{1,3}[.)]?$/.test(t)) return false;
    if (/^(задание|вопрос|номер|задача|урок|шаг)\s*№?\s*\d+$/i.test(t)) return false;
    if (/(=|\+|-|−|·|\*|\/|:|<|>)/.test(t) && (t.match(/\d/g) || []).length >= 2) return true;
    const words = t.split(' ').filter((w) => /[a-zа-яё]{2,}/i.test(w));
    const digits = (t.match(/\d/g) || []).length;
    if (words.length === 0 && digits < 2) return false;
    if (words.length === 1 && t.length < 6 && digits < 2) return false;
    return true;
  }

  /** Разметка формул в тексте ($class{...}$, \frac, class{...}) */
  const FORMULA_RE = /\$|class\{|\\frac|\\cdot|\\text|\\placeholder/;

  /**
   * Текст формулы из DOM: учи.ру рисует MathQuill-выражение как обычный
   * текст («x − y = − ( )») или через KaTeX/MathJax с скрытым аннотированным
   * вариантом. Берём самый информативный источник.
   */
  function formulaText() {
    const parts = [];
    // KaTeX/MathJax: аннотация содержит TeX-исходник
    for (const el of qsa('annotation,[class*="katex" i],[class*="mathquill" i],[class*="mq-" i]', { needsSize: false })) {
      const t = textOf(el);
      if (t && /[=+\-−x-z]/.test(t) && t.length < 120) parts.push(t);
    }
    // сам корень редактора
    for (const el of qsa('.mq-root-block,.mq-editable-field,[class*="formula" i]', { needsSize: false })) {
      const t = textOf(el);
      if (t && /[=+\-−]/.test(t) && t.length < 120) parts.push(t);
    }
    if (!parts.length) return '';
    // самый длинный осмысленный кусок
    return parts.sort((a, b) => b.length - a.length)[0];
  }

  /** Условие: общий предок вариантов/поля, из которого убраны сами варианты */
  function collectTaskText() {
    const options = collectOptionNodes();
    const inputs = collectInputs();
    const optionTexts = options.map(textOf).filter((t) => t && t.length <= 80);
    const keys = keyboardContainers();
    const anchors = [...options, ...inputs];

    if (anchors.length) {
      let node = anchors[0].parentElement;
      let guard = 0;
      while (node && guard++ < 14) {
        const inside = anchors.filter((el) => node.contains(el));
        if (inside.length >= 2) {
          const core = stripNumerals(textWithout(node, [...options, ...keys]), optionTexts);
          if (looksLikeTask(core) && core.length <= 600) return core;
        }
        if (node === document.body) break;
        node = node.parentElement;
      }
      // одиночное поле ввода — условие рядом
      if (inputs[0]) {
        let cur = inputs[0].parentElement;
        let depth = 0;
        while (cur && depth++ < 6) {
          const t = textWithout(cur, [...options, ...keys]);
          if (looksLikeTask(t) && t.length <= 600) return t;
          cur = cur.parentElement;
        }
      }
    }

    // перебор блоков
    const raw = qsa(sel('task'));
    const scored = [];
    for (const el of raw) {
      if (keys.some((k) => k.contains(el))) continue;
      if (el.querySelector('input,textarea,[contenteditable="true"]')) continue;
      const core = stripNumerals(textWithout(el, [...options, ...keys]), optionTexts);
      if (!looksLikeTask(core) || core.length > 500) continue;
      const digits = (core.match(/\d/g) || []).length;
      const q = /[?？]|выбери|вычисли|найди|сколько|чему|реши|сравни|поставь|переведи|напиши|вставь|определи|запиши/i.test(core) ? 6 : 0;
      scored.push({ core, score: digits * 2.5 + q - core.length / 60 });
    }
    scored.sort((a, b) => b.score - a.score);
    let best = scored.length ? scored[0].core : '';

    // Заголовок без формулы («Вынеси минус за скобки» + отдельно «x − y = −( )»)
    // решается только вместе — склеиваем.
    if (best && !FORMULA_RE.test(best) && !/[=+\-−]\s*[a-zа-я(]/i.test(best)) {
      const f = formulaText();
      if (f && !best.includes(f)) best = `${best}. ${f}`;
    }
    if (!best) {
      // формулы в тексте нет, но в задании есть разметка $…$ — берём её из тела
      const raw2 = stripNumerals(textWithout(document.body, [...options, ...keys]), optionTexts);
      const m = /(\$[^$]*\$[^$]{0,80})/.exec(raw2);
      if (m) best = m[1].trim();
    }
    return best;
  }

  const keyOf = (t) => t.slice(0, 220).replace(/\s+/g, ' ').toLowerCase();

  function snapshot() {
    let taskText = collectTaskText();
    // только заголовок («Вынеси минус за скобки») — тоже валидное задание,
    // если поле ввода/варианты есть рядом
    if (!taskText) {
      const hint = qsa('h1,h2,h3,p,[class*="title" i],[class*="instruction" i]')
        .map(textOf)
        .find((t) => t && t.length >= 10 && t.length <= 160 && looksLikeTask(t));
      if (hint) taskText = hint;
    }
    if (!taskText) return null;
    const options = collectOptionNodes();
    // формула может быть нарисована в DOM отдельно от заголовка
    const f = formulaText();
    if (f && !taskText.includes(f)) taskText = `${taskText}. ${f}`;
    const inputs = collectInputs();
    return {
      type: `${BOT}:frame-peek`,
      frameId: FRAME_ID,
      taskText,
      href: (() => {
        try {
          return String(location.href).slice(0, 160);
        } catch {
          return '';
        }
      })(),
      options: options.map((el) => textOf(el)).slice(0, 10),
      domHint: (() => {
        const tags = [...document.querySelectorAll('*')]
          .filter((el) => el.children.length === 0 && textOf(el))
          .slice(0, 60)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className || '').split(' ')[0]}`);
        return tags.join(',');
      })(),
      hasMathField:
        formulaFields().length > 0 ||
        inputs.length > 0 ||
        Boolean(document.querySelector('.mq-root-block,.mq-textarea textarea,.MathQuill,[contenteditable="true"],[class*="formula" i],[class*="katex" i]')),
      signSlots: signSlotCount(),
      signs: readSigns(),
      keys: keyboardButtons().map((el) => textOf(el)).slice(0, 40),
      keyboardOpen: keyboardButtons().length > 0,
    };
  }

  /* ---------------- клики ---------------- */

  function clickHuman(el) {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function setInputValue(el, value) {
    el.focus();
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function feedback() {
    const t = (document.body && (document.body.innerText || '')) || '';
    if (/неверно|неправильно|ошибка|попробуй ещё|попробуй еще/i.test(t)) return 'wrong';
    if (/верно|правильно|молодец|отлично/i.test(t)) return 'correct';
    return null;
  }

  /** Записать ответ в поле (обычное или MathQuill) и подтвердить «OK» */
  /** Поле формулы: сам редактор (MathQuill/KaTeX/картинка формулы) */
  function formulaFields() {
    const out = [];
    const add = (el) => {
      if (el && !out.includes(el)) out.push(el);
    };
    for (const el of qsa(
      '.mq-root-block,.mq-editable-field,.mq-textarea textarea,textarea[class*="mq" i],' +
        '[class*="mathquill" i],[class*="katex" i],[class*="math" i],[class*="formula" i],' +
        '[class*="latex" i],[contenteditable="true"]',
      { needsSize: false },
    )) {
      add(el);
    }
    // «поле рядом с клавиатурой»: если клавиатура уже на экране, поле — над ней
    if (!out.length) {
      const kb = keyboardContainers()[0];
      if (kb) {
        let box = kb.parentElement;
        let guard = 0;
        while (box && guard++ < 4) {
          const siblings = [...box.children].filter(
            (el) => !el.contains(kb) && isAttachedVisible(el) && el.getBoundingClientRect().height > 0,
          );
          for (const el of siblings.reverse()) add(el);
          if (out.length) break;
          box = box.parentElement;
        }
      }
    }
    return out;
  }

  /**
   * «Кружки» выбора знака в карточках «Раскрой скобки»: рядом стоят
   * «+» и «−», в клик попадает один из них. Ищем пары/группы элементов,
   * в которых встречаются и «+», и «−», и которые не являются клавиатурой.
   */
  function signSlots() {
    const kb = keyboardContainers();
    const plus = [];
    const minus = [];
    for (const el of qsa('button,[role="button"],span,div,label,i')) {
      if (kb.some((k) => k.contains(el))) continue;
      const t = textOf(el);
      if (t !== '+' && t !== '−' && t !== '-' && t !== '–') continue;
      // нужен именно маленький «кружок», а не кнопка на всю ширину
      const r = el.getBoundingClientRect();
      if (r.width > 120 || r.height > 120) continue;
      (t === '+' ? plus : minus).push(el);
    }
    if (!plus.length || !minus.length) return [];
    // группируем по ближайшему общему предку
    const slots = [];
    for (const p of plus) {
      const best = minus.find((m) => m.parentElement === p.parentElement) || minus[0];
      slots.push({ plus: p, minus: best, parent: p.parentElement });
    }
    // уникальные позиции по вертикали
    const uniq = [];
    for (const s of slots) {
      const y = Math.round(s.plus.getBoundingClientRect().top / 8);
      if (!uniq.some((u) => Math.round(u.plus.getBoundingClientRect().top / 8) === y)) uniq.push(s);
    }
    return uniq.sort((a, b) => a.plus.getBoundingClientRect().top - b.plus.getBoundingClientRect().top);
  }

  /** Сколько знаков надо выбрать в этой карточке */
  const signSlotCount = () => signSlots().length;

  /** Поставить нужный знак в i-й кружок: кликаем «+» или «−» */
  function setSign(i, sign) {
    const slots = signSlots();
    const slot = slots[i];
    if (!slot) return false;
    const el = sign > 0 ? slot.plus : slot.minus;
    if (!el) return false;
    clickHuman(el);
    return true;
  }

  /** Прочитать выбранные знаки: для каждого кружка ближайший выбранный символ */
  function readSigns() {
    return signSlots().map((slot) => {
      const txt = textOf(slot.parent);
      const m = /([+−-])/.exec(txt);
      if (!m) return 0;
      return m[1] === '+' ? 1 : -1;
    });
  }

  /** Дождаться условия (клавиатура появляется не сразу) */
  function waitFor(fn, tries = 12, step = 120) {
    return new Promise((resolve) => {
      let i = 0;
      const t = setInterval(() => {
        let v = null;
        try {
          v = fn();
        } catch {
          v = null;
        }
        if (v || ++i >= tries) {
          clearInterval(t);
          resolve(v);
        }
      }, step);
    });
  }

  /**
   * Ввод ответа. Порядок намеренно «человеческий»:
   *  1) клик по формуле — именно это открывает клавиатуру учи.ру;
   *  2) дождаться клавиатуры / скрытой textarea MathQuill;
   *  3) API MathQuill, если он доступен;
   *  4) клавиши виртуальной клавиатуры (главный путь);
   *  5) обычная textarea/input, затем contenteditable.
   *
   * Возвращает Promise<boolean>.
   */
  async function writeAnswer(answer) {
    const value = String(answer || '');
    if (!value) return false;

    // 1) фокус в поле формулы
    const fields = formulaFields();
    const field = fields[0] || null;
    if (field) {
      try {
        clickHuman(field);
        field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      } catch {
        /* ignore */
      }
    }

    // 2) ждём клавиатуру либо textarea редактора
    const ready = await waitFor(
      () => (keyboardButtons().length ? 'keys' : qsa(MATHQUILl_SEL, { needsSize: false }).length ? 'mq' : null),
    );
    const area = qsa(MATHQUILl_SEL, { needsSize: false }).find(
      (el) => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT',
    );

    // 3) API MathQuill
    if (area) {
      try {
        const api = area.__mathquill || (area.closest('.mq-editable-field') || {}).__mathquill;
        if (api && typeof api.latex === 'function') {
          api.latex(value);
          return true;
        }
      } catch {
        /* ignore */
      }
      // прямое значение в textarea — работает в части сборок MathQuill
      area.focus();
      setInputValue(area, value);
    }

    if (ready === 'mq' && area && textOf(document.body).includes(value)) return true;

    // 4) виртуальная клавиатура: чистим и набираем
    if (ready === 'keys' || keyboardButtons().length) {
      const clear = qsa('button,[role="button"],[class*="key" i]').find((el) =>
        /^(⌫|←|←|clear|очистить|c)$/i.test(textOf(el)),
      );
      if (clear) clickHuman(clear);
      const typed = typeOnVirtualKeyboard(value);
      if (typed) return true;
    }

    // 5) обычные поля и contenteditable
    const plain = qsa(sel('input')).filter((el) => !el.readOnly && !el.disabled);
    if (plain.length) {
      setInputValue(plain[0], value);
      return true;
    }
    const editable = qsa('[contenteditable="true"]')[0];
    if (editable) {
      editable.focus();
      editable.textContent = value;
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }

    if (area) return true;
    return false;
  }

  /** Нажать «OK»/Enter, если он есть на клавиатуре учи.ру */
  function pressOk() {
    const ok = qsa('button,[role="button"],span,div').find(
      (el) => isVisible(el) && /^(ok|ок)$/i.test(textOf(el)),
    );
    if (ok) {
      clickHuman(ok);
      return true;
    }
    return false;
  }

  async function performAnswer({ answer, optionText, taskText, answerSigns }) {
    if (!cfg.enabled || cfg.dryRun) return;
    const options = collectOptionNodes();
    const key = keyOf(taskText || collectTaskText());

    const report = (ok, extra = {}) => {
      try {
        window.parent.postMessage(
          { type: `${BOT}:frame-answer-done`, answer: String(answer), ok, ...extra },
          '*',
        );
      } catch {
        /* ignore */
      }
    };

    if (options.length) {
      const target = optionText
        ? options.find(
            (el) =>
              textOf(el) === optionText ||
              textOf(el).replace(/\s/g, '') === String(optionText).replace(/\s/g, ''),
          )
        : options.find((el) => textOf(el) === String(answer));
      if (!target) return;
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      clickHuman(target);
      setTimeout(() => {
        const btn = qsa(sel('submit')).find((el) => /^(ответить|проверить|готово)/.test(buttonLabel(el)));
        if (btn) clickHuman(btn);
      }, 300);
      return;
    }

    // Карточка «Раскрой скобки»: вместо ввода — выбрать знаки в кружках
    const slots = signSlotCount();
    if (slots && Array.isArray(answerSigns) && answerSigns.length) {
      state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
      let applied = 0;
      for (let i = 0; i < Math.min(slots, answerSigns.length); i++) {
        if (setSign(i, answerSigns[i])) applied++;
      }
      await new Promise((r) => setTimeout(r, 200));
      const pressed = pressOk();
      if (!pressed) {
        const btn = qsa(sel('submit')).find((el) => /^(ответить|проверить|готово)/.test(buttonLabel(el)));
        if (btn) clickHuman(btn);
      }
      report(applied > 0, { signs: applied, okPressed: pressed });
      return;
    }

    // Формула/поле: ввод «как человек», затем OK или кнопка проверки
    state.attempts.set(key, (state.attempts.get(key) || 0) + 1);
    const ok = await writeAnswer(answer);
    await new Promise((r) => setTimeout(r, 250));
    const pressed = pressOk();
    if (!pressed) {
      const btn = qsa(sel('submit')).find((el) => /^(ответить|проверить|готово)/.test(buttonLabel(el)));
      if (btn) clickHuman(btn);
    }
    report(ok, { keyboard: keyboardButtons().length > 0, okPressed: pressed });
  }

  /* ---------------- связь с верхним документом ---------------- */

  function post(payload) {
    try {
      window.parent.postMessage(payload, '*');
    } catch {
      /* ignore */
    }
  }

  function tick() {
    if (!cfg.enabled) return;
    const snap = snapshot();
    if (!snap) return;
    if (state.solvedKeys.has(keyOf(snap.taskText))) return;
    const now = Date.now();
    const same = keyOf(snap.taskText) === state.lastKey;
    if (same && now - state.lastSent < 5000) return; // heartbeat раз в 5 с
    state.lastKey = keyOf(snap.taskText);
    state.lastSent = now;
    post(snap);
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === `${BOT}:frame-config`) {
      Object.assign(cfg, data.cfg || {});
      return;
    }
    if (data.type === `${BOT}:frame-answer`) {
      performAnswer(data);
    }
  });

  let timer = null;
  function start() {
    clearInterval(timer);
    timer = setInterval(tick, 900);
    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();

