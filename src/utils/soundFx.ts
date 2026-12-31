/**
 * Lightweight procedural Web Audio API sound effects module for tactile VHS/VCR cues.
 * Zero external audio assets, zero startup lag, lazily initialized on first user interaction.
 */

const MUTE_STORAGE_KEY = 'vhs_archive_sfx_muted';
const MASTER_VOLUME = 0.3;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastTickTime = 0;

let isMutedState = false;
try {
  isMutedState = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
} catch {
  isMutedState = false;
}

export function isSoundMuted(): boolean {
  return isMutedState;
}

export function setSoundMuted(muted: boolean): void {
  isMutedState = muted;
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Ignore storage restrictions
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, audioCtx.currentTime, 0.015);
  }
}

export function toggleSoundMuted(): boolean {
  const next = !isMutedState;
  setSoundMuted(next);
  return next;
}

function ensureContext(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null {
  if (isMutedState) return null;
  if (typeof window === 'undefined') return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!audioCtx) {
    try {
      audioCtx = new AudioCtx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = isMutedState ? 0 : MASTER_VOLUME;
      masterGain.connect(audioCtx.destination);

      // 1-second reusable white-noise buffer for filtered cardboard slides & mechanical whir
      const length = Math.floor(audioCtx.sampleRate * 1.0);
      noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch {
      return null;
    }
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Ignore autoplay resume rejection before user gesture
    });
  }

  if (!masterGain || !noiseBuffer) return null;
  return { ctx: audioCtx, out: masterGain, noise: noiseBuffer };
}

type AudioEnv = NonNullable<ReturnType<typeof ensureContext>>;

function withResumedAudio(playFn: (env: AudioEnv, t: number) => void): void {
  const env = ensureContext();
  if (!env) return;
  if (env.ctx.state === 'suspended') {
    void env.ctx.resume().then(() => {
      if (!isMutedState && env.ctx.state === 'running') {
        playFn(env, env.ctx.currentTime);
      }
    }).catch(() => {
      // Ignore resume errors when blocked by autoplay policy
    });
    return;
  }
  playFn(env, env.ctx.currentTime);
}

/**
 * Unlock/resume AudioContext on every user interaction or window refocus.
 */
export function primeSoundEngine(): void {
  if (isMutedState) return;
  const env = ensureContext();
  if (env && env.ctx.state === 'suspended') {
    void env.ctx.resume().catch(() => {
      // Ignore autoplay resume rejection
    });
  }
}

/**
 * Crisp, soft plastic tap/tick for shelf scrolling & tape switching (rate-limited for smooth fast scrolls).
 */
export function playShelfTick(): void {
  const nowMs = performance.now();
  if (nowMs - lastTickTime < 68) return;
  lastTickTime = nowMs;

  withResumedAudio(({ ctx, out }, t) => {
    // Short muffled plastic knock
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.028);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.042);
  });
}

/**
 * Soft cardboard slipcase slide + subtle click when entering Focus Mode or opening a box.
 */
export function playSlipcaseOpen(): void {
  withResumedAudio(({ ctx, out, noise }, t) => {
    // Filtered cardboard slide sweep
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.4, t);
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(1250, t + 0.24);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.28, t + 0.045);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    src.start(t);
    src.stop(t + 0.3);

    // Subtle latch click at tail
    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(420, t + 0.04);
    click.frequency.exponentialRampToValueAtTime(150, t + 0.075);
    cGain.gain.setValueAtTime(0.0001, t + 0.04);
    cGain.gain.linearRampToValueAtTime(0.18, t + 0.044);
    cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    click.connect(cGain);
    cGain.connect(out);
    click.start(t + 0.04);
    click.stop(t + 0.09);
  });
}

/**
 * Solid hollow plastic cassette clack when pulling, flipping, or inspecting the bare tape.
 */
export function playCassetteClack(): void {
  withResumedAudio(({ ctx, out, noise }, t) => {
    // Dual resonant knocks simulating hollow ABS cassette shell
    const freqs = [290, 820];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'square';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(idx === 0 ? 900 : 1800, t);

      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.38, t + 0.048);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.34 : 0.09, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);

      osc.connect(filter);
      filter.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.065);
    });

    // Quick dry plastic transient burst
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, t);
    bp.Q.setValueAtTime(2.0, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.22, t + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.038);
  });
}

/**
 * Mechanical VCR tape-load whir + solid motorized latch clunk when launching playback.
 */
export function playVcrLoad(): void {
  withResumedAudio(({ ctx, out, noise }, t) => {
    // 1. Initial cassette slot drop clunk
    playCassetteClack();

    // 2. Soft motorized servo whir rising then settling
    const motor = ctx.createOscillator();
    const motorFilter = ctx.createBiquadFilter();
    const motorGain = ctx.createGain();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(68, t + 0.08);
    motor.frequency.linearRampToValueAtTime(142, t + 0.55);
    motor.frequency.linearRampToValueAtTime(118, t + 0.92);

    motorFilter.type = 'lowpass';
    motorFilter.frequency.setValueAtTime(340, t + 0.08);
    motorFilter.frequency.linearRampToValueAtTime(680, t + 0.55);

    motorGain.gain.setValueAtTime(0.0001, t + 0.08);
    motorGain.gain.linearRampToValueAtTime(0.16, t + 0.2);
    motorGain.gain.linearRampToValueAtTime(0.12, t + 0.78);
    motorGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);

    motor.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(out);
    motor.start(t + 0.08);
    motor.stop(t + 1.05);

    // Subtle belt-drive filtered hiss
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, t + 0.1);
    bp.frequency.linearRampToValueAtTime(1350, t + 0.65);
    bp.Q.setValueAtTime(2.5, t + 0.1);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t + 0.1);
    ng.gain.linearRampToValueAtTime(0.09, t + 0.24);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    src.start(t + 0.1);
    src.stop(t + 0.98);

    // 3. Final mechanical latch clunk
    const clunk = ctx.createOscillator();
    const clunkG = ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(165, t + 0.78);
    clunk.frequency.exponentialRampToValueAtTime(52, t + 0.89);
    clunkG.gain.setValueAtTime(0.0001, t + 0.78);
    clunkG.gain.linearRampToValueAtTime(0.45, t + 0.786);
    clunkG.gain.exponentialRampToValueAtTime(0.0001, t + 0.91);
    clunk.connect(clunkG);
    clunkG.connect(out);
    clunk.start(t + 0.78);
    clunk.stop(t + 0.94);
  });
}

/**
 * Soft reverse cardboard slide when returning from Focus Mode to the shelf.
 */
export function playExitFocus(): void {
  withResumedAudio(({ ctx, out, noise }, t) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.5, t);
    filter.frequency.setValueAtTime(1180, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.24);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.28);
  });
}
