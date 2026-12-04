import type { MutationFunction, QueryFunction } from "@tanstack/react-query";
import { isOk, UnhandledError } from "errore";

// TanStack Query との境目で、Error | T の値と例外を変換する。
// TanStack Query は、queryFn・mutationFn が例外を投げたときにだけ失敗の状態（isError・error・onError）にする。
// そのため、このファイルでだけ Error を投げる（docs/adr/0009-errors-as-values-with-errore.md）。

/** 投げられた値を Error にする。Error 以外（文字列など）は errore の UnhandledError に包む。 */
function toError(value: unknown): Error {
  return value instanceof Error ? value : new UnhandledError({ cause: value });
}

/**
 * Error | T を返す Promise を待ち、Error なら投げ、値ならそのまま返す。
 * Promise の拒否で失敗を表すライブラリ（TanStack Query の queryFn、ui-sdk の Close part の action）に渡すときに使う。
 */
export async function orThrow<Result>(promise: Promise<Result>): Promise<Exclude<Result, Error>> {
  const result = await promise;
  if (isOk(result)) {
    return result;
  }
  throw toError(result);
}

/**
 * Error | T を返す取得の関数を、queryFn に渡せる形（失敗なら例外を投げる関数）にする。
 * pageParam などの引数が要る queryFn では、orThrow を直接使う。
 *
 * @example
 * queryOptions({ queryKey: ["posts", id], queryFn: toQueryFn(() => fetchPost(id)) })
 */
export function toQueryFn<Result>(
  fetch: () => Promise<Result>,
): QueryFunction<Exclude<Result, Error>> {
  return () => orThrow(fetch());
}

/**
 * Error | T を返す更新の関数を、mutationFn に渡せる形にする。
 * useMutation の中で直接呼ぶと型を推論できないので、lib の mutationOptions で使う。
 *
 * @example
 * export const createPostMutation = mutationOptions({ mutationFn: toMutationFn(createPost) });
 */
export function toMutationFn<Input, Result>(
  fn: (input: Input) => Promise<Result>,
): MutationFunction<Exclude<Result, Error>, Input> {
  return (input) => orThrow(fn(input));
}

/**
 * mutation.mutateAsync() が投げる例外を、Error の値に戻す。
 *
 * @example
 * const saved = await fromMutateAsync(saveMutation.mutateAsync(input));
 * if (saved instanceof Error) return saved;
 */
export function fromMutateAsync<T>(promise: Promise<T>): Promise<Error | T> {
  return promise.catch(toError);
}

/**
 * mutation.mutateAsync() を待ち、失敗なら Error を、成功なら undefined を返す。
 * 結果の値が要らず、成功したかどうかだけを呼び出し側に返すときに使う。
 */
export async function errorOf(promise: Promise<unknown>): Promise<Error | undefined> {
  const result = await fromMutateAsync(promise);
  return result instanceof Error ? result : undefined;
}
