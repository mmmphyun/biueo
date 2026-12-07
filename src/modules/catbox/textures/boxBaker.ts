import type { HoleLayout, Rect2D } from '../layout/boxLayout';
import { applyChalkGrainMasked } from './catBaker';

export interface BakedBoxAssets {
  readonly dpr: number;
  readonly boxTopCanvas: HTMLCanvasElement;
  readonly boxTopOffsetX: number;
  readonly boxTopOffsetY: number;
  readonly boxFrontCanvas: HTMLCanvasElement;
  readonly latchCanvas: HTMLCanvasElement;
  readonly leverCanvas: HTMLCanvasElement;
  readonly mouseCanvases: readonly HTMLCanvasElement[];
}

const MOUSE_COLORS: readonly { readonly body: string; readonly ear: string }[] = [
  { body: '#DF7D6E', ear: '#C9685A' }, // coral
  { body: '#EED47B', ear: '#D6BA5F' }, // butter
  { body: '#7FA89B', ear: '#688E82' }, // sage
  { body: '#768EA3', ear: '#5E758A' }, // slate
  { body: '#D4B494', ear: '#BA9979' }, // oat
];

function createCanvas(w: number, h: number, dpr: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * dpr));
  canvas.height = Math.max(1, Math.ceil(h * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for boxBaker');
  }
  ctx.scale(dpr, dpr);
  return [canvas, ctx];
}

function bakeFeltMouse(
  bodyHex: string,
  earHex: string,
  widthPx: number,
  heightPx: number,
  chalkTile: HTMLCanvasElement,
  dpr: number
): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(widthPx, heightPx, dpr);
  const cx = widthPx * 0.5;
  const cy = heightPx * 0.56;
  const rx = widthPx * 0.32;
  const ry = heightPx * 0.36;

  // 왼쪽·오른쪽 둥근 펠트 귀
  ctx.fillStyle = earHex;
  ctx.beginPath();
  ctx.arc(cx - rx * 0.65, cy - ry * 0.78, rx * 0.42, 0, Math.PI * 2);
  ctx.arc(cx + rx * 0.65, cy - ry * 0.78, rx * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // 몸통
  ctx.fillStyle = bodyHex;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // 아래쪽 은은한 음영
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = earHex;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(cx - rx, cy + ry * 0.35, rx * 2, ry * 0.8);
  ctx.restore();

  // 단추 눈 + 분홍 코
  ctx.fillStyle = '#332C28';
  ctx.beginPath();
  ctx.arc(cx - rx * 0.3, cy - ry * 0.16, Math.max(1.8, rx * 0.11), 0, Math.PI * 2);
  ctx.arc(cx + rx * 0.3, cy - ry * 0.16, Math.max(1.8, rx * 0.11), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#E59A95';
  ctx.beginPath();
  ctx.arc(cx, cy + ry * 0.12, Math.max(2.2, rx * 0.15), 0, Math.PI * 2);
  ctx.fill();

  applyChalkGrainMasked(canvas, chalkTile, 0.3);
  return canvas;
}

/**
 * 2.5D 자작나무 원목 상자(윗면 5구멍·앞면·걸쇠·발판)와 5색 펠트 쥐를 프로시저럴 베이킹한다.
 */
export function bakeCatBoxAssets(
  boxTopRect: Rect2D,
  boxFrontRect: Rect2D,
  holes: readonly HoleLayout[],
  latchRect: Rect2D,
  leverSize: { readonly w: number; readonly h: number },
  chalkTile: HTMLCanvasElement,
  dpr: number
): BakedBoxAssets {
  const pad = 6;
  const topW = boxTopRect.w + pad * 2;
  const topH = boxTopRect.h + pad * 2;
  const [boxTopCanvas, tctx] = createCanvas(topW, topH, dpr);

  // 1. 원목 윗면
  tctx.fillStyle = '#E5D2B5';
  tctx.beginPath();
  tctx.roundRect(pad, pad, boxTopRect.w, boxTopRect.h, 14);
  tctx.fill();

  tctx.fillStyle = '#F3ECE0';
  tctx.globalAlpha = 0.56;
  tctx.beginPath();
  tctx.roundRect(pad + 10, pad + 8, boxTopRect.w - 20, boxTopRect.h - 20, 9);
  tctx.fill();
  tctx.globalAlpha = 1;

  // 5개 원목 구멍
  for (const hole of holes) {
    const hx = hole.cx - boxTopRect.x + pad;
    const hy = hole.cy - boxTopRect.y + pad;
    tctx.fillStyle = '#4A3D31';
    tctx.beginPath();
    tctx.ellipse(hx, hy, hole.rx, hole.ry, 0, 0, Math.PI * 2);
    tctx.fill();

    tctx.strokeStyle = '#B89B75';
    tctx.lineWidth = 2.6;
    tctx.stroke();
  }
  applyChalkGrainMasked(boxTopCanvas, chalkTile, 0.24);

  // 2. 원목 앞면 패널
  const [boxFrontCanvas, fctx] = createCanvas(boxFrontRect.w, boxFrontRect.h, dpr);
  fctx.fillStyle = '#C8B08E';
  fctx.beginPath();
  fctx.roundRect(0, 0, boxFrontRect.w, boxFrontRect.h, [4, 4, 14, 14]);
  fctx.fill();

  fctx.fillStyle = '#B39874';
  fctx.fillRect(0, boxFrontRect.h - 10, boxFrontRect.w, 10);

  // 앞면 나무결 2줄 (미세 음영)
  fctx.strokeStyle = 'rgba(130, 106, 77, 0.18)';
  fctx.lineWidth = 2;
  fctx.beginPath();
  fctx.moveTo(22, boxFrontRect.h * 0.38);
  fctx.lineTo(boxFrontRect.w - 22, boxFrontRect.h * 0.38);
  fctx.moveTo(42, boxFrontRect.h * 0.68);
  fctx.lineTo(boxFrontRect.w - 42, boxFrontRect.h * 0.68);
  fctx.stroke();
  applyChalkGrainMasked(boxFrontCanvas, chalkTile, 0.24);

  // 3. 우측 황동 잠금 걸쇠
  const [latchCanvas, lctx] = createCanvas(latchRect.w + 4, latchRect.h + 4, dpr);
  lctx.fillStyle = '#E2BE68';
  lctx.beginPath();
  lctx.roundRect(2, 2, latchRect.w, latchRect.h, 6);
  lctx.fill();
  lctx.fillStyle = '#BA9846';
  lctx.fillRect(4, latchRect.h - 4, latchRect.w - 4, 4);
  applyChalkGrainMasked(latchCanvas, chalkTile, 0.2);

  // 4. 목재 지렛대 발판
  const [leverCanvas, pctx] = createCanvas(leverSize.w, leverSize.h, dpr);
  pctx.fillStyle = '#D9C2A0';
  pctx.beginPath();
  pctx.roundRect(0, 0, leverSize.w, leverSize.h, 8);
  pctx.fill();
  pctx.fillStyle = '#B0946E';
  pctx.beginPath();
  pctx.roundRect(0, leverSize.h - 10, leverSize.w, 10, [0, 0, 8, 8]);
  pctx.fill();
  applyChalkGrainMasked(leverCanvas, chalkTile, 0.24);

  // 5. 5색 펠트 쥐 스프라이트
  const mouseW = Math.max(38, Math.round((holes[0]?.rx ?? 24) * 1.9));
  const mouseH = Math.round(mouseW * 1.25);
  const mouseCanvases = MOUSE_COLORS.map((spec) =>
    bakeFeltMouse(spec.body, spec.ear, mouseW, mouseH, chalkTile, dpr)
  );

  return {
    dpr,
    boxTopCanvas,
    boxTopOffsetX: pad,
    boxTopOffsetY: pad,
    boxFrontCanvas,
    latchCanvas,
    leverCanvas,
    mouseCanvases,
  };
}
