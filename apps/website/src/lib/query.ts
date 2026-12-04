import type { MutationFunction, QueryFunction } from "@tanstack/react-query";
import { isOk, UnhandledError } from "errore";
import { ApiNetworkError, ApiResponseError } from "#/lib/api";
import { MusicKitRequestError, MusicKitSetupError } from "#/lib/musickit-errors";

// TanStack Query との境目で、Error | T の値と例外を変換する。
// TanStack Query は、queryFn・mutationFn が例外を投げたときにだけ失敗の状態（isError・error・onError）にする。
// そのため、このファイルでだけ Error を投げる（docs/adr/0009-errors-as-values-with-errore.md）。

/**
 * TanStack Query の query.error・mutation.error になりうる Error。
 * queryFn・mutationFn は toQueryFn・toMutationFn・orThrow を通すので、これ以外は UnhandledError に包まれる。
 * 新しい種類の失敗を queryFn から返すときは、ここに足す（足さないと toQueryFn などの引数が型エラーになる）。
 */
export type AppQueryError =
  | ApiNetworkError
  | ApiResponseError
  | MusicKitSetupError
  | MusicKitRequestError
  | UnhandledError;

declare module "@tanstack/react-query" {
  interface Register {
    defaultError: AppQueryError;
  }
}

/** 投げられた値を AppQueryError にする。知らない失敗（文字列や想定外の Error）は UnhandledError に包む。 */
function toError(value: unknown): AppQueryError {
  if (
    value instanceof ApiNetworkError ||
    value instanceof ApiResponseError ||
    value instanceof MusicKitSetupError ||
    value instanceof MusicKitRequestError ||
    value instanceof UnhandledError
  ) {
    return value;
  }
  return new UnhandledError({ cause: value });
}

/**
 * Result に含まれる Error が AppQueryError に収まっていなければ、満たせない型にして型エラーにする。
 * 型エラーの文に、直し方（AppQueryError に足す）が出る。
 */
type CheckedPromise<Result> = Promise<Result> &
  ([Extract<Result, Error>] extends [AppQueryError]
    ? unknown
    : { "返す Error を lib/query.ts の AppQueryError に足す": never });

async function throwIfError<Result>(promise: Promise<Result>): Promise<Exclude<Result, Error>> {
  const result = await promise;
  if (isOk(result)) {
    return result;
  }
  throw toError(result);
}

/**
 * Error | T を返す Promise を待ち、Error なら投げ、値ならそのまま返す。
 * Promise の拒否で失敗を表すライブラリ（TanStack Query の queryFn、ui-sdk の Close part の action）に渡すときに使う。
 */
export function orThrow<Result>(promise: CheckedPromise<Result>): Promise<Exclude<Result, Error>> {
  return throwIfError(promise);
}

/**
 * Error | T を返す取得の関数を、queryFn に渡せる形（失敗なら例外を投げる関数）にする。
 * pageParam などの引数が要る queryFn では、orThrow を直接使う。
 *
 * @example
 * queryOptions({ queryKey: ["posts", id], queryFn: toQueryFn(() => fetchPost(id)) })
 */
export function toQueryFn<Result>(
  fetch: () => CheckedPromise<Result>,
): QueryFunction<Exclude<Result, Error>> {
  return () => throwIfError(fetch());
}

/**
 * Error | T を返す更新の関数を、mutationFn に渡せる形にする。
 * useMutation の中で直接呼ぶと型を推論できないので、lib の mutationOptions で使う。
 *
 * @example
 * export const createPostMutation = mutationOptions({ mutationFn: toMutationFn(createPost) });
 */
export function toMutationFn<Input, Result>(
  fn: (input: Input) => CheckedPromise<Result>,
): MutationFunction<Exclude<Result, Error>, Input> {
  return (input) => throwIfError(fn(input));
}

/**
 * mutation.mutateAsync() が投げる例外を、Error の値に戻す。
 *
 * @example
 * const saved = await fromMutateAsync(saveMutation.mutateAsync(input));
 * if (saved instanceof Error) return saved;
 */
export function fromMutateAsync<T>(promise: Promise<T>): Promise<AppQueryError | T> {
  return promise.catch(toError);
}

/**
 * mutation.mutateAsync() を待ち、失敗なら Error を、成功なら undefined を返す。
 * 結果の値が要らず、成功したかどうかだけを呼び出し側に返すときに使う。
 */
export function errorOf(promise: Promise<unknown>): Promise<AppQueryError | undefined> {
  return promise.then(() => undefined, toError);
}
