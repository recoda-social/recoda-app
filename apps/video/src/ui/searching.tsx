import { interpolate, random } from "remotion";
import { easeOut, mix, progress } from "../motion";
import { artStyle, color } from "../theme";
import type { ArtVariant } from "../theme";
import { FPS } from "../timeline";

// website の chat/SearchingNotes.tsx と reel/ResultDeck.tsx の動きを、
// Remotion の決定的なフレーム関数としてそのまま再現したもの。

type NoteGlyphKind = "eighth" | "beamed" | "quarter" | "double";
type SpawnSide = "top" | "left" | "bottom" | "right";
type Point = { x: number; y: number };

type FloatingNote = {
  id: number;
  bornMs: number;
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

const GLYPHS: ReadonlyArray<NoteGlyphKind> = ["eighth", "beamed", "quarter", "double"];
const SIDES: ReadonlyArray<SpawnSide> = ["top", "left", "bottom", "right"];

function randRange(seed: string, min: number, max: number): number {
  return min + random(seed) * (max - min);
}

function easeOutCubic(tVal: number): number {
  const inv = 1 - tVal;
  return 1 - inv * inv * inv;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const clamped = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return clamped * clamped * (3 - 2 * clamped);
}

function cubicBezier(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  const inv = 1 - u;
  const inv2 = inv * inv;
  const inv3 = inv2 * inv;
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    x: inv3 * p0.x + 3 * inv2 * u * p1.x + 3 * inv * u2 * p2.x + u3 * p3.x,
    y: inv3 * p0.y + 3 * inv2 * u * p1.y + 3 * inv * u2 * p2.y + u3 * p3.y,
  };
}

function cubicBezierTangent(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  const inv = 1 - u;
  return {
    x: 3 * inv * inv * (p1.x - p0.x) + 6 * inv * u * (p2.x - p1.x) + 3 * u * u * (p3.x - p2.x),
    y: 3 * inv * inv * (p1.y - p0.y) + 6 * inv * u * (p2.y - p1.y) + 3 * u * u * (p3.y - p2.y),
  };
}

/**
 * SearchingNotes.tsx の createNote と同一の 3 次ベジェ軌道生成。
 * バブル全周（上・左・下・右）から出現し、外周を回り込みながら返信アイコン下（target）へ収束する。
 */
function createNote(
  id: number,
  bornMs: number,
  slotIndex: number,
  width: number,
  height: number,
  target: Point,
): FloatingNote {
  const s = (k: string) => `sn-${id}-${k}`;
  const side = SIDES[slotIndex % SIDES.length] ?? "top";
  const end: Point = {
    x: target.x + randRange(s("ex"), -16, 22),
    y: target.y + randRange(s("ey"), 8, 30),
  };
  const outerLeft = Math.min(end.x - randRange(s("ol"), 14, 34), -24);

  let p0: Point;
  let p1: Point;
  let p2: Point;

  if (side === "top") {
    p0 = { x: randRange(s("p0x"), width * 0.14, width * 0.86), y: randRange(s("p0y"), -8, 2) };
    p1 = { x: (p0.x + outerLeft) * 0.45, y: randRange(s("p1y"), -46, -18) };
    p2 = { x: outerLeft, y: (height + end.y) * 0.42 };
  } else if (side === "left") {
    p0 = { x: randRange(s("p0x"), -8, 2), y: randRange(s("p0y"), height * 0.14, height * 0.82) };
    p1 = { x: outerLeft - randRange(s("p1x"), 6, 20), y: p0.y + randRange(s("p1y"), -12, 20) };
    p2 = { x: outerLeft + randRange(s("p2x"), 0, 18), y: end.y - randRange(s("p2y"), 8, 30) };
  } else if (side === "right") {
    p0 = {
      x: width + randRange(s("p0x"), -2, 8),
      y: randRange(s("p0y"), height * 0.2, height * 0.84),
    };
    p1 = { x: width + randRange(s("p1x"), 20, 42), y: height + randRange(s("p1y"), 22, 48) };
    p2 = { x: (width * 0.35 + end.x) * 0.5, y: end.y + randRange(s("p2y"), 18, 42) };
  } else {
    p0 = {
      x: randRange(s("p0x"), width * 0.16, width * 0.84),
      y: height + randRange(s("p0y"), -2, 8),
    };
    p1 = { x: p0.x - randRange(s("p1x"), 24, 72), y: height + randRange(s("p1y"), 34, 62) };
    p2 = { x: end.x + randRange(s("p2x"), 40, 110), y: end.y + randRange(s("p2y"), 16, 38) };
  }

  return {
    id,
    bornMs,
    glyph: GLYPHS[Math.floor(random(s("gl")) * GLYPHS.length)] ?? "eighth",
    size: Math.round(randRange(s("sz"), 13, 17)),
    // 暗部基調のクールな雰囲気を壊さないよう、上品な控えめトーンに調整
    peakOpacity: randRange(s("op"), 0.38, 0.58),
    p0,
    p1,
    p2,
    p3: end,
    swayAmp: randRange(s("sa"), 6, 12),
    swayCycles: randRange(s("sc"), 1.1, 1.6),
    swayPhase: randRange(s("sp"), 0, Math.PI * 2),
    rotAmp: randRange(s("ra"), 9, 15),
    rotPhase: randRange(s("rp"), 0, Math.PI * 2),
    durationMs: Math.round(randRange(s("du"), 2600, 3400)),
  };
}

/** SearchingNotes.tsx の buildKeyframes の u ∈ [0, 1] における 1 点評価。 */
type NotePose = { x: number; y: number; rot: number; scale: number; opacity: number };

function evaluateNote(note: FloatingNote, u: number): NotePose {
  const startSway = Math.sin(note.swayPhase);
  const startRot = Math.sin(note.rotPhase);

  const base = cubicBezier(note.p0, note.p1, note.p2, note.p3, u);
  const tangent = cubicBezierTangent(note.p0, note.p1, note.p2, note.p3, u);
  const len = Math.hypot(tangent.x, tangent.y) || 1;
  const nx = -tangent.y / len;
  const ny = tangent.x / len;

  const rampIn = smoothstep(0, 0.14, u);
  const rampOut = 1 - 0.55 * smoothstep(0.76, 1, u);
  const sway =
    (Math.sin(u * Math.PI * 2 * note.swayCycles + note.swayPhase) - startSway) *
    note.swayAmp *
    rampIn *
    rampOut;
  const x = base.x + nx * sway;
  const y = base.y + ny * sway;

  const lean = Math.max(-9, Math.min(9, (tangent.x / len) * 9));
  const rot =
    lean * rampIn +
    (Math.sin(u * Math.PI * 2 * 1.15 + note.rotPhase) - startRot) * note.rotAmp * rampIn;

  const enterScale = 0.9 + 0.1 * easeOutCubic(Math.min(1, u / 0.18));
  const exitScale = 1 - 0.08 * smoothstep(0.72, 1, u);
  const scale = enterScale * exitScale;

  const fadeIn = smoothstep(0, 0.16, u);
  const fadeOut = 1 - smoothstep(0.7, 1, u);
  const opacity = note.peakOpacity * fadeIn * fadeOut;

  return { x, y, rot, scale, opacity };
}

function NoteGlyph({ kind, size }: { kind: NoteGlyphKind; size: number }) {
  if (kind === "beamed") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M6 11.8V4.2l6.2-1.2v7.6"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="4.3" cy="11.8" r="1.7" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="10.5" cy="10.6" r="1.7" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (kind === "quarter") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M9.5 11.4V3.4" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
        <ellipse
          cx="7.3"
          cy="11.6"
          rx="2.3"
          ry="1.7"
          transform="rotate(-18 7.3 11.6)"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (kind === "double") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M5.8 11.6V3.9l6.4-1.1v7.4M5.8 6.3l6.4-1.1"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <ellipse
          cx="4.2"
          cy="11.8"
          rx="1.8"
          ry="1.35"
          transform="rotate(-16 4.2 11.8)"
          fill="currentColor"
        />
        <ellipse
          cx="10.6"
          cy="10.4"
          rx="1.8"
          ry="1.35"
          transform="rotate(-16 10.6 10.4)"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8.6 11.5V3.3c1.6.5 3 1.6 3.2 3.3"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse
        cx="6.4"
        cy="11.7"
        rx="2.3"
        ry="1.7"
        transform="rotate(-18 6.4 11.7)"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * SearchingNotes.Overlay と同じ生成スケジュール（初動バースト 0/110/220/330ms + 以降 420〜580ms 間隔）で
 * 音符を流し、stopAt 以降は新規生成を止めて流れている音符だけ終点まで流し切る。
 */
export function FloatingNotes({
  frame,
  bubble,
  target,
  stopAt,
  noteColor = color.muted,
}: {
  frame: number;
  bubble: { x: number; y: number; w: number; h: number };
  target: Point;
  stopAt: number;
  noteColor?: string;
}) {
  const nowMs = (frame / FPS) * 1000;
  const stopMs = (stopAt / FPS) * 1000;

  // SearchingNotes.tsx の burstDelays + scheduleNext を決定的に展開
  const spawnTimes: Array<number> = [0, 110, 220, 330];
  let cursor = 500;
  let seq = 0;
  while (cursor <= stopMs) {
    spawnTimes.push(cursor);
    cursor += Math.round(randRange(`gap-${seq}`, 420, 580));
    seq += 1;
  }

  // bubble ローカル座標での target 位置
  const localTarget: Point = {
    x: target.x - bubble.x,
    y: target.y - bubble.y,
  };

  return (
    <div
      style={{
        position: "absolute",
        left: bubble.x,
        top: bubble.y,
        width: bubble.w,
        height: bubble.h,
        zIndex: 0,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {spawnTimes.map((bornMs, index) => {
        if (bornMs > stopMs) {
          return null;
        }
        const note = createNote(index + 1, bornMs, index, bubble.w, bubble.h, localTarget);
        const ageMs = nowMs - note.bornMs;
        if (ageMs < 0 || ageMs > note.durationMs) {
          return null;
        }
        const u = ageMs / note.durationMs;
        const { x, y, rot, scale, opacity } = evaluateNote(note, u);
        return (
          <span
            key={note.id}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: noteColor,
              opacity,
              transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
            }}
          >
            <NoteGlyph kind={note.glyph} size={note.size} />
          </span>
        );
      })}
    </div>
  );
}

// --- ResultDeck（website の reel/ResultDeck.tsx と同一のキーフレーム構造） ---

/** ResultDeck.tsx: CARD_MS = 420ms (12.6f), IMPACT_MS = 140ms (4.2f = 1/3), step ≈ 90ms (3f)。 */
const CARD_FRAMES = (420 / 1000) * FPS; // 12.6f
const IMPACT_FRAMES = CARD_FRAMES / 3; // 4.2f
const STEP_FRAMES = (95 / 1000) * FPS; // ~2.85f

const RESTING = [
  { x: 0, rotate: -2, z: 3 },
  { x: 26, rotate: 9, z: 2 },
  { x: -22, rotate: -12, z: 1 },
];

/**
 * ResultDeck.tsx と同一の出現アニメーション：
 * 奥の 1 枚（index 2）から順に配り、手前の 1 枚（index 0）が landAt に着地する。
 * 0% -> 33% は linear で translateY(28px) scale(0.86) -> scale(1.06) へ打ち付け、
 * 33% -> 100% は easeOut で scale(1) へ落ち着かせる。
 */
export function ResultDeck({
  frame,
  landAt,
  arts,
  hideTop = false,
}: {
  frame: number;
  landAt: number;
  arts: Array<ArtVariant>;
  /** トランジション中に手前のジャケット（index 0）を共有要素側へ譲る。 */
  hideTop?: boolean;
}) {
  return (
    <div style={{ position: "relative", width: 168, height: 146, marginTop: 2, marginLeft: 4 }}>
      {[2, 1, 0].map((index, order) => {
        if (hideTop && index === 0) {
          return null;
        }
        const art = arts[index];
        const rest = RESTING[index];
        const impact = landAt - (2 - order) * STEP_FRAMES;
        const start = impact - IMPACT_FRAMES;
        const end = start + CARD_FRAMES;

        const enter = progress(frame, start, impact); // linear
        const settle = progress(frame, impact, end, easeOut);

        const opacity = interpolate(frame, [start, impact], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const y = frame < impact ? mix(28, 0, enter) : 0;
        const x = frame < impact ? mix(0, rest.x, enter) : rest.x;
        const rotate = frame < impact ? mix(0, rest.rotate, enter) : rest.rotate;
        const scale = frame < impact ? mix(0.86, 1.06, enter) : mix(1.06, 1, settle);

        return (
          <div
            key={art}
            style={{
              ...artStyle(art, 120, 12),
              position: "absolute",
              top: 8,
              left: 18,
              zIndex: rest.z,
              opacity,
              boxShadow:
                "0 16px 38px rgba(0, 0, 0, 0.72), 0 4px 10px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.14)",
              transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
            }}
          />
        );
      })}
    </div>
  );
}
