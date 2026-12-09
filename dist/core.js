/* Сгенерировано 2026-12-09 — правьте src/ и запускайте npm run build */
(function () {
'use strict';
/* ==== src/core/rational.js ==== */
/**
 * Точная арифметика: рациональные числа на BigInt (без ошибок плавающей точки).
 * Формат значения — "a/b" (b > 0, сокращено), либо "a" если b === 1.
 */

const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a || 1n;
};
class Q {
  constructor(n, d = 1n) {
    if (d === 0n) throw new Error('Деление на ноль');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
  }

  static from(v) {
    if (v instanceof Q) return v;
    if (typeof v === 'bigint') return new Q(v);
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new Error('Не число: ' + v);
      if (Number.isInteger(v)) return new Q(BigInt(v));
      // Переводим десятичную запись в точную дробь
      return Q.parse(String(v));
    }
    return Q.parse(String(v).trim());
  }

  /** Принимает "3", "-2/5", "1,5", "1.25", "  -  7/8 " */
  static parse(s) {
    if (s instanceof Q) return s;
    let t = String(s).trim().replace(/\s+/g, '').replace(/,/g, '.');
    if (!t) throw new Error('Пустое число');
    if (t === '-' || t === '.') throw new Error('Некорректное число: ' + s);
    const neg = t.startsWith('-');
    if (neg) t = t.slice(1);
    let n;
    let d;
    if (t.includes('/')) {
      const [a, b] = t.split('/');
      if (!/^\d+$/.test(a || '') || !/^\d+$/.test(b || '')) throw new Error('Некорректная дробь: ' + s);
      n = BigInt(a);
      d = BigInt(b);
    } else if (t.includes('.')) {
      const [a, b] = t.split('.');
      const ip = a || '0';
      const fp = b || '';
      if (!/^\d+$/.test(ip) || !/^\d*$/.test(fp)) throw new Error('Некорректное число: ' + s);
      n = BigInt(ip + fp);
      d = 10n ** BigInt(fp.length);
    } else {
      if (!/^\d+$/.test(t)) throw new Error('Некорректное число: ' + s);
      n = BigInt(t);
      d = 1n;
    }
    return new Q(neg ? -n : n, d);
  }

  add(o) {
    o = Q.from(o);
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  sub(o) {
    o = Q.from(o);
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  mul(o) {
    o = Q.from(o);
    return new Q(this.n * o.n, this.d * o.d);
  }
  div(o) {
    o = Q.from(o);
    if (o.n === 0n) throw new Error('Деление на ноль');
    return new Q(this.n * o.d, this.d * o.n);
  }
  neg() {
    return new Q(-this.n, this.d);
  }
  abs() {
    return this.n < 0n ? this.neg() : this;
  }
  cmp(o) {
    o = Q.from(o);
    const l = this.n * o.d;
    const r = o.n * this.d;
    return l === r ? 0 : l < r ? -1 : 1;
  }
  eq(o) {
    try {
      return this.cmp(o) === 0;
    } catch {
      return false;
    }
  }
  isInt() {
    return this.d === 1n;
  }
  isZero() {
    return this.n === 0n;
  }
  isNeg() {
    return this.n < 0n;
  }

  floor() {
    const q = this.n / this.d;
    const r = this.n % this.d;
    return new Q(r < 0n ? q - 1n : q);
  }

  /** Десятичная запись (если делится нацело на 10^k) либо "a/b" */
  toString() {
    if (this.d === 1n) return this.n.toString();
    // конечная десятичная?
    let d = this.d;
    let twos = 0;
    let fives = 0;
    while (d % 2n === 0n) {
      d /= 2n;
      twos++;
    }
    while (d % 5n === 0n) {
      d /= 5n;
      fives++;
    }
    if (d === 1n) {
      const len = Math.max(twos, fives);
      const scaled = (this.n * 10n ** BigInt(len)) / this.d;
      const s = scaled.toString().padStart(len + 1, '0');
      const ip = s.slice(0, s.length - len);
      let fp = s.slice(s.length - len).replace(/0+$/, '');
      return fp ? ip + '.' + fp : ip;
    }
    return `${this.n}/${this.d}`;
  }

  toNumber() {
    return Number(this.n) / Number(this.d);
  }
}
const q = (v) => Q.from(v);

/* ==== src/core/expr.js ==== */
/**
 * Парсер и вычислитель арифметических выражений.
 * Поддержка: + - * / : × ÷ ^ ( ), дроби "3/4", десятичные "1,5", скобки,
 * унарный минус, неявное умножение (2(3+4), 2x — но x не поддерживается).
 * Сравнения: "=", "==", "<", ">", "≤", "≥", "≤" и вербальные "больше/меньше".
 */

const TOKEN = /\s*(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|[+\-*/:^×÷().,]|<=|>=|==|=|<|>|≤|≥|[a-zа-я])/gi;

function tokenize(src) {
  const t = src.replace(/[−–—]/g, '-').replace(/[·⋅]/g, '*').replace(/[хХ](?=\s*[\d(])/g, '*');
  const out = [];
  let i = 0;
  while (i < t.length) {
    if (/\s/.test(t[i])) {
      i++;
      continue;
    }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(t);
    if (!m) {
      // мусор — пропускаем символ, кроме букв (они переводятся в *)
      i++;
      continue;
    }
    out.push(m[1]);
    i = TOKEN.lastIndex;
  }
  return out;
}

class Parser {
  constructor(tokens) {
    this.t = tokens;
    this.i = 0;
  }
  peek() {
    return this.t[this.i];
  }
  next() {
    return this.t[this.i++];
  }
  expect(tok) {
    const v = this.next();
    if (v !== tok) throw new Error(`Ожидалось "${tok}", получено "${v}"`);
    return v;
  }

  parse() {
    const v = this.expr();
    if (this.i < this.t.length) throw new Error('Лишние символы: ' + this.t.slice(this.i).join(' '));
    return v;
  }

  expr() {
    let v = this.term();
    while (this.peek() === '+' || this.peek() === '-') {
      const op = this.next();
      const r = this.term();
      v = op === '+' ? v.add(r) : v.sub(r);
    }
    return v;
  }

  term() {
    let v = this.power();
    for (;;) {
      const p = this.peek();
      if (p === '*' || p === ':' || p === '/' || p === '×' || p === '÷') {
        this.next();
        const r = this.power();
        v = p === ':' || p === '/' || p === '÷' ? v.div(r) : v.mul(r);
      } else if (p === '(' || (p !== undefined && /^[\d.]/.test(p) && !this.isImplicitAllowed())) {
        // неявное умножение: 2(3+4)
        const r = this.power();
        v = v.mul(r);
      } else break;
    }
    return v;
  }

  isImplicitAllowed() {
    return false;
  }

  power() {
    const base = this.unary();
    if (this.peek() === '^') {
      this.next();
      const exp = this.power();
      if (!exp.isInt()) throw new Error('Дробная степень не поддерживается');
      const e = Number(exp.n);
      if (Math.abs(e) > 64) throw new Error('Слишком большая степень');
      let out = new Q(1n);
      for (let k = 0; k < Math.abs(e); k++) out = out.mul(base);
      return e < 0 ? new Q(1n).div(out) : out;
    }
    return base;
  }

  unary() {
    const p = this.peek();
    if (p === '-') {
      this.next();
      return this.unary().neg();
    }
    if (p === '+') {
      this.next();
      return this.unary();
    }
    return this.atom();
  }

  atom() {
    const tok = this.next();
    if (tok === undefined) throw new Error('Неожиданный конец выражения');
    if (tok === '(') {
      const v = this.expr();
      this.expect(')');
      return v;
    }
    if (/^\d/.test(tok)) {
      const clean = tok.replace(/\s+/g, '');
      return Q.parse(clean.replace(/\//, '/'));
    }
    throw new Error('Неожиданный символ: ' + tok);
  }
}

/** Вычислить выражение, вернуть Q */
function evaluate(src) {
  const tokens = tokenize(String(src));
  if (!tokens.length) throw new Error('Пустое выражение');
  return new Parser(tokens).parse();
}

/** Найти оператор сравнения верхнего уровня */
function splitComparison(src) {
  const s = String(src).replace(/[−–—]/g, '-');
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0) {
      for (const op of ['<=', '>=', '==', '≤', '≥', '=', '<', '>']) {
        if (s.startsWith(op, i)) {
          return [s.slice(0, i), op, s.slice(i + op.length)];
        }
      }
    }
  }
  return null;
}

/**
 * Решить "выражение со сравнением": "12+8 = 19", "3/4 > 1/2", "5+5=10".
 * Возвращает { ok, left, right, op }.
 */
function checkComparison(src) {
  const parts = splitComparison(src);
  if (!parts) {
    const v = evaluate(src);
    return { ok: true, left: v, right: v, op: '=' };
  }
  const [l, op, r] = parts;
  const left = evaluate(l);
  const right = evaluate(r);
  let ok;
  switch (op) {
    case '=':
    case '==':
      ok = left.eq(right);
      break;
    case '<':
    case '≤':
      ok = left.cmp(right) < 0 || (op === '≤' && left.eq(right));
      break;
    case '>':
    case '≥':
      ok = left.cmp(right) > 0 || (op === '≥' && left.eq(right));
      break;
    default:
      ok = false;
  }
  return { ok, left, right, op };
}

/* ==== src/core/subjects/informatics.js ==== */
/**
 * Правила по информатике: системы счисления, единицы информации,
 * логика, кодирование, скорость передачи данных, алгоритмы.
 */

const INFO_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const INFO_BASE_WORDS = [
  [/двоичн/, 2],
  [/троичн/, 3],
  [/восьмеричн/, 8],
  [/шестнадцатеричн|16-ричн/, 16],
  [/десятичн/, 10],
];

/** «в двоичную» / «в 2-ю систему» / «base 16» -> число */
function findBase(text, fallback = null) {
  for (const [re, base] of INFO_BASE_WORDS) if (re.test(text)) return base;
  const m = /(?:в|base)\s*(\d{1,2})\s*(?:-?ю|-?ую)?\s*систем|систем\w+\s+счисления\s+(\d{1,2})/.exec(text);
  if (m) return Number(m[1] || m[2]);
  return fallback;
}
function toBase(n, base) {
  let v = BigInt(n);
  if (v === 0n) return '0';
  const neg = v < 0n;
  if (neg) v = -v;
  const b = BigInt(base);
  let out = '';
  while (v > 0n) {
    out = INFO_DIGITS[Number(v % b)] + out;
    v /= b;
  }
  return (neg ? '-' : '') + out;
}
function fromBase(str, base) {
  const s = String(str).trim().toLowerCase();
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  let v = 0n;
  const b = BigInt(base);
  for (const ch of body) {
    const d = INFO_DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new Error('Недопустимая цифра: ' + ch);
    v = v * b + BigInt(d);
  }
  return neg ? -v : v;
}

/** «2 10» / «двоичное 1011» -> число и основание */
function extractNumberWithBase(text) {
  const m = /(?:^|[^\d])([01]{2,}|[0-9a-f]{1,16})(?:\s*(?:в|из)\b)?/.exec(text);
  if (!m) return null;
  return m[1].toLowerCase();
}

/* --- информационные единицы --- */
const BITS = { бит: 1n, байт: 8n, кбайт: 8n * 1024n, мбайт: 8n * 1024n ** 2n, гбайт: 8n * 1024n ** 3n };
const UNIT_ALIASES = [
  ['бит', /^бит/],
  ['байт', /^байт/],
  ['кбайт', /^(кб|кбайт|килобайт)/],
  ['мбайт', /^(мб|мбайт|мегабайт)/],
  ['гбайт', /^(гб|гбайт|гигабайт)/],
];

function parseInfoUnit(word) {
  const s = String(word || '').toLowerCase().replace(/\./g, '');
  for (const [unit, re] of UNIT_ALIASES) if (re.test(s)) return unit;
  return null;
}

/* ================================================================== */
function registerInformatics(rule) {
  /* 1. Системы счисления: перевод */
  rule(
    'num_base',
    (t) => /(счислени|двоичн|в двоичную|в восьмеричную|в шестнадцатеричную|в десятичную|16-ричн)/.test(t) && /\d/.test(t),
    (t) => {
      // «в двоичную», «в 2-ю», «в десятичную систему»
      const lastV = t.lastIndexOf('в ');
      let dst = findBase(t.slice(Math.max(0, lastV)));
      if (!dst) {
        // «25 из десятичной в двоичную» — ищем основание после «в»
        const inPart = t.slice(Math.max(0, lastV));
        const m = /двоичн|восьмеричн|шестнадцатеричн|десятичн/.exec(inPart);
        if (m) dst = m[0] === 'двоичн' ? 2 : m[0] === 'восьмеричн' ? 8 : m[0] === 'десятичн' ? 10 : 16;
      }
      // «10111 в двоичную» = «приведи число к двоичной записи»
      if (dst === 2 && lastV !== -1 && !/из\s+\S+\s+в\s/.test(t)) dst = 10;
      if (!dst) return null;

      // «из двоичной», «из 2-й системы»
      const srcPart = (t.match(/из\s+([^в,;.]*)/) || [])[1] || '';
      let src = findBase(srcPart);
      // цифра сразу перед «из» тоже годится: «25 из десятичной»
      if (!src) {
        const beforeFrom = t.slice(0, t.search(/из\s/));
        const digitsBefore = [...beforeFrom.matchAll(/([0-9a-f]+)(?![а-яё\d])/g)].map((m) => m[1]);
        if (digitsBefore.length) src = null; // основание источника не указано — выведем по цифрам
      }
      if (!src) {
        // «1011 в десятичную» — основание источника определяется по цифрам
        src = findBase(t.replace(/(?:в|из)\s+\S+\s*$/, ''));
      }

      // само число: первая группа цифр/букв, которая не является основанием системы
      const baseWord = /(двоичн|восьмеричн|шестнадцатеричн|десятичн)/;
      const numbers = [...t.matchAll(/(?<![а-яё\d])([0-9]{1,12})(?![а-яё\d])/g)]
        .map((m) => m[1])
        // не путаем «2-ю» / «16-ричной» с самим числом
        .filter((n) => !new RegExp(`(^|\\s)${n}\\s*[- ]?(?:ю|ую|ой|й|ая|ичная|ричн)`, 'i').test(t) && !baseWord.test(n));
      const value = numbers.find((n) => n !== String(dst) && n !== String(src));
      if (!value) return null;

      if (!src) {
        const maxDigit = Math.max(...[...value].map((c) => INFO_DIGITS.indexOf(c)));
        src = maxDigit <= 1 ? 2 : maxDigit < 8 ? 8 : maxDigit < 10 ? 10 : 16;
      }
      if (src === dst) return null;

      try {
        const num = fromBase(value, src);
        const rendered = toBase(num, dst);
        return {
          answer: dst === 16 ? rendered.toUpperCase() : rendered,
          alt: [num.toString()],
          kind: 'num_base',
          confidence: 0.9,
          explain: `${value} (осн. ${src}) → осн. ${dst}`,
        };
      } catch {
        return null;
      }
    },
  );

  /* 2. Единицы информации */
  rule(
    'info_units',
    (t) => /(бит|байт|кб|мб|гб)/.test(t) && /\d/.test(t),
    (t) => {
      const given = /(\d+(?:[.,]\d+)?)\s*([а-яё]{0,10}\s*(?:бит|байт|кб|мб|гб)[а-яё]*)/.exec(t);
      if (!given) return null;
      const srcWord = (given[2].match(/[а-яё]+/g) || []).find((w) => parseInfoUnit(w));
      const src = parseInfoUnit(srcWord);
      if (!src) return null;

      // ищем единицу, которая упомянута НЕ сразу после числа — это цель перевода
      const before = t.slice(0, given.index);
      const after = t.slice(given.index + given[0].length);
      const dstCandidates = [
        ...[...before.matchAll(/[а-яё]+/g)].map((m) => m[0]).reverse(),
        ...[...after.matchAll(/[а-яё]+/g)].map((m) => m[0]),
      ];
      let dst = null;
      for (const w of dstCandidates) {
        const u = parseInfoUnit(w);
        if (u && u !== src) {
          dst = u;
          break;
        }
      }
      if (!dst) return null;

      const value = Q.parse(given[1].replace(',', '.'));
      const out = value.mul(new Q(BITS[src])).div(new Q(BITS[dst]));
      return {
        answer: out.toString(),
        alt: [out.toString()],
        kind: 'info_units',
        confidence: 0.88,
        explain: `${given[1]} ${src} → ${dst}`,
      };
    },
  );

  /* 3. Скорость передачи данных: «за сколько передастся 2 Мбайт при 512 Кбит/с» */
  rule(
    'transfer_time',
    (t) => /(скорост\w+\s+передачи|пропускн\w+\s+способност|переда[ею]тся|за\s+сколько.*переда)/.test(t),
    (t) => {
      const size = /(\d+(?:[.,]\d+)?)\s*(байт|кбайт|кб|мбайт|мб|гбайт|гб|бит)/.exec(t);
      const speed = /(\d+(?:[.,]\d+)?)\s*(байт|кбайт|кб|мбайт|мб|бит)[а-яё]*\s*\/\s*(?:с|сек)/.exec(t);
      if (!size || !speed) return null;
      const sizeBits = Q.parse(size[1].replace(',', '.')).mul(new Q(BITS[parseInfoUnit(size[2])] || 1n));
      const speedBits = Q.parse(speed[1].replace(',', '.')).mul(new Q(BITS[parseInfoUnit(speed[2])] || 1n));
      if (speedBits.isZero()) return null;
      const seconds = sizeBits.div(speedBits);
      const askTime = /за\s+сколько|время|сколько\s+секунд/.test(t);
      const askSpeed = /скорост|пропускн/.test(t);
      if (askSpeed && !askTime) {
        const secs = /за\s+(\d+(?:[.,]\d+)?)\s*(?:с|сек)/.exec(t);
        if (secs) return { answer: sizeBits.div(Q.parse(secs[1])).toString(), kind: 'transfer_time', confidence: 0.7 };
        return null;
      }
      return { answer: seconds.toString(), kind: 'transfer_time', confidence: 0.85, explain: 'биты / (бит/с)' };
    },
  );

  /* 4. Логика: 0/1, И/ИЛИ/НЕ, истина/ложь */
  rule(
    'logic',
    (t) => /(^|[^а-яё])(и|или|and|or)([^а-яё]|$)/.test(t) && /(истин|ложн|(^|[^\d])[01]([^\d]|$))/.test(t) && /(вычисл|найди|чему|значени|результат)/.test(t),
    (t) => {
      // Ищем конъюнкцию/дизъюнкцию: «1 и 0», «истина или ложь»
      const m = /(истина|ложь|1|0)\s*(и|или|and|or)\s*(истина|ложь|1|0)/.exec(t);
      if (!m) return null;
      const val = (x) => ['истина', '1'].includes(x);
      const a = val(m[1]);
      const b = val(m[3]);
      const res = /или|or/.test(m[2]) ? a || b : a && b;
      return {
        answer: res ? '1' : '0',
        alt: [res ? 'истина' : 'ложь'],
        kind: 'logic',
        confidence: 0.9,
        explain: `${m[1]} ${m[2]} ${m[3]}`,
      };
    },
  );

  /* 5. Простой алгоритм: «x = 5; x = x + 3; x = x * 2; чему равен x» */
  rule(
    'algo_trace',
    (t) => /x\s*=\s*\d/.test(t) && /(чему\s+равен|какое\s+значени|что\s+будет)/.test(t),
    (t) => {
      const steps = [...t.matchAll(/([a-z])\s*=\s*([^;.]+)/g)];
      if (steps.length < 2) return null;
      const vars = {};
      for (const st of steps) {
        const name = st[1];
        let expr = st[2].trim();
        if (!/^[\dx+\-*/:^().,\s]+$/.test(expr) && !Object.keys(vars).some((v) => expr.includes(v))) return null;
        for (const [k, v] of Object.entries(vars)) expr = expr.split(k).join(`(${v})`);
        if (!/^[\d+\-*/:^().,\s]+$/.test(expr)) return null;
        try {
          // eslint-disable-next-line no-eval
          const val = Function(`"use strict";return (${expr.replace(/:/g, '/')})`)();
          vars[name] = Number.isFinite(val) ? val : null;
        } catch {
          return null;
        }
      }
      const target = steps[steps.length - 1][1];
      if (vars[target] == null) return null;
      return { answer: String(vars[target]), kind: 'algo_trace', confidence: 0.8, explain: 'трассировка' };
    },
  );

  /* 6. Количество информации / мощность алфавита: N = 2^i */
  rule(
    'bits_power',
    (t) => /(мощность\s+алфавита|сколько\s+бит|количеств\w+\s+информации)/.test(t) && /(символ|алфавит)/.test(t),
    (t) => {
      const n = /(\d+)\s*(?:символ|букв)/.exec(t);
      const bits = /(\d+)\s*бит/.exec(t);
      if (n && /мощность|сколько\s+знаков/.test(t)) {
        const N = Number(n[1]);
        const i = Math.ceil(Math.log2(N));
        return { answer: String(i), kind: 'bits_power', confidence: 0.85, explain: 'N = 2^i' };
      }
      if (n && bits) {
        const N = Number(n[1]);
        const i = Number(bits[1]);
        return { answer: String(Math.pow(2, i) >= N ? N * i : N * i), kind: 'bits_power', confidence: 0.6 };
      }
      return null;
    },
  );
}
const INFO_UNITS = BITS;

/* ==== src/core/subjects/russian.js ==== */
/**
 * Русский язык: орфограммы, части речи, морфология, ударения, перенос,
 * звуко-буквенный разбор, состав слова.
 *
 * Важно: это правила для типовых карточек Учи.ру («выбери слово с ...»,
 * «в каком слове пишется ...»), а не полноценный разбор произвольного текста.
 * Если правило не уверено, оно возвращает null — бот пропустит задание.
 */

const VOWELS = 'аеёиоуыэюя';
const CONSONANTS = 'бвгджзйклмнпрстфхцчшщ';
const isVowel = (c) => VOWELS.includes(c);
const isCons = (c) => CONSONANTS.includes(c);

/** Слоги и количество слогов */
function syllables(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  const parts = [];
  let cur = '';
  for (const c of w) {
    cur += c;
    if (isVowel(c)) {
      parts.push(cur);
      cur = '';
    }
  }
  if (cur) parts[parts.length - 1] += cur;
  return parts;
}

/** Варианты переноса (по правилам школьной программы) */
function hyphenations(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё-]/g, '');
  if (w.includes('-')) return [w];
  const parts = syllables(w);
  if (parts.length < 2) return [];
  const out = new Set();
  // классические схемы переноса: приставка|корень, корень|суффикс и т.п.
  const schemes = [
    [1],
    [1, 1],
    [1, 1, 1],
    [2],
  ];
  for (const scheme of schemes) {
    let i = 0;
    const chunks = [];
    for (const n of scheme) {
      if (i + n >= parts.length) break;
      chunks.push(parts.slice(i, i + n).join(''));
      i += n;
    }
    if (i >= parts.length - 1) continue;
    chunks.push(parts.slice(i).join(''));
    const res = chunks.join('-');
    // нельзя отрывать одну букву и оставлять одну букву в начале/конце
    if (chunks.some((c) => c.length < 1)) continue;
    if (chunks[0].length < 1 || chunks[chunks.length - 1].length < 1) continue;
    if (/^-|-$/.test(res)) continue;
    out.add(res);
  }
  return [...out];
}

/** Проверка «в слове столько же звуков, сколько букв» */
function lettersSounds(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  let sounds = 0;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === 'ь' || c === 'ъ') continue;
    sounds++;
  }
  // гласные я/е/ё/ю в начале слова или после гласной дают 2 звука
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if ('яеёю'.includes(c)) {
      const prev = w[i - 1];
      if (!prev || isVowel(prev) || prev === 'ь' || prev === 'ъ') sounds++;
    }
  }
  return { letters: w.length, sounds };
}

/** Части речи по окончаниям/признакам — грубая, но для школьных карточек работает */
function partOfSpeech(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё-]/g, '');
  if (!w) return null;
  if (/^(не|ни|в|во|на|за|из|к|ко|по|до|от|о|об|при|про|с|со|у|через|перед|между|для|без)$/.test(w)) return 'предлог';
  if (/^[а-яё]+(ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ым|им|ых|их|ую|юю|ою|ею)$/.test(w)) return 'прилагательное';
  if (/^(я|ты|он|она|оно|они|мы|вы)$/.test(w)) return 'местоимение';
  if (/^(и|а|но|или|либо|не|ни|то|же)$/.test(w)) return 'союз/частица';
  if (/(ться|тся|ил|ила|ило|или|ал|ала|ало|али|ует|уют|ит|ат|ят|ешь|ишь|у|ю|ем|им|ете|ите)$/.test(w)) {
    if (/(ть|ться|ти)$/.test(w) || /(ться|тся)$/.test(w)) return 'глагол';
    return 'глагол';
  }
  if (/(ость|ание|ение|ение|ация|ник|ость|ик|ек|ок|чик|щик|тель|изм|ств)$/.test(w)) return 'существительное';
  if (/(а|я|ы|и|у|ю|е|о|ь|й)$/.test(w)) return 'существительное';
  return null;
}

/**
 * Орфограммы: возвращает набор признаков слова, чтобы решать
 * «в каком слове пишется буква ё/о», «какое слово с непроизносимой согласной».
 */
function orthogramFlags(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  return {
    // жи-ши, ча-ща, чу-щу
    zhi: /ж[иы]|ш[иы]/.test(w),
    cha: /ч[ая]|щ[ая]/.test(w),
    chu: /ч[ую]|щ[ую]/.test(w),
    // чк-чн-щн без ь
    chk: /[чщ][кн]/.test(w),
    // непроизносимая согласная
    silent: /(стн|здн|стл|рдц|лнц)/.test(w),
    // удвоенная согласная
    double: /(.)\1/.test(w) || /нн|сс|мм|лл|кк|пп|бб|жж|дд|фф|тт|рр|вв/.test(w),
    // ь после шипящих
    softSheep: /[жшчщ]ь$/.test(w),
    // частица не / ни
    nePrinadlezhit: /^не[а-яё]+$/.test(w),
    // приставка с-/з-
    prefixSZ: /^(с|з|без|бес|раз|рас|из|ис|воз|вос)/.test(w),
    // корни -раст-/-ращ-/-рос-
    rast: /(раст|ращ|рос)/.test(w),
    // корни -лаг-/-лож-
    lag: /(лаг|лож)/.test(w),
    // корни -мер-/-мир-, -бер-/-бир-
    e_i: /(мер|мир|бер|бир|дер|дир|тер|тир|пер|пир|стел|стил|жег|жиг|блест|блист)/.test(w),
    // безударная гласная в корне
    unstressed: false,
  };
}

/** Ударение: по словарю частотных школьных слов (иначе «нет данных») */
const STRESS = {
  звонит: 'звонИт',
  звонят: 'звонЯт',
  банты: 'бАнты',
  торты: 'тОрты',
  шарфы: 'шАрфы',
  каталог: 'каталОг',
  квартал: 'квартАл',
  договор: 'договОр',
  красивее: 'красИвее',
  красивейший: 'красИвейший',
  начал: 'нАчал',
  начала: 'началА',
  начали: 'нАчали',
  начать: 'начАть',
  понять: 'понЯть',
  поняла: 'понялА',
  создал: 'сОздал',
  средства: 'срЕдства',
  документ: 'докумЕнт',
  километр: 'киломЕтр',
  инженер: 'инженЕр',
  алфавит: 'алфавИт',
  свёкла: 'свЁкла',
  щавель: 'щавЕль',
  цемент: 'цемЕнт',
  досуг: 'досУг',
  жалюзи: 'жалюзИ',
  партер: 'партЕр',
  облегчить: 'облегчИть',
  углубить: 'углубИть',
  баловать: 'баловАть',
  балую: 'балУю',
  занята: 'занятА',
  прибыл: 'прИбыл',
  прибыла: 'прибылА',
  отдал: 'Отдал',
  отдала: 'отдалА',
  принял: 'прИнял',
  приняла: 'принялА',
  сняла: 'снялА',
  спала: 'спалА',
  дефис: 'дефИс',
  обеспечение: 'обеспЕчение',
  ходатайство: 'ходАтайство',
  кухонный: 'кУхонный',
  оптовый: 'оптОвый',
  сливовый: 'слИвовый',
  украинский: 'украИнский',
  эксперт: 'экспЕрт',
  столяр: 'столЯр',
  доска: 'досIа',
  директоров: 'директОров',
  шофёров: 'шофЁров',
  тренеры: 'трЕнеры',
  инженеры: 'инженЕры',
  главный: 'глАвный',
};
function stressOf(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  return STRESS[w] || null;
}

/* ================================================================== */
/* Правила                                                             */
/* ================================================================== */
function registerRussian(rule) {
  /* 1. Сколько слогов / букв и звуков в слове */
  rule(
    'ru_count',
    (t) => /(сколько\s+(слог|букв|звук)|раздели\s+на\s+слог)/.test(t) && /[а-яё]{2,}/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word) return null;
      if (/слог/.test(t)) {
        const n = syllables(word).length;
        return { answer: String(n), kind: 'ru_syllables', confidence: 0.85, explain: word };
      }
      const { letters, sounds } = lettersSounds(word);
      if (/букв/.test(t)) return { answer: String(letters), kind: 'ru_letters', confidence: 0.8, explain: word };
      if (/звук/.test(t)) return { answer: String(sounds), kind: 'ru_sounds', confidence: 0.8, explain: word };
      return { answer: `${letters} букв, ${sounds} звуков`, kind: 'ru_letters_sounds', confidence: 0.8 };
    },
  );

  /* 2. Ударение */
  rule(
    'ru_stress',
    (t) => /(ударени|поставь\s+ударение|в\s+каком\s+слове\s+ударение)/.test(t),
    (t) => {
      const words = [...t.matchAll(/[а-яё]{3,}/g)].map((m) => m[0]).filter((w) => stressOf(w));
      if (!words.length) return null;
      const w = words[0];
      const stressed = stressOf(w);
      // варианты «звОнит / звонИт / звониТ» — ответом считается вариант с заглавной ударной
      const optionLike = [...t.matchAll(/[а-яё]*[А-ЯЁ][а-яё]*/g)].map((m) => m[0]);
      const matching = optionLike.find((o) => o.toLowerCase() === w);
      return {
        answer: matching || stressed,
        // без «сырого» слова: оно совпадает с неверным вариантом без ударения
        alt: [`${w} — ${stressed}`],
        kind: 'ru_stress',
        confidence: 0.85,
        explain: 'словарь ударений',
      };
    },
  );

  /* 3. Число букв и звуков: «в каком слове звуков больше, чем букв» */
  rule(
    'ru_sounds_cmp',
    (t) => /(звуков\s+(больше|меньше|столько)|букв\s+(больше|меньше))/.test(t),
    (t) => {
      const words = [...t.matchAll(/[а-яё]{3,}/g)].map((m) => m[0]);
      // слова после «выбери/найди» — кандидаты
      const cands = words.filter((w) => !/^(слово|слове|букв|звуков|больше|меньше|выбери|найди|каком|сколько)$/.test(w));
      if (cands.length < 2) return null;
      const scored = cands.map((w) => ({ w, ...lettersSounds(w) }));
      const wantMoreSounds = /звуков\s+больше/.test(t);
      const wantMoreLetters = /букв\s+(больше|больше)/.test(t) || /звуков\s+меньше/.test(t);
      let best = null;
      for (const s of scored) {
        const ok = wantMoreSounds ? s.sounds > s.letters : s.letters > s.sounds;
        if (ok && (!best || s.sounds - s.letters > best.sounds - best.letters)) best = s;
      }
      if (!best) best = scored.find((s) => s.sounds !== s.letters) || null;
      if (!best) return null;
      return { answer: best.w, kind: 'ru_sounds_cmp', confidence: 0.7, explain: `${best.letters} б. / ${best.sounds} зв.` };
    },
  );

  /* 4. Часть речи */
  rule(
    'ru_pos',
    (t) => /(часть\s+речи|какой\s+частью\s+речи|это\s+(существительное|прилагательное|глагол|наречие))/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word) return null;
      const pos = partOfSpeech(word);
      if (!pos) return null;
      return { answer: pos, kind: 'ru_pos', confidence: 0.7, explain: word };
    },
  );

  /* 5. Орфограммы: жи-ши, ча-ща, чк-чн, ь после шипящих, непроизносимая согласная */
  rule(
    'ru_orthogram_choice',
    (t) => /(в\s+каком\s+слове|выбери\s+слово|найди\s+слово|укажи\s+слово)/.test(t) && /(пишется|буква|ь|непроизносим|жи|ши|ча|ща|чк|чн)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (cands.length < 2) return null;
      const flags = cands.map((w) => ({ w, f: orthogramFlags(w) }));

      const pick = (fn) => flags.filter((x) => fn(x.f, x.w)).map((x) => x.w);

      let answers = [];
      let what = '';
      if (/жи|ши/.test(t)) {
        answers = pick((f) => f.zhi);
        what = 'жи/ши';
      } else if (/ча|ща/.test(t)) {
        answers = pick((f) => f.cha);
        what = 'ча/ща';
      } else if (/чк|чн/.test(t)) {
        answers = pick((f) => f.chk);
        what = 'чк/чн';
      } else if (/непроизносим/.test(t)) {
        answers = pick((f) => f.silent);
        what = 'непроизносимая согласная';
      } else if (/мягк[а-яё]*\s+знак|(^|[^а-яё])ь([^а-яё]|$)/.test(t)) {
        answers = /после\s+шипящ/.test(t)
          ? pick((f, w) => /[жшчщ]ь$/.test(w) === !/не\s+пишется/.test(t))
          : pick((f) => /ь/.test(w));
        what = 'ь';
      } else if (/удвоен|двойн/.test(t)) {
        answers = pick((f) => f.double);
        what = 'удвоенная согласная';
      } else if (/-раст-|-ращ-|-рос-|раст|рос/.test(t)) {
        answers = pick((f) => f.rast);
        what = 'корни -раст-/-рос-';
      } else if (/-лаг-|-лож-|лаг|лож/.test(t)) {
        answers = pick((f) => f.lag);
        what = 'корни -лаг-/-лож-';
      }
      if (!answers.length) return null;
      return {
        answer: answers[0],
        alt: answers.slice(1),
        kind: 'ru_orthogram',
        confidence: answers.length === 1 ? 0.85 : 0.6,
        explain: what,
      };
    },
  );

  /* 5б. Мягкий знак после шипящих: «выбери, где нужен ь» */
  rule(
    'ru_soft_sign_choice',
    (t) => /мягк[а-яё]*\s+знак/.test(t) && /(выбери|найди|укажи|отметь)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (cands.length < 2) return null;
      const shouldWrite = !/не\s+(нужен|пишется)|не\s+ставится/.test(t);
      const found = cands.filter((w) => (/ь$/.test(w) ? shouldWrite : !shouldWrite));
      if (!found.length) return null;
      return {
        answer: found[0],
        alt: found.slice(1),
        kind: 'ru_soft_sign',
        confidence: found.length === 1 ? 0.85 : 0.6,
        explain: 'ь после шипящих',
      };
    },
  );

  /* 6. Мягкий знак после шипящих: «ь пишется / не пишется» */
  rule(
    'ru_soft_sign',
    (t) => /мягк\w+\s+знак/.test(t) && /(пишется|нужен|ставится)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (!cands.length) return null;
      const shouldWrite = !/не\s+пишется|не\s+нужен/.test(t);
      const nouns = /существительн/.test(t);
      const found = cands.filter((w) => {
        const has = /ь$/.test(w);
        return shouldWrite ? has : !has;
      });
      if (!found.length) return null;
      return {
        answer: found[0],
        alt: found.slice(1),
        kind: 'ru_soft_sign',
        confidence: 0.75,
        explain: nouns ? 'существительное' : 'ь после шипящих',
      };
    },
  );

  /* 7. Перенос слов */
  rule(
    'ru_hyphen',
    (t) => /(перенос|раздели\s+для\s+переноса)/.test(t) && /[а-яё]{4,}/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word || word.length < 4) return null;
      const variants = hyphenations(word);
      if (!variants.length) return null;
      return {
        answer: variants[0],
        alt: variants.slice(1),
        kind: 'ru_hyphen',
        confidence: 0.6,
        explain: `слоги: ${syllables(word).join('-')}`,
      };
    },
  );

  /* 8. Проверочное слово / безударная гласная (по словарю не решаем, но подсказываем родственное) */
  rule(
    'ru_ne_glagol',
    (t) => /(не\s+с\s+глагол|слитно\s+или\s+раздельно)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      const verbs = cands.filter((w) => partOfSpeech(w) === 'глагол' || /(ть|тся|ться)$/.test(w));
      if (!verbs.length) return null;
      return {
        answer: 'раздельно',
        alt: ['не ' + verbs[0], 'в два слова'],
        kind: 'ru_ne_verb',
        confidence: 0.7,
        explain: 'не с глаголами пишется раздельно',
      };
    },
  );
}

/* ------------------------------------------------------------------ */
/* Вспомогательные                                                     */
/* ------------------------------------------------------------------ */

/** Слова-кандидаты: всё после «выбери/найди/укажи» или список коротких слов */
function candidateWords(text) {
  const t = String(text).toLowerCase();

  // 1) список после двоеточия: «... : ночь, мяч, плащ»
  const colon = t.lastIndexOf(':');
  if (colon !== -1) {
    const tail = t.slice(colon + 1);
    const list = [...tail.matchAll(/[а-яё]{2,}/g)]
      .map((m) => m[0])
      .filter((w) => !RU_SERVICE.has(w) && !RU_STOP.has(w));
    if (list.length >= 2) return list;
  }

  const idx = t.search(/(выбери|найди|укажи|отметь)/);
  if (idx !== -1) {
    const tail = t.slice(idx);
    const words = [...tail.matchAll(/[а-яё]{2,}/g)]
      .map((m) => m[0])
      .filter((w) => !RU_SERVICE.has(w) && !RU_STOP.has(w) && !/^(выбери|найди|укажи|отметь|вариант|варианты|ответ|где|каком|какое|все|всех|правильн[а-яё]*)$/.test(w));
    if (words.length >= 2) return words;
    if (words.length === 1) return words;
  }
  const all = [...t.matchAll(/[а-яё]{2,}/g)]
    .map((m) => m[0])
    .filter((w) => !RU_STOP.has(w));
  return all;
}

const RU_STOP = new Set([
  'выбери', 'выберите', 'найди', 'найдите', 'укажи', 'отметь', 'слово', 'слове', 'слова',
  'какое', 'каком', 'какая', 'какой', 'где', 'все', 'всех', 'вариант', 'варианты', 'ответ',
  'пишется', 'буква', 'букву', 'задание', 'задания', 'это', 'какие', 'правильно', 'правильный',
  'одно', 'одном', 'только', 'здесь', 'ниже', 'списке', 'предложении', 'тексте',
  'слово', 'слова', 'слове', 'после', 'шипящего', 'шипящих', 'нужен', 'нужна', 'нужно',
  'пишется', 'ставь', 'поставь', 'выбери', 'выберите', 'найди', 'найдите', 'укажи',
  'мягкий', 'знак', 'буква', 'букву', 'конце', 'середине', 'начале', 'котором', 'которые',
]);

/** Служебные слова, которые в карточках встречаются рядом, но не она сама */
const RU_SERVICE = new Set([
  'после', 'шипящего', 'шипящих', 'нужен', 'нужна', 'нужно', 'пишется', 'ставь', 'поставь',
  'выбери', 'выберите', 'найди', 'найдите', 'укажи', 'мягкий', 'знак', 'буква', 'букву',
  'конце', 'середине', 'начале', 'котором', 'которые', 'слово', 'слова', 'слове',
]);

/** Слово в кавычках, иначе последнее «длинное» слово */
function findQuotedOrLastWord(text) {
  const q = /[«"']([а-яёА-ЯЁ\-]{2,})[»"']/.exec(String(text));
  if (q) return q[1].toLowerCase();
  const words = [...String(text).toLowerCase().matchAll(/[а-яё]{2,}/g)]
    .map((m) => m[0])
    .filter((w) => !RU_STOP.has(w));
  if (!words.length) return null;
  return words[words.length - 1];
}

/* ==== src/core/subjects/english.js ==== */
/**
 * Английский язык: неправильные глаголы, степени сравнения, артикли,
 * предлоги, местоимения, числа, Present Simple / Present Continuous,
 * множественное число, перевод базовых слов.
 */

/* неправильные глаголы: V1 -> [V2, V3] */
const IRREGULAR = {
  be: ['was/were', 'been'], become: ['became', 'become'], begin: ['began', 'begun'],
  break: ['broke', 'broken'], bring: ['brought', 'brought'], build: ['built', 'built'],
  buy: ['bought', 'bought'], catch: ['caught', 'caught'], choose: ['chose', 'chosen'],
  come: ['came', 'come'], cost: ['cost', 'cost'], cut: ['cut', 'cut'], do: ['did', 'done'],
  draw: ['drew', 'drawn'], drink: ['drank', 'drunk'], drive: ['drove', 'driven'],
  eat: ['ate', 'eaten'], fall: ['fell', 'fallen'], feel: ['felt', 'felt'],
  fight: ['fought', 'fought'], find: ['found', 'found'], fly: ['flew', 'flown'],
  forget: ['forgot', 'forgotten'], get: ['got', 'got'], give: ['gave', 'given'],
  go: ['went', 'gone'], grow: ['grew', 'grown'], have: ['had', 'had'],
  hear: ['heard', 'heard'], hide: ['hid', 'hidden'], hit: ['hit', 'hit'],
  hold: ['held', 'held'], keep: ['kept', 'kept'], know: ['knew', 'known'],
  leave: ['left', 'left'], lend: ['lent', 'lent'], let: ['let', 'let'],
  lose: ['lost', 'lost'], make: ['made', 'made'], mean: ['meant', 'meant'],
  meet: ['met', 'met'], pay: ['paid', 'paid'], put: ['put', 'put'], read: ['read', 'read'],
  ride: ['rode', 'ridden'], ring: ['rang', 'rung'], rise: ['rose', 'risen'],
  run: ['ran', 'run'], say: ['said', 'said'], see: ['saw', 'seen'],
  sell: ['sold', 'sold'], send: ['sent', 'sent'], sing: ['sang', 'sung'],
  sit: ['sat', 'sat'], sleep: ['slept', 'slept'], speak: ['spoke', 'spoken'],
  spend: ['spent', 'spent'], stand: ['stood', 'stood'], swim: ['swam', 'swum'],
  take: ['took', 'taken'], teach: ['taught', 'taught'], tell: ['told', 'told'],
  think: ['thought', 'thought'], throw: ['threw', 'thrown'], understand: ['understood', 'understood'],
  wake: ['woke', 'woken'], wear: ['wore', 'worn'], win: ['won', 'won'],
  write: ['wrote', 'written'], sit2: ['sat', 'sat'],
};

/* степени сравнения (односложные + частые) */
const COMPARATIVES = {
  big: ['bigger', 'the biggest'],
  small: ['smaller', 'the smallest'],
  happy: ['happier', 'the happiest'],
  easy: ['easier', 'the easiest'],
  hot: ['hotter', 'the hottest'],
  cold: ['colder', 'the coldest'],
  long: ['longer', 'the longest'],
  short: ['shorter', 'the shortest'],
  tall: ['taller', 'the tallest'],
  fast: ['faster', 'the fastest'],
  slow: ['slower', 'the slowest'],
  good: ['better', 'the best'],
  bad: ['worse', 'the worst'],
  many: ['more', 'the most'],
  much: ['more', 'the most'],
  little: ['less', 'the least'],
  beautiful: ['more beautiful', 'the most beautiful'],
  interesting: ['more interesting', 'the most interesting'],
  difficult: ['more difficult', 'the most difficult'],
  expensive: ['more expensive', 'the most expensive'],
  old: ['older', 'the oldest'],
  young: ['younger', 'the youngest'],
  new: ['newer', 'the newest'],
  strong: ['stronger', 'the strongest'],
  clean: ['cleaner', 'the cleanest'],
  noisy: ['noisier', 'the noisiest'],
};

/* частотные слова для перевода (школьная программа) */
const DICTIONARY = {
  cat: 'кошка', dog: 'собака', house: 'дом', home: 'дом', book: 'книга', pen: 'ручка',
  pencil: 'карандаш', table: 'стол', chair: 'стул', window: 'окно', door: 'дверь',
  school: 'школа', teacher: 'учитель', pupil: 'ученик', student: 'студент', friend: 'друг',
  family: 'семья', mother: 'мама', father: 'папа', sister: 'сестра', brother: 'брат',
  water: 'вода', milk: 'молоко', bread: 'хлеб', apple: 'яблоко', tree: 'дерево',
  flower: 'цветок', sun: 'солнце', moon: 'луна', sky: 'небо', star: 'звезда',
  red: 'красный', blue: 'синий', green: 'зелёный', yellow: 'жёлтый', black: 'чёрный',
  white: 'белый', big: 'большой', small: 'маленький', good: 'хороший', bad: 'плохой',
  run: 'бегать', jump: 'прыгать', swim: 'плавать', read: 'читать', write: 'писать',
  speak: 'говорить', sing: 'петь', dance: 'танцевать', play: 'играть', work: 'работать',
  eat: 'есть', drink: 'пить', sleep: 'спать', go: 'идти', come: 'приходить',
  see: 'видеть', hear: 'слышать', know: 'знать', think: 'думать', love: 'любить',
  like: 'нравиться', want: 'хотеть', help: 'помогать', give: 'давать', take: 'брать',
  morning: 'утро', evening: 'вечер', night: 'ночь', day: 'день', week: 'неделя',
  month: 'месяц', year: 'год', today: 'сегодня', tomorrow: 'завтра', yesterday: 'вчера',
  city: 'город', country: 'страна', street: 'улица', car: 'машина', bus: 'автобус',
  train: 'поезд', plane: 'самолёт', bird: 'птица', fish: 'рыба', horse: 'лошадь',
};

const RU_TO_EN = Object.fromEntries(Object.entries(DICTIONARY).map(([en, ru]) => [ru, en]));

/* ------------------------------------------------------------------ */

const isEnglishTask = (t) => /[a-z]{2,}/i.test(t);

/** Найти английские слова в задании */
function englishWords(t) {
  return [...String(t).matchAll(/[a-z]{2,}/gi)].map((m) => m[0].toLowerCase());
}

function pluralize(word) {
  const w = word.toLowerCase();
  if (/(s|x|z|ch|sh)$/.test(w)) return w + 'es';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
  if (/^man$/.test(w)) return 'men';
  if (/^woman$/.test(w)) return 'women';
  if (/^child$/.test(w)) return 'children';
  if (/^foot$/.test(w)) return 'feet';
  if (/^tooth$/.test(w)) return 'teeth';
  if (/^mouse$/.test(w)) return 'mice';
  if (/^fish$/.test(w) || /^sheep$/.test(w)) return w;
  return w + 's';
}

const EN_VOWELS = 'aeiou';

/** Правило образования -ing / -ed с удвоением и выпадением e */
const DOUBLING = new Set([
  'run', 'sit', 'stop', 'swim', 'get', 'put', 'cut', 'hit', 'begin', 'plan', 'shop',
  'drop', 'dig', 'win', 'let', 'set', 'chat', 'jog', 'hug', 'nod', 'rub', 'slip', 'travel',
]);

function addIng(word) {
  const w = word.toLowerCase();
  if (/ie$/.test(w)) return w.slice(0, -2) + 'ying';
  if (/e$/.test(w) && !/ee$/.test(w)) return w.slice(0, -1) + 'ing';
  if (DOUBLING.has(w)) return w + w.slice(-1) + 'ing';
  return w + 'ing';
}

function addEd(word) {
  const w = word.toLowerCase();
  if (/e$/.test(w)) return w + 'd';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ied';
  if (DOUBLING.has(w)) return w + w.slice(-1) + 'ed';
  return w + 'ed';
}

/** Третье лицо единственного числа */
function thirdPerson(word) {
  const w = word.toLowerCase();
  if (/(s|sh|ch|x|z|o)$/.test(w)) return w + 'es';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
  return w + 's';
}

const isBe = (w) => ['am', 'is', 'are', 'was', 'were', 'be', 'been'].includes(w);

/* ================================================================== */
function registerEnglish(rule) {
  /* 1. Неправильные глаголы / вторая и третья форма */
  rule(
    'en_irregular',
    (t) => /[a-z]/.test(t) && /(втор(ая|ую|ой|ая)\s+форм|трет(ья|ью|ьей)\s+форм|v2|v3|неправильн|past\s+(simple|form|tense))/.test(t),
    (t) => {
      const words = englishWords(t);
      const base = words.find((w) => IRREGULAR[w]);
      if (!base) return null;
      const [v2, v3] = IRREGULAR[base];
      const wantThird = /(трет|v3|3-?я|participle)/.test(t);
      const answer = wantThird ? v3 : v2;
      return {
        answer,
        alt: [base, v2, v3].filter(Boolean),
        kind: 'en_irregular',
        confidence: 0.9,
        explain: `${base} — ${v2} — ${v3}`,
      };
    },
  );

  /* 2. Степени сравнения */
  rule(
    'en_comparative',
    (t) => /[a-z]/.test(t) && /(сравнительн|превосходн|comparative|superlative|степен)/.test(t),
    (t) => {
      const words = englishWords(t);
      const base = words.find((w) => COMPARATIVES[w]);
      if (!base) return null;
      const [cmp, sup] = COMPARATIVES[base];
      const wantSuper = /(превосходн|superlative)/.test(t);
      return {
        answer: wantSuper ? sup : cmp,
        alt: [cmp, sup],
        kind: 'en_comparative',
        confidence: 0.88,
        explain: `${base} — ${cmp} — ${sup}`,
      };
    },
  );

  /* 3. Артикль a/an */
  rule(
    'en_article',
    (t) => /(a|an|артикл|article)/.test(t) && /[a-z]{2,}/.test(t) && /(вставь|выбери|нужен|поставь|a\s+или\s+an)/.test(t),
    (t) => {
      const words = englishWords(t).filter((w) => !/^(a|an|the|article|choose|insert|word|слова)$/.test(w));
      if (!words.length) return null;
      const w = words[0];
      // исключения: hour, honest, honour — «an»
      const anException = /^(hour|honest|honour|honor)/.test(w);
      const vowelStart = EN_VOWELS.includes(w[0]) || /^(uni|use|usu|uti|eu)/.test(w) === false && EN_VOWELS.includes(w[0]);
      const needAn = anException || (vowelStart && !/^(uni|use|usu|uti|eu|one)/.test(w));
      return {
        answer: `${needAn ? 'an' : 'a'} ${w}`,
        alt: [needAn ? 'an' : 'a'],
        kind: 'en_article',
        confidence: 0.8,
        explain: w,
      };
    },
  );

  /* 4. Present Simple vs Continuous, 3-е лицо */
  rule(
    'en_verb_form',
    (t) => /[a-z]/.test(t) && /(раскрой\s+скобк|поставь\s+глагол|present\s+(simple|continuous)|третье\s+лицо|3-?е\s+лицо|he|she|it)/.test(t),
    (t) => {
      const words = englishWords(t);
      const verb = words.find((w) => DICTIONARY[w] && /(ть|ться|ти|чь)$/.test(DICTIONARY[w]) && w !== 'be');
      if (!verb) return null;

      const isContinuous = /continuous|сейчас|now|в\s+данный\s+момент/.test(t);
      const thirdPersonHint = /(третье\s+лицо|3-?е\s+лицо|\bhe\b|\bshe\b|\bit\b)/.test(t);

      let answer;
      if (isContinuous) {
        const be = thirdPersonHint ? 'is' : 'are';
        answer = `${be} ${addIng(verb)}`;
      } else if (thirdPersonHint) {
        answer = thirdPerson(verb);
      } else {
        answer = verb;
      }
      return {
        answer,
        alt: [verb, addIng(verb), thirdPerson(verb)],
        kind: 'en_verb_form',
        confidence: 0.72,
        explain: isContinuous ? 'Present Continuous' : 'Present Simple',
      };
    },
  );

  /* 5. Множественное число */
  rule(
    'en_plural',
    (t) => /[a-z]/.test(t) && /(множествен|plural)/.test(t),
    (t) => {
      const words = englishWords(t).filter((w) => !/^(plural|the|of|form|word|noun|write)$/.test(w));
      if (!words.length) return null;
      const w = words[0];
      return { answer: pluralize(w), alt: [pluralize(w)], kind: 'en_plural', confidence: 0.85, explain: w };
    },
  );

  /* 6. Перевод слова (рус <-> англ) */
  rule(
    'en_translate',
    (t) => /(перевед|translate|как\s+по-английски|по-английски|на\s+английский|на\s+русский)/.test(t),
    (t) => {
      // русское слово -> английский
      const ru = [...t.matchAll(/[а-яё]{3,}/g)]
        .map((m) => m[0])
        .filter((w) => RU_TO_EN[w] && !/^(переведи|переведите|английский|русский|слово|как)$/.test(w));
      if (ru.length) {
        return { answer: RU_TO_EN[ru[0]], kind: 'en_translate', confidence: 0.75, explain: ru[0] };
      }
      // английское -> русский
      const en = englishWords(t).filter((w) => DICTIONARY[w]);
      if (en.length) {
        return { answer: DICTIONARY[en[0]], kind: 'en_translate', confidence: 0.75, explain: en[0] };
      }
      return null;
    },
  );

  /* 7. Порядковые числительные и числа словами */
  rule(
    'en_numbers',
    (t) => (/(напиши|запиши|write)\s+(числ|цифр|number)/.test(t) || /(порядков|ordinal)/.test(t)) && /\d/.test(t),
    (t) => {
      const n = Number((t.match(/\d+/) || [])[0]);
      if (!Number.isFinite(n) || n > 1000) return null;
      const cardinal = numberToWords(n);
      const ordinal = cardinal.replace(/y$/, 'ie').replace(/e$/, '') + (('' + cardinal).match(/y$/) ? 'th' : 'th');
      const isOrdinal = /(порядков|ordinal)/.test(t);
      return {
        answer: isOrdinal ? ordinalNumber(n) : cardinal,
        alt: [cardinal, ordinalNumber(n)],
        kind: 'en_numbers',
        confidence: 0.8,
      };
    },
  );
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
const ORD_TENS = ['', '', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth', 'eightieth', 'ninetieth'];
function numberToWords(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '';
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = TENS[Math.floor(num / 10)];
    const r = num % 10;
    return r ? `${t}-${ONES[r]}` : t;
  }
  if (num < 1000) {
    const h = `${ONES[Math.floor(num / 100)]} hundred`;
    const r = num % 100;
    return r ? `${h} ${numberToWords(r)}` : h;
  }
  if (num === 1000) return 'one thousand';
  return String(num);
}
function ordinalNumber(n) {
  const num = Number(n);
  if (num < 20) return ORDINALS[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const r = num % 10;
    if (r === 0) return ORD_TENS[t];
    return `${TENS[t]}-${ORDINALS[r]}`;
  }
  if (num % 100 === 0 && num < 1000) return `${ONES[num / 100]} hundredth`;
  return `${numberToWords(num - (num % 10))} ${ORDINALS[num % 10] || ''}`.trim();
}

/* ==== src/core/solver.js ==== */
/**
 * Решатель заданий начальной/средней школы (математика + часть русского).
 * Каждое правило получает нормализованный текст и возвращает
 * { answer, alt: [], kind, confidence, explain } либо null.
 */





/* ------------------------------------------------------------------ */
/* Нормализация                                                        */
/* ------------------------------------------------------------------ */

/**
 * Учи.ру отдаёт формулы в разметке MathQuill: `$class{x-y}=-(class{ })$`,
 * `\frac{1}{2}`, `\cdot`, `\placeholder{}`. Для решателя это мусор,
 * поэтому переводим разметку в обычную математику ещё до правил.
 */
function demathquill(src) {
  let s = String(src || '');
  s = s.replace(/\$/g, ' ');                                 // $-обёртки формул: содержимое оставляем
  // class{...} -> ...  (может стоять вплотную к буквам: «2yclass{-}»)
  for (let i = 0; i < 3; i++) s = s.replace(/class\s*\{([^{}]*)\}/gi, '$1');
  s = s.replace(/\b(?:placeholder|mathquill)\s*\{[^{}]*\}/gi, ' ');
  s = s.replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/gi, '($1)/($2)');
  s = s.replace(/\\(?:cdot|times)/gi, '*');
  s = s.replace(/\\(?:div)/gi, ':');
  s = s.replace(/\\(?:left|right)/gi, '');
  s = s.replace(/\\[,;:! ]/g, ' ');
  s = s.replace(/\^\s*\{?\s*2\s*\}?/g, '^2');
  s = s.replace(/[{}]/g, ' ');
  s = s.replace(/\u200b/g, '');                            // zero-width space из редактора
  return s.replace(/\s+/g, ' ').trim();
}
function norm(s) {
  return demathquill(s)
    .replace(/до\s+конца\s+акции[^.]*\.?/gi, ' ')
    .replace(/полный\s+доступ/gi, ' ')
    .replace(/\bродителю\b|\bпомощь\b|\bпрофиль\b/gi, ' ')
    .toLowerCase()
    .replace(/(?<![a-zа-я])х(?![a-zа-я])/g, 'x')
    .replace(/\u00a0/g, ' ')
    .replace(/[−–—]/g, '-')
    .replace(/[×·⋅]/g, '*')
    .replace(/[÷]/g, ':')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "1 1/2" -> "3/2", "2,5" -> "2.5" */
function parseNumberish(src) {
  const s = String(src).trim().replace(/\u00a0/g, ' ');
  const mixed = /^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mixed) {
    const whole = Q.parse(mixed[2]).mul(new Q(mixed[1] ? -1n : 1n));
    const frac = Q.parse(`${mixed[3]}/${mixed[4]}`);
    return whole.add(whole.isNeg() ? frac.neg() : frac);
  }
  return Q.parse(s);
}

/** Форматирование ответа в «школьном» виде */
function fmt(v, { asDecimal = true } = {}) {
  const q = Q.from(v);
  if (q.isInt()) return q.toString();
  if (asDecimal) {
    const s = q.toString();
    if (!s.includes('/')) return s;
  }
  return q.toString();
}

/* ------------------------------------------------------------------ */
/* Линейные уравнения: ax + b = cx + d                                 */
/* ------------------------------------------------------------------ */

const VAR_RE = /[a-zа-я]/i;

function linearize(src) {
  // «3x» -> «3 * x»; «x(2+1)» -> «x * (2+1)»
  const s = String(src)
    .replace(/(\d)\s*([a-zа-я])/gi, '$1*$2')
    .replace(/([a-zа-я])\s*\(/gi, '$1*(')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = tokenize(s);
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];

  /** Узел: coef·x + konst */
  const node = (coef, konst) => ({ coef: Q.from(coef), konst: Q.from(konst) });
  const num = (v) => node(0n, v);
  const varX = () => node(1n, 0n);

  const add = (a, b, sign = 1n) =>
    node(a.coef.add(b.coef.mul(new Q(sign))), a.konst.add(b.konst.mul(new Q(sign))));

  const multiply = (a, b) => {
    const aVar = !a.coef.isZero();
    const bVar = !b.coef.isZero();
    if (aVar && bVar) throw new Error('Нелинейное уравнение');
    if (!aVar && !bVar) return num(a.konst.mul(b.konst));
    if (aVar) return node(a.coef.mul(b.konst), a.konst.mul(b.konst));
    return node(b.coef.mul(a.konst), b.konst.mul(a.konst));
  };

  function atom() {
    const t = next();
    if (t === undefined) throw new Error('Неожиданный конец уравнения');
    if (t === '(') {
      const v = expr();
      if (next() !== ')') throw new Error('Нет закрывающей скобки');
      return v;
    }
    if (t === '-') {
      const v = unary();
      return node(v.coef.neg(), v.konst.neg());
    }
    if (t === '+') return unary();
    if (/^\d/.test(t)) return num(Q.parse(t.replace(/\s+/g, '')));
    if (VAR_RE.test(t)) return varX();
    throw new Error('Непонятный символ ' + t);
  }

  function unary() {
    return atom();
  }

  function power() {
    const base = unary();
    if (peek() === '^') throw new Error('Степень в уравнении не поддерживается');
    return base;
  }

  function term() {
    let v = power();
    for (;;) {
      const p = peek();
      if (p === '*' || p === ':' || p === '/' || p === '×' || p === '÷') {
        next();
        const r = power();
        if (p === ':' || p === '/' || p === '÷') {
          if (!r.coef.isZero()) throw new Error('Переменная в знаменателе');
          v = node(v.coef.div(r.konst), v.konst.div(r.konst));
        } else v = multiply(v, r);
      } else if (p === '(') {
        v = multiply(v, power());
      } else break;
    }
    return v;
  }

  function expr() {
    let v = term();
    for (;;) {
      const p = peek();
      if (p === '+' || p === '-') {
        next();
        v = add(v, term(), p === '+' ? 1n : -1n);
      } else break;
    }
    return v;
  }

  const v = expr();
  if (i !== tokens.length) throw new Error('Лишние символы');
  return { a: v.coef, b: v.konst };
}


/** Буквенные обозначения (икс и т.п.) в тексте */
function findVariables(text) {
  const m = [...String(text).matchAll(/(?<![a-zа-я])([a-zа-я])(?![a-zа-я])/gi)];
  const set = new Set(m.map((x) => x[1].toLowerCase()));
  // буквы-единицы измерения не считаем переменной
  ['м', 'г', 'с', 'л', 'т', 'д', 'ч', 'а', 'в', 'и', 'к', 'н', 'о', 'п', 'р', 'у', 'я', 'е'].forEach((u) => set.delete(u));
  return [...set];
}

/**
 * Найти знак «=» и вернуть { l, r } так, чтобы слева осталась только
 * математическая часть (префикс «реши уравнение:» отрезается).
 */
function splitTopLevelEq(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '=' && depth === 0) {
      if (text[i + 1] === '=') continue;
      const left = cleanMath(text.slice(0, i));
      const right = cleanMath(text.slice(i + 1));
      return { l: left, r: right };
    }
  }
  return null;
}

/**
 * Оставить в куске только математическую часть:
 * «реши уравнение: 3x+5» -> «3x+5», «20 (проверь себя)» -> «20».
 */
function cleanMath(src) {
  let s = String(src);
  // отрезаем всё до последнего двоеточия («найди х: 7х») — это префикс задания
  const colon = Math.max(s.lastIndexOf(':'), s.lastIndexOf('：'));
  if (colon !== -1 && colon < s.length - 1) s = s.slice(colon + 1);
  // словесная шапка
  s = s.replace(/^\s*(?:[а-яё]{2,}[а-яё]*\s*[:：,.]?\s*)+/i, '');
  // словесный хвост — от первого слова из 2+ букв
  s = s.replace(/\s*[а-яё]{2,}[а-яё]*[\s\S]*$/i, ' ');
  s = s.replace(/[^0-9a-zа-я+\-*/:().,^\s]/gi, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/* ------------------------------------------------------------------ */
/* Правила                                                             */
/* ------------------------------------------------------------------ */

const rules = [];

function rule(name, test, run) {
  rules.push({ name, test, run });
}

/* --- 1. Уравнение --- */
rule(
  'equation',
  (t) => (/уравнени|реши\s+уравнение|найди\s+(?:х|корень)/.test(t) || /=/.test(t)) && /(?<![a-zа-я])[a-zа-я](?![a-zа-я])/i.test(t),
  (t) => {
    const eq = splitTopLevelEq(t);
    if (!eq) return null;
    const vars = findVariables(eq.l + ' ' + eq.r);
    if (vars.length === 0) {
      // это не уравнение, а проверка равенства — обработает arithmetic
      return null;
    }
    if (vars.length > 1) return null;
    const L = linearize(eq.l);
    const R = linearize(eq.r);
    let a = L.a.sub(R.a);
    let b = L.b.sub(R.b);
    if (a.isZero()) {
      return { answer: b.isZero() ? 'любое число' : 'нет решений', kind: 'equation', confidence: 0.9, explain: 'a = 0' };
    }
    const x = b.neg().div(a);
    return {
      answer: fmt(x),
      alt: [x.toString()],
      kind: 'equation',
      confidence: 0.97,
      explain: `${a}·x + ${b} = 0`,
    };
  },
);

/* --- 2. Округление --- */
rule('round', (t) => /округл/.test(t), (t) => {
  const num = t.match(/-?\d+(?:[.,]\d+)?/);
  if (!num) return null;
  const v = Q.parse(num[0]);
  const half = new Q(1n, 2n);

  const roundTo = (value, digits) => {
    const mul = new Q(10n ** BigInt(digits));
    const scaled = value.mul(mul);
    const fl = scaled.floor();
    const frac = scaled.sub(fl);
    const r = frac.cmp(half) >= 0 ? fl.add(new Q(1n)) : fl;
    return r.div(mul);
  };

  let digits = null;
  if (/десят/.test(t)) digits = 1;
  else if (/сот/.test(t)) digits = 2;
  else if (/тысячн/.test(t)) digits = 3;
  else if (/цел/.test(t)) digits = 0;

  if (digits === null) return null;
  const out = roundTo(v, digits);
  return {
    answer: out.toString(),
    alt: [out.toString().replace('.', ',')],
    kind: 'round',
    confidence: 0.93,
    explain: `до ${digits} знаков`,
  };
});

/* --- 3. Проценты --- */
rule('percent', (t) => /%|процент/.test(t), (t) => {
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => m[1]);
  if (!nums.length) return null;
  // «найди 20% от 150»
  const from = /(\d+(?:[.,]\d+)?)\s*%\s*(?:от|числа|от числа)\s*(\d+(?:[.,]\d+)?)/.exec(t);
  if (from) {
    const p = Q.parse(from[1]);
    const v = Q.parse(from[2]);
    return { answer: fmt(v.mul(p).div(100)), kind: 'percent', confidence: 0.95, explain: `${p}% от ${v}` };
  }
  // «сколько процентов составляет 30 от 150»
  const cmp = /сколько\s+процент[а-я]*\s+составля[а-я]*\s+(\d+(?:[.,]\d+)?)\s+от\s+(\d+(?:[.,]\d+)?)/.exec(t);
  if (cmp) {
    const a = Q.parse(cmp[1]);
    const b = Q.parse(cmp[2]);
    return { answer: fmt(a.div(b).mul(100)) + '%', alt: [fmt(a.div(b).mul(100))], kind: 'percent', confidence: 0.95 };
  }
  // «увеличь 200 на 15%»
  const inc = /(?:увеличь|уменьши|увеличить|уменьшить)\s+(\d+(?:[.,]\d+)?)\s+на\s+(\d+(?:[.,]\d+)?)\s*%/.exec(t);
  if (inc) {
    const v = Q.parse(inc[1]);
    const p = Q.parse(inc[2]);
    const delta = v.mul(p).div(100);
    const sign = /увел/.test(inc[0]) ? 1n : -1n;
    return { answer: fmt(v.add(delta.mul(new Q(sign)))), kind: 'percent', confidence: 0.93 };
  }
  return null;
});

/* --- 4. Перевод единиц --- */
const LEN = { мм: 1n, см: 10n, дм: 100n, м: 1000n, км: 1000000n };
const MASS = { г: 1n, кг: 1000n, ц: 100000n, т: 1000000n };
const TIME = { с: 1n, мин: 60n, ч: 3600n, сут: 86400n };
// «м» в русском тексте — это ещё и местоимение, поэтому берём слово сразу после числа
const UNIT_RE = /(\d+(?:[.,]\d+)?)\s*([а-яё]+)/g;
// число, за которым НЕ идёт буква (иначе «3,5» превратится в «3» и «5»)
const NUM_RE = /(?<![\d.,])\d+(?:[.,]\d+)?(?![\d.,])/;

const unitGroup = (u) => {
  const s = String(u || '');
  if (s in LEN) return 'len';
  if (s in MASS) return 'mass';
  if (s in TIME) return 'time';
  return null;
};

/** Слово после числа -> каноническая единица («сантиметры» -> «см»), иначе null */
const normalUnitWord = (word) => {
  const s = String(word || '').toLowerCase();
  const patterns = [
    ['км', /^километр/], ['км', /^км$/],
    ['мм', /^миллиметр/], ['мм', /^мм$/],
    ['см', /^сантиметр/], ['см', /^см$/],
    ['дм', /^дециметр/], ['дм', /^дм$/],
    ['м', /^метр/], ['м', /^м$/],
    ['кг', /^килограмм/], ['кг', /^кг$/],
    ['г', /^грамм/], ['г', /^г$/],
    ['ц', /^центнер/], ['ц', /^ц$/],
    ['т', /^тонн/], ['т', /^т$/],
    ['мин', /^минут/], ['мин', /^мин$/],
    ['ч', /^час/], ['ч', /^ч$/],
    ['с', /^секунд/], ['с', /^с$/],
    ['сут', /^сут/],
  ];
  for (const [unit, re] of patterns) if (re.test(s)) return unit;
  return null;
};

rule('units', (t) => /\d/.test(t) && (/перевед|вырази|сколько/.test(t) || /\d\s*[а-яё]+\s+в\s+[а-яё]+/.test(t)), (t) => {
  // 1. число + единица измерения сразу после него = «что дано»
  const given = t.match(/(\d+(?:[.,]\d+)?)\s*([а-яё]+)/);
  if (!given) return null;
  given.index = given.index ?? 0;
  const srcUnit = normalUnitWord(given[2]);
  if (!srcUnit) return null;
  const group = unitGroup(srcUnit);
  if (!group) return null;

  // 2. ищем «во что перевести» — другая единица той же группы в тексте
  const words = [...t.matchAll(/[а-яё]+/g)].map((m) => ({ word: m[0], index: m.index }));
  let dstUnit = null;
  for (const { word, index } of words) {
    // пропускаем само «данное» слово (например «ч» из «3 ч»)
    if (word === String(given[2])) continue;
    const unit = normalUnitWord(word);
    if (!unit || unit === srcUnit) continue;
    if (unitGroup(unit) !== group) continue;
    dstUnit = unit;
    break;
  }
  if (!dstUnit) return null;

  const table = group === 'len' ? LEN : group === 'mass' ? MASS : TIME;
  if (!table[srcUnit] || !table[dstUnit]) return null;

  const value = Q.parse(String(given[1]).match(NUM_RE)[0]);
  const out = value.mul(new Q(table[srcUnit])).div(new Q(table[dstUnit]));
  return {
    answer: fmt(out),
    alt: [fmt(out).replace('.', ',')],
    kind: 'units',
    confidence: 0.9,
    explain: `${given[1]} ${srcUnit} → ${dstUnit}`,
  };
});

/* --- 5. Делимость / НОД / НОК --- */
rule('gcd_lcm', (t) => /(нод|нок|наибольш[а-я]+ общ|наименьш[а-я]+ общ)/.test(t), (t) => {
  const nums = [...t.matchAll(/(?<![\d/])(\d{1,9})(?![\d/])/g)].map((m) => BigInt(m[1]));
  if (nums.length < 2) return null;
  const g = (x, y) => (y ? g(y, x % y) : x);
  let d = nums[0];
  let l = nums[0];
  for (let i = 1; i < nums.length; i++) {
    d = g(d, nums[i]);
    l = (l * nums[i]) / g(l, nums[i]);
  }
  const wantLcm = /нок|наименьшее\s+общее/.test(t);
  return { answer: (wantLcm ? l : d).toString(), kind: 'gcd_lcm', confidence: 0.95 };
});

rule('divisors', (t) => /(делит|кратн|прост[оы]|составн)/.test(t) && /(ли|\?|сколько)/.test(' ' + t), (t) => {
  const nums = [...t.matchAll(/(?<![\d/])(\d{1,7})(?![\d/])/g)].map((m) => Number(m[1]));
  if (!nums.length) return null;
  const N = nums[0];
  if (!Number.isFinite(N) || N < 0) return null;

  // «делится ли 91 на 7»
  const byN = /(?:на|числ[уо])\s+(\d+)/.exec(t);
  if ((/делит/.test(t) || /кратн/.test(t)) && byN) {
    const d = Number(byN[1]);
    if (!d) return null;
    const yes = N % d === 0;
    return {
      answer: yes ? 'да' : 'нет',
      alt: yes ? ['верно', 'делится'] : ['неверно', 'не делится'],
      kind: 'multiples',
      confidence: 0.92,
      explain: `${N} mod ${d} = ${N % d}`,
    };
  }

  if (/простое|составное/.test(t)) {
    const isPrime = N > 1 && (() => {
      for (let d = 2; d * d <= N; d++) if (N % d === 0) return false;
      return true;
    })();
    const want = /составное/.test(t) ? !isPrime : isPrime;
    return { answer: want ? 'да' : 'нет', alt: want ? ['верно'] : ['неверно'], kind: 'primes', confidence: 0.9 };
  }
  if (/делител/.test(t) && /сколько/.test(t)) {
    let c = 0;
    for (let d = 1; d * d <= N; d++) {
      if (N % d === 0) c += d * d === N ? 1 : 2;
    }
    return { answer: String(c), kind: 'divisors', confidence: 0.9 };
  }
  return null;
});

/* --- 6. Текстовые задачи: скорость/время/расстояние --- */
rule('speed', (t) => /(скорост|v\s*=|расстоян|путь|проехал|прошёл|прошел|проплыл)/.test(t) && /\d/.test(t), (t) => {
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Q.parse(m[1]));
  if (nums.length < 2) return null;
  const kmh = /(км\/ч|км в час)/.test(t);
  const askSpeed = /(найди|какова|какая|определи|чему равна)\s+(?:его\s+)?скорост|скорость\s+\?|скорость$/.test(t);
  const askTime = /(за\s+сколько|сколько\s+времени|найди\s+время|время\s+\?)/.test(t);
  const askDist = /(какое\s+расстоян|найди\s+расстоян|сколько\s+километров|какой\s+путь|какое\s+расстояние|расстояние\s+\?|путь\s+\?)/.test(t);
  if (askSpeed) return { answer: fmt(nums[0].div(nums[1])), kind: 'speed', confidence: 0.75, explain: 'v = S / t' };
  if (askTime) return { answer: fmt(nums[0].div(nums[1])), alt: [fmt(nums[0].div(nums[1])).replace('.', ',')], kind: 'speed', confidence: 0.75, explain: 't = S / v' };
  if (askDist) return { answer: fmt(nums[0].mul(nums[1])), kind: 'speed', confidence: 0.75, explain: 'S = v · t' };
  return null;
});

/* --- 7. Цена/количество/стоимость --- */
rule('price', (t) => /(стоимость|стоят|цена|руб|копе|заплатил|купил)/.test(t) && /\d/.test(t), (t) => {
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Q.parse(m[1]));
  if (nums.length < 2) return null;
  const askTotal = /(сколько\s+(?:стоят|заплатил|стоит|денег)|общая\s+стоимость|стоимость\s+\?)/.test(t);
  const askPrice = /(какова\s+цена|цена\s+одного|сколько\s+стоит\s+один)/.test(t);
  const askQty = /(сколько\s+(?:штук|предметов|тетрадей|книг|карандашей|кг|килограмм))/.test(t);
  if (askTotal) return { answer: fmt(nums[0].mul(nums[1])), kind: 'price', confidence: 0.7, explain: 'C = a · n' };
  if (askPrice) return { answer: fmt(nums[0].div(nums[1])), kind: 'price', confidence: 0.7, explain: 'a = C / n' };
  if (askQty) return { answer: fmt(nums[0].div(nums[1])), kind: 'price', confidence: 0.7, explain: 'n = C / a' };
  return null;
});

/* --- 8. Периметр и площадь --- */
rule('geometry', (t) => /(периметр|площад)/.test(t) && /\d/.test(t), (t) => {
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Q.parse(m[1]));
  if (!nums.length) return null;
  const square = /квадрат/.test(t);
  const perimeter = /периметр/.test(t);
  if (perimeter) {
    if (nums.length >= 2) return { answer: fmt(nums[0].add(nums[1]).mul(2)), kind: 'geometry', confidence: 0.85, explain: 'P = 2(a+b)' };
    return { answer: fmt(nums[0].mul(4)), kind: 'geometry', confidence: 0.85, explain: 'P = 4a' };
  }
  if (nums.length >= 2) return { answer: fmt(nums[0].mul(nums[1])), kind: 'geometry', confidence: 0.85, explain: 'S = ab' };
  if (square) return { answer: fmt(nums[0].mul(nums[0])), kind: 'geometry', confidence: 0.85, explain: 'S = a²' };
  return null;
});

/* --- 9. «в ... раз больше/меньше», «на ... больше/меньше» --- */
rule('compare_ops', (t) => /(во сколько раз|в\s+\d+\s+раз|на\s+\d+\s+(?:больше|меньше)|больше на)/.test(t), (t) => {
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Q.parse(m[1]));
  if (nums.length < 2) return null;
  const times = /раз/.test(t);
  const more = /(больше|увелич|дороже|длиннее|выше|тяжелее)/.test(t);
  const howMany = /во сколько раз/.test(t);
  if (howMany) return { answer: fmt(nums[1].div(nums[0])), kind: 'compare', confidence: 0.72 };
  if (times) return { answer: fmt(more ? nums[0].mul(nums[1]) : nums[0].div(nums[1])), kind: 'compare', confidence: 0.78 };
  return { answer: fmt(more ? nums[0].add(nums[1]) : nums[0].sub(nums[1])), kind: 'compare', confidence: 0.75 };
});

/* --- 9.5 Алгебраические преобразования (учи.ру, карточки с формулой) --- */

/**
 * Разобрать алгебраическое выражение в сумму членов: [{ sign, coef, vars }].
 * Понимает «−a − b», «-(a-b)», «5x - 2y», «a(b+c)» не раскрывает — такие
 * задачи решаются отдельными ветками.
 */
function parseTerms(src) {
  const s = String(src)
    .replace(/\s+/g, '')
    .replace(/^\((.*)\)$/g, '$1');
  if (!s) return null;

  // раскрываем один уровень скобок со знаком: -(a-b) -> -a+b
  const expandUnary = (text) => {
    const m = /^([-+]?)\(([^()]*)\)$/.exec(text);
    if (!m) return text;
    const sign = m[1] === '-' ? -1 : 1;
    const inner = m[2];
    const parts = inner.match(/[+-]?[^+-]+/g) || [];
    return parts.map((p, i) => {
      const own = p.startsWith('-') ? -1 : 1;
      const body = p.replace(/^[+-]/, '');
      const eff = i === 0 && !p.startsWith('-') ? sign : sign * own;
      return `${eff < 0 ? '-' : '+'}${body}`;
    }).join('').replace(/^\+/, '');
  };

  const text = expandUnary(s);
  const parts = text.match(/[+-]?[^+-]+/g);
  if (!parts) return null;

  const terms = [];
  for (const raw of parts) {
    const sign = raw.startsWith('-') ? -1 : 1;
    const body = raw.replace(/^[+-]/, '');
    if (!body) continue;
    const m = /^(\d+(?:[.,]\d+)?(?:\/\d+)?)?([a-zа-я]+)?$/i.exec(body);
    if (!m) return null;
    const coefRaw = m[1];
    const varsRaw = m[2];
    const coef = coefRaw ? Number(String(coefRaw).replace(',', '.')) : 1;
    const vars = varsRaw ? [...varsRaw.toLowerCase()].sort().join('') : '';
    terms.push({ sign, coef, vars });
  }
  return terms.length ? terms : null;
}

const termToStr = (t, first = false) => {
  const body = `${t.coef === 1 && t.vars ? '' : t.coef}${t.vars}`;
  return `${first ? (t.sign < 0 ? '-' : '') : t.sign < 0 ? ' - ' : ' + '}${body}`;
};

/** Математическая часть задания: «x − y», «−a − b», «6a + 9b» */
function mathExprOf(t) {
  const m = /([-+]?\s*\(?\s*[-+]?\s*\d*\s*[a-zа-я](?:\s*[-+]\s*\d*\s*[a-zа-я])+\s*\)?)/i.exec(t);
  return m ? m[1] : null;
}

rule(
  'algebra_factor',
  (t) =>
    /вынеси|вынести|за\s*скобк|разложи\s+на|упрости|приведи\s+подобные/.test(t) ||
    // шаблон учи.ру: "x - y = - ( )" — поле после минуса
    /=\s*[-−]\s*\(\s*\)/.test(t),
  (t) => {
    const expr = mathExprOf(t);
    if (!expr) return null;
    const terms = parseTerms(expr);
    if (!terms || terms.length < 2) return null;

    // Шаблон «… = − ( )»: внутрь скобок идёт выражение со снятым минусом,
    // то есть все знаки переворачиваются: x − y = −(y − x)
    const boxAfterMinus = /=\s*[-−+]\s*\(\s*\)/.test(t) || /[-−]\s*\(\s*\)\s*$/.test(t);

    if (boxAfterMinus) {
      const flipped = terms.map((x, i) => termToStr({ ...x, sign: -x.sign }, i === 0)).join('');
      // то же самое в обратном порядке слагаемых: x − y = −(y − x)
      const reversed = [...terms].reverse().map((x, i) => termToStr({ ...x, sign: -x.sign }, i === 0)).join('');
      return {
        answer: flipped,
        alt: [flipped.replace(/\s+/g, ''), reversed, reversed.replace(/\s+/g, '')].filter(
          (x, i, arr) => x && arr.indexOf(x) === i,
        ),
        kind: 'algebra_factor',
        confidence: 0.88,
        explain: 'сняли минус: знаки внутри скобок меняются',
      };
    }

    const allMinus = terms.every((x) => x.sign < 0);
    if (allMinus) {
      const inner = terms.map((x, i) => termToStr({ ...x, sign: 1 }, i === 0)).join('');
      return {
        answer: `-(${inner})`,
        alt: [`-( ${inner} )`, `−(${inner})`, `-(${inner.replace(/\s+/g, '')})`],
        kind: 'algebra_factor',
        confidence: 0.9,
        explain: 'все слагаемые отрицательные — минус выносится за скобки',
      };
    }

    // общий числовой множитель: 6a + 9b = 3(2a + 3b)
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const g = terms.map((x) => Math.abs(x.coef)).reduce((a, b) => gcd(a, b), 0);
    if (g > 1) {
      const inner = terms.map((x, i) => termToStr({ ...x, coef: x.coef / g }, i === 0)).join('');
      return { answer: `${g}(${inner})`, kind: 'algebra_factor', confidence: 0.85, explain: `общий множитель ${g}` };
    }

    const plain = terms.map((x, i) => termToStr(x, i === 0)).join('');
    return { answer: plain, kind: 'algebra_simplify', confidence: 0.6, explain: 'упрощение без общего множителя' };
  },
);

/* --- 9.6 Раскрытие скобок (карточки со знаками «+ / −») --- */

/**
 * Разобрать выражение с одним уровнем скобок:
 *   «2y-(3z-xy+x)»          -> { pre: terms(2y), inner: terms(3z, -xy, x) }
 *   «-(a+b)»                -> { pre: [], inner: terms(a, b) }
 *   «2y-(3z-xy+x)=( )»      -> то же (правая часть отбрасывается)
 */
function splitBrackets(src) {
  let s = String(src).replace(/\s+/g, '');
  // «Раскрой скобки: 2y-(3z-xy+x)=» — отрезаем словесную шапку от последнего
  // двоеточия (раньше «скобки:» оставалось и ломало разбор)
  const colon = Math.max(s.lastIndexOf(':'), s.lastIndexOf('：'));
  if (colon !== -1) s = s.slice(colon + 1);
  // правая часть после «=» (если это не «=» в конце) не нужна
  const eq = s.indexOf('=');
  if (eq > 0 && eq < s.length - 1) s = s.slice(0, eq);
  s = s.replace(/=$/, '');

  const open = s.indexOf('(');
  if (open === -1) return null;
  const close = s.lastIndexOf(')');
  if (close <= open) return null;

  const pre = s.slice(0, open).replace(/[-+]$/, '');
  const innerRaw = s.slice(open + 1, close);
  const signBefore = s.slice(0, open).endsWith('-') ? -1 : 1;

  const preTerms = pre ? parseTerms(pre) : [];
  const innerTerms = parseTerms(innerRaw);
  if (preTerms === null || innerTerms === null) return null;
  if (!innerTerms.length) return null;
  return { pre: preTerms, inner: innerTerms, signBefore };
}

/** Умножить члены на множитель-одночлен */
function multiplyTerms(terms, factorSign, factorVars = '', factorCoef = 1) {
  return terms.map((t) => {
    if (!factorVars) return { ...t, sign: t.sign * factorSign, coef: t.coef * factorCoef };
    // умножаем на одночлен: коэффициент перемножаем, буквы объединяем
    const vars = [...`${t.vars}${factorVars}`].sort().join('');
    return { sign: t.sign * factorSign, coef: t.coef * factorCoef, vars };
  });
}

/** Привести подобные члены */
function combineTerms(terms) {
  const map = new Map();
  const order = [];
  for (const t of terms) {
    if (!map.has(t.vars)) {
      map.set(t.vars, { ...t });
      order.push(t.vars);
    } else {
      const cur = map.get(t.vars);
      cur.coef += t.sign * t.coef;
      cur.sign = cur.coef < 0 ? -1 : 1;
      cur.coef = Math.abs(cur.coef);
    }
  }
  return order.map((v) => map.get(v)).filter((t) => t.coef !== 0);
}

rule(
  'algebra_expand',
  (t) =>
    /раскро|раскры|раскрыть/.test(t) ||
    (/[-+]\s*\(/.test(t.replace(/\s+/g, '')) && /[a-z]/i.test(t)),

  (t) => {
    const br = splitBrackets(t);
    if (!br) return null;
    const { pre, inner, signBefore } = br;

    // «2y - (3z - xy + x)»: умножаем содержимое скобок на -1 и добавляем префикс
    const expanded = [...pre, ...multiplyTerms(inner, signBefore)];
    const combined = combineTerms(expanded);

    // «до конца акции» — это не часть задания; в ответе даём только выражение
    const asString = (terms) => terms.map((x, i) => termToStr(x, i === 0)).join('');

    // 1) множитель перед скобкой: 2y·(3z−xy+x), 5(a+b), −(a−b)
    if (pre.length === 1 && signBefore === 1) {
      const f = pre[0];
      const distributed = multiplyTerms(inner, f.sign, f.vars, f.coef);
      const answer = combineTerms(distributed);
      return {
        answer: asString(answer),
        alt: [asString(answer).replace(/\s+/g, '')],
        kind: 'algebra_expand',
        confidence: 0.82,
        explain: 'раскрыли скобки и умножили на одночлен',
      };
    }

    return {
      answer: asString(combined),
      alt: [asString(combined).replace(/\s+/g, '')],
      kind: 'algebra_expand',
      confidence: 0.9,
      explain: 'раскрыли скобки, знаки внутри поменялись',
    };
  },
);

/** Беззнаковый ответ: «2y - 3z + xy - x» -> «2y3zxyx» (для сверки со знаками) */
function signFree(text) {
  return norm(text).replace(/[^0-9a-zа-я]/g, '');
}

/**
 * Разобрать ответ «раскрой скобки» в последовательность знаков и слагаемых.
 * «2y - 3z + xy - x» -> [{ sign: 1, body: '2y' }, { sign: -1, body: '3z' }, ...]
 */
function parseAnswerTerms(text) {
  const s = norm(text).replace(/\s+/g, '');
  const parts = s.match(/[+-]?[^+-]+/g);
  if (!parts) return [];
  return parts
    .map((raw) => {
      const sign = raw.startsWith('-') ? -1 : 1;
      const body = raw.replace(/^[+-]/, '').replace(/[=()]/g, '');
      return body ? { sign, body } : null;
    })
    .filter(Boolean);
}

/* --- 10. Арифметика / сравнение (в т.ч. дроби) --- */
rule('arithmetic', (t) => /[\d]/.test(t), (t) => {
  // Сравнение: "что больше 2/3 или 3/5", "сравни 3/4 и 5/8"
  const cmp = /(?:что\s+больше|что\s+меньше|сравни[а-я]*)\s*:?\s*([\d.,/\s]+?)\s*(?:или|и)\s*([\d.,/]+)/.exec(t);
  if (cmp) {
    try {
      const a = parseNumberish(cmp[1].trim());
      const b = parseNumberish(cmp[2].trim());
      const c = a.cmp(b);
      if (c === 0) return { answer: 'равны', alt: ['=', 'одинаково'], kind: 'compare', confidence: 0.9 };
      return { answer: (c > 0 ? cmp[1] : cmp[2]).trim(), kind: 'compare', confidence: 0.85, explain: 'сравнение' };
    } catch {
      /* идём дальше */
    }
  }

  // Оставляем только «математические» символы
  const clean = t
    .replace(/[^0-9+\-*/:^().,=<>≤≥\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:]+/, '')
    .replace(/^[+\-*/:^=<>≤≥\s]+/, '')
    .replace(/[+\-*/:^=<>≤≥\s]+$/, '')
    .trim();

  // Ищем самый длинный кусок, который корректно вычисляется
  const spans = clean.match(/[0-9().+\-*/:^=<>≤≥,\s]*[0-9)][0-9().+\-*/:^=<>≤≥,\s]*/g) || [];
  const pieces = [];
  for (const span of spans) {
    // режем по «двойным пробелам» и по запятым-разделителям (2, 4, 8)
    for (const piece of span.split(/\s{2,}/)) {
      const p = piece.trim();
      if (p && /\d/.test(p) && /[+\-*/:^=<>≤≥]/.test(p)) pieces.push(p);
    }
  }
  pieces.sort((a, b) => b.length - a.length);

  for (const piece of pieces) {
    try {
      const res = checkComparison(piece);
      if (res.ok) {
        return {
          answer: fmt(res.left),
          alt: [res.left.toString(), fmt(res.left).replace('.', ',')],
          kind: 'arithmetic',
          confidence: 0.9,
          explain: piece,
        };
      }
      if (/[=<>≤≥]/.test(piece)) {
        return { answer: 'неверно', alt: ['нет', 'ложь'], kind: 'check', confidence: 0.8, explain: piece };
      }
    } catch {
      /* кусок не подошёл */
    }
  }

  // Отдельно: «верно ли, что 5 + 5 = 11»
  const eqm = /=/.exec(clean);
  if (eqm) {
    try {
      const res = checkComparison(clean);
      return res.ok
        ? { answer: fmt(res.left), kind: 'arithmetic', confidence: 0.75, explain: clean }
        : { answer: 'неверно', alt: ['нет', 'ложь'], kind: 'check', confidence: 0.75, explain: clean };
    } catch {
      /* нет */
    }
  }

  // Последнее средство: в задании ровно одно число
  const all = clean.match(/-?\d+(?:[.,]\d+)?/g) || [];
  if (all.length === 1) {
    return { answer: all[0].replace(',', '.'), kind: 'number', confidence: 0.35 };
  }
  return null;
});

/* --- 11. Последовательности --- */
rule('sequence', (t) => /(продолжи|закономерн|последовательн|следующ[а-я]+ число)/.test(t), (t) => {
  const raw = (t.match(/-?\d+(?:[.,]\d+)?(?:\s*,\s*-?\d+(?:[.,]\d+)?){2,}/) || [])[0];
  if (!raw) return null;
  const seq = raw.split(/\s*,\s*/).map((x) => Q.parse(x));
  if (seq.length < 3) return null;
  const diffs = seq.slice(1).map((v, i) => v.sub(seq[i]));
  const sameDiff = diffs.every((d) => d.eq(diffs[0]));
  if (sameDiff) return { answer: fmt(seq[seq.length - 1].add(diffs[0])), kind: 'sequence', confidence: 0.9, explain: `шаг ${diffs[0]}` };
  const ratios = seq.slice(1).map((v, i) => (seq[i].isZero() ? null : v.div(seq[i])));
  if (ratios[0] && ratios.every((r) => r && r.eq(ratios[0]))) {
    return { answer: fmt(seq[seq.length - 1].mul(ratios[0])), kind: 'sequence', confidence: 0.85, explain: `×${ratios[0]}` };
  }
  return null;
});

/* ------------------------------------------------------------------ */
/* Публичное API                                                       */
/* ------------------------------------------------------------------ */

/* --- Предметы: информатика, русский, английский --- */
// Регистрируем после математики: если текст явно про другой предмет,
// математические правила всё равно не сработают (нет подходящих чисел/слов).
registerInformatics(rule);
registerRussian(rule);
registerEnglish(rule);

/**
 * Решить задание по тексту.
 * @param {string} text — условие карточки
 * @returns {{answer:string, alt:string[], kind:string, confidence:number, explain?:string}|null}
 */
function solve(text) {
  const t = norm(text);
  if (!t) return null;

  // Признаки «не математического» задания: тогда предметные правила идут первыми.
  const subjectSignal =
    /счислени|систем[аы]\s+счислени|байт|бит|мб|кб|гб|мощность\s+алфавита|логик|истина|ложь|алгоритм/.test(t) ||
    /слог|букв|звук|часть\s+речи|пишется|ударени|перенос|мягк\w+\s+знак|падеж|склонени|спряжени|орфограмм|корень|приставк|суффикс/.test(t);
  const english = isEnglishTask(t) && /[a-z]{3,}/.test(t);

  const SUBJECT = new Set([
    'num_base', 'info_units', 'transfer_time', 'logic', 'algo_trace', 'bits_power',
    'ru_count', 'ru_stress', 'ru_sounds_cmp', 'ru_pos', 'ru_orthogram_choice',
    'ru_soft_sign', 'ru_hyphen', 'ru_ne_glagol',
  ]);

  const priority = (r) => {
    if (r.name === 'arithmetic') return 100;          // слабое правило — всегда последним
    if (english && r.name.startsWith('en_')) return 0;
    if (subjectSignal && (SUBJECT.has(r.name) || r.name.startsWith('ru_'))) return 0;
    return 10;
  };

  const order = [...rules]
    .map((r, i) => ({ r, i }))
    .sort((a, b) => priority(a.r) - priority(b.r) || a.i - b.i)
    .map((x) => x.r);

  for (const r of order) {
    let hit = false;
    try {
      hit = r.test(t);
    } catch {
      hit = false;
    }
    if (!hit) continue;
    try {
      const res = r.run(t);
      if (res && res.answer != null) {
        return { alt: [], ...res, rule: r.name };
      }
    } catch {
      /* правило не подошло — идём дальше */
    }
  }
  return null;
}

/**
 * Выбрать правильный вариант из списка (тесты с кнопками).
 * Сравнивает варианты с уже полученным ответом либо ищет вариант,
 * который делает условие верным.
 */
function pickOption(answerObj, options) {
  if (!options?.length) return -1;
  const opts = options.map((o) => String(o).trim());

  /** первое число в строке: «60 км/ч» -> 60, «1,5 кг» -> 1.5 */
  const firstNumber = (s) => {
    const m = /-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?/.exec(String(s).replace(/\u00a0/g, ' '));
    if (!m) return null;
    try {
      return Q.parse(m[0].replace(/\s+/g, ''));
    } catch {
      return null;
    }
  };

  if (!answerObj) return -1;

  // 0) точное совпадение с сохранением регистра — важно для ударений («звонИт»)
  for (let i = 0; i < opts.length; i++) {
    if (String(opts[i]).replace(/\s+/g, '') === String(answerObj.answer).replace(/\s+/g, '')) return i;
  }

  // 1) точное совпадение (без учёта регистра, «ё» и пробелов)
  const want = [answerObj.answer, ...(answerObj.alt || [])].map((x) => norm(x));
  for (let i = 0; i < opts.length; i++) {
    if (want.includes(norm(opts[i]))) return i;
  }

  // 2) сравнение по числу: «60 км/ч» = «60», «1,5 кг» = «1,5»
  const answerNum = firstNumber(answerObj.answer);
  if (answerNum) {
    for (let i = 0; i < opts.length; i++) {
      const candidate = firstNumber(opts[i]);
      if (candidate && candidate.eq(answerNum)) return i;
    }
  }

  // 3) ударение: «звонИт» = «звонит» (регистр букв — это и есть ответ)
  const plain = (s) => norm(s).replace(/\s+/g, '');
  const target = plain(answerObj.answer);
  if (target) {
    for (let i = 0; i < opts.length; i++) {
      if (plain(opts[i]) === target) return i;
    }
  }

  // 4) нечёткое: «да»/«верно»/«делится», «неверно»/«нет»
  let fuzzy = -1;
  for (let i = 0; i < opts.length; i++) {
    const n = norm(opts[i]);
    if (!n) continue;
    if (want.some((w) => w && w.length > 1 && (n.startsWith(w) || w.startsWith(n)))) {
      if (fuzzy === -1) fuzzy = i;
    }
  }
  return fuzzy;
}

/** Проверить, является ли строка «выражением со сравнением», и вернуть валидность */
function verify(text) {
  try {
    const t = norm(text);
    if (!t) return null;
    return checkComparison(t);
  } catch {
    return null;
  }
}
const RULES = rules;

window.__SOLVER__ = {
  Q, solve, pickOption, verify, norm, fmt, evaluate,
  toBase, fromBase, syllables, lettersSounds, partOfSpeech, orthogramFlags,
  stressOf, hyphenations, numberToWords, ordinalNumber, pluralize,
};
})();
