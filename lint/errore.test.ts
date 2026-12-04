import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "./errore.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();

tester.run("errore/no-exceptions", plugin.rules["no-exceptions"], {
  valid: [
    // 失敗を値として返す
    {
      code: "async function f() { const res = await fetch(url).catch((e) => new NetworkError({ cause: e })); if (res instanceof Error) return res; return res; }",
    },
    // 同期の呼び出しは tryFn で値に変える
    { code: "const parsed = tryFn(() => JSON.parse(text));" },
  ],
  invalid: [
    { code: "function f() { throw new Error('失敗'); }", errors: [{ messageId: "throw" }] },
    { code: "try { run(); } catch { }", errors: [{ messageId: "try" }] },
  ],
});
