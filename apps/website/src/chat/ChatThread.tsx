import { create, keyframes, props } from "@stylexjs/stylex";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAuth } from "#/auth/AuthContext";
import { BudouxText } from "#/landing/BudouxText";
import { artworkUrl } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { corner, gap, inset, radius, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { useReel } from "#/reel/ReelContext";
import { ResultDeck } from "#/reel/ResultDeck";
import { toReelPosts } from "#/reel/reel-posts";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { useChat } from "./ChatContext";
import { DiscoverPreview } from "./DiscoverPreview";
import { LockIcon, MusicNoteIcon } from "./icons";
import { SearchingNotes, useSearchingNotes } from "./SearchingNotes";
import { useSimilarPosts } from "./SimilarPostsContext";
import { SimilarPostsProvider } from "./SimilarPostsProvider";
import { useSimilarPostsLoading } from "./use-similar-posts-loading";
import { chatMedia, chatTokens as t } from "./tokens.stylex";
import type { ChatTurn } from "./types";
import { useWritingReview } from "./use-writing-review";
import { textLeading, textSize } from "#/design/typography.stylex";

function initials(name: string) {
  return Array.from(name.trim()).slice(0, 2).join("") || "U";
}

function SongCard({ song }: { song: AppleSong }) {
  const { name, artistName, artwork } = song.attributes;

  return (
    <div {...props(styles.songCard)}>
      {artwork ? (
        <img
          src={artworkUrl(artwork.url, 96)}
          alt=""
          width={44}
          height={44}
          {...props(styles.songCardArt)}
        />
      ) : (
        <div {...props(styles.songCardArt, styles.artFallback)} aria-hidden="true">
          <MusicNoteIcon />
        </div>
      )}
      <div {...props(styles.songCardMeta)}>
        <span {...props(styles.songCardTitle)}>{name}</span>
        <span {...props(styles.songCardArtist)}>{artistName}</span>
      </div>
      <PreviewToggle song={song} title={name} style={styles.iconBtn} />
    </div>
  );
}

function UserTurnMessage({ song, content }: { song: AppleSong; content: string }) {
  const { user } = useAuth().state;
  const userName = user?.name ?? "";
  const articleRef = useRef<HTMLElement | null>(null);

  // 投稿直後のユーザーメッセージを、画面下のコンポーザー位置から定位置まで滑らかに上昇させる（FLIP / WAAPI）。
  useLayoutEffect(() => {
    const el = articleRef.current;
    if (!el || typeof el.animate !== "function") {
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      const animation = el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 150,
        easing: "ease",
      });
      return () => animation.cancel();
    }

    // 位置は、ChatThread がこの投稿を上端へ送ったあと（同じ描画の前）に測る。
    // 先に測ると、送ったぶんだけ動きの途中で投稿が跳ぶ。子の layout effect は親より先に走るので、microtask で後ろへ回す。
    const animations: Array<Animation> = [];
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const composerRect = document.querySelector("[data-chat-composer]")?.getBoundingClientRect();
      const rawDelta = composerRect ? composerRect.top - rect.top : 40;
      const deltaY = Math.max(24, Math.min(rawDelta, window.innerHeight * 0.65));
      const duration = Math.round(Math.min(280, Math.max(200, 180 + deltaY * 0.25)));
      // 位置は 1 本の ease-out で動かす。途中に中継点を置くと、そこで速さが急に変わり、2 段階に動いて見える。
      // 透明度は別の動きにして、上がり始めの前半で出し切る。
      animations.push(
        el.animate(
          [
            { transform: `translateY(${deltaY}px) scale(0.96)` },
            { transform: "translateY(0) scale(1)" },
          ],
          { duration, easing: motion.easeOut },
        ),
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.round(duration / 2),
          easing: motion.easeOut,
        }),
      );
    });
    return () => {
      cancelled = true;
      for (const animation of animations) {
        animation.cancel();
      }
    };
  }, []);

  return (
    <article ref={articleRef} {...props(styles.turn, styles.turnUser)}>
      <div {...props(styles.userBubbleWrap)}>
        <SearchingNotes.Overlay />
        <div {...props(styles.userBubble)}>
          <SongCard song={song} />
          <p {...props(styles.userText)}>{content}</p>
        </div>
      </div>
      <Avatar {...props(styles.avatar)}>
        {user?.image ? (
          <AvatarImage
            src={user.image}
            alt={userName}
            referrerPolicy="no-referrer"
            {...props(styles.avatarImg)}
          />
        ) : null}
        <AvatarFallback>
          <span aria-hidden="true">{initials(userName)}</span>
          <span data-slot="visually-hidden">{userName}</span>
        </AvatarFallback>
      </Avatar>
    </article>
  );
}

function SimilarPostCard({
  post,
  catalogSong,
  index,
}: {
  post: PostView;
  catalogSong?: AppleSong;
  index: number;
}) {
  const { actions } = useSimilarPosts();
  const staggerStyle =
    index === 0
      ? styles.stagger0
      : index === 1
        ? styles.stagger1
        : index === 2
          ? styles.stagger2
          : styles.stagger3;

  return (
    <article {...props(styles.similarCard, styles.similarCardEnter, staggerStyle)}>
      {post.song ? (
        <div {...props(styles.similarSong)}>
          {post.song.artworkUrl ? (
            <img
              src={artworkUrl(post.song.artworkUrl, 96)}
              alt=""
              width={40}
              height={40}
              {...props(styles.similarArt)}
            />
          ) : (
            <div {...props(styles.similarArt, styles.artFallback)} aria-hidden="true">
              <MusicNoteIcon />
            </div>
          )}
          <div {...props(styles.similarSongMeta)}>
            <span {...props(styles.similarTitle)}>{post.song.title ?? "（曲名なし）"}</span>
            {post.song.artistName ? (
              <span {...props(styles.similarArtist)}>{post.song.artistName}</span>
            ) : null}
          </div>
          {catalogSong ? (
            <PreviewToggle
              style={styles.iconBtn}
              song={catalogSong}
              title={post.song.title ?? catalogSong.attributes.name}
              onPlay={() =>
                post.song &&
                actions.recordPlayedSong({
                  songId: post.song.appleSongId,
                  isrc: post.song.isrc,
                })
              }
            />
          ) : null}
        </div>
      ) : null}
      <p {...props(styles.similarQuote)}>
        <BudouxText text={post.content} />
      </p>
      <div {...props(styles.similarAuthor)}>
        <Avatar {...props(styles.avatarSm)}>
          {post.author.image ? (
            <AvatarImage
              src={post.author.image}
              alt={post.author.name}
              referrerPolicy="no-referrer"
              {...props(styles.avatarImg)}
            />
          ) : null}
          <AvatarFallback>
            <span aria-hidden="true">{initials(post.author.name)}</span>
            <span data-slot="visually-hidden">{post.author.name}</span>
          </AvatarFallback>
        </Avatar>
        <span>{post.author.name}</span>
      </div>
    </article>
  );
}

function AssistantSimilarReplyContent() {
  const { state, actions, meta } = useSimilarPosts();
  const { registerTarget } = useSearchingNotes().actions;
  const reel = useReel();
  const reelPosts = useMemo(
    () => toReelPosts(state.posts, actions.lookupCatalogSong),
    [state.posts, actions.lookupCatalogSong],
  );
  // 似た感想が届いたら、待たずにすぐジャケットを出す。
  const searching = state.isPending;
  // 一覧は、リールを一度見たあと（またはリールで見せられる感想がないとき）に出す。
  const showList =
    state.posts.length > 0 && (reelPosts.length === 0 || reel.state.visited.has(meta.postId));

  return (
    <article {...props(styles.turn, styles.turnAssistant, styles.turnAssistantEnter)}>
      <img
        ref={registerTarget}
        src="/recoda-icon.png"
        alt=""
        aria-hidden="true"
        width={32}
        height={32}
        {...props(styles.botBadge)}
      />
      <div {...props(styles.assistantBody)}>
        <div {...props(styles.assistantHeader)}>
          <p {...props(styles.assistantLead)}>
            「{meta.songTitle}」の感想を投稿しました。
            {searching
              ? "近い感覚の曲を探しています…"
              : state.posts.length > 0
                ? "似た感覚の感想が見つかりました。"
                : "まだ近い感想は見つかりませんでした。"}
          </p>
        </div>

        {state.error ? (
          <p role="alert" {...props(styles.errorText)}>
            {state.error.message}
          </p>
        ) : null}

        {!state.isPending && reelPosts.length > 0 ? (
          <ResultDeck postId={meta.postId} posts={reelPosts} />
        ) : null}

        {showList ? (
          <div {...props(styles.similarList)}>
            {state.posts.map((post, index) => (
              <SimilarPostCard
                key={post.id}
                post={post}
                catalogSong={actions.lookupCatalogSong(post)}
                index={index}
              />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function AssistantSimilarReply({ postId, songTitle }: { postId: string; songTitle: string }) {
  return (
    <SimilarPostsProvider postId={postId} songTitle={songTitle}>
      <AssistantSimilarReplyContent />
    </SimilarPostsProvider>
  );
}

function AssistantErrorReply({ message }: { message: string }) {
  return (
    <article {...props(styles.turn, styles.turnAssistant, styles.turnAssistantEnter)}>
      <img
        src="/recoda-icon.png"
        alt=""
        aria-hidden="true"
        width={32}
        height={32}
        {...props(styles.botBadge)}
      />
      <div {...props(styles.assistantBody)}>
        <p role="alert" {...props(styles.errorText)}>
          投稿できませんでした: {message}
        </p>
      </div>
    </article>
  );
}

type ChatExchange = {
  id: string;
  user?: Extract<ChatTurn, { kind: "user" }>;
  reply?: Extract<ChatTurn, { kind: "assistant" | "assistant-error" }>;
};

function groupExchanges(turns: ReadonlyArray<ChatTurn>): Array<ChatExchange> {
  const exchanges: Array<ChatExchange> = [];
  for (const turn of turns) {
    if (turn.kind === "user") {
      exchanges.push({ id: turn.id, user: turn });
      continue;
    }
    const last = exchanges.at(-1);
    if (last && !last.reply) {
      last.reply = turn;
    } else {
      exchanges.push({ id: turn.id, reply: turn });
    }
  }
  return exchanges;
}

/**
 * 公開範囲を切り替えたときだけ、新しい案内を下から浮かび上がらせる（状態の変化を伝えるため）。
 * ページを開いたときの案内には付けない。トップページは日に何度も開くので、毎回動くと邪魔になる。
 */
function WelcomeSwap({ children }: { children: ReactNode }) {
  return <div {...props(styles.welcomeSwap)}>{children}</div>;
}

/** 投稿がまだないときの案内。公開範囲が「全員に公開」のときに出す。 */
function PublicWelcome() {
  return (
    <section {...props(styles.welcome)} aria-label="はじめる">
      <h1 {...props(styles.welcomeTitle)}>どの曲の感想を残しますか？</h1>
      <p {...props(styles.welcomeDesc, styles.welcomeDescDesktop)}>
        入力欄で <code {...props(styles.inlineCode)}>@</code> または{" "}
        <code {...props(styles.inlineCode)}>/</code>{" "}
        を押して曲を検索し、感想を送ると近い感覚の曲が返ってきます。
      </p>
      <p {...props(styles.welcomeDesc, styles.welcomeDescMobile)}>
        曲を選んで感想を送ると、近い感覚の曲が返ってきます。
      </p>
    </section>
  );
}

/** 投稿がまだないときの案内。公開範囲が「自分だけ」のときに出し、だれに見えるのかを説明する。 */
function PrivateWelcome() {
  return (
    <section {...props(styles.welcome)} aria-label="自分だけの記録">
      <span {...props(styles.welcomeBadge)}>
        <LockIcon size={18} />
      </span>
      <h1 {...props(styles.welcomeTitle)}>自分だけの記録</h1>
      <p {...props(styles.welcomeDesc)}>
        ここで送る感想はあなたにだけ見えます。プロフィールや検索、ほかの人の「似た感想」には出ません。
      </p>
    </section>
  );
}

export function ChatThread() {
  const { state } = useChat();
  const latestRef = useRef<HTMLDivElement | null>(null);
  const exchanges = useMemo(() => groupExchanges(state.turns), [state.turns]);
  const writingReview = useWritingReview();

  // 投稿したら、その投稿を画面の上端へ送る。上の「聴いた曲」は隠れ、返信と結果のジャケットを置く場所が下に空く。
  // 返信が届いたとき（同じ組の turns が増えたとき）も同じ位置に置き直すだけなので、画面は動かない。
  // 描画の前に送る（useLayoutEffect）。描画のあとに送ると、投稿が上がる動きの途中で画面全体が跳ぶ。
  useLayoutEffect(() => {
    const latest = latestRef.current;
    const scroller = latest?.closest("main");
    if (!latest || !scroller) {
      return;
    }
    const pin = () => latest.scrollIntoView({ block: "start" });
    pin();
    // 送信のすぐあとに入力欄が縮むと、main が高くなり、中身が足りなくなった瞬間にブラウザが位置を 0 へ戻す。
    // そのたびに描画の前（ResizeObserver）で送り直す。利用者が自分でスクロールし始めたら、もう送らない。
    const observer = new ResizeObserver(pin);
    observer.observe(scroller);
    const release = () => observer.disconnect();
    scroller.addEventListener("touchstart", release, { passive: true, once: true });
    scroller.addEventListener("wheel", release, { passive: true, once: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("touchstart", release);
      scroller.removeEventListener("wheel", release);
    };
  }, [state.turns.length]);

  // 公開範囲が切り替わったかを、前の値と比べて覚えておく（ページを開いた直後は false）。
  const [shownVisibility, setShownVisibility] = useState(state.visibility);
  const [hasSwapped, setHasSwapped] = useState(false);
  if (shownVisibility !== state.visibility) {
    setShownVisibility(state.visibility);
    setHasSwapped(true);
  }

  if (state.turns.length === 0) {
    // 感想を書いているあいだは、案内も背景として邪魔になるので出さない。
    if (writingReview) {
      return null;
    }
    const welcome = state.visibility === "private" ? <PrivateWelcome /> : <PublicWelcome />;
    // key を公開範囲にして、切り替えるたびに作り直し、入ってくる動きを毎回出す。
    const shownWelcome = hasSwapped ? (
      <WelcomeSwap key={state.visibility}>{welcome}</WelcomeSwap>
    ) : (
      welcome
    );
    // ほかの人の感想は「聴いた曲」の枠のすぐ下に置き、案内だけを残りの高さの中央に置く。
    // 一覧に並ぶのはほかの人の公開された感想なので、公開範囲が「全員に公開」のときだけ出す。
    if (state.visibility === "private") {
      return shownWelcome;
    }
    return (
      <>
        <DiscoverPreview.Provider>
          <DiscoverPreview.Root>
            <DiscoverPreview.Header>
              <DiscoverPreview.Title>ほかの人の感想</DiscoverPreview.Title>
              <DiscoverPreview.More>一覧を見る</DiscoverPreview.More>
            </DiscoverPreview.Header>
            <DiscoverPreview.Covers />
          </DiscoverPreview.Root>
        </DiscoverPreview.Provider>
        {shownWelcome}
      </>
    );
  }

  return (
    <div {...props(styles.thread)} aria-live="polite">
      {exchanges.map((exchange, index) => {
        const latest = index === exchanges.length - 1;
        return (
          <div
            key={exchange.id}
            ref={latest ? latestRef : undefined}
            {...props(styles.exchange, latest && styles.exchangeLatest)}
          >
            <ExchangeTurn exchange={exchange} waitingForReply={latest && state.isSubmitting} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * 投稿と返信の 1 組。返信を待つあいだと、似た投稿を読み込むあいだだけ、音符を動かす。
 * 音符を動かすかどうかを、投稿の状態と似た投稿のクエリの状態から導く（#127）。
 */
function ExchangeTurn({
  exchange,
  waitingForReply,
}: {
  exchange: ChatExchange;
  waitingForReply: boolean;
}) {
  const reply = exchange.reply;
  const similarPostsLoading = useSimilarPostsLoading(
    reply?.kind === "assistant" ? reply.postId : null,
  );
  const notesActive = reply ? similarPostsLoading : waitingForReply;

  return (
    <SearchingNotes.Provider active={notesActive}>
      {exchange.user ? (
        <UserTurnMessage song={exchange.user.song} content={exchange.user.content} />
      ) : null}
      {exchange.reply?.kind === "assistant" ? (
        <AssistantSimilarReply
          postId={exchange.reply.postId}
          songTitle={exchange.reply.songTitle}
        />
      ) : exchange.reply?.kind === "assistant-error" ? (
        <AssistantErrorReply message={exchange.reply.message} />
      ) : null}
    </SearchingNotes.Provider>
  );
}

const turnEnter = keyframes({
  from: {
    opacity: 0,
    transform: "translateY(10px)",
  },
  to: {
    opacity: 1,
    transform: "translateY(0)",
  },
});

const similarCardEnter = keyframes({
  from: {
    opacity: 0,
    transform: "translateY(8px) scale(0.985)",
  },
  to: {
    opacity: 1,
    transform: "translateY(0) scale(1)",
  },
});

const fadeIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const styles = create({
  welcome: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    alignItems: "center",
    // 画面の中央に置く案内なので、広い画面では上下を大きく空け、狭い画面では入力欄に場所を譲る。
    paddingBlock: {
      default: space.px40,
      [chatMedia.compact]: space.px16,
    },
    paddingInline: space.px12,
    marginBlock: "auto",
    marginInline: 0,
    textAlign: "center",
  },
  welcomeSwap: {
    marginBlock: "auto",
    opacity: { "@starting-style": 0, default: 1 },
    transform: {
      "@starting-style": { default: "translateY(6px)", [chatMedia.reducedMotion]: "none" },
      default: "translateY(0)",
    },
    transition: {
      default: `opacity 200ms ${motion.easeOut}, transform 200ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 150ms ease",
    },
  },
  welcomeBadge: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    color: t.text,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 9999,
  },
  welcomeTitle: {
    margin: 0,
    fontSize: {
      default: textSize.title1,
      [chatMedia.compact]: textSize.title3,
    },
    fontWeight: 600,
    lineHeight: {
      default: textLeading.title1,
      [chatMedia.compact]: textLeading.title3,
    },
    letterSpacing: "-0.02em",
  },
  welcomeDesc: {
    maxWidth: 480,
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
  welcomeDescDesktop: {
    display: {
      default: "block",
      [chatMedia.compact]: "none",
    },
  },
  welcomeDescMobile: {
    display: {
      default: "none",
      [chatMedia.compact]: "block",
    },
  },
  inlineCode: {
    paddingBlock: space.px2,
    paddingInline: space.px4,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.text,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: radius.r4,
    cornerShape: "squircle",
  },
  thread: {
    display: "flex",
    flexDirection: "column",
    gap: gap.section,
  },
  exchange: {
    display: "flex",
    flexDirection: "column",
    gap: gap.section,
    // 上端へ送ったとき、main の上の余白（ChatWorkspace の mainInner の paddingTop）を残す。
    scrollMarginTop: inset.page,
  },
  // 最新の組は、少なくともスクロール領域の高さ（上下の余白を除く）を持たせる。中身が短くても上端まで送れるようにするため。
  // 100cqh は ChatWorkspace の main（containerType: size）の高さ。引く値は mainInner の paddingTop + paddingBottom。
  exchangeLatest: {
    minHeight: {
      default: `calc(100cqh - ${inset.page} - 88px)`,
      [chatMedia.compact]: `calc(100cqh - ${inset.page} - 66px)`,
    },
  },
  turn: {
    display: "flex",
    gap: gap.stack,
    alignItems: "flex-start",
  },
  turnUser: {
    justifyContent: "flex-end",
  },
  turnAssistant: {
    position: "relative",
    zIndex: 1,
    justifyContent: "flex-start",
  },
  turnAssistantEnter: {
    animationName: {
      default: turnEnter,
      [chatMedia.reducedMotion]: fadeIn,
    },
    animationDuration: {
      default: "220ms",
      [chatMedia.reducedMotion]: "150ms",
    },
    animationTimingFunction: {
      default: motion.easeOut,
      [chatMedia.reducedMotion]: "ease",
    },
    animationFillMode: "both",
  },
  avatar: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: 32,
    height: 32,
    overflow: "hidden",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    borderRadius: 9999,
  },
  avatarSm: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: 24,
    height: 24,
    overflow: "hidden",
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
    borderRadius: 9999,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  botBadge: {
    display: "block",
    flexShrink: 0,
    width: 32,
    height: 32,
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  userBubbleWrap: {
    position: "relative",
    maxWidth: "min(100%, 540px)",
  },
  userBubble: {
    position: "relative",
    zIndex: 1,
    display: "flex",
    flexDirection: "column",
    gap: gap.inline,
    // 中の曲のカード（corner.attachment）を inset.compact で囲むので、入力欄の枠と同じ corner.composer にして同心にする。
    padding: inset.compact,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.composer,
    cornerShape: "squircle",
  },
  userText: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  // ジャケット写真から枠までの間隔を上下左右で揃え、角丸はジャケットの角丸 + padding（corner.attachment）にする。
  // 入力欄の上の曲のカード（ChatComposer の attachment）と同じ形にする。
  songCard: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    padding: inset.tight,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.attachment,
    cornerShape: "squircle",
  },
  songCardArt: {
    flexShrink: 0,
    width: 44,
    height: 44,
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  songCardMeta: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  songCardTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    whiteSpace: "nowrap",
  },
  songCardArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  artFallback: {
    display: "grid",
    placeItems: "center",
    color: t.muted,
    backgroundColor: t.hover,
  },
  iconBtn: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: 28,
    height: 28,
    padding: 0,
    color: {
      default: t.muted,
      ":hover": {
        default: t.muted,
        [chatMedia.hover]: t.text,
      },
    },
    cursor: "pointer",
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
    },
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 9999,
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}, color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease, color 120ms ease",
    },
  },
  assistantBody: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: gap.stack,
    minWidth: 0,
    paddingTop: space.px4,
  },
  assistantHeader: {
    display: "flex",
    flexWrap: "wrap",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
  },
  assistantLead: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
  },
  similarList: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
  },
  similarCard: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    padding: inset.card,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  similarCardEnter: {
    animationName: {
      default: similarCardEnter,
      [chatMedia.reducedMotion]: fadeIn,
    },
    animationDuration: {
      default: "220ms",
      [chatMedia.reducedMotion]: "150ms",
    },
    animationTimingFunction: {
      default: motion.easeOut,
      [chatMedia.reducedMotion]: "ease",
    },
    animationFillMode: "both",
  },
  stagger0: {
    animationDelay: "0ms",
  },
  stagger1: {
    animationDelay: {
      default: "50ms",
      [chatMedia.reducedMotion]: "0ms",
    },
  },
  stagger2: {
    animationDelay: {
      default: "90ms",
      [chatMedia.reducedMotion]: "0ms",
    },
  },
  stagger3: {
    animationDelay: {
      default: "120ms",
      [chatMedia.reducedMotion]: "0ms",
    },
  },
  similarSong: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
  },
  similarArt: {
    flexShrink: 0,
    width: 40,
    height: 40,
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  similarSongMeta: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  similarTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: t.text,
    whiteSpace: "nowrap",
  },
  similarArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  similarQuote: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  similarAuthor: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  errorText: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.danger,
  },
});
