import { create, keyframes, props } from "@stylexjs/stylex";
import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { BudouxText } from "#/landing/BudouxText";
import { artworkUrl } from "#/lib/musickit";
import { chatTokens as t } from "#/chat/tokens.stylex";
import { defineCompound } from "compound";
import { radius, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { FALLBACK_COLORS } from "./reel-posts";
import type { ReelPost, ReelSession } from "./reel-posts";
import { useReel } from "./ReelContext";
import { ReelViewContext, useReelView } from "./ReelViewContext";
import { useReelLike } from "./use-reel-like";
import { useActiveSlide, usePagedScroll } from "./use-reel-scroll";
import { useReducedMotion } from "./use-reduced-motion";
import { textLeading, textSize } from "#/design/typography.stylex";

const REDUCED = "@media (prefers-reduced-motion: reduce)";

/**
 * リールの画面の状態（いまのスライド、見たスライド、スクローラー）を持ち、パーツに渡す。
 * あわせて、スライドが替わったら曲を替え、試聴が終わったら次へ送り、Esc と最後の感想の先への送りで閉じる。
 */
function PosterReelRoot({ session, children }: { session: ReelSession; children: ReactNode }) {
  const { actions, meta } = useReel();
  const { audio } = meta;
  const { posts, start } = session;
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const reduce = useReducedMotion();
  const close = () => actions.close(active);
  usePagedScroll(scrollerRef, close);
  const previewUrl = posts[active]?.previewUrl ?? null;

  useEffect(() => {
    if (previewUrl) {
      audio.play(previewUrl, 1);
    } else {
      audio.stop();
    }
  }, [audio, previewUrl]);

  useEffect(() => {
    if (active > 0 && "vibrate" in navigator) {
      navigator.vibrate(8);
    }
  }, [active]);

  useEffect(() => {
    audio.setOnEnded(() => {
      const root = scrollerRef.current;
      root?.scrollBy({ top: root.clientHeight, behavior: reduce ? "instant" : "smooth" });
    });
    return () => audio.setOnEnded(null);
  }, [audio, scrollerRef, reduce]);

  // Esc はキーボードの操作なので、動きを付けずにすぐ閉じる。
  const closeNow = useEffectEvent(() => actions.close(-1));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeNow();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <ReelViewContext
      value={{ state: { posts, active, seen }, actions: { close }, meta: { scrollerRef } }}
    >
      {children}
    </ReelViewContext>
  );
}

/** 画面全体。いま見ている感想のジャケットの色で塗る。 */
function PosterReelFrame({ children }: { children: ReactNode }) {
  const { posts, active } = useReelView().state;
  const current = posts[active]?.colors ?? FALLBACK_COLORS;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="似た感覚の感想"
      {...props(styles.root, styles.colors(current.pop, current.ink))}
    >
      {/*
        iOS 26 の Safari は、ステータスバーと下のツールバーの色を、利用者が操作したあとは取り直さない（WebKit の
        canSampleTopFixedContainerEdge）。そのためバーはチャットの背景色のまま残り、スライドの色との境目がくっきり出る。
        バーの色は変えられないので、スライドの上下の端を、チャットの背景色へなめらかに溶かして境目を消す。
      */}
      <div aria-hidden="true" {...props(styles.edgeFade, styles.edgeFadeTop)} />
      <div aria-hidden="true" {...props(styles.edgeFade, styles.edgeFadeBottom)} />
      {children}
    </div>
  );
}

/** 上の帯。閉じるボタン・位置・音のボタンを並べる。 */
function PosterReelChrome({ children }: { children: ReactNode }) {
  return <div {...props(styles.chrome)}>{children}</div>;
}

function PosterReelCloseButton() {
  const { actions } = useReelView();
  return (
    <button
      type="button"
      {...props(styles.roundButton)}
      onClick={actions.close}
      aria-label="チャットに戻る"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6L6 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function PosterReelCount() {
  const { posts, active } = useReelView().state;
  return <span {...props(styles.count)}>{`${active + 1} / ${posts.length}`}</span>;
}

const getServerAudioMuted = () => false;

function PosterReelMuteButton() {
  const { audio } = useReel().meta;
  const subscribe = useCallback((fn: () => void) => audio.subscribe(fn), [audio]);
  const getSnapshot = useCallback(() => audio.isMuted(), [audio]);
  const muted = useSyncExternalStore(subscribe, getSnapshot, getServerAudioMuted);
  return (
    <button
      type="button"
      {...props(styles.roundButton)}
      aria-pressed={muted}
      aria-label={muted ? "音を出す" : "音を消す"}
      onClick={() => audio.setMuted(!muted)}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        {muted ? (
          <path
            d="M16 9.5l5 5M21 9.5l-5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}

/** いいね。押したらすぐ切り替え、失敗したら元に戻す。 */
function LikeButton({ post }: { post: ReelPost }) {
  const like = useReelLike(post);
  return (
    <button
      type="button"
      {...props(styles.action)}
      aria-pressed={like.liked}
      aria-label={like.liked ? "いいねを取り消す" : "いいね"}
      onClick={like.toggle}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z"
          fill={like.liked ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      {like.count > 0 ? <span {...props(styles.actionCount)}>{like.count}</span> : null}
    </button>
  );
}

function Slide({ post, index }: { post: ReelPost; index: number }) {
  // 一度画面に入ったスライドだけ、ジャケットと文字を出す。
  const seen = useReelView().state.seen.has(index);
  return (
    <section
      data-index={index}
      {...props(styles.slide, styles.colors(post.colors.pop, post.colors.ink))}
    >
      <div {...props(styles.body)}>
        <img
          data-reel-sticker={index}
          src={artworkUrl(post.song.artworkUrl, 400)}
          alt={`${post.song.title} のジャケット`}
          width={400}
          height={400}
          {...props(styles.sticker, seen ? styles.stickerIn : styles.stickerHidden)}
        />
        <p {...props(styles.quote, seen ? styles.textIn : styles.hidden, styles.delay100)}>
          <BudouxText text={post.content} />
        </p>
        <div {...props(styles.foot, seen ? styles.textIn : styles.hidden, styles.delay140)}>
          <div {...props(styles.song)}>
            <strong {...props(styles.songTitle)}>{post.song.title}</strong>
            <span {...props(styles.songArtist)}>{post.song.artistName}</span>
          </div>
          <span {...props(styles.author)}>{post.authorName}</span>
        </div>
      </div>
      <div {...props(styles.actions)}>
        <LikeButton post={post} />
      </div>
    </section>
  );
}

/** 感想を 1 枚ずつ縦に送るスクローラー。 */
function PosterReelSlides() {
  // state と meta を別々に読む。ref を持つ meta と同じ値から state を読むと、React Compiler が描画中の ref の読み取りとみなすため。
  const { posts } = useReelView().state;
  const { scrollerRef } = useReelView().meta;
  return (
    <div ref={scrollerRef} {...props(styles.scroller)}>
      {posts.map((post, i) => (
        <Slide key={post.id} post={post} index={i} />
      ))}
    </div>
  );
}

/** 下の案内。最後の感想では、チャットへ戻る送り方を出す。 */
function PosterReelHint() {
  const { posts, active, seen } = useReelView().state;
  const atEnd = active === posts.length - 1;
  return (
    <p {...props(styles.hint, !atEnd && seen.size > 1 && styles.hintGone)} aria-hidden="true">
      {atEnd ? "上にスワイプでチャットに戻る" : "上にスワイプで次の感想"}
      <span {...props(styles.chevron)} />
    </p>
  );
}

/** 似た感想のリールのパーツ。PosterReel.Root の中で組み合わせる。 */
const PosterReel = defineCompound({
  Root: PosterReelRoot,
  Frame: PosterReelFrame,
  Chrome: PosterReelChrome,
  CloseButton: PosterReelCloseButton,
  Count: PosterReelCount,
  MuteButton: PosterReelMuteButton,
  Slides: PosterReelSlides,
  Hint: PosterReelHint,
});

/**
 * 似た感想を 1 枚ずつ縦に送って見る画面。画面全体をジャケットの色 1 色で塗り、感想を特大の文字で載せる。
 * 見ている感想の曲の試聴を流し、流れ終わったら次の感想へ送る。リールが開いていないときは何も出さない。
 */
export function PosterReelScreen() {
  const { session } = useReel().state;
  if (!session) {
    return null;
  }
  return (
    <PosterReel.Root session={session}>
      <PosterReel.Frame>
        <PosterReel.Chrome>
          <PosterReel.CloseButton />
          <PosterReel.Count />
          <PosterReel.MuteButton />
        </PosterReel.Chrome>
        <PosterReel.Slides />
        <PosterReel.Hint />
      </PosterReel.Frame>
    </PosterReel.Root>
  );
}

/**
 * 端から内側へ、チャットの背景色を薄くしていくグラデーションの色の停止点。
 * 色の濃さ（%）は ease-in-out（2p² / 1 − (2 − 2p)²/2）を 9 段に刻んだ値で、境目が線に見えないようにする。
 * StyleX は変換時に定数を評価するが、評価できるのは式だけ（ブロックの文や function 宣言は不可）。
 * また lint（@stylexjs/valid-styles）は style の値での関数呼び出しを許さないため、文字列の定数にして埋め込む。
 */
const EDGE_FADE_STOPS = [100, 97, 88, 72, 50, 28, 13, 3, 0]
  .map((mix, i) => `color-mix(in srgb, ${t.bg} ${mix}%, transparent) ${i * 12.5}%`)
  .join(", ");

const nudge = keyframes({
  "0%": { transform: "translateY(0) rotate(225deg)" },
  "50%": { transform: "translateY(-5px) rotate(225deg)" },
  "100%": { transform: "translateY(0) rotate(225deg)" },
});

const styles = create({
  root: {
    position: "fixed",
    inset: 0,
    zIndex: 40,
    overflow: "hidden",
    WebkitFontSmoothing: "antialiased",
    // 背景はスライドごとに塗り、指と一緒に動く。ここの背景は Safari のバーと、スライドの外の色。
    // 上に重ねたボタンの文字色だけ、見ているスライドに合わせて移す。
    transition: "color 200ms ease",
  },
  colors: (pop: string, ink: string) => ({
    color: ink,
    backgroundColor: pop,
  }),
  // チャットの背景色から透明へ。ease-in-out で 9 段に刻み、境目が線に見えないようにする。
  edgeFade: {
    position: "absolute",
    right: 0,
    left: 0,
    zIndex: 3,
    height: 36,
    pointerEvents: "none",
  },
  edgeFadeTop: { top: 0, backgroundImage: `linear-gradient(to bottom, ${EDGE_FADE_STOPS})` },
  edgeFadeBottom: { bottom: 0, backgroundImage: `linear-gradient(to top, ${EDGE_FADE_STOPS})` },
  scroller: {
    position: "relative",
    height: "100%",
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    touchAction: "pan-y pinch-zoom",
    scrollSnapType: "y mandatory",
    scrollbarWidth: "none",
  },
  slide: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    // スクロールの枠の高さに合わせる（100dvh だと iOS で枠とずれる）。
    height: "100%",
    overflow: "hidden",
    scrollSnapAlign: "start",
    scrollSnapStop: "always",
  },
  chrome: {
    position: "absolute",
    top: "calc(env(safe-area-inset-top) + 12px)",
    // 発見の画面の上のボタンと同じく、左右の端から 16px に置く。
    right: space.px16,
    left: space.px16,
    zIndex: 5,
    display: "grid",
    gridTemplateColumns: "40px 1fr 40px",
    alignItems: "center",
    pointerEvents: "none",
  },
  roundButton: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    padding: 0,
    color: "inherit",
    pointerEvents: "auto",
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)",
    borderStyle: "none",
    borderRadius: radius.full,
    transform: { default: null, ":active": "scale(0.94)" },
    transition: `transform 160ms ${motion.easeOut}`,
  },
  count: {
    fontSize: textSize.footnote,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.footnote,
    textAlign: "center",
    opacity: 0.85,
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: space.px20,
    width: "min(100% - 48px, 560px)",
  },
  sticker: {
    width: 112,
    height: 112,
    borderColor: "currentColor",
    borderStyle: "solid",
    borderWidth: 4,
    borderRadius: radius.r4,
    cornerShape: "squircle",
    boxShadow: "6px 6px 0 currentColor",
    rotate: "-4deg",
  },
  // ステッカーが貼られるように入り、文字が続く。動きを減らす設定では、位置を動かさずに薄く出す。
  hidden: {
    opacity: 0,
    transform: { [REDUCED]: "none", default: "translateY(16px)" },
  },
  stickerHidden: {
    opacity: 0,
    transform: { [REDUCED]: "none", default: "scale(0.7) rotate(-6deg)" },
  },
  // ステッカーは貼られるように少し行き過ぎて戻る。文字は読むものなので、はね返らせない。
  stickerIn: {
    opacity: 1,
    transform: "none",
    transition: {
      [REDUCED]: "opacity 150ms ease",
      default: `opacity 260ms ${motion.easeOut}, transform 300ms ${motion.easeOutBack}`,
    },
  },
  textIn: {
    opacity: 1,
    transform: "none",
    transition: {
      [REDUCED]: "opacity 150ms ease",
      default: `opacity 260ms ${motion.easeOut}, transform 300ms ${motion.easeOut}`,
    },
  },
  delay100: { transitionDelay: "100ms" },
  delay140: { transitionDelay: "140ms" },
  quote: {
    margin: 0,
    fontSize: "clamp(21px, 5.6vw, 30px)",
    fontWeight: 800,
    lineHeight: 1.5,
    letterSpacing: "-0.01em",
    textWrap: "pretty",
  },
  foot: {
    display: "flex",
    gap: space.px12,
    alignItems: "end",
    justifyContent: "space-between",
    paddingTop: space.px12,
    // 右下のいいねの列と重ならないよう、右で止める。
    marginRight: space.px40,
    borderTopColor: "currentColor",
    borderTopStyle: "solid",
    borderTopWidth: 3,
  },
  song: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  songTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    whiteSpace: "nowrap",
  },
  songArtist: {
    fontSize: textSize.caption1,
    fontWeight: 600,
    lineHeight: textLeading.caption1,
    opacity: 0.75,
  },
  author: {
    flexShrink: 0,
    fontSize: textSize.footnote,
    fontWeight: 800,
    lineHeight: textLeading.footnote,
  },
  actions: {
    position: "absolute",
    // いいねの列の中心を、右上のミュートのボタンの中心（端から 36px）にそろえる。
    right: space.px12,
    bottom: "calc(env(safe-area-inset-bottom) + 24px)",
    display: "flex",
    flexDirection: "column",
  },
  action: {
    display: "grid",
    placeItems: "center",
    width: 48,
    minHeight: 48,
    padding: 0,
    color: "inherit",
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderRadius: radius.full,
    transform: { default: null, ":active": "scale(0.9)" },
    transition: `transform 160ms ${motion.easeOut}`,
  },
  actionCount: {
    // アイコンの下の余白を詰め、数とアイコンのすき間を 4px にする。
    marginTop: -8,
    fontSize: textSize.caption2,
    fontWeight: 700,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption2,
  },
  hint: {
    position: "absolute",
    right: 0,
    bottom: "calc(env(safe-area-inset-bottom) + 24px)",
    left: 0,
    margin: 0,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    textAlign: "center",
    pointerEvents: "none",
    opacity: 0.8,
    transition: "opacity 300ms ease",
  },
  hintGone: {
    opacity: 0,
  },
  chevron: {
    display: "block",
    width: 10,
    height: 10,
    marginInline: "auto",
    marginTop: space.px8,
    borderRightColor: "currentColor",
    borderRightStyle: "solid",
    borderRightWidth: 2,
    borderBottomColor: "currentColor",
    borderBottomStyle: "solid",
    borderBottomWidth: 2,
    transform: "rotate(225deg)",
    animationName: { [REDUCED]: "none", default: nudge },
    animationDuration: "1.6s",
    animationTimingFunction: motion.easeOut,
    animationIterationCount: "infinite",
  },
});
