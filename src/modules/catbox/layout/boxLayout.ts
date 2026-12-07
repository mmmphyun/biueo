export interface Rect2D {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface HoleLayout {
  readonly index: number;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface LeverLayout {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly hitRect: Rect2D;
}

export interface CatAnchorLayout {
  readonly headCenterX: number;
  readonly headCenterY: number;
  readonly headWidth: number;
  readonly headHeight: number;
  readonly headHitRect: Rect2D;
  readonly leftShoulderX: number;
  readonly rightShoulderX: number;
  readonly shoulderY: number;
}

export interface CatBoxLayout {
  readonly viewportW: number;
  readonly viewportH: number;
  readonly isCompactMobile: boolean;
  readonly boxTopRect: Rect2D;
  readonly boxFrontRect: Rect2D;
  readonly boxBackRimY: number;
  readonly holes: readonly HoleLayout[];
  readonly levers: readonly LeverLayout[];
  readonly latchRect: Rect2D;
  readonly latchHitRect: Rect2D;
  readonly cat: CatAnchorLayout;
}

export const MOLE_HOLE_COUNT = 5;

function pointInRect(px: number, py: number, rect: Rect2D): boolean {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

/**
 * 뷰포트 크기에 맞춰 2.5D(약 40° 하이앵글) 원목 두더지 상자와 고양이 피벗 좌표를 산출한다.
 * 고양이 어깨는 항상 상자 뒷벽(boxBackRimY) 아래에 숨겨 절단면 노출을 차단한다.
 */
export function computeCatBoxLayout(viewportW: number, viewportH: number): CatBoxLayout {
  const safeW = Math.max(320, viewportW);
  const safeH = Math.max(480, viewportH);
  const isCompactMobile = safeW < 640 || safeW / safeH < 0.95;

  const topReserve = isCompactMobile ? 74 : 84;
  const bottomReserve = isCompactMobile ? 54 : 64;
  const usableH = Math.max(340, safeH - topReserve - bottomReserve);

  const maxBoxW = isCompactMobile ? Math.min(safeW - 26, 390) : Math.min(safeW * 0.64, 640);
  // 세로 여유에 맞춰 상자 크기를 비례 축소해 상하 크롬과 겹치지 않게 유지한다.
  const heightBudgetScale = Math.min(1, usableH / (isCompactMobile ? 430 : 520));
  const boxW = Math.max(304, Math.round(maxBoxW * heightBudgetScale));

  const boxTopH = Math.round(boxW * (isCompactMobile ? 0.30 : 0.255));
  const boxFrontH = Math.round(boxW * (isCompactMobile ? 0.265 : 0.22));
  const leverH = isCompactMobile ? 46 : 52;

  const headWidth = Math.round(boxW * (isCompactMobile ? 0.52 : 0.415));
  const headHeight = Math.round(headWidth * (530 / 600));
  const headVisibleAboveBox = Math.round(headHeight * 0.84);

  const totalAssemblyH = headVisibleAboveBox + boxTopH + boxFrontH + leverH;
  const assemblyTopY = Math.round(
    topReserve + Math.max(4, (usableH - totalAssemblyH) * 0.48)
  );

  const boxX = Math.round((safeW - boxW) * 0.5);
  const boxTopY = assemblyTopY + headVisibleAboveBox;
  const boxBackRimY = boxTopY + 8;

  const boxTopRect: Rect2D = {
    x: boxX,
    y: boxTopY,
    w: boxW,
    h: boxTopH,
  };

  const boxFrontRect: Rect2D = {
    x: boxX,
    y: boxTopY + boxTopH - Math.round(boxTopH * 0.14),
    w: boxW,
    h: boxFrontH,
  };

  // 5개 구멍과 5개 지렛대 발판을 상자 폭 내부에 균등 분할 배치한다.
  const sidePad = Math.round(boxW * 0.045);
  const laneSpan = boxW - sidePad * 2;
  const laneStep = laneSpan / MOLE_HOLE_COUNT;

  const holes: HoleLayout[] = [];
  const levers: LeverLayout[] = [];
  const holeY = Math.round(boxTopY + boxTopH * 0.48);
  const holeRx = Math.round(Math.min(laneStep * 0.36, boxTopH * 0.44));
  const holeRy = Math.round(holeRx * 0.54);

  const leverBaseY = boxFrontRect.y + boxFrontRect.h - Math.round(leverH * 0.22);
  const leverVisualW = Math.round(Math.min(54, laneStep * 0.68));
  const hitW = Math.max(58, Math.floor(laneStep - 2));
  const hitH = Math.max(64, leverH + 26);

  for (let i = 0; i < MOLE_HOLE_COUNT; i += 1) {
    const cx = Math.round(boxX + sidePad + laneStep * (i + 0.5));
    holes.push({
      index: i,
      cx,
      cy: holeY,
      rx: holeRx,
      ry: holeRy,
    });

    const lx = Math.round(cx - leverVisualW * 0.5);
    levers.push({
      index: i,
      x: lx,
      y: leverBaseY,
      w: leverVisualW,
      h: leverH,
      hitRect: {
        x: Math.round(cx - hitW * 0.5),
        y: leverBaseY - 14,
        w: hitW,
        h: hitH,
      },
    });
  }

  // 우측 황동 잠금 걸쇠 (수동 재우기/깨우기)
  const latchW = isCompactMobile ? 16 : 20;
  const latchH = isCompactMobile ? 32 : 38;
  const latchRect: Rect2D = {
    x: boxX + boxW - Math.round(latchW * 0.35),
    y: Math.round(boxTopY + boxTopH * 0.52),
    w: latchW,
    h: latchH,
  };
  const latchHitRect: Rect2D = {
    x: latchRect.x - 16,
    y: latchRect.y - 12,
    w: Math.max(48, latchW + 28),
    h: Math.max(52, latchH + 22),
  };

  const headCenterX = Math.round(safeW * 0.5);
  const headCenterY = Math.round(assemblyTopY + headHeight * 0.5);
  const cat: CatAnchorLayout = {
    headCenterX,
    headCenterY,
    headWidth,
    headHeight,
    headHitRect: {
      x: Math.round(headCenterX - headWidth * 0.42),
      y: Math.round(assemblyTopY + headHeight * 0.08),
      w: Math.round(headWidth * 0.84),
      h: Math.round(headVisibleAboveBox * 0.92),
    },
    leftShoulderX: Math.round(headCenterX - headWidth * 0.27),
    rightShoulderX: Math.round(headCenterX + headWidth * 0.27),
    shoulderY: boxBackRimY + Math.max(16, Math.round(boxTopH * 0.22)),
  };

  return {
    viewportW: safeW,
    viewportH: safeH,
    isCompactMobile,
    boxTopRect,
    boxFrontRect,
    boxBackRimY,
    holes,
    levers,
    latchRect,
    latchHitRect,
    cat,
  };
}

export function hitTestLever(layout: CatBoxLayout, px: number, py: number): number | null {
  for (const lever of layout.levers) {
    if (pointInRect(px, py, lever.hitRect)) {
      return lever.index;
    }
  }
  return null;
}

export function hitTestLatch(layout: CatBoxLayout, px: number, py: number): boolean {
  return pointInRect(px, py, layout.latchHitRect);
}

export function hitTestCatHead(layout: CatBoxLayout, px: number, py: number): boolean {
  return pointInRect(px, py, layout.cat.headHitRect);
}
