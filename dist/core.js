/* Сгенерировано 2026-12-08 — правьте src/ и запускайте npm run build */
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

/* ==== src/core/solver.js ==== */
/**
 * Решатель заданий начальной/средней школы (математика + часть русского).
 * Каждое правило получает нормализованный текст и возвращает
 * { answer, alt: [], kind, confidence, explain } либо null.
 */


/* ------------------------------------------------------------------ */
/* Нормализация                                                        */
/* ------------------------------------------------------------------ */
function norm(s) {
  return String(s || '')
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

/**
 * Решить задание по тексту.
 * @param {string} text — условие карточки
 * @returns {{answer:string, alt:string[], kind:string, confidence:number, explain?:string}|null}
 */
function solve(text) {
  const t = norm(text);
  if (!t) return null;
  for (const r of rules) {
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
  const want = [answerObj.answer, ...(answerObj.alt || [])].map((x) => norm(x));
  const answerNum = firstNumber(answerObj.answer);

  let fuzzy = -1;
  for (let i = 0; i < opts.length; i++) {
    const n = norm(opts[i]);
    if (want.includes(n)) return i;
    // «да/верно/делится» — синонимы
    if (fuzzy === -1 && n && want.some((w) => w && (n.startsWith(w) || w.startsWith(n)))) fuzzy = i;
    const candidate = firstNumber(opts[i]);
    if (answerNum && candidate && candidate.eq(answerNum)) return i;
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

window.__SOLVER__ = { Q, solve, pickOption, verify, norm, fmt, evaluate };
})();
