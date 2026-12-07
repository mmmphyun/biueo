import { MOLE_HOLE_COUNT } from '../layout/boxLayout';

export type CatBehaviorState =
  | 'WATCHING_IDLE'
  | 'PEEK_CURIOUS'
  | 'AMBUSH_WAIT'
  | 'CONFUSED_DUAL'
  | 'WINDUP_POUNCE'
  | 'BAT_STRIKE'
  | 'MISS_LOOK_IN_HOLE'
  | 'DROWSY_BLINK'
  | 'SLEEPING_ON_BOX';

export type CatArmSide = 'none' | 'left' | 'right';
export type CatArmPhase = 'rest' | 'windup' | 'strike' | 'miss_tap';

export type CatBehaviorEvent =
  | { readonly type: 'strike'; readonly holeIndex: number; readonly hitMole: boolean }
  | { readonly type: 'sleep_enter' }
  | { readonly type: 'wake' }
  | { readonly type: 'blink' };

export interface CatRenderPose {
  readonly state: CatBehaviorState;
  readonly headOffsetX: number; // 정규화 머리 이동 (-1 .. 1)
  readonly headOffsetY: number; // 정규화 수직 이동 (잠들 때 아래로 +0.16)
  readonly headTiltRad: number;
  readonly earAngleL: number;
  readonly earAngleR: number;
  readonly gazeX: number; // -1 .. 1
  readonly gazeY: number; // -1 .. 1
  readonly pupilScale: number; // 0.85 .. 1.24
  readonly eyelidClose: number; // 0 (열림) .. 1 (완전히 감김)
  readonly activeArm: CatArmSide;
  readonly armPhase: CatArmPhase;
  readonly armProgress: number; // 0 .. 1
  readonly targetHoleIndex: number;
  readonly isSleeping: boolean;
  readonly breathPhase: number;
}

export interface CatStateMachine {
  readonly state: CatBehaviorState;
  readonly pose: CatRenderPose;
  toggleSleep(): void;
  step(dtSeconds: number, leverDepths: readonly number[]): readonly CatBehaviorEvent[];
}

export const IDLE_TO_SLEEP_SECONDS = 12;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function approachExp(current: number, target: number, rate: number, dt: number): number {
  const alpha = 1 - Math.exp(-rate * dt);
  return current + (target - current) * alpha;
}

function holeToGazeX(holeIndex: number): number {
  return ((holeIndex / Math.max(1, MOLE_HOLE_COUNT - 1)) - 0.5) * 1.8;
}

/**
 * 9상태 고양이 호기심·매복·혼란·잠듦 행동 상태 머신.
 * 시드/RNG 주입이 가능해 단위 테스트에서 모든 전이를 결정론적으로 검증할 수 있다.
 */
export function createCatStateMachine(rng: () => number = Math.random): CatStateMachine {
  let state: CatBehaviorState = 'WATCHING_IDLE';
  let stateTime = 0;
  let idleSeconds = 0;
  let nextMicroBlinkSec = 3.2 + rng() * 2.5;
  let microBlinkTimer = 0;

  let targetHoleIndex = 2;
  let dualHoles: number[] = [1, 3];
  let lastStruckHole = -1;
  let consecutiveSameHoleCount = 0;
  let ambushHoleIndex = -1;
  let windupDuration = 0.30;
  let fromAmbush = false;
  let strikeEmitted = false;
  let manualSleepRequested = false;
  let activeArm: CatArmSide = 'none';
  let lastCenterArm: 'left' | 'right' = 'right';

  // 스프링·추종 보간 변수 (머리와 귀가 일체감 있게 시간차 반응하도록 연동한다)
  let headOffsetX = 0;
  let headOffsetY = 0;
  let headTiltRad = 0;
  let earAngleL = 0;
  let earAngleR = 0;
  let gazeX = 0;
  let gazeY = 0.35;
  let pupilScale = 0.96;
  let eyelidClose = 0;
  let breathPhase = 0;

  function chooseArmForHole(holeIndex: number): 'left' | 'right' {
    if (holeIndex <= 1) return 'left';
    if (holeIndex >= 3) return 'right';
    lastCenterArm = lastCenterArm === 'left' ? 'right' : 'left';
    return lastCenterArm;
  }

  function transitionTo(next: CatBehaviorState, events: CatBehaviorEvent[]): void {
    const wasSleeping = state === 'SLEEPING_ON_BOX';
    state = next;
    stateTime = 0;

    if (next === 'SLEEPING_ON_BOX' && !wasSleeping) {
      events.push({ type: 'sleep_enter' });
    } else if (wasSleeping && next !== 'SLEEPING_ON_BOX') {
      events.push({ type: 'wake' });
    }
  }

  function getActiveHoles(leverDepths: readonly number[], threshold: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < leverDepths.length; i += 1) {
      if (leverDepths[i] >= threshold) {
        out.push(i);
      }
    }
    return out;
  }

  const machine: CatStateMachine = {
    get state() {
      return state;
    },

    get pose(): CatRenderPose {
      const armPhase: CatArmPhase =
        state === 'WINDUP_POUNCE'
          ? 'windup'
          : state === 'BAT_STRIKE'
            ? 'strike'
            : state === 'MISS_LOOK_IN_HOLE'
              ? 'miss_tap'
              : 'rest';

      const armProgress =
        state === 'WINDUP_POUNCE'
          ? clamp(stateTime / Math.max(0.08, windupDuration), 0, 1)
          : state === 'BAT_STRIKE'
            ? clamp(stateTime / 0.28, 0, 1)
            : state === 'MISS_LOOK_IN_HOLE'
              ? clamp(stateTime / 0.26, 0, 1)
              : 0;

      return {
        state,
        headOffsetX,
        headOffsetY,
        headTiltRad,
        earAngleL,
        earAngleR,
        gazeX,
        gazeY,
        pupilScale,
        eyelidClose,
        activeArm,
        armPhase,
        armProgress,
        targetHoleIndex,
        isSleeping: state === 'SLEEPING_ON_BOX',
        breathPhase,
      };
    },

    toggleSleep() {
      if (state === 'SLEEPING_ON_BOX' || state === 'DROWSY_BLINK') {
        manualSleepRequested = false;
        idleSeconds = 0;
        const events: CatBehaviorEvent[] = [];
        transitionTo('WATCHING_IDLE', events);
      } else {
        manualSleepRequested = true;
        const events: CatBehaviorEvent[] = [];
        transitionTo('DROWSY_BLINK', events);
      }
    },

    step(dtSeconds, leverDepths) {
      const dt = clamp(dtSeconds, 0.001, 0.05);
      const events: CatBehaviorEvent[] = [];
      stateTime += dt;
      breathPhase += dt * (state === 'SLEEPING_ON_BOX' ? 0.78 : 1.5);

      const activePeekHoles = getActiveHoles(leverDepths, 0.18);
      const activeDeepHoles = getActiveHoles(leverDepths, 0.56);

      // 수면 중이거나 조는 중에도 사용자가 발판을 누르면 즉시 깨어난다.
      if (
        (state === 'DROWSY_BLINK' || state === 'SLEEPING_ON_BOX') &&
        activePeekHoles.length > 0
      ) {
        manualSleepRequested = false;
        idleSeconds = 0;
        activeArm = 'none';
        transitionTo('WATCHING_IDLE', events);
      }

      switch (state) {
        case 'WATCHING_IDLE': {
          activeArm = 'none';
          if (activePeekHoles.length === 0) {
            idleSeconds += dt;
            if (microBlinkTimer > 0) {
              microBlinkTimer = Math.max(0, microBlinkTimer - dt);
            } else if (stateTime >= nextMicroBlinkSec) {
              microBlinkTimer = 0.18;
              nextMicroBlinkSec = stateTime + 3.4 + rng() * 3.0;
              events.push({ type: 'blink' });
            }
            if (idleSeconds >= IDLE_TO_SLEEP_SECONDS) {
              manualSleepRequested = false;
              transitionTo('DROWSY_BLINK', events);
            }
          } else {
            idleSeconds = 0;
            if (activePeekHoles.length >= 2) {
              dualHoles = activePeekHoles.slice(0, 2);
              targetHoleIndex = dualHoles[0];
              transitionTo('CONFUSED_DUAL', events);
            } else {
              targetHoleIndex = activePeekHoles[0];
              if (activeDeepHoles.length > 0) {
                fromAmbush = false;
                windupDuration = 0.26 + rng() * 0.10;
                activeArm = chooseArmForHole(targetHoleIndex);
                transitionTo('WINDUP_POUNCE', events);
              } else {
                transitionTo('PEEK_CURIOUS', events);
              }
            }
          }
          break;
        }

        case 'PEEK_CURIOUS': {
          activeArm = 'none';
          idleSeconds = 0;
          if (activePeekHoles.length >= 2) {
            dualHoles = activePeekHoles.slice(0, 2);
            transitionTo('CONFUSED_DUAL', events);
          } else if (activePeekHoles.length === 0) {
            transitionTo('WATCHING_IDLE', events);
          } else {
            targetHoleIndex = activePeekHoles[0];
            if (leverDepths[targetHoleIndex] > 0.55) {
              fromAmbush = false;
              windupDuration = 0.25 + rng() * 0.10;
              activeArm = chooseArmForHole(targetHoleIndex);
              transitionTo('WINDUP_POUNCE', events);
            }
          }
          break;
        }

        case 'AMBUSH_WAIT': {
          activeArm = 'none';
          targetHoleIndex = ambushHoleIndex;
          if (activePeekHoles.length >= 2) {
            dualHoles = activePeekHoles.slice(0, 2);
            transitionTo('CONFUSED_DUAL', events);
          } else if (leverDepths[ambushHoleIndex] >= 0.22) {
            // 매복 중인 구멍이 올라오면 훨씬 짧은 예비 동작 후 빠르게 내려친다.
            fromAmbush = true;
            windupDuration = 0.11;
            activeArm = chooseArmForHole(ambushHoleIndex);
            transitionTo('WINDUP_POUNCE', events);
          } else if (activePeekHoles.length === 1 && activePeekHoles[0] !== ambushHoleIndex) {
            targetHoleIndex = activePeekHoles[0];
            transitionTo('PEEK_CURIOUS', events);
          } else if (stateTime >= 3.6) {
            ambushHoleIndex = -1;
            transitionTo('WATCHING_IDLE', events);
          }
          break;
        }

        case 'CONFUSED_DUAL': {
          activeArm = 'none';
          idleSeconds = 0;
          if (activePeekHoles.length === 0) {
            transitionTo('WATCHING_IDLE', events);
          } else if (stateTime >= 0.45) {
            const pickIdx = Math.min(
              activePeekHoles.length - 1,
              Math.floor(rng() * activePeekHoles.length)
            );
            targetHoleIndex = activePeekHoles[pickIdx];
            fromAmbush = false;
            windupDuration = 0.24 + rng() * 0.08;
            activeArm = chooseArmForHole(targetHoleIndex);
            transitionTo('WINDUP_POUNCE', events);
          }
          break;
        }

        case 'WINDUP_POUNCE': {
          idleSeconds = 0;
          if ((leverDepths[targetHoleIndex] ?? 0) < 0.16) {
            // 타격 직전에 사용자가 발판을 내리면 허당 톡 후 구멍 안을 갸웃 살핀다.
            strikeEmitted = false;
            transitionTo('MISS_LOOK_IN_HOLE', events);
            break;
          }
          if (stateTime >= windupDuration) {
            strikeEmitted = false;
            transitionTo('BAT_STRIKE', events);
          }
          break;
        }

        case 'BAT_STRIKE': {
          idleSeconds = 0;
          const progress = stateTime / 0.28;
          if (!strikeEmitted && progress >= 0.38) {
            strikeEmitted = true;
            const hitMole = (leverDepths[targetHoleIndex] ?? 0) >= 0.22;
            events.push({ type: 'strike', holeIndex: targetHoleIndex, hitMole });

            if (targetHoleIndex === lastStruckHole) {
              consecutiveSameHoleCount += 1;
            } else {
              lastStruckHole = targetHoleIndex;
              consecutiveSameHoleCount = 1;
            }
          }
          if (stateTime >= 0.28) {
            activeArm = 'none';
            if (!fromAmbush && consecutiveSameHoleCount >= 2 && rng() < 0.72) {
              ambushHoleIndex = targetHoleIndex;
              transitionTo('AMBUSH_WAIT', events);
            } else {
              transitionTo('WATCHING_IDLE', events);
            }
          }
          break;
        }

        case 'MISS_LOOK_IN_HOLE': {
          idleSeconds = 0;
          if (!strikeEmitted && stateTime >= 0.12) {
            strikeEmitted = true;
            events.push({ type: 'strike', holeIndex: targetHoleIndex, hitMole: false });
          }
          if (stateTime >= 0.28) {
            activeArm = 'none';
          }
          if (activeDeepHoles.length > 0 && stateTime >= 0.34) {
            targetHoleIndex = activeDeepHoles[0];
            fromAmbush = false;
            windupDuration = 0.24;
            activeArm = chooseArmForHole(targetHoleIndex);
            transitionTo('WINDUP_POUNCE', events);
          } else if (stateTime >= 0.95) {
            transitionTo('WATCHING_IDLE', events);
          }
          break;
        }

        case 'DROWSY_BLINK': {
          activeArm = 'none';
          const drowsyDuration = manualSleepRequested ? 0.85 : 1.9;
          if (stateTime >= drowsyDuration) {
            manualSleepRequested = false;
            transitionTo('SLEEPING_ON_BOX', events);
          }
          break;
        }

        case 'SLEEPING_ON_BOX': {
          activeArm = 'none';
          break;
        }
      }

      // 상태별 목표 포즈 계산 및 부드러운 스프링 보간
      let targetX = 0;
      let targetY = Math.sin(breathPhase) * 0.015;
      let targetTilt = 0;
      let targetEarL = 0;
      let targetEarR = 0;
      let targetGazeX = 0;
      let targetGazeY = 0.36;
      let targetPupil = 0.96;
      let targetEyelid = 0;

      if (state === 'WATCHING_IDLE') {
        targetEyelid = microBlinkTimer > 0 ? 1 : 0;
        targetGazeX = Math.sin(breathPhase * 0.35) * 0.18;
      } else if (state === 'PEEK_CURIOUS') {
        const gx = holeToGazeX(targetHoleIndex);
        targetX = gx * 0.22;
        targetY = 0.04;
        targetTilt = gx * 0.12;
        targetEarL = 0.06 + targetTilt * 0.45;
        targetEarR = -0.06 + targetTilt * 0.45;
        targetGazeX = gx;
        targetGazeY = 0.56;
        targetPupil = 1.12;
      } else if (state === 'AMBUSH_WAIT') {
        const gx = holeToGazeX(ambushHoleIndex);
        targetX = gx * 0.26;
        targetY = 0.11;
        targetTilt = gx * 0.06;
        targetEarL = -0.14;
        targetEarR = 0.14;
        targetGazeX = gx;
        targetGazeY = 0.62;
        targetPupil = 1.18;
      } else if (state === 'CONFUSED_DUAL') {
        const toggle = Math.floor(stateTime / 0.18) % 2;
        const focusHole = dualHoles[toggle] ?? targetHoleIndex;
        const gx = holeToGazeX(focusHole);
        targetX = gx * 0.16;
        targetTilt = gx * 0.14;
        targetEarL = 0.10 * (toggle === 0 ? 1 : -0.4);
        targetEarR = -0.10 * (toggle === 1 ? 1 : -0.4);
        targetGazeX = gx;
        targetGazeY = 0.48;
        targetPupil = 1.14;
      } else if (state === 'WINDUP_POUNCE') {
        const gx = holeToGazeX(targetHoleIndex);
        targetX = gx * 0.28;
        targetY = 0.09;
        targetTilt = -gx * 0.08;
        // 마징가 귀: 타격 직전 귀가 옆으로 눕는다.
        targetEarL = -0.22;
        targetEarR = 0.22;
        targetGazeX = gx;
        targetGazeY = 0.58;
        targetPupil = 1.22;
      } else if (state === 'BAT_STRIKE') {
        const gx = holeToGazeX(targetHoleIndex);
        targetX = gx * 0.32;
        targetY = 0.05;
        targetTilt = gx * 0.10;
        targetEarL = -0.16;
        targetEarR = 0.16;
        targetGazeX = gx;
        targetGazeY = 0.62;
        targetPupil = 1.20;
      } else if (state === 'MISS_LOOK_IN_HOLE') {
        const gx = holeToGazeX(targetHoleIndex);
        targetX = gx * 0.26;
        targetY = 0.08;
        targetTilt = (gx >= 0 ? 1 : -1) * 0.22;
        targetEarL = 0.10 + targetTilt * 0.5;
        targetEarR = -0.05 + targetTilt * 0.5;
        targetGazeX = gx;
        targetGazeY = 0.66;
        targetPupil = 1.15;
      } else if (state === 'DROWSY_BLINK') {
        const blinkWave = Math.abs(Math.sin(stateTime * Math.PI * 1.8));
        targetY = 0.06;
        targetEarL = -0.10;
        targetEarR = 0.10;
        targetPupil = 0.88;
        targetEyelid = Math.min(1, blinkWave * 0.95);
      } else if (state === 'SLEEPING_ON_BOX') {
        targetY = 0.19 + Math.sin(breathPhase) * 0.02;
        targetTilt = 0.04;
        targetEarL = -0.16;
        targetEarR = 0.16;
        targetPupil = 0.85;
        targetEyelid = 1;
      }

      const bodyRate = state === 'BAT_STRIKE' ? 22 : 12;
      const earRate = 9.5;
      headOffsetX = approachExp(headOffsetX, targetX, bodyRate, dt);
      headOffsetY = approachExp(headOffsetY, targetY, bodyRate, dt);
      headTiltRad = approachExp(headTiltRad, targetTilt, bodyRate, dt);
      // 귀 각도가 머리 기울기와 자연스럽게 시간차를 두고 따라가도록 결합한다.
      earAngleL = approachExp(earAngleL, targetEarL + headTiltRad * 0.32, earRate, dt);
      earAngleR = approachExp(earAngleR, targetEarR + headTiltRad * 0.32, earRate, dt);
      gazeX = approachExp(gazeX, targetGazeX, 18, dt);
      gazeY = approachExp(gazeY, targetGazeY, 18, dt);
      pupilScale = approachExp(pupilScale, targetPupil, 10, dt);
      eyelidClose = approachExp(eyelidClose, targetEyelid, 16, dt);

      return events;
    },
  };

  return machine;
}
