import test from 'node:test';
import assert from 'node:assert/strict';
import { Q } from '../src/core/rational.js';
import { evaluate, checkComparison } from '../src/core/expr.js';
import { solve, pickOption, norm } from '../src/core/solver.js';

const ans = (t) => solve(t)?.answer ?? null;

test('рациональные числа', () => {
  assert.equal(Q.parse('1,5').toString(), '1.5');
  assert.equal(Q.parse('3/4').add(Q.parse('1/4')).toString(), '1');
  assert.equal(Q.parse('2/3').mul(Q.parse('3/2')).toString(), '1');
  assert.equal(Q.parse('-4/6').toString(), '-2/3');
  assert.equal(Q.parse('0.25').toString(), '0.25');
  assert.equal(Q.parse('1/3').toString(), '1/3');
  assert.ok(Q.parse('2/3').cmp(Q.parse('3/5')) > 0);
});

test('разбор выражений', () => {
  assert.equal(evaluate('2+3*4').toString(), '14');
  assert.equal(evaluate('(2+3)*4').toString(), '20');
  assert.equal(evaluate('1/2 + 1/3').toString(), '5/6');
  assert.equal(evaluate('2^10').toString(), '1024');
  assert.equal(evaluate('-2 + 5').toString(), '3');
  assert.equal(evaluate('1,5*4').toString(), '6');
  assert.equal(evaluate('3 : 4').toString(), '0.75');
  assert.equal(evaluate('2(3+4)').toString(), '14');
});

test('сравнения', () => {
  assert.equal(checkComparison('5+5=10').ok, true);
  assert.equal(checkComparison('5+5=11').ok, false);
  assert.equal(checkComparison('3/4>1/2').ok, true);
  assert.equal(checkComparison('2/3≤0.7').ok, true);
});

test('уравнения', () => {
  assert.equal(ans('Реши уравнение: 3x + 5 = 20'), '5');
  assert.equal(ans('x - 7 = 12'), '19');
  assert.equal(ans('2x = 9'), '4.5');
  assert.equal(ans('5x + 2x = 21'), '3');
  assert.equal(ans('x/2 + 3 = 8'), '10');
  assert.equal(ans('12 - 2x = 4'), '4');
});

test('арифметика и дроби', () => {
  assert.equal(ans('12 + 8'), '20');
  assert.equal(ans('Вычисли: 45 : 9 + 3'), '8');
  assert.equal(ans('1/2 + 1/4'), '0.75');
  assert.equal(ans('7 * 8'), '56');
});

test('проценты', () => {
  assert.equal(ans('Найди 20% от 150'), '30');
  assert.equal(ans('Сколько процентов составляет 30 от 150'), '20%');
  assert.equal(ans('Увеличь 200 на 15%'), '230');
});

test('единицы', () => {
  assert.match(ans('Переведи 3 м в см') ?? '', /300/);
  assert.match(ans('Вырази 2 кг в г') ?? '', /2000/);
});

test('НОД/НОК и делимость', () => {
  assert.equal(ans('Найди НОД 12 и 18'), '6');
  assert.equal(ans('Найди НОК 4 и 6'), '12');
  assert.equal(ans('Делится ли 91 на 7'), 'да');
  assert.equal(ans('Простое ли число 17'), 'да');
  assert.equal(ans('Сколько делителей у числа 12'), '6');
});

test('задачи', () => {
  assert.equal(ans('Машина проехала 180 км за 3 часа. Найди скорость'), '60');
  assert.equal(ans('Периметр прямоугольника со сторонами 4 и 6'), '20');
  assert.equal(ans('Площадь прямоугольника со сторонами 4 и 6'), '24');
  assert.equal(ans('Площадь квадрата со стороной 5'), '25');
});

test('закономерности', () => {
  assert.equal(ans('Продолжи последовательность 2, 4, 8, 16'), '32');
  assert.equal(ans('Продолжи последовательность 5, 10, 15, 20'), '25');
});

test('проверка равенства', () => {
  assert.equal(ans('Верно ли, что 5 + 5 = 11'), 'неверно');
});

test('выбор варианта', () => {
  const s = solve('12 + 8');
  const opts = ['19', '20', '21', '22'];
  assert.equal(pickOption(s, opts), 1);
  assert.equal(pickOption({ answer: '1.5', alt: [] }, ['0,5', '1,5', '2,5']), 1);
  assert.equal(pickOption({ answer: '420', alt: [] }, ['410', '420']), 1);
});

test('неизвестное задание не выдумывает ответ', () => {
  const r = solve('Прочитай текст и расскажи, о чём он');
  assert.ok(r === null || r.confidence < 0.5);
});
