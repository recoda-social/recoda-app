# 文字の大きさと行の高さは、Apple の HIG の text style に合わせる

文字の大きさと行の高さを、Apple の Human Interface Guidelines（HIG）が定める 11 の text style（iOS の既定の文字サイズ「大」の値）だけで決める。部品のコードは値ではなく text style の名前を選び、大きさと行の高さを組で使う。値は `packages/tokens/src/index.ts` の `textStyle` に置き、website（StyleX）と mobile（Unistyles）が同じ値を使う。

| text style  | 大きさ     | 行の高さ |
| ----------- | ---------- | -------- |
| largeTitle  | 34         | 41       |
| title1      | 28         | 34       |
| title2      | 22         | 28       |
| title3      | 20         | 25       |
| headline    | 17（太字） | 22       |
| body        | 17         | 22       |
| callout     | 16         | 21       |
| subheadline | 15         | 20       |
| footnote    | 13         | 18       |
| caption1    | 12         | 16       |
| caption2    | 11         | 13       |

## 前提

- これまでの `typography.size` は 8 段（11・12・14・15・17・20・26・32）で、14・26・32 は HIG に無い大きさだった。HIG の 13・16・22・28 に当たる段は無かった。
- 行の高さは倍率（1.2・1.5・1.7）を定義していたが、どの部品も使っていなかった。部品は 1.3〜2.05 の倍率や、23・24 のような数値を個別に書いていた。
- website はトークンを使わず、13.5・12.5・`0.78rem` のような段に乗らない大きさを約 300 か所に直接書いていた。

## 理由

### 1. 段は HIG の text style に限る

- アプリは iOS で使われる。HIG の段に合わせると、OS の画面と並べたときに文字の大きさの差が目立たない。
- 段が 11 に限られるので、同じ種類の部品（ボタン、一覧の行、注釈）が同じ大きさを選ぶ。

### 2. 部品は値ではなく役割を選ぶ

- ADR 0031 の余白・角丸と同じく、部品は `footnote`・`subheadline` のように役割の名前を使う。値を変えるときは 1 か所で済む。

### 3. 大きさと行の高さは組で使う

- HIG は text style ごとに行の高さを決めている。大きさだけを合わせて行の高さを部品ごとに決めると、同じ text style の文字でも行の間隔が揃わない。
- website は `textSize.x` と `textLeading.x` を同じ枠に書く。行の高さは px で持つ（単位の無い数値は倍率になるため）。mobile は `...theme.typography.text.x` を展開する。

### 4. HIG に無い大きさは、近い段に寄せる

- 置き換えのときは、最も近い段を選んだ。2 つの段のちょうど間の大きさ（14・12.5・11.5）は、二次的な文字（色が muted）なら小さい段に、主な文字なら大きい段に寄せた。
- 11 より小さい文字（9・10・10.5）は、HIG の最小の段である `caption2` にした。
- 太字の 17 は `headline`、それ以外の 17 は `body` にした。

### 5. 図版の中の文字は対象にしない

- 次の文字は、画面の文字ではなく図版の一部なので、HIG の段を使わない。
  - mobile の CD の封筒（`BlindCdEnvelopeCard.tsx`）と、Skia で描く CD のラベル（`blind-cd-skia-canvas.ts`）。印刷物を縮めた寸法で描く。
  - リールのポスターの引用（website の `PosterReel.tsx` の `quote`、mobile の `reel/index.tsx`）。画面の幅に合わせて大きさを計算する。
  - ランディングページのロゴと、最初の見出し（`Logo.tsx`、`Hero.tsx` の `heroTitle`）。HIG の最大の段（34）を超える、ロゴに近い見せ方である。

### 6. 値は 1 か所に置き、website には写しを置く

- StyleX は、パッケージをまたいだ値をビルド時に読めない。そのため `apps/website/src/design/typography.stylex.ts` に同じ値を書き、`typography.test.ts` で `packages/tokens` と同じであることを確かめる。
- StyleX を使わない inline の style（ルートの読み込み中の表示など）は、`apps/website/src/design/inline-text-style.ts` の `inlineTextStyle` を使う。
