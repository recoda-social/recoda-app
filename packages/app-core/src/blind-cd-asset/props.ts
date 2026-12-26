import type { BlindCDMetadata } from "../blind-cd.ts";

export type BlindCDLabelStyle = "obi" | "sticker" | "none";

export interface BlindCDTrackItem {
  no: string;
  title: string;
  duration: string;
}

/** ブラインド CD のアセットに描く内容。TImage はジャケット画像の型（Web は HTMLImageElement、モバイルは SkImage）。 */
export interface BlindCDProps<TImage> {
  /** 管理番号（例: "No. 0248"） */
  catalogNo: string;
  /** 再生時間（例: "04:18"） */
  duration: string;
  /** 13 桁数字のバーコード生成シード（例: "4988001024809"） */
  barcodeDigits: string;
  /** 曲名 */
  title: string;
  /** アーティスト名 */
  artist: string;
  /** 英語表記のアーティスト名（省略時は artist を使用） */
  artistEn?: string;
  /** 帯のブランド表記（既定: "Recoda"） */
  brandLabel?: string;
  /** 帯・ステッカーの表示モード（既定: "obi"） */
  labelStyle?: BlindCDLabelStyle;
  /** 感想の投稿者 ID（例: "@midnight_vinyl"） */
  reviewer: string;
  /** 感想本文（自動折り返し対応） */
  review: string;
  /** 読み込み済みのジャケット画像（null の場合は無地シルバー CD が見える） */
  jacketImg?: TImage | null;
  /** 背面インレイに表示するトラックリスト */
  tracks?: ReadonlyArray<BlindCDTrackItem>;
}

/** 投稿から作ったメタデータを、アセットに描く内容へ変換する。 */
export function metadataToBlindCDProps<TImage>(
  metadata: BlindCDMetadata,
  jacketImg: TImage | null = null,
): BlindCDProps<TImage> {
  return {
    catalogNo: metadata.catalogNo,
    duration: metadata.duration,
    barcodeDigits: metadata.barcodeDigits,
    title: metadata.title,
    artist: metadata.artist,
    reviewer: metadata.reviewer,
    review: metadata.review,
    jacketImg,
  };
}
