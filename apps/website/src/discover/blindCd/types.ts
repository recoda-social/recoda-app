interface BlindCDTrackItem {
  no: string;
  title: string;
  duration: string;
}

export interface BlindCDProps {
  /** 管理番号（例: "No. 0248"） */
  catalogNo: string;
  /** 再生時間（例: "04:18"） */
  duration: string;
  /** 13桁数字のバーコード生成シード（例: "4988001024809"） */
  barcodeDigits: string;
  /** 曲名 */
  title: string;
  /** アーティスト名 */
  artist: string;
  /** 英語表記のアーティスト名（省略時は artist を使用） */
  artistEn?: string;
  /** 感想の投稿者ID（例: "@midnight_vinyl"） */
  reviewer: string;
  /** 感想本文（自動折り返し対応） */
  review: string;
  /** 読み込み済みのジャケット画像（null の場合はダーク背景） */
  jacketImg?: HTMLImageElement | null;
  /** ジャケ写URL（mountBlindCDViewer で自動ロードする場合に使用） */
  jacketUrl?: string;
  /** 背面インレイに表示するトラックリスト */
  tracks?: BlindCDTrackItem[];
}

/**
 * 0: 封緘 (SEALED)
 * 1: 上端シール剥がす
 * 2: ケースを上へ取り出す
 * 3: CDケースを開く
 * 4: CDを取り出す
 * 5: コンパクトCD再生機へ挿入して再生
 */
export type BlindCDStage = 0 | 1 | 2 | 3 | 4 | 5;

export type BlindCDPartMode = 'all' | 'envelope' | 'case' | 'cd' | 'player';
