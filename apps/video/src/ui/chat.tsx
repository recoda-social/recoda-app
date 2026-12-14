import type { CSSProperties, ReactNode } from "react";
import { artStyle, color, uiFont } from "../theme";
import type { Song } from "../theme";
import { GlobeIcon, LockIcon, NoteIcon, PauseIcon, SendIcon, SparkIcon } from "./icons";

/** Recoda のモノクロ音符マーク（ダーク UI・ロックアップ共通）。 */
export function RecodaMark({
  size = 24,
  color: fill = "#f2f2f5",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      {/* 左の音符（上向きカーブ＋下の楕円） */}
      <path
        d="M22.5 45.5L26.5 23.5C27.4 18.6 31.1 16 35.5 16"
        stroke={fill}
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      <ellipse
        cx="17.8"
        cy="47.2"
        rx="7.6"
        ry="5.6"
        transform="rotate(-24 17.8 47.2)"
        fill={fill}
      />
      {/* 右の音符（下向きカーブ＋上の楕円） */}
      <path
        d="M41.5 18.5L37.5 40.5C36.6 45.4 32.9 48 28.5 48"
        stroke={fill}
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      <ellipse
        cx="46.2"
        cy="16.8"
        rx="7.6"
        ry="5.6"
        transform="rotate(-24 46.2 16.8)"
        fill={fill}
      />
    </svg>
  );
}

export function ChatScreen({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        fontFamily: uiFont,
        color: color.text,
        backgroundColor: color.bg,
        WebkitFontSmoothing: "antialiased",
      }}
    >
      {children}
    </div>
  );
}

function Avatar({ size, label }: { size: number; label: string }) {
  return (
    <span
      style={{
        display: "inline-flex",
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        fontSize: size * 0.42,
        fontWeight: 600,
        color: color.text,
        backgroundColor: color.elevated,
        border: `1px solid ${color.borderStrong}`,
        borderRadius: 9999,
      }}
    >
      {label}
    </span>
  );
}

export function TopBar() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: 46,
        paddingInline: 16,
        borderBottom: `1px solid ${color.border}`,
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 24,
            height: 24,
            backgroundColor: color.elevated,
            border: `1px solid ${color.borderStrong}`,
            borderRadius: 6,
          }}
        >
          <RecodaMark size={16} color={color.text} />
        </span>
        <span
          style={{ fontSize: 15, fontWeight: 600, letterSpacing: "-0.015em", color: color.text }}
        >
          Recoda
        </span>
      </div>
      <Avatar size={26} label="Y" />
    </div>
  );
}

/** 再生中の曲。elapsed は経過秒。 */
export function MiniPlayer({ song, elapsed }: { song: Song; elapsed: number }) {
  const duration = 232;
  const ratio = Math.min(elapsed / duration, 1);
  const time = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}`;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 9,
        paddingBlock: "12px 11px",
        paddingInline: 16,
        borderBottom: `1px solid ${color.border}`,
        backgroundColor: "#141417",
      }}
    >
      <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
        <div style={artStyle(song.art, 38, 7)} />
        <div style={{ display: "flex", flexGrow: 1, flexDirection: "column", gap: 2, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
            <span
              style={{ fontSize: 15, fontWeight: 600, letterSpacing: "-0.01em", color: "#f0f0f3" }}
            >
              {song.title}
            </span>
            <span
              style={{
                paddingInline: 6,
                fontSize: 10,
                fontWeight: 500,
                lineHeight: "16px",
                color: color.muted,
                border: `1px solid ${color.border}`,
                borderRadius: 9999,
              }}
            >
              再生中
            </span>
          </div>
          <span style={{ fontSize: 12.5, color: color.muted }}>{song.artist}</span>
        </div>
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 30,
            height: 30,
            color: color.primaryFg,
            backgroundColor: color.primary,
            borderRadius: 9999,
          }}
        >
          <PauseIcon size={13} />
        </span>
      </div>
      <div
        style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 10, color: color.dim }}
      >
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{time}</span>
        <div
          style={{
            position: "relative",
            flexGrow: 1,
            height: 2.5,
            backgroundColor: color.hover,
            borderRadius: 2,
          }}
        >
          <div
            style={{
              width: `${ratio * 100}%`,
              height: "100%",
              backgroundColor: color.muted,
              borderRadius: 2,
            }}
          />
        </div>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>3:52</span>
      </div>
    </div>
  );
}

const WEEK: Array<{ label: string; day: number; arts: Array<Song["art"]> }> = [
  { label: "日", day: 6, arts: ["room"] },
  { label: "月", day: 7, arts: [] },
  { label: "火", day: 8, arts: ["dusk", "pastel"] },
  { label: "水", day: 9, arts: ["window"] },
  { label: "木", day: 10, arts: [] },
  { label: "金", day: 11, arts: ["coast", "forest", "room"] },
  { label: "土", day: 12, arts: [] },
];

export function CalendarStrip() {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(7, 1fr)",
        paddingBlock: "8px 10px",
        paddingInline: 8,
        borderBottom: `1px solid ${color.border}`,
      }}
    >
      {WEEK.map((cell) => {
        const today = cell.day === 11;
        return (
          <div
            key={cell.day}
            style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}
          >
            <span style={{ fontSize: 10, color: color.dim }}>{cell.label}</span>
            <span
              style={{
                display: "grid",
                placeItems: "center",
                width: 26,
                height: 26,
                fontSize: 12.5,
                fontWeight: today ? 600 : 500,
                color: today ? color.primaryFg : color.muted,
                backgroundColor: today ? color.primary : "transparent",
                borderRadius: 9999,
              }}
            >
              {cell.day}
            </span>
            <span style={{ display: "flex", height: 15 }}>
              {cell.arts.slice(0, 2).map((art, i) => (
                <span
                  key={art}
                  style={{
                    ...artStyle(art, 15, 4),
                    marginLeft: i > 0 ? -5 : 0,
                    boxShadow: `0 0 0 1.5px ${color.bg}`,
                  }}
                />
              ))}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function DayShelf({ songs }: { songs: Array<Song> }) {
  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        paddingBlock: "14px 4px",
        paddingInline: 14,
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
        <h2 style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: color.text }}>
          12月11日 に聴いた曲
        </h2>
        <span style={{ fontSize: 12, color: color.dim }}>{songs.length} 曲</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {songs.map((song) => (
          <div
            key={song.title}
            style={{
              display: "flex",
              gap: 10,
              alignItems: "center",
              height: 46,
              paddingInline: 8,
              backgroundColor: color.surface,
              border: `1px solid ${color.border}`,
              borderRadius: 11,
            }}
          >
            <span style={artStyle(song.art, 30, 6)} />
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{song.title}</span>
              <span style={{ fontSize: 11, color: color.muted }}>{song.artist}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

const pill: CSSProperties = {
  display: "inline-flex",
  gap: 4,
  alignItems: "center",
  height: 28,
  paddingInline: 10,
  fontSize: 11.5,
  fontWeight: 500,
  color: color.muted,
  border: `1px solid ${color.border}`,
  borderRadius: 9999,
};

function Segmented({ items, active }: { items: Array<ReactNode>; active: number }) {
  return (
    <span
      style={{
        display: "inline-flex",
        gap: 2,
        padding: 2,
        backgroundColor: color.bg,
        border: `1px solid ${color.border}`,
        borderRadius: 9999,
      }}
    >
      {items.map((item, i) => (
        <span
          key={i}
          style={{
            display: "inline-flex",
            gap: 4,
            alignItems: "center",
            justifyContent: "center",
            minWidth: 34,
            height: 24,
            paddingInline: 9,
            fontSize: 11.5,
            fontWeight: 600,
            color: i === active ? color.primaryFg : color.dim,
            backgroundColor: i === active ? color.primary : "transparent",
            borderRadius: 9999,
          }}
        >
          {item}
        </span>
      ))}
    </span>
  );
}

function SongAttachment({ song }: { song: Song }) {
  return (
    <div
      style={{
        display: "inline-flex",
        gap: 8,
        alignItems: "center",
        alignSelf: "flex-start",
        padding: 4,
        paddingRight: 11,
        backgroundColor: color.elevated,
        border: `1px solid ${color.border}`,
        borderRadius: 9,
      }}
    >
      <span style={artStyle(song.art, 28, 5)} />
      <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: color.text }}>{song.title}</span>
        <span style={{ fontSize: 11, color: color.muted }}>{song.artist}</span>
      </span>
    </div>
  );
}

export type ComposerState = {
  song: Song | null;
  committed: string;
  composing: string;
  focused: boolean;
  frame: number;
  /** 送信済みか（v4 同様に送信ボタンが藍色→グレーへ切り替わる）。 */
  sent?: boolean;
};

/** 画面下の入力欄（ComposerDock）。 */
export function ComposerDock({ state }: { state: ComposerState }) {
  const text = state.committed + state.composing;
  const empty = text.length === 0;
  const sent = state.sent === true;
  const caretOn = state.focused && !sent && Math.floor(state.frame / 16) % 2 === 0;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        paddingInline: 12,
        paddingBottom: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingInline: 2,
        }}
      >
        <Segmented items={["感想を書く", "曲だけを記録"]} active={0} />
        <Segmented items={[<GlobeIcon key="g" />, <LockIcon key="l" />]} active={0} />
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          padding: 11,
          backgroundColor: color.surface,
          border: `1px solid ${state.focused && !sent ? color.borderStrong : color.border}`,
          borderRadius: 18,
        }}
      >
        {state.song ? <SongAttachment song={state.song} /> : null}
        <div
          style={{
            minHeight: 32,
            paddingBlock: 2,
            fontSize: 13.5,
            lineHeight: 1.56,
            letterSpacing: "0.01em",
            color: sent ? color.muted : color.text,
          }}
        >
          {empty ? (
            <span style={{ position: "relative", color: color.dim }}>
              {caretOn ? <Caret /> : null}
              {state.song ? "感想を書く…" : "曲を選んで感想を書く…"}
            </span>
          ) : (
            <span>
              {state.committed}
              <span
                style={{
                  textDecoration: "underline",
                  textUnderlineOffset: 4,
                  textDecorationThickness: 1.5,
                }}
              >
                {state.composing}
              </span>
              {caretOn ? <Caret /> : null}
            </span>
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 2,
          }}
        >
          <div style={{ display: "flex", gap: 6 }}>
            <span style={pill}>
              <NoteIcon />
              曲を選ぶ
            </span>
            <span style={pill}>
              <SparkIcon />
              ヒント
            </span>
          </div>
          <span
            style={{
              display: "grid",
              placeItems: "center",
              width: 30,
              height: 30,
              color: sent || empty ? color.dim : "#f4f4f8",
              backgroundColor: sent || empty ? color.sendSent : color.sendActive,
              borderRadius: 9999,
            }}
          >
            <SendIcon size={15} />
          </span>
        </div>
      </div>
    </div>
  );
}

function Caret() {
  return (
    <span
      style={{
        display: "inline-block",
        width: 2,
        height: 20,
        marginInline: 1,
        verticalAlign: "-4px",
        backgroundColor: "#7c7ee6",
        borderRadius: 1,
      }}
    />
  );
}

export function Welcome() {
  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        paddingBlock: 24,
        paddingInline: 16,
      }}
    >
      <h1
        style={{
          margin: 0,
          fontSize: 19,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          color: color.text,
        }}
      >
        どの曲の感想を残しますか？
      </h1>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: color.muted }}>
        曲を選んで感想を送ると、近い感覚の曲が返ってきます。
      </p>
    </section>
  );
}

/** 投稿した感想の吹き出し（右寄せ、曲のカードつき）。 */
export function UserBubble({ song, text }: { song: Song; text: string }) {
  return (
    <article
      style={{ display: "flex", gap: 9, alignItems: "flex-start", justifyContent: "flex-end" }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          maxWidth: 296,
          paddingBlock: 12,
          paddingInline: 14,
          backgroundColor: color.surface,
          border: `1px solid ${color.border}`,
          borderRadius: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "center",
            padding: 8,
            backgroundColor: color.elevated,
            border: `1px solid ${color.border}`,
            borderRadius: 11,
          }}
        >
          <span style={artStyle(song.art, 38, 6)} />
          <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#f0f0f3" }}>{song.title}</span>
            <span style={{ fontSize: 11.5, color: color.muted }}>{song.artist}</span>
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.58, color: color.text }}>{text}</p>
      </div>
      <Avatar size={28} label="Y" />
    </article>
  );
}

/** Recoda からの返信の行。モノクロのマークと状態テキスト、その下に結果カード。 */
export function AssistantRow({
  text,
  meta,
  dimText = false,
  children,
}: {
  text: string;
  meta?: string;
  dimText?: boolean;
  children?: ReactNode;
}) {
  return (
    <article style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <span
        style={{
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          width: 28,
          height: 28,
          backgroundColor: color.elevated,
          border: `1px solid ${color.borderStrong}`,
          borderRadius: 8,
        }}
      >
        <RecodaMark size={17} color={color.text} />
      </span>
      <div
        style={{
          display: "flex",
          flexGrow: 1,
          flexDirection: "column",
          gap: 10,
          paddingTop: 4,
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <p
            style={{
              margin: 0,
              fontSize: 14,
              lineHeight: 1.5,
              color: dimText ? color.muted : color.text,
            }}
          >
            {text}
          </p>
          {meta ? (
            <span
              style={{
                fontSize: 12,
                fontVariantNumeric: "tabular-nums",
                color: color.dim,
                letterSpacing: "0.02em",
              }}
            >
              {meta}
            </span>
          ) : null}
        </div>
        {children}
      </div>
    </article>
  );
}
