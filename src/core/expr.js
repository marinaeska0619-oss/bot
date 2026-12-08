/**
 * Парсер и вычислитель арифметических выражений.
 * Поддержка: + - * / : × ÷ ^ ( ), дроби "3/4", десятичные "1,5", скобки,
 * унарный минус, неявное умножение (2(3+4), 2x — но x не поддерживается).
 * Сравнения: "=", "==", "<", ">", "≤", "≥", "≤" и вербальные "больше/меньше".
 */
import { Q } from './rational.js';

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
export function evaluate(src) {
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
export function checkComparison(src) {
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

export { tokenize };
