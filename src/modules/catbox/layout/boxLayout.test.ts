import { describe, expect, it } from 'vitest';
import {
  MOLE_HOLE_COUNT,
  computeCatBoxLayout,
  hitTestCatHead,
  hitTestLatch,
  hitTestLever,
} from './boxLayout';

describe('boxLayout', () => {
  it.each([
    { label: '데스크톱 1440×900', w: 1440, h: 900 },
    { label: '모바일 390×844', w: 390, h: 844 },
  ])('$label 에서 5개 구멍·발판 무겹침 및 최소 터치 규격을 만족한다', ({ w, h }) => {
    const layout = computeCatBoxLayout(w, h);

    expect(layout.holes).toHaveLength(MOLE_HOLE_COUNT);
    expect(layout.levers).toHaveLength(MOLE_HOLE_COUNT);

    // 모든 구멍은 상자 윗면 안에 위치해야 한다.
    for (const hole of layout.holes) {
      expect(hole.cx - hole.rx).toBeGreaterThanOrEqual(layout.boxTopRect.x);
      expect(hole.cx + hole.rx).toBeLessThanOrEqual(layout.boxTopRect.x + layout.boxTopRect.w);
      expect(hole.cy - hole.ry).toBeGreaterThanOrEqual(layout.boxTopRect.y);
      expect(hole.cy + hole.ry).toBeLessThanOrEqual(layout.boxTopRect.y + layout.boxTopRect.h);
    }

    // 발판 터치 히트박스는 최소 58×64px이며 인접 발판과 겹치지 않아야 한다.
    for (let i = 0; i < layout.levers.length; i += 1) {
      const curr = layout.levers[i].hitRect;
      expect(curr.w).toBeGreaterThanOrEqual(58);
      expect(curr.h).toBeGreaterThanOrEqual(64);
      if (i > 0) {
        const prev = layout.levers[i - 1].hitRect;
        expect(curr.x).toBeGreaterThanOrEqual(prev.x + prev.w);
      }
    }

    // 측면 황동 걸쇠 터치 영역도 44×44px 이상을 보장한다.
    expect(layout.latchHitRect.w).toBeGreaterThanOrEqual(44);
    expect(layout.latchHitRect.h).toBeGreaterThanOrEqual(44);

    // 고양이 어깨 피벗은 상자 뒷벽(boxBackRimY) 아래에 숨겨진다.
    expect(layout.cat.shoulderY).toBeGreaterThan(layout.boxBackRimY);
  });

  it('발판, 걸쇠, 고양이 머리 히트 테스트가 정확히 동작한다', () => {
    const layout = computeCatBoxLayout(1440, 900);
    const lever2 = layout.levers[2].hitRect;
    expect(hitTestLever(layout, lever2.x + lever2.w * 0.5, lever2.y + lever2.h * 0.5)).toBe(2);
    expect(hitTestLever(layout, 10, 10)).toBeNull();

    const latch = layout.latchHitRect;
    expect(hitTestLatch(layout, latch.x + latch.w * 0.5, latch.y + latch.h * 0.5)).toBe(true);
    expect(hitTestLatch(layout, 10, 10)).toBe(false);

    const head = layout.cat.headHitRect;
    expect(hitTestCatHead(layout, head.x + head.w * 0.5, head.y + head.h * 0.5)).toBe(true);
    expect(hitTestCatHead(layout, 10, 10)).toBe(false);
  });
});
