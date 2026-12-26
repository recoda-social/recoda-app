import type { MutationFunction, QueryFunction, QueryFunctionContext } from "@tanstack/react-query";
import { isOk, UnhandledError } from "errore";
import { ApiNetworkError, ApiResponseError } from "./api.ts";
import { MusicKitRequestError, MusicKitSetupError } from "./musickit-errors.ts";

// TanStack Query との境目で、Error | T の値と例外を変換する。
// TanStack Query は、queryFn・mutationFn が例外を投げたときにだけ失敗の状態（isError・error・onError）にする。
// そのため、このファイルでだけ Error を投げる（docs/adr/0009-errors-as-values-with-errore.md）。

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

type CheckedPromise<Result> = Promise<Result> &
  ([Extract<Result, Error>] extends [AppQueryError]
    ? unknown
    : { "返す Error を app-core/query.ts の AppQueryError に足す": never });

async function throwIfError<Result>(promise: Promise<Result>): Promise<Exclude<Result, Error>> {
  const result = await promise;
  if (isOk(result)) {
    return result;
  }
  throw toError(result);
}

export function orThrow<Result>(promise: CheckedPromise<Result>): Promise<Exclude<Result, Error>> {
  return throwIfError(promise);
}

/**
 * fetch は TanStack Query の context を受け取る。signal を読んだクエリだけが、中断の対象になる
 * （context をそのまま渡し、ここでは signal を読まない）。
 */
export function toQueryFn<Result>(
  fetch: (context: QueryFunctionContext) => CheckedPromise<Result>,
): QueryFunction<Exclude<Result, Error>> {
  return (context) => throwIfError(fetch(context));
}

export function toMutationFn<Input, Result>(
  fn: (input: Input) => CheckedPromise<Result>,
): MutationFunction<Exclude<Result, Error>, Input> {
  return (input) => throwIfError(fn(input));
}

export function fromMutateAsync<T>(promise: Promise<T>): Promise<AppQueryError | T> {
  return promise.catch(toError);
}

export function errorOf(promise: Promise<unknown>): Promise<AppQueryError | undefined> {
  return promise.then(() => undefined, toError);
}
