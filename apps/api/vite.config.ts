import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";

export default defineConfig(({ mode }) => {
  const rawAllowedHost =
    process.env.DEV_ALLOWED_HOST ?? loadEnv(mode, process.cwd(), "").DEV_ALLOWED_HOST ?? "";
  const devAllowedHosts = rawAllowedHost
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  return {
    // Workers の型（.cloudflare/types）を作る。vp check が型検査に使うので、CI ではその前に実行する。
    // 自分の出力を入力として読むので入力から外し、ヒットしたときに型定義を復元するよう出力を指定する。
    run: {
      tasks: {
        "cf-types": {
          command: "cf workers types",
          cache: {
            input: [{ auto: true }, "!.cloudflare/**", "!node_modules/.mf/**"],
            output: [".cloudflare/**"],
            untrackedEnv: ["CF_SEND_TELEMETRY"],
          },
        },
      },
    },
    // テスト（mode が test）では Cloudflare のプラグインを読み込まず、Node でテストを動かす。
    // テストはインメモリの libSQL（Node のネイティブモジュール）を使うので、workerd では動かないため。
    plugins: mode === "test" ? [] : lazyPlugins(() => [cloudflare()]),
    // apps/website のビルド成果物を静的アセットとして取り込み、1 つの Worker で配信する。
    // 先に apps/website をビルドしておく必要がある（package.json の build、deploy、deploy:staging を参照）。
    publicDir: "../website/dist",
    server: {
      port: 8787,
      allowedHosts: devAllowedHosts.length > 0 ? devAllowedHosts : undefined,
    },
  };
});
