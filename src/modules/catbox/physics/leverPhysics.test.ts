import { describe, expect, it } from 'vitest';
import {
  LEVER_FULL_DRAG_PX,
  LEVER_FULL_HOLD_MS,
  LEVER_PEEK_DEPTH,
  createLeverSystem,
} from './leverPhysics';

describe('leverPhysics', () => {
  it('짧은 탭은 빼꼼 깊이(0.18-0.55)를 유지하고 길게 누르거나 아래로 끌면 끝까지 올린다', () => {
    const sys = createLeverSystem();
    expect(sys.pressPointer(1, 2, 500)).toBe(true);

    // 100ms 시점까지는 빼꼼 영역에 머문다.
    for (let i = 0; i < 6; i += 1) sys.step(1 / 60);
    expect(sys.levers[2].targetDepth).toBeCloseTo(LEVER_PEEK_DEPTH, 2);
    expect(sys.levers[2].pressDepth).toBeGreaterThanOrEqual(0.18);
    expect(sys.levers[2].pressDepth).toBeLessThanOrEqual(0.55);

    // 240ms 이상 홀드하면 1.0(전체 돌출)으로 상승한다.
    for (let i = 0; i < Math.ceil(LEVER_FULL_HOLD_MS / 16) + 8; i += 1) {
      sys.step(1 / 60);
    }
    expect(sys.levers[2].targetDepth).toBe(1);
    expect(sys.levers[2].pressDepth).toBeGreaterThan(0.85);

    // 아래로 >= 22px 드래그해도 즉시 1.0 목표로 상승한다.
    sys.pressPointer(2, 0, 500);
    sys.movePointer(2, 500 + LEVER_FULL_DRAG_PX);
    expect(sys.levers[0].targetDepth).toBe(1);
  });

  it('멀티터치 2개 발판과 키보드 입력을 독립적으로 처리한다', () => {
    const sys = createLeverSystem();
    sys.pressPointer(10, 1, 400);
    sys.pressPointer(11, 4, 400);
    sys.setKeyPressed(3, true);

    for (let i = 0; i < 20; i += 1) sys.step(1 / 60);

    expect(sys.levers[1].isPressed).toBe(true);
    expect(sys.levers[4].isPressed).toBe(true);
    expect(sys.levers[3].isPressed).toBe(true);
    expect(sys.levers[0].isPressed).toBe(false);

    sys.releasePointer(10);
    sys.setKeyPressed(3, false);
    expect(sys.levers[1].isPressed).toBe(false);
    expect(sys.levers[3].isPressed).toBe(false);
    expect(sys.levers[4].isPressed).toBe(true);
  });

  it('고양이 타격 역반동(applyKickback) 시 발판 깊이가 즉시 급감한다', () => {
    const sys = createLeverSystem();
    sys.setKeyPressed(2, true);
    for (let i = 0; i < 30; i += 1) sys.step(1 / 60);
    const before = sys.levers[2].pressDepth;
    expect(before).toBeGreaterThan(0.9);

    sys.applyKickback(2, 1);
    for (let i = 0; i < 6; i += 1) sys.step(1 / 60);
    expect(sys.levers[2].pressDepth).toBeLessThan(before - 0.3);
  });
});
