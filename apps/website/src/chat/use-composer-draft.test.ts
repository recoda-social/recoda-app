import { describe, expect, test } from "vite-plus/test";
import { normalizeSongTriggerDraft } from "./use-composer-draft";

describe("normalizeSongTriggerDraft", () => {
  test("@ や / の直後の空白を取り除く", () => {
    expect(normalizeSongTriggerDraft("@ ")).toBe("@");
    expect(normalizeSongTriggerDraft("@  YOASOBI")).toBe("@YOASOBI");
    expect(normalizeSongTriggerDraft("/\u{3000}夜に駆ける")).toBe("/夜に駆ける");
  });

  test("2文字以上続く空白を最初の1文字にまとめる", () => {
    expect(normalizeSongTriggerDraft("@夜に駆ける  YOASOBI")).toBe("@夜に駆ける YOASOBI");
    expect(normalizeSongTriggerDraft("@夜に駆ける\u{3000} YOASOBI")).toBe(
      "@夜に駆ける\u{3000}YOASOBI",
    );
    expect(normalizeSongTriggerDraft("@a     b")).toBe("@a b");
  });

  test("1文字の空白と、曲検索ではない下書きはそのまま返す", () => {
    expect(normalizeSongTriggerDraft("@夜に駆ける YOASOBI")).toBe("@夜に駆ける YOASOBI");
    expect(normalizeSongTriggerDraft("いい曲  だった")).toBe("いい曲  だった");
    expect(normalizeSongTriggerDraft("@曲\n  感想")).toBe("@曲\n  感想");
  });
});
