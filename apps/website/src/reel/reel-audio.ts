import { tryFn } from "errore";
const MUTED_KEY = "recoda:reel-muted";

/** iOS Safari で、タップの中で <audio> を一度動かしておくための極小の無音 WAV。 */
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

/**
 * 投稿のあとに流す音。1 つの <audio> を Web Audio に通して音量を変える。音には手を加えず、拍も読まない。
 * iOS Safari は <audio> の volume を変えられないので、音量は GainNode で変える。
 * iOS はユーザーの操作の中でしか音を出し始められないので、送信のタップの中で prime() を呼ぶ。そのときは何も鳴らさない。
 */
export class ReelAudio {
  private el: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private level = 1;
  private muted = tryFn(() => window.localStorage.getItem(MUTED_KEY) === "1") === true;
  private url = "";
  private onEnded: (() => void) | null = null;
  private listeners = new Set<() => void>();

  /** Web Audio を使えるか。使えない環境（テストの jsdom など）では音を出さない。 */
  get supported() {
    return typeof window !== "undefined" && typeof window.AudioContext === "function";
  }

  /** タップの処理の中で呼ぶ。<audio> と AudioContext を、ユーザーの操作の中で作って動かす。 */
  private unlock() {
    if (!this.supported) {
      return null;
    }
    if (!this.el || !this.ctx) {
      const el = new Audio();
      // Web Audio に通すには CORS が要る。試聴音源（audio-ssl.itunes.apple.com）は Access-Control-Allow-Origin: * を返す。
      el.crossOrigin = "anonymous";
      el.preload = "auto";
      el.addEventListener("ended", () => this.onEnded?.());
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      ctx.createMediaElementSource(el).connect(gain);
      gain.connect(ctx.destination);
      gain.gain.value = 0;
      this.el = el;
      this.ctx = ctx;
      this.gain = gain;
    }
    void this.ctx.resume();
    return this.el;
  }

  private target() {
    return this.muted ? 0 : this.level;
  }

  /** 音量をすぐに変える。フェードはしない（MusicKit のコンテンツは手を加えずに流す）。 */
  private applyVolume() {
    const { ctx, gain } = this;
    if (!ctx || !gain) {
      return;
    }
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(this.target(), ctx.currentTime);
  }

  /**
   * あとでリールの試聴を流せるよう、<audio> と AudioContext を動かしておく。送信のタップの中で呼ぶ。
   * 流すのは無音の WAV だけで、投稿した曲は流さない。
   */
  prime() {
    const el = this.unlock();
    if (el && el.paused && !this.url) {
      el.src = SILENT_WAV_DATA_URI;
      void el.play().catch(() => undefined);
    }
  }

  /** 曲を替える。いまの曲を止めて、すぐに次の曲を流す。 */
  play(url: string, level = 1) {
    const el = this.el;
    if (!el) {
      return;
    }
    this.level = level;
    this.applyVolume();
    if (this.url !== url) {
      this.url = url;
      el.src = url;
    }
    if (el.paused) {
      void el.play().catch(() => undefined);
    }
  }

  stop() {
    this.url = "";
    this.el?.pause();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    tryFn(() => window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0"));
    this.applyVolume();
    for (const fn of this.listeners) {
      fn();
    }
  }

  isMuted() {
    return this.muted;
  }

  /** 消音の状態が変わったときに呼ぶ関数を登録する。返り値で登録を外す。 */
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** 試聴が最後まで流れたときに呼ぶ関数を決める。 */
  setOnEnded(fn: (() => void) | null) {
    this.onEnded = fn;
  }
}
