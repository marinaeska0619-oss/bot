import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = (p) => join(root, 'extension', p);

const manifest = JSON.parse(readFileSync(ext('manifest.json'), 'utf8'));

test('манифест: обязательные поля', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.name && manifest.version);
  assert.ok(manifest.action?.default_popup, 'нужно окно расширения');
  assert.ok(manifest.icons?.['128'], 'нужна иконка 128');
});

test('манифест: контент-скрипт только на учи.ру', () => {
  const cs = manifest.content_scripts?.[0];
  assert.ok(cs, 'есть content_scripts');
  assert.deepEqual(cs.js, ['content.js']);
  assert.ok(cs.matches.every((m) => m.includes('uchi.ru')), 'matches ограничены uchi.ru');
  assert.ok(manifest.host_permissions.every((m) => m.includes('uchi.ru')));
});

test('все файлы из манифеста существуют', () => {
  const files = new Set();
  files.add(manifest.action.default_popup);
  files.add(manifest.background.service_worker);
  for (const cs of manifest.content_scripts) for (const f of cs.js) files.add(f);
  for (const p of Object.values(manifest.icons)) files.add(p);
  for (const p of Object.values(manifest.action.default_icon || {})) files.add(p);

  for (const f of files) {
    assert.ok(existsSync(ext(f)), `нет файла extension/${f}`);
  }
});

test('content.js содержит решатель и панель', () => {
  const code = readFileSync(ext('content.js'), 'utf8');
  assert.ok(code.includes('window.__SOLVER__'), 'ядро внутри');
  assert.ok(code.includes('uchi-bot-panel'), 'панель внутри');
  assert.ok(code.includes("name === 'num_base'") || code.includes('num_base'), 'информатика внутри');
  assert.ok(code.length > 50_000, 'собранный файл, а не заглушка');
});

test('zip расширения: manifest.json в корне', () => {
  const zipPath = join(root, 'download', 'uchi-bot-extension.zip');
  if (!existsSync(zipPath)) return; // zip собирается npm run build
  const buf = readFileSync(zipPath);
  // ищем имя первого файла в local file header (смещение 30)
  const nameLen = buf.readUInt16LE(26);
  const firstName = buf.subarray(30, 30 + nameLen).toString('utf8');
  assert.equal(firstName, 'manifest.json', 'без вложенной папки — иначе Chrome ругается на манифест');
});

test('background.js и popup.js синтаксически валидны', () => {
  for (const f of ['background.js', 'popup.js']) {
    const code = readFileSync(ext(f), 'utf8');
    assert.doesNotThrow(() => new Function(code), `${f} должен парситься`);
  }
});
