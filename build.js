/**
 * Сборка:
 *  - dist/core.js          — ядро (рациональная арифметика + решатель), ставит window.__SOLVER__
 *  - dist/panel.js         — интерфейс-панель (без заголовка userscript)
 *  - dist/uchi-bot.user.js — готовый userscript (для Tampermonkey)
 *  - demo/index.html использует dist/core.js + dist/panel.js
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildZip } from './tools/zip.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');

const CORE = [
  'src/core/rational.js',
  'src/core/expr.js',
  'src/core/subjects/informatics.js',
  'src/core/subjects/russian.js',
  'src/core/subjects/english.js',
  'src/core/solver.js',
];
const UI = 'src/userscript.js';

function stripModuleSyntax(src) {
  return src
    .replace(/^\s*import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '')
    .replace(/^\s*export\s+(const|let|var|function|class)\b/gm, '$1')
    .replace(/^\s*export\s+default\s+/gm, '');
}

const pkg = JSON.parse(read('package.json'));
const banner = `/* Сгенерировано ${new Date().toISOString().slice(0, 10)} — правьте src/ и запускайте npm run build */`;

const coreSrc = CORE.map((f) => `/* ==== ${f} ==== */\n${stripModuleSyntax(read(f))}`).join('\n');
const api = [
  'window.__SOLVER__ = {',
  '  Q, solve, pickOption, verify, norm, fmt, evaluate,',
  '  toBase, fromBase, syllables, lettersSounds, partOfSpeech, orthogramFlags,',
  '  stressOf, hyphenations, numberToWords, ordinalNumber, pluralize,',
  '};',
  '',
].join('\n');
const coreOut = `${banner}\n(function () {\n'use strict';\n${coreSrc}\n${api}})();\n`;

const uiSrc = read(UI);
const uiBody = uiSrc.replace(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\n?/, '');

const panelOut = `${banner}\n(function () {\n'use strict';\n${uiBody.trim()}\n})();\n`;

const meta = [
  '// ==UserScript==',
  '// @name         Учи.ру — адаптивный решатель карточек',
  '// @namespace    https://arena.ai/uchi-bot',
  `// @version      ${pkg.version}`,
  '// @description  Читает карточки на Учи.ру, решает (математика, дроби, уравнения, проценты, задачи) и отмечает ответ. Есть безопасный режим, подсказки и статистика.',
  '// @author       you',
  '// @homepageURL  https://github.com/marinaeska0619-oss/bot',
  '// @match        *://uchi.ru/*',
  '// @match        *://*.uchi.ru/*',
  '// @run-at       document-idle',
  '// @grant        none',
  '// @noframes',
  '// ==/UserScript==',
].join('\n');

const userscriptOut = `${meta}\n${banner}\n(function () {\n'use strict';\n${coreSrc}\n${api}\n${uiBody}\n})();\n`;

// frames.js — лёгкий модуль для вложенных фреймов (без панели и без решателя):
// он только находит задание в своём документе и сообщает о нём верхнему,
// а по команде кликает вариант / вводит текст.
const framesOut = `${banner}\n/* Помощник Учи.ру — модуль для вложенных фреймов */\n${read('src/frames.js')}\n`;

// content.js расширения = ядро + панель в одном файле (без заголовка userscript)
const contentOut = `${banner}\n/* Помощник Учи.ру — content script расширения */\n(function () {\n'use strict';\n${coreSrc}\n${api}\n${uiBody}\n})();\n`;

mkdirSync(join(root, 'dist'), { recursive: true });
mkdirSync(join(root, 'extension'), { recursive: true });
writeFileSync(join(root, 'dist/core.js'), coreOut, 'utf8');
writeFileSync(join(root, 'dist/panel.js'), panelOut, 'utf8');
writeFileSync(join(root, 'dist/uchi-bot.user.js'), userscriptOut, 'utf8');
writeFileSync(join(root, 'extension/content.js'), contentOut, 'utf8');
writeFileSync(join(root, 'extension/frames.js'), framesOut, 'utf8');

const outputs = [
  ['dist/core.js', coreOut],
  ['dist/panel.js', panelOut],
  ['dist/uchi-bot.user.js', userscriptOut],
  ['extension/content.js', contentOut],
  ['extension/frames.js', framesOut],
];
// готовый zip расширения кладём в репозиторий: его можно скачать без сервера
const EXT_FILES = [
  'manifest.json',
  'content.js',
  'frames.js',
  'background.js',
  'popup.html',
  'popup.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
  'README.md',
  'КУДА-ВЫБРАТЬ-ПАПКУ.txt',
];
// ВАЖНО: manifest.json лежит в КОРНЕ архива (без вложенной папки).
// Иначе Chrome после распаковки видит папку uchi-bot-extension/, и если выбрать
// родительскую папку — пишет «Файл манифеста отсутствует или недоступен».
const extEntries = EXT_FILES
  .map((name) => {
    try {
      return { name, data: readFileSync(join(root, 'extension', name)) };
    } catch {
      console.warn(`  пропуск (нет файла): extension/${name}`);
      return null;
    }
  })
  .filter(Boolean);

if (extEntries.length) {
  mkdirSync(join(root, 'download'), { recursive: true });
  const zip = buildZip(extEntries);
  writeFileSync(join(root, 'download', 'uchi-bot-extension.zip'), zip);
  outputs.push(['download/uchi-bot-extension.zip', zip]);
  // копия рядом с dist — удобно, если качают «папку dist»
  writeFileSync(join(root, 'dist', 'uchi-bot-extension.zip'), zip);
}


for (const [f, s] of outputs) {
  console.log(`✔ ${f.padEnd(24)} ${(s.length / 1024).toFixed(1)} КБ`);
}
