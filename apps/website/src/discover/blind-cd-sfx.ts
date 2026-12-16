import { tryFn } from "errore";

const MUTED_KEY = "recoda:reel-muted";
const COVER_TOUCH_URL = "/assets/sfx/cover-touch.mp3";
const SEAL_PEEL_URL = "/assets/sfx/seal-peel.mp3";

type SfxKey = "coverTouch" | "sealPeel";

const SFX_URLS: Record<SfxKey, string> = {
  coverTouch: COVER_TOUCH_URL,
  sealPeel: SEAL_PEEL_URL,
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
 * ブラインド CD の触覚効果音（カバー表面の紙こすれ音・シール剥がし音）を Web Audio API で低遅延再生する。
 * - マウント時に MP3 バイト列だけ先に fetch しておき、最初のユーザー操作で即座にデコード＆アンロックする
 * - iOS Safari の消音モード・サスペンド対策として audioSession="playback" と無音バッファ再生を行う
 * - ミュート状態はスワイプリールと同じ localStorage キー（recoda:reel-muted）を共有する
 */
class BlindCdSfx {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rawBytes = new Map<SfxKey, ArrayBuffer>();
  private fetchingRaw = new Map<SfxKey, Promise<ArrayBuffer | null>>();
  private buffers = new Map<SfxKey, AudioBuffer>();
  private decoding = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private muted = readInitialMuted();
  private listeners = new Set<() => void>();
  private lastTouchAt = 0;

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

  private playBuffer(
    key: SfxKey,
    options: { gain: number; rateMin: number; rateMax: number; offsetMax?: number },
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
        const rateSpan = options.rateMax - options.rateMin;
        source.playbackRate.value = options.rateMin + Math.random() * rateSpan;

        const env = ctx.createGain();
        env.gain.value = options.gain;
        source.connect(env);
        env.connect(master);

        const offset =
          options.offsetMax && buffer.duration > options.offsetMax
            ? Math.random() * options.offsetMax
            : 0;
        tryFn(() => source.start(0, offset));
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

  /**
   * カバー表面をドラッグ・こすった時の紙／厚紙の触覚音を鳴らす。
   * 連続イベントでも不自然に重ならないよう 140ms のクールダウンを入れ、速度に応じて音量を少し変える。
   */
  playCoverTouch(speedNormalized = 0.5): void {
    const now = performance.now();
    if (now - this.lastTouchAt < 140) {
      return;
    }
    this.lastTouchAt = now;
    const clamped = Math.max(0.25, Math.min(1, speedNormalized));
    this.playBuffer("coverTouch", {
      gain: 0.55 + clamped * 0.45,
      rateMin: 0.92,
      rateMax: 1.08,
      offsetMax: 0.06,
    });
  }

  /** SEALED シールを剥がす時の音を鳴らす。 */
  playSealPeel(): void {
    this.playBuffer("sealPeel", {
      gain: 0.95,
      rateMin: 0.96,
      rateMax: 1.04,
    });
  }
}

function readInitialMuted(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return tryFn(() => window.localStorage.getItem(MUTED_KEY) === "1") === true;
}

export const blindCdSfx = new BlindCdSfx();
