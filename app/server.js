#!/usr/bin/env node
/**
 * Локальное приложение «Помощник Учи.ру» (та же логика, что в юзерскрипте).
 *
 * Запускается двойным кликом (через exe-лаунчер) или `node app/server.js`.
 * Открывает http://127.0.0.1:PORT — там панель, песочница и справка.
 *
 * Без зависимостей: только стандартная библиотека Node.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { buildZip } from '../tools/zip.mjs';
import { exec } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const PORT = Number(process.env.PORT || 4173);
// 0.0.0.0 — чтобы приложение было видно в браузере и превью-окружении.
// Если хотите ограничить доступ только этим компьютером: HOST=127.0.0.1
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.user.js': 'text/javascript; charset=utf-8',
};

/* --------------------------- мини-API решателя --------------------------- */

async function loadSolver() {
  // dist/core.js — это IIFE, который вешает window.__SOLVER__; в Node подменим window
  const code = await readFile(join(ROOT, 'dist', 'core.js'), 'utf8');
  const sandbox = { window: {} };
  // eslint-disable-next-line no-new-func
  new Function('window', code)(sandbox.window);
  return sandbox.window.__SOLVER__;
}

async function apiSolve(body) {
  const { text, options } = body || {};
  if (typeof text !== 'string' || !text.trim()) {
    return { error: 'Пустой текст задания' };
  }
  const Solver = await loadSolver();
  const solved = Solver.solve(text);
  if (!solved) {
    return { ok: false, reason: 'Правило не найдено — попробуйте переформулировать или добавьте своё правило' };
  }
  let optionIndex = -1;
  if (Array.isArray(options) && options.length) {
    optionIndex = Solver.pickOption(solved, options);
  }
  return { ok: true, ...solved, optionIndex };
}

/* ------------------------------ ZIP-архив ------------------------------- */
/** Собирает zip из папки extension (без зависимостей): отдаём расширение одной кнопкой. */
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

async function serveExtensionZip(res) {
  const entries = [];
  for (const name of EXT_FILES) {
    const full = join(ROOT, 'extension', name);
    if (!existsSync(full)) continue;
    // без вложенной папки: manifest.json должен быть в корне архива
    entries.push({ name, data: await readFile(full) });
  }
  const zip = buildZip(entries);
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="uchi-bot-extension.zip"',
    'Content-Length': zip.length,
    'Cache-Control': 'no-store',
  });
  res.end(zip);
}

/* ------------------------------- статика ------------------------------- */

function resolveStatic(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/' || p === '') return join(here, 'index.html');
  if (p === '/app' || p === '/app/') return join(here, 'index.html');
  if (p === '/extension' || p === '/extension/') return join(here, 'index.html');
  if (p.startsWith('/app/')) p = p.slice(4);
  // «красивые» адреса каталогов: /demo/ -> /demo/index.html
  if (p.endsWith('/')) p += 'index.html';
  const safe = normalize(p).replace(/^(\.\.[/\\])+/, '');
  const full = join(ROOT, safe);
  if (!full.startsWith(ROOT)) return null;
  return full;
}

async function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) reject(new Error('Слишком большой запрос'));
    });
    req.on('end', () => {
      try {
        resolvePromise(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Некорректный JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const send = (code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type',
    });
    res.end(body);
  };

  try {
    if (req.method === 'OPTIONS') return send(204, '');

    if (req.url.startsWith('/api/solve')) {
      if (req.method !== 'POST') return send(405, JSON.stringify({ error: 'Только POST' }));
      const body = await readBody(req);
      const result = await apiSolve(body);
      return send(200, JSON.stringify(result));
    }

    // Архив можно отдать двумя путями: динамически из extension/ и как
    // готовый файл из download/ (он же лежит в репозитории).
    if (req.url.startsWith('/download/extension') || req.url.startsWith('/download.zip')) {
      return serveExtensionZip(res);
    }

    if (req.url.startsWith('/download/') && req.url.endsWith('.zip')) {
      const zipPath = join(ROOT, 'download', 'uchi-bot-extension.zip');
      if (existsSync(zipPath)) {
        const data = await readFile(zipPath);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="uchi-bot-extension.zip"',
          'Content-Length': data.length,
          'Cache-Control': 'no-store',
        });
        return res.end(data);
      }
    }

    if (req.url.startsWith('/api/health')) {
      return send(200, JSON.stringify({ ok: true, version: 2 }));
    }

    const file = resolveStatic(req.url);
    if (!file) return send(403, 'Forbidden', 'text/plain; charset=utf-8');
    if (!existsSync(file) || !(await stat(file)).isFile()) {
      // аккуратная 404 вместо листинга каталога
      return send(404, '<h1>404</h1><p>Страница не найдена. <a href="/">На главную</a></p>', 'text/html; charset=utf-8');
    }
    const ext = extname(file).toLowerCase();
    const mime = file.endsWith('.user.js') ? MIME['.user.js'] : MIME[ext] || 'application/octet-stream';
    const data = await readFile(file);
    send(200, data, mime);
  } catch (err) {
    send(500, JSON.stringify({ error: String(err.message || err) }));
  }
});

function openBrowser(url) {
  if (process.env.NO_OPEN === '1') return;
  const cmd =
    process.platform === 'win32' ? `start "" "${url}"`
      : process.platform === 'darwin' ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

server.listen(PORT, HOST, () => {
  const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/`;
  console.log('');
  console.log('  ┌─────────────────────────────────────────────┐');
  console.log('  │   Помощник Учи.ру — локальное приложение     │');
  console.log('  └─────────────────────────────────────────────┘');
  console.log('');
  console.log(`  Открыто:  ${url}`);
  const lan = Object.values(networkInterfaces()).flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal);
  if (lan) console.log(`  В сети:   http://${lan.address}:${PORT}/`);
  console.log('');
  console.log('  Закройте это окно, чтобы остановить приложение.');
  console.log('');
  openBrowser(url);
});

process.on('SIGINT', () => {
  console.log('\n  Остановлено.');
  server.close(() => process.exit(0));
});
