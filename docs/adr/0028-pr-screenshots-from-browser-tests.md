# PR の画面のスクリーンショットは、Vitest の browser mode で撮り、pr-screenshots ブランチに置く

UI を変えた PR に、画面のスクリーンショットを自動で付ける。画面は Vitest の browser mode のテスト（`apps/website/src/**/*.screenshot.browser.test.tsx`）で描いて撮り、GitHub Actions（`.github/workflows/screenshots.yml`）が画像を `pr-screenshots` ブランチに push して、PR にコメントする。

## 前提

- 実際のアプリで画面を出すには Google のログインが要る。Google は自動操作でのログインを止める。
- PR の本文やコメントに画像をアップロードする API はない。
- website はすでに Vitest の browser mode（WebKit、Playwright）でテストしている。
- リポジトリは公開されているので、`raw.githubusercontent.com` の画像は PR で表示できる。

## 決めたこと

- **画面はテストで描く**：ログインを通さず、context と hook をモックして部品を描く。撮影は `apps/website/src/test/screenshot.ts` の `takeScreenshot` を使う。
- **普段のテストとは分ける**：`apps/website/vite.config.ts` の Vitest の project を `browser` と `screenshots` に分ける。`test:browser` のタスクは `browser` だけを動かす。
- **画像は同じリポジトリの `pr-screenshots` ブランチに置く**：PR ごとに `pr-<番号>/<コミットの SHA>/` に置き、コメントはそのコミットの SHA の URL で画像を指す。新しいコミットで前の画像を消しても、古い URL は切れない。
- **積んだ PR でも撮る**：ワークフローは、向け先のブランチを絞らない。main 以外に向けた PR（積んだ PR）でも、画面を確かめられるようにするため。
- **コメントは印で書き換える**：`.github/scripts/upsert-pr-comment.sh` が、印の付いたコメントを書き換える。`staging.yml` の Preview の URL のコメントも同じ方法にした。`gh pr comment --edit-last` では、互いのコメントを上書きするため。
- **撮る前にエラー画面がないことを確かめる**：StyleX の開発モードは、定数のファイルが変換される前に CSS を作ると失敗し、Vite のエラー画面を出す（meta/stylex #1414、#1497）。`takeScreenshot` はエラー画面があればテストを失敗させる。

## 検討した他の案

- **Storybook と addon-vitest**：Storybook 11 で試したところ、開発サーバーと addon-vitest で上の StyleX の失敗が毎回起き、スクリーンショットが壊れた。部品のカタログは今は要らないので、採用しない。
- **画像比較のサービス（Argos、Chromatic など）**：見た目の差分まで見られるが、外部のサービスとの連携が要る。今は画像を貼れれば足りるので、採用しない。
- **Preview 環境を Playwright で撮る**：テスト用のログインの手段を作る必要があるので、採用しない。

## この決定による影響

- 画面ごとに、モックを用意したスクリーンショットのテストを書く必要がある。
- `pr-screenshots` ブランチの履歴は増え続ける。大きくなったら、ブランチを作り直す。
- フォークからの PR では動かない（書き込みの権限を渡さないため）。
