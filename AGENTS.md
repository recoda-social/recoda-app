<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs from `vite-plus/test`, for example `import { describe, expect, it } from 'vite-plus/test'`, not from `vitest`. A single `vite-plus` install provides them.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

## エラー処理

- TypeScript のエラー処理は [errore](https://errore.org) の方式に従う。想定される失敗は例外として投げず、`Error | T` の値として返し、呼び出し側は `instanceof Error` で分岐する。
- `import { createTaggedError, ... } from "errore"` のように名前付きインポートで読み込み、ドメインのエラーは `createTaggedError` で定義する。
- 例外を投げるライブラリ（`fetch`、Drizzle、`jose` など）を呼ぶ箇所では、`.catch((e) => new XxxError({ cause: e }))` か `errore.try` で値に変換する。
- 例外として残すのは、次の 3 つだけである。理由は docs/adr/0009-errors-as-values-with-errore.md に書いた。website では lint のルール `errore/no-exceptions`（`packages/lint-config/src/plugins/errore.ts`）が `throw` と `try` を禁じ、この例外の場所だけを外している。同じファイルの `errore/wrap-query-fn`・`errore/wrap-api-call`・`errore/wrap-mutate-async` が、`queryFn`・`mutationFn`・`client.api` の呼び出し・`mutateAsync` を、上の補助関数（と `apps/website/src/lib/api.ts` の `readApi`）で包むことを求める。
  - 起動時の設定不備（`apps/api/src/lib/env.ts` の `requireEnv`）
  - React の context を読む hook が、Provider の外で呼ばれたとき（プログラマーの誤りであり、正しいコードでは起きないため）
  - website の、Promise の拒否で失敗を表すライブラリとの境目（TanStack Query の queryFn・mutationFn、ui-sdk の Close part の `action`）。`apps/website/src/lib/query.ts` の `toQueryFn`・`toMutationFn`・`orThrow` で Error を例外に変え、`mutateAsync` が投げる例外は `fromMutateAsync`・`errorOf` で Error の値に戻す。

## ui-sdk

Before using `ui-sdk`, follow the `ui-sdk` skill if it's installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.
