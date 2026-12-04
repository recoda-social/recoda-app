import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "./composition.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const rule = plugin.rules["require-define-compound"];

tester.run("composition/require-define-compound", rule, {
  valid: [
    // defineCompound で包んだ名前空間
    { filename: "Chat.tsx", code: "const Chat = defineCompound({ Form, Input });" },
    // パーツが 1 つだけのものは名前空間ではない
    { filename: "Chat.tsx", code: "const Chat = { Form };" },
    // コンポーネント以外の値を含むオブジェクト
    { filename: "Chat.tsx", code: 'const Config = { Form, label: "送信" };' },
    // 定数（すべて大文字）の集まり
    { filename: "icons.tsx", code: "const ICONS = { CLOSE, ARROW };" },
    // .ts のファイルは対象外
    { filename: "chat.ts", code: "const Chat = { Form, Input };" },
  ],
  invalid: [
    {
      filename: "Chat.tsx",
      code: "export const Chat = { Form, Input };",
      errors: [{ messageId: "useDefineCompound" }],
    },
    {
      filename: "Drawer.tsx",
      code: "const Drawer = { Root, Trigger: DrawerPrimitive.Trigger };",
      errors: [{ messageId: "useDefineCompound" }],
    },
    {
      filename: "Chat.tsx",
      code: "Object.assign(Chat, { Form, Input });",
      errors: [{ messageId: "useDefineCompound" }],
    },
  ],
});
