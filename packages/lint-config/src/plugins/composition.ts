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

type Range = { start: number; end: number };

const contains = (outer: Range, inner: Range) =>
  outer.start <= inner.start && inner.end <= outer.end;

/** 状態を注入する部品（名前が Provider か Root で終わる）は、props で振る舞いを決めるのが役目なので検査しない。 */
const isInjectionPoint = (name: string) => /(Provider|Root)$/.test(name);

type Component = Range & { name: string; node: ESTree.Node; props: Set<string> };

/** 分岐。test の値によって、branches のどれを描くかが変わる。 */
type Branch = { test: ESTree.Node; branches: Array<Range> };

/** 分割代入で受け取った props の、関数の中での名前を集める。children は構成のための prop なので除く。 */
function collectPropNames(param: ESTree.Node | undefined): Set<string> {
  const names = new Set<string>();
  if (param?.type !== "ObjectPattern") {
    return names;
  }
  for (const property of param.properties) {
    if (property.type !== "Property") {
      continue;
    }
    const value =
      property.value.type === "AssignmentPattern" ? property.value.left : property.value;
    if (value.type === "Identifier" && value.name !== "children") {
      names.add(value.name);
    }
  }
  return names;
}

/** 関数の名前。function X() と const X = () => の両方を扱う。 */
function componentName(node: ESTree.Node): string | null {
  if (node.type === "FunctionDeclaration" && node.id) {
    return node.id.name;
  }
  if (
    (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression") &&
    node.parent.type === "VariableDeclarator" &&
    node.parent.id.type === "Identifier"
  ) {
    return node.parent.id.name;
  }
  return null;
}

/** 固定値（文字列・数値・真偽値）か。null と undefined との比較は、データがあるかどうかの確認なので含めない。 */
function isFixedLiteral(node: ESTree.Node): boolean {
  return (
    node.type === "Literal" &&
    (typeof node.value === "string" ||
      typeof node.value === "number" ||
      typeof node.value === "boolean")
  );
}

const noPropDrivenStructure = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "設定用の props で描く部品を切り替えるコンポーネントを禁じる（avoid-boolean-props、explicit-variants）。",
    },
    messages: {
      propDrivenStructure:
        "{{name}} は props（{{props}}）で描く部品を切り替えている。props で構成を選ばず、変種のコンポーネントに分けるか、compound の部品を組み合わせる形にする。",
    },
  },
  create(context) {
    if (!context.filename.endsWith(".tsx")) {
      return {};
    }
    const components: Array<Component> = [];
    const branches: Array<Branch> = [];
    const jsxRanges: Array<Range> = [];
    const identifiers: Array<Range & { name: string }> = [];

    const onFunction = (node: ESTree.Node) => {
      if (
        node.type !== "FunctionDeclaration" &&
        node.type !== "FunctionExpression" &&
        node.type !== "ArrowFunctionExpression"
      ) {
        return;
      }
      const name = componentName(node);
      if (!name || !isPascalCase(name) || isInjectionPoint(name)) {
        return;
      }
      const props = collectPropNames(node.params[0]);
      if (props.size > 0) {
        components.push({ name, node, props, start: node.start, end: node.end });
      }
    };

    /** test が、props そのもの（isThread、!isThread）か、props と固定値の比較（mode === "edit"）なら、その prop の名前を返す。 */
    const structuralProps = (
      test: ESTree.Node,
      props: Set<string>,
      guarded: Array<Range>,
    ): Array<string> => {
      if (test.type === "UnaryExpression" && test.operator === "!") {
        return structuralProps(test.argument, props, guarded);
      }
      if (test.type === "LogicalExpression") {
        return [
          ...structuralProps(test.left, props, guarded),
          ...structuralProps(test.right, props, guarded),
        ];
      }
      if (test.type === "Identifier" && props.has(test.name)) {
        // error ? <p>{error}</p> : null のように、分岐の中でその値を描くなら、データがあるかどうかの確認なので数えない。
        const usedInside = identifiers.some(
          (identifier) =>
            identifier.name === test.name && guarded.some((range) => contains(range, identifier)),
        );
        return usedInside ? [] : [test.name];
      }
      if (test.type === "BinaryExpression" && ["===", "!==", "==", "!="].includes(test.operator)) {
        const [prop, other] =
          test.left.type === "Identifier" ? [test.left, test.right] : [test.right, test.left];
        if (prop.type === "Identifier" && props.has(prop.name) && isFixedLiteral(other)) {
          return [prop.name];
        }
      }
      return [];
    };

    return {
      FunctionDeclaration: onFunction,
      FunctionExpression: onFunction,
      ArrowFunctionExpression: onFunction,
      JSXElement(node) {
        jsxRanges.push({ start: node.start, end: node.end });
      },
      JSXFragment(node) {
        jsxRanges.push({ start: node.start, end: node.end });
      },
      Identifier(node) {
        identifiers.push({ name: node.name, start: node.start, end: node.end });
      },
      ConditionalExpression(node) {
        branches.push({
          test: node.test,
          branches: [node.consequent, node.alternate],
        });
      },
      LogicalExpression(node) {
        branches.push({ test: node.left, branches: [node.right] });
      },
      IfStatement(node) {
        const guarded: Array<Range> = [node.consequent];
        if (node.alternate) {
          guarded.push(node.alternate);
        }
        branches.push({ test: node.test, branches: guarded });
      },
      SwitchStatement(node) {
        branches.push({ test: node.discriminant, branches: node.cases });
      },
      "Program:exit"() {
        for (const component of components) {
          // 入れ子の関数の分岐は、いちばん内側のコンポーネントに数える。
          const inner = components.filter(
            (other) => other !== component && contains(component, other),
          );
          const found = new Set<string>();
          for (const branch of branches) {
            if (
              !contains(component, branch.test) ||
              inner.some((other) => contains(other, branch.test))
            ) {
              continue;
            }
            const guarded = branch.branches.filter((range) =>
              jsxRanges.some((jsx) => contains(range, jsx)),
            );
            if (guarded.length === 0) {
              continue;
            }
            for (const name of structuralProps(branch.test, component.props, guarded)) {
              found.add(name);
            }
          }
          if (found.size >= 2) {
            context.report({
              node: component.node,
              messageId: "propDrivenStructure",
              data: { name: component.name, props: [...found].join("、") },
            });
          }
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "composition" },
  rules: {
    "require-define-compound": requireDefineCompound,
    "no-prop-driven-structure": noPropDrivenStructure,
  },
});
