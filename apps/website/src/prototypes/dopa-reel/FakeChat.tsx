import type { ReactNode, RefObject } from "react";
import { BudouxText } from "../../landing/BudouxText";
import { artwork, myPost, similarPosts } from "../post-feed/data";
import type { Palette } from "../post-feed/palette";
import "../post-feed/Shared";

/** 本番のチャット画面に似せた外枠。中身と入力欄は、呼ぶ側が組み合わせる。 */
export function ChatShell({
  bleed,
  bleedOn,
  composer,
  headerAction,
  returning,
  children,
}: {
  bleed: Palette;
  bleedOn: boolean;
  composer: ReactNode;
  /** 見出しの右端に置く操作（消音ボタンなど） */
  headerAction: ReactNode;
  /** リールから戻ったとき true。チャットの中身を、入場の動きなしで最初から最後の位置に置く。 */
  returning: boolean;
  children: ReactNode;
}) {
  return (
    <div className="dc-root" data-returning={returning || undefined}>
      <div
        className="dc-bleed"
        data-on={bleedOn || undefined}
        style={{
          background: `radial-gradient(120% 70% at 30% 70%, ${bleed.vivid[0]} 0%, ${bleed.vivid[1]} 35%, transparent 70%)`,
        }}
        aria-hidden="true"
      />
      <header className="dc-top">
        <img src="/recoda-icon.png" alt="" width={24} height={24} />
        <span>Recoda</span>
        <div className="dc-top-action">{headerAction}</div>
      </header>
      <main className="dc-thread">{children}</main>
      {composer}
    </div>
  );
}

export function Welcome() {
  return (
    <section className="dc-welcome">
      <h1>どの曲の感想を残しますか？</h1>
      <p>曲を選んで感想を送ると、近い感覚の曲が返ってきます。</p>
    </section>
  );
}

function SongArt({ mine, searching }: { mine: Palette; searching: boolean }) {
  const [c1, c2, c3, c4] = mine.vivid;
  return (
    <span className="dc-art-wrap" data-searching={searching || undefined}>
      <span
        className="dc-art-ring"
        style={{ background: `conic-gradient(${c1}, ${c2}, ${c3}, ${c4}, ${c1})` }}
      />
      <img
        src={artwork(myPost.song.artworkUrl, 96)}
        alt=""
        width={44}
        height={44}
        className="dc-art"
      />
    </span>
  );
}

export function UserTurn({ mine, searching }: { mine: Palette; searching: boolean }) {
  return (
    <article className="dc-turn dc-turn-user">
      <div className="dc-bubble">
        <div className="dc-song">
          <SongArt mine={mine} searching={searching} />
          <span className="dc-song-meta">
            <strong>{myPost.song.title}</strong>
            <span>{myPost.song.artistName}</span>
          </span>
        </div>
        <p>
          <BudouxText text={myPost.content} />
        </p>
      </div>
    </article>
  );
}

function BotTurn({ children }: { children: ReactNode }) {
  return (
    <article className="dc-turn dc-turn-bot">
      <img className="dc-badge" src="/recoda-icon.png" alt="" width={32} height={32} />
      {children}
    </article>
  );
}

export function SearchingReply() {
  return (
    <BotTurn>
      <p className="dc-lead dc-shimmer">近い感覚の感想を探しています…</p>
    </BotTurn>
  );
}

export function Deck({
  deckRef,
  hero,
  onOpen,
}: {
  deckRef: RefObject<HTMLButtonElement | null>;
  hero: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      ref={deckRef}
      type="button"
      className="dc-deck"
      onClick={onOpen}
      aria-label="リールで見る"
    >
      {similarPosts.slice(0, 3).map((post, i) => (
        <img
          key={post.id}
          className={`dc-card dc-card-${i}${i === 0 && hero ? " dr-hero" : ""}`}
          src={artwork(post.song.artworkUrl, 400)}
          alt=""
          width={400}
          height={400}
        />
      ))}
    </button>
  );
}

/**
 * リールから戻ったあとの、本番の結果画面と同じ並びの感想の一覧（ChatThread.tsx の SimilarPostCard）。
 * focus 番目のジャケットを、リールのジャケットと画面切り替えでつなぐ。カードを押すと、その感想からリールを開く。
 */
export function SimilarList({
  hero,
  focus,
  artRefs,
  onOpenAt,
}: {
  hero: boolean;
  focus: number;
  artRefs: RefObject<Array<HTMLImageElement | null>>;
  onOpenAt: (index: number) => void;
}) {
  return (
    <div className="dc-sim-list">
      {similarPosts.map((post, i) => (
        <button key={post.id} type="button" className="dc-sim-card" onClick={() => onOpenAt(i)}>
          <span className="dc-sim-song">
            <img
              ref={(el) => {
                artRefs.current[i] = el;
              }}
              className={`dc-sim-art${hero && i === focus ? " dr-hero" : ""}`}
              src={artwork(post.song.artworkUrl, 200)}
              alt=""
              width={40}
              height={40}
            />
            <span className="dc-sim-meta">
              <span className="dc-sim-title">{post.song.title}</span>
              <span className="dc-sim-artist">{post.song.artistName}</span>
            </span>
          </span>
          <span className="dc-sim-quote">
            <BudouxText text={post.content} />
          </span>
          <span className="dc-sim-author">
            <span className="dc-sim-avatar" aria-hidden="true">
              {Array.from(post.author).slice(0, 2).join("")}
            </span>
            {post.author}
          </span>
        </button>
      ))}
    </div>
  );
}

/** 似た感想が届いた返信。label は再生ボタンの文言、timer と after はボタンの中と横に置くもの。 */
export function Reply({
  media,
  label,
  timer,
  after,
  onOpen,
}: {
  /** ジャケットの束（初めて）か、感想の一覧（リールから戻ったあと） */
  media: ReactNode;
  label: string;
  timer?: ReactNode;
  after?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <BotTurn>
      <div className="dc-reply">
        <p className="dc-lead">
          「{myPost.song.title}」の感想を投稿しました。似た感覚の感想が {similarPosts.length}{" "}
          件見つかりました。
        </p>
        {media}
        <div className="dc-cta-row">
          <button type="button" className="dc-cta" onClick={onOpen}>
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
            </svg>
            {label}
            {timer}
          </button>
          {after}
        </div>
      </div>
    </BotTurn>
  );
}

/** 自動で開くまでの残り時間。終わったら onDone を呼ぶ。 */
export function AutoOpenTimer({ onDone }: { onDone: () => void }) {
  return <span className="dc-cta-timer" onAnimationEnd={onDone} aria-hidden="true" />;
}

export function StayButton({ onStay }: { onStay: () => void }) {
  return (
    <button type="button" className="dc-stay" onClick={onStay}>
      チャットに残る
    </button>
  );
}

function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 19V5M5 12l7-7 7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 曲と感想が入った状態の入力欄。送信で onSend を呼ぶ。 */
export function ComposeBar({ onSend }: { onSend: () => void }) {
  return (
    <form
      className="dc-composer"
      data-chat-composer
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <div className="dc-chip">
        <img src={artwork(myPost.song.artworkUrl, 64)} alt="" width={24} height={24} />
        <span>
          {myPost.song.title} · {myPost.song.artistName}
        </span>
      </div>
      <div className="dc-input">
        <BudouxText text={myPost.content} />
      </div>
      <button type="submit" className="dc-send" aria-label="送信">
        <SendIcon />
      </button>
    </form>
  );
}

/** 送信後の空の入力欄。 */
export function IdleBar() {
  return (
    <div className="dc-composer">
      <div className="dc-input dc-input-empty">感想を書く…</div>
      <button type="button" className="dc-send" disabled aria-label="送信">
        <SendIcon />
      </button>
    </div>
  );
}
