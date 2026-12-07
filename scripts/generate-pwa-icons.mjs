import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const ICONS_DIR = path.join(PUBLIC_DIR, 'icons');

function parseHexColor(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
    255,
  ];
}

function blendPixel(buf, width, height, x, y, rgba) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 4;
  const srcA = rgba[3] / 255;
  const invA = 1 - srcA;
  buf[idx] = Math.round(rgba[0] * srcA + buf[idx] * invA);
  buf[idx + 1] = Math.round(rgba[1] * srcA + buf[idx + 1] * invA);
  buf[idx + 2] = Math.round(rgba[2] * srcA + buf[idx + 2] * invA);
  buf[idx + 3] = 255;
}

function fillRoundedRect(buf, width, height, rx, ry, rw, rh, radius, rgba) {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(width - 1, Math.ceil(rx + rw));
  const y1 = Math.min(height - 1, Math.ceil(ry + rh));
  const r = Math.min(radius, rw * 0.5, rh * 0.5);

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (px < rx || px > rx + rw || py < ry || py > ry + rh) continue;

      let inside = true;
      if (r > 0) {
        const cx =
          px < rx + r ? rx + r : px > rx + rw - r ? rx + rw - r : px;
        const cy =
          py < ry + r ? ry + r : py > ry + rh - r ? ry + rh - r : py;
        const dx = px - cx;
        const dy = py - cy;
        if (dx * dx + dy * dy > r * r) inside = false;
      }
      if (inside) {
        blendPixel(buf, width, height, x, y, rgba);
      }
    }
  }
}

function createCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = createCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaBuf) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    rgbaBuf.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderShelfIconPixels(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = parseHexColor('#C7E1B6');
  const shadow = [111, 138, 103, 180];
  const woodFrame = parseHexColor('#E5D2B5');
  const woodShadow = parseHexColor('#C8B08E');
  const cellFloor = parseHexColor('#F3ECE0');
  const brass = parseHexColor('#E2BE68');
  const coral = parseHexColor('#D84B6B');
  const butter = parseHexColor('#F4DC82');
  const sage = parseHexColor('#7FA89B');
  const slate = parseHexColor('#768EA3');
  const salmon = parseHexColor('#DF7D6E');
  const olive = parseHexColor('#9EAD75');
  const cream = parseHexColor('#F5EFE4');

  // 전체 바탕 채우기
  for (let i = 0; i < size * size; i += 1) {
    buf[i * 4] = bg[0];
    buf[i * 4 + 1] = bg[1];
    buf[i * 4 + 2] = bg[2];
    buf[i * 4 + 3] = 255;
  }

  // maskable은 66% 안전 영역 안쪽에, 일반 아이콘은 74% 영역에 책장을 배치한다.
  const ratio = maskable ? 0.58 : 0.72;
  const shelfW = size * ratio;
  const shelfH = shelfW;
  const sx = (size - shelfW) * 0.5;
  const sy = (size - shelfH) * 0.5;
  const radius = shelfW * 0.08;
  const shadowOffset = size * 0.032;

  // 책장 플랫 그림자
  fillRoundedRect(
    buf,
    size,
    size,
    sx + shadowOffset,
    sy + shadowOffset * 1.15,
    shelfW,
    shelfH,
    radius,
    shadow
  );

  // 자작나무 원목 외곽 프레임
  fillRoundedRect(buf, size, size, sx, sy, shelfW, shelfH, radius, woodFrame);

  // 우측 하단 프레임 입체 음영
  const border = shelfW * 0.095;
  fillRoundedRect(
    buf,
    size,
    size,
    sx + border * 0.85,
    sy + border * 0.85,
    shelfW - border * 1.7,
    shelfH - border * 1.7,
    radius * 0.45,
    woodShadow
  );

  // 2x2 미니 책장 칸 바닥 (아이콘 가독성을 위한 심플한 2x2 구성)
  const innerX = sx + border;
  const innerY = sy + border;
  const innerW = shelfW - border * 2;
  const innerH = shelfH - border * 2;
  const div = shelfW * 0.055;
  const cellW = (innerW - div) * 0.5;
  const cellH = (innerH - div) * 0.5;

  const cells = [
    [innerX, innerY],
    [innerX + cellW + div, innerY],
    [innerX, innerY + cellH + div],
    [innerX + cellW + div, innerY + cellH + div],
  ];

  for (const [cx, cy] of cells) {
    fillRoundedRect(buf, size, size, cx, cy, cellW, cellH, size * 0.012, cellFloor);
  }

  // 각 칸 내부 책등 배치 (과슈 9색 팔레트 조합)
  const drawBooksInCell = (cx, cy, specs) => {
    let bx = cx + cellW * 0.08;
    const gap = cellW * 0.04;
    for (const [wFrac, hFrac, color] of specs) {
      const bw = cellW * wFrac;
      const bh = cellH * hFrac;
      const by = cy + cellH - bh - cellH * 0.02;
      fillRoundedRect(buf, size, size, bx, by, bw, bh, size * 0.008, color);
      bx += bw + gap;
    }
  };

  drawBooksInCell(cells[0][0], cells[0][1], [
    [0.24, 0.86, coral],
    [0.22, 0.74, butter],
    [0.26, 0.9, sage],
  ]);

  drawBooksInCell(cells[1][0], cells[1][1], [
    [0.26, 0.82, slate],
    [0.22, 0.68, cream],
    [0.24, 0.88, salmon],
  ]);

  drawBooksInCell(cells[2][0], cells[2][1], [
    [0.25, 0.78, olive],
    [0.24, 0.9, coral],
    [0.23, 0.72, butter],
  ]);

  drawBooksInCell(cells[3][0], cells[3][1], [
    [0.23, 0.84, sage],
    [0.25, 0.75, salmon],
    [0.24, 0.88, slate],
  ]);

  // 우측 중앙 황동 걸쇠 포인트
  fillRoundedRect(
    buf,
    size,
    size,
    sx + shelfW - border * 0.72,
    sy + shelfH * 0.43,
    border * 0.48,
    shelfH * 0.14,
    size * 0.01,
    brass
  );

  return encodePng(size, size, buf);
}

function generateFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <rect width="128" height="128" rx="28" fill="#C7E1B6"/>
  <rect x="23" y="24" width="88" height="88" rx="9" fill="#6F8A67" fill-opacity="0.7"/>
  <rect x="19" y="19" width="88" height="88" rx="9" fill="#E5D2B5"/>
  <rect x="27" y="27" width="72" height="72" rx="4" fill="#C8B08E"/>
  <rect x="29" y="29" width="32" height="32" rx="2" fill="#F3ECE0"/>
  <rect x="65" y="29" width="32" height="32" rx="2" fill="#F3ECE0"/>
  <rect x="29" y="65" width="32" height="32" rx="2" fill="#F3ECE0"/>
  <rect x="65" y="65" width="32" height="32" rx="2" fill="#F3ECE0"/>
  <rect x="32" y="34" width="7" height="26" rx="1.5" fill="#D84B6B"/>
  <rect x="41" y="38" width="7" height="22" rx="1.5" fill="#F4DC82"/>
  <rect x="50" y="32" width="8" height="28" rx="1.5" fill="#7FA89B"/>
  <rect x="68" y="35" width="8" height="25" rx="1.5" fill="#768EA3"/>
  <rect x="78" y="40" width="7" height="20" rx="1.5" fill="#F5EFE4"/>
  <rect x="87" y="33" width="7" height="27" rx="1.5" fill="#DF7D6E"/>
  <rect x="32" y="72" width="8" height="24" rx="1.5" fill="#9EAD75"/>
  <rect x="42" y="68" width="7" height="28" rx="1.5" fill="#D84B6B"/>
  <rect x="51" y="74" width="7" height="22" rx="1.5" fill="#F4DC82"/>
  <rect x="68" y="70" width="7" height="26" rx="1.5" fill="#7FA89B"/>
  <rect x="77" y="73" width="8" height="23" rx="1.5" fill="#DF7D6E"/>
  <rect x="87" y="69" width="7" height="27" rx="1.5" fill="#768EA3"/>
  <rect x="100" y="56" width="5" height="14" rx="2" fill="#E2BE68"/>
</svg>
`;
}

fs.mkdirSync(ICONS_DIR, { recursive: true });
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), generateFaviconSvg(), 'utf8');
fs.writeFileSync(path.join(ICONS_DIR, 'icon-192.png'), renderShelfIconPixels(192, false));
fs.writeFileSync(path.join(ICONS_DIR, 'icon-512.png'), renderShelfIconPixels(512, false));
fs.writeFileSync(path.join(ICONS_DIR, 'icon-512-maskable.png'), renderShelfIconPixels(512, true));
fs.writeFileSync(path.join(ICONS_DIR, 'apple-touch-icon-180.png'), renderShelfIconPixels(180, false));
console.log('Generated PWA icons in public/.');
