import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { ESTree } from "vite-plus/lint/plugins";

// errore の方式（想定される失敗を Error | T の値として返す）を守らせるルール。
// 例外として残してよい場所は、src/index.ts の reactAppOverrides でこのルールを外す（docs/adr/0009-errors-as-values-with-errore.md）。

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

/** 名前を呼び出す CallExpression か。 */
function isCallOf(node: ESTree.Node | null | undefined, names: ReadonlyArray<string>): boolean {
  return (
    node?.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    names.includes(node.callee.name)
  );
}

/**
 * node が、names のどれかの呼び出しの引数か。
 * 三項演算子や && の枝に置いた値（readApi(liked ? a() : b()) など）も、引数として扱う。
 */
function isArgumentOf(node: ESTree.Node, names: ReadonlyArray<string>): boolean {
  let child: ESTree.Node = node;
  let parent = node.parent;
  while (parent?.type === "ConditionalExpression" || parent?.type === "LogicalExpression") {
    child = parent;
    parent = parent.parent;
  }
  return (
    parent?.type === "CallExpression" &&
    isCallOf(parent, names) &&
    parent.arguments.some((argument) => argument === child)
  );
}

/** プロパティの名前（計算しないキー）。 */
function propertyName(property: ESTree.Node): string | null {
  if (property.type !== "Property" || property.computed) {
    return null;
  }
  return property.key.type === "Identifier" ? property.key.name : null;
}

const wrapQueryFn = defineRule({
  meta: {
    type: "problem",
    docs: { description: "queryFn・mutationFn を lib/query.ts の補助関数で包む" },
    messages: {
      unwrapped:
        "{{name}} は toQueryFn・toMutationFn で包むか、orThrow(...) を返す関数にする。包まないと、関数が返した Error を TanStack Query が成功のデータとして扱う。",
    },
    schema: [],
  },
  create(context) {
    return {
      Property(node) {
        const name = propertyName(node);
        if (name !== "queryFn" && name !== "mutationFn") {
          return;
        }
        const { value } = node;
        if (isCallOf(value, ["toQueryFn", "toMutationFn"])) {
          return;
        }
        if (
          (value.type === "ArrowFunctionExpression" || value.type === "FunctionExpression") &&
          value.body !== null &&
          value.body.type !== "BlockStatement" &&
          isCallOf(value.body, ["orThrow"])
        ) {
          return;
        }
        context.report({ node: value, messageId: "unwrapped", data: { name } });
      },
    };
  },
});

/** 呼び出しの callee が client.api から始まるか（client.api.posts[":id"].$get など）。 */
function isApiClientCall(node: ESTree.CallExpression): boolean {
  let current: ESTree.Node = node.callee;
  let second: ESTree.Node | null = null;
  while (current.type === "MemberExpression") {
    second = current;
    current = current.object;
  }
  return (
    current.type === "Identifier" &&
    current.name === "client" &&
    second?.type === "MemberExpression" &&
    !second.computed &&
    second.property.type === "Identifier" &&
    second.property.name === "api"
  );
}

const wrapApiCall = defineRule({
  meta: {
    type: "problem",
    docs: { description: "hono client の呼び出しを readApi で包む" },
    messages: {
      unwrapped:
        "client.api の呼び出しは readApi(...) の引数にする。包まないと、通信の失敗が拒否された Promise のまま漏れ、API の失敗の応答も値として扱われない。",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (isApiClientCall(node) && !isArgumentOf(node, ["readApi"])) {
          context.report({ node, messageId: "unwrapped" });
        }
      },
    };
  },
});

const wrapMutateAsync = defineRule({
  meta: {
    type: "problem",
    docs: { description: "mutateAsync の結果を Error の値に戻す" },
    messages: {
      unwrapped:
        "mutateAsync(...) は fromMutateAsync(...) か errorOf(...) の引数にする。包まないと、失敗が例外のまま呼び出し側に漏れる。",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.type === "Identifier" &&
          callee.property.name === "mutateAsync" &&
          !isArgumentOf(node, ["fromMutateAsync", "errorOf"])
        ) {
          context.report({ node, messageId: "unwrapped" });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "errore" },
  rules: {
    "no-exceptions": noExceptions,
    "wrap-query-fn": wrapQueryFn,
    "wrap-api-call": wrapApiCall,
    "wrap-mutate-async": wrapMutateAsync,
  },
});
