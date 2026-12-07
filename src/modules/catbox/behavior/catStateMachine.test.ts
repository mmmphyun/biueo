import { describe, expect, it } from 'vitest';
import { IDLE_TO_SLEEP_SECONDS, createCatStateMachine } from './catStateMachine';

function stepFrames(
  machine: ReturnType<typeof createCatStateMachine>,
  depths: readonly number[],
  seconds: number,
  fps = 60
) {
  const events = [];
  const frames = Math.round(seconds * fps);
  for (let i = 0; i < frames; i += 1) {
    events.push(...machine.step(1 / fps, depths));
  }
  return events;
}

describe('catStateMachine', () => {
  it('빼꼼 호기심에서 깊게 누르면 예비 동작 후 타격 이벤트를 발생시킨다', () => {
    const machine = createCatStateMachine(() => 0.3);
    const peek = [0, 0.35, 0, 0, 0];
    stepFrames(machine, peek, 0.05);
    expect(machine.state).toBe('PEEK_CURIOUS');
    expect(machine.pose.targetHoleIndex).toBe(1);

    const deep = [0, 0.95, 0, 0, 0];
    stepFrames(machine, deep, 0.05);
    expect(machine.state).toBe('WINDUP_POUNCE');
    expect(machine.pose.activeArm).toBe('left');

    const events = stepFrames(machine, deep, 0.45);
    const strike = events.find((e) => e.type === 'strike');
    expect(strike).toEqual({ type: 'strike', holeIndex: 1, hitMole: true });
  });

  it('타격 직전에 발판을 놓으면 허당 갸웃 상태(MISS_LOOK_IN_HOLE)로 전환한다', () => {
    const machine = createCatStateMachine(() => 0.5);
    stepFrames(machine, [0, 0, 0, 0.9, 0], 0.08);
    expect(machine.state).toBe('WINDUP_POUNCE');

    stepFrames(machine, [0, 0, 0, 0, 0], 0.05);
    expect(machine.state).toBe('MISS_LOOK_IN_HOLE');
  });

  it('2개 이상 발판을 동시에 누르면 혼란(CONFUSED_DUAL) 후 하나를 골라 타격한다', () => {
    const machine = createCatStateMachine(() => 0.1);
    const dual = [0.7, 0, 0, 0.7, 0];
    stepFrames(machine, dual, 0.05);
    expect(machine.state).toBe('CONFUSED_DUAL');

    const events = stepFrames(machine, dual, 0.9);
    expect(events.some((e) => e.type === 'strike')).toBe(true);
  });

  it('같은 구멍 연속 타격 시 매복(AMBUSH_WAIT)에 진입하고 다음 입력을 빠르게 친다', () => {
    const machine = createCatStateMachine(() => 0.2);
    const hitHole4 = [0, 0, 0, 0, 0.95];
    const idle = [0, 0, 0, 0, 0];

    // 1회차: 올림 -> 예비 동작 완료 후 타격 발생 -> 킥백으로 발판 복귀
    stepFrames(machine, hitHole4, 0.42);
    stepFrames(machine, idle, 0.28);
    expect(machine.state).toBe('WATCHING_IDLE');

    // 2회차: 같은 구멍 반복 타격 -> 완료 시 매복(AMBUSH_WAIT) 진입
    stepFrames(machine, hitHole4, 0.42);
    stepFrames(machine, idle, 0.28);
    expect(machine.state).toBe('AMBUSH_WAIT');

    const events = stepFrames(machine, hitHole4, 0.30);
    expect(events.some((e) => e.type === 'strike' && e.holeIndex === 4)).toBe(true);
  });

  it('무입력 12초 후 자동 잠듦 및 발판 입력 시 즉시 기상을 수행한다', () => {
    const machine = createCatStateMachine(() => 0.5);
    const idle = [0, 0, 0, 0, 0];

    stepFrames(machine, idle, IDLE_TO_SLEEP_SECONDS + 0.1);
    expect(machine.state).toBe('DROWSY_BLINK');

    const sleepEvents = stepFrames(machine, idle, 2.1);
    expect(machine.state).toBe('SLEEPING_ON_BOX');
    expect(machine.pose.isSleeping).toBe(true);
    expect(sleepEvents.some((e) => e.type === 'sleep_enter')).toBe(true);

    const wakeEvents = stepFrames(machine, [0, 0, 0.4, 0, 0], 0.05);
    expect(machine.state).not.toBe('SLEEPING_ON_BOX');
    expect(wakeEvents.some((e) => e.type === 'wake')).toBe(true);

    // 수동 재우기 토글도 지원한다.
    stepFrames(machine, idle, 0.1);
    machine.toggleSleep();
    expect(machine.state).toBe('DROWSY_BLINK');
    stepFrames(machine, idle, 1.0);
    expect(machine.state).toBe('SLEEPING_ON_BOX');
  });
});
