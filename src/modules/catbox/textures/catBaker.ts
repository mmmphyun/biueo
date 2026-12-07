import { CAT_SKELETON, type VectorPathSpec } from '../data/catSkeleton';
import type { CatBreedSpec, CatEarColorSpec, CatEarType } from '../data/catBreeds';

export const HEAD_CANVAS_W = 600;
export const HEAD_CANVAS_H = 530;
export const HEAD_ORIGIN_X = 20;
export const HEAD_ORIGIN_Y = 30;

export interface BakedEarSprite {
  readonly canvas: HTMLCanvasElement;
  readonly logicalW: number;
  readonly logicalH: number;
  readonly pivotX: number;
  readonly pivotY: number;
}

export interface BakedCatSprites {
  readonly breedId: CatBreedSpec['id'];
  readonly dpr: number;
  readonly headBaseCanvas: HTMLCanvasElement;
  readonly earLeft: BakedEarSprite;
  readonly earRight: BakedEarSprite;
  readonly pawUndersideCanvas: HTMLCanvasElement;
  readonly restPawCanvas: HTMLCanvasElement;
  readonly pawStampCanvas: HTMLCanvasElement;
  readonly shadowCache: Map<HTMLCanvasElement, Map<string, HTMLCanvasElement>>;
}

function createScaledCanvas(
  logicalW: number,
  logicalH: number,
  dpr: number
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(logicalW * dpr));
  canvas.height = Math.max(1, Math.ceil(logicalH * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for catBaker');
  }
  ctx.scale(dpr, dpr);
  return [canvas, ctx];
}

function fillPathSpecs(
  ctx: CanvasRenderingContext2D,
  specs: readonly VectorPathSpec[],
  color: string | readonly string[]
): void {
  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const path = new Path2D(spec.d);
    const col = Array.isArray(color) ? (color[i] ?? color[0]) : color;
    if (spec.strokeWidth) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = spec.strokeWidth;
      ctx.lineCap = spec.strokeLinecap ?? 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path);
      ctx.restore();
    } else {
      ctx.fillStyle = col;
      ctx.fill(path);
    }
  }
}

function clipPathSpecs(ctx: CanvasRenderingContext2D, specs: readonly VectorPathSpec[]): void {
  const combined = new Path2D();
  for (const spec of specs) {
    combined.addPath(new Path2D(spec.d));
  }
  ctx.clip(combined);
}

/**
 * destination-in 알파 마스크를 사용해 스프라이트 외곽 밖으로 초크 사각 번짐이 새지 않게 한다.
 */
export function applyChalkGrainMasked(
  canvas: HTMLCanvasElement,
  chalkTile: HTMLCanvasElement,
  alpha = 0.34
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pattern = ctx.createPattern(chalkTile, 'repeat');
  if (!pattern) return;

  const orig = document.createElement('canvas');
  orig.width = canvas.width;
  orig.height = canvas.height;
  const octx = orig.getContext('2d');
  if (!octx) return;
  octx.drawImage(canvas, 0, 0);

  const temp = document.createElement('canvas');
  temp.width = canvas.width;
  temp.height = canvas.height;
  const tctx = temp.getContext('2d');
  if (!tctx) return;

  tctx.drawImage(orig, 0, 0);
  tctx.globalCompositeOperation = 'multiply';
  tctx.globalAlpha = alpha;
  tctx.fillStyle = pattern;
  tctx.fillRect(0, 0, canvas.width, canvas.height);

  tctx.globalCompositeOperation = 'destination-in';
  tctx.globalAlpha = 1;
  tctx.drawImage(orig, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(temp, 0, 0);
  ctx.restore();
}

export function getCachedTintedShadow(
  sprites: BakedCatSprites,
  source: HTMLCanvasElement,
  shadowHex: string
): HTMLCanvasElement {
  let byHex = sprites.shadowCache.get(source);
  if (!byHex) {
    byHex = new Map();
    sprites.shadowCache.set(source, byHex);
  }
  const existing = byHex.get(shadowHex);
  if (existing) return existing;

  const shadow = document.createElement('canvas');
  shadow.width = source.width;
  shadow.height = source.height;
  const sctx = shadow.getContext('2d');
  if (!sctx) return source;

  sctx.drawImage(source, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = shadowHex;
  sctx.fillRect(0, 0, shadow.width, shadow.height);
  byHex.set(shadowHex, shadow);
  return shadow;
}

function paintHeadCoatPattern(ctx: CanvasRenderingContext2D, breed: CatBreedSpec): void {
  switch (breed.coatPattern) {
    case 'calico': {
      ctx.fillStyle = '#3D4450';
      ctx.beginPath();
      ctx.moveTo(70, 120);
      ctx.bezierCurveTo(220, 110, 290, 150, 286, 225);
      ctx.bezierCurveTo(282, 285, 225, 315, 165, 310);
      ctx.bezierCurveTo(105, 305, 70, 260, 70, 120);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#DF7D6E';
      ctx.beginPath();
      ctx.moveTo(360, 115);
      ctx.bezierCurveTo(475, 125, 560, 200, 560, 295);
      ctx.bezierCurveTo(510, 310, 448, 302, 412, 266);
      ctx.bezierCurveTo(372, 226, 336, 170, 360, 115);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'tabby_orange':
    case 'tabby_cream':
    case 'tabby_mackerel': {
      const stripe = breed.stripeHex ?? '#D39A67';
      ctx.fillStyle = stripe;
      const foreheadStripes: readonly [number, number, number, number, number, number][] = [
        [274, 128, 286, 218, 298, 128],
        [306, 125, 316, 210, 326, 125],
        [334, 128, 346, 218, 358, 128],
      ];
      for (const [x1, y1, xm, ym, x2, y2] of foreheadStripes) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(xm, ym, x2, y2);
        ctx.closePath();
        ctx.fill();
      }

      ctx.save();
      ctx.strokeStyle = stripe;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      for (const [sx, sy, cx, cy, ex, ey] of [
        [86, 336, 118, 332, 146, 342],
        [92, 366, 122, 362, 148, 370],
        [542, 336, 510, 332, 482, 342],
        [536, 366, 506, 362, 480, 370],
      ]) {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cx, cy, ex, ey);
        ctx.stroke();
      }
      ctx.restore();

      if (breed.coatPattern === 'tabby_mackerel') {
        // 고등어 태비는 입 주변과 턱에 흰 턱받이 무늬를 얹는다.
        ctx.fillStyle = '#F5EFE4';
        ctx.beginPath();
        ctx.ellipse(316, 444, 136, 78, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'bicolor_tuxedo':
    case 'bicolor_blue': {
      ctx.fillStyle = breed.mittenHex ?? '#F5EFE4';
      ctx.beginPath();
      ctx.moveTo(316, 258);
      ctx.bezierCurveTo(354, 310, 424, 366, 535, 412);
      ctx.lineTo(545, 530);
      ctx.lineTo(90, 530);
      ctx.lineTo(100, 412);
      ctx.bezierCurveTo(210, 366, 278, 310, 316, 258);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(218, 209, 195, 0.45)';
      ctx.fillRect(95, 468, 440, 52);
      break;
    }
    case 'seal_point': {
      const grad = ctx.createRadialGradient(316, 354, 48, 316, 344, 195);
      grad.addColorStop(0, 'rgba(72, 54, 46, 0.96)');
      grad.addColorStop(0.55, 'rgba(88, 67, 57, 0.80)');
      grad.addColorStop(0.84, 'rgba(130, 105, 89, 0.34)');
      grad.addColorStop(1, 'rgba(243, 234, 215, 0)');
      ctx.fillStyle = grad;
      ctx.save();
      ctx.translate(316, 350);
      ctx.scale(1.18, 0.92);
      ctx.translate(-316, -350);
      ctx.fillRect(60, 110, 520, 430);
      ctx.restore();
      break;
    }
    case 'solid':
      break;
  }
}

function bakeHeadBase(
  breed: CatBreedSpec,
  chalkTile: HTMLCanvasElement,
  dpr: number
): HTMLCanvasElement {
  const [canvas, ctx] = createScaledCanvas(HEAD_CANVAS_W, HEAD_CANVAS_H, dpr);
  ctx.save();
  ctx.translate(-HEAD_ORIGIN_X, -HEAD_ORIGIN_Y);

  fillPathSpecs(ctx, CAT_SKELETON.head.base, breed.baseHex);
  ctx.save();
  clipPathSpecs(ctx, CAT_SKELETON.head.base);
  if (breed.coatPattern !== 'bicolor_tuxedo' && breed.coatPattern !== 'bicolor_blue') {
    fillPathSpecs(ctx, CAT_SKELETON.head.shade, breed.shadeHex);
  }
  paintHeadCoatPattern(ctx, breed);
  ctx.restore();

  if (breed.cheekAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = breed.cheekAlpha;
    fillPathSpecs(ctx, CAT_SKELETON.head.cheeks, breed.cheekHex);
    ctx.restore();
  }
  fillPathSpecs(ctx, CAT_SKELETON.head.nose, breed.noseHex);
  fillPathSpecs(ctx, CAT_SKELETON.head.mouth, breed.mouthHex);
  fillPathSpecs(ctx, CAT_SKELETON.head.whiskers, breed.whiskerHex);

  ctx.restore();
  applyChalkGrainMasked(canvas, chalkTile, 0.34);
  return canvas;
}

function bakeEarSprite(
  side: 'left' | 'right',
  earType: CatEarType,
  earSpec: CatEarColorSpec,
  chalkTile: HTMLCanvasElement,
  dpr: number
): BakedEarSprite {
  if (earType === 'pointed') {
    const logicalW = 190;
    const logicalH = 220;
    const srcEar = side === 'left' ? CAT_SKELETON.earPointedL : CAT_SKELETON.earPointedR;
    const offsetX = srcEar.pivotX - logicalW * 0.5;
    const offsetY = srcEar.pivotY - 165;
    const [canvas, ctx] = createScaledCanvas(logicalW, logicalH, dpr);

    ctx.save();
    ctx.translate(-offsetX, -offsetY);
    fillPathSpecs(ctx, srcEar.outer, earSpec.outerHex);
    // 회전 시 머리 경계와 틈이 생기지 않도록 밑단 뿌리를 +30px 아래로 연장해 둔다.
    ctx.fillStyle = earSpec.outerHex;
    const skirt = srcEar.rootSkirtRect;
    ctx.fillRect(skirt.x, skirt.y, skirt.w, skirt.h);

    ctx.save();
    clipPathSpecs(ctx, srcEar.outer);
    if (earSpec.tipPatchHex) {
      ctx.fillStyle = earSpec.tipPatchHex;
      ctx.beginPath();
      ctx.ellipse(side === 'left' ? 690 : 886, 145, 72, 65, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    if (earSpec.sealPoint) {
      const cx = side === 'left' ? 690 : 886;
      const grad = ctx.createRadialGradient(cx, 145, 12, cx, 145, 105);
      grad.addColorStop(0, 'rgba(72, 54, 46, 0.96)');
      grad.addColorStop(0.55, 'rgba(90, 69, 59, 0.72)');
      grad.addColorStop(1, 'rgba(243, 234, 215, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 85, 90, 175, 175);
    }
    ctx.restore();

    fillPathSpecs(ctx, srcEar.inner, earSpec.innerHex);
    ctx.restore();

    applyChalkGrainMasked(canvas, chalkTile, 0.34);
    return {
      canvas,
      logicalW,
      logicalH,
      pivotX: srcEar.pivotX - offsetX,
      pivotY: srcEar.pivotY - offsetY,
    };
  }

  // 접힌 귀(folded): 뒷면 둥근 도형을 빼고 삼각형 덮개 + 밀착 음영만 베이크한다.
  const logicalW = 176;
  const logicalH = 140;
  const srcFold = side === 'left' ? CAT_SKELETON.earFoldedL : CAT_SKELETON.earFoldedR;
  const offsetX = srcFold.pivotX - logicalW * 0.5;
  const offsetY = srcFold.pivotY - 62;
  const [canvas, ctx] = createScaledCanvas(logicalW, logicalH, dpr);

  ctx.save();
  ctx.translate(-offsetX, -offsetY);
  ctx.save();
  ctx.translate(0, 6);
  ctx.globalAlpha = 0.72;
  fillPathSpecs(ctx, srcFold.flap, earSpec.foldShadeHex ?? earSpec.outerHex);
  ctx.restore();

  fillPathSpecs(ctx, srcFold.flap, earSpec.outerHex);
  if (earSpec.tabbyStripeHex) {
    ctx.save();
    clipPathSpecs(ctx, srcFold.flap);
    ctx.strokeStyle = earSpec.tabbyStripeHex;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (side === 'left') {
      ctx.moveTo(652, 376);
      ctx.quadraticCurveTo(682, 392, 696, 422);
    } else {
      ctx.moveTo(923, 376);
      ctx.quadraticCurveTo(893, 392, 879, 422);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  applyChalkGrainMasked(canvas, chalkTile, 0.34);
  return {
    canvas,
    logicalW,
    logicalH,
    pivotX: srcFold.pivotX - offsetX,
    pivotY: srcFold.pivotY - offsetY,
  };
}

function bakePawUnderside(
  breed: CatBreedSpec,
  chalkTile: HTMLCanvasElement,
  dpr: number
): HTMLCanvasElement {
  const ox = 610;
  const oy = 578;
  const W = 204;
  const H = 224;
  const [canvas, ctx] = createScaledCanvas(W, H, dpr);

  ctx.save();
  ctx.translate(-ox, -oy);

  fillPathSpecs(ctx, CAT_SKELETON.pawUnderside22.outer, breed.pawBaseHex);
  ctx.save();
  clipPathSpecs(ctx, CAT_SKELETON.pawUnderside22.outer);
  fillPathSpecs(ctx, CAT_SKELETON.pawUnderside22.shade, breed.pawShadeHex);

  if (breed.coatPattern === 'calico') {
    ctx.fillStyle = '#DF7D6E';
    ctx.beginPath();
    ctx.ellipse(770, 658, 28, 38, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (
    breed.coatPattern === 'bicolor_tuxedo' ||
    breed.coatPattern === 'bicolor_blue' ||
    breed.coatPattern === 'tabby_orange' ||
    breed.coatPattern === 'tabby_mackerel'
  ) {
    ctx.fillStyle = breed.baseHex;
    ctx.fillRect(640, 746, 140, 52);
  } else if (breed.coatPattern === 'seal_point') {
    const grad = ctx.createRadialGradient(710, 665, 16, 710, 680, 118);
    grad.addColorStop(0, 'rgba(116, 91, 78, 0.68)');
    grad.addColorStop(0.58, 'rgba(138, 111, 96, 0.42)');
    grad.addColorStop(1, 'rgba(243, 234, 215, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(615, 580, 195, 220);
  } else if (breed.coatPattern === 'tabby_cream') {
    ctx.strokeStyle = breed.stripeHex ?? '#D39A67';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(628, 706);
    ctx.quadraticCurveTo(646, 712, 660, 722);
    ctx.moveTo(790, 706);
    ctx.quadraticCurveTo(772, 712, 758, 722);
    ctx.stroke();
  }
  ctx.restore();

  fillPathSpecs(ctx, CAT_SKELETON.pawUnderside22.pads, breed.padHex);
  fillPathSpecs(ctx, CAT_SKELETON.pawUnderside22.padShade, breed.padShadeHex);

  ctx.restore();
  applyChalkGrainMasked(canvas, chalkTile, 0.34);
  return canvas;
}

function getPawCreaseHex(breed: CatBreedSpec): string {
  if (breed.id === 'black') return '#6D7684';
  if (breed.coatPattern === 'seal_point') return '#32241E';
  if (breed.id === 'russian_blue') return '#52606E';
  if (breed.coatPattern === 'tabby_cream') return '#C29F74';
  return '#C3B4A2';
}

function traceScallopedRestPaw(ctx: CanvasRenderingContext2D): void {
  // 원형에 가까운 솜뭉치 윤곽 위에서 4개 발가락이 원호를 따라 얕게 감기도록 그린다.
  ctx.beginPath();
  ctx.moveTo(11, 28);
  ctx.bezierCurveTo(10.5, 13, 21.5, 7, 36, 7);
  ctx.bezierCurveTo(50.5, 7, 61.5, 13, 61, 28);
  ctx.bezierCurveTo(61.8, 35.5, 58.2, 42.2, 53.2, 43.6);
  ctx.bezierCurveTo(51.4, 44.1, 50.0, 43.4, 49.4, 42.0);
  ctx.bezierCurveTo(48.0, 48.2, 39.0, 49.6, 36.0, 46.6);
  ctx.bezierCurveTo(33.0, 49.6, 24.0, 48.2, 22.6, 42.0);
  ctx.bezierCurveTo(22.0, 43.4, 20.6, 44.1, 18.8, 43.6);
  ctx.bezierCurveTo(13.8, 42.2, 10.2, 35.5, 11, 28);
  ctx.closePath();
}

function bakeRestPaw(
  breed: CatBreedSpec,
  chalkTile: HTMLCanvasElement,
  dpr: number
): HTMLCanvasElement {
  const W = 72;
  const H = 58;
  const [canvas, ctx] = createScaledCanvas(W, H, dpr);
  const shadeHex =
    breed.coatPattern === 'seal_point' ? '#3B2C25' : breed.pawShadeHex;
  const rimShadeHex =
    breed.coatPattern === 'seal_point'
      ? '#3A2B24'
      : breed.id === 'black'
        ? '#252A32'
        : breed.pawShadeHex;

  // 1. 밝은 턱 앞에서도 솜뭉치 윗윤곽이 분리되도록 외곽 쿠션 림 음영을 먼저 채운다.
  traceScallopedRestPaw(ctx);
  ctx.fillStyle = rimShadeHex;
  ctx.fill();

  // 2. 안쪽 도톰한 털 쿠션과 상단 솜뭉치 하이라이트
  ctx.save();
  traceScallopedRestPaw(ctx);
  ctx.clip();

  ctx.save();
  ctx.translate(36, 25);
  ctx.scale(0.92, 0.89);
  ctx.translate(-36, -25);
  traceScallopedRestPaw(ctx);
  if (breed.coatPattern === 'seal_point') {
    const grad = ctx.createLinearGradient(0, 7, 0, 48);
    grad.addColorStop(0, '#B89F8B');
    grad.addColorStop(0.45, '#5E483E');
    grad.addColorStop(1, '#46352E');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = breed.mittenHex ?? breed.pawBaseHex;
  }
  ctx.fill();
  ctx.restore();

  const hlAlpha = breed.id === 'black' ? 0.08 : 0.24;
  const hlGrad = ctx.createRadialGradient(36, 22, 2, 36, 22, 22);
  hlGrad.addColorStop(0, `rgba(255, 252, 246, ${hlAlpha})`);
  hlGrad.addColorStop(1, 'rgba(255, 252, 246, 0)');
  ctx.fillStyle = hlGrad;
  ctx.fillRect(0, 0, W, H);

  if (!breed.mittenHex && breed.stripeHex) {
    ctx.strokeStyle = breed.stripeHex;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(25, 14);
    ctx.quadraticCurveTo(36, 12.5, 47, 14);
    ctx.moveTo(28, 20);
    ctx.quadraticCurveTo(36, 18.8, 44, 20);
    ctx.stroke();
  }
  ctx.restore();

  // 3. 2중 레이어(부드러운 털 골 음영 + 여린 중심선)로 폭신하게 파인 3개 발가락 골 표현
  const traceCleftPaths = () => {
    ctx.beginPath();
    ctx.moveTo(22.6, 42.0);
    ctx.quadraticCurveTo(23.5, 37.6, 25.4, 34.4);
    ctx.moveTo(36.0, 46.6);
    ctx.quadraticCurveTo(36.0, 41.2, 36.0, 37.6);
    ctx.moveTo(49.4, 42.0);
    ctx.quadraticCurveTo(48.5, 37.6, 46.6, 34.4);
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = shadeHex;
  ctx.lineWidth = 3.4;
  ctx.globalAlpha = 0.52;
  traceCleftPaths();
  ctx.stroke();

  ctx.strokeStyle = getPawCreaseHex(breed);
  ctx.lineWidth = 1.55;
  ctx.globalAlpha = 0.76;
  traceCleftPaths();
  ctx.stroke();
  ctx.restore();

  applyChalkGrainMasked(canvas, chalkTile, 0.34);
  return canvas;
}

function bakePawStamp(chalkTile: HTMLCanvasElement, dpr: number): HTMLCanvasElement {
  const W = 128;
  const H = 118;
  const [canvas, ctx] = createScaledCanvas(W, H, dpr);
  ctx.save();
  ctx.translate(W * 0.5 - CAT_SKELETON.pawStamp22.centerX, H * 0.5 - CAT_SKELETON.pawStamp22.centerY);
  fillPathSpecs(ctx, CAT_SKELETON.pawStamp22.paths, '#6F5844');
  ctx.restore();
  applyChalkGrainMasked(canvas, chalkTile, 0.25);
  return canvas;
}

export function bakeCatSprites(
  breed: CatBreedSpec,
  chalkTile: HTMLCanvasElement,
  dpr: number
): BakedCatSprites {
  return {
    breedId: breed.id,
    dpr,
    headBaseCanvas: bakeHeadBase(breed, chalkTile, dpr),
    earLeft: bakeEarSprite('left', breed.earLeftType, breed.earLeft, chalkTile, dpr),
    earRight: bakeEarSprite('right', breed.earRightType, breed.earRight, chalkTile, dpr),
    pawUndersideCanvas: bakePawUnderside(breed, chalkTile, dpr),
    restPawCanvas: bakeRestPaw(breed, chalkTile, dpr),
    pawStampCanvas: bakePawStamp(chalkTile, dpr),
    shadowCache: new Map(),
  };
}

/**
 * 실시간 시선 이동, 동공 확장, Slow Blink 및 잠듦 눈꺼풀을 머리 좌표계 위에 그린다.
 * 눈꺼풀은 headBaseCanvas를 가리는 클리핑 아퍼처로 처리해 품종별 털색·얼룩·그레인을 100% 일치시킨다.
 */
export function drawCatEyes(
  ctx: CanvasRenderingContext2D,
  breed: CatBreedSpec,
  gazeX: number,
  gazeY: number,
  pupilScale: number,
  eyelidClose: number
): void {
  ctx.save();
  ctx.translate(-HEAD_ORIGIN_X, -HEAD_ORIGIN_Y);

  const irisColors =
    typeof breed.irisHex === 'string'
      ? [breed.irisHex, breed.irisHex]
      : [breed.irisHex.left, breed.irisHex.right];
  const irisShadeColors =
    typeof breed.irisShadeHex === 'string'
      ? [breed.irisShadeHex, breed.irisShadeHex]
      : [breed.irisShadeHex.left, breed.irisShadeHex.right];

  const closeT = Math.max(0, Math.min(1, eyelidClose));
  const u = Math.min(1, closeT / 0.86);

  const eyeBounds = [
    { cx: 224, rx: 66 },
    { cx: 405, rx: 66 },
  ];
  const eyeCenters: readonly [number, number][] = [
    [227, 339],
    [403, 339],
  ];

  const halfWTaper = 26 * u * u;
  const upperEdgeY = 264 + (344 - 264) * u;
  const upperCtrlY = 260 + (366 - 260) * u;
  const lowerEdgeY = 416 + (344 - 416) * u;
  const lowerCtrlY = 420 + (366 - 420) * u;
  const gx = gazeX * 10;
  const gy = gazeY * 8;

  for (let i = 0; i < 2; i += 1) {
    const b = eyeBounds[i];
    const halfW = b.rx - halfWTaper;
    const [ex, ey] = eyeCenters[i];
    const irisPath = new Path2D(CAT_SKELETON.head.iris[i].d);

    if (u < 0.96) {
      ctx.save();
      ctx.clip(irisPath);
      ctx.beginPath();
      ctx.moveTo(b.cx - halfW, upperEdgeY);
      ctx.quadraticCurveTo(b.cx, upperCtrlY, b.cx + halfW, upperEdgeY);
      ctx.lineTo(b.cx + halfW, lowerEdgeY);
      ctx.quadraticCurveTo(b.cx, lowerCtrlY, b.cx - halfW, lowerEdgeY);
      ctx.closePath();
      ctx.clip();

      fillPathSpecs(ctx, [CAT_SKELETON.head.iris[i]], irisColors[i]);
      fillPathSpecs(ctx, [CAT_SKELETON.head.irisShade[i]], irisShadeColors[i]);

      ctx.save();
      ctx.translate(ex + gx, ey + gy);
      ctx.scale(pupilScale, pupilScale);
      ctx.translate(-ex, -ey);
      fillPathSpecs(ctx, [CAT_SKELETON.head.pupil[i]], breed.pupilHex);
      fillPathSpecs(
        ctx,
        [CAT_SKELETON.head.catchlight[i], CAT_SKELETON.head.catchlight[i + 2]],
        '#FFF9EE'
      );
      ctx.restore();
      ctx.restore();
    }

    if (u > 0.06 && u < 0.96) {
      ctx.save();
      ctx.clip(irisPath);
      ctx.strokeStyle = breed.mouthHex;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.28 * Math.sin(u * Math.PI);
      ctx.beginPath();
      ctx.moveTo(b.cx - halfW, upperEdgeY);
      ctx.quadraticCurveTo(b.cx, upperCtrlY, b.cx + halfW, upperEdgeY);
      ctx.stroke();
      ctx.restore();
    }

    if (u >= 0.94) {
      ctx.save();
      ctx.strokeStyle = breed.mouthHex;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = Math.min(1, (u - 0.94) / 0.06);
      ctx.beginPath();
      ctx.moveTo(b.cx - 38, upperEdgeY);
      ctx.quadraticCurveTo(b.cx, upperCtrlY, b.cx + 38, upperEdgeY);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

export interface DynamicArmParams {
  readonly breed: CatBreedSpec;
  readonly shoulderX: number;
  readonly shoulderY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly liftHeight: number;
  readonly thicknessPx: number;
  readonly shadowHex: string;
  readonly shadowAlpha: number;
}

/**
 * 상자 뒷벽 아래 어깨에서 구멍 위치까지 곡선으로 뻗는 테이퍼 앞다리를 그린다.
 * 고정 이미지 절단면이 노출되지 않고 5개 구멍 어느 위치에도 자연스럽게 도달한다.
 */
export function drawDynamicCatArm(
  ctx: CanvasRenderingContext2D,
  params: DynamicArmParams
): void {
  const {
    breed,
    shoulderX,
    shoulderY,
    targetX,
    targetY,
    liftHeight,
    thicknessPx,
    shadowHex,
    shadowAlpha,
  } = params;

  const ctrlX = (shoulderX + targetX) * 0.5 + (targetX - shoulderX) * 0.12;
  const ctrlY = Math.min(shoulderY, targetY) - Math.max(24, liftHeight);

  const dx = targetX - ctrlX;
  const dy = targetY - ctrlY;
  const tangentAngle = Math.atan2(dy, dx);

  const pawFurHex =
    breed.coatPattern === 'seal_point'
      ? '#4A3830'
      : breed.mittenHex ?? breed.pawBaseHex;
  const armBaseHex = breed.baseHex;

  function traceArmRibbon(offsetX: number, offsetY: number): void {
    ctx.beginPath();
    ctx.moveTo(shoulderX + offsetX, shoulderY + offsetY);
    ctx.quadraticCurveTo(ctrlX + offsetX, ctrlY + offsetY, targetX + offsetX, targetY + offsetY);
  }

  // 1. 단색 오프셋 그림자
  ctx.save();
  ctx.globalAlpha = shadowAlpha;
  ctx.strokeStyle = shadowHex;
  ctx.lineWidth = thicknessPx;
  ctx.lineCap = 'round';
  traceArmRibbon(5, 7);
  ctx.stroke();
  ctx.restore();

  // 2. 팔 본체 (품종별 무늬 반영)
  ctx.save();
  ctx.lineWidth = thicknessPx;
  ctx.lineCap = 'round';
  if (breed.coatPattern === 'seal_point') {
    const grad = ctx.createLinearGradient(shoulderX, shoulderY, targetX, targetY);
    grad.addColorStop(0, breed.baseHex);
    grad.addColorStop(0.55, '#8F7463');
    grad.addColorStop(1, '#48362E');
    ctx.strokeStyle = grad;
  } else {
    ctx.strokeStyle = armBaseHex;
  }
  traceArmRibbon(0, 0);
  ctx.stroke();

  // 팔 끝 솜방망이 팁(턱시도·블루 바이컬러·태비 흰 양말 / 삼색이 패치)
  if (breed.coatPattern === 'calico') {
    ctx.fillStyle = '#DF7D6E';
    ctx.beginPath();
    ctx.arc(ctrlX, ctrlY, thicknessPx * 0.44, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed.coatPattern === 'tabby_orange' || breed.coatPattern === 'tabby_cream' || breed.coatPattern === 'tabby_mackerel') {
    ctx.strokeStyle = breed.stripeHex ?? '#D39A67';
    ctx.lineWidth = Math.max(3, thicknessPx * 0.24);
    for (const t of [0.32, 0.55]) {
      const omt = 1 - t;
      const px = omt * omt * shoulderX + 2 * omt * t * ctrlX + t * t * targetX;
      const py = omt * omt * shoulderY + 2 * omt * t * ctrlY + t * t * targetY;
      const tx = 2 * omt * (ctrlX - shoulderX) + 2 * t * (targetX - ctrlX);
      const ty = 2 * omt * (ctrlY - shoulderY) + 2 * t * (targetY - ctrlY);
      const len = Math.max(1, Math.hypot(tx, ty));
      const nx = (-ty / len) * (thicknessPx * 0.36);
      const ny = (tx / len) * (thicknessPx * 0.36);
      ctx.beginPath();
      ctx.moveTo(px - nx, py - ny);
      ctx.lineTo(px + nx, py + ny);
      ctx.stroke();
    }
  }

  // 3. 타격 끝단 3-lobe 솜방망이(Mitten) 및 발가락 골
  ctx.save();
  ctx.translate(targetX, targetY);
  ctx.rotate(tangentAngle);
  const pawRx = thicknessPx * 0.65;
  const pawRy = thicknessPx * 0.56;
  ctx.fillStyle = pawFurHex;
  ctx.beginPath();
  ctx.moveTo(-pawRx * 0.35, -pawRy * 0.85);
  ctx.bezierCurveTo(pawRx * 0.15, -pawRy * 1.04, pawRx * 0.72, -pawRy * 0.92, pawRx * 0.78, -pawRy * 0.34);
  ctx.bezierCurveTo(pawRx * 1.05, -pawRy * 0.18, pawRx * 1.05, pawRy * 0.18, pawRx * 0.78, pawRy * 0.34);
  ctx.bezierCurveTo(pawRx * 0.72, pawRy * 0.92, pawRx * 0.15, pawRy * 1.04, -pawRx * 0.35, pawRy * 0.85);
  ctx.bezierCurveTo(-pawRx * 0.78, pawRy * 0.64, -pawRx * 0.78, -pawRy * 0.64, -pawRx * 0.35, -pawRy * 0.85);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = getPawCreaseHex(breed);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pawRx * 0.36, -pawRy * 0.28);
  ctx.quadraticCurveTo(pawRx * 0.58, -pawRy * 0.33, pawRx * 0.78, -pawRy * 0.34);
  ctx.moveTo(pawRx * 0.36, pawRy * 0.28);
  ctx.quadraticCurveTo(pawRx * 0.58, pawRy * 0.33, pawRx * 0.78, pawRy * 0.34);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}
