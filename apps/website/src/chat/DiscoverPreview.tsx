import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PostView } from "#/lib/posts";
import { corner, gap, inset } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { createCompoundContext, defineCompound } from "compound";
import type { CompoundContextValue } from "compound";
import { chatMedia, chatTokens as t } from "./tokens.stylex";
import { useDiscoverPreview, useEnvelopeCovers } from "./use-discover-preview";
import { textLeading, textSize } from "#/design/typography.stylex";

const PREVIEW_COUNT = 3;
// 文字のない封をした封筒。感想の封筒と同じ撮り方（blind-cd-snapshot.ts）で描いた 512 × 512 の画像なので、
// 差し替えても封筒・シート・シールの大きさと位置が変わらない。撮り方を変えたら、描き直す。
const BLANK_COVER_URL = "/assets/envelope_sealed_blank.webp";

type CoverSlot = {
  key: string;
  /** 封筒の画像。感想を読み込む前と、画像ができるまでは、文字のない封筒の画像を入れる。 */
  src: string;
  /** 感想の封筒の画像か。差し替えたときだけ、ふわっと出す。 */
  isSnapshot: boolean;
};

type DiscoverPreviewState = {
  /** 並べる封筒。読み込み中と取得に失敗したときも同じ数だけ並べ、枠の高さを変えない。 */
  slots: ReadonlyArray<CoverSlot>;
};

type DiscoverPreviewContextValue = CompoundContextValue<
  DiscoverPreviewState,
  Record<string, never>,
  Record<string, never>
>;

const EMPTY_RECORD: Record<string, never> = {};

const [DiscoverPreviewContext, useDiscoverPreviewContext] =
  createCompoundContext<DiscoverPreviewContextValue>(
    "DiscoverPreview の部品は DiscoverPreview.Provider の中で使う",
  );

function toSlots(
  posts: ReadonlyArray<PostView>,
  covers: ReadonlyMap<string, string>,
): ReadonlyArray<CoverSlot> {
  if (posts.length === 0) {
    return Array.from({ length: PREVIEW_COUNT }, (_, index) => ({
      key: `blank-${index}`,
      src: BLANK_COVER_URL,
      isSnapshot: false,
    }));
  }
  return posts.map((post) => {
    const snapshot = covers.get(post.id);
    return { key: post.id, src: snapshot ?? BLANK_COVER_URL, isSnapshot: snapshot !== undefined };
  });
}

/** ほかの人の公開された感想と、その封筒の画像を用意して、部品に配る。取り方・描き方を知っているのはここだけ。 */
function Provider({ children }: { children: ReactNode }) {
  const posts = useDiscoverPreview(PREVIEW_COUNT);
  const covers = useEnvelopeCovers(posts);
  const slots = toSlots(posts, covers);

  return (
    <DiscoverPreviewContext value={{ state: { slots }, actions: EMPTY_RECORD, meta: EMPTY_RECORD }}>
      {children}
    </DiscoverPreviewContext>
  );
}

/**
 * ほかの人の感想の一覧（/discover）へ進む入口の枠。「◯月◯日に聴いた曲」と同じ見た目で、枠のどこを押しても一覧を開く。
 * 一覧に並ぶのはほかの人の公開された感想なので、公開範囲が「全員に公開」のときだけ使う。
 */
function Root({ children }: { children: ReactNode }) {
  return (
    <Link to="/discover" aria-label="ほかの人の感想から曲を探す" {...props(styles.shelf)}>
      {children}
    </Link>
  );
}

function Header({ children }: { children: ReactNode }) {
  return <span {...props(styles.header)}>{children}</span>;
}

function Title({ children }: { children: ReactNode }) {
  return <span {...props(styles.title)}>{children}</span>;
}

function More({ children }: { children: ReactNode }) {
  return <span {...props(styles.more)}>{children}</span>;
}

/** 封筒 1 枚。Provider が用意した画像を見せるだけで、画像の作り方は知らない。 */
function Cover({ slot }: { slot: CoverSlot }) {
  return (
    <span {...props(styles.tile)}>
      <img
        // 画像が感想の封筒に変わったら作り直し、ふわっと出す動き（@starting-style）を毎回出す。
        key={slot.src}
        src={slot.src}
        alt=""
        decoding="async"
        {...props(styles.cover, slot.isSnapshot && styles.coverEnter)}
      />
    </span>
  );
}

/** Provider が配る感想を、封筒にして横に並べる。 */
function Covers() {
  const { state } = useDiscoverPreviewContext();

  return (
    <span {...props(styles.row)}>
      {state.slots.map((slot) => (
        <Cover key={slot.key} slot={slot} />
      ))}
    </span>
  );
}

export const DiscoverPreview = defineCompound({
  Provider,
  Root,
  Header,
  Title,
  More,
  Covers,
});

const styles = create({
  // ListeningDayShelf の枠（shelf）と同じ見た目・余白にそろえる。
  shelf: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    padding: inset.card,
    marginBottom: gap.group,
    color: t.text,
    textDecoration: "none",
    backgroundColor: {
      default: t.surface,
      ":hover": {
        default: t.surface,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.98)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  header: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
  },
  more: {
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  row: {
    display: "grid",
    gridTemplateColumns: `repeat(${PREVIEW_COUNT}, minmax(0, 1fr))`,
    gap: {
      default: gap.stack,
      // 狭い画面では封筒を大きく見せるため、間隔を詰める。
      [chatMedia.compact]: gap.tight,
    },
    width: "100%",
    maxWidth: 520,
    marginInline: "auto",
  },
  // 3D 画像と白紙の封筒は同じ撮り方の正方形なので、同じ正方形に同じように置く。
  tile: {
    display: "block",
    aspectRatio: "1",
  },
  cover: {
    display: "block",
    width: "100%",
    height: "100%",
  },
  coverEnter: {
    opacity: { "@starting-style": 0, default: 1 },
    transition: {
      default: `opacity 200ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
});
