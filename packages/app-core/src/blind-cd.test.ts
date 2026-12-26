import { describe, expect, it } from "vite-plus/test";
import { createBlindCdSfx } from "./blind-cd.ts";
import type {
  AudioBufferLike,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
} from "./blind-cd.ts";
import { createMemoryStorage } from "./storage.ts";

/** setTargetAtTime が、どの値から変化を始めたか。DEFAULT は既定値から始めたことを表す。 */
type TargetStart = { param: string; from: number | "DEFAULT" };

/**
 * react-native-audio-api と同じく、前に予定のない setTargetAtTime を value ではなく既定値から始める AudioParam。
 * cancelScheduledValues(t) は、時刻 t 以降の予定を消す。
 */
function createRecordingParam(
  name: string,
  starts: Array<TargetStart>,
  clock: () => number,
): AudioParamLike {
  const events: Array<{ time: number; value: number }> = [];
  // react-native-audio-api の JS ラッパーと同じく、過去の時刻は currentTime に丸める
  const at = (time: number) => Math.max(time, clock());
  const lastBefore = (time: number): number | "DEFAULT" => {
    const previous = events.filter((event) => event.time <= time).at(-1);
    return previous ? previous.value : "DEFAULT";
  };
  return {
    value: 0,
    setValueAtTime: (value, time) => {
      events.push({ time: at(time), value });
    },
    linearRampToValueAtTime: (value, time) => {
      events.push({ time: at(time), value });
    },
    exponentialRampToValueAtTime: (value, time) => {
      events.push({ time: at(time), value });
    },
    setTargetAtTime: (target, time) => {
      starts.push({ param: name, from: lastBefore(at(time)) });
      events.push({ time: at(time), value: target });
    },
    cancelScheduledValues: (time) => {
      const kept = events.filter((event) => event.time < at(time));
      events.splice(0, events.length, ...kept);
    },
  };
}

function node(): AudioNodeLike {
  return { connect: () => undefined, disconnect: () => undefined };
}

function buffer(length: number): AudioBufferLike {
  const data = new Float32Array(length);
  return { duration: length / 48_000, getChannelData: () => data };
}

/** 記録用の AudioContext と、その時計を進める関数。 */
type RecordingContext = {
  context: AudioContextLike;
  advance: (seconds: number) => void;
};

function createRecordingContext(starts: Array<TargetStart>): RecordingContext {
  let currentTime = 0.5;
  const clock = () => currentTime;
  let filters = 0;
  const context: AudioContextLike = {
    sampleRate: 48_000,
    get currentTime() {
      return currentTime;
    },
    state: "running",
    destination: node(),
    resume: async () => undefined,
    createBuffer: (_channels, length) => buffer(length),
    createBufferSource: () => ({
      ...node(),
      buffer: null,
      loop: false,
      playbackRate: createRecordingParam("playbackRate", starts, clock),
      start: () => undefined,
      stop: () => undefined,
    }),
    createBiquadFilter: (): BiquadFilterNodeLike => {
      filters++;
      return {
        ...node(),
        type: "lowpass",
        frequency: createRecordingParam(`filter${filters}.frequency`, starts, clock),
        Q: createRecordingParam(`filter${filters}.Q`, starts, clock),
      };
    },
    createGain: () => ({ ...node(), gain: createRecordingParam("gain", starts, clock) }),
  };
  return {
    context,
    advance: (seconds) => {
      currentTime += seconds;
    },
  };
}

describe("createBlindCdSfx の摩擦音", () => {
  it("鳴り始めに、どの AudioParam も既定値（gain なら 1）から変化を始めない", () => {
    const starts: Array<TargetStart> = [];
    const { context, advance } = createRecordingContext(starts);
    const sfx = createBlindCdSfx({
      createAudioContext: () => context,
      storage: createMemoryStorage(),
    });

    sfx.unlock();
    // 同じ時刻に 2 回呼ばれても（指のイベントが続けて届いたとき）、初めの値が消えないこと
    sfx.updateCoverRub(0.6, "kraft");
    sfx.updateCoverRub(0.7, "kraft");
    advance(0.01);
    sfx.updateCoverRub(0.5, "sheet");
    // 鳴らし始めてすぐ（同じ時刻のうちに）指を離しても、既定値から始めないこと
    advance(0.2);
    sfx.updateCoverRub(0.6, "kraft");
    sfx.stopCoverRub();

    expect(starts.length).toBeGreaterThan(0);
    expect(starts.filter((start) => start.from === "DEFAULT")).toEqual([]);
  });
});
