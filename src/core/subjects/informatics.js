/**
 * Правила по информатике: системы счисления, единицы информации,
 * логика, кодирование, скорость передачи данных, алгоритмы.
 */
import { Q } from '../rational.js';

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

export function toBase(n, base) {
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

export function fromBase(str, base) {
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

export function registerInformatics(rule) {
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

export const INFO_UNITS = BITS;
export { findBase, fromBase as parseInBase };
