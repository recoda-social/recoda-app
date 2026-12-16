import { tryFn } from "errore";

const MUTED_KEY = "recoda:reel-muted";
const COVER_TOUCH_URL = "/assets/sfx/cover-touch.mp3";
const SEAL_PEEL_URL = "/assets/sfx/seal-peel.mp3";

type SfxKey = "coverTouch" | "sealPeel";

const SFX_URLS: Record<SfxKey, string> = {
  coverTouch: COVER_TOUCH_URL,
  sealPeel: SEAL_PEEL_URL,
};

/** 動きが止まったら即座に音を落とすためのウォッチドッグ猶予（ms）。 */
const MOTION_IDLE_TIMEOUT_MS = 55;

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

type ActiveLoop = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  idleTimer: number;
  stopTimer: number;
};

/**
 * ブラインド CD の触覚効果音（カバー表面の紙を撫でる音・シール剥がし音）を
 * Web Audio API で指の速度・剥離進捗に 1:1 連動させて鳴らすエンジン。
 * - カバー表面: 指が動いている間だけ速度に応じた音量・ピッチで鳴り、止まると 55ms 以内に無音へ収束
 * - シール剥がし: 上方向へ剥がしている間だけ粘着の剥離音が鳴り、途中で止めると止まり、再開するとまた鳴る
 * - ミュート状態はスワイプリールと同じ localStorage キー（recoda:reel-muted）を共有
 */
class BlindCdSfx {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rawBytes = new Map<SfxKey, ArrayBuffer>();
  private fetchingRaw = new Map<SfxKey, Promise<ArrayBuffer | null>>();
  private buffers = new Map<SfxKey, AudioBuffer>();
  private decoding = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private loops = new Map<SfxKey, ActiveLoop>();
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
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private fetchRawBytes(key: SfxKey): Promise<ArrayBuffer | null> {
    const cached = this.rawBytes.get(key);
    if (cached) {
      return Promise.resolve(cached);
    }
    const pending = this.fetchingRaw.get(key);
    if (pending) {
      return pending;
    }
    const promise = fetch(SFX_URLS[key])
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((bytes) => {
        if (bytes) {
          this.rawBytes.set(key, bytes);
        }
        return bytes;
      })
      .catch(() => null)
      .finally(() => {
        this.fetchingRaw.delete(key);
      });
    this.fetchingRaw.set(key, promise);
    return promise;
  }

  private loadBuffer(key: SfxKey): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) {
      return Promise.resolve(cached);
    }
    const pending = this.decoding.get(key);
    if (pending) {
      return pending;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return Promise.resolve(null);
    }
    const promise = this.fetchRawBytes(key)
      .then((bytes) => (bytes ? ctx.decodeAudioData(bytes.slice(0)) : null))
      .then((decoded) => {
        if (decoded) {
          this.buffers.set(key, decoded);
        }
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.decoding.delete(key);
      });
    this.decoding.set(key, promise);
    return promise;
  }

  /** 画面マウント時に AudioContext なしで MP3 バイト列だけを先読みする。 */
  preload(): void {
    if (typeof window === "undefined") {
      return;
    }
    void this.fetchRawBytes("coverTouch");
    void this.fetchRawBytes("sealPeel");
  }

  /** ユーザー操作（click / touchstart / touchend / pointerdown）の中で呼び出して AudioContext を起動する。 */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    // iOS Safari で AudioContext を確実に running 状態にするため 1 サンプルの無音を鳴らす
    tryFn(() => {
      const silent = ctx.createBuffer(1, 1, 22_050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    });
    void this.loadBuffer("coverTouch");
    void this.loadBuffer("sealPeel");
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    tryFn(() => window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0"));
    if (muted) {
      this.stopLoop("coverTouch");
      this.stopLoop("sealPeel");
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

  private stopLoop(key: SfxKey): void {
    const active = this.loops.get(key);
    if (!active) {
      return;
    }
    window.clearTimeout(active.idleTimer);
    window.clearTimeout(active.stopTimer);
    const ctx = this.ctx;
    if (ctx) {
      active.gain.gain.cancelScheduledValues(ctx.currentTime);
      active.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.018);
    }
    this.loops.delete(key);
    window.setTimeout(() => {
      tryFn(() => active.source.stop());
      tryFn(() => active.source.disconnect());
      tryFn(() => active.gain.disconnect());
    }, 90);
  }

  private driveLoop(
    key: SfxKey,
    options: { gain: number; rate: number; loopStart: number; loopEnd: number },
  ): void {
    if (this.muted) {
      this.stopLoop(key);
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    const buffer = this.buffers.get(key);
    if (!ctx || !master) {
      return;
    }
    if (!buffer) {
      void this.loadBuffer(key);
      return;
    }

    let active = this.loops.get(key);
    if (!active) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = Math.min(options.loopStart, Math.max(0, buffer.duration - 0.1));
      source.loopEnd = Math.min(options.loopEnd, buffer.duration);
      source.playbackRate.value = options.rate;

      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(master);

      const startAt =
        source.loopStart +
        Math.random() * Math.max(0.01, (source.loopEnd - source.loopStart) * 0.5);
      tryFn(() => source.start(0, startAt));

      active = { source, gain, idleTimer: 0, stopTimer: 0 };
      this.loops.set(key, active);
    }

    const now = ctx.currentTime;
    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setTargetAtTime(options.gain, now, 0.02);
    active.source.playbackRate.setTargetAtTime(options.rate, now, 0.03);

    window.clearTimeout(active.idleTimer);
    window.clearTimeout(active.stopTimer);
    const loopRef = active;
    loopRef.idleTimer = window.setTimeout(() => {
      if (this.loops.get(key) !== loopRef) {
        return;
      }
      const c = this.ctx;
      if (c) {
        loopRef.gain.gain.cancelScheduledValues(c.currentTime);
        loopRef.gain.gain.setTargetAtTime(0, c.currentTime, 0.02);
      }
      loopRef.stopTimer = window.setTimeout(() => {
        if (this.loops.get(key) === loopRef) {
          this.stopLoop(key);
        }
      }, 110);
    }, MOTION_IDLE_TIMEOUT_MS);
  }

  /**
   * カバー表面を指で軽く撫でている間の速度連動音。
   * 指が動いている間だけ柔らかく鳴り、止まると即座に消える。
   */
  updateCoverRub(speedNormalized: number): void {
    const clamped = Math.max(0, Math.min(1, speedNormalized));
    if (clamped <= 0.02) {
      return;
    }
    this.driveLoop("coverTouch", {
      gain: 0.1 + clamped * 0.28,
      rate: 0.9 + clamped * 0.26,
      loopStart: 0.08,
      loopEnd: 1.08,
    });
  }

  /** カバー表面のドラッグ終了時に即座に音を止める。 */
  stopCoverRub(): void {
    this.stopLoop("coverTouch");
  }

  /**
   * SEALED シールを手動で上へ剥がしている間の進捗・速度連動音。
   * 途中で手を止めると音も止まり、再び動かすと続きが鳴る。
   */
  updateSealPeel(speedNormalized: number): void {
    const clamped = Math.max(0, Math.min(1, speedNormalized));
    if (clamped <= 0.02) {
      return;
    }
    this.driveLoop("sealPeel", {
      gain: 0.26 + clamped * 0.54,
      rate: 0.86 + clamped * 0.34,
      loopStart: 0.06,
      loopEnd: 0.62,
    });
  }

  /** シール剥がしドラッグの中断・終了時にループ音を止める。 */
  stopSealPeel(): void {
    this.stopLoop("sealPeel");
  }

  private playOneShot(
    key: SfxKey,
    options: { gain: number; offset: number; duration?: number },
  ): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    if (!ctx || !master) {
      return;
    }
    const trigger = (buffer: AudioBuffer | null) => {
      if (!buffer || this.muted) {
        return;
      }
      const startNow = () => {
        if (this.muted) {
          return;
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 0.97 + Math.random() * 0.06;
        const env = ctx.createGain();
        env.gain.value = options.gain;
        source.connect(env);
        env.connect(master);
        const offset = Math.min(options.offset, Math.max(0, buffer.duration - 0.05));
        tryFn(() => {
          if (options.duration !== undefined) {
            source.start(0, offset, options.duration);
          } else {
            source.start(0, offset);
          }
        });
      };
      if (ctx.state === "suspended") {
        void ctx
          .resume()
          .then(startNow)
          .catch(() => undefined);
      } else {
        startNow();
      }
    };
    const cached = this.buffers.get(key);
    if (cached) {
      trigger(cached);
      return;
    }
    void this.loadBuffer(key).then(trigger);
  }

  /** タップ開封時にシールが一気に剥がれる音を鳴らす。 */
  playSealPeel(): void {
    this.stopLoop("sealPeel");
    this.playOneShot("sealPeel", { gain: 0.82, offset: 0 });
  }

  /** ドラッグで閾値を超えて剥がし切った瞬間の切り離し音を鳴らす。 */
  playSealPeelDetach(): void {
    this.stopLoop("sealPeel");
    this.playOneShot("sealPeel", { gain: 0.82, offset: 0.44 });
  }
}

function readInitialMuted(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return tryFn(() => window.localStorage.getItem(MUTED_KEY) === "1") === true;
}

export const blindCdSfx = new BlindCdSfx();
