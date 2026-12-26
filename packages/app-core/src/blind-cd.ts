import { tryFn } from "errore";
import { STORAGE_KEYS } from "./storage.ts";
import type { SyncStorage } from "./storage.ts";
import type { PostView } from "./types.ts";

export type BlindCdSurface = "kraft" | "sheet" | "plastic";

export type BlindCDStage = 0 | 1 | 2 | 3 | 4 | 5;
export type BlindCDPartMode = "all" | "envelope" | "case" | "cd" | "player";

export type BlindCDMetadata = {
  catalogNo: string;
  duration: string;
  barcodeDigits: string;
  title: string;
  artist: string;
  artistEn?: string;
  reviewer: string;
  review: string;
  jacketUrl?: string | null;
};

function hashString(input: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return h >>> 0;
}

export function formatDurationMs(durationMs: number | null | undefined): string {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) {
    return "03:30";
  }
  const totalSec = Math.round(durationMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function buildBarcodeDigits(seed: string): string {
  let digits = "4988";
  let h = hashString(seed);
  while (digits.length < 13) {
    h = Math.imul(h ^ (h >>> 15), 2_246_822_519) >>> 0;
    digits += String(h % 10);
  }
  return digits.slice(0, 13);
}

export function postToBlindCDMetadata(post: PostView): BlindCDMetadata {
  const num = (hashString(post.id) % 9999) + 1;
  const catalogNo = `No. ${String(num).padStart(4, "0")}`;
  const duration = formatDurationMs(post.song?.durationMs);
  return {
    catalogNo,
    duration,
    barcodeDigits: buildBarcodeDigits(`${post.id}:${post.song?.isrc ?? ""}`),
    title: post.song?.title ?? "Unknown Track",
    artist: post.song?.artistName ?? "Unknown Artist",
    reviewer: `@${post.author.publicId}`,
    review: post.content,
    jacketUrl: post.song?.artworkUrl ?? null,
  };
}

/**
 * Web Audio / react-native-audio-api 共通の最小 AudioContext 契約。
 * ブラウザ標準の AudioContext と react-native-audio-api の AudioContext の両方を満たす。
 */
export type AudioParamLike = {
  value: number;
  setValueAtTime: (value: number, startTime: number) => void;
  linearRampToValueAtTime: (value: number, endTime: number) => void;
  exponentialRampToValueAtTime: (value: number, endTime: number) => void;
  setTargetAtTime: (target: number, startTime: number, timeConstant: number) => void;
  cancelScheduledValues: (cancelTime: number) => void;
};

export type AudioNodeLike = {
  connect(destination: AudioNodeLike): void;
  disconnect(): void;
};

export type AudioBufferLike = {
  readonly duration: number;
  getChannelData: (channel: number) => Float32Array;
};

export type AudioBufferSourceNodeLike = AudioNodeLike & {
  buffer: AudioBufferLike | null;
  loop: boolean;
  playbackRate: AudioParamLike;
  start: (when?: number, offset?: number, duration?: number) => void;
  stop: (when?: number) => void;
};

export type BiquadFilterNodeLike = AudioNodeLike & {
  type:
    | "allpass"
    | "bandpass"
    | "highpass"
    | "highshelf"
    | "lowpass"
    | "lowshelf"
    | "notch"
    | "peaking";
  frequency: AudioParamLike;
  Q: AudioParamLike;
};

export type GainNodeLike = AudioNodeLike & {
  gain: AudioParamLike;
};

export type AudioContextLike = {
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly state: string;
  readonly destination: AudioNodeLike;
  resume: () => Promise<void>;
  createBuffer: (channels: number, length: number, sampleRate: number) => AudioBufferLike;
  createBufferSource: () => AudioBufferSourceNodeLike;
  createBiquadFilter: () => BiquadFilterNodeLike;
  createGain: () => GainNodeLike;
};

export type BlindCdSfxOptions = {
  createAudioContext: () => AudioContextLike | null;
  storage: SyncStorage;
  onBeforeAudio?: () => void;
};

const MOTION_IDLE_TIMEOUT_MS = 45;

/**
 * 後で setTargetAtTime で動かす AudioParam の、初めの値を予定として置く。
 * react-native-audio-api は、前に予定のない setTargetAtTime を value ではなく既定値（gain なら 1、フィルターの周波数なら 350Hz）から始める。
 * 初めの値が予定に無いと、鳴り始めの数十 ms に大きな音（破裂音）が出る。
 * このライブラリは過去の時刻を currentTime に丸めるので、この予定は currentTime に入る。
 * そのため、摩擦音の AudioParam には cancelScheduledValues(currentTime) を呼ばない（同じ時刻のこの予定まで消えてしまう）。
 */
function setInitialValue(param: AudioParamLike, value: number): void {
  param.setValueAtTime(value, 0);
}

const SURFACE_PROFILES: Record<
  BlindCdSurface,
  {
    fiberBaseHz: number;
    fiberSpanHz: number;
    fiberQ: number;
    bodyBaseHz: number;
    bodyGain: number;
    maxGain: number;
  }
> = {
  kraft: {
    fiberBaseHz: 2200,
    fiberSpanHz: 2400,
    fiberQ: 1.45,
    bodyBaseHz: 1050,
    bodyGain: 0.36,
    maxGain: 0.34,
  },
  sheet: {
    fiberBaseHz: 3200,
    fiberSpanHz: 2600,
    fiberQ: 1.75,
    bodyBaseHz: 1350,
    bodyGain: 0.24,
    maxGain: 0.28,
  },
  plastic: {
    fiberBaseHz: 4200,
    fiberSpanHz: 1800,
    fiberQ: 2.2,
    bodyBaseHz: 1600,
    bodyGain: 0.14,
    maxGain: 0.14,
  },
};

function createPaperTextureBuffer(ctx: AudioContextLike): AudioBufferLike {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * 2.5);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let env = 0.7;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;

    if ((i & 31) === 0) {
      env = 0.55 + Math.random() * 0.65;
    }
    data[i] = Math.max(-1, Math.min(1, pink * env));
  }
  return buffer;
}

function createCrackleBuffer(ctx: AudioContextLike): AudioBufferLike {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * 0.18);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    const crisp = w - prev * 0.55;
    prev = w;
    data[i] = Math.max(-1, Math.min(1, crisp * 0.85));
  }
  return buffer;
}

type ActiveFrictionRig = {
  source: AudioBufferSourceNodeLike;
  fiberFilter: BiquadFilterNodeLike;
  bodyFilter: BiquadFilterNodeLike;
  bodyGain: GainNodeLike;
  outGain: GainNodeLike;
  idleTimer: ReturnType<typeof setTimeout> | null;
  stopTimer: ReturnType<typeof setTimeout> | null;
};

export type BlindCdSfxEngine = {
  preload: () => void;
  unlock: () => void;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  subscribe: (listener: () => void) => () => void;
  updateCoverRub: (speedNormalized: number, surface?: BlindCdSurface) => void;
  stopCoverRub: () => void;
  updateSealPeel: (deltaProgress: number, speedNormalized: number) => void;
  stopSealPeel: () => void;
  playSealPeelDetach: () => void;
};

export function createBlindCdSfx(options: BlindCdSfxOptions): BlindCdSfxEngine {
  let ctx: AudioContextLike | null = null;
  let masterGain: GainNodeLike | null = null;
  let paperBuffer: AudioBufferLike | null = null;
  let crackleBuffer: AudioBufferLike | null = null;
  let frictionRig: ActiveFrictionRig | null = null;
  let peelAccumulator = 0;
  const initialMuted = tryFn(() => options.storage.getItem(STORAGE_KEYS.reelMuted) === "1");
  let muted = initialMuted === true;
  const listeners = new Set<() => void>();

  const ensureContext = (): AudioContextLike | null => {
    options.onBeforeAudio?.();
    if (!ctx) {
      const created = options.createAudioContext();
      if (!created) {
        return null;
      }
      const gain = created.createGain();
      setInitialValue(gain.gain, muted ? 0 : 1);
      gain.connect(created.destination);
      ctx = created;
      masterGain = gain;
      paperBuffer = createPaperTextureBuffer(created);
      crackleBuffer = createCrackleBuffer(created);
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  };

  const teardownFrictionRig = () => {
    const rig = frictionRig;
    if (!rig) {
      return;
    }
    if (rig.idleTimer !== null) {
      clearTimeout(rig.idleTimer);
    }
    if (rig.stopTimer !== null) {
      clearTimeout(rig.stopTimer);
    }
    // 予定はどれも currentTime 以前に置くので、取り消さずに続けて置けば今の値から 0 へ向かう
    if (ctx) {
      rig.outGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
    }
    frictionRig = null;
    setTimeout(() => {
      tryFn(() => rig.source.stop());
      tryFn(() => rig.source.disconnect());
      tryFn(() => rig.fiberFilter.disconnect());
      tryFn(() => rig.bodyFilter.disconnect());
      tryFn(() => rig.bodyGain.disconnect());
      tryFn(() => rig.outGain.disconnect());
    }, 80);
  };

  const schedulePeelMicroSnap = (
    audioCtx: AudioContextLike,
    master: GainNodeLike,
    buffer: AudioBufferLike,
    when: number,
    intensity: number,
    brightness: number,
  ) => {
    const duration = 0.018 + Math.random() * 0.024;
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.85 + Math.random() * 0.4 + brightness * 0.25;

    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2100 + brightness * 2400 + Math.random() * 1400;
    bp.Q.value = 1.6 + Math.random() * 1.4;

    const env = audioCtx.createGain();
    const peak = Math.max(0.06, Math.min(0.65, intensity));
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.0025);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    source.connect(bp);
    bp.connect(env);
    env.connect(master);

    const offset = Math.random() * Math.max(0.01, buffer.duration - duration - 0.01);
    tryFn(() => source.start(when, offset, duration + 0.008));
  };

  return {
    preload() {
      // 合成バッファは AudioContext 生成時にメモリ上で即座に作る
    },
    unlock() {
      const audioCtx = ensureContext();
      if (!audioCtx) {
        return;
      }
      tryFn(() => {
        const silent = audioCtx.createBuffer(1, 1, 22_050);
        const src = audioCtx.createBufferSource();
        src.buffer = silent;
        src.connect(audioCtx.destination);
        src.start(0);
      });
    },
    isMuted() {
      return muted;
    },
    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      tryFn(() => options.storage.setItem(STORAGE_KEYS.reelMuted, nextMuted ? "1" : "0"));
      if (nextMuted) {
        teardownFrictionRig();
      }
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(nextMuted ? 0 : 1, ctx.currentTime, 0.015);
      }
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    updateCoverRub(speedNormalized: number, surface: BlindCdSurface = "kraft") {
      if (muted) {
        teardownFrictionRig();
        return;
      }
      const clamped = Math.max(0, Math.min(1, speedNormalized));
      if (clamped <= 0.02) {
        return;
      }
      const audioCtx = ensureContext();
      const master = masterGain;
      const buffer = paperBuffer;
      if (!audioCtx || !master || !buffer) {
        return;
      }

      const profile = SURFACE_PROFILES[surface];
      let rig = frictionRig;
      if (!rig) {
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        setInitialValue(source.playbackRate, 1);

        const hp = audioCtx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 850;

        const fiberFilter = audioCtx.createBiquadFilter();
        fiberFilter.type = "bandpass";
        setInitialValue(fiberFilter.frequency, profile.fiberBaseHz);
        setInitialValue(fiberFilter.Q, profile.fiberQ);

        const bodyFilter = audioCtx.createBiquadFilter();
        bodyFilter.type = "bandpass";
        setInitialValue(bodyFilter.frequency, profile.bodyBaseHz);
        bodyFilter.Q.value = 2.4;

        const bodyGain = audioCtx.createGain();
        setInitialValue(bodyGain.gain, profile.bodyGain);

        const outGain = audioCtx.createGain();
        setInitialValue(outGain.gain, 0);

        source.connect(hp);
        hp.connect(fiberFilter);
        hp.connect(bodyFilter);
        fiberFilter.connect(outGain);
        bodyFilter.connect(bodyGain);
        bodyGain.connect(outGain);
        outGain.connect(master);

        tryFn(() => source.start(0, Math.random() * (buffer.duration * 0.7)));
        rig = {
          source,
          fiberFilter,
          bodyFilter,
          bodyGain,
          outGain,
          idleTimer: null,
          stopTimer: null,
        };
        frictionRig = rig;
      }

      const now = audioCtx.currentTime;
      const targetGain = Math.pow(clamped, 0.85) * profile.maxGain;
      const targetFiberHz = profile.fiberBaseHz + clamped * profile.fiberSpanHz;
      const targetBodyHz = profile.bodyBaseHz + clamped * 650;
      const targetRate = 0.78 + clamped * 0.52;

      rig.fiberFilter.frequency.setTargetAtTime(targetFiberHz, now, 0.02);
      rig.fiberFilter.Q.setTargetAtTime(profile.fiberQ, now, 0.03);
      rig.bodyFilter.frequency.setTargetAtTime(targetBodyHz, now, 0.02);
      rig.bodyGain.gain.setTargetAtTime(profile.bodyGain, now, 0.02);
      rig.source.playbackRate.setTargetAtTime(targetRate, now, 0.025);
      rig.outGain.gain.setTargetAtTime(targetGain, now, 0.018);

      if (rig.idleTimer !== null) {
        clearTimeout(rig.idleTimer);
      }
      if (rig.stopTimer !== null) {
        clearTimeout(rig.stopTimer);
      }
      const rigRef = rig;
      rigRef.idleTimer = setTimeout(() => {
        if (frictionRig !== rigRef) {
          return;
        }
        if (ctx) {
          rigRef.outGain.gain.setTargetAtTime(0, ctx.currentTime, 0.018);
        }
        rigRef.stopTimer = setTimeout(() => {
          if (frictionRig === rigRef) {
            teardownFrictionRig();
          }
        }, 95);
      }, MOTION_IDLE_TIMEOUT_MS);
    },
    stopCoverRub() {
      teardownFrictionRig();
    },
    updateSealPeel(deltaProgress: number, speedNormalized: number) {
      if (muted || deltaProgress <= 0) {
        return;
      }
      const audioCtx = ensureContext();
      const master = masterGain;
      const buffer = crackleBuffer;
      if (!audioCtx || !master || !buffer) {
        return;
      }

      peelAccumulator += deltaProgress;
      const step = 0.016;
      let count = 0;
      const clampedSpeed = Math.max(0.15, Math.min(1, speedNormalized));
      const baseTime = audioCtx.currentTime;

      while (peelAccumulator >= step && count < 4) {
        peelAccumulator -= step;
        const jitterSec = count * 0.007 + Math.random() * 0.004;
        const intensity = (0.2 + clampedSpeed * 0.34) * (0.75 + Math.random() * 0.45);
        schedulePeelMicroSnap(
          audioCtx,
          master,
          buffer,
          baseTime + jitterSec,
          intensity,
          clampedSpeed,
        );
        count++;
      }
    },
    stopSealPeel() {
      peelAccumulator = 0;
    },
    playSealPeelDetach() {
      if (muted) {
        return;
      }
      const audioCtx = ensureContext();
      const master = masterGain;
      const buffer = crackleBuffer;
      if (!audioCtx || !master || !buffer) {
        return;
      }
      peelAccumulator = 0;
      const now = audioCtx.currentTime;
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const when = now + t * 0.14;
        schedulePeelMicroSnap(audioCtx, master, buffer, when, 0.28 + t * 0.26, 0.55 + t * 0.45);
      }
      schedulePeelMicroSnap(audioCtx, master, buffer, now + 0.16, 0.56, 1.0);
    },
  };
}
