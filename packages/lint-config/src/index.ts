import type { OxlintConfig } from "vite-plus/lint";

// React のアプリ（website、これから作る React Native のモバイル）で共有する lint の設定。
// ルートの vite.config.ts が、アプリごとに reactAppOverrides を呼んで overrides に並べる。

type JsPlugin = NonNullable<OxlintConfig["jsPlugins"]>[number];
type Override = NonNullable<OxlintConfig["overrides"]>[number];
type Rules = NonNullable<OxlintConfig["rules"]>;

/** このパッケージの独自ルール。specifier はパッケージの exports で解決する。 */
export const jsPlugins: Array<JsPlugin> = [
  { name: "composition", specifier: "lint-config/composition" },
  { name: "errore", specifier: "lint-config/errore" },
  { name: "directives", specifier: "lint-config/directives" },
];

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
    "context は compound パッケージの createCompoundContext で作る。値の型を { state, actions, meta } にそろえるため。",
};
// state-decouple-implementation：状態の取得と管理を知るのは Provider だけにする。
// hook の名前ではなく import 元で制限するので、TanStack Query に hook が増えても一覧を直す必要がない。
const TANSTACK_QUERY_RESTRICTION = {
  name: "@tanstack/react-query",
  allowTypeImports: true,
  message:
    "TanStack Query は *Provider.tsx・lib/*.ts・use-*.ts でだけ使う。UI のコンポーネントは Provider の context から読む。",
};

/** すべてのファイルに掛けるルール。 */
export const reactRules: Rules = {
  "no-restricted-imports": [
    "error",
    { paths: [REACT19_RESTRICTION, CREATE_CONTEXT_RESTRICTION, TANSTACK_QUERY_RESTRICTION] },
  ],
  "composition/require-define-compound": "error",
  "composition/no-prop-driven-structure": "error",
  "react/no-clone-element": "error",
  "react/no-react-children": "error",
  "react/no-deriving-state-in-effects": "error",
};

const ERRORE_RULES = [
  "errore/no-exceptions",
  "errore/wrap-query-fn",
  "errore/wrap-api-call",
  "errore/wrap-mutate-async",
];

/**
 * compound パッケージの overrides。context を作ってよい唯一の場所なので createContext の制限を外す。
 * hook が Provider の外で呼ばれたときの例外は、プログラマーの誤りなので残す（docs/adr/0009-errors-as-values-with-errore.md）。
 */
export const compoundPackageOverrides: Array<Override> = [
  {
    files: ["packages/compound/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { paths: [REACT19_RESTRICTION] }],
    },
  },
];

type ReactAppOptions = {
  /** アプリのソースのディレクトリ。リポジトリのルートからの相対パス（apps/website/src など）。 */
  src: string;
  /** TanStack Query の Provider を置く入口のファイル（website の main.tsx など）。 */
  entryFiles?: Array<string>;
};

/**
 * React のアプリ 1 つ分の overrides。
 * アプリは次の規約に従う：compound components は compound パッケージで作り、
 * TanStack Query との境目は `${src}/lib/query.ts` に置く。
 */
export function reactAppOverrides({ src, entryFiles = [] }: ReactAppOptions): Array<Override> {
  return [
    {
      // errore の方式を守らせる。
      files: [`${src}/**/*.{ts,tsx}`],
      rules: Object.fromEntries(ERRORE_RULES.map((rule) => [rule, "error"])),
    },
    {
      // 例外として残してよい場所（docs/adr/0009-errors-as-values-with-errore.md）：
      // TanStack Query・ui-sdk との境目、テスト。
      files: [`${src}/lib/query.ts`, `${src}/**/*.test.{ts,tsx}`],
      rules: Object.fromEntries(ERRORE_RULES.map((rule) => [rule, "off"])),
    },
    // vercel-composition-patterns の検査（レイヤー A：組み込みルール）。
    // overrides では no-restricted-imports の設定が丸ごと置き換わるので、残す制限をすべて並べ直す。
    {
      // TanStack Query を使ってよいファイル。
      files: [
        `${src}/**/*Provider.tsx`,
        `${src}/lib/**/*.ts`,
        `${src}/**/use-*.ts`,
        `${src}/**/*.test.tsx`,
        ...entryFiles,
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          { paths: [REACT19_RESTRICTION, CREATE_CONTEXT_RESTRICTION] },
        ],
      },
    },
    {
      files: [`${src}/**/*.tsx`],
      rules: {
        // しきい値は 2026-12-05 時点の website の分布から決めた（深さ 7 以上は 3 か所、150 行を超えるコンポーネントは 6 個）。
        // 既存の違反を直し終えるまで warn にする。
        "react/jsx-max-depth": ["warn", { max: 6 }],
        "max-lines-per-function": ["warn", { max: 150, skipBlankLines: true, skipComments: true }],
      },
    },
  ];
}
