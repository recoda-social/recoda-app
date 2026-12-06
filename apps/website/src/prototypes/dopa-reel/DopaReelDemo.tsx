import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { myPost, similarPosts } from "../post-feed/data";
import { usePalettes } from "../post-feed/palette";
import type { ComponentType } from "react";
import { Poster } from "../post-feed/Poster";
import { PosterDopa } from "../post-feed/PosterDopa";
import "../post-feed/feed.css";
import { Ambient } from "./Ambient";
import { Depth } from "./Depth";
import { DopaReel } from "./DopaReel";
import { Echo, EchoBaton, EchoOrbit, EchoSwirl, EchoWave } from "./Echo";
import { Holo } from "./Holo";
import { Lyric } from "./Lyric";
import { MuteButton } from "./MuteButton";
import { ProtoPicker } from "./ProtoPicker";
import type { ReelProps } from "./reel-playback";
import {
  AutoOpenTimer,
  ChatShell,
  ComposeBar,
  Deck,
  IdleBar,
  Reply,
  SearchingReply,
  SimilarList,
  StayButton,
  UserTurn,
  Welcome,
} from "./FakeChat";
import { ReelAudio } from "./reel-audio";
import { useReducedMotion } from "./use-reduced-motion";
import "./dopa.css";
import "./explore.css";

type Phase = "compose" | "searching" | "replied" | "reel";

/** チャットから開いた先の縦スクロールの案。ピッカーで切り替える。 */
const variants: Array<{ name: string; Component: ComponentType<ReelProps> }> = [
  { name: "Dopa", Component: DopaReel },
  { name: "Ambient", Component: Ambient },
  { name: "Echo", Component: Echo },
  { name: "Echo 波", Component: EchoWave },
  { name: "Echo 渦", Component: EchoSwirl },
  { name: "Echo 巡", Component: EchoOrbit },
  { name: "Echo 指揮", Component: EchoBaton },
  { name: "Holo", Component: Holo },
  { name: "Lyric", Component: Lyric },
  { name: "Depth", Component: Depth },
  { name: "Poster+", Component: PosterDopa },
  { name: "Poster", Component: Poster },
];
const variantNames = variants.map((v) => v.name);

function initialVariant() {
  const v = Number(new URLSearchParams(window.location.search).get("v"));
  return v >= 1 && v <= variants.length ? v - 1 : 0;
}

/** 返信が届いてから、自動でリールを開くまでの時間。CSS の .dc-cta-timer と揃える。 */
const SEARCH_MS = 1700;

/** チャットとリールを、ジャケットから広がる円で入れ替える（View Transitions）。 */
/**
 * origin は円の中心にするジャケットの位置。関数で渡すと、新しい画面を描いたあとに測る
 * （閉じるときは、戻った先の一覧のジャケットが中心になるため）。
 */
function swap(
  kind: "open" | "close",
  origin: DOMRect | null | (() => DOMRect | null),
  update: () => void,
  animate: boolean,
) {
  const html = document.documentElement;
  const place = (rect: DOMRect | null) => {
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    html.style.setProperty("--vt-x", x + "px");
    html.style.setProperty("--vt-y", y + "px");
    html.style.setProperty("--vt-r", r + "px");
  };
  if (!animate || !("startViewTransition" in document)) {
    flushSync(update);
    if (typeof origin === "function") {
      origin();
    }
    return;
  }
  if (typeof origin !== "function") {
    place(origin);
  }
  html.dataset.vt = kind;
  const transition = document.startViewTransition(() => {
    flushSync(update);
    if (typeof origin === "function") {
      place(origin());
    }
  });
  void transition.finished.then(() => {
    delete html.dataset.vt;
  });
}

export function DopaReelDemo() {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("compose");
  const [autoOpen, setAutoOpen] = useState(true);
  const [visited, setVisited] = useState(false);
  const [audio] = useState(() => new ReelAudio());
  const [variant, setVariant] = useState(initialVariant);

  // ピッカーが上に載るので、各画面の上の操作をその下へずらす（dopa.css の html[data-proto-picker]）。
  useEffect(() => {
    const html = document.documentElement;
    html.dataset.protoPicker = "";
    return () => {
      delete html.dataset.protoPicker;
    };
  }, []);
  const deckRef = useRef<HTMLButtonElement | null>(null);
  const deckRect = useRef<DOMRect | null>(null);
  const listArtRefs = useRef<Array<HTMLImageElement | null>>([]);
  // リールで最後に見ていた感想の番号。戻った先の一覧で、この感想のジャケットとつなぐ。
  const [focus, setFocus] = useState(0);
  const palette = usePalettes([myPost, ...similarPosts].map((p) => p.song.artworkUrl));

  useEffect(() => {
    if (phase !== "searching") {
      return;
    }
    const id = window.setTimeout(() => setPhase("replied"), SEARCH_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => () => audio.stop(), [audio]);

  const send = () => {
    // 送信のタップの中で音を解放し、自分が選んだ曲を小さめに流し始める。
    audio.unlock();
    audio.play(myPost.song.previewUrl, 0.45);
    setPhase("searching");
  };

  const open = (index: number) => {
    if (phase !== "replied") {
      return;
    }
    // 一度リールを見たあとは一覧のジャケットから、初めてはジャケットの束から開く。
    const from = visited ? listArtRefs.current[index] : deckRef.current;
    flushSync(() => setFocus(index));
    deckRect.current = from?.getBoundingClientRect() ?? null;
    audio.unlock();
    swap("open", deckRect.current, () => setPhase("reel"), !reduce);
  };

  const close = useCallback(
    (activeIndex: number) => {
      const index = Math.max(0, activeIndex);
      setFocus(index);
      setAutoOpen(false);
      setVisited(true);
      audio.stop();
      // 戻った先の一覧で、見ていた感想を画面の中ほどへ送り、そのジャケットを円の中心にする。
      const target = () => {
        const art = listArtRefs.current[index];
        art?.scrollIntoView({ block: "center" });
        return art?.getBoundingClientRect() ?? null;
      };
      // Esc（activeIndex = -1）はキーボードの操作なので、動きを付けない。
      swap("close", target, () => setPhase("replied"), !reduce && activeIndex >= 0);
    },
    [audio, reduce],
  );

  const restart = useCallback(() => {
    audio.stop();
    setPhase("compose");
    setAutoOpen(true);
    setVisited(false);
    setFocus(0);
  }, [audio]);

  const selectVariant = useCallback((index: number) => {
    setVariant(index);
    const url = new URL(window.location.href);
    url.searchParams.set("v", String(index + 1));
    window.history.replaceState(window.history.state, "", url);
  }, []);

  const Current = (variants[variant] ?? variants[0])?.Component ?? DopaReel;

  return (
    <>
      {phase === "reel" ? (
        <Current
          key={variant}
          audio={audio}
          palette={palette}
          hero={!reduce}
          start={focus}
          onClose={close}
        />
      ) : (
        <ChatShell
          bleed={palette(similarPosts[0]?.song.artworkUrl ?? "")}
          bleedOn={phase === "replied"}
          composer={phase === "compose" ? <ComposeBar onSend={send} /> : <IdleBar />}
          headerAction={<MuteButton audio={audio} className="dc-icon-btn" />}
          returning={visited}
        >
          {phase === "compose" ? (
            <Welcome />
          ) : (
            <>
              <UserTurn mine={palette(myPost.song.artworkUrl)} searching={phase === "searching"} />
              {phase === "searching" ? (
                <SearchingReply />
              ) : (
                <Reply
                  media={
                    visited ? (
                      <SimilarList
                        hero={!reduce}
                        focus={focus}
                        artRefs={listArtRefs}
                        onOpenAt={open}
                      />
                    ) : (
                      <Deck deckRef={deckRef} hero={!reduce} onOpen={() => open(0)} />
                    )
                  }
                  label={visited ? "もう一度見る" : `${similarPosts.length} 件をリールで見る`}
                  timer={autoOpen && !visited ? <AutoOpenTimer onDone={() => open(0)} /> : null}
                  after={
                    autoOpen && !visited ? <StayButton onStay={() => setAutoOpen(false)} /> : null
                  }
                  onOpen={() => open(0)}
                />
              )}
            </>
          )}
        </ChatShell>
      )}
      {phase === "replied" && visited ? (
        <button type="button" className="dr-restart" onClick={restart}>
          最初から
        </button>
      ) : null}
      <ProtoPicker
        names={variantNames}
        current={variant}
        onSelect={selectVariant}
        onReplay={restart}
        visible={phase === "compose"}
      />
    </>
  );
}
