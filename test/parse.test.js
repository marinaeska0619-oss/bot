import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

// после всех тестов выходим: у jsdom остаются живые таймеры
test.after(() => setTimeout(() => process.exit(0), 50).unref());

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const content = readFileSync(join(root, 'extension', 'content.js'), 'utf8');

/**
 * Поднимаем собранный content.js в jsdom с заданной вёрсткой страницы.
 * Учи.ру отдаёт нестандартные классы, поэтому вёрстка в тестах — «похожая,
 * но не такая», чтобы проверять эвристику, а не захардкоженные селекторы.
 */
function mount(html) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: 'https://uchi.ru/tasks/123',
    pretendToBeVisual: true,
    runScripts: 'outside-only', // window.eval должен выполняться в контексте страницы
  });
  const { window } = dom;
  window.__SOLVER__ = { solve: () => null, solveOptions: () => null };
  window.chrome = { runtime: { onMessage: { addListener() {} }, sendMessage() {} }, storage: undefined };
  window.chrome.storage = undefined;
  // элементы должны «быть видимыми»: jsdom не считает размеры, поэтому
  // getBoundingClientRect отдаём ненулевым для всего, что не display:none
  window.Element.prototype.getBoundingClientRect = function () {
    const hidden = this.style && this.style.display === 'none';
    return { x: 0, y: this.__y ?? 10, top: this.__y ?? 10, left: 0, right: 100, bottom: 40, width: 100, height: 30, hidden };
  };
  // гасим таймеры панели — в тестах они не нужны и держат процесс живым
  window.setInterval = () => 0;
  window.setTimeout = () => 0;
  window.requestAnimationFrame = () => 0;
  window.eval(content);
  return window;
}

const bot = (w) => w.__uchiBot;

test('номер задания не принимается за условие', () => {
  const w = mount(`
    <div class="app">
      <div class="head"><span class="counter">4</span></div>
      <div class="card"><p class="statement">Вычисли: 45 : 9 + 3</p></div>
      <div class="answers">
        <div class="card"><span>5</span></div>
        <div class="card"><span>8</span></div>
        <div class="card"><span>6</span></div>
      </div>
    </div>`);
  const task = bot(w).collectTaskText();
  assert.match(task, /45 : 9 \+ 3/, 'в задании должно быть условие, а не номер');
  assert.notEqual(task.trim(), '4');
  w.close();
});

test('варианты ответа находятся в карточках, кнопки управления — нет', () => {
  const w = mount(`
    <div class="task">
      <p>Сколько будет 2 + 2?</p>
      <div class="cards">
        <div class="card">3</div>
        <div class="card">4</div>
        <div class="card">5</div>
      </div>
      <button class="next">Дальше</button>
    </div>`);
  const texts = Array.from(bot(w).collectOptions(), (el) => el.textContent.trim());
  assert.deepEqual(texts, ['3', '4', '5']);
  w.close();
});

test('задание с полем ввода распознаётся, поле находится', () => {
  const w = mount(`
    <div class="exercise">
      <div class="exercise-text">Запиши ответ: 1011 в двоичной — это сколько в десятичной?</div>
      <input type="text" class="answer-field">
    </div>`);
  const task = bot(w).collectTaskText();
  assert.match(task, /1011/);
  assert.ok(bot(w).collectTaskText().length > 10);
  w.close();
});

test('пустая страница не даёт ложного задания', () => {
  const w = mount(`<div class="app"><button>Дальше</button><span>Задание 7</span></div>`);
  assert.equal(bot(w).looksLikeTask('4'), false);
  assert.equal(bot(w).looksLikeTask('Задание 4'), false);
  assert.equal(bot(w).looksLikeTask('Дальше'), false);
  assert.equal(bot(w).looksLikeTask('Вычисли 12 + 7'), true);
  w.close();
});

test('вёрстка с role=radio тоже даёт варианты', () => {
  const w = mount(`
    <div class="question">Выбери верное равенство: 7 · 8 = ?</div>
    <div class="row">
      <div role="radio">54</div>
      <div role="radio">56</div>
      <div role="radio">64</div>
    </div>`);
  const texts = Array.from(bot(w).collectOptions(), (el) => el.textContent.trim());
  assert.deepEqual(texts, ['54', '56', '64']);
  w.close();
});

test('задание внутри iframe тоже находится (и это видно в диагностике)', () => {
  const w = mount(`<div class="shell"><span class="counter">4</span><iframe id="f"></iframe></div>`);
  const frame = w.document.getElementById('f');
  frame.contentDocument.body.innerHTML = `
    <div class="exercise">
      <p>Сколько будет 7 · 8?</p>
      <div class="row"><div role="radio">54</div><div role="radio">56</div></div>
    </div>`;
  // jsdom не считает размеры у документов фреймов — патчим и там
  frame.contentWindow.Element.prototype.getBoundingClientRect = () => ({
    x: 0, y: 10, top: 10, left: 0, right: 100, bottom: 40, width: 100, height: 30,
  });

  const task = bot(w).collectTaskText();
  assert.match(task, /7 · 8/, 'условие должно прийти из iframe');
  assert.equal(bot(w).collectOptions().length, 2, 'варианты тоже из iframe');
  assert.match(bot(w).diagnostics(), /iframe: 1/);
  w.close();
});

test('фреймовый модуль собран и подключён в манифест', () => {
  const mf = JSON.parse(readFileSync(join(root, 'extension', 'manifest.json'), 'utf8'));
  const frames = mf.content_scripts.find((cs) => cs.js.includes('frames.js'));
  assert.ok(frames, 'frames.js есть в content_scripts');
  assert.equal(frames.all_frames, true, 'фреймовый скрипт грузится во все фреймы');
  const src = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  for (const needle of ['frame-peek', 'frame-answer', 'collectTaskText']) {
    assert.ok(src.includes(needle), `в frames.js есть ${needle}`);
  }
  assert.ok(content.includes('uchi-bot:frame-peek'), 'content.js принимает снимки из фреймов');
});

test('случайные классы (styled-components): условие всё равно находится', () => {
  const w = mount(`
    <div class="sc-bXhGvQ hYjKzL">
      <div class="sc-qweRtY"><span>4</span></div>
      <div class="sc-aLmnOp"><p class="sc-zzZzz">Найди значение выражения 96 : 8 - 4</p></div>
      <div class="sc-optBox">
        <div class="sc-opt">8</div>
        <div class="sc-opt">7</div>
      </div>
    </div>`);
  const task = bot(w).collectTaskText();
  assert.match(task, /96 : 8 - 4/);
  assert.notEqual(task.trim(), '4');
  w.close();
});

test('версия расширения видна в диагностике', () => {
  const w = mount(`<div class="task"><p>Сколько будет 3 · 4?</p><div class="row"><div>11</div><div>12</div></div></div>`);
  const diag = bot(w).diagnostics();
  assert.match(diag, /ВЕРСИЯ РАСШИРЕНИЯ:/);
  assert.match(diag, /ТЕКСТ ДОКУМЕНТОВ:/);
  assert.match(diag, /iframe: 0/);
  w.close();
});

test('MathQuill-разметка превращается в математику', async () => {
  const { norm, demathquill, solve } = await import('../src/core/solver.js');
  assert.equal(demathquill('$class{x-y}=-(class{ })$'), 'x-y=-( )');
  assert.match(norm('Вынеси минус за скобки $class{x-y}=-(class{ })$ x − y = − (  )'), /x - y = - \( \)/);
  const r = solve('Вынеси минус за скобки $class{x-y}=-(class{ })$ x − y = − (  )');
  assert.ok(r, 'задание распознано');
  assert.equal(r.rule, 'algebra_factor');
  assert.ok(r.alt.includes('y - x') || r.alt.includes('y-x'), 'вариант «y − x» в списке');
});

test('правило «вынеси минус за скобки»', async () => {
  const { solve } = await import('../src/core/solver.js');
  assert.equal(solve('Вынеси минус за скобки: −a − b').answer, '-(a + b)');
  assert.equal(solve('Вынеси общий множитель: 6a + 9b').answer, '3(2a + 3b)');
});

test('frames.js умеет MathQuill и виртуальную клавиатуру', () => {
  const src = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  for (const needle of ['mq-textarea', 'MathQuill', 'typeOnVirtualKeyboard', 'pressOk', 'writeAnswer']) {
    assert.ok(src.includes(needle), `в frames.js есть ${needle}`);
  }
});

test('заголовок + отдельная формула склеиваются, и задание решается', () => {
  const w = mount(`
    <div class="player">
      <div class="head">Вынеси минус за скобки</div>
      <div class="formula"><span class="mq-root-block">x−y=−(​)</span></div>
    </div>`);
  const task = bot(w).collectTaskText();
  assert.match(task, /Вынеси минус за скобки/);
  assert.match(task, /x−y/, 'формула должна попасть в задание');
  const solved = bot(w).solve();
  assert.ok(solved, 'задание должно решиться');
  assert.equal(solved.rule, 'algebra_factor');
  w.close();
});

test('фреймовый модуль сообщает про MathQuill и клавиатуру', () => {
  const src = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  for (const needle of ['hasMathField', 'keyboardContainers', 'formulaText', 'mq-root-block']) {
    assert.ok(src.includes(needle), `в frames.js есть ${needle}`);
  }
});
