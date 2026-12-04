import { definePlugin, defineRule } from "vite-plus/lint/plugins";

// errore の方式（想定される失敗を Error | T の値として返す）を守らせるルール。
// 例外として残してよい場所は、vite.config.ts の overrides でこのルールを外す（docs/adr/0009-errors-as-values-with-errore.md）。

const noExceptions = defineRule({
  meta: {
    type: "problem",
    docs: { description: "throw と try を使わず、失敗を Error | T の値として返す" },
    messages: {
      throw:
        "throw を使わない。失敗は createTaggedError で定義した Error を return する（errore の方式）。",
      try: "try を使わない。例外を投げる呼び出しは .catch((e) => new XxxError({ cause: e })) か errore の tryFn で値に変える。",
    },
    schema: [],
  },
  create(context) {
    return {
      ThrowStatement(node) {
        context.report({ node, messageId: "throw" });
      },
      TryStatement(node) {
        context.report({ node, messageId: "try" });
      },
    };
  },
});

export default definePlugin({
  meta: { name: "errore" },
  rules: { "no-exceptions": noExceptions },
});
