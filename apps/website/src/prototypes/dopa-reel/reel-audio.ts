import { analyzeTempo } from "./tempo";
import type { TempoMap } from "./tempo";

/**
 * リールの音。1 つの <audio> を Web Audio に通し、音量のフェードと低音の強さの読み取りをする。
 * iOS Safari は <audio> の volume を変えられないので、音量は GainNode で変える。
 */
export class ReelAudio {
  readonly el: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private bins = new Uint8Array(128);
  private level = 1;
  private muted = false;
  private average = 0;
  private lastBeat = 0;
  /** 直近の拍の間隔（ms）。中央値をテンポの周期にする。 */
  private intervals: Array<number> = [];
  /** 1 拍の長さ（ms）。拍がまだ取れないあいだは 120 BPM とみなす。 */
  private period = 500;
  private swapTimer = 0;
  /** 曲ごとに、前もって求めた拍の位置。求め終わるまでは入っていない。 */
  private tempos = new Map<string, TempoMap>();
  private requested = new Set<string>();
  private url = "";
  private lastIndex = -1;
  /** 直前に beat() が true を返した拍の強さ（0〜1）。動きの大きさに掛ける。 */
  hit = 0;
  private onEnded: (() => void) | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.el = new Audio();
    // 試聴音源（audio-ssl.itunes.apple.com）は Access-Control-Allow-Origin: * を返すので、波形を読める。
    this.el.crossOrigin = "anonymous";
    this.el.preload = "auto";
    this.el.addEventListener("ended", () => this.onEnded?.());
  }

  /** 試聴が最後まで流れたときに呼ぶ関数を決める。 */
  setOnEnded(fn: (() => void) | null) {
    this.onEnded = fn;
  }

  /** タップの処理の中で呼ぶ。iOS はユーザーの操作の中でしか音を出し始められない。 */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(this.el);
      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      // 波形はミュート中も読めるように、音量の手前から取る。
      source.connect(analyser);
      source.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.value = 0;
      this.ctx = ctx;
      this.gain = gain;
      this.analyser = analyser;
      this.bins = new Uint8Array(analyser.frequencyBinCount);
    }
    void this.ctx.resume();
  }

  private target() {
    return this.muted ? 0 : this.level;
  }

  private fadeTo(value: number, seconds: number) {
    const { ctx, gain } = this;
    if (!ctx || !gain) {
      this.el.volume = value;
      return;
    }
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setTargetAtTime(value, ctx.currentTime, seconds / 3);
  }

  /** 曲を替える。いまの曲を 120ms で絞ってから、次の曲を 250ms で上げる。 */
  play(url: string, level = 1) {
    this.level = level;
    window.clearTimeout(this.swapTimer);
    if (this.el.src === url) {
      if (this.el.paused) {
        void this.el.play().catch(() => undefined);
      }
      this.fadeTo(this.target(), 0.25);
      return;
    }
    // 曲が替わったら、テンポを測り直す（周期は前の曲の値から始める）。
    this.intervals = [];
    this.url = url;
    this.lastIndex = -1;
    this.measure(url);
    this.fadeTo(0, 0.12);
    this.swapTimer = window.setTimeout(
      () => {
        this.el.src = url;
        void this.el.play().catch(() => undefined);
        this.fadeTo(this.target(), 0.25);
      },
      this.el.paused ? 0 : 130,
    );
  }

  setMuted(muted: boolean) {
    this.muted = muted;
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

  stop() {
    window.clearTimeout(this.swapTimer);
    this.fadeTo(0, 0.2);
    this.swapTimer = window.setTimeout(() => this.el.pause(), 260);
  }

  /** 低音の強さ（0〜1）。 */
  bass() {
    const { analyser } = this;
    if (!analyser || this.el.paused) {
      return 0;
    }
    analyser.getByteFrequencyData(this.bins);
    let sum = 0;
    for (let i = 1; i <= 6; i++) {
      sum += this.bins[i] ?? 0;
    }
    return sum / 6 / 255;
  }

  /** 試聴音源を裏で読み、拍の位置を求めておく。失敗したら、再生中に低音の山から拍を取るやり方のままにする。 */
  private measure(url: string) {
    const { ctx } = this;
    if (!ctx || this.requested.has(url)) {
      return;
    }
    this.requested.add(url);
    void analyzeTempo(ctx, url).then((tempo) => {
      if (!(tempo instanceof Error)) {
        this.tempos.set(url, tempo);
      }
    });
  }

  /** いま聞こえている位置での、拍の番号と位相。拍の位置がまだ求まっていなければ null。 */
  private position() {
    const tempo = this.tempos.get(this.url);
    if (!tempo) {
      return null;
    }
    // 再生位置は、音がスピーカーから出るより少し先にある。その遅れのぶん戻す。
    const heard = this.el.currentTime - (this.ctx?.outputLatency ?? 0);
    const pos = (heard - tempo.offset) / tempo.period;
    const index = Math.floor(pos);
    const strength = tempo.strengths[index] ?? 0;
    return { tempo, index, phase: pos - index, strength };
  }

  /**
   * 拍の瞬間なら true。拍の位置が求まっていれば、その位置を使う。弱い拍（静かなところ）は数えない。
   * 求まる前は、低音が直前の平均よりはっきり強くなった瞬間を拍とみなす。
   */
  beat(now: number, bass: number) {
    const at = this.analyser && !this.el.paused ? this.position() : null;
    if (at) {
      if (at.index === this.lastIndex || at.index < 0) {
        return false;
      }
      this.lastIndex = at.index;
      this.hit = at.strength;
      return at.strength >= 0.3;
    }
    this.hit = 0.5;
    return this.detect(now, bass);
  }

  private detect(now: number, bass: number) {
    this.average = this.average * 0.9 + bass * 0.1;
    if (bass > 0.5 && bass > this.average * 1.18 && now - this.lastBeat > 300) {
      const gap = now - this.lastBeat;
      // 1 拍ぶん（60〜200 BPM）の間隔だけを数える。取りこぼした拍のあとの長い間隔は捨てる。
      if (gap >= 300 && gap <= 1000) {
        this.intervals = [...this.intervals.slice(-7), gap];
        const sorted = [...this.intervals].sort((a, b) => a - b);
        this.period = sorted[Math.floor(sorted.length / 2)] ?? this.period;
      }
      this.lastBeat = now;
      return true;
    }
    return false;
  }

  /**
   * テンポに合わせた拍の位相（0〜1）。拍の瞬間が 0 で、次の拍の直前が 1 に近づく。
   * 拍を検出できなかったあいだも、推定したテンポで進み続ける。止まっているときは null。
   */
  groove(now: number): {
    phase: number;
    period: number;
    swell: number;
    strength: number;
    drive: number;
    /** 小節の何拍目か（0 が 1 拍目、4 拍子）。拍の位置が求まる前は -1。 */
    bar: number;
  } | null {
    if (!this.analyser || this.el.paused) {
      return null;
    }
    const at = this.position();
    if (at) {
      // swell: 拍ごとに強さから 0 へ減る山。勢いのない曲ほど山をなだらかにして、点滅に見えないようにする。
      const sharpness = 1.2 + at.tempo.drive * 2;
      return {
        phase: at.phase,
        period: at.tempo.period * 1000,
        swell: Math.max(0, at.strength) * (1 - at.phase) ** sharpness,
        strength: Math.max(0, at.strength),
        drive: at.tempo.drive,
        bar: (((at.index - at.tempo.downbeat) % 4) + 4) % 4,
      };
    }
    const phase = ((((now - this.lastBeat) / this.period) % 1) + 1) % 1;
    return {
      phase,
      period: this.period,
      swell: 0.5 * (1 - phase) ** 3,
      strength: 0.5,
      drive: 0.5,
      bar: -1,
    };
  }

  /** 確かめるための表示用。拍の位置を求め終えたか、テンポ、曲全体の勢い、いまの拍の強さ。 */
  status() {
    const tempo = this.tempos.get(this.url);
    const at = this.analyser && !this.el.paused ? this.position() : null;
    return {
      analyzed: tempo !== undefined,
      bpm: tempo ? 60 / tempo.period : 0,
      drive: tempo?.drive ?? 0,
      percussion: tempo?.percussion.score ?? 0,
      strength: at?.strength ?? 0,
    };
  }

  /** 試聴のどこまで進んだか（0〜1）。 */
  progress() {
    const d = this.el.duration;
    return Number.isFinite(d) && d > 0 ? Math.min(1, this.el.currentTime / d) : 0;
  }
}
