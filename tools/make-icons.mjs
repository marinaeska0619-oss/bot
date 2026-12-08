/**
 * Генератор иконок расширения (PNG без зависимостей).
 * Рисует зелёный скруглённый квадрат с белой галочкой.
 *
 * Запуск: node tools/make-icons.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Признак точки внутри скруглённого квадрата */
function inRoundRect(x, y, size, radius) {
  const r = radius;
  const cx = Math.min(Math.max(x, r), size - r);
  const cy = Math.min(Math.max(y, r), size - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** Расстояние до отрезка — для сглаженной галочки */
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  const qx = x1 + t * dx;
  const qy = y1 + t * dy;
  return Math.hypot(px - qx, py - qy);
}

function makeIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  const stroke = Math.max(1.4, size * 0.085);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const inside = inRoundRect(x + 0.5, y + 0.5, size, radius);
      if (!inside) {
        px[i] = 0;
        px[i + 1] = 0;
        px[i + 2] = 0;
        px[i + 3] = 0;
        continue;
      }
      // фон: вертикальный градиент зелёного
      const g = y / size;
      let r = Math.round(61 * (1 - g) + 47 * g);
      let gg = Math.round(220 * (1 - g) + 174 * g);
      let b = Math.round(151 * (1 - g) + 116 * g);

      // галочка
      const d1 = distToSegment(x, y, size * 0.28, size * 0.53, size * 0.44, size * 0.69);
      const d2 = distToSegment(x, y, size * 0.44, size * 0.69, size * 0.73, size * 0.33);
      const d = Math.min(d1, d2);
      const cover = Math.max(0, Math.min(1, stroke / 2 + 0.5 - d));
      r = Math.round(r * (1 - cover) + 255 * cover);
      gg = Math.round(gg * (1 - cover) + 255 * cover);
      b = Math.round(b * (1 - cover) + 255 * cover);

      px[i] = r;
      px[i + 1] = gg;
      px[i + 2] = b;
      px[i + 3] = 255;
    }
  }

  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = join(root, 'extension', 'icons');
mkdirSync(outDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const buf = makeIcon(size);
  writeFileSync(join(outDir, `icon${size}.png`), buf);
  console.log(`✔ extension/icons/icon${size}.png (${buf.length} Б)`);
}
