import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vite-plus/test";
import { UnhandledError } from "errore";
import { ApiResponseError } from "./api";
import { fromMutateAsync, orThrow, toMutationFn, toQueryFn } from "./query";

/** AppQueryError に含まれる Error を、テストの失敗に使う。 */
class SampleError extends ApiResponseError {}

class UnregisteredError extends Error {}

const fetchUnregistered = async (): Promise<UnregisteredError | number> => 1;

describe("orThrow", () => {
  it("値なら、その値で解決する", async () => {
    await expect(orThrow(Promise.resolve(1))).resolves.toBe(1);
  });

  it("Error なら、その Error で失敗する", async () => {
    const error = new SampleError({ reason: "失敗" });
    const result: Promise<SampleError | number> = Promise.resolve(error);
    await expect(orThrow(result)).rejects.toBe(error);
  });
});

describe("toQueryFn", () => {
  it("TanStack Query の取得で、値なら data になる", async () => {
    const client = new QueryClient();
    const data = await client.query({
      queryKey: ["sample"],
      queryFn: toQueryFn(async () => ({ id: "a" })),
    });
    expect(data).toEqual({ id: "a" });
  });

  it("TanStack Query の取得で、Error なら失敗する", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const error = new SampleError({ reason: "失敗" });
    const fetching = client.query({
      queryKey: ["sample"],
      queryFn: toQueryFn(async (): Promise<SampleError | number> => error),
    });
    await expect(fetching).rejects.toBe(error);
  });
});

describe("toMutationFn", () => {
  const mutationFn = toMutationFn(async (id: string): Promise<SampleError | string> =>
    id === "ok" ? id : new SampleError({ reason: id }),
  );

  it("TanStack Query の更新で、引数を受け取り、値なら成功する", async () => {
    const observer = new MutationObserver(new QueryClient(), { mutationFn });
    await expect(observer.mutate("ok")).resolves.toBe("ok");
  });

  it("TanStack Query の更新で、Error なら失敗する", async () => {
    const observer = new MutationObserver(new QueryClient(), { mutationFn });
    await expect(observer.mutate("ng")).rejects.toBeInstanceOf(SampleError);
  });
});

describe("fromMutateAsync", () => {
  it("成功したら値を返す", async () => {
    await expect(fromMutateAsync(Promise.resolve(1))).resolves.toBe(1);
  });

  it("Error で失敗したら、その Error を返す", async () => {
    const error = new SampleError({ reason: "失敗" });
    await expect(fromMutateAsync(Promise.reject(error))).resolves.toBe(error);
  });

  it("Error 以外で失敗したら、UnhandledError に包んで返す", async () => {
    // Error 以外で失敗する Promise を、わざと作る。
    // oxlint-disable-next-line prefer-promise-reject-errors
    const result = await fromMutateAsync(Promise.reject("文字列"));
    expect(result).toBeInstanceOf(UnhandledError);
  });
});

describe("AppQueryError", () => {
  it("AppQueryError にない Error を返す関数は、queryFn にできない", () => {
    // @ts-expect-error UnregisteredError は AppQueryError にないので、足すまで型エラーになる
    const queryFn = toQueryFn(fetchUnregistered);
    expect(queryFn).toBeTypeOf("function");
  });
});
