import type { IosThreadData } from "../types/timeline";

export const STREAMING_ARTWORKS = {
  rainyAlley: "streaming/art-01.jpg",
  crimsonPortrait: "streaming/art-02.jpg",
  sunsetTrain: "streaming/art-03.jpg",
  monoBand: "streaming/art-04.jpg",
  mistyCoast: "streaming/art-05.jpg",
  risoBotanical: "streaming/art-06.jpg",
  twilightHighway: "streaming/art-07.jpg",
  sunlitSynth: "streaming/art-08.jpg",
  midnightMoon: "streaming/art-09.jpg",
  lilacFlowers: "streaming/art-10.jpg",
  cityPool: "streaming/art-11.jpg",
  liveSilhouette: "streaming/art-12.jpg",
} as const;

export type CoverSpec =
  | {
      kind: "artwork";
      src: string;
    }
  | {
      kind: "mix";
      src: string;
      badge: string;
      headline: string;
      accentColor: string;
    }
  | {
      kind: "top100";
      label: string;
      region: string;
      year?: string;
      palette: readonly [string, string, string];
    }
  | {
      kind: "top50";
      title: string;
      region: string;
      gradient: string;
    };

export interface WallPanelData {
  id: string;
  sectionTitle: string;
  sublabel: string;
  covers: readonly [CoverSpec, CoverSpec, CoverSpec, CoverSpec];
}

export const STREAMING_WALL_PANELS: ReadonlyArray<WallPanelData> = [
  {
    id: "w-01",
    sectionTitle: "Made For You",
    sublabel: "Updated daily",
    covers: [
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.crimsonPortrait,
        badge: "FOR YOU",
        headline: "Daily Mix 1",
        accentColor: "#FA233B",
      },
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.sunsetTrain,
        badge: "WEEKLY",
        headline: "Discover",
        accentColor: "#2563EB",
      },
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.cityPool,
        badge: "MIX",
        headline: "Chill Mix",
        accentColor: "#0EA5E9",
      },
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.monoBand,
        badge: "NEW",
        headline: "New Music",
        accentColor: "#EC4899",
      },
    ],
  },
  {
    id: "w-02",
    sectionTitle: "Daily Top 100",
    sublabel: "Global & Regional Charts",
    covers: [
      {
        kind: "top100",
        label: "Top 100",
        region: "Global",
        year: "2026",
        palette: ["#E62E2D", "#F4686A", "#F8B4B4"],
      },
      {
        kind: "top100",
        label: "Top 100",
        region: "Japan",
        year: "2026",
        palette: ["#B91C1C", "#DC2626", "#FCA5A5"],
      },
      {
        kind: "top100",
        label: "Top 100",
        region: "Shazam",
        year: "2026",
        palette: ["#1D4ED8", "#2563EB", "#93C5FD"],
      },
      {
        kind: "top100",
        label: "Top 100",
        region: "Viral",
        year: "2026",
        palette: ["#BE185D", "#EC4899", "#F9A8D4"],
      },
    ],
  },
  {
    id: "w-03",
    sectionTitle: "Based on your recent listening",
    sublabel: "Auto-generated from last 30 days",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
    ],
  },
  {
    id: "w-04",
    sectionTitle: "Recommended Charts",
    sublabel: "Most played right now",
    covers: [
      {
        kind: "top50",
        title: "Top 50",
        region: "GLOBAL",
        gradient: "linear-gradient(155deg, #2D8A7B 0%, #1E3A6D 100%)",
      },
      {
        kind: "top50",
        title: "Top 50",
        region: "JAPAN",
        gradient: "linear-gradient(155deg, #F97066 0%, #DC3545 100%)",
      },
      {
        kind: "top50",
        title: "Top Songs",
        region: "GLOBAL",
        gradient: "linear-gradient(155deg, #7C3AED 0%, #4C1D95 100%)",
      },
      {
        kind: "top50",
        title: "Top Songs",
        region: "JAPAN",
        gradient: "linear-gradient(155deg, #4338CA 0%, #312E81 100%)",
      },
    ],
  },
  {
    id: "w-05",
    sectionTitle: "Autoplay · Up Next",
    sublabel: "Playing similar tracks automatically",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
    ],
  },
  {
    id: "w-06",
    sectionTitle: "Trending Audio",
    sublabel: "Used in 42.1K videos",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
    ],
  },
  {
    id: "w-07",
    sectionTitle: "Similar to Night Drive",
    sublabel: "98% Match · Track Radio",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
    ],
  },
  {
    id: "w-08",
    sectionTitle: "More like Lo-Fi Beats",
    sublabel: "Algorithmic flow",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
    ],
  },
  {
    id: "w-09",
    sectionTitle: "Top Picks for You",
    sublabel: "Based on your activity",
    covers: [
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.crimsonPortrait,
        badge: "PICK",
        headline: "Daily Mix 2",
        accentColor: "#F97316",
      },
      {
        kind: "mix",
        src: STREAMING_ARTWORKS.cityPool,
        badge: "PICK",
        headline: "Daily Mix 3",
        accentColor: "#06B6D4",
      },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
    ],
  },
  {
    id: "w-10",
    sectionTitle: "Because you listened to...",
    sublabel: "Updated hourly",
    covers: [
      { kind: "artwork", src: STREAMING_ARTWORKS.cityPool },
      { kind: "artwork", src: STREAMING_ARTWORKS.sunsetTrain },
      { kind: "artwork", src: STREAMING_ARTWORKS.crimsonPortrait },
      { kind: "artwork", src: STREAMING_ARTWORKS.monoBand },
    ],
  },
];

export const IOS_THREADS: [IosThreadData, IosThreadData, IosThreadData] = [
  {
    id: "thread-1",
    incoming: [
      "音数を極限まで削ぎ落としてるぶん、リズムが一瞬抜ける間の緊張感が際立ってる。サビで派手に盛り上げず、グルーヴのうねりだけで持っていくのが粋",
      "この静けさから逃げないの、かなり信用できる",
    ],
    trackTitle: "Afterglow",
    artistOrDomain: "K. Sato",
    coverPath: "covers/cover-01.jpg",
    tapback: "!!",
  },
  {
    id: "thread-2",
    incoming: [
      "乾いたスネアと部屋の空気ごと録ったアコギの鳴りが絶妙。後半にかけて音像が立体的に開けていくのがたまらない",
      "ヘッドホンで聴いてみて",
    ],
    trackTitle: "Windowpane",
    artistOrDomain: "The Pine Room",
    coverPath: "covers/cover-02.jpg",
    outgoingReply: "めっちゃいい、今ずっと聴いてる",
  },
  {
    id: "thread-3",
    incoming: [
      "70年代ソウルみたいなベースラインに現代のビートがさらっと乗ってる。懐古に終わらずちゃんと今の音",
      "たぶんツボだと思う",
    ],
    trackTitle: "Velvet Loop",
    artistOrDomain: "Haru Mizuno",
    coverPath: "covers/cover-03.jpg",
    tapback: "heart",
    outgoingReply: "完全にツボだった",
  },
];

export const COLORS = {
  darkBg: "#0B0C0E",
  darkSurface: "#111214",
  darkCard: "#1C1D21",
  darkBorder: "rgba(255, 255, 255, 0.08)",
  darkTextPrimary: "#F2F3F5",
  darkTextMuted: "#8E9299",

  lightBg: "#FFFFFF",
  lightSurface: "#F5F5F7",
  lightBorder: "rgba(0, 0, 0, 0.08)",
  lightTextPrimary: "#1D1D1F",
  lightTextSecondary: "#6E6E73",
  lightTextMuted: "#86868B",
  appleMusicRed: "#FA233B",

  white: "#FFFFFF",
  iosIncomingBg: "#E9E9EB",
  iosIncomingText: "#000000",
  iosBlue: "#007AFF",
  iosTypingDot: "#8E8E93",
  iosCardFooterBg: "#F2F2F7",
  iosCardSubtitle: "#8E8E93",
  iosActiveDark: "#1C1C1E",
} as const;

export const BRIDGE_COPY = "What if music felt like this?";

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
