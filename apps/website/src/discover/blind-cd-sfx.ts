import { tryFn } from "errore";

const MUTED_KEY = "recoda:reel-muted";
const MOTION_IDLE_TIMEOUT_MS = 45;

export type BlindCdSurface = "kraft" | "sheet" | "plastic";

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
  // 外側のザラついたクラフト紙封筒
  kraft: {
    fiberBaseHz: 2200,
    fiberSpanHz: 2400,
    fiberQ: 1.45,
    bodyBaseHz: 1050,
    bodyGain: 0.36,
    maxGain: 0.34,
  },
  // 中央の感想シート（ややきめ細かいマット上質紙）
  sheet: {
    fiberBaseHz: 3200,
    fiberSpanHz: 2600,
    fiberQ: 1.75,
    bodyBaseHz: 1350,
    bodyGain: 0.24,
    maxGain: 0.28,
  },
  // 開封後のジュエルケース（滑らかなアクリル面）
  plastic: {
    fiberBaseHz: 4200,
    fiberSpanHz: 1800,
    fiberQ: 2.2,
    bodyBaseHz: 1600,
    bodyGain: 0.14,
    maxGain: 0.14,
  },
};

/**
 * iOS Safari 17+ の audioSession を "playback" に設定する。
 * これにより、iPhone の消音スイッチがオンでも音楽や触覚 SFX が鳴るようになる。
 */
function configureIosAudioSession(): void {
  if (typeof navigator === "undefined") {
    return;
  }
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  const session = nav.audioSession;
  if (session && session.type !== "playback") {
    tryFn(() => {
      session.type = "playback";
    });
  }
}

/**
 * 紙繊維の微細な凹凸を再現する 2.5 秒のピンク寄りマイクロテクスチャ・ノイズバッファを生成する。
 * 純粋なホワイトノイズではなく Paul Kellet のピンクノイズ近似 + 細かな繊維密度の揺らぎを掛けることで、
 * 紙の上を指腹で撫でた時の有機的なサラサラ感を作る。
 */
function createPaperTextureBuffer(ctx: AudioContext): AudioBuffer {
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

    // 紙の繊維の粗密を模した微細な粒状変調
    if ((i & 31) === 0) {
      env = 0.55 + Math.random() * 0.65;
    }
    data[i] = Math.max(-1, Math.min(1, pink * env));
  }
  return buffer;
}

/** 粘着シールのスティック＝スリップ剥離（微小な千切れパルス）用の短いノイズバッファ。 */
function createCrackleBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * 0.18);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    // 高域寄りの鋭い粘着破断テクスチャ（1 次微分でエッジを強調）
    const crisp = w - prev * 0.55;
    prev = w;
    data[i] = Math.max(-1, Math.min(1, crisp * 0.85));
  }
  return buffer;
}

type ActiveFrictionRig = {
  source: AudioBufferSourceNode;
  fiberFilter: BiquadFilterNode;
  bodyFilter: BiquadFilterNode;
  bodyGain: GainNode;
  outGain: GainNode;
  idleTimer: number;
  stopTimer: number;
};

/**
 * Three.js の紙質（クラフト紙・感想シート・プラスチックケース）と物理的に連動する
 * リアルタイム Web Audio 摩擦・剥離音合成エンジン。
 * - カバー表面: 指の移動速度 v と接触素材（kraft / sheet / plastic）に応じて繊維通過周波数と音量を連続変調
 * - シール剥がし: 剥離進捗 Δprogress に同期して粘着のマイクロ・スティック＝スリップ（微小破断）を発火
 * - ミュート状態はスワイプリールと同じ localStorage キー（recoda:reel-muted）を共有
 */
class BlindCdSfx {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private paperBuffer: AudioBuffer | null = null;
  private crackleBuffer: AudioBuffer | null = null;
  private frictionRig: ActiveFrictionRig | null = null;
  private peelAccumulator = 0;
  private muted = readInitialMuted();
  private listeners = new Set<() => void>();

  private get supported() {
    return typeof window !== "undefined" && typeof window.AudioContext === "function";
  }

  private ensureContext(): AudioContext | null {
    if (!this.supported) {
      return null;
    }
    configureIosAudioSession();
    if (!this.ctx) {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : 1;
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = gain;
      this.paperBuffer = createPaperTextureBuffer(ctx);
      this.crackleBuffer = createCrackleBuffer(ctx);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /** 物理合成のためネットワーク先読みは不要。互換 API として残す。 */
  preload(): void {
    // 合成バッファは AudioContext 生成時にメモリ上で即座に作る
  }

  /** ユーザー操作（click / touchstart / touchend / pointerdown）の中で呼び出して AudioContext を起動する。 */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    tryFn(() => {
      const silent = ctx.createBuffer(1, 1, 22_050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    });
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    tryFn(() => window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0"));
    if (muted) {
      this.stopCoverRub();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.015);
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private teardownFrictionRig(): void {
    const rig = this.frictionRig;
    if (!rig) {
      return;
    }
    window.clearTimeout(rig.idleTimer);
    window.clearTimeout(rig.stopTimer);
    const ctx = this.ctx;
    if (ctx) {
      rig.outGain.gain.cancelScheduledValues(ctx.currentTime);
      rig.outGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
    }
    this.frictionRig = null;
    window.setTimeout(() => {
      tryFn(() => rig.source.stop());
      tryFn(() => rig.source.disconnect());
      tryFn(() => rig.fiberFilter.disconnect());
      tryFn(() => rig.bodyFilter.disconnect());
      tryFn(() => rig.bodyGain.disconnect());
      tryFn(() => rig.outGain.disconnect());
    }, 80);
  }

  /**
   * カバー表面を指で軽く撫でている間の物理摩擦音を更新する。
   * 接触中の素材（kraft / sheet / plastic）と指速度に応じて、紙の繊維をなぞる音色・音量をリアルタイム合成する。
   */
  updateCoverRub(speedNormalized: number, surface: BlindCdSurface = "kraft"): void {
    if (this.muted) {
      this.teardownFrictionRig();
      return;
    }
    const clamped = Math.max(0, Math.min(1, speedNormalized));
    if (clamped <= 0.02) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    const buffer = this.paperBuffer;
    if (!ctx || !master || !buffer) {
      return;
    }

    const profile = SURFACE_PROFILES[surface];
    let rig = this.frictionRig;
    if (!rig) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 850;

      const fiberFilter = ctx.createBiquadFilter();
      fiberFilter.type = "bandpass";
      fiberFilter.frequency.value = profile.fiberBaseHz;
      fiberFilter.Q.value = profile.fiberQ;

      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = "bandpass";
      bodyFilter.frequency.value = profile.bodyBaseHz;
      bodyFilter.Q.value = 2.4;

      const bodyGain = ctx.createGain();
      bodyGain.gain.value = profile.bodyGain;

      const outGain = ctx.createGain();
      outGain.gain.value = 0;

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
        idleTimer: 0,
        stopTimer: 0,
      };
      this.frictionRig = rig;
    }

    const now = ctx.currentTime;
    // 物理摩擦モデル: 速度 v に応じて繊維通過周波数 f ∝ v と音量が滑らかに立ち上がる
    const targetGain = Math.pow(clamped, 0.85) * profile.maxGain;
    const targetFiberHz = profile.fiberBaseHz + clamped * profile.fiberSpanHz;
    const targetBodyHz = profile.bodyBaseHz + clamped * 650;
    const targetRate = 0.78 + clamped * 0.52;

    rig.fiberFilter.frequency.setTargetAtTime(targetFiberHz, now, 0.02);
    rig.fiberFilter.Q.setTargetAtTime(profile.fiberQ, now, 0.03);
    rig.bodyFilter.frequency.setTargetAtTime(targetBodyHz, now, 0.02);
    rig.bodyGain.gain.setTargetAtTime(profile.bodyGain, now, 0.02);
    rig.source.playbackRate.setTargetAtTime(targetRate, now, 0.025);
    rig.outGain.gain.cancelScheduledValues(now);
    rig.outGain.gain.setTargetAtTime(targetGain, now, 0.018);

    window.clearTimeout(rig.idleTimer);
    window.clearTimeout(rig.stopTimer);
    const rigRef = rig;
    rigRef.idleTimer = window.setTimeout(() => {
      if (this.frictionRig !== rigRef) {
        return;
      }
      const c = this.ctx;
      if (c) {
        rigRef.outGain.gain.cancelScheduledValues(c.currentTime);
        rigRef.outGain.gain.setTargetAtTime(0, c.currentTime, 0.018);
      }
      rigRef.stopTimer = window.setTimeout(() => {
        if (this.frictionRig === rigRef) {
          this.teardownFrictionRig();
        }
      }, 95);
    }, MOTION_IDLE_TIMEOUT_MS);
  }

  /** カバー表面のドラッグ終了時に即座に摩擦音を止める。 */
  stopCoverRub(): void {
    this.teardownFrictionRig();
  }

  /**
   * 粘着層が 1 粒千切れる微小なスティック＝スリップ音を指定時刻にスケジュールする。
   */
  private schedulePeelMicroSnap(
    ctx: AudioContext,
    master: GainNode,
    buffer: AudioBuffer,
    when: number,
    intensity: number,
    brightness: number,
  ): void {
    const duration = 0.018 + Math.random() * 0.024;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.85 + Math.random() * 0.4 + brightness * 0.25;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2100 + brightness * 2400 + Math.random() * 1400;
    bp.Q.value = 1.6 + Math.random() * 1.4;

    const env = ctx.createGain();
    const peak = Math.max(0.06, Math.min(0.65, intensity));
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.0025);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    source.connect(bp);
    bp.connect(env);
    env.connect(master);

    const offset = Math.random() * Math.max(0.01, buffer.duration - duration - 0.01);
    tryFn(() => source.start(when, offset, duration + 0.008));
  }

  /**
   * SEALED シールを手動で上へ剥がしている間、剥離距離 deltaProgress ごとに
   * 粘着のスティック＝スリップ破断音を発火する。止めれば即座に無音になり、再開すれば続きが鳴る。
   */
  updateSealPeel(deltaProgress: number, speedNormalized: number): void {
    if (this.muted || deltaProgress <= 0) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    const buffer = this.crackleBuffer;
    if (!ctx || !master || !buffer) {
      return;
    }

    this.peelAccumulator += deltaProgress;
    // 約 0.016 進むごとに 1 粒の粘着破断パルスを発火（最大 4 粒/フレームに制限）
    const step = 0.016;
    let count = 0;
    const clampedSpeed = Math.max(0.15, Math.min(1, speedNormalized));
    const baseTime = ctx.currentTime;

    while (this.peelAccumulator >= step && count < 4) {
      this.peelAccumulator -= step;
      const jitterSec = count * 0.007 + Math.random() * 0.004;
      const intensity = (0.2 + clampedSpeed * 0.34) * (0.75 + Math.random() * 0.45);
      this.schedulePeelMicroSnap(
        ctx,
        master,
        buffer,
        baseTime + jitterSec,
        intensity,
        clampedSpeed,
      );
      count++;
    }
  }

  /** シール剥がしドラッグの中断時にアキュムレータをリセットする。 */
  stopSealPeel(): void {
    this.peelAccumulator = 0;
  }

  /** タップ開封時にシールが一気に剥がれて切り離される物理シーケンスを鳴らす。 */
  playSealPeel(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    const buffer = this.crackleBuffer;
    if (!ctx || !master || !buffer) {
      return;
    }
    this.peelAccumulator = 0;
    const now = ctx.currentTime;
    // 14 粒の加速する粘着剥離スナップ + 最後の切り離しポップ
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const when = now + t * t * 0.34;
      const intensity = 0.22 + t * 0.32;
      this.schedulePeelMicroSnap(ctx, master, buffer, when, intensity, 0.25 + t * 0.75);
    }
    this.schedulePeelMicroSnap(ctx, master, buffer, now + 0.36, 0.58, 1.0);
  }

  /** ドラッグで閾値を超えて剥がし切った瞬間の切り離し音を鳴らす。 */
  playSealPeelDetach(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    const buffer = this.crackleBuffer;
    if (!ctx || !master || !buffer) {
      return;
    }
    this.peelAccumulator = 0;
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const when = now + t * 0.14;
      this.schedulePeelMicroSnap(ctx, master, buffer, when, 0.28 + t * 0.26, 0.55 + t * 0.45);
    }
    this.schedulePeelMicroSnap(ctx, master, buffer, now + 0.16, 0.56, 1.0);
  }
}

function readInitialMuted(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return tryFn(() => window.localStorage.getItem(MUTED_KEY) === "1") === true;
}

export const blindCdSfx = new BlindCdSfx();
