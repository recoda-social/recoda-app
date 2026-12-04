import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { ESTree } from "vite-plus/lint/plugins";

// vercel-composition-patterns を守らせる、構文だけを見るルール。
// oxlint の JS プラグインには型情報が渡されないので、型に関わる契約は #/lib/compound の型で守らせ、
// このプラグインはその補助関数を迂回させないことを受け持つ。

/** PascalCase の名前か。ICONS のような定数を除くため、小文字を 1 文字以上含むことを求める。 */
const isPascalCase = (name: string) => /^[A-Z][A-Za-z0-9]*$/.test(name) && /[a-z]/.test(name);

/** パーツの値が、コンポーネント（PascalCase の識別子か X.Y）か。 */
function isComponentReference(value: ESTree.Node): boolean {
  if (value.type === "Identifier") {
    return isPascalCase(value.name);
  }
  if (value.type === "MemberExpression" && !value.computed) {
    return value.property.type === "Identifier" && isPascalCase(value.property.name);
  }
  return false;
}

/** オブジェクトリテラルの値が、2 つ以上あり、すべてコンポーネントか。 */
function isComponentNamespace(node: ESTree.Node | null | undefined): boolean {
  if (node?.type !== "ObjectExpression" || node.properties.length < 2) {
    return false;
  }
  return node.properties.every(
    (property) =>
      property.type === "Property" && !property.computed && isComponentReference(property.value),
  );
}

const requireDefineCompound = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "コンポーネントをまとめる名前空間を、#/lib/compound の defineCompound か defineVariants で作らせる。",
    },
    messages: {
      useDefineCompound:
        "コンポーネントをまとめる名前空間 {{name}} は、#/lib/compound で作る。context を共有するパーツなら defineCompound、同じものの変種なら defineVariants を使う。props の契約を型で検査するため。",
    },
  },
  create(context) {
    if (!context.filename.endsWith(".tsx")) {
      return {};
    }
    return {
      // const Chat = { Form, Input };
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier" || !isPascalCase(node.id.name)) {
          return;
        }
        if (isComponentNamespace(node.init)) {
          context.report({ node, messageId: "useDefineCompound", data: { name: node.id.name } });
        }
      },
      // Object.assign(Chat, { Form, Input })
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "Object" ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "assign"
        ) {
          return;
        }
        const [target, parts] = node.arguments;
        if (
          target?.type === "Identifier" &&
          isPascalCase(target.name) &&
          isComponentNamespace(parts)
        ) {
          context.report({ node, messageId: "useDefineCompound", data: { name: target.name } });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "composition" },
  rules: { "require-define-compound": requireDefineCompound },
});
