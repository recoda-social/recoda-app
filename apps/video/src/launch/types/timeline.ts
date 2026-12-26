export const FPS = 30;

export const TIMELINE = {
  S01: { from: 0, durationInFrames: 270 }, // 0.00s - 9.00s (120 BPM locked: 30f lead-in + 4 bars x 60f)
  S02: { from: 270, durationInFrames: 150 }, // 9.00s - 14.00s (starts & ends on exact 120 BPM downbeats)
  S03: { from: 420, durationInFrames: 195 }, // 14.00s - 20.50s (By who? 14.00s -> Play tap Bar Beat 1 at 20.00s)
  S06: { from: 615, durationInFrames: 105 }, // 20.50s - 24.00s (Beat-locked Swipes & Reactions)
  S07: { from: 720, durationInFrames: 300 }, // 24.00s - 34.00s (5 exact bars: Bridge -> Chat -> 3x 1-bar Poster Reels)
  S08: { from: 1020, durationInFrames: 105 }, // 34.00s - 37.50s (Outro Logo on exact Bar Beat 1)
} as const;

export const TOTAL_DURATION_IN_FRAMES = 1125; // 37.50s @ 30fps

export interface IosThreadData {
  id: string;
  incoming: [string, string];
  trackTitle: string;
  artistOrDomain: string;
  coverPath: string;
  tapback?: "!!" | "heart";
  outgoingReply?: string;
}
