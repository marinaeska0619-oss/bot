import test from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/core/solver.js';
import { toBase, fromBase } from '../src/core/subjects/informatics.js';
import { syllables, lettersSounds, partOfSpeech, stressOf, hyphenations } from '../src/core/subjects/russian.js';
import { numberToWords, ordinalNumber, pluralize, thirdPerson } from '../src/core/subjects/english.js';

const ans = (t) => solve(t)?.answer ?? null;

/* ---------------------------- информатика ---------------------------- */

test('системы счисления', () => {
  assert.equal(toBase(11n, 2), '1011');
  assert.equal(fromBase('1011', 2), 11n);
  assert.equal(ans('Переведи 1011 из двоичной в десятичную'), '11');
  assert.equal(ans('Переведи 25 из десятичной в двоичную'), '11001');
  assert.equal(ans('Переведи 255 из десятичной в шестнадцатеричную'), 'FF');
  assert.equal(ans('Переведи 77 из восьмеричной в десятичную'), '63');
  assert.equal(ans('Переведи 100 из десятичной в двоичную'), '1100100');
});

test('единицы информации', () => {
  assert.equal(ans('Сколько байт в 2 Кбайтах'), '2048');
  assert.equal(ans('Сколько бит в 1 байте'), '8');
  assert.equal(ans('Сколько Кбайт в 4096 байтах'), '4');
});

test('логика', () => {
  assert.equal(ans('Вычисли: 1 и 0'), '0');
  assert.equal(ans('Вычисли: 1 или 0'), '1');
  assert.equal(ans('Вычисли значение: истина и ложь'), '0');
});

test('алгоритм', () => {
  assert.equal(ans('x = 5; x = x + 3; x = x * 2; чему равен x?'), '16');
});

/* ------------------------------ русский ------------------------------ */

test('русский: слоги, буквы, звуки', () => {
  assert.equal(syllables('молоко').length, 3);
  assert.equal(syllables('яма').length, 2);
  assert.deepEqual(lettersSounds('яма'), { letters: 3, sounds: 4 });
  assert.equal(ans('Сколько слогов в слове «молоко»'), '3');
  assert.equal(ans('Сколько звуков в слове «яма»'), '4');
  assert.equal(ans('Сколько букв в слове «молоко»'), '6');
});

test('русский: части речи', () => {
  assert.equal(partOfSpeech('бежит'), 'глагол');
  assert.equal(partOfSpeech('красивый'), 'прилагательное');
  assert.equal(partOfSpeech('на'), 'предлог');
  assert.equal(ans('Какая часть речи слово «красивая»'), 'прилагательное');
});

test('русский: ударение', () => {
  assert.equal(stressOf('звонит'), 'звонИт');
  assert.equal(ans('Поставь ударение в слове «звонит»'), 'звонИт');
  assert.equal(ans('Поставь ударение: торты'), 'тОрты');
});

test('русский: орфограммы и перенос', () => {
  assert.ok(hyphenations('молоко').length >= 1);
  assert.ok(hyphenations('молоко').every((v) => !/^-|-$/.test(v)));
  const r = ans('В каком слове пишется жи: жираф, чашка, чудо');
  assert.equal(r, 'жираф');
});

test('русский: мягкий знак', () => {
  const r = ans('Выбери слово, где нужен мягкий знак после шипящего: ночь, мяч, плащ');
  assert.equal(r, 'ночь');
});

/* ----------------------------- английский ---------------------------- */

test('english: неправильные глаголы', () => {
  assert.equal(ans('Вторая форма глагола go'), 'went');
  assert.equal(ans('Третья форма глагола write'), 'written');
  assert.equal(ans('Вторая форма глагола see'), 'saw');
});

test('english: степени сравнения', () => {
  assert.equal(ans('Сравнительная степень прилагательного big'), 'bigger');
  assert.equal(ans('Превосходная степень слова good'), 'the best');
});

test('english: артикли, множественное число, глаголы', () => {
  assert.equal(ans('Вставь a или an: apple'), 'an apple');
  assert.equal(ans('Вставь a или an: book'), 'a book');
  assert.equal(pluralize('box'), 'boxes');
  assert.equal(pluralize('child'), 'children');
  assert.equal(pluralize('city'), 'cities');
  assert.equal(ans('Напиши множественное число: box'), 'boxes');
  assert.equal(thirdPerson('go'), 'goes');
  assert.equal(thirdPerson('study'), 'studies');
  assert.equal(ans('Поставь глагол в третье лицо: he (go)'), 'goes');
  assert.equal(ans('Раскрой скобки: She (read) a book now'), 'is reading');
});

test('english: перевод и числа', () => {
  assert.equal(ans('Переведи на английский: книга'), 'book');
  assert.equal(ans('Переведи на русский: water'), 'вода');
  assert.equal(numberToWords(42), 'forty-two');
  assert.equal(numberToWords(115), 'one hundred fifteen');
  assert.equal(ordinalNumber(3), 'third');
  assert.equal(ordinalNumber(21), 'twenty-first');
});

/* ----------------------- математика не сломалась --------------------- */

test('математика по-прежнему работает', () => {
  assert.equal(ans('12 + 8'), '20');
  assert.equal(ans('Реши уравнение: 3x + 5 = 20'), '5');
  assert.equal(ans('Найди 20% от 150'), '30');
  assert.equal(ans('Переведи 3 м в сантиметры'), '300');
  assert.equal(ans('Машина проехала 180 км за 3 часа. Найди скорость'), '60');
});
