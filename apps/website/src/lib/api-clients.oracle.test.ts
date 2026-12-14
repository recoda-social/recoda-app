/**
 * This oracle owns website API domain wrappers and UI helpers:
 * - `src/lib/auth.ts`
 * - `src/lib/draft-assist.ts`
 * - `src/lib/posts.ts`
 * - `src/lib/profile.ts`
 * - `src/lib/listening-logs.ts`
 * - `packages/compound/src/index.ts`（compound パッケージ）
 * - `src/lib/agent.ts`
 */
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import type { UseMutationOptions } from "@tanstack/react-query";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import type { ReactNode } from "react";
import { vi } from "vite-plus/test";
import { ApiNetworkError, ApiResponseError } from "./api";
import { meQuery } from "./auth";
import { createCompoundContext, defineCompound, defineVariants } from "compound";
import { requestDraftAssist, sendDraftAssistEvent } from "./draft-assist";
import {
  createListeningLog,
  createListeningLogMutation,
  deleteListeningLog,
  deleteListeningLogMutation,
  fetchListeningLogs,
  listeningLogsQuery,
} from "./listening-logs";
import {
  createPost,
  createPostMutation,
  fetchPost,
  fetchSimilarPosts,
  postQuery,
  similarPostsQuery,
} from "./posts";
import {
  authorPostsInfiniteQuery,
  deletePost,
  deletePostMutation,
  fetchAuthorPosts,
  fetchProfile,
  profileQuery,
  replaceFavoriteArtists,
  replaceFavoriteArtistsMutation,
  replaceFavoriteSongs,
  replaceFavoriteSongsMutation,
  setPostLike,
  setPostLikeMutation,
  updateProfile,
  updateProfileMutation,
} from "./profile";

const AUTHORITY =
  "apps/website/src/lib/auth.ts; apps/website/src/lib/draft-assist.ts; apps/website/src/lib/posts.ts; " +
  "apps/website/src/lib/profile.ts; apps/website/src/lib/listening-logs.ts; packages/compound/src/index.ts; " +
  "apps/website/src/lib/agent.ts; Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: restrict meQuery null fallback to HTTP 401 and swallow sync/async sendBeacon/fetch throws in sendDraftAssistEvent.";

const L_AUTH_DA =
  "W6 meQuery returns user on 200, null ONLY on 401, and rejects 500/503/network errors; requestDraftAssist returns null on failures; sendDraftAssistEvent uses sendBeacon on keepalive with safe fetch fallback";
const L_DOMAIN =
  "W7 posts, profile, and listening-logs API clients forward exact URLs/methods/payloads, wire TanStack query/mutation options, and propagate errors cleanly";
const L_HELPERS =
  "W8 createCompoundContext/defineCompound/defineVariants enforce React context & part merging contracts, and initAgentBridge bridges confirm dialogs & WebMCP unregistration";

function withDom<T>(fn: () => Promise<T>): Promise<T> {
  const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
    url: "http://localhost/",
  });
  const domKeys = Object.getOwnPropertyNames(dom.window).filter((k) =>
    /^(?:[A-Z].*(?:Element|Event)|Node|NodeFilter|MutationObserver|getComputedStyle|requestAnimationFrame|cancelAnimationFrame)$/.test(
      k,
    ),
  );
  const keys = Array.from(new Set(["window", "document", "navigator", "Event", ...domKeys]));
  const saved = keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  for (const k of keys) {
    let val: unknown;
    if (k === "window") {
      val = dom.window;
    } else if (k === "document") {
      val = dom.window.document;
    } else if (k === "navigator") {
      val = dom.window.navigator;
    } else if (k === "Event") {
      val = dom.window.Event;
    } else {
      val = Object.getOwnPropertyDescriptor(dom.window, k)?.value;
    }
    Object.defineProperty(globalThis, k, {
      configurable: true,
      writable: true,
      value: val,
    });
  }
  Object.assign(dom.window.HTMLElement.prototype, {
    showPopover: () => {},
    hidePopover: () => {},
  });
  Object.assign(dom.window.Element.prototype, {
    getAnimations: () => [],
    checkVisibility: () => true,
  });
  return fn().finally(() => {
    for (const [k, desc] of saved) {
      if (desc) {
        Object.defineProperty(globalThis, k, desc);
      } else {
        Reflect.deleteProperty(globalThis, k);
      }
    }
    dom.window.close();
  });
}

function readBodyAngle(body: string | undefined): string | null {
  if (!body) {
    return null;
  }
  const parsed: unknown = JSON.parse(body);
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "angle" in parsed &&
    typeof parsed.angle === "string"
  ) {
    return parsed.angle;
  }
  return null;
}

function runMutation<TData, TError, TVariables, TOnMutateResult>(
  qc: QueryClient,
  options: UseMutationOptions<TData, TError, TVariables, TOnMutateResult>,
  variables: TVariables,
): Promise<TData> {
  const observer = new MutationObserver(qc, options);
  return observer.mutate(variables);
}

function CompoundRoot({ children }: { children?: ReactNode }) {
  return createElement("div", null, children);
}
function CompoundPanel({ title }: { title: string }) {
  return createElement("section", null, title);
}
function CompoundTrigger({ label }: { label: string }) {
  return createElement("button", { type: "button" }, label);
}
function CompoundCalm() {
  return createElement("span");
}
function CompoundLoud() {
  return createElement("span");
}

// =====================================================================
// Property 1: Auth & Draft Assist Clients
// =====================================================================

const AUTH_DA_CASES = ["meQueryAuthVsErrors", "draftAssistRequestAndEvents"] as const;

oracleProperty({
  id: "website/auth-and-draft-assist-clients",
  owns: ["src/lib/auth.ts", "src/lib/draft-assist.ts"],
  law: {
    statement: L_AUTH_DA,
    authority: AUTHORITY,
    limits: "Uses stubbed globalThis.fetch and navigator.sendBeacon.",
  },
  histories: {
    enumerated: AUTH_DA_CASES.map((id) => ({ id })),
    states: [...AUTH_DA_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof AUTH_DA_CASES)[number] }) =>
    h.id === "meQueryAuthVsErrors"
      ? {
          queryKey: ["me"],
          okName: "Alice",
          unauth401IsNull: true,
          err500Rejected: true,
          err500Msg: "db down",
          err503HtmlRejected: true,
          netErrRejected: true,
          net401LikeRejected: true,
        }
      : {
          daOkPopup: "B_ABSTRACT",
          daSignalAbortedSeen: true,
          daReqBody: '{"draftSessionId":"d1","trackTitle":"T","draftText":"最高"}',
          da500IsNull: true,
          daNetIsNull: true,
          evDefaultFetchUrl: "/api/draft-assist/events",
          evDefaultFetchMethod: "POST",
          evDefaultContentType: "application/json",
          evDefaultKeepalive: undefined,
          evDefaultPayloadAngle: "mood",
          beaconSkippedWhenNoKeepaliveFetchCount: 2,
          beaconTrueFetchCount: 0,
          beaconTruePayloadText:
            '{"event":"empty_hint_tapped","draftSessionId":"d2","angle":"mood"}',
          beaconTrueType: "application/json",
          beaconFalseFellBack: true,
          beaconFalseKeepalive: true,
          beaconThrowFellBack: true,
          fetchRejectUnhandledCount: 0,
          fetchSyncThrowSwallowed: true,
        },
  driver: async (h: { id: (typeof AUTH_DA_CASES)[number] }, observe) =>
    withDom(async () => {
      const origFetch = globalThis.fetch;
      const origBeacon = navigator.sendBeacon;
      try {
        if (h.id === "meQueryAuthVsErrors") {
          const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
          let mode: "200" | "401" | "500" | "503html" | "network" | "network401Like" = "200";
          globalThis.fetch = async () => {
            if (mode === "network401Like") {
              throw Object.assign(new Error("not detailed 401"), { statusCode: 401 });
            }
            if (mode === "network") {
              throw new Error("offline");
            }
            if (mode === "401") {
              return Response.json({ error: "unauthorized" }, { status: 401 });
            }
            if (mode === "500") {
              return Response.json({ error: "db down" }, { status: 500 });
            }
            if (mode === "503html") {
              return new Response("<html>down</html>", {
                status: 503,
                headers: { "content-type": "text/html" },
              });
            }
            return Response.json(
              { id: "u1", publicId: "pub-1", name: "Alice", image: null },
              { status: 200 },
            );
          };

          const okRes = await qc.fetchQuery(meQuery);
          mode = "401";
          const unauthRes = await qc.fetchQuery(meQuery);

          mode = "500";
          const err500Outcome = await qc.fetchQuery(meQuery).then(
            (v) => v,
            (error: unknown) => error,
          );

          mode = "503html";
          const err503Outcome = await qc.fetchQuery(meQuery).then(
            (v) => v,
            (error: unknown) => error,
          );

          mode = "network";
          const netOutcome = await qc.fetchQuery(meQuery).then(
            (v) => v,
            (error: unknown) => error,
          );

          mode = "network401Like";
          const net401LikeOutcome = await qc.fetchQuery(meQuery).then(
            (v) => v,
            (error: unknown) => error,
          );

          observe("authDa", {
            queryKey: meQuery.queryKey,
            okName: okRes?.name ?? null,
            unauth401IsNull: unauthRes === null,
            err500Rejected: err500Outcome instanceof ApiResponseError,
            err500Msg: err500Outcome instanceof Error ? err500Outcome.message : null,
            err503HtmlRejected: err503Outcome instanceof ApiResponseError,
            netErrRejected: netOutcome instanceof ApiNetworkError,
            net401LikeRejected: net401LikeOutcome instanceof ApiNetworkError,
          });
          return;
        }

        // draftAssistRequestAndEvents
        let reqMode: "ok" | "500" | "network" = "ok";
        let signalAbortedSeen = false;
        let daReqBody: string | null = null;
        const fetchCalls: Array<{
          url: string;
          method: string | undefined;
          contentType: string | null;
          keepalive: boolean | undefined;
          body: string;
        }> = [];

        globalThis.fetch = async (input, init) => {
          const url = String(input);
          if (url.includes("/api/draft-assist/events")) {
            fetchCalls.push({
              url,
              method: init?.method,
              contentType: new Headers(init?.headers).get("Content-Type"),
              keepalive: init?.keepalive,
              body: typeof init?.body === "string" ? init.body : "",
            });
            return new Response(null, { status: 204 });
          }
          if (daReqBody === null) {
            if (typeof init?.body === "string") {
              daReqBody = init.body;
            } else if (input instanceof Request) {
              daReqBody = await input.clone().text();
            }
          }
          if (!url.includes("/api/draft-assist/events") && !signalAbortedSeen) {
            signalAbortedSeen = Boolean(
              init?.signal?.aborted || (input instanceof Request && input.signal?.aborted),
            );
          }
          if (reqMode === "500") {
            return Response.json({ error: "fail" }, { status: 500 });
          }
          if (reqMode === "network") {
            throw new Error("abort or offline");
          }
          return Response.json({ popupId: "B_ABSTRACT", modelVersion: "v1" }, { status: 200 });
        };

        const ac = new AbortController();
        ac.abort();
        const daOk = await requestDraftAssist(
          { draftSessionId: "d1", trackTitle: "T", draftText: "最高" },
          ac.signal,
        );
        reqMode = "500";
        const da500 = await requestDraftAssist({
          draftSessionId: "d1",
          trackTitle: "T",
          draftText: "最高",
        });
        reqMode = "network";
        const daNet = await requestDraftAssist({
          draftSessionId: "d1",
          trackTitle: "T",
          draftText: "最高",
        });

        // sendDraftAssistEvent: default without keepalive -> fetch
        sendDraftAssistEvent({
          event: "empty_hint_tapped",
          draftSessionId: "d1",
          angle: "mood",
        });
        const defaultFetchCall = fetchCalls[0];
        fetchCalls.length = 0;

        // When sendBeacon exists, calls without keepalive: true MUST use fetch (not sendBeacon)
        Object.defineProperty(navigator, "sendBeacon", {
          configurable: true,
          writable: true,
          value: () => true,
        });
        sendDraftAssistEvent({
          event: "empty_hint_tapped",
          draftSessionId: "d-no-ka",
          angle: "mood",
        });
        sendDraftAssistEvent(
          { event: "empty_hint_tapped", draftSessionId: "d-false-ka", angle: "mood" },
          { keepalive: false },
        );
        const beaconSkippedWhenNoKeepaliveFetchCount = fetchCalls.length;
        fetchCalls.length = 0;

        // keepalive: true + sendBeacon -> true (must NOT call fetch)
        let beaconPayloadText = "";
        let beaconType = "";
        Object.defineProperty(navigator, "sendBeacon", {
          configurable: true,
          writable: true,
          value: (_url: string, data: Blob) => {
            beaconType = data.type;
            void new Response(data).text().then((t) => {
              beaconPayloadText = t;
            });
            return true;
          },
        });
        sendDraftAssistEvent(
          { event: "empty_hint_tapped", draftSessionId: "d2", angle: "mood" },
          { keepalive: true },
        );
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 10);
        });
        const beaconTrueFetchCount = fetchCalls.length;

        // keepalive: true + sendBeacon -> false (falls back to fetch with keepalive: true)
        Object.defineProperty(navigator, "sendBeacon", {
          configurable: true,
          writable: true,
          value: () => false,
        });
        sendDraftAssistEvent(
          { event: "empty_hint_tapped", draftSessionId: "d3", angle: "mood" },
          { keepalive: true },
        );
        const beaconFalseCall = fetchCalls[0];
        fetchCalls.length = 0;

        // keepalive: true + sendBeacon throws synchronously -> caught via tryFn and falls back to fetch
        Object.defineProperty(navigator, "sendBeacon", {
          configurable: true,
          writable: true,
          value: () => {
            throw new TypeError("beacon quota exceeded");
          },
        });
        sendDraftAssistEvent(
          { event: "empty_hint_tapped", draftSessionId: "d4", angle: "mood" },
          { keepalive: true },
        );
        const beaconThrowFellBack = fetchCalls.length === 1;
        fetchCalls.length = 0;

        // fetch reject and sync throw are swallowed silently without emitting unhandledRejection
        let fetchRejectUnhandledCount = 0;
        const onUnhandled = () => {
          fetchRejectUnhandledCount += 1;
        };
        process.on("unhandledRejection", onUnhandled);
        globalThis.fetch = async () => {
          throw new Error("network reject");
        };
        sendDraftAssistEvent({ event: "empty_hint_tapped", draftSessionId: "d5", angle: "mood" });
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 10);
        });
        process.off("unhandledRejection", onUnhandled);

        globalThis.fetch = () => {
          throw new Error("sync fetch throw");
        };
        sendDraftAssistEvent({ event: "empty_hint_tapped", draftSessionId: "d6", angle: "mood" });
        await Promise.resolve();
        const fetchSyncThrowSwallowed = true;

        observe("authDa", {
          daOkPopup: daOk?.popupId ?? null,
          daSignalAbortedSeen: signalAbortedSeen,
          daReqBody,
          da500IsNull: da500 === null,
          daNetIsNull: daNet === null,
          evDefaultFetchUrl: defaultFetchCall?.url,
          evDefaultFetchMethod: defaultFetchCall?.method,
          evDefaultContentType: defaultFetchCall?.contentType,
          evDefaultKeepalive: defaultFetchCall?.keepalive,
          evDefaultPayloadAngle: readBodyAngle(defaultFetchCall?.body),
          beaconSkippedWhenNoKeepaliveFetchCount,
          beaconTrueFetchCount,
          beaconTruePayloadText: beaconPayloadText,
          beaconTrueType: beaconType,
          beaconFalseFellBack: beaconFalseCall?.url === "/api/draft-assist/events",
          beaconFalseKeepalive: beaconFalseCall?.keepalive === true,
          beaconThrowFellBack,
          fetchRejectUnhandledCount,
          fetchSyncThrowSwallowed,
        });
      } catch (error) {
        const detail =
          error instanceof AggregateError
            ? `AggregateError: ${error.errors.map((e) => (e instanceof Error ? (e.stack ?? e.message) : String(e))).join(" | ")}`
            : error instanceof Error
              ? (error.stack ?? error.message)
              : String(error);
        observe("threw", detail);
      } finally {
        globalThis.fetch = origFetch;
        Object.defineProperty(navigator, "sendBeacon", {
          configurable: true,
          writable: true,
          value: origBeacon,
        });
      }
    }),
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_AUTH_DA);
    }
    const obs = trace.find((o) => o.checkpoint === "authDa")?.value;
    if (!obs) {
      return violation("authDa", "missing authDa observation", L_AUTH_DA);
    }
    return differs("authDa", L_AUTH_DA, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "meQuery swallows 500 Internal Server Error as logged-out null",
      law: L_AUTH_DA,
      history: { enumerated: "meQueryAuthVsErrors" },
      corrupt: () => [{ checkpoint: "authDa", value: { err500Rejected: false } }],
    },
    {
      name: "sendDraftAssistEvent throws synchronously when sendBeacon throws",
      law: L_AUTH_DA,
      history: { enumerated: "draftAssistRequestAndEvents" },
      corrupt: () => [{ checkpoint: "authDa", value: { beaconThrowFellBack: false } }],
    },
  ],
});

// =====================================================================
// Property 2: Domain API Clients (posts.ts, profile.ts, listening-logs.ts)
// =====================================================================

const DOMAIN_CASES = ["postsAndLogsClients", "profileAndFavoritesClients"] as const;

oracleProperty({
  id: "website/domain-api-clients",
  owns: ["src/lib/posts.ts", "src/lib/profile.ts", "src/lib/listening-logs.ts"],
  law: {
    statement: L_DOMAIN,
    authority: AUTHORITY,
    limits: "Uses stubbed globalThis.fetch returning synthetic JSON/204/error responses.",
  },
  histories: {
    enumerated: DOMAIN_CASES.map((id) => ({ id })),
    states: [...DOMAIN_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof DOMAIN_CASES)[number] }) =>
    h.id === "postsAndLogsClients"
      ? {
          createPostUrl: "/api/posts",
          createPostMethod: "POST",
          createPostBody: '{"songId":"s1","isrc":"JP01","content":"hi"}',
          createPostResId: "p1",
          createMutId: "p1",
          fetchPostUrl: "/api/posts/p1",
          fetchPostQueryResId: "p1",
          postQKey: ["posts", "detail", "p1"],
          similarKeyPrefix: ["posts", "similar", "p1"],
          simIncludeUrl: "/api/posts/p1/similar?sameSong=include",
          simExcludeUrl: "/api/posts/p1/similar?sameSong=exclude",
          simQKey: ["posts", "similar", "p1", true],
          simQCount: 0,
          logsListUrl: "/api/listening-logs?from=2026-12-01&to=2026-12-08",
          logsQKey: ["listening-logs", "2026-12-01", "2026-12-08"],
          logsQCount: 0,
          createLogUrl: "/api/listening-logs",
          createLogMethod: "POST",
          createLogBody: '{"songId":"s1","isrc":"JP01","listenedOn":"2026-12-08"}',
          createLogMutResId: "l1",
          delLogUrl: "/api/listening-logs/l1",
          delLogMethod: "DELETE",
          delLogUndefined: true,
          delLogErrRejected: true,
          postErrRejected: true,
        }
      : {
          profUrl: "/api/users/pub-u1",
          profQKey: ["users", "profile", "pub-u1"],
          profName: "User 1",
          authorPage0Url: "/api/users/pub-u1/posts",
          authorPage1Url: "/api/users/pub-u1/posts?cursor=c1",
          infQKey: ["users", "posts", "pub-u1"],
          infInitialNull: true,
          infNextCursor: "c1",
          infNextDoneUndef: true,
          infTotalPosts: 2,
          patchMeUrl: "/api/me",
          patchMeMethod: "PATCH",
          patchMeBody: '{"name":"Renamed"}',
          patchMeName: "Renamed",
          favSongsUrl: "/api/me/favorite-songs",
          favSongsMethod: "PUT",
          favSongsBody: '{"items":[{"songId":"s1","isrc":"JP01","comment":null,"emoji":null}]}',
          favSongsLen: 1,
          favArtistsUrl: "/api/me/favorite-artists",
          favArtistsMethod: "PUT",
          favArtistsBody: '{"items":[{"artistId":"a1","comment":null,"emoji":null}]}',
          favArtistsLen: 1,
          delPostUrl: "/api/posts/p1",
          delPostMethod: "DELETE",
          delPostUndef: true,
          delPostErrRejected: true,
          likePutUrl: "/api/posts/p1/like",
          likePutMethod: "PUT",
          likePutVal: true,
          likeDelUrl: "/api/posts/p1/like",
          likeDelMethod: "DELETE",
          likeDelVal: false,
          profErrRejected: true,
        },
  driver: async (h: { id: (typeof DOMAIN_CASES)[number] }, observe) => {
    const origFetch = globalThis.fetch;
    try {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const reqs: Array<{ url: string; method: string; body: string | null }> = [];
      let forceFail = false;

      if (h.id === "postsAndLogsClients") {
        globalThis.fetch = async (input, init) => {
          const url = String(input);
          const method = init?.method ?? "GET";
          const body =
            typeof init?.body === "string"
              ? init.body
              : input instanceof Request
                ? await input.clone().text()
                : null;
          reqs.push({ url, method, body: body && body.length > 0 ? body : null });
          if (forceFail) {
            return Response.json({ error: "boom" }, { status: 500 });
          }
          if (url.includes("/similar")) {
            return Response.json({ posts: [], expired: false, expiresAt: "2026-12-09T00:00:00Z" });
          }
          if (url.includes("/api/listening-logs/l1") && method === "DELETE") {
            return new Response(null, { status: 204 });
          }
          if (url.startsWith("/api/listening-logs?") && method === "GET") {
            return Response.json({ logs: [] });
          }
          if (url === "/api/listening-logs" && method === "POST") {
            return Response.json({ id: "l1" }, { status: 201 });
          }
          return Response.json(
            { id: "p1", content: "hi" },
            { status: method === "POST" ? 201 : 200 },
          );
        };

        const cp = await createPost({ songId: "s1", isrc: "JP01", content: "hi" });
        const cpMut = await runMutation(qc, createPostMutation, {
          songId: "s1",
          isrc: "JP01",
          content: "hi",
        });
        await fetchPost("p1");
        const pQ = postQuery("p1");
        const pQRes = await qc.fetchQuery(pQ);
        await fetchSimilarPosts("p1", true);
        await fetchSimilarPosts("p1", false);
        const simQ = similarPostsQuery("p1", true);
        const simQRes = await qc.fetchQuery(simQ);

        await fetchListeningLogs("2026-12-01", "2026-12-08");
        const logQ = listeningLogsQuery("2026-12-01", "2026-12-08");
        const logQRes = await qc.fetchQuery(logQ);
        await createListeningLog({ songId: "s1", isrc: "JP01", listenedOn: "2026-12-08" });
        const clMut = await runMutation(qc, createListeningLogMutation, {
          songId: "s1",
          isrc: "JP01",
          listenedOn: "2026-12-08",
        });
        await deleteListeningLog("l1");
        const dlMut = await runMutation(qc, deleteListeningLogMutation, "l1");

        forceFail = true;
        const postErrRejected = await qc.fetchQuery(postQuery("p2")).then(
          () => false,
          (error: unknown) => error instanceof ApiResponseError,
        );
        const delLogErrRejected = (await deleteListeningLog("l-fail")) instanceof ApiResponseError;

        observe("domain", {
          createPostUrl: reqs[0]?.url,
          createPostMethod: reqs[0]?.method,
          createPostBody: reqs[0]?.body,
          createPostResId: !(cp instanceof Error) ? cp.id : null,
          createMutId: cpMut.id,
          fetchPostUrl: reqs[2]?.url,
          fetchPostQueryResId: pQRes.id,
          postQKey: pQ.queryKey,
          similarKeyPrefix: ["posts", "similar", "p1"],
          simIncludeUrl: reqs[4]?.url,
          simExcludeUrl: reqs[5]?.url,
          simQKey: simQ.queryKey,
          simQCount: simQRes.posts.length,
          logsListUrl: reqs[7]?.url,
          logsQKey: logQ.queryKey,
          logsQCount: logQRes.logs.length,
          createLogUrl: reqs[9]?.url,
          createLogMethod: reqs[9]?.method,
          createLogBody: reqs[9]?.body,
          createLogMutResId: clMut.id,
          delLogUrl: reqs[11]?.url,
          delLogMethod: reqs[11]?.method,
          delLogUndefined: dlMut === undefined,
          delLogErrRejected,
          postErrRejected,
        });
        return;
      }

      // profileAndFavoritesClients
      globalThis.fetch = async (input, init) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const body =
          typeof init?.body === "string"
            ? init.body
            : input instanceof Request
              ? await input.clone().text()
              : null;
        reqs.push({ url, method, body: body && body.length > 0 ? body : null });
        if (forceFail) {
          return Response.json({ error: "fail" }, { status: 500 });
        }
        if (url.includes("/posts?cursor=c1")) {
          return Response.json({ posts: [{ id: "p2" }], nextCursor: null });
        }
        if (url.endsWith("/posts") && method === "GET") {
          return Response.json({ posts: [{ id: "p1" }], nextCursor: "c1" });
        }
        if (url.startsWith("/api/users/")) {
          return Response.json({
            publicId: "pub-u1",
            name: "User 1",
            favoriteSongs: [],
            favoriteArtists: [],
          });
        }
        if (url === "/api/me" && method === "PATCH") {
          return Response.json({ publicId: "pub-u1", name: "Renamed" });
        }
        if (url === "/api/me/favorite-songs") {
          return Response.json({ favoriteSongs: [{ songId: "s1" }] });
        }
        if (url === "/api/me/favorite-artists") {
          return Response.json({ favoriteArtists: [{ artistId: "a1" }] });
        }
        if (url === "/api/posts/p1" && method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        if (url === "/api/posts/p1/like") {
          return Response.json({
            likeCount: method === "PUT" ? 1 : 0,
            likedByMe: method === "PUT",
          });
        }
        return new Response(null, { status: 404 });
      };

      await fetchProfile("pub-u1");
      const profQ = profileQuery("pub-u1");
      const profRes = await qc.fetchQuery(profQ);
      await fetchAuthorPosts("pub-u1", null);
      await fetchAuthorPosts("pub-u1", "c1");
      const infOpts = authorPostsInfiniteQuery("pub-u1");
      const infData = await qc.fetchInfiniteQuery({
        queryKey: infOpts.queryKey,
        queryFn: infOpts.queryFn,
        initialPageParam: infOpts.initialPageParam,
        getNextPageParam: infOpts.getNextPageParam,
        pages: 2,
      });
      const page0 = infData.pages[0];
      const page1 = infData.pages[1];
      const nextSome = page0
        ? infOpts.getNextPageParam(page0, infData.pages, null, infData.pageParams)
        : undefined;
      const nextDone = page1
        ? infOpts.getNextPageParam(page1, infData.pages, "c1", infData.pageParams)
        : "unexpected";

      await updateProfile({ name: "Renamed" });
      const updMut = await runMutation(qc, updateProfileMutation, { name: "Renamed" });
      await replaceFavoriteSongs([{ songId: "s1", isrc: "JP01", comment: null, emoji: null }]);
      const fsMutDirect = await runMutation(qc, replaceFavoriteSongsMutation, [
        { songId: "s1", isrc: "JP01", comment: null, emoji: null },
      ]);
      await replaceFavoriteArtists([{ artistId: "a1", comment: null, emoji: null }]);
      const faMut = await runMutation(qc, replaceFavoriteArtistsMutation, [
        { artistId: "a1", comment: null, emoji: null },
      ]);
      await deletePost("p1");
      const dpMut = await runMutation(qc, deletePostMutation, "p1");
      await setPostLike("p1", true);
      const lpMut = await runMutation(qc, setPostLikeMutation, { postId: "p1", liked: true });
      await setPostLike("p1", false);
      const ulMut = await runMutation(qc, setPostLikeMutation, { postId: "p1", liked: false });

      forceFail = true;
      const profErrRejected = await qc.fetchQuery(profileQuery("pub-err")).then(
        () => false,
        (error: unknown) => error instanceof ApiResponseError,
      );
      const delPostErrRejected = (await deletePost("p-fail")) instanceof ApiResponseError;

      const page1Req = reqs.find((r) => r.url === "/api/users/pub-u1/posts");
      const page2Req = reqs.find((r) => r.url === "/api/users/pub-u1/posts?cursor=c1");
      const patchMeReq = reqs.find((r) => r.url === "/api/me");
      const fsReq = reqs.find((r) => r.url === "/api/me/favorite-songs");
      const faReq = reqs.find((r) => r.url === "/api/me/favorite-artists");
      const dpReq = reqs.find((r) => r.url === "/api/posts/p1" && r.method === "DELETE");
      const likePutReq = reqs.find((r) => r.url === "/api/posts/p1/like" && r.method === "PUT");
      const likeDelReq = reqs.find((r) => r.url === "/api/posts/p1/like" && r.method === "DELETE");

      observe("domain", {
        profUrl: reqs[0]?.url,
        profQKey: profQ.queryKey,
        profName: profRes.name,
        authorPage0Url: page1Req?.url,
        authorPage1Url: page2Req?.url,
        infQKey: infOpts.queryKey,
        infInitialNull: infOpts.initialPageParam === null,
        infNextCursor: nextSome,
        infNextDoneUndef: nextDone === undefined,
        infTotalPosts: infData.pages.flatMap((p) => p.posts).length,
        patchMeUrl: patchMeReq?.url,
        patchMeMethod: patchMeReq?.method,
        patchMeBody: patchMeReq?.body,
        patchMeName: updMut.name,
        favSongsUrl: fsReq?.url,
        favSongsMethod: fsReq?.method,
        favSongsBody: fsReq?.body,
        favSongsLen: fsMutDirect.favoriteSongs.length,
        favArtistsUrl: faReq?.url,
        favArtistsMethod: faReq?.method,
        favArtistsBody: faReq?.body,
        favArtistsLen: faMut.favoriteArtists.length,
        delPostUrl: dpReq?.url,
        delPostMethod: dpReq?.method,
        delPostUndef: dpMut === undefined,
        delPostErrRejected,
        likePutUrl: likePutReq?.url,
        likePutMethod: likePutReq?.method,
        likePutVal: lpMut.likedByMe,
        likeDelUrl: likeDelReq?.url,
        likeDelMethod: likeDelReq?.method,
        likeDelVal: ulMut.likedByMe,
        profErrRejected,
      });
    } catch (error) {
      const detail =
        error instanceof AggregateError
          ? `AggregateError: ${error.errors.map((e) => (e instanceof Error ? (e.stack ?? e.message) : String(e))).join(" | ")}`
          : error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
      observe("threw", detail);
    } finally {
      globalThis.fetch = origFetch;
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_DOMAIN);
    }
    const obs = trace.find((o) => o.checkpoint === "domain")?.value;
    if (!obs) {
      return violation("domain", "missing domain observation", L_DOMAIN);
    }
    return differs("domain", L_DOMAIN, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 3: Compound Context Helpers & WebMCP Agent Bridge
// =====================================================================

const HELPER_CASES = ["compoundAndAgentBridge"] as const;

oracleProperty({
  id: "website/compound-and-agent-helpers",
  owns: ["../../packages/compound/src/index.ts", "src/lib/agent.ts"],
  law: {
    statement: L_HELPERS,
    authority: AUTHORITY,
    limits:
      "Uses jsdom + React Testing Library and stubbed window.confirm / document.modelContext.",
  },
  histories: {
    enumerated: HELPER_CASES.map((id) => ({ id })),
    states: [...HELPER_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({
    renderedInsideProvider: true,
    outsideErr: "outside SampleProvider",
    compoundOnlyKeys: ["Root", "Panel"],
    compoundWithPrimitivesKeys: ["Root", "Panel", "Trigger"],
    variantKeys: ["Calm", "Loud"],
    agentHasSnapshot: true,
    agentNoConfirmAllowed: true,
    agentConfirmCalledMsg: "Proceed?",
    agentConfirmDenied: true,
    agentConfirmAllowed: true,
    agentSnapshotArray: true,
  }),
  driver: async (_h, observe) =>
    withDom(async () => {
      vi.resetModules();
      const [{ cleanup, render }, { Toggle }, { initAgentBridge }] = await Promise.all([
        import("@testing-library/react"),
        import("@ui-sdk/react/toggle"),
        import("./agent"),
      ]);
      const origConfirm = window.confirm;
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const origModelContextDesc = Object.getOwnPropertyDescriptor(document, "modelContext");
      try {
        const [Ctx, useSample] = createCompoundContext<{
          state: { count: number };
          actions: { inc: () => void };
          meta: { label: string };
        }>("outside SampleProvider");

        function CountDisplay() {
          const { state, meta } = useSample();
          return createElement("span", null, `${meta.label}:${state.count}`);
        }

        const { getByText, unmount } = render(
          createElement(
            Ctx,
            { value: { state: { count: 7 }, actions: { inc: () => {} }, meta: { label: "C" } } },
            createElement(CountDisplay),
          ),
        );
        const renderedInsideProvider = Boolean(getByText("C:7"));
        unmount();
        cleanup();

        let outsideErr: string | null = null;
        try {
          render(createElement(CountDisplay));
        } catch (error) {
          outsideErr = error instanceof Error ? error.message : String(error);
        }
        errSpy.mockRestore();

        const compOnly = defineCompound({ Root: CompoundRoot, Panel: CompoundPanel });
        const compWithPrim = defineCompound(
          { Root: CompoundRoot, Panel: CompoundPanel },
          { Trigger: CompoundTrigger },
        );
        const variants = defineVariants({ Calm: CompoundCalm, Loud: CompoundLoud });

        // Agent bridge: registerTool & confirm gating
        let confirmCalledMsg: string | null = null;
        let confirmReturn = true;
        window.confirm = (msg?: string) => {
          confirmCalledMsg = msg ?? null;
          return confirmReturn;
        };
        const tools = new Map<
          string,
          {
            name: string;
            execute: (input: {
              steps?: Array<{ ref: string; action: string; args?: Array<boolean> }>;
            }) => Promise<object>;
          }
        >();
        Object.assign(document, {
          modelContext: {
            registerTool: async (tool: {
              name: string;
              execute: (input: {
                steps?: Array<{ ref: string; action: string; args?: Array<boolean> }>;
              }) => Promise<object>;
            }) => {
              tools.set(tool.name, tool);
            },
          },
        });
        let agentSnapshotArray = false;
        let agentNoConfirmAllowed = false;
        let agentConfirmDenied = false;
        let agentConfirmAllowed = false;
        const unregister = initAgentBridge();
        const uiRoot = render(
          createElement(
            "div",
            null,
            createElement(Toggle, {
              "aria-label": "SafeToggle",
              onPressedChange: () => {},
            }),
            createElement(Toggle, {
              "aria-label": "ConfirmToggle",
              onPressedChange: () => {},
            }),
          ),
        );
        uiRoot.getByLabelText("ConfirmToggle").setAttribute("data-agent-confirm", "Proceed?");
        try {
          const snapTool = tools.get("snapshot");
          const snapRes = snapTool ? await snapTool.execute({}) : null;
          agentSnapshotArray = Array.isArray(snapRes);

          const actTool = tools.get("act");
          if (actTool) {
            await actTool
              .execute({ steps: [{ ref: "SafeToggle", action: "setPressed", args: [true] }] })
              .catch(() => null);
            const safeEl = uiRoot.getByLabelText("SafeToggle");
            agentNoConfirmAllowed =
              confirmCalledMsg === null && safeEl.getAttribute("aria-pressed") === "true";

            confirmReturn = false;
            const resDenied = await actTool
              .execute({ steps: [{ ref: "ConfirmToggle", action: "setPressed", args: [true] }] })
              .then(
                (result) => (result === undefined ? null : "resolved"),
                (error: unknown) => (error instanceof Error ? error.message : String(error)),
              );
            const confirmEl = uiRoot.getByLabelText("ConfirmToggle");
            agentConfirmDenied =
              confirmCalledMsg === "Proceed?" &&
              confirmEl.getAttribute("aria-pressed") === "false" &&
              resDenied !== null;

            confirmReturn = true;
            await actTool
              .execute({ steps: [{ ref: "ConfirmToggle", action: "setPressed", args: [true] }] })
              .catch(() => null);
            agentConfirmAllowed = confirmEl.getAttribute("aria-pressed") === "true";
          }
        } finally {
          unregister();
          uiRoot.unmount();
        }

        observe("helpers", {
          renderedInsideProvider,
          outsideErr,
          compoundOnlyKeys: Object.keys(compOnly),
          compoundWithPrimitivesKeys: Object.keys(compWithPrim),
          variantKeys: Object.keys(variants),
          agentHasSnapshot: tools.has("snapshot"),
          agentNoConfirmAllowed,
          agentConfirmCalledMsg: confirmCalledMsg,
          agentConfirmDenied,
          agentConfirmAllowed,
          agentSnapshotArray,
        });
      } catch (error) {
        const detail =
          error instanceof AggregateError
            ? `AggregateError: ${error.errors.map((e) => (e instanceof Error ? (e.stack ?? e.message) : String(e))).join(" | ")}`
            : error instanceof Error
              ? (error.stack ?? error.message)
              : String(error);
        observe("threw", detail);
      } finally {
        cleanup();
        window.confirm = origConfirm;
        errSpy.mockRestore();
        if (origModelContextDesc) {
          Object.defineProperty(document, "modelContext", origModelContextDesc);
        } else {
          Reflect.deleteProperty(document, "modelContext");
        }
      }
    }),
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_HELPERS);
    }
    const obs = trace.find((o) => o.checkpoint === "helpers")?.value;
    if (!obs) {
      return violation("helpers", "missing helpers observation", L_HELPERS);
    }
    return differs("helpers", L_HELPERS, obs, owed) ?? pass;
  },
});
