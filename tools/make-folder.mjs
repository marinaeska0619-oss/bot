/**
 * Собирает готовую папку расширения рядом с проектом:
 *   public/uchi-bot-extension/  ← именно её выбирают в chrome://extensions
 *
 * Зачем: zip на Windows иногда распаковывается «папка в папке», и Chrome
 * пишет «Файл манифеста отсутствует». Готовая папка исключает эту ошибку.
 */
import { mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'extension');
const out = join(root, 'public', 'uchi-bot-extension');

const FILES = [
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

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'icons'), { recursive: true });

let copied = 0;
for (const name of FILES) {
  const from = join(src, name);
  if (!existsSync(from)) {
    console.warn(`  пропуск (нет файла): extension/${name}`);
    continue;
  }
  copyFileSync(from, join(out, name));
  copied++;
}

console.log(`✔ public/uchi-bot-extension/ — ${copied} файлов, manifest.json в корне`);
if (!existsSync(join(out, 'manifest.json'))) {
  console.error('  ОШИБКА: manifest.json не скопирован');
  process.exit(1);
}
