import { create, props } from "@stylexjs/stylex";
import { BudouxText } from "./BudouxText";
import { Avatar } from "./Avatar";
import { fontTokens, landingMedia } from "./tokens.stylex";
import { TrackArt } from "./TrackArt";
import type { ArtVariant } from "./TrackArt";
import { textLeading, textSize } from "#/design/typography.stylex";

const styles = create({
  discovery: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(15rem, 0.72fr) minmax(0, 1.9fr)",
      "@media (max-width: 980px)": "1fr",
    },
    gap: "clamp(2rem, 4vw, 3.5rem)",
    alignItems: "start",
    width: "min(100%, 78rem)",
    paddingBlock: "clamp(3rem,6vw,4.5rem)",
    paddingInline: {
      default: "clamp(1.25rem, 3vw, 2.5rem)",
      "@media (max-width: 640px)": "1rem",
    },
    marginBlock: "0",
    marginInline: "auto",
  },
  discoveryIntro: {
    display: "grid",
    gap: "1.25rem",
    alignContent: "start",
  },
  kicker: {
    fontFamily: fontTokens.mono,
    fontSize: textSize.footnote,
    fontWeight: 760,
    lineHeight: textLeading.footnote,
    color: "#8177ec",
    letterSpacing: "0.08em",
  },
  sectionTitle: {
    margin: 0,
    fontFamily: fontTokens.heading,
    fontSize: textSize.largeTitle,
    fontWeight: 700,
    lineHeight: textLeading.largeTitle,
    letterSpacing: "0.04em",
  },
  discoveryIntroText: {
    maxWidth: "19rem",
    margin: 0,
    fontFamily: fontTokens.body,
    fontSize: textSize.callout,
    fontWeight: 400,
    lineHeight: textLeading.callout,
    color: "#2b303d",
  },
  discoveryLink: {
    display: "inline-flex",
    gap: "0.5rem",
    alignItems: "center",
    width: "fit-content",
    marginTop: "1rem",
    fontFamily: fontTokens.body,
    fontSize: textSize.subheadline,
    fontWeight: 700,
    lineHeight: textLeading.subheadline,
    color: {
      default: "#8177ec",
      ":hover": {
        default: "#8177ec",
        [landingMedia.hover]: "#6f64e8",
      },
    },
    textDecoration: "none",
    opacity: {
      default: 1,
      ":active": 0.65,
    },
    transition: "color 120ms ease, opacity 120ms ease",
  },
  discoveryGrid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(4, minmax(0, 1fr))",
      "@media (max-width: 640px)": "1fr",
      "@media (min-width: 641px) and (max-width: 980px)": "repeat(2, minmax(0, 1fr))",
    },
    rowGap: "clamp(2.5rem, 5vw, 3.5rem)",
    columnGap: "clamp(1rem, 2vw, 2rem)",
  },
  discoveryCard: {
    display: "grid",
    gap: "0.75rem",
    minWidth: 0,
  },
  discoveryArt: {
    width: "100%",
    height: "auto",
    aspectRatio: "1",
  },
  discoveryCardTitle: {
    minHeight: "1.3rem",
    paddingInline: "0.25rem",
    margin: 0,
    fontFamily: fontTokens.body,
    fontSize: textSize.subheadline,
    fontWeight: 700,
    lineHeight: textLeading.subheadline,
    overflowWrap: "anywhere",
  },
  discoveryCardArtist: {
    paddingInline: "0.25rem",
    margin: 0,
    fontFamily: fontTokens.body,
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
    color: "#4d5360",
  },
  discoveryMeta: {
    display: "grid",
    gridTemplateColumns: "auto 1fr auto auto",
    gap: "0.5rem",
    alignItems: "center",
    minHeight: "1.9rem",
    paddingInline: "0.25rem",
    fontFamily: fontTokens.body,
    fontSize: textSize.caption1,
    fontWeight: 700,
    lineHeight: textLeading.caption1,
    color: "#4f5663",
  },
  discoveryAvatar: {
    width: "1.45rem",
    height: "1.45rem",
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
  },
  heartIcon: {
    color: "#f08a9a",
  },
  discoveryCardQuote: {
    paddingInline: "0.25rem",
    margin: 0,
    fontFamily: fontTokens.body,
    fontSize: textSize.subheadline,
    fontWeight: 500,
    lineHeight: textLeading.subheadline,
    color: "#202633",
    letterSpacing: "0.04em",
  },
});

const discoveryItems: Array<{
  artVariant: ArtVariant;
  title: string;
  artist: string;
  user: string;
  likes: number;
  quote: string;
}> = [
  {
    artVariant: "dusk",
    title: "夜を偉いはたして",
    artist: "Lucky Kilimanjaro",
    user: "あおい",
    likes: 24,
    quote: "終電後の静けさがちょうどいい。",
  },
  {
    artVariant: "window",
    title: "ミラー",
    artist: "須田景凪",
    user: "しほ",
    likes: 31,
    quote: "過去の自分に会いに行くみたい。",
  },
  {
    artVariant: "coast",
    title: "海の幽霊",
    artist: "ヨルシカ",
    user: "KANA",
    likes: 28,
    quote: "波の音と一緒に思い出がよみがえる。",
  },
  {
    artVariant: "room",
    title: "Nour",
    artist: "EGO-WRAPPIN'",
    user: "たいせい",
    likes: 19,
    quote: "休日の朝、部屋の静けさに合う。",
  },
];

function DiscoveryCard({
  artVariant,
  title,
  artist,
  user,
  likes,
  quote,
}: (typeof discoveryItems)[number]) {
  return (
    <article {...props(styles.discoveryCard)}>
      <TrackArt.Labeled
        variant={artVariant}
        style={styles.discoveryArt}
        label={`${title} のジャケット`}
      />
      <h3 {...props(styles.discoveryCardTitle)}>{title}</h3>
      <p {...props(styles.discoveryCardArtist)}>{artist}</p>
      <div {...props(styles.discoveryMeta)}>
        <Avatar style={styles.discoveryAvatar}>{user.slice(0, 1)}</Avatar>
        <span>{user}</span>
        <span aria-hidden="true" {...props(styles.heartIcon)}>
          ♡
        </span>
        <span>{likes}</span>
      </div>
      <blockquote {...props(styles.discoveryCardQuote)}>
        <BudouxText text={quote} />
      </blockquote>
    </article>
  );
}

export function Discovery() {
  return (
    <section {...props(styles.discovery)} id="voices">
      <div {...props(styles.discoveryIntro)}>
        <span {...props(styles.kicker)}>DISCOVER</span>
        <h2 {...props(styles.sectionTitle)}>
          <BudouxText text="いろんな人の、いろんな聴き方。" />
        </h2>
        <p {...props(styles.discoveryIntroText)}>
          <BudouxText text="同じ曲でも、聴く人やタイミングで感じ方は違う。だからおもしろい。" />
        </p>
        <a href="#voices" {...props(styles.discoveryLink)}>
          <span>みんなの感想を見る</span>
          <span aria-hidden="true">→</span>
        </a>
      </div>
      <div {...props(styles.discoveryGrid)}>
        {discoveryItems.map((item) => (
          <DiscoveryCard key={item.title} {...item} />
        ))}
      </div>
    </section>
  );
}
