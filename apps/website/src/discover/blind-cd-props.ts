import type { PostView } from "#/lib/posts";
import type { BlindCDProps } from "./blindCd/types";

function hashString(input: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return h >>> 0;
}

export function formatDurationMs(durationMs: number | null | undefined): string {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) {
    return "03:30";
  }
  const totalSec = Math.round(durationMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function buildBarcodeDigits(seed: string): string {
  let digits = "4988";
  let h = hashString(seed);
  while (digits.length < 13) {
    h = Math.imul(h ^ (h >>> 15), 2_246_822_519) >>> 0;
    digits += String(h % 10);
  }
  return digits.slice(0, 13);
}

export function postToBlindCDProps(
  post: PostView,
  jacketImg: HTMLImageElement | null = null,
): BlindCDProps {
  const num = (hashString(post.id) % 9999) + 1;
  const catalogNo = `No. ${String(num).padStart(4, "0")}`;
  const duration = formatDurationMs(post.song?.durationMs);
  return {
    catalogNo,
    duration,
    barcodeDigits: buildBarcodeDigits(`${post.id}:${post.song?.isrc ?? ""}`),
    title: post.song?.title ?? "Unknown Track",
    artist: post.song?.artistName ?? "Unknown Artist",
    reviewer: `@${post.author.publicId}`,
    review: post.content,
    jacketImg,
  };
}
