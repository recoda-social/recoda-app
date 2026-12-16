import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { defineCompound } from "compound";
import { motion } from "#/motion.stylex";
import { BlindCdVirtualFeed } from "./BlindCdVirtualFeed";
import { useDiscover } from "./DiscoverContext";
import { ReviewGateModal, SignupGateModal } from "./DiscoverGates";
import { DiscoverProvider } from "./DiscoverProvider";
import { FocusedCdOverlay } from "./FocusedCdOverlay";

function DiscoverFrame({ children }: { children: ReactNode }) {
  return <div {...stylexProps(styles.root)}>{children}</div>;
}

function DiscoverChrome({ children }: { children: ReactNode }) {
  return <header {...stylexProps(styles.chrome)}>{children}</header>;
}

function DiscoverChromeStart({ children }: { children: ReactNode }) {
  return <div {...stylexProps(styles.chromeLeft)}>{children}</div>;
}

function DiscoverChromeCenter({ children }: { children: ReactNode }) {
  return <div {...stylexProps(styles.chromeCenter)}>{children}</div>;
}

function DiscoverChromeEnd({ children }: { children: ReactNode }) {
  return <div {...stylexProps(styles.chromeRight)}>{children}</div>;
}

function DiscoverBackLink() {
  const { authenticated } = useDiscover().state;
  return (
    <Link
      to="/"
      aria-label={authenticated ? "チャットに戻る" : "トップに戻る"}
      {...stylexProps(styles.roundButton)}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M15 6l-6 6 6 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </Link>
  );
}

function DiscoverCloseFocusButton() {
  const { closeFocus } = useDiscover().actions;
  return (
    <button
      type="button"
      onClick={closeFocus}
      aria-label="一覧に戻る"
      {...stylexProps(styles.roundButton)}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6L6 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function DiscoverBrandTitle() {
  return <span {...stylexProps(styles.brandPill)}>BLIND CD</span>;
}

function DiscoverFocusStatusTitle() {
  const { focusedUnsealed } = useDiscover().state;
  return (
    <span {...stylexProps(styles.brandPill)}>{focusedUnsealed ? "NOW PLAYING" : "SEALED"}</span>
  );
}

function DiscoverQuotaBadge() {
  const { remaining, authenticated } = useDiscover().state;
  const { openQuotaGate } = useDiscover().actions;
  if (remaining === null) {
    return null;
  }
  if (remaining === 0) {
    return (
      <button type="button" onClick={openQuotaGate} {...stylexProps(styles.quotaPillButton)}>
        {authenticated ? "残り 0 回 · 感想で +3 回" : "お試し終了 · 登録で続ける"}
      </button>
    );
  }
  return (
    <span {...stylexProps(styles.quotaPill)}>
      {authenticated ? `今日 残り ${remaining} 回` : "お試し 残り 1 回"}
    </span>
  );
}

function DiscoverShuffleButton() {
  const { shuffle } = useDiscover().actions;
  return (
    <button
      type="button"
      onClick={shuffle}
      aria-label="別のブラインド CD をシャッフルする"
      {...stylexProps(styles.roundButton)}
    >
      <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.66 5.66L4 15.5M4 20v-4.5h4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

function DiscoverMuteButton() {
  const { muted } = useDiscover().state;
  const { toggleMute } = useDiscover().actions;
  return (
    <button
      type="button"
      onClick={toggleMute}
      aria-pressed={muted}
      aria-label={muted ? "音を出す" : "音を消す"}
      {...stylexProps(styles.roundButton)}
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

function DiscoverFeedFooter() {
  const { hasMore, isFetchingMore } = useDiscover().state;
  const { shuffle } = useDiscover().actions;
  if (!hasMore) {
    return (
      <div {...stylexProps(styles.feedEnd)}>
        <p {...stylexProps(styles.stateText)}>いまあるブラインド CD をすべて巡りました</p>
        <button type="button" onClick={shuffle} {...stylexProps(styles.retryButton)}>
          シャッフルしてもう一度聴く
        </button>
      </div>
    );
  }
  if (isFetchingMore) {
    return (
      <div {...stylexProps(styles.moreIndicator)} aria-live="polite">
        次の CD を読み込み中…
      </div>
    );
  }
  return null;
}

function DiscoverContent() {
  const { posts, isLoading, errorMessage } = useDiscover().state;
  const { reload } = useDiscover().actions;

  if (isLoading) {
    return (
      <main {...stylexProps(styles.centerState)}>
        <p {...stylexProps(styles.stateText)}>ブラインド CD を並べています…</p>
      </main>
    );
  }
  if (errorMessage && posts.length === 0) {
    return (
      <main {...stylexProps(styles.centerState)}>
        <p {...stylexProps(styles.stateText)}>{errorMessage}</p>
        <button type="button" onClick={reload} {...stylexProps(styles.retryButton)}>
          もう一度読み込む
        </button>
      </main>
    );
  }
  if (posts.length === 0) {
    return (
      <main {...stylexProps(styles.centerState)}>
        <p {...stylexProps(styles.stateText)}>まだ公開されている感想がありません</p>
        <Link to="/" {...stylexProps(styles.retryButton)}>
          トップへ戻る
        </Link>
      </main>
    );
  }
  return (
    <BlindCdVirtualFeed>
      <DiscoverFeedFooter />
    </BlindCdVirtualFeed>
  );
}

const Discover = defineCompound({
  Provider: DiscoverProvider,
  Frame: DiscoverFrame,
  Chrome: DiscoverChrome,
  ChromeStart: DiscoverChromeStart,
  ChromeCenter: DiscoverChromeCenter,
  ChromeEnd: DiscoverChromeEnd,
  BackLink: DiscoverBackLink,
  CloseFocusButton: DiscoverCloseFocusButton,
  BrandTitle: DiscoverBrandTitle,
  FocusStatusTitle: DiscoverFocusStatusTitle,
  QuotaBadge: DiscoverQuotaBadge,
  ShuffleButton: DiscoverShuffleButton,
  MuteButton: DiscoverMuteButton,
  Content: DiscoverContent,
  FocusedOverlay: FocusedCdOverlay,
  SignupGate: SignupGateModal,
  ReviewGate: ReviewGateModal,
});

/**
 * ブラインド CD 発見画面（/discover）。
 * - Discover.Provider に状態を集約し、compound パーツを children 合成で組み立てる
 * - 一覧は仮想スクロール + 単一 WebGL スナップショットキャッシュ、フォーカス時は実時間 3D へ引き継ぐ
 */
export function DiscoverScreen() {
  return (
    <Discover.Provider>
      <Discover.Frame>
        <Discover.Chrome>
          <Discover.ChromeStart>
            <Discover.BackLink />
          </Discover.ChromeStart>
          <Discover.ChromeCenter>
            <Discover.BrandTitle />
            <Discover.QuotaBadge />
          </Discover.ChromeCenter>
          <Discover.ChromeEnd>
            <Discover.ShuffleButton />
            <Discover.MuteButton />
          </Discover.ChromeEnd>
        </Discover.Chrome>

        <Discover.Content />

        <Discover.FocusedOverlay>
          <Discover.Chrome>
            <Discover.ChromeStart>
              <Discover.CloseFocusButton />
            </Discover.ChromeStart>
            <Discover.ChromeCenter>
              <Discover.FocusStatusTitle />
            </Discover.ChromeCenter>
            <Discover.ChromeEnd>
              <Discover.MuteButton />
            </Discover.ChromeEnd>
          </Discover.Chrome>
        </Discover.FocusedOverlay>

        <Discover.SignupGate />
        <Discover.ReviewGate />
      </Discover.Frame>
    </Discover.Provider>
  );
}

const styles = create({
  root: {
    position: "relative",
    width: "100%",
    height: "100dvh",
    overflow: "hidden",
    WebkitFontSmoothing: "antialiased",
    color: "#f8f4ee",
    backgroundColor: "#241d1e",
    backgroundImage:
      "radial-gradient(circle at 50% 38%, rgba(196, 152, 134, 0.36) 0%, rgba(46, 36, 37, 0.94) 64%, rgba(30, 23, 24, 1) 100%)",
  },
  chrome: {
    position: "absolute",
    top: "calc(env(safe-area-inset-top, 0px) + 12px)",
    right: 16,
    left: 16,
    zIndex: 10,
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "center",
    pointerEvents: "none",
  },
  chromeLeft: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-start",
  },
  chromeRight: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  chromeCenter: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  brandPill: {
    fontSize: 11,
    fontWeight: 700,
    color: "rgba(245, 241, 234, 0.88)",
    letterSpacing: "0.18em",
  },
  quotaPill: {
    paddingBlock: 2,
    paddingInline: 9,
    fontSize: 11,
    fontWeight: 600,
    color: "rgba(245, 241, 234, 0.78)",
    backgroundColor: "rgba(245, 241, 234, 0.1)",
    borderRadius: 9999,
  },
  quotaPillButton: {
    paddingBlock: 3,
    paddingInline: 10,
    fontSize: 11,
    fontWeight: 700,
    color: "#1b1416",
    pointerEvents: "auto",
    cursor: "pointer",
    backgroundColor: "#f5d7b8",
    borderStyle: "none",
    borderRadius: 9999,
  },
  roundButton: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    padding: 0,
    color: "#f5f1ea",
    textDecoration: "none",
    pointerEvents: "auto",
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "rgba(245, 241, 234, 0.1)",
    borderStyle: "none",
    borderRadius: 9999,
    backdropFilter: "blur(8px)",
    transform: { default: null, ":active": "scale(0.92)" },
    transition: `transform 160ms ${motion.easeOut}, background-color 150ms ease`,
  },
  centerState: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: "100%",
    paddingInline: 24,
    textAlign: "center",
  },
  feedEnd: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: 40,
    paddingInline: 24,
    textAlign: "center",
  },
  stateText: {
    margin: 0,
    fontSize: 15,
    color: "rgba(245, 241, 234, 0.78)",
  },
  retryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: 10,
    paddingInline: 20,
    fontSize: 14,
    fontWeight: 600,
    color: "#1b1416",
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: "#f5f1ea",
    borderStyle: "none",
    borderRadius: 9999,
  },
  moreIndicator: {
    paddingBlock: 20,
    fontSize: 12,
    color: "rgba(245, 241, 234, 0.56)",
    textAlign: "center",
  },
});
