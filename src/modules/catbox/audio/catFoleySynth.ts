import { triggerHaptic, type FoleySynthOptions } from '../../bookshelf/audio/foleySynth';

export interface CatFoleySynth {
  unlock(): void;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  pause(): void;
  resume(): void;
  playLeverPress(depth?: number): void;
  playLeverRelease(): void;
  playLeverKickback(): void;
  playPawTap(hitMole: boolean): void;
  setPurrActive(active: boolean): void;
  dispose(): void;
}

const MASTER_GAIN_LEVEL = 0.85;
const LEVER_COOLDOWN_MS = 40;
const PAW_COOLDOWN_MS = 70;

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  // 따뜻한 저역 성분이 풍부한 핑크 근사 노이즈를 생성한다.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
  }
  return buffer;
}

/**
 * 원목 발판 딸깍음, 솜방망이 톡음, 잠들 때의 잔잔한 28Hz 저주파 골골송을 합성한다.
 * 합성 야옹 사운드는 의도적으로 제외하고 전역 음소거 및 백그라운드 정지를 준수한다.
 */
export function createCatFoleySynth(options: FoleySynthOptions = {}): CatFoleySynth {
  const createContext = options.createContext ?? defaultCreateAudioContext;
  const nowMs = options.nowMs ?? (() => Date.now());

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let purrSource: AudioBufferSourceNode | null = null;
  let purrLfo: OscillatorNode | null = null;
  let purrGain: GainNode | null = null;

  let enabled = true;
  let paused = false;
  let disposed = false;
  let purrRequested = false;
  let lastLeverMs = -Infinity;
  let lastPawMs = -Infinity;

  function ensureGraph(): AudioContext | null {
    if (disposed || !enabled || paused) return null;
    if (!ctx) {
      ctx = createContext();
      if (!ctx) return null;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 3.5;
      compressor.connect(ctx.destination);

      masterGain = ctx.createGain();
      masterGain.gain.value = MASTER_GAIN_LEVEL;
      masterGain.connect(compressor);

      noiseBuffer = createNoiseBuffer(ctx, 1.4);
    }
    return ctx;
  }

  function stopPurrNodes(immediate: boolean): void {
    if (!ctx || !purrGain) return;
    const now = ctx.currentTime;
    try {
      purrGain.gain.setTargetAtTime(0.0001, now, immediate ? 0.02 : 0.12);
    } catch {
      // mock or closed context ignore
    }
    if (immediate) {
      try {
        purrSource?.stop();
        purrLfo?.stop();
      } catch {
        // already stopped
      }
      purrSource = null;
      purrLfo = null;
      purrGain = null;
    }
  }

  function startOrUpdatePurr(): void {
    if (!purrRequested || !enabled || paused || disposed) {
      stopPurrNodes(!enabled || paused || disposed);
      return;
    }
    const ac = ensureGraph();
    if (!ac || !masterGain || !noiseBuffer) return;
    if (ac.state === 'suspended') {
      void ac.resume().catch(() => {});
    }

    if (!purrSource || !purrGain) {
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const lowpass = ac.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 175;
      lowpass.Q.value = 1.6;

      const modGain = ac.createGain();
      modGain.gain.value = 0.032;

      const lfo = ac.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 26;
      const lfoDepth = ac.createGain();
      lfoDepth.gain.value = 0.022;
      lfo.connect(lfoDepth);
      lfoDepth.connect(modGain.gain);

      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, ac.currentTime);
      env.gain.setTargetAtTime(1.0, ac.currentTime, 0.38);

      src.connect(lowpass);
      lowpass.connect(modGain);
      modGain.connect(env);
      env.connect(masterGain);

      src.start();
      lfo.start();
      purrSource = src;
      purrLfo = lfo;
      purrGain = env;
    } else {
      purrGain.gain.setTargetAtTime(1.0, ac.currentTime, 0.35);
    }
  }

  function playWoodKnock(freqHz: number, gainLevel: number, durationSec: number): void {
    const ac = ensureGraph();
    if (!ac || !masterGain) return;
    if (ac.state === 'suspended') {
      void ac.resume().catch(() => {});
    }

    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqHz, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(85, freqHz * 0.56), t0 + durationSec);

    const oscGain = ac.createGain();
    oscGain.gain.setValueAtTime(0.0001, t0);
    oscGain.gain.linearRampToValueAtTime(gainLevel, t0 + 0.005);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);

    if (noiseBuffer) {
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freqHz * 2.2;
      bp.Q.value = 1.4;
      const ng = ac.createGain();
      ng.gain.setValueAtTime(gainLevel * 0.45, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      src.start(t0);
      src.stop(t0 + 0.05);
    }
  }

  return {
    unlock() {
      const ac = ensureGraph();
      if (ac && ac.state === 'suspended') {
        void ac.resume().catch(() => {});
      }
      if (purrRequested) {
        startOrUpdatePurr();
      }
    },

    setEnabled(next) {
      enabled = next;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(
          enabled && !paused ? MASTER_GAIN_LEVEL : 0.0001,
          ctx.currentTime,
          0.02
        );
      }
      startOrUpdatePurr();
    },

    isEnabled() {
      return enabled;
    },

    pause() {
      paused = true;
      if (ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      }
      stopPurrNodes(true);
    },

    resume() {
      paused = false;
      if (ctx && enabled && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      startOrUpdatePurr();
    },

    playLeverPress(depth = 0.5) {
      const now = nowMs();
      if (now - lastLeverMs < LEVER_COOLDOWN_MS) return;
      lastLeverMs = now;
      const pitch = 240 + Math.min(1, Math.max(0, depth)) * 110;
      playWoodKnock(pitch, 0.14, 0.065);
    },

    playLeverRelease() {
      const now = nowMs();
      if (now - lastLeverMs < LEVER_COOLDOWN_MS) return;
      lastLeverMs = now;
      playWoodKnock(190, 0.08, 0.048);
    },

    playLeverKickback() {
      triggerHaptic(12, enabled && !paused);
      playWoodKnock(320, 0.16, 0.075);
      const ac = ensureGraph();
      if (!ac || !masterGain) return;
      // 이중 튕김 잔향으로 손가락 아래 지렛대 역반동 느낌을 살린다.
      const t1 = ac.currentTime + 0.055;
      const osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t1);
      osc.frequency.exponentialRampToValueAtTime(135, t1 + 0.05);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t1);
      gain.gain.linearRampToValueAtTime(0.09, t1 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.055);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t1);
      osc.stop(t1 + 0.07);
    },

    playPawTap(hitMole) {
      const now = nowMs();
      if (now - lastPawMs < PAW_COOLDOWN_MS) return;
      lastPawMs = now;
      if (hitMole) {
        triggerHaptic(10, enabled && !paused);
        playWoodKnock(160, 0.12, 0.055);
      } else {
        playWoodKnock(275, 0.08, 0.042);
      }
    },

    setPurrActive(active) {
      purrRequested = active;
      startOrUpdatePurr();
    },

    dispose() {
      disposed = true;
      purrRequested = false;
      stopPurrNodes(true);
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
      masterGain = null;
      noiseBuffer = null;
    },
  };
}
