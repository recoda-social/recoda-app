import cloudflare from "@cloudflare/oxlint-config";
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
// 制限に違反している既存のファイル。移し終えたファイルから外す。
// ここに載っているファイルだけ warn にし、新しいファイルは最初から error にする。
const COMPOSITION_MIGRATION_FILES = [
  "apps/website/src/auth/AuthContext.ts",
  "apps/website/src/chat/ChatTopChrome.tsx",
  "apps/website/src/chat/DraftAssistContext.ts",
  "apps/website/src/chat/SearchingNotes.tsx",
  "apps/website/src/chat/SimilarPostsContext.ts",
  "apps/website/src/chat/listening/BottomSheetDrawer.tsx",
  "apps/website/src/chat/listening/ListeningLogComposer.tsx",
  "apps/website/src/chat/listening/ListeningLogContext.ts",
  "apps/website/src/history/HistoryScreen.tsx",
  "apps/website/src/posts/PostDetailContext.ts",
  "apps/website/src/profile/FavoriteDialog.tsx",
  "apps/website/src/profile/FavoriteRow.tsx",
  "apps/website/src/profile/ProfileContext.ts",
  "apps/website/src/profile/ProfileHero.tsx",
  "apps/website/src/shell/AppToasts.tsx",
  "apps/website/src/songs/preview-player.tsx",
];

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/*.browser.test.*"],
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    // ツールが生成するファイルは整形しない。
    // routeTree.gen.ts は開発サーバーが起動中に書き直すので、整形すると差分が出続ける。
    ignorePatterns: ["**/migrations/**/snapshot.json", "**/routeTree.gen.ts"],
  },
  // run.cache は設定せず、Vite+ の既定（package.json のスクリプトはキャッシュしない）にしている。
  // db:migrate や deploy のようにデータベースや外部のサービスを変更するスクリプトがキャッシュされると、
  // 2 回目以降は実行されず、前回の出力が表示されるだけになるためである。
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
    ],
    overrides: [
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
        files: COMPOSITION_MIGRATION_FILES,
        rules: {
          "no-restricted-imports": [
            "warn",
            {
              paths: [REACT19_RESTRICTION, CREATE_CONTEXT_RESTRICTION, TANSTACK_QUERY_RESTRICTION],
            },
          ],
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
      "react/no-clone-element": "error",
      "react/no-react-children": "error",
      // 既存のコードに違反が 12 件あるため、直し終えるまで warn にする。
      "react/jsx-no-constructed-context-values": "warn",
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
