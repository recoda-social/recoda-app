import { fileURLToPath } from "node:url";
import type { Logger, Plugin, PluginOption } from "vite-plus";
import { createLogger, defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackRouter } from "@tanstack/router-plugin/vite";

import viteReact from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin";

const apiEnvDir = fileURLToPath(new URL("../api", import.meta.url));

// @stylexjs/unplugin は transform の対象の絞り込みを Rolldown に渡さないので、node_modules を含む全モジュールで
// JS の transform が呼ばれ、ビルド時間の約 6 割を占めていた。StyleX を import するファイルだけに絞る hook filter を付ける。
// 絞り込みは Rust 側で行われ、出力は変わらない（2026-12-11 に dist を比べて確かめた。ビルドは約 35% 短くなった）。
// @stylexjs/unplugin の型定義は any を返すので、Plugin であることを確かめてから扱う。
function isPlugin(value: unknown): value is Plugin {
  return (
    typeof value === "object" && value !== null && "name" in value && typeof value.name === "string"
  );
}

function withStylexFilter(value: unknown): Plugin {
  if (!isPlugin(value)) {
    throw new Error("@stylexjs/unplugin の vite() が Vite のプラグインを返さなかった");
  }
  const plugin = value;
  const { transform } = plugin;
  if (typeof transform !== "function") {
    return plugin;
  }
  return {
    ...plugin,
    transform: {
      filter: { id: /\.[cm]?[jt]sx?(\?|$)/, code: /@stylexjs\/stylex|['"]stylex['"]/ },
      handler: transform,
    },
  };
}

// React Compiler（oxc-transform-react 0.156.0）は、"use no memo" で最適化から外した関数にも
// 「互換性のないライブラリを使っている」（IncompatibleLibrary）という警告を出す。最適化から外れていることは、出力で確かめた。
// 外したことはコードに書いてあるので、外したファイルについてだけ、この警告を出さない。ほかの警告はそのまま出す。
// BlindCdVirtualFeed：@tanstack/react-virtual の useVirtualizer を使うため、"use no memo" で外している。
const REACT_COMPILER_OPT_OUT_FILES = ["/src/discover/BlindCdVirtualFeed.tsx"];

function createAppLogger(): Logger {
  const logger = createLogger();
  return {
    ...logger,
    warn(message, options) {
      const isOptedOutIncompatibleLibrary =
        message.includes("react-compiler(IncompatibleLibrary)") &&
        REACT_COMPILER_OPT_OUT_FILES.some((path) => message.includes(path));
      if (isOptedOutIncompatibleLibrary) {
        return;
      }
      logger.warn(message, options);
    },
  };
}

const config = defineConfig(({ mode }) => {
  const rawAllowedHost =
    process.env.DEV_ALLOWED_HOST ??
    loadEnv(mode, process.cwd(), "").DEV_ALLOWED_HOST ??
    loadEnv(mode, apiEnvDir, "").DEV_ALLOWED_HOST ??
    "";
  const devAllowedHosts = rawAllowedHost
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  return {
    // ブラウザテストはタスクにしてキャッシュする。入力が変わらなければ、CI は Playwright の導入ごと飛ばせる。
    run: { tasks: { "test:browser": "vp test" } },
    customLogger: createAppLogger(),
    resolve: { tsconfigPaths: true },
    plugins: lazyPlugins((): Array<PluginOption> => [
      ...(mode === "test" ? [] : [devtools()]),
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      // StyleX のドキュメントに従い、Fast Refresh を保つため @vitejs/plugin-react より前に置く。
      // useCSSLayers：StyleX が出力する CSS を @layer に入れ、後から書く CSS の詳細度と競合させない。
      // aliases：package.json の imports（#/*）を StyleX にも教える。StyleX は defineVars のファイルを自分で解決するため。
      withStylexFilter(
        stylex.vite({
          useCSSLayers: true,
          aliases: { "#/*": [fileURLToPath(new URL("./src/*", import.meta.url))] },
        }),
      ),
      // React Compiler（Rust 版、oxc-transform-react）で、コンポーネントと hook を自動でメモ化する。
      // Provider が毎回作る context の値もメモ化されるので、useMemo を手で書かなくてよい。
      viteReact({ compiler: { reportDiagnostics: true } }),
    ]),
    test: {
      include: ["src/**/*.browser.test.{ts,tsx}"],
      setupFiles: ["./src/test/browser-setup.ts"],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({
          contextOptions: {
            hasTouch: true,
            isMobile: true,
          },
        }),
        instances: [{ browser: "webkit" }],
        // 失敗したテストだけ Playwright のトレースを __traces__ に残す。CI の失敗を手元で再現せずに調べるため。
        trace: "retain-on-failure",
      },
    },
    optimizeDeps: {
      // @stylexjs/unplugin は dev で、変換したファイルの import を ctx.load で読み込む。@stylexjs/stylex を事前バンドルすると、
      // その読み込みは事前バンドルの完了を待ち、事前バンドルはクロール（全ファイルの変換）の完了を待つので、互いに待って止まる。
      // キャッシュが無い起動（lockfile の変更後など）でだけ起き、ページがずっと読み込み中になる。事前バンドルから外して避ける。
      exclude: ["@stylexjs/stylex"],
    },
    server: {
      // 起動直後に入口とルートを変換しておき、最初にページを開いたときの待ち時間を減らす。
      warmup: { clientFiles: ["./src/main.tsx", "./src/routes/*.tsx"] },
      // ブラウザの console のエラーをターミナルにも出す。dev:host で実機から確かめるときに見落とさないため。
      forwardConsole: true,
      allowedHosts: devAllowedHosts.length > 0 ? devAllowedHosts : undefined,
      proxy: {
        // Host ヘッダーを書き換えない（localhost:3000 のまま API に渡す）。
        // API の Better Auth は、Host からアプリの URL を決めるため（apps/api/src/auth/auth.ts の baseURL）。
        "/api": { target: "http://localhost:8787", changeOrigin: false },
      },
    },
  };
});

export default config;
