import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";
import { configDefaults } from "vite-plus/test/config";

// vercel-composition-patterns の検査で使う import の制限。
// react19-no-forwardref：React 19 では ref は通常の prop で、context は use() で読む。
const REACT19_RESTRICTION = {
  name: "react",
  importNames: ["forwardRef", "useContext"],
  message:
    "React 19 では forwardRef の代わりに ref を通常の prop として受け取り、useContext の代わりに use() を使う。",
};
// state-context-interface：context の値の型を { state, actions, meta } にそろえる。
const CREATE_CONTEXT_RESTRICTION = {
  name: "react",
  importNames: ["createContext"],
  message:
    "context は #/lib/compound の createCompoundContext で作る。値の型を { state, actions, meta } にそろえるため。",
};
// state-decouple-implementation：状態の取得と管理を知るのは Provider だけにする。
// hook の名前ではなく import 元で制限するので、TanStack Query に hook が増えても一覧を直す必要がない。
const TANSTACK_QUERY_RESTRICTION = {
  name: "@tanstack/react-query",
  allowTypeImports: true,
  message:
    "TanStack Query は *Provider.tsx・lib/*.ts・use-*.ts でだけ使う。UI のコンポーネントは Provider の context から読む。",
};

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
      "**/migrations/**/snapshot.json",
      "**/routeTree.gen.ts",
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
      "**/routeTree.gen.ts",
    ],
    jsPlugins: [
      ...(cloudflare.jsPlugins ?? []),
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "@stylexjs", specifier: "@stylexjs/eslint-plugin" },
      { name: "composition", specifier: "./lint/composition.ts" },
      { name: "errore", specifier: "./lint/errore.ts" },
    ],
    overrides: [
      {
        // errore の方式を website で守らせる。テストは対象にしない。
        files: ["apps/website/src/**/*.{ts,tsx}"],
        rules: {
          "errore/no-exceptions": "error",
          "errore/wrap-query-fn": "error",
          "errore/wrap-api-call": "error",
          "errore/wrap-mutate-async": "error",
        },
      },
      {
        // 例外として残してよい場所（docs/adr/0009-errors-as-values-with-errore.md）：
        // Provider の外で context の hook を呼んだとき、TanStack Query・ui-sdk との境目、テスト。
        files: [
          "apps/website/src/lib/compound.ts",
          "apps/website/src/lib/query.ts",
          "apps/website/src/**/*.test.{ts,tsx}",
        ],
        rules: {
          "errore/no-exceptions": "off",
          "errore/wrap-query-fn": "off",
          "errore/wrap-api-call": "off",
          "errore/wrap-mutate-async": "off",
        },
      },
      ...(cloudflare.overrides ?? []),
      // vercel-composition-patterns の検査（レイヤー A：組み込みルール）。
      // overrides では no-restricted-imports の設定が丸ごと置き換わるので、残す制限をすべて並べ直す。
      {
        // TanStack Query を使ってよいファイル。
        files: [
          "apps/website/src/**/*Provider.tsx",
          "apps/website/src/lib/**/*.ts",
          "apps/website/src/**/use-*.ts",
          "apps/website/src/main.tsx",
          "apps/website/src/**/*.test.tsx",
        ],
        rules: {
          "no-restricted-imports": [
            "error",
            { paths: [REACT19_RESTRICTION, CREATE_CONTEXT_RESTRICTION] },
          ],
        },
      },
      {
        // context を作ってよい唯一のファイル。
        files: ["apps/website/src/lib/compound.ts"],
        rules: {
          "no-restricted-imports": ["error", { paths: [REACT19_RESTRICTION] }],
        },
      },
      {
        files: ["apps/website/src/**/*.tsx"],
        rules: {
          // しきい値は 2026-12-05 時点の分布から決めた（深さ 7 以上は 3 か所、150 行を超えるコンポーネントは 6 個）。
          // 既存の違反を直し終えるまで warn にする。
          "react/jsx-max-depth": ["warn", { max: 6 }],
          "max-lines-per-function": [
            "warn",
            { max: 150, skipBlankLines: true, skipComments: true },
          ],
        },
      },
      {
        files: ["**/scripts/**", "apps/api/src/lib/log.ts"],
        rules: {
          "no-console": "off",
        },
      },
    ],
    rules: {
      ...cloudflare.rules,
      "@nkzw/no-instanceof": "off",
      "no-restricted-imports": [
        "error",
        {
          paths: [REACT19_RESTRICTION, CREATE_CONTEXT_RESTRICTION, TANSTACK_QUERY_RESTRICTION],
        },
      ],
      "composition/require-define-compound": "error",
      "composition/no-prop-driven-structure": "error",
      "react/no-clone-element": "error",
      "react/no-react-children": "error",
      "react/no-deriving-state-in-effects": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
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
