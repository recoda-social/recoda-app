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

tester.run("errore/wrap-query-fn", plugin.rules["wrap-query-fn"], {
  valid: [
    { code: "queryOptions({ queryKey: ['a'], queryFn: toQueryFn(() => fetchPost(id)) });" },
    { code: "mutationOptions({ mutationFn: toMutationFn(createPost) });" },
    {
      code: "infiniteQueryOptions({ queryFn: ({ pageParam }) => orThrow(fetchPage(pageParam)) });",
    },
    // 別の名前のプロパティは見ない
    { code: "const options = { select: (data) => data.items };" },
  ],
  invalid: [
    {
      code: "queryOptions({ queryKey: ['a'], queryFn: () => fetchPost(id) });",
      errors: [{ messageId: "unwrapped" }],
    },
    { code: "useMutation({ mutationFn: createPost });", errors: [{ messageId: "unwrapped" }] },
  ],
});

tester.run("errore/wrap-api-call", plugin.rules["wrap-api-call"], {
  valid: [
    { code: "readApi(client.api.posts[':id'].$get({ param: { id } }));" },
    // 三項演算子の枝も、引数として扱う
    { code: "readApi(liked ? client.api.like.$put() : client.api.like.$delete());" },
    // client.api 以外の呼び出しは見ない
    { code: "client.other();" },
  ],
  invalid: [
    { code: "const res = await client.api.me.$get();", errors: [{ messageId: "unwrapped" }] },
    {
      code: "parseResponse(client.api.posts.$post({ json }));",
      errors: [{ messageId: "unwrapped" }],
    },
  ],
});

tester.run("errore/wrap-mutate-async", plugin.rules["wrap-mutate-async"], {
  valid: [
    { code: "const saved = await fromMutateAsync(mutation.mutateAsync(input));" },
    { code: "const failure = await errorOf(mutation.mutateAsync(input));" },
    // mutate は Promise を返さないので見ない
    { code: "mutation.mutate(input);" },
  ],
  invalid: [{ code: "await mutation.mutateAsync(input);", errors: [{ messageId: "unwrapped" }] }],
});
