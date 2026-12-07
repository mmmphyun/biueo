import type {
  BookColorId,
  BookHeightTier,
  BookModel,
  BookThicknessTier,
  SpineMotif,
} from '../../../types/contracts';
import {
  BOOK_THICKNESS_RATIOS,
  COMPARTMENT_SIDE_MARGIN,
} from '../data/bookPalette';
import {
  computeBookSlotNormX,
  computeBookSlotRects,
  computeCompartmentFreeZones,
  type CompartmentRect,
  type ShelfLayoutGeometry,
} from '../layout/shelfLayout';
import {
  canCompartmentFit,
  computeInsertionPreview,
  type InsertionPreview,
  type KinematicBookPose,
} from '../physics/slotSystem';

export type KeyboardDirection = 'left' | 'right' | 'up' | 'down' | 'home' | 'end';

export interface KeyboardGrabTarget {
  readonly compartmentIndex: number;
  readonly insertIndex: number;
}

export const BOOK_COLOR_LABELS_KO: Record<BookColorId, string> = {
  coral: '코랄',
  salmon: '살몬',
  butter: '버터',
  olive: '올리브',
  sage: '세이지',
  slate: '슬레이트',
  oat: '오트',
  cream: '크림',
  charcoal: '차콜',
};

export const BOOK_HEIGHT_LABELS_KO: Record<BookHeightTier, string> = {
  0: '낮음',
  1: '보통',
  2: '높음',
  3: '가장 높음',
};

export const BOOK_THICKNESS_LABELS_KO: Record<BookThicknessTier, string> = {
  0: '얇음',
  1: '보통',
  2: '두꺼움',
};

export const BOOK_MOTIF_LABELS_KO: Record<SpineMotif, string> = {
  diamond: '다이아',
  bands: '줄무늬',
  stitch: '스티치',
  wave: '물결',
  dots: '점무늬',
  plain: '민무늬',
};

export function getOrderedCompartmentBooks(
  books: readonly BookModel[],
  compartmentIndex: number,
  excludeBookId?: string
): BookModel[] {
  return books
    .filter(
      (b) =>
        b.id !== excludeBookId && b.placement?.compartmentIndex === compartmentIndex
    )
    .sort(
      (a, b) =>
        (a.placement?.orderInCompartment ?? 0) - (b.placement?.orderInCompartment ?? 0)
    );
}

/**
 * 데스크 위에 놓인 미배치 책 ID를 시각적 위->아래(60px 행 밴드), 좌->우 순서로 정렬한다.
 */
export function getOrderedDeskBookIds(
  books: readonly BookModel[],
  poses: ReadonlyMap<string, KinematicBookPose>
): string[] {
  return books
    .filter((b) => b.placement === null)
    .sort((a, b) => {
      const pa = poses.get(a.id);
      const pb = poses.get(b.id);
      if (!pa && !pb) return a.id.localeCompare(b.id);
      if (!pa) return 1;
      if (!pb) return -1;
      const rowDiff = Math.round(pa.y / 60) - Math.round(pb.y / 60);
      if (rowDiff !== 0) return rowDiff;
      const xDiff = pa.x - pb.x;
      if (Math.abs(xDiff) > 0.5) return xDiff;
      return a.id.localeCompare(b.id);
    })
    .map((b) => b.id);
}

/**
 * 시각 격자 칸 순서(0..N-1) -> 데스크 미배치 책 순서로 전체 탐색 ID 목록을 반환한다.
 */
export function getOrderedBrowsableBookIds(
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry,
  poses: ReadonlyMap<string, KinematicBookPose>
): string[] {
  const ordered: string[] = [];
  for (const comp of layout.compartments) {
    for (const book of getOrderedCompartmentBooks(books, comp.index)) {
      ordered.push(book.id);
    }
  }
  for (const deskId of getOrderedDeskBookIds(books, poses)) {
    ordered.push(deskId);
  }
  return ordered;
}

/**
 * 키보드 탐색 진입 시 미배치 책이 있으면 첫 번째 데스크 책을, 모두 꽂혀 있으면 0번 칸 첫 책을 우선 선택한다.
 */
export function pickInitialFocusBookId(
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry,
  poses: ReadonlyMap<string, KinematicBookPose>
): string | null {
  const deskIds = getOrderedDeskBookIds(books, poses);
  if (deskIds.length > 0) return deskIds[0];
  const all = getOrderedBrowsableBookIds(books, layout, poses);
  return all[0] ?? null;
}

function pickNearestColumnCompartmentInRow(
  row: number,
  targetCol: number,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry
): CompartmentRect | null {
  const rowComps = layout.compartments.filter((c) => c.row === row);
  let best: CompartmentRect | null = null;
  let bestColDist = Number.POSITIVE_INFINITY;

  for (const comp of rowComps) {
    if (getOrderedCompartmentBooks(books, comp.index).length === 0) continue;
    const dist = Math.abs(comp.col - targetCol);
    if (dist < bestColDist) {
      bestColDist = dist;
      best = comp;
    }
  }
  return best;
}

/**
 * 탐색 모드에서 방향키 입력에 따라 다음 책 포커스 ID를 계산한다.
 */
export function stepBrowseFocus(
  currentBookId: string | null,
  direction: KeyboardDirection,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry,
  poses: ReadonlyMap<string, KinematicBookPose>
): string | null {
  const allIds = getOrderedBrowsableBookIds(books, layout, poses);
  if (allIds.length === 0) return null;

  if (direction === 'home') return allIds[0];
  if (direction === 'end') return allIds[allIds.length - 1];

  if (!currentBookId || !allIds.includes(currentBookId)) {
    return pickInitialFocusBookId(books, layout, poses);
  }

  if (direction === 'left' || direction === 'right') {
    const idx = allIds.indexOf(currentBookId);
    const delta = direction === 'right' ? 1 : -1;
    return allIds[(idx + delta + allIds.length) % allIds.length];
  }

  const currentBook = books.find((b) => b.id === currentBookId);
  const deskIds = getOrderedDeskBookIds(books, poses);
  const rows = layout.renderRows;

  // 데스크 위 책에서 위/아래 이동 시 최하단 또는 최상단 비어 있지 않은 책장 행으로 연결한다.
  if (!currentBook?.placement) {
    const pose = poses.get(currentBookId);
    const approxCol = pose
      ? Math.max(
          0,
          Math.min(
            layout.renderCols - 1,
            Math.floor(
              ((pose.x - layout.innerRect.x) / Math.max(1, layout.innerRect.w)) *
                layout.renderCols
            )
          )
        )
      : Math.floor(layout.renderCols / 2);

    const rowOrder =
      direction === 'up'
        ? Array.from({ length: rows }, (_, i) => rows - 1 - i)
        : Array.from({ length: rows }, (_, i) => i);

    for (const r of rowOrder) {
      const comp = pickNearestColumnCompartmentInRow(r, approxCol, books, layout);
      if (comp) {
        const list = getOrderedCompartmentBooks(books, comp.index);
        if (list.length > 0) return list[0].id;
      }
    }
    return currentBookId;
  }

  const currentComp = layout.compartments[currentBook.placement.compartmentIndex];
  if (!currentComp) return currentBookId;

  const stepRow = direction === 'down' ? 1 : -1;
  let r = currentComp.row + stepRow;

  while (r >= 0 && r < rows) {
    const comp = pickNearestColumnCompartmentInRow(r, currentComp.col, books, layout);
    if (comp) {
      const list = getOrderedCompartmentBooks(books, comp.index);
      const clampedOrder = Math.min(
        list.length - 1,
        currentBook.placement.orderInCompartment
      );
      return list[Math.max(0, clampedOrder)].id;
    }
    r += stepRow;
  }

  // 책장 위/아래 경계를 넘으면 데스크 책으로 이동하거나 반대편 행으로 순환한다.
  if (deskIds.length > 0) {
    return direction === 'down' ? deskIds[0] : deskIds[deskIds.length - 1];
  }

  const wrapOrder =
    direction === 'down'
      ? Array.from({ length: rows }, (_, i) => i)
      : Array.from({ length: rows }, (_, i) => rows - 1 - i);
  for (const wr of wrapOrder) {
    const comp = pickNearestColumnCompartmentInRow(wr, currentComp.col, books, layout);
    if (comp) {
      const list = getOrderedCompartmentBooks(books, comp.index);
      const clampedOrder = Math.min(
        list.length - 1,
        currentBook.placement.orderInCompartment
      );
      return list[Math.max(0, clampedOrder)].id;
    }
  }

  return currentBookId;
}

function getFittingCompartments(
  book: BookModel,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry
): CompartmentRect[] {
  return layout.compartments.filter((comp) => {
    const existing = getOrderedCompartmentBooks(books, comp.index, book.id);
    return canCompartmentFit(existing, book, comp);
  });
}

/**
 * 책을 키보드로 집었을 때 첫 삽입 프리뷰 목표 칸·인덱스를 결정한다.
 */
export function findInitialGrabTarget(
  book: BookModel,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry
): KeyboardGrabTarget | null {
  if (book.placement !== null) {
    const comp = layout.compartments[book.placement.compartmentIndex];
    if (comp) {
      const existing = getOrderedCompartmentBooks(books, comp.index, book.id);
      if (canCompartmentFit(existing, book, comp)) {
        return {
          compartmentIndex: comp.index,
          insertIndex: Math.max(
            0,
            Math.min(existing.length, book.placement.orderInCompartment)
          ),
        };
      }
    }
  }

  const fitting = getFittingCompartments(book, books, layout);
  if (fitting.length === 0) return null;
  const firstComp = fitting[0];
  const existing = getOrderedCompartmentBooks(books, firstComp.index, book.id);
  return {
    compartmentIndex: firstComp.index,
    insertIndex: existing.length,
  };
}

/**
 * 집기 상태에서 방향키 입력에 따라 다음 칸·삽입 슬롯 목표를 계산한다.
 */
export function stepGrabTarget(
  current: KeyboardGrabTarget | null,
  direction: KeyboardDirection,
  book: BookModel,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry
): KeyboardGrabTarget | null {
  const fitting = getFittingCompartments(book, books, layout);
  if (fitting.length === 0) return null;

  if (!current || !fitting.some((c) => c.index === current.compartmentIndex)) {
    return findInitialGrabTarget(book, books, layout);
  }

  if (direction === 'home') {
    const first = fitting[0];
    return { compartmentIndex: first.index, insertIndex: 0 };
  }
  if (direction === 'end') {
    const last = fitting[fitting.length - 1];
    const existing = getOrderedCompartmentBooks(books, last.index, book.id);
    return { compartmentIndex: last.index, insertIndex: existing.length };
  }

  const currentExisting = getOrderedCompartmentBooks(
    books,
    current.compartmentIndex,
    book.id
  );

  if (direction === 'left' || direction === 'right') {
    const delta = direction === 'right' ? 1 : -1;
    const nextIdx = current.insertIndex + delta;
    if (nextIdx >= 0 && nextIdx <= currentExisting.length) {
      return {
        compartmentIndex: current.compartmentIndex,
        insertIndex: nextIdx,
      };
    }

    const fitPos = fitting.findIndex((c) => c.index === current.compartmentIndex);
    const nextComp = fitting[(fitPos + delta + fitting.length) % fitting.length];
    const nextExisting = getOrderedCompartmentBooks(books, nextComp.index, book.id);
    return {
      compartmentIndex: nextComp.index,
      insertIndex: direction === 'right' ? 0 : nextExisting.length,
    };
  }

  const currentComp = layout.compartments[current.compartmentIndex];
  const rows = layout.renderRows;
  const rowStep = direction === 'down' ? 1 : -1;

  for (let offset = 1; offset <= rows; offset += 1) {
    const candidateRow = (currentComp.row + rowStep * offset + rows) % rows;
    const rowFits = fitting.filter((c) => c.row === candidateRow);
    if (rowFits.length === 0) continue;

    let bestComp = rowFits[0];
    let bestDist = Math.abs(bestComp.col - currentComp.col);
    for (const c of rowFits) {
      const dist = Math.abs(c.col - currentComp.col);
      if (dist < bestDist) {
        bestDist = dist;
        bestComp = c;
      }
    }
    const targetExisting = getOrderedCompartmentBooks(books, bestComp.index, book.id);
    return {
      compartmentIndex: bestComp.index,
      insertIndex: Math.max(0, Math.min(targetExisting.length, current.insertIndex)),
    };
  }

  return current;
}

/**
 * 키보드 목표 슬롯(compartmentIndex, insertIndex)을 기존 slotSystem의 InsertionPreview로 변환한다.
 */
export function buildKeyboardInsertionPreview(
  book: BookModel,
  target: KeyboardGrabTarget,
  books: readonly BookModel[],
  layout: ShelfLayoutGeometry
): InsertionPreview | null {
  const comp = layout.compartments[target.compartmentIndex];
  if (!comp) return null;

  const existing = getOrderedCompartmentBooks(books, comp.index, book.id);
  if (!canCompartmentFit(existing, book, comp)) return null;

  const centerY = comp.y + comp.h * 0.5;
  const hasFallen = existing.some((b) => b.placement?.fallenDir !== undefined);

  let targetCenterX: number;
  if (existing.length === 0) {
    targetCenterX = comp.x + comp.w * 0.5;
  } else if (hasFallen) {
    // 쓰러진 책이 있으면 자유 구간의 가용 중심 범위 안에서 삽입 비율에 맞게 목표 좌표를 잡는다.
    const zones = computeCompartmentFreeZones(existing, comp);
    const uprightBooks = existing.filter((b) => b.placement?.fallenDir === undefined);
    const normXMap = computeBookSlotNormX(existing);
    const widthNorm = BOOK_THICKNESS_RATIOS[book.thicknessTier];
    const fittingZones = zones.filter((zone) => {
      const zoneBooks = uprightBooks.filter((ub) => {
        const nx = normXMap.get(ub.id) ?? COMPARTMENT_SIDE_MARGIN;
        const cx = nx + BOOK_THICKNESS_RATIOS[ub.thicknessTier] * 0.5;
        return cx >= zone.minX - 0.02 && cx <= zone.maxX + 0.02;
      });
      const used = zoneBooks.reduce(
        (sum, b) => sum + BOOK_THICKNESS_RATIOS[b.thicknessTier],
        0
      );
      return used + widthNorm + zoneBooks.length * 0.012 <= zone.maxX - zone.minX + 1e-6;
    });
    const ratio = existing.length > 0 ? target.insertIndex / existing.length : 0.5;
    if (fittingZones.length > 0) {
      const zoneIdx = Math.min(
        fittingZones.length - 1,
        Math.floor(ratio * fittingZones.length)
      );
      const chosen = fittingZones[zoneIdx];
      const normX = chosen.minX + (chosen.maxX - chosen.minX) * ratio;
      targetCenterX = comp.x + normX * comp.w;
    } else {
      targetCenterX = comp.x + comp.w * 0.5;
    }
  } else {
    const rects = computeBookSlotRects(existing, comp);
    const clampedIdx = Math.max(0, Math.min(existing.length, target.insertIndex));
    if (clampedIdx === 0) {
      const firstRect = rects.get(existing[0].id);
      targetCenterX = firstRect ? firstRect.x - 2 : comp.x + 2;
    } else if (clampedIdx >= existing.length) {
      const lastRect = rects.get(existing[existing.length - 1].id);
      targetCenterX = lastRect ? lastRect.x + lastRect.w + 2 : comp.x + comp.w - 2;
    } else {
      const leftRect = rects.get(existing[clampedIdx - 1].id);
      const rightRect = rects.get(existing[clampedIdx].id);
      if (leftRect && rightRect) {
        targetCenterX = (leftRect.x + leftRect.w * 0.5 + rightRect.x + rightRect.w * 0.5) * 0.5;
      } else {
        targetCenterX = comp.x + comp.w * 0.5;
      }
    }
  }

  const clampedX = Math.max(comp.x + 1, Math.min(comp.x + comp.w - 1, targetCenterX));
  return computeInsertionPreview(book, clampedX, centerY, books, layout);
}

/**
 * 스크린리더 안내용 책 정보 문자열을 생성한다. 질서 점수·축하 라벨은 절대 포함하지 않는다.
 */
export function describeBookForAria(
  book: BookModel,
  layout: ShelfLayoutGeometry
): string {
  const color = BOOK_COLOR_LABELS_KO[book.colorId];
  const height = BOOK_HEIGHT_LABELS_KO[book.heightTier];
  const thickness = BOOK_THICKNESS_LABELS_KO[book.thicknessTier];
  const motif = BOOK_MOTIF_LABELS_KO[book.motif];
  const noteState = book.note !== null ? '메모 있음' : '메모 없음';

  if (book.placement === null) {
    return `책상 위 ${color} 책, 높이 ${height}, 두께 ${thickness}, ${motif} 무늬, ${noteState}`;
  }

  const comp = layout.compartments[book.placement.compartmentIndex];
  const row = comp ? comp.row + 1 : 1;
  const col = comp ? comp.col + 1 : 1;
  const order = book.placement.orderInCompartment + 1;
  const fallenText = book.placement.fallenDir !== undefined ? ', 쓰러짐' : '';

  return `${row}행 ${col}칸 ${order}번째 ${color} 책, 높이 ${height}, 두께 ${thickness}, ${motif} 무늬${fallenText}, ${noteState}`;
}

/**
 * 집기 상태에서 목표 칸·순번을 스크린리더용 한국어 위치로 서술한다.
 */
export function describeGrabTargetForAria(
  target: KeyboardGrabTarget,
  layout: ShelfLayoutGeometry
): string {
  const comp = layout.compartments[target.compartmentIndex];
  const row = comp ? comp.row + 1 : 1;
  const col = comp ? comp.col + 1 : 1;
  return `${row}행 ${col}칸 ${target.insertIndex + 1}번째 자리`;
}
