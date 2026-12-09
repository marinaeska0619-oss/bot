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

test('фрейм: клик по формуле открывает клавиатуру и набирает ответ', async () => {
  const src = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div class="player">
        <div class="head">Вынеси минус за скобки</div>
        <div class="formula" id="f"><span class="mq-root-block">x−y=−(​)</span>
          <span class="mq-textarea"><textarea></textarea></span></div>
        <div id="kb"></div>
      </div></body></html>`,
    { url: 'https://uchi.ru/teens/tasking/player/start?work_task_id=1', runScripts: 'outside-only', pretendToBeVisual: true },
  );
  const w = dom.window;
  const timers = [];
  w.setInterval = (fn) => {
    timers.push(fn);
    return timers.length;
  };
  w.clearInterval = () => {};
  w.setTimeout = (fn) => { try { fn(); } catch { /* ignore */ } return 0; };
  w.Element.prototype.getBoundingClientRect = function () {
    if ((this.style || {}).display === 'none') return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
    return { width: 100, height: 24, top: 10, left: 0, right: 100, bottom: 34, x: 0, y: 10 };
  };

  // клавиатура учи.ру появляется только после клика по формуле
  let typed = '';
  const SYMS = ['+', '−', '·', 'a', 'b', 'x', 'y', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'OK'];
  w.document.getElementById('f').addEventListener('click', () => {
    const kb = w.document.getElementById('kb');
    if (kb.children.length) return;
    for (const s of SYMS) {
      const b = w.document.createElement('button');
      b.textContent = s;
      b.addEventListener('click', () => (typed += s));
      kb.appendChild(b);
    }
  });

  const posted = [];
  w.parent = { postMessage: (m) => posted.push(m) };
  w.eval(src);

  w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'uchi-bot:frame-config', cfg: { enabled: true } } }));
  timers[0]();
  const peek = posted.find((m) => m.type === 'uchi-bot:frame-peek');
  assert.ok(peek, 'фрейм прислал задание');
  assert.match(peek.taskText, /Вынеси минус за скобки/);
  assert.match(peek.taskText, /x−y/, 'формула попала в задание');
  assert.equal(peek.hasMathField, true, 'поле формулы найдено');

  // ответ обрабатывается асинхронно (ждём клавиатуру) — прокручиваем таймеры
  // в отдельной задаче, чтобы промисы успели разрешиться
  const before = timers.length;
  w.dispatchEvent(new w.MessageEvent('message', {
    data: { type: 'uchi-bot:frame-answer', answer: '-x + y', taskText: peek.taskText },
  }));
  for (let round = 0; round < 400; round++) {
    for (const fn of timers.slice(before)) { try { fn(); } catch { /* ignore */ } }
    await new Promise((r) => setTimeout(r, 1));
    if (typed.includes('OK')) break;
  }

  assert.match(typed, /x\+yOK$/, 'символы набраны и нажат OK');
  const done = posted.find((m) => m.type === 'uchi-bot:frame-answer-done');
  assert.ok(done && done.ok, 'фрейм отчитался об успешном вводе');
});

test('раскрытие скобок: 2y − (3z − xy + x)', async () => {
  const { solve } = await import('../src/core/solver.js');
  const t = 'до конца акции. $2yclass{-}(class{3z}class{-}class{xy}class{+}class{x})=$ 2y−(3z−xy+x)=';
  const r = solve(t);
  assert.ok(r, 'задание распознано');
  assert.equal(r.rule, 'algebra_expand');
  assert.equal(r.answer, '2y - 3z + xy - x');
  assert.equal(solve('Раскрой скобки: −(a + b)').answer, '-a - b');
  assert.equal(solve('Раскрой скобки: 5(a + b)').answer, '5a + 5b');
});

test('знаки для кружков вычисляются из условия', async () => {
  const src = readFileSync(join(root, 'extension', 'content.js'), 'utf8');
  assert.ok(src.includes('signsForSlots'), 'есть расчёт знаков');
  const { solve, parseAnswerTerms, signFree } = await import('../src/core/solver.js');
  const r = solve('2y-(3z-xy+x)=');
  const terms = parseAnswerTerms(r.answer);
  assert.deepEqual(terms.map((t) => t.sign), [1, -1, 1, -1], 'знаки 2y + , 3z − , xy + , x −');
  // беззнаковая последовательность сохраняет порядок слагаемых
  const bodies = terms.map((t) => t.body);
  let pos = 0;
  for (const b of bodies) {
    const at = signFree('2y-(3z-xy+x)=').indexOf(b, pos);
    assert.ok(at >= 0, `слагаемое ${b} найдено по порядку`);
    pos = at + b.length;
  }
});

test('фрейм находит кружки «+ / −» и умеет ставить знак', () => {
  const src = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  for (const needle of ['signSlots', 'setSign', 'readSigns', 'answerSigns']) {
    assert.ok(src.includes(needle), `в frames.js есть ${needle}`);
  }
});

test('раскрытие скобок и расстановка знаков', async () => {
  const { solve, parseAnswerTerms, signFree } = await import('../src/core/solver.js');
  const r = solve('до конца акции. $2yclass{-}(class{3z}class{-}class{xy}class{+}class{x})=$ 2y−(3z−xy+x)=');
  assert.ok(r && r.rule === 'algebra_expand', 'правило раскрытия скобок сработало');
  assert.equal(r.answer, '2y - 3z + xy - x');
  assert.equal(solve('Раскрой скобки: −(a + b)').answer, '-a - b');
  assert.equal(solve('Раскрой скобки: 5(a + b)').answer, '5a + 5b');

  const terms = parseAnswerTerms(r.answer);
  assert.deepEqual(terms.map((t) => t.sign), [1, -1, 1, -1], 'знаки: 2y +, 3z −, xy +, x −');

  let pos = 0;
  for (const b of terms.map((t) => t.body)) {
    const at = signFree('2y-(3z-xy+x)=').indexOf(b, pos);
    assert.ok(at >= 0, `слагаемое ${b} идёт по порядку`);
    pos = at + b.length;
  }

  const frames = readFileSync(join(root, 'extension', 'frames.js'), 'utf8');
  for (const needle of ['signSlots', 'setSign', 'readSigns', 'answerSigns']) {
    assert.ok(frames.includes(needle), `в frames.js есть ${needle}`);
  }
});
