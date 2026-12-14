import type { CSSProperties } from "react";
import { uiFont } from "../theme";

// iOS の日本語ローマ字キーボード（ダーク）。押したキーの上に、拡大した文字（ポップアップ）を出す。

const ROWS: Array<Array<string>> = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ー"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

const KEY_W = 33;
const KEY_H = 42;
const GAP = 6;
const ROW_GAP = 12;
const PAD_X = 3;

const keyBase: CSSProperties = {
  position: "absolute",
  display: "grid",
  placeItems: "center",
  height: KEY_H,
  fontSize: 22,
  color: "#fff",
  borderRadius: 6,
  boxShadow: "0 1px 0 rgba(0, 0, 0, 0.55)",
};
const LETTER = "#6b6b6f";
const FUNCTION = "#46464a";

type KeyBox = { key: string; x: number; y: number; w: number };

function layout(): Array<KeyBox> {
  const boxes: Array<KeyBox> = [];
  const width = 393 - PAD_X * 2;
  ROWS.forEach((row, r) => {
    const rowWidth = row.length * KEY_W + (row.length - 1) * GAP;
    const left = PAD_X + (width - rowWidth) / 2;
    row.forEach((key, i) => {
      boxes.push({ key, x: left + i * (KEY_W + GAP), y: r * (KEY_H + ROW_GAP), w: KEY_W });
    });
  });
  return boxes;
}

const BOXES = layout();
const BOTTOM_Y = 3 * (KEY_H + ROW_GAP);
/** 「、」「。」はこの下段のキーで打つ。 */
const PUNCT_BOX: KeyBox = { key: "、。?!", x: 258, y: BOTTOM_Y, w: 44 };

const KEYBOARD_HEIGHT = 44 + 8 + 4 * KEY_H + 3 * ROW_GAP + 70;

export function Keyboard({
  candidates,
  choosing,
  pressedKey,
}: {
  candidates: Array<string>;
  choosing: boolean;
  pressedKey: string | null;
}) {
  const pressedBox =
    pressedKey === null
      ? undefined
      : pressedKey === "、" || pressedKey === "。"
        ? PUNCT_BOX
        : BOXES.find((b) => b.key === pressedKey);
  return (
    <div
      style={{
        position: "relative",
        height: KEYBOARD_HEIGHT,
        fontFamily: uiFont,
        backgroundColor: "#2b2b2e",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: 44,
          paddingInline: 10,
          gap: 4,
          color: "#fff",
          fontSize: 17,
        }}
      >
        {candidates.map((c, i) => (
          <span
            key={c}
            style={{
              paddingBlock: 6,
              paddingInline: 14,
              borderRadius: 8,
              backgroundColor: choosing && i === 0 ? "#5c5c60" : "transparent",
              borderRight: i < candidates.length - 1 ? "1px solid rgba(255,255,255,0.15)" : "none",
            }}
          >
            {c}
          </span>
        ))}
      </div>
      <div style={{ position: "relative", height: 4 * KEY_H + 3 * ROW_GAP, marginTop: 8 }}>
        {BOXES.map((b) => (
          <span
            key={b.key}
            style={{
              ...keyBase,
              left: b.x,
              top: b.y,
              width: b.w,
              backgroundColor: pressedBox === b ? "#8a8a8f" : LETTER,
            }}
          >
            {b.key}
          </span>
        ))}
        <span
          style={{
            ...keyBase,
            left: PAD_X,
            top: 2 * (KEY_H + ROW_GAP),
            width: 44,
            backgroundColor: FUNCTION,
            fontSize: 18,
          }}
        >
          ⇧
        </span>
        <span
          style={{
            ...keyBase,
            right: PAD_X,
            top: 2 * (KEY_H + ROW_GAP),
            width: 44,
            backgroundColor: FUNCTION,
            fontSize: 18,
          }}
        >
          ⌫
        </span>
        <span
          style={{
            ...keyBase,
            left: PAD_X,
            top: BOTTOM_Y,
            width: 44,
            backgroundColor: FUNCTION,
            fontSize: 15,
          }}
        >
          123
        </span>
        <span
          style={{
            ...keyBase,
            left: PAD_X + 50,
            top: BOTTOM_Y,
            width: 44,
            backgroundColor: FUNCTION,
            fontSize: 18,
          }}
        >
          ☺︎
        </span>
        <span
          style={{
            ...keyBase,
            left: PAD_X + 100,
            top: BOTTOM_Y,
            width: 152,
            backgroundColor: LETTER,
            fontSize: 15,
          }}
        >
          空白
        </span>
        <span
          style={{
            ...keyBase,
            left: PUNCT_BOX.x,
            top: BOTTOM_Y,
            width: PUNCT_BOX.w,
            fontSize: 14,
            backgroundColor: pressedBox === PUNCT_BOX ? "#8a8a8f" : LETTER,
          }}
        >
          、。
        </span>
        <span
          style={{
            ...keyBase,
            right: PAD_X,
            top: BOTTOM_Y,
            width: 82,
            backgroundColor: FUNCTION,
            fontSize: 15,
          }}
        >
          {choosing || candidates.length > 0 ? "確定" : "改行"}
        </span>
        {pressedBox !== undefined && pressedBox !== PUNCT_BOX ? (
          <KeyPopup box={pressedBox} />
        ) : null}
      </div>
    </div>
  );
}

/** 押したキーの拡大表示。キーの上に、幅を広げた文字の札を出す。 */
function KeyPopup({ box }: { box: KeyBox }) {
  const w = box.w + 22;
  return (
    <span
      style={{
        position: "absolute",
        left: box.x - 11,
        top: box.y - 58,
        display: "grid",
        placeItems: "center",
        width: w,
        height: 56,
        fontSize: 34,
        color: "#fff",
        backgroundColor: "#8a8a8f",
        borderRadius: 10,
        boxShadow: "0 4px 14px rgba(0, 0, 0, 0.5)",
      }}
    >
      {box.key}
    </span>
  );
}
