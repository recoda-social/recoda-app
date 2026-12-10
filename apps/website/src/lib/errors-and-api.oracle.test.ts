/**
 * This oracle owns website API & TanStack Query error boundaries (`src/lib/api.ts`,
 * `src/lib/query.ts`) and playback error formatting (`src/songs/playback-errors.ts`).
 *
 * ```ts
 * readApi(request)             // -> parsed body | undefined (204) | ApiResponseError | ApiNetworkError
 * orThrow / toQueryFn / ...    // -> AppQueryError pass-through | UnhandledError wrapping
 * describePlaybackError(err)   // -> localized message for every PlaybackError tag | unknown message
 * ```
 */
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { UnhandledError } from "errore";
import { DetailedError } from "hono/client";
import type { PlaybackError } from "../songs/playback-errors";

const AUTHORITY =
  "apps/website/src/lib/api.ts; apps/website/src/lib/query.ts; apps/website/src/songs/playback-errors.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: handle non-JSON 304/case-insensitive headers in fetchApi, reject empty error strings in reasonOf, and verify query/playback error bridges.";

const L_API =
  "W1 readApi and fetchApi decode OK/204/JSON error responses, handle non-JSON proxy pages and non-error statuses (304) with BUSY, reject blank error strings with fallback reason, and map network errors to ApiNetworkError";
const L_QUERY =
  "W2 orThrow, toQueryFn, toMutationFn, fromMutateAsync, and errorOf preserve AppQueryError instances and wrap unknown/non-Error failures into UnhandledError";
const L_PLAYBACK =
  "W3 describePlaybackError maps every PlaybackError variant to its Japanese copy and falls back to error.message";

const badDetailed = (data: unknown, status = 400) =>
  new DetailedError("Bad Request", { statusCode: status, detail: { data } });

/** fetchApi が書き換えた本文 { error } から、error の文字列を取り出す。 */
function errorFieldOf(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
    ? body.error
    : undefined;
}

/**
 * describePlaybackError は、型の上では PlaybackError だけを受け取るが、実行時に届く素の Error にも
 * error.message で応える。その経路を確かめるため、素の Error を PlaybackError として通す述語。
 */
function passesAsPlaybackError(error: Error): error is PlaybackError {
  return error instanceof Error;
}

// =====================================================================
// Property 1: readApi / fetchApi / reasonOf
// =====================================================================

const API_CASES = ["okAndResponseErrors", "nonJsonProxyAndNetworkFaults"] as const;

oracleProperty({
  id: "website/api-error-boundary",
  owns: ["src/lib/api.ts"],
  law: {
    statement:
      "readApi returns parsed JSON on 200 and undefined on 204, turns non-OK JSON with non-blank error strings (including uppercase Content-Type headers) into ApiResponseError, falls back to '処理に失敗しました' on missing/blank/non-string errors, rewrites non-JSON failures including 304 into BUSY JSON without throwing, and wraps network throws into ApiNetworkError.",
    authority: AUTHORITY,
    limits: "Uses stubbed globalThis.fetch returning synthetic Response objects.",
  },
  histories: {
    enumerated: API_CASES.map((id) => ({ id })),
    states: [...API_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof API_CASES)[number] }, observe) => {
    const origFetch = globalThis.fetch;
    try {
      const { ApiNetworkError, ApiResponseError, client, fetchApi, readApi } =
        await import("./api");

      if (h.id === "okAndResponseErrors") {
        // 1) 200 JSON OK
        globalThis.fetch = async () => Response.json({ id: "post-1" }, { status: 200 });
        const okRes = await readApi(client.api.posts[":id"].$get({ param: { id: "post-1" } }));

        // 2) 204 No Content
        globalThis.fetch = async () => new Response(null, { status: 204 });
        const noContentRes = await readApi(
          client.api.posts[":id"].like.$delete({ param: { id: "post-1" } }),
        );

        // 3) Direct DetailedError rejections to readApi covering all reasonOf paths
        const realMsg = await readApi(Promise.reject(badDetailed({ error: "具体的なエラー" })));
        const blankEmpty = await readApi(Promise.reject(badDetailed({ error: "" })));
        const blankSpaces = await readApi(Promise.reject(badDetailed({ error: "   " })));
        const nonStringErr = await readApi(Promise.reject(badDetailed({ error: 123 })));
        const missingErrKey = await readApi(Promise.reject(badDetailed({ message: "other" })));
        const nullData = await readApi(Promise.reject(badDetailed(null)));
        const noDataField = await readApi(
          Promise.reject(
            new DetailedError("Bad Request", { statusCode: 400, detail: { raw: "x" } }),
          ),
        );
        const nullDetail = await readApi(
          Promise.reject(new DetailedError("Bad Request", { statusCode: 400, detail: null })),
        );

        observe("api", {
          ok:
            !(okRes instanceof Error) &&
            (okRes as { id?: string }).id === "post-1" &&
            noContentRes === undefined &&
            realMsg instanceof ApiResponseError &&
            realMsg.name === "ApiResponseError" &&
            realMsg.message === "具体的なエラー" &&
            realMsg.cause instanceof DetailedError &&
            blankEmpty instanceof ApiResponseError &&
            blankEmpty.message === "処理に失敗しました" &&
            blankSpaces instanceof ApiResponseError &&
            blankSpaces.message === "処理に失敗しました" &&
            nonStringErr instanceof ApiResponseError &&
            nonStringErr.message === "処理に失敗しました" &&
            missingErrKey instanceof ApiResponseError &&
            missingErrKey.message === "処理に失敗しました" &&
            nullData instanceof ApiResponseError &&
            nullData.message === "処理に失敗しました" &&
            noDataField instanceof ApiResponseError &&
            noDataField.message === "処理に失敗しました" &&
            nullDetail instanceof ApiResponseError &&
            nullDetail.message === "処理に失敗しました",
        });
        return;
      }

      // nonJsonProxyAndNetworkFaults
      // 1) 503 HTML Cloudflare error page -> BUSY ApiResponseError
      globalThis.fetch = async () =>
        new Response("<html>Error 1027</html>", {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "content-type": "text/html" },
        });
      const html503 = await readApi(client.api.posts[":id"].$get({ param: { id: "p1" } }));

      // 2) Uppercase APPLICATION/JSON keeps real { error } instead of overwriting with BUSY
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ error: "権限がありません" }), {
          status: 403,
          headers: { "Content-Type": "APPLICATION/JSON; charset=utf-8" },
        });
      const upperJson = await readApi(client.api.posts[":id"].$get({ param: { id: "p1" } }));

      // 3) 304 non-JSON must not crash Response.json with Invalid status code 304
      globalThis.fetch = async () =>
        new Response(null, {
          status: 304,
          headers: { "content-type": "text/plain" },
        });
      const notModified304 = await readApi(client.api.posts[":id"].$get({ param: { id: "p1" } }));

      // 3.5) fetchApi direct checks: absent content-type header + 400/599 inclusive bounds + statusText preservation
      globalThis.fetch = async () =>
        new Response(null, { status: 400, statusText: "Boundary Low" });
      const raw400 = await fetchApi("/boundary-low");
      const raw400Error = errorFieldOf(await raw400.json());

      globalThis.fetch = async () =>
        new Response(null, { status: 599, statusText: "Boundary High" });
      const raw599 = await fetchApi("/boundary-high");
      const raw599Error = errorFieldOf(await raw599.json());

      // 4) Fetch rejection -> ApiNetworkError
      const netBoom = new TypeError("Failed to fetch");
      globalThis.fetch = async () => {
        throw netBoom;
      };
      const netErr = await readApi(client.api.posts[":id"].$get({ param: { id: "p1" } }));

      observe("api", {
        ok:
          html503 instanceof ApiResponseError &&
          html503.name === "ApiResponseError" &&
          html503.message === "混雑しています。しばらく待ってから、もう一度試してください" &&
          upperJson instanceof ApiResponseError &&
          upperJson.message === "権限がありません" &&
          notModified304 instanceof ApiResponseError &&
          notModified304.message === "混雑しています。しばらく待ってから、もう一度試してください" &&
          raw400.status === 400 &&
          raw400.statusText === "Boundary Low" &&
          raw400Error === "混雑しています。しばらく待ってから、もう一度試してください" &&
          raw599.status === 599 &&
          raw599.statusText === "Boundary High" &&
          raw599Error === "混雑しています。しばらく待ってから、もう一度試してください" &&
          netErr instanceof ApiNetworkError &&
          netErr.name === "ApiNetworkError" &&
          netErr.message ===
            "サーバーと通信できませんでした。通信環境を確かめて、もう一度試してください" &&
          netErr.cause === netBoom,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      globalThis.fetch = origFetch;
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_API);
    }
    const obs = trace.find((o) => o.checkpoint === "api")?.value;
    if (!obs) {
      return violation("api", "missing api observation", L_API);
    }
    return differs("api", L_API, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "fetchApi crashes with ApiNetworkError on 304 non-JSON response",
      law: L_API,
      history: { enumerated: "nonJsonProxyAndNetworkFaults" },
      corrupt: () => [{ checkpoint: "api", value: { ok: false } }],
    },
    {
      name: "reasonOf surfaces blank error string instead of fallback message",
      law: L_API,
      history: { enumerated: "okAndResponseErrors" },
      corrupt: () => [{ checkpoint: "api", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 2: TanStack Query / Mutation errore boundary
// =====================================================================

const QUERY_CASES = ["orThrowAndQueryHooks", "fromMutateAndErrorOf"] as const;

oracleProperty({
  id: "website/query-errore-bridge",
  owns: ["src/lib/query.ts"],
  law: {
    statement:
      "orThrow, toQueryFn, and toMutationFn resolve non-Error results and rethrow AppQueryError instances intact while wrapping unknown errors into UnhandledError; fromMutateAsync and errorOf return resolved values / undefined on success and convert rejections to AppQueryError values.",
    authority: AUTHORITY,
    limits: "Uses headless TanStack QueryClient and MutationObserver.",
  },
  histories: {
    enumerated: QUERY_CASES.map((id) => ({ id })),
    states: [...QUERY_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof QUERY_CASES)[number] }, observe) => {
    try {
      const [
        { ApiNetworkError, ApiResponseError },
        { MusicKitRequestError, MusicKitSetupError },
        queryMod,
      ] = await Promise.all([import("./api"), import("./musickit-errors"), import("./query")]);
      const { orThrow, toQueryFn, toMutationFn, fromMutateAsync, errorOf } = queryMod;

      const netErr = new ApiNetworkError({ cause: new Error("net") });
      const resErr = new ApiResponseError({ reason: "bad" });
      const setupErr = new MusicKitSetupError({ cause: new Error("mk") });
      const reqErr = new MusicKitRequestError({ cause: new Error("req") });
      const unErr = new UnhandledError({ cause: "raw" });
      const allKnown = [netErr, resErr, setupErr, reqErr, unErr] as const;

      if (h.id === "orThrowAndQueryHooks") {
        const valOk = (await orThrow(Promise.resolve({ count: 7 })))?.count === 7;
        const unknownCause = new Error("unexpected");
        let unknownCaught: Error | null = null;
        try {
          await orThrow(Promise.resolve<unknown>(unknownCause));
        } catch (error) {
          unknownCaught = error instanceof Error ? error : null;
        }

        let knownIntact = true;
        for (const err of allKnown) {
          try {
            await orThrow(Promise.resolve(err));
            knownIntact = false;
          } catch (error) {
            if (error !== err) {
              knownIntact = false;
            }
          }
        }

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qVal = await qc.fetchQuery({
          queryKey: ["oracle-ok"],
          queryFn: toQueryFn(async () => "ok-value"),
        });
        let qCaught: Error | null = null;
        try {
          await qc.fetchQuery({
            queryKey: ["oracle-err"],
            queryFn: toQueryFn(async () => resErr),
          });
        } catch (error) {
          qCaught = error instanceof Error ? error : null;
        }

        const mutFn = toMutationFn(async (x: number) => (x > 0 ? x * 2 : netErr));
        const mObsOk = new MutationObserver(new QueryClient(), { mutationFn: mutFn });
        const mutVal = await mObsOk.mutate(3);
        const mObsErr = new MutationObserver(new QueryClient(), { mutationFn: mutFn });
        let mutCaught: Error | null = null;
        try {
          await mObsErr.mutate(-1);
        } catch (error) {
          mutCaught = error instanceof Error ? error : null;
        }

        observe("query", {
          ok:
            valOk &&
            knownIntact &&
            unknownCaught instanceof UnhandledError &&
            unknownCaught.cause === unknownCause &&
            qVal === "ok-value" &&
            qCaught === resErr &&
            mutVal === 6 &&
            mutCaught === netErr,
        });
        return;
      }

      // fromMutateAndErrorOf
      const mVal = await fromMutateAsync(Promise.resolve(42));
      const mKnown = await Promise.all(allKnown.map((err) => fromMutateAsync(Promise.reject(err))));
      const unknownErr = new TypeError("alien");
      const mUnknown = await fromMutateAsync(Promise.reject(unknownErr));
      const primitiveReason = "文字列";
      const mPrim = await fromMutateAsync(Promise.reject(primitiveReason));

      const eSuccess = await errorOf(Promise.resolve({ ok: true }));
      const eKnown = await Promise.all(allKnown.map((err) => errorOf(Promise.reject(err))));
      const eUnknown = await errorOf(Promise.reject(unknownErr));
      const primitiveReject = "str-rej";
      const ePrim = await errorOf(Promise.reject(primitiveReject));

      observe("query", {
        ok:
          mVal === 42 &&
          mKnown.every((res, i) => res === allKnown[i]) &&
          mUnknown instanceof UnhandledError &&
          mUnknown.cause === unknownErr &&
          mPrim instanceof UnhandledError &&
          mPrim.cause === "文字列" &&
          eSuccess === undefined &&
          eKnown.every((res, i) => res === allKnown[i]) &&
          eUnknown instanceof UnhandledError &&
          eUnknown.cause === unknownErr &&
          ePrim instanceof UnhandledError &&
          ePrim.cause === "str-rej",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_QUERY);
    }
    const obs = trace.find((o) => o.checkpoint === "query")?.value;
    if (!obs) {
      return violation("query", "missing query observation", L_QUERY);
    }
    return differs("query", L_QUERY, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "fromMutateAsync re-wraps known ApiResponseError in UnhandledError",
      law: L_QUERY,
      history: { enumerated: "fromMutateAndErrorOf" },
      corrupt: () => [{ checkpoint: "query", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 3: describePlaybackError
// =====================================================================

const PLAYBACK_CASES = ["allPlaybackVariants"] as const;

oracleProperty({
  id: "website/playback-error-messages",
  owns: ["src/songs/playback-errors.ts"],
  law: {
    statement:
      "describePlaybackError maps every known PlaybackError subclass to its Japanese UI copy and falls back to unknownError.message for unrecognized Error values.",
    authority: AUTHORITY,
    limits: "Direct assertion over all tagged classes in playback-errors.ts + musickit-errors.ts.",
  },
  histories: {
    enumerated: PLAYBACK_CASES.map((id) => ({ id })),
    states: [...PLAYBACK_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const [{ MusicKitSetupError }, playback] = await Promise.all([
        import("./musickit-errors"),
        import("../songs/playback-errors"),
      ]);
      const {
        PreviewUnavailableError,
        PreviewPlaybackError,
        AppleMusicAuthorizeError,
        AppleMusicUnauthorizeError,
        GestureRequiredError,
        FullPlaybackError,
        NotInCatalogError,
        describePlaybackError,
      } = playback;

      const overriddenSetup = new MusicKitSetupError();
      overriddenSetup.message = "raw setup error message";

      const plainError = new Error("custom fallback");
      if (!passesAsPlaybackError(plainError)) {
        throw new Error("unreachable");
      }

      const cases: Array<{ err: PlaybackError; ui: string; internalMsg: string }> = [
        {
          err: new PreviewUnavailableError({ songId: "s1" }),
          ui: "この曲には試聴がありません",
          internalMsg: "曲 s1 には試聴の URL がない",
        },
        {
          err: new PreviewPlaybackError(),
          ui: "試聴を再生できませんでした",
          internalMsg: "試聴の audio を再生できなかった",
        },
        {
          err: new AppleMusicAuthorizeError(),
          ui: "Apple Music と連携できませんでした",
          internalMsg: "MusicKit の authorize() が失敗した",
        },
        {
          err: new AppleMusicUnauthorizeError(),
          ui: "Apple Music の連携を解除できませんでした",
          internalMsg: "MusicKit の unauthorize() が失敗した",
        },
        {
          err: new GestureRequiredError(),
          ui: "再生ボタンを押してフル再生を開始してください",
          internalMsg: "ユーザー操作なしの再生をブラウザが拒んだ",
        },
        {
          err: new FullPlaybackError(),
          ui: "フル再生できませんでした。Apple Music の有料プランに加入しているかご確認ください",
          internalMsg: "MusicKit でフル再生できなかった",
        },
        {
          err: new NotInCatalogError({ songId: "s1" }),
          ui: "この曲は Apple Music でフル再生できませんでした",
          internalMsg: "曲 s1 は Apple Music のカタログで再生できない",
        },
        {
          err: new MusicKitSetupError(),
          ui: "Apple Music を使う準備ができませんでした",
          internalMsg: "Apple Music を使う準備ができませんでした",
        },
        {
          err: overriddenSetup,
          ui: "Apple Music を使う準備ができませんでした",
          internalMsg: "raw setup error message",
        },
        {
          err: plainError,
          ui: "custom fallback",
          internalMsg: "custom fallback",
        },
      ];

      observe("playback", {
        ok: cases.every(
          ({ err, ui, internalMsg }) =>
            describePlaybackError(err) === ui && err.message === internalMsg,
        ),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_PLAYBACK);
    }
    const obs = trace.find((o) => o.checkpoint === "playback")?.value;
    if (!obs) {
      return violation("playback", "missing playback observation", L_PLAYBACK);
    }
    return differs("playback", L_PLAYBACK, obs, owed) ?? pass;
  },
});
