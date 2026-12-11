import { queryOptions } from "@tanstack/react-query";
import { DetailedError } from "hono/client";
import type { InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { toQueryFn } from "#/lib/query";

export type Me = InferResponseType<typeof client.api.me.$get, 200>;

export const meQuery = queryOptions({
  queryKey: ["me"],
  // 未認証 (401) のときだけ null（未ログイン）として扱う。500 や通信失敗はエラーとして伝える。
  queryFn: toQueryFn(async () => {
    const me = await readApi(client.api.me.$get());
    if (me instanceof Error && me.cause instanceof DetailedError && me.cause.statusCode === 401) {
      return null;
    }
    return me;
  }),
});
