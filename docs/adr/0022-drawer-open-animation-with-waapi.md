# モバイルのボトムシートとサイドバーの出現アニメーションを WAAPI で同期再生する

モバイル画面のボトムシート（`BottomSheetDrawer`）および左サイドバー（`ChatHistorySidebar` の `MobileDrawer`）では、`@ui-sdk/react/drawer` のドラッグ・閉じ挙動をそのまま活かしつつ、**開く瞬間の 1 回だけ `useLayoutEffect` 内で Web Animations API（`element.animate()`）を使い、本体スライドと背景の濃さを同一カーブで同期再生する**。iOS Safari 上で `@ui-sdk/react/drawer` の初回マウント時の開きアニメーションがスキップされる問題と、StyleX が属性セレクタ（`[data-starting-style]` 等）を扱えない制約を、ドラッグ閉じや退出アニメーションを壊さずに解決するためである。

## 前提

- フロントエンドのスタイリングは StyleX（`@stylexjs/stylex`）に一本化しており、個別の `.css` ファイルは置かない。
- UI プリミティブは `@ui-sdk/react`（`@ui-sdk/core/web.css` 併用）を利用している。
- モバイルのボトムシート（聴いた曲のアクションメニュー・登録先日付ピッカー）および履歴サイドバーには `@ui-sdk/react/drawer`（`side="bottom"` / `side="left"`）を採用している。
- 実機 iPhone（iOS Safari）での検証において、以下の挙動を確認した：
  - `Popover presentation="auto"` はネイティブ `::backdrop` を使うため、シートが上がりきってから背景が切り替わって不自然に見える。
  - `@ui-sdk/react/drawer` は `<DrawerBackdrop>` を実 DOM 要素として描画し、ドラッグや閉じ操作ではシート位置と背景不透明度を 1:1 で連動させるが、初回マウント時の「開く」操作ではアニメーションなしで即時表示される。

## 理由

### 1. 本体スライドと背景の濃さを 1:1 で同期できる

`useLayoutEffect` で `open === true` になった直後（初回ペイント前）に、同じ `duration`（`300ms`）と `easing`（`motion.easeDrawer = cubic-bezier(0.32, 0.72, 0, 1)`）で以下を同時に開始する：

- `DrawerBackdrop`: `opacity: 0 → 1`
- `DrawerContent`: `transform: translateY(100%) → translateY(0)`（ボトムシート）、`translateX(-100%) → translateX(0)`（左サイドバー）

これにより、シートが画面端から出てくる高さ・幅に合わせて背景の半透明黒が同時に濃くなり、ネイティブアプリに近い自然な出現になる。

### 2. `ui-sdk` のドラッグ閉じ・退出アニメーションと競合しない

- `element.animate()` は既定の `fill: "none"` で実行するため、300ms の完了後は `transform` も `opacity` も一切保持しない。
- `@ui-sdk/react/drawer` はドラッグ移動に CSS の `translate` プロパティ、背景の減光にインライン `opacity` を使う。WAAPI 終了後は完全に解放されるため、スワイプ閉じやタップ閉じの 1:1 連動を阻害しない。
- 開いている途中にユーザーが触れた場合は `onPointerDown` で即座に `animation.cancel()` を呼び、中断可能性も保つ。

### 3. `prefers-reduced-motion` と既存実装の流儀に揃う

- `prefers-reduced-motion: reduce` のときはスライドを止め、本体・背景ともに `150ms ease` の `opacity` フェードのみに切り替える。
- 既存の `ChatThread.tsx`（投稿メッセージの上昇）でも `useLayoutEffect` + WAAPI を採用しており、StyleX 環境での動的な単発アニメーションとして一貫している。

## 検討した他の案

- **`Popover presentation="auto"` のまま CSS `@starting-style` でスライドさせる**：実機 iOS Safari で `::backdrop` がシートの移動に追従せず、シートが上がりきってから背景が現れるため不採用。
- **StyleX で `"[data-starting-style]"` / `":is([data-starting-style])"` を使う**：生の属性セレクタ `[data-...]` は StyleX の仕様外で LightningCSS が `Invalid empty selector` を起こす。`:is([data-...])` は詳細度ズレや将来の Lint / コンパイラ非互換のリスクがある非推奨ハックであり、かつ `Drawer` のドラッグ中に CSS `transition` が残ると指への追従が遅れるため不採用。
- **CSS `@keyframes` + `animationFillMode: "both"` で出現させる**：終了後も `transform` がロックされ、`ui-sdk` のドラッグ操作と競合しうるため不採用。
- **別ライブラリ（Motion 等）を導入する**：ドロワーの初回出現だけのために依存を増やすコストに見合わないため不採用。

## この決定による影響

- ボトムシートは `apps/website/src/chat/listening/BottomSheetDrawer.tsx`（Compound Component）に集約し、聴いた曲メニュー・日付ピッカーから共通利用する。
- 左サイドバーは `apps/website/src/chat/ChatHistorySidebar.tsx` の `MobileDrawer` に同じ WAAPI 同期を適用する。
- 一方、ドラッグ移動を持たない `Popover`（PC 幅）・`Dialog`・`AlertDialog`・`Toast` には WAAPI は不要であり、StyleX 標準の `"@starting-style"` + `transition` を用いる。
- 将来 `@ui-sdk/core` のアップデートで iOS Safari 上の `Drawer` 初回出現アニメーションが標準で滑らかに動作するようになった場合は、この WAAPI 処理を削除して `ui-sdk` 標準へ戻せる。
