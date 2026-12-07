import { MOLE_HOLE_COUNT } from '../layout/boxLayout';

export const LEVER_PEEK_DEPTH = 0.36;
export const LEVER_FULL_HOLD_MS = 240;
export const LEVER_FULL_DRAG_PX = 22;

export interface LeverState {
  readonly index: number;
  pressDepth: number;
  targetDepth: number;
  velocity: number;
  kickbackTimer: number;
  isPressed: boolean;
}

interface PointerHold {
  leverIndex: number;
  startY: number;
  holdMs: number;
  dragDepth: number;
}

interface KeyHold {
  holdMs: number;
}

export interface LeverSystem {
  readonly levers: readonly LeverState[];
  pressPointer(pointerId: number, leverIndex: number, y: number): boolean;
  movePointer(pointerId: number, y: number): void;
  releasePointer(pointerId: number): number | null;
  setKeyPressed(leverIndex: number, pressed: boolean): boolean;
  applyKickback(leverIndex: number, strength?: number): void;
  step(dtSeconds: number): readonly LeverState[];
  getDepths(): readonly number[];
  clearInputs(): void;
}

/**
 * 5개 원목 지렛대 발판의 깊이(빼꼼/전체), 멀티터치·키보드 병행 입력, 고양이 타격 역반동을 시뮬레이션한다.
 */
export function createLeverSystem(count = MOLE_HOLE_COUNT): LeverSystem {
  const levers: LeverState[] = Array.from({ length: count }, (_, index) => ({
    index,
    pressDepth: 0,
    targetDepth: 0,
    velocity: 0,
    kickbackTimer: 0,
    isPressed: false,
  }));

  const pointers = new Map<number, PointerHold>();
  const keys = new Map<number, KeyHold>();

  function recomputeTargets(): void {
    for (const lever of levers) {
      lever.isPressed = false;
      lever.targetDepth = 0;
    }

    for (const hold of pointers.values()) {
      const lever = levers[hold.leverIndex];
      if (!lever) continue;
      lever.isPressed = true;
      const holdTarget = hold.holdMs >= LEVER_FULL_HOLD_MS ? 1 : LEVER_PEEK_DEPTH;
      lever.targetDepth = Math.max(lever.targetDepth, hold.dragDepth, holdTarget);
    }

    for (const [leverIndex, hold] of keys.entries()) {
      const lever = levers[leverIndex];
      if (!lever) continue;
      lever.isPressed = true;
      const holdTarget = hold.holdMs >= LEVER_FULL_HOLD_MS ? 1 : LEVER_PEEK_DEPTH;
      lever.targetDepth = Math.max(lever.targetDepth, holdTarget);
    }
  }

  return {
    levers,

    pressPointer(pointerId, leverIndex, y) {
      if (leverIndex < 0 || leverIndex >= levers.length) return false;
      const wasPressed = levers[leverIndex].isPressed;
      pointers.set(pointerId, {
        leverIndex,
        startY: y,
        holdMs: 0,
        dragDepth: LEVER_PEEK_DEPTH,
      });
      recomputeTargets();
      return !wasPressed;
    },

    movePointer(pointerId, y) {
      const hold = pointers.get(pointerId);
      if (!hold) return;
      const dy = Math.max(0, y - hold.startY);
      const t = Math.min(1, dy / LEVER_FULL_DRAG_PX);
      hold.dragDepth = LEVER_PEEK_DEPTH + (1 - LEVER_PEEK_DEPTH) * t;
      recomputeTargets();
    },

    releasePointer(pointerId) {
      const hold = pointers.get(pointerId);
      if (!hold) return null;
      pointers.delete(pointerId);
      recomputeTargets();
      return hold.leverIndex;
    },

    setKeyPressed(leverIndex, pressed) {
      if (leverIndex < 0 || leverIndex >= levers.length) return false;
      if (pressed) {
        if (keys.has(leverIndex)) return false;
        const wasPressed = levers[leverIndex].isPressed;
        keys.set(leverIndex, { holdMs: 0 });
        recomputeTargets();
        return !wasPressed;
      }
      if (!keys.has(leverIndex)) return false;
      keys.delete(leverIndex);
      recomputeTargets();
      return true;
    },

    applyKickback(leverIndex, strength = 1) {
      const lever = levers[leverIndex];
      if (!lever) return;
      // 타격 시 발판이 강하게 튕겨 올라오며 손가락 아래로 반동을 전달하고 인형은 즉시 하강한다.
      lever.kickbackTimer = 0.24;
      lever.velocity = Math.min(lever.velocity, -9.5 * Math.max(0.4, strength));
      lever.pressDepth = Math.max(0, lever.pressDepth - 0.14 * strength);
    },

    step(dtSeconds) {
      const dt = Math.min(0.05, Math.max(0.001, dtSeconds));
      const dtMs = dt * 1000;

      for (const hold of pointers.values()) {
        hold.holdMs += dtMs;
      }
      for (const hold of keys.values()) {
        hold.holdMs += dtMs;
      }
      recomputeTargets();

      const stiffness = 210;
      const damping = 22;

      for (const lever of levers) {
        if (lever.kickbackTimer > 0) {
          lever.kickbackTimer = Math.max(0, lever.kickbackTimer - dt);
        }
        const effectiveTarget = lever.kickbackTimer > 0 ? 0 : lever.targetDepth;
        const accel = (effectiveTarget - lever.pressDepth) * stiffness - lever.velocity * damping;
        lever.velocity += accel * dt;
        lever.pressDepth = Math.min(1.06, Math.max(0, lever.pressDepth + lever.velocity * dt));
        if (
          effectiveTarget === 0 &&
          lever.pressDepth < 0.004 &&
          Math.abs(lever.velocity) < 0.02
        ) {
          lever.pressDepth = 0;
          lever.velocity = 0;
        }
      }

      return levers;
    },

    getDepths() {
      return levers.map((l) => Math.min(1, l.pressDepth));
    },

    clearInputs() {
      pointers.clear();
      keys.clear();
      recomputeTargets();
    },
  };
}
