import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "./directives.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();

tester.run("directives/no-console-disable", plugin.rules["no-console-disable"], {
  valid: [
    { code: "// oxlint-disable-next-line import/no-namespace\nrun();" },
    { code: "// no-console は vite.config.ts で決める\nrun();" },
    { code: "// oxlint-disable-next-line import/no-namespace -- no-console とは無関係\nrun();" },
  ],
  invalid: [
    {
      code: "// oxlint-disable-next-line no-console\nrun();",
      errors: [{ messageId: "disabled" }],
    },
    {
      code: "run(); // eslint-disable-line eslint/no-console",
      errors: [{ messageId: "disabled" }],
    },
    {
      code: "/* oxlint-disable import/no-namespace, no-console */\nrun();",
      errors: [{ messageId: "disabled" }],
    },
    { code: "// oxlint-disable-next-line\nrun();", errors: [{ messageId: "disabled" }] },
  ],
});
