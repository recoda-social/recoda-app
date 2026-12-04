import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ApiResponseError, client, readApi } from "#/lib/api";
import { toQueryFn } from "#/lib/query";

export type Me = InferResponseType<typeof client.api.me.$get, 200>;

export const meQuery = queryOptions({
  queryKey: ["me"],
  // ログインしていないとき、API は失敗の応答を返す。そのときは null（未ログイン）にする。
  queryFn: toQueryFn(async () => {
    const me = await readApi(client.api.me.$get());
    return me instanceof ApiResponseError ? null : me;
  }),
});
