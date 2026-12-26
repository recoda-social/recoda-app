import { createCompoundContext, defineCompound } from "compound";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Image, useImage } from "expo-image";
import type { ImageRef } from "expo-image";
import { View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet, useUnistyles } from "react-native-unistyles";

type NoteGlyphKind = "eighth" | "beamed" | "quarter" | "double";

/** 先に読み込んでおいた 4 種類の音符の画像。読み込みが終わるまでは null。 */
export type NoteGlyphImages = Record<NoteGlyphKind, ImageRef>;

// web の SearchingNotes の NoteGlyph と同じ形。{c} を色に置き換える。
// 小さく表示しても滲まないよう、48pt で描いてから縮める。
const GLYPH_SVGS: Record<NoteGlyphKind, string> = {
  eighth:
    '<path d="M8.6 11.5V3.3c1.6.5 3 1.6 3.2 3.3" stroke="{c}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="6.4" cy="11.7" rx="2.3" ry="1.7" transform="rotate(-18 6.4 11.7)" fill="{c}"/>',
  beamed:
    '<path d="M6 11.8V4.2l6.2-1.2v7.6" stroke="{c}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4.3" cy="11.8" r="1.7" stroke="{c}" stroke-width="1.4"/><circle cx="10.5" cy="10.6" r="1.7" stroke="{c}" stroke-width="1.4"/>',
  quarter:
    '<path d="M9.5 11.4V3.4" stroke="{c}" stroke-width="1.45" stroke-linecap="round"/><ellipse cx="7.3" cy="11.6" rx="2.3" ry="1.7" transform="rotate(-18 7.3 11.6)" fill="{c}"/>',
  double:
    '<path d="M5.8 11.6V3.9l6.4-1.1v7.4M5.8 6.3l6.4-1.1" stroke="{c}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="4.2" cy="11.8" rx="1.8" ry="1.35" transform="rotate(-16 4.2 11.8)" fill="{c}"/><ellipse cx="10.6" cy="10.4" rx="1.8" ry="1.35" transform="rotate(-16 10.6 10.4)" fill="{c}"/>',
};

function glyphUri(kind: NoteGlyphKind, color: string): string {
  const body = GLYPH_SVGS[kind].replaceAll("{c}", color);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 16 16" fill="none">${body}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/**
 * 4 種類の音符を先に読み込む。似た感想を探し始めたときにすぐ流せるよう、投稿の画面を開いた時点で呼ぶ。
 */
export function useNoteGlyphImages(): NoteGlyphImages | null {
  const { theme } = useUnistyles();
  const color = theme.colors.muted;
  const eighth = useImage(glyphUri("eighth", color), undefined, [color]);
  const beamed = useImage(glyphUri("beamed", color), undefined, [color]);
  const quarter = useImage(glyphUri("quarter", color), undefined, [color]);
  const double = useImage(glyphUri("double", color), undefined, [color]);
  if (!eighth || !beamed || !quarter || !double) {
    return null;
  }
  return { eighth, beamed, quarter, double };
}

type Point = { x: number; y: number };
type SpawnSide = "top" | "left" | "bottom" | "right";

type FloatingNote = {
  id: number;
  glyph: NoteGlyphKind;
  size: number;
  peakOpacity: number;
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
  swayAmp: number;
  swayCycles: number;
  swayPhase: number;
  rotAmp: number;
  rotPhase: number;
  durationMs: number;
};

type Size = { width: number; height: number };

const MAX_CONCURRENT_NOTES = 10;
const GLYPHS: ReadonlyArray<NoteGlyphKind> = ["eighth", "beamed", "quarter", "double"];
const SIDES: ReadonlyArray<SpawnSide> = ["top", "left", "bottom", "right"];
const BURST_DELAYS: ReadonlyArray<number> = [0, 110, 220, 330];

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  "worklet";
  const clamped = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return clamped * clamped * (3 - 2 * clamped);
}

function easeOutCubic(value: number): number {
  "worklet";
  const inv = 1 - value;
  return 1 - inv * inv * inv;
}

function cubicBezier(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  "worklet";
  const inv = 1 - u;
  const inv2 = inv * inv;
  const u2 = u * u;
  return {
    x: inv2 * inv * p0.x + 3 * inv2 * u * p1.x + 3 * inv * u2 * p2.x + u2 * u * p3.x,
    y: inv2 * inv * p0.y + 3 * inv2 * u * p1.y + 3 * inv * u2 * p2.y + u2 * u * p3.y,
  };
}

function cubicBezierTangent(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  "worklet";
  const inv = 1 - u;
  return {
    x: 3 * inv * inv * (p1.x - p0.x) + 6 * inv * u * (p2.x - p1.x) + 3 * u * u * (p3.x - p2.x),
    y: 3 * inv * inv * (p1.y - p0.y) + 6 * inv * u * (p2.y - p1.y) + 3 * u * u * (p3.y - p2.y),
  };
}

/**
 * 投稿カードの四辺（上・左・下・右）から出て、外周を回り込み、カードの下の「似た感想を探しています…」へ集まる
 * 3 次ベジェの軌道を作る。web の SearchingNotes と同じ作り方で、左へはみ出す量だけ画面の余白に収める。
 */
function createNote(id: number, slotIndex: number, { width, height }: Size): FloatingNote {
  const side = SIDES[slotIndex % SIDES.length] ?? "top";
  const end: Point = { x: randomRange(8, 40), y: height + randomRange(10, 30) };
  const outerLeft = Math.min(end.x - randomRange(14, 34), -10);

  let p0: Point;
  let p1: Point;
  let p2: Point;
  if (side === "top") {
    p0 = { x: randomRange(width * 0.14, width * 0.86), y: randomRange(-8, 2) };
    p1 = { x: (p0.x + outerLeft) * 0.45, y: randomRange(-46, -18) };
    p2 = { x: outerLeft, y: (height + end.y) * 0.42 };
  } else if (side === "left") {
    p0 = { x: randomRange(-8, 2), y: randomRange(height * 0.14, height * 0.82) };
    p1 = { x: outerLeft - randomRange(0, 6), y: p0.y + randomRange(-12, 20) };
    p2 = { x: outerLeft + randomRange(0, 18), y: end.y - randomRange(8, 30) };
  } else if (side === "right") {
    p0 = { x: width + randomRange(-10, 0), y: randomRange(height * 0.2, height * 0.84) };
    p1 = { x: width - randomRange(0, 12), y: height + randomRange(22, 48) };
    p2 = { x: (width * 0.35 + end.x) * 0.5, y: end.y + randomRange(18, 42) };
  } else {
    p0 = { x: randomRange(width * 0.16, width * 0.84), y: height + randomRange(-2, 8) };
    p1 = { x: p0.x - randomRange(24, 72), y: height + randomRange(34, 62) };
    p2 = { x: end.x + randomRange(40, 110), y: end.y + randomRange(16, 38) };
  }

  return {
    id,
    glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? "eighth",
    size: Math.round(randomRange(13, 18)),
    peakOpacity: randomRange(0.48, 0.74),
    p0,
    p1,
    p2,
    p3: end,
    swayAmp: randomRange(6, 12),
    swayCycles: randomRange(1.1, 1.6),
    swayPhase: randomRange(0, Math.PI * 2),
    rotAmp: randomRange(9, 15),
    rotPhase: randomRange(0, Math.PI * 2),
    durationMs: Math.round(randomRange(3900, 5200)),
  };
}

type SearchingNotesContextValue = {
  state: {
    /** 音符を流すか。止めたら新しい音符だけ出さず、流れている音符は終点まで流し切る。 */
    active: boolean;
    reducedMotion: boolean;
    glyphs: NoteGlyphImages | null;
    notes: ReadonlyArray<FloatingNote>;
  };
  actions: {
    /** 音符を回り込ませる枠（投稿カード）の大きさを伝える。 */
    measure: (size: Size) => void;
    /** 流れ終わった音符を消す。 */
    removeNote: (id: number) => void;
  };
  meta: Record<string, never>;
};

const [SearchingNotesContext, useSearchingNotes] =
  createCompoundContext<SearchingNotesContextValue>(
    "SearchingNotes のパーツは SearchingNotes.Provider の中で使ってください",
  );

const EMPTY_META: Record<string, never> = {};

function NoteParticle({ note, image }: { note: FloatingNote; image: ImageRef }) {
  const { removeNote } = useSearchingNotes().actions;
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: note.durationMs, easing: Easing.linear });
    const timer = setTimeout(() => removeNote(note.id), note.durationMs);
    return () => clearTimeout(timer);
  }, [note, removeNote, progress]);
  const animatedStyle = useAnimatedStyle(() => {
    const u = progress.value;
    const base = cubicBezier(note.p0, note.p1, note.p2, note.p3, u);
    const tangent = cubicBezierTangent(note.p0, note.p1, note.p2, note.p3, u);
    const len = Math.hypot(tangent.x, tangent.y) || 1;

    const rampIn = smoothstep(0, 0.14, u);
    const rampOut = 1 - 0.55 * smoothstep(0.76, 1, u);
    const sway =
      (Math.sin(u * Math.PI * 2 * note.swayCycles + note.swayPhase) - Math.sin(note.swayPhase)) *
      note.swayAmp *
      rampIn *
      rampOut;
    const lean = Math.max(-9, Math.min(9, (tangent.x / len) * 9));
    const rotate =
      lean * rampIn +
      (Math.sin(u * Math.PI * 2 * 1.15 + note.rotPhase) - Math.sin(note.rotPhase)) *
        note.rotAmp *
        rampIn;
    const scale =
      (0.9 + 0.1 * easeOutCubic(Math.min(1, u / 0.18))) * (1 - 0.08 * smoothstep(0.72, 1, u));

    return {
      opacity: note.peakOpacity * smoothstep(0, 0.16, u) * (1 - smoothstep(0.7, 1, u)),
      transform: [
        { translateX: base.x + (-tangent.y / len) * sway },
        { translateY: base.y + (tangent.x / len) * sway },
        { rotate: `${rotate}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View style={[styles.particle, animatedStyle]}>
      <Image source={image} contentFit="contain" style={{ width: note.size, height: note.size }} />
    </Animated.View>
  );
}

/** 動きを減らす設定のとき。音符を流さず、カードの周りに 3 つ置いておく。 */
function StaticNotes({ glyphs }: { glyphs: NoteGlyphImages }) {
  return (
    <>
      <Image source={glyphs.eighth} style={[styles.staticNote, styles.staticTop]} />
      <Image source={glyphs.beamed} style={[styles.staticNote, styles.staticLeft]} />
      <Image source={glyphs.quarter} style={[styles.staticNote, styles.staticBottom]} />
    </>
  );
}

function useSpawnedNotes(active: boolean, size: Size | null) {
  const [notes, setNotes] = useState<Array<FloatingNote>>([]);
  const removeNote = useCallback((id: number) => {
    setNotes((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    // 結果が出たら新しい音符だけ止め、流れている音符は終点まで流し切る（web と同じ）。
    if (!active || !size) {
      return;
    }
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    let stopped = false;
    let nextId = Date.now();
    let slot = 0;

    const spawn = () => {
      if (stopped) {
        return;
      }
      nextId += 1;
      const note = createNote(nextId, slot, size);
      slot += 1;
      setNotes((prev) => {
        const trimmed = prev.length >= MAX_CONCURRENT_NOTES ? prev.slice(1) : prev;
        return [...trimmed, note];
      });
    };
    const scheduleNext = () => {
      if (stopped) {
        return;
      }
      timers.push(
        setTimeout(
          () => {
            spawn();
            scheduleNext();
          },
          randomRange(420, 580),
        ),
      );
    };

    for (const delay of BURST_DELAYS) {
      timers.push(setTimeout(spawn, delay));
    }
    timers.push(setTimeout(scheduleNext, 500));

    return () => {
      stopped = true;
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [active, size]);

  return { notes, removeNote };
}

/**
 * 似た感想を探しているあいだ、投稿カードの周りから音符を流し、カードの下の返信へ集める（web の SearchingNotes と同じ）。
 * 音符を流すかどうか（active）と、先に読み込んだ音符の画像（glyphs）は、呼び出し側が持つ状態から渡す。
 */
function Provider({
  active,
  glyphs,
  children,
}: {
  active: boolean;
  glyphs: NoteGlyphImages | null;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const [size, setSize] = useState<Size | null>(null);
  const { notes, removeNote } = useSpawnedNotes(active && !reducedMotion && glyphs !== null, size);
  const measure = useCallback((next: Size) => {
    setSize((prev) =>
      prev && prev.width === next.width && prev.height === next.height ? prev : next,
    );
  }, []);

  return (
    <SearchingNotesContext
      value={{
        state: { active, reducedMotion, glyphs, notes },
        actions: { measure, removeNote },
        meta: EMPTY_META,
      }}
    >
      {children}
    </SearchingNotesContext>
  );
}

/** 音符を回り込ませる枠。中に Overlay と、音符を周りに流したい部品（投稿カード）を置く。 */
function Frame({ children }: { children: ReactNode }) {
  const { measure } = useSearchingNotes().actions;
  return (
    <View
      onLayout={(event: LayoutChangeEvent) => {
        const { width, height } = event.nativeEvent.layout;
        measure({ width, height });
      }}
    >
      {children}
    </View>
  );
}

/** 音符を描く層。カードの後ろに描くので、Frame の中でカードより先に置く。押す操作は受けない。 */
function Overlay() {
  const { active, reducedMotion, glyphs, notes } = useSearchingNotes().state;
  if (glyphs === null) {
    return null;
  }
  return (
    <View pointerEvents="none" style={styles.layer}>
      {reducedMotion ? (
        active ? (
          <StaticNotes glyphs={glyphs} />
        ) : null
      ) : (
        notes.map((note) => <NoteParticle key={note.id} note={note} image={glyphs[note.glyph]} />)
      )}
    </View>
  );
}

export const SearchingNotes = defineCompound({ Provider, Frame, Overlay });

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    overflow: "visible",
  },
  particle: {
    position: "absolute",
    top: 0,
    left: 0,
    opacity: 0,
  },
  staticNote: {
    position: "absolute",
    width: 14,
    height: 14,
    opacity: 0.55,
  },
  staticTop: {
    top: -18,
    left: "24%",
  },
  staticLeft: {
    top: "44%",
    left: -12,
  },
  staticBottom: {
    bottom: -20,
    left: "18%",
  },
});
