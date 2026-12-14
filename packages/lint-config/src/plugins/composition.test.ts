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

tester.run("composition/no-prop-driven-structure", plugin.rules["no-prop-driven-structure"], {
  valid: [
    // データの件数で「+N」を出すのは、設定ではないので数えない
    {
      filename: "Covers.tsx",
      code: "function Covers({ entries, label }) { return <span>{entries.length > 2 ? <b>+{entries.length - 2}</b> : null}{label}</span>; }",
    },
    // 分岐の中でその値を描くのは、データがあるかどうかの確認なので数えない
    {
      filename: "Message.tsx",
      code: "function Message({ error, song }) { return <div>{error ? <p>{error}</p> : null}{song && <Card song={song} />}</div>; }",
    },
    // 設定用の prop が 1 つだけなら報告しない
    {
      filename: "Header.tsx",
      code: "function Header({ compact }) { return <header>{compact ? null : <h1>見出し</h1>}</header>; }",
    },
    // 状態を注入する部品は検査しない
    {
      filename: "Drawer.tsx",
      code: "function DrawerRoot({ open, modal }) { return <div>{open ? <Panel /> : null}{modal && <Backdrop />}</div>; }",
    },
    // 描く部品が変わらない分岐（JSX を含まない）は数えない
    {
      filename: "Art.tsx",
      code: 'function Art({ dark, size }) { const color = dark ? "black" : "white"; const width = size === "large" ? 64 : 32; return <span style={{ color, width }} />; }',
    },
  ],
  invalid: [
    // スキルの Incorrect の例と同じ形：boolean の props で描く部品を切り替える
    {
      filename: "Composer.tsx",
      code: "function Composer({ isThread, isEditing, channelId }) { return <form>{isThread ? <AlsoSend id={channelId} /> : null}{isEditing ? <EditActions /> : <DefaultActions />}</form>; }",
      errors: [{ messageId: "propDrivenStructure" }],
    },
    // boolean を文字列に置き換えても同じ
    {
      filename: "Composer.tsx",
      code: 'const Composer = ({ mode, showEmojis }) => { if (mode === "edit") { return <EditActions />; } return <form>{showEmojis && <Emojis />}</form>; };',
      errors: [{ messageId: "propDrivenStructure" }],
    },
  ],
});
