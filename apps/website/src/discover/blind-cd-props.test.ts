import { describe, expect, it } from "vite-plus/test";
import { formatDurationMs, postToBlindCDProps } from "./blind-cd-props";

describe("blind-cd-props", () => {
  it("formats song duration in MM:SS with fallback", () => {
    expect(formatDurationMs(258_000)).toBe("04:18");
    expect(formatDurationMs(65_000)).toBe("01:05");
    expect(formatDurationMs(null)).toBe("03:30");
  });

  it("derives deterministic catalog number, 13-digit barcode, and metadata from a post", () => {
    const post = {
      id: "jigkxm58kgdj",
      content: "深夜の帰り道に聴きたくなる一曲。",
      visibility: "public" as const,
      likeCount: 3,
      createdAt: "2026-12-01T00:00:00.000Z",
      likedByMe: false,
      author: { publicId: "midnight_vinyl", name: "Midnight", image: null },
      song: {
        isrc: "JPP302600795",
        appleSongId: "6831510081",
        title: "KILLA",
        artistName: "YOASOBI",
        albumName: "KILLA - Single",
        durationMs: 184_584,
        artworkUrl: "https://example.com/{w}x{h}.jpg",
        url: "https://music.apple.com/jp/album/killa/6831510043?i=6831510081",
      },
    };

    const propsA = postToBlindCDProps(post);
    const propsB = postToBlindCDProps(post);

    expect(propsA).toEqual(propsB);
    expect(propsA.catalogNo).toMatch(/^No\. \d{4}$/);
    expect(propsA.barcodeDigits).toMatch(/^\d{13}$/);
    expect(propsA.duration).toBe("03:05");
    expect(propsA.reviewer).toBe("@midnight_vinyl");
    expect(propsA.title).toBe("KILLA");
    expect(propsA.artist).toBe("YOASOBI");
    expect(propsA.review).toBe(post.content);
  });
});
