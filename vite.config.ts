import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { compoundPackageOverrides, jsPlugins, reactAppOverrides, reactRules } from "lint-config";
import { defineConfig } from "vite-plus";
import { configDefaults } from "vite-plus/test/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/*.browser.test.*"],
    // ファイルごとにワーカーを作り直さず使い回す。起動の重複がなくなり、全体で約 3 秒（3 割）短くなる。
    // モジュールの状態はファイルをまたいで残るので、状態に依存するテストは vi.resetModules() で読み込み直す。
    isolate: false,
    // isolate: false では、テストファイルが import したモジュールはワーカーごとに 1 回しか評価されない。
    // setup を import で読むと、afterEach(cleanup) が最初のファイルにしか登録されず、前のファイルの DOM が残る。
    // setupFiles はファイルごとに毎回実行されるので、ここで読む。
    setupFiles: ["./apps/website/src/test/setup.ts"],
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    // ツールが生成するファイルは整形しない。
    // routeTree.gen.ts は開発サーバーが起動中に書き直すので、整形すると差分が出続ける。
    // .agents と .claude は外部から取り込んだスキルなので、lint と同じく対象にしない。
    ignorePatterns: [
      ".agents/**",
      ".claude/**",
      ".goose/**",
      ".zencoder/**",
      "**/migrations/**/snapshot.json",
      "**/routeTree.gen.ts",
      "apps/mobile/.expo/**",
      "apps/mobile/ios/**",
      "apps/mobile/android/**",
    ],
  },
  // run.cache は設定せず、Vite+ の既定（package.json のスクリプトはキャッシュしない）にしている。
  // db:migrate や deploy のようにデータベースや外部のサービスを変更するスクリプトがキャッシュされると、
  // 2 回目以降は実行されず、前回の出力が表示されるだけになるためである。
  // 副作用のない検査だけを run.tasks に置き、キャッシュする（タスクは既定でキャッシュされる）。
  // CI は node_modules/.vite/task-cache を actions/cache で持ち越し、入力が同じ検査を再生で済ませる。
  run: {
    tasks: {
      // 整形で失敗しても lint と型のエラーまで 1 回で出す。
      "ci:check": "vp check --continue-on-error",
      "ci:test": "vp test",
      "ci:knip": "knip",
    },
  },
  lint: {
    ...cloudflare,
    ignorePatterns: [
      ...(cloudflare.ignorePatterns ?? []),
      ".agents/**",
      ".claude/**",
      ".goose/**",
      ".zencoder/**",
      "**/routeTree.gen.ts",
      "apps/mobile/.expo/**",
      "apps/mobile/ios/**",
      "apps/mobile/android/**",
    ],
    jsPlugins: [
      ...(cloudflare.jsPlugins ?? []),
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "@stylexjs", specifier: "@stylexjs/eslint-plugin" },
      ...jsPlugins,
    ],
    overrides: [
      ...(cloudflare.overrides ?? []),
      ...compoundPackageOverrides,
      ...reactAppOverrides({ src: "apps/website/src", entryFiles: ["apps/website/src/main.tsx"] }),
      ...reactAppOverrides({
        src: "apps/mobile/src",
        entryFiles: ["apps/mobile/src/app/_layout.tsx"],
      }),
      ...reactAppOverrides({
        src: "packages/app-core/src",
        entryFiles: ["packages/app-core/src/query.ts"],
      }),
      {
        files: ["packages/app-core/src/query.ts"],
        rules: {
          "errore/no-exceptions": "off",
          "errore/wrap-query-fn": "off",
          "errore/wrap-api-call": "off",
          "errore/wrap-mutate-async": "off",
        },
      },
      {
        files: ["apps/mobile/**/*.{ts,tsx,js}", "packages/**/*.{ts,tsx,js}"],
        rules: {
          "@stylexjs/valid-styles": "off",
          "@stylexjs/no-unused": "off",
          "@stylexjs/no-legacy-contextual-styles": "off",
          "@stylexjs/enforce-extension": "off",
          "@stylexjs/valid-shorthands": "off",
          "@stylexjs/sort-keys": "off",
        },
      },
      {
        files: ["apps/mobile/babel.config.js", "apps/mobile/metro.config.js"],
        rules: {
          "typescript/no-require-imports": "off",
          "no-undef": "off",
        },
      },
      {
        files: ["**/scripts/**", "apps/api/src/lib/log.ts", "apps/mobile/src/lib/log.ts"],
        rules: {
          "no-console": "off",
        },
      },
    ],
    rules: {
      ...cloudflare.rules,
      "@nkzw/no-instanceof": "off",
      ...reactRules,
      "vite-plus/prefer-vite-plus-imports": "error",
      "directives/no-console-disable": "error",
      // StyleX の公式の例（examples/example-vite-react の eslint.config.js）と同じルール。
      "@stylexjs/valid-styles": "error",
      "@stylexjs/no-unused": "error",
      "@stylexjs/no-legacy-contextual-styles": "error",
      "@stylexjs/enforce-extension": "error",
      "@stylexjs/valid-shorthands": "error",
      "@stylexjs/sort-keys": ["error", { order: "recess" }],
    },
    options: {
      ...cloudflare.options,
      typeAware: true,
      typeCheck: true,
    },
  },
});
