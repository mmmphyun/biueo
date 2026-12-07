import { describe, expect, it, vi } from 'vitest';
import { createCatFoleySynth } from './catFoleySynth';

function createMockAudioParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  };
}

function createMockAudioContext() {
  const oscillators: { stop: ReturnType<typeof vi.fn> }[] = [];
  const bufferSources: { loop: boolean; stop: ReturnType<typeof vi.fn> }[] = [];

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => ({
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createMockAudioParam(-16),
      ratio: createMockAudioParam(3.5),
      connect: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: createMockAudioParam(1),
      connect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: createMockAudioParam(1000),
      Q: createMockAudioParam(1),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      const osc = {
        type: 'sine',
        frequency: createMockAudioParam(440),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null,
        loop: false,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      bufferSources.push(src);
      return src;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    oscillators,
    bufferSources,
  };
}

describe('catFoleySynth', () => {
  it('AudioContext가 없는 환경에서도 예외 없이 안전하게 폴백한다', () => {
    const synth = createCatFoleySynth({ createContext: () => null });
    expect(() => {
      synth.unlock();
      synth.playLeverPress(0.6);
      synth.playLeverRelease();
      synth.playLeverKickback();
      synth.playPawTap(true);
      synth.setPurrActive(true);
      synth.setPurrActive(false);
      synth.pause();
      synth.resume();
      synth.dispose();
    }).not.toThrow();
  });

  it('발판 누름 쿨다운, 역반동, 잠들기 골골송 생명주기를 제어한다', () => {
    let timeMs = 100;
    const mock = createMockAudioContext();
    const synth = createCatFoleySynth({
      createContext: () => mock.ctx,
      nowMs: () => timeMs,
    });

    synth.playLeverPress(0.4);
    expect(mock.oscillators).toHaveLength(1);

    // 40ms 쿨다운 이내 연속 호출은 무시한다.
    timeMs = 115;
    synth.playLeverPress(0.8);
    expect(mock.oscillators).toHaveLength(1);

    timeMs = 180;
    synth.playLeverKickback();
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(3);

    // 잠듦 상태 진입 시 루프 골골송 노드를 시작하고 일시정지 시 즉시 중단한다.
    synth.setPurrActive(true);
    const purrSrc = mock.bufferSources[mock.bufferSources.length - 1];
    expect(purrSrc.loop).toBe(true);

    synth.pause();
    expect(mock.raw.suspend).toHaveBeenCalled();
    expect(purrSrc.stop).toHaveBeenCalled();

    synth.setEnabled(false);
    expect(synth.isEnabled()).toBe(false);
    synth.dispose();
    expect(mock.raw.close).toHaveBeenCalled();
  });
});
