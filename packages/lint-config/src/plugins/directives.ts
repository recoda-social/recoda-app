import { definePlugin, defineRule } from "vite-plus/lint/plugins";

// lint を黙らせるコメントのルール。console を使ってよい場所は、コメントではなく
// vite.config.ts の no-console の overrides で、ファイル単位に決める。

/** oxlint-disable / eslint-disable 系のコメントで、対象のルール名の並びを取り出す。 */
const DISABLE_DIRECTIVE = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?(?![\w-])([\s\S]*)$/;

/** ルール名を書かない disable は、すべてのルール（no-console も）を外す。 */
function disablesNoConsole(comment: string): boolean {
  const match = DISABLE_DIRECTIVE.exec(comment);
  if (!match) {
    return false;
  }
  const [rules = ""] = (match[1] ?? "").split("--");
  return rules.trim() === "" || /(?:^|[\s,/])no-console(?![\w-])/.test(rules);
}

const noConsoleDisable = defineRule({
  meta: {
    type: "problem",
    docs: { description: "no-console を disable コメントで外さない" },
    messages: {
      disabled:
        "no-console を disable コメントで外さない（ルール名のない disable も同じ）。ログは各アプリの lib/log.ts の関数で出す。",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (disablesNoConsole(comment.value)) {
            context.report({ loc: comment.loc, messageId: "disabled" });
          }
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "directives" },
  rules: { "no-console-disable": noConsoleDisable },
});
