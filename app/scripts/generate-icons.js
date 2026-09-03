// Generates the PWA app icons as plain PNGs using only Node's built-in zlib
// (no image libraries / native deps needed). Draws a simple house-pin glyph.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BG = [37, 99, 235]; // brand blue #2563eb
const FG = [255, 255, 255];

function crc32(buf) {
  return zlib.crc32(buf) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, getPixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  let offset = 0;
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0; // filter type: none
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixel(x, y);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Draws a simple house/pin glyph centered in the square image.
function housePixel(x, y, size, glyphScale) {
  const cx = size / 2;
  const glyphSize = size * glyphScale;
  const top = cx - glyphSize / 2;
  const roofHeight = glyphSize * 0.46;
  const roofBottomY = top + roofHeight;
  const bottom = top + glyphSize;
  const roofHalfWidth = glyphSize * 0.36;
  const bodyHalfWidth = glyphSize * 0.28;
  const doorHalfWidth = glyphSize * 0.09;
  const doorHeight = glyphSize * 0.24;

  const inRoof =
    y >= top &&
    y <= roofBottomY &&
    Math.abs(x - cx) <= (roofHalfWidth * (y - top)) / (roofBottomY - top);

  const inBody =
    y >= roofBottomY && y <= bottom && x >= cx - bodyHalfWidth && x <= cx + bodyHalfWidth;

  const inDoor =
    y >= bottom - doorHeight && y <= bottom && Math.abs(x - cx) <= doorHalfWidth;

  if (inRoof || (inBody && !inDoor)) return FG;
  return BG;
}

function writeIcon(filePath, size, { maskable = false } = {}) {
  const scale = maskable ? 0.5 : 0.66;
  const png = encodePNG(size, size, (x, y) => {
    const [r, g, b] = housePixel(x + 0.5, y + 0.5, size, scale);
    return [r, g, b, 255];
  });
  fs.writeFileSync(filePath, png);
  console.log('wrote', filePath);
}

const outDir = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

writeIcon(path.join(outDir, 'icon-192.png'), 192);
writeIcon(path.join(outDir, 'icon-512.png'), 512);
writeIcon(path.join(outDir, 'icon-maskable-512.png'), 512, { maskable: true });
writeIcon(path.join(outDir, 'apple-touch-icon.png'), 180);
writeIcon(path.join(outDir, 'favicon-32.png'), 32);
