# プロフィール画面の入力付きダイアログではスクロールロックを外し iOS Safari のネイティブ挙動に任せる

プロフィール画面の入力付きダイアログ（`ProfileHero` のプロフィール編集、`FavoriteDialog` のお気に入り曲・アーティスト追加／編集）では、`@ui-sdk/react/dialog` の `<Dialog>` に **`modal="trap-focus"`** を指定して `html` へのスクロールロック（`overflow: hidden`）を外し、モバイル幅（`@media (max-width: 540px)`）ではダイアログを**画面上寄せ**かつ通常時の **`transform: "none"`** で配置する。キーボード表示中の高さや位置は `visualViewport` で無理に補正せず iOS Safari ネイティブのスクロールに任せ、ダイアログを閉じたタイミングだけ開く前の `window.scrollY` へ戻す。あわせて、入力要素のフォントサイズは `@layer base-reset` 任せにせず、StyleX 側で明示的に `[chatMedia.touch]: 16` を指定する。

## 前提

- `apps/website/index.html` では `@layer base-reset` 内に `@media (pointer: coarse) { input, textarea, select { font-size: 16px; } }` を置いているが、StyleX が出力するアトミッククラスはレイヤー外（unlayered）であるため、コンポーネント側の `fontSize: 14` が常に勝つ。
- `@ui-sdk/react/dialog` の既定（`modal={true}`）はモーダル表示中に `html` へ `overflow: hidden` を付与し、`DialogContent` を `position: fixed; inset: 0; margin: auto` で画面中央に配置する。また `trackKeyboard` により `DialogContent` へ `--visual-viewport-height` を書き込む。
- 実機 iPhone（iOS Safari）での検証において、以下の挙動を確認した：
  - `fontSize: 14` の入力欄へフォーカスするとページ全体が自動拡大され、フォーカスを外しても元に戻らない。
  - `modal={true}`（`html { overflow: hidden }`）のまま `position: fixed` ダイアログ内の `<textarea>`（自己紹介など）をタップすると、iOS Safari がフォーカス対象をキーボード上へ出そうとして `visualViewport` を上方向へスクロールし、直後に `overflow: hidden` との整合でトップバー位置へ戻す 2 段階のカクつきが発生する。
  - ダイアログに `transform: "scale(1)"` が残っていると WebKit 上で独立した合成レイヤーが維持され、スクロール中に UIKit 描画の青いカーソルだけが `<textarea>` より上へ浮くズレが顕著になる。
  - 中央配置＋説明文ありの検索ダイアログでは、キーボード表示時に検索結果欄が 1〜2 件しか見えない。

## 理由

### 1. スクロールロックを外すことで Safari のパンと競合しなくなる

`modal="trap-focus"` はフォーカストラップと背景タップ閉じ（`closeOnOutsidePress` の既定 `true`）を維持したまま、`html` への `overflow: hidden` だけを無効化する。これにより、入力フォーカス時の `visualViewport` スクロールをブラウザがそのまま完遂でき、「一度上にスクロールしてからトップバー位置へ戻される」カクつきが解消する（チャット画面の [ADR-0023](./0023-ios-keyboard-layout-without-visual-viewport-resize.md) と同じく、キーボード出現中に JS／CSS 側でブラウザと喧嘩しない方針）。

### 2. 閉じるときだけ `window.scrollY` を戻せば元の閲覧位置を保てる

スクロールロックを外した副作用として、ダイアログ内の入力へフォーカスしたあとに閉じるとページが少し下へスクロールした状態で残ることがある。ダイアログを開く瞬間に `window.scrollY` を `ref` に保存し、`onOpenChange(false)` の次フレームおよび `onOpenChangeComplete(false)` で `window.scrollTo(0, targetY)` を呼ぶことで、入力中の挙動を一切邪魔せずに元の位置へ戻せる。

### 3. 上寄せ＋`transform: "none"` で視認性とカーソル追従を両立できる

- モバイル幅で `top: max(12px, env(safe-area-inset-top, 0px))`・`bottom: auto` の上寄せにし、お気に入り追加ダイアログの説明文や冗長な見出しラベルを省くことで、キーボード表示中でも検索入力欄と結果リストの縦幅を広く確保できる。
- ダイアログの通常状態を `transform: "scale(1)"` ではなく `transform: "none"` にすることで、`@starting-style`（`scale(0.96)`）からの開きアニメーションを保ちつつ、完了後に不要な合成レイヤーを残さず WebKit のカーソルズレを抑えられる。

### 4. StyleX の入力要素は個別に `[chatMedia.touch]: 16` を持つ必要がある

CSS Cascade Layers の仕様上、レイヤー外の StyleX 宣言は `@layer base-reset` を常に上書きする。`ChatComposer` や `ListeningLogComposer` と同じ流儀で、タッチ端末でフォーカスされうるすべての StyleX 入力スタイルに `fontSize: { default: 14, [chatMedia.touch]: 16 }` を明示することで、デスクトップの文字サイズを維持したまま iOS Safari の自動拡大を防げる（`user-scalable=no` や `maximum-scale=1` はアクセシビリティ上の理由から採用しない）。

## 検討した他の案

- **`--visual-viewport-height` でダイアログの `maxHeight` を動的縮小する**：キーボード出現時にダイアログの高さ自体が途中から縮み、iOS Safari のフォーカススクロールと競合してガクつきとカーソルズレが残ったため不採用。
- **お気に入り追加ダイアログを開いた瞬間に `initialFocus` で検索入力へ自動フォーカスする**：実機 iOS Safari ではタップの同期イベント外でのフォーカスとなり期待通りフォーカス／キーボード起動しなかったため不採用とし、ユーザーが入力欄をタップする標準操作に揃えた。
- **`index.html` の `@media (pointer: coarse)` 16px 指定を `!important` やレイヤー外に昇格させる**：将来 16px より大きい入力（見出し入力など）を作った際に意図せず上書きするリスクがあるため、各コンポーネントの StyleX 宣言で `[chatMedia.touch]: 16` を明示する既存方針に統一した。

## この決定による影響

- `apps/website/src/profile/ProfileHero.tsx` と `apps/website/src/profile/FavoriteDialog.tsx` の `<Dialog>` は `modal="trap-focus"` を使用し、開閉時に `window.scrollY` の保存・復元を行う。
- `apps/website/src/profile/ProfileHero.tsx`・`FavoriteDecorationEditor.tsx`・`favorite-styles.ts` の入力スタイルに `[chatMedia.touch]: 16` を設定する。今後新しく `<Input>` / `<Textarea>` / `<select>` を StyleX でスタイリングする際も、デスクトップが 16px 未満であれば必ず `[chatMedia.touch]: 16` を併記する。
- 確認用の `AlertDialog`（投稿削除・お気に入り削除）はテキスト入力を含まないため、従来の `modal={true}`（既定）のままとする。
