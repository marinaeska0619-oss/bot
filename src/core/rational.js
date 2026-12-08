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

export class Q {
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

export const q = (v) => Q.from(v);
