import { tryFn } from "errore";
import { pickMoment } from "./moment";
import { analyzeTempo } from "./tempo";
import type { TempoMap } from "./tempo";

const MUTED_KEY = "recoda:reel-muted";

/** 試聴音源の終わりの手前は、拍を選ばない（秒）。音が切れる直前に見せても合わないため。 */
const TAIL_SECONDS = 0.3;

const wait = (ms: number) =>
  new Promise<null>((resolve) => {
    window.setTimeout(() => resolve(null), ms);
  });

/**
 * 投稿のあとに流す音。1 つの <audio> を Web Audio に通して音量を変え、曲ごとに拍の位置を前もって求めておく。
 * iOS Safari は <audio> の volume を変えられないので、音量は GainNode で変える。
 * iOS はユーザーの操作の中でしか音を出し始められないので、送信のタップの中で cue() を呼ぶ。
 */
export class ReelAudio {
  private el: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private level = 1;
  private muted = tryFn(() => window.localStorage.getItem(MUTED_KEY) === "1") === true;
  private swapTimer = 0;
  private url = "";
  private tempos = new Map<string, Promise<TempoMap | Error>>();
  private onEnded: (() => void) | null = null;
  private listeners = new Set<() => void>();

  /** Web Audio を使えるか。使えない環境（テストの jsdom など）では音を出さず、拍にも合わせない。 */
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
      // 試聴音源（audio-ssl.itunes.apple.com）は Access-Control-Allow-Origin: * を返すので、波形を読める。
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

  private fadeTo(value: number, seconds: number) {
    const { ctx, gain } = this;
    if (!ctx || !gain) {
      return;
    }
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setTargetAtTime(value, ctx.currentTime, seconds / 3);
  }

  /** 投稿した曲を小さめに流し始め、拍の位置を求め始める。送信のタップの中で呼ぶ。 */
  cue(url: string) {
    if (this.unlock()) {
      // 拍の分析は重い（音源の展開とフィルターと数回の走査がメインスレッドで走る）。拍に合わせるのは投稿した曲だけなので、ここでだけ始める。
      void this.tempo(url);
      this.play(url, 0.45);
    }
  }

  /** 曲を替える。いまの曲を 120ms で絞ってから、次の曲を 250ms で上げる。 */
  play(url: string, level = 1) {
    const el = this.el;
    if (!el) {
      return;
    }
    this.level = level;
    window.clearTimeout(this.swapTimer);
    if (this.url === url) {
      if (el.paused) {
        void el.play().catch(() => undefined);
      }
      this.fadeTo(this.target(), 0.25);
      return;
    }
    this.url = url;
    this.fadeTo(0, 0.12);
    this.swapTimer = window.setTimeout(
      () => {
        el.src = url;
        void el.play().catch(() => undefined);
        this.fadeTo(this.target(), 0.25);
      },
      el.paused ? 0 : 130,
    );
  }

  stop() {
    window.clearTimeout(this.swapTimer);
    this.fadeTo(0, 0.2);
    const el = this.el;
    this.url = "";
    this.swapTimer = window.setTimeout(() => el?.pause(), 260);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    tryFn(() => window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0"));
    this.fadeTo(this.target(), 0.15);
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

  /** 曲の拍の位置。一度求めたら覚えておく。 */
  private tempo(url: string) {
    const known = this.tempos.get(url);
    if (known) {
      return known;
    }
    const ctx = this.ctx;
    const job = ctx ? analyzeTempo(ctx, url) : Promise.resolve(new Error("AudioContext がない"));
    this.tempos.set(url, job);
    return job;
  }

  /** いま聞こえている位置（秒）。再生位置は、音がスピーカーから出るより少し先にあるので、その遅れのぶん戻す。 */
  private heard() {
    const el = this.el;
    if (!el || el.paused || !this.url) {
      return null;
    }
    return el.currentTime - (this.ctx?.outputLatency ?? 0);
  }

  /**
   * いま流れている曲で、minMs 後から maxMs 後までのうち、最も近い目立つ拍まで何 ms か（delayMs）と、1 拍の長さ（beatMs）。
   * 拍の位置を求め終えていなければ、patienceMs まで待つ。曲が流れていない、または拍が見つからなければ null。
   */
  async untilMoment(range: {
    minMs: number;
    maxMs: number;
    patienceMs: number;
    downbeatOnly: boolean;
  }): Promise<{ delayMs: number; beatMs: number } | null> {
    const url = this.url;
    if (!url || this.heard() === null) {
      return null;
    }
    const tempo = await Promise.race([this.tempo(url), wait(range.patienceMs)]);
    const now = this.heard();
    if (!tempo || tempo instanceof Error || now === null || this.url !== url) {
      return null;
    }
    const duration = this.el?.duration ?? 0;
    const end = Number.isFinite(duration) && duration > 0 ? duration - TAIL_SECONDS : Infinity;
    const at = pickMoment(tempo, {
      from: now + range.minMs / 1000,
      to: Math.min(end, now + range.maxMs / 1000),
      downbeatOnly: range.downbeatOnly,
    });
    return at === null ? null : { delayMs: (at - now) * 1000, beatMs: tempo.period * 1000 };
  }
}
