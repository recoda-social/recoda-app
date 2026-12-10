/**
 * This oracle owns Apple Music MusicKit integration (`src/lib/musickit.ts`)
 * and its tagged errors (`src/lib/musickit-errors.ts`).
 */
import { QueryClient } from "@tanstack/react-query";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { JSDOM } from "jsdom";
import { vi } from "vite-plus/test";
import type { AppleArtist, AppleSong, MusicKitInstance } from "./musickit";

const AUTHORITY =
  "apps/website/src/lib/musickit.ts; apps/website/src/lib/musickit-errors.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: preserve Node process in removeViteProcessShim, clean up loadScript listener/script on timeout/error, wrap synchronous configure/api throws, support safe response.data optional chaining, chunk >100 catalog IDs, and short-circuit blank search/ISRC inputs.";

const L_LIFECYCLE =
  "W4 getMusicKit fetches developer token, preserves real Node process, removes only non-Node process shim, cleans up loadScript listener and script element on timeout/error, resets failed setup for retry, and caches resolved MusicKitInstance";

const L_CATALOG =
  "W5 findSongIdByIsrc, searchSongs, searchArtists, catalogSongsQuery, and artworkUrl normalize/short-circuit inputs, handle sync/async errors, chunk >100 IDs within API limits, and handle undefined response.data safely";

function makeMusicApi(
  impl: (path: string, query?: Record<string, string | number>) => object | Promise<object>,
): MusicKitInstance["api"]["music"] {
  function music<T>(path: string, query?: Record<string, string | number>): Promise<{ data: T }>;
  function music(path: string, query?: Record<string, string | number>): Promise<object> {
    return Promise.resolve(impl(path, query));
  }
  return music;
}

function makeSong(id: string, title = `Song ${id}`): AppleSong {
  return {
    id,
    attributes: {
      name: title,
      artistName: "Artist",
      albumName: "Album",
      durationInMillis: 180_000,
      isrc: "JP0000000001",
      url: `https://music.apple.com/jp/song/${id}`,
      previews: [{ url: `https://audio.example.com/${id}.m4a` }],
      artwork: { url: "https://example.com/{w}x{h}.jpg" },
    },
  };
}

function makeArtist(id: string, name = `Artist ${id}`): AppleArtist {
  return {
    id,
    attributes: {
      name,
      genreNames: ["Pop"],
      artwork: { url: "https://example.com/{w}x{h}.jpg" },
    },
  };
}

function makeMusicInstance(overrides: Partial<MusicKitInstance> = {}): MusicKitInstance {
  return {
    isAuthorized: false,
    storefrontId: "jp",
    authorize: async () => "user-tok",
    unauthorize: async () => {},
    setQueue: async () => {},
    play: async () => {},
    pause: () => {},
    stop: () => {},
    seekToTime: async () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    api: {
      music: makeMusicApi(() => ({ data: {} })),
    },
    ...overrides,
  };
}

function hasErrorCause(value: unknown): boolean {
  return value instanceof Error && value.cause instanceof Error;
}

function hasNoCause(value: unknown): boolean {
  return value instanceof Error && value.cause === undefined;
}

function hasOnceTrue(arg: unknown): boolean {
  return typeof arg === "object" && arg !== null && "once" in arg && arg.once === true;
}

function setGlobalProcess(value: unknown): void {
  Reflect.set(globalThis, "process", value);
}

function isGlobalProcessMissing(): boolean {
  return Object.getOwnPropertyDescriptor(globalThis, "process") === undefined;
}

function withDom<T>(fn: () => Promise<T>): Promise<T> {
  const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
    url: "http://localhost/",
  });
  const saved = [
    ["window", Object.getOwnPropertyDescriptor(globalThis, "window")],
    ["document", Object.getOwnPropertyDescriptor(globalThis, "document")],
    ["Event", Object.getOwnPropertyDescriptor(globalThis, "Event")],
  ] as const;
  Reflect.set(globalThis, "window", dom.window);
  Reflect.set(globalThis, "document", dom.window.document);
  Reflect.set(globalThis, "Event", dom.window.Event);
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

async function flushUntilScript(useMicrotasksOnly = false): Promise<HTMLScriptElement | null> {
  for (let i = 0; i < 12; i += 1) {
    const script = document.head.querySelector("script");
    if (script) {
      return script;
    }
    await (useMicrotasksOnly
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        }));
  }
  return document.head.querySelector("script");
}

function awaitWithBound<T>(promise: Promise<T>, label: string, ms = 100): Promise<T | string> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(`HUNG:${label}`);
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        resolve(`REJECTED:${label}:${String(error)}`);
      },
    );
  });
}

// =====================================================================
// Property 1: MusicKit initialization, loadScript cleanup & caching
// =====================================================================

const LIFECYCLE_CASES = [
  "tokenFailureScriptTimeoutErrorAndRetry",
  "configureFailurePartialGlobalAndSuccessCache",
] as const;

oracleProperty({
  id: "website/musickit-lifecycle",
  owns: [
    "src/lib/musickit.ts#getLoadedMusicKit",
    "src/lib/musickit.ts#getMusicKit",
    "src/lib/musickit-errors.ts",
  ],
  law: {
    statement: L_LIFECYCLE,
    authority: AUTHORITY,
    limits: "Uses jsdom document/window and Vitest fake timers cleanly restored in finally.",
  },
  histories: {
    enumerated: LIFECYCLE_CASES.map((id) => ({ id })),
    states: [...LIFECYCLE_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof LIFECYCLE_CASES)[number] }) =>
    h.id === "tokenFailureScriptTimeoutErrorAndRetry"
      ? {
          initialLoadedNull: true,
          tokenErrInstance: true,
          tokenErrHasCause: true,
          tokenErrMsg: "Apple Music を使う準備ができませんでした",
          scriptSrc: "https://js-cdn.music.apple.com/musickit/v3/musickit.js",
          scriptAsync: true,
          scriptCrossOrigin: "anonymous",
          pendingAt14999: true,
          timeoutErrInstance: true,
          timeoutErrHasCause: true,
          timeoutScriptsLeft: 0,
          timeoutListenerRemoved: true,
          nodeProcessIntactAfterTimeout: true,
          onErrorErrInstance: true,
          onErrorErrHasCause: true,
          onErrorScriptsLeft: 0,
          onErrorListenerRemoved: true,
          successAddOnceOption: true,
          clearTimeoutCalledOnSuccess: true,
          scriptOnErrorClearedOnSuccess: true,
          recoveredLoadedMatches: true,
          loadedGetterAfterSuccess: true,
          fakeShimDeleted: true,
          tokenCallsCount: 4,
          configureDeveloperToken: "dev-jwt-1",
          configureAppName: "Recoda",
          configureAppBuild: "0.0.0",
        }
      : {
          missingGlobalErr: true,
          missingGlobalHasNoCause: true,
          missingConfigureErr: true,
          missingConfigureHasNoCause: true,
          nonDevShimPreserved: true,
          undefVerShimDeleted: true,
          nullVerShimDeleted: true,
          emptyVerObjShimDeleted: true,
          numNodeShimDeleted: true,
          fnShimDeleted: true,
          syncThrowErr: true,
          syncThrowHasCause: true,
          asyncRejectErr: true,
          asyncRejectHasCause: true,
          loadedStillNullOnFailure: true,
          concurrentSameInstance: true,
          cachedThirdSameInstance: true,
          configureCallsAfterConcurrent: 1,
          tokenCallsAfterConcurrent: 11,
          loadedMatchesWinner: true,
          realProcessIntactInPreloadedPath: true,
        },
  driver: async (h: { id: (typeof LIFECYCLE_CASES)[number] }, observe) =>
    withDom(async () => {
      const origFetch = globalThis.fetch;
      const origProcess = globalThis.process;
      const origMusicKit = window.MusicKit;
      try {
        vi.resetModules();
        delete window.MusicKit;
        document.head.querySelectorAll("script").forEach((s) => s.remove());

        if (h.id === "tokenFailureScriptTimeoutErrorAndRetry") {
          let tokenFail = true;
          let tokenCallsCount = 0;
          let configureDeveloperToken: string | undefined;
          let configureAppName: string | undefined;
          let configureAppBuild: string | undefined;
          globalThis.fetch = async (input) => {
            const url = String(input);
            if (url.includes("/api/music/token")) {
              tokenCallsCount += 1;
              if (tokenFail) {
                return Response.json({ error: "token down" }, { status: 500 });
              }
              return Response.json({ token: "dev-jwt-1", expiresAt: 999_999 }, { status: 200 });
            }
            return new Response("unexpected", { status: 404 });
          };

          const [mod, errMod] = await Promise.all([
            import("./musickit"),
            import("./musickit-errors"),
          ]);
          const initialLoadedNull = mod.getLoadedMusicKit() === null;

          // 1) Token endpoint fails -> MusicKitSetupError & resets instance for retry
          const tokenErr = await awaitWithBound(mod.getMusicKit(), "tokenErr");

          // 2) Token succeeds, loadScript times out after 15_000ms (must remove listener & script!)
          tokenFail = false;
          let addedCount = 0;
          let removedCount = 0;
          const addSpy = vi.spyOn(document, "addEventListener");
          const remSpy = vi.spyOn(document, "removeEventListener");

          vi.useFakeTimers();
          const pTimeout = mod.getMusicKit();
          // Flush async readApi microtasks so loadScript appends <script> & arms 15s timer
          await vi.advanceTimersByTimeAsync(0);
          const addedScript = document.head.querySelector("script");
          const scriptSrc = addedScript?.src ?? null;
          const scriptAsync = addedScript?.async ?? false;
          const scriptCrossOrigin = addedScript?.crossOrigin ?? null;

          let settled14999 = false;
          let settledAt15000 = false;
          type TimeoutOutcome = {
            result: InstanceType<typeof errMod.MusicKitSetupError> | MusicKitInstance | null;
          };
          const timeoutState: TimeoutOutcome = { result: null };
          void pTimeout.then((v) => {
            settled14999 = true;
            settledAt15000 = true;
            timeoutState.result = v;
          });
          await vi.advanceTimersByTimeAsync(14_999);
          const pendingAt14999 = !settled14999;

          await vi.advanceTimersByTimeAsync(1);
          for (let i = 0; i < 10 && !settledAt15000; i += 1) {
            await Promise.resolve();
          }
          vi.useRealTimers();

          const timeoutScriptsLeft = document.head.querySelectorAll("script").length;
          addedCount = addSpy.mock.calls.filter((c) => c[0] === "musickitloaded").length;
          removedCount = remSpy.mock.calls.filter((c) => c[0] === "musickitloaded").length;
          const timeoutListenerRemoved = addedCount === 1 && removedCount === 1;
          const nodeProcessIntactAfterTimeout =
            typeof globalThis.process === "object" &&
            typeof globalThis.process?.versions?.node === "string";
          globalThis.process = origProcess;

          // 3) script.onerror -> MusicKitSetupError, cleans listener & script tag
          addSpy.mockClear();
          remSpy.mockClear();
          const pOnError = mod.getMusicKit();
          const errScript = await flushUntilScript();
          errScript?.onerror?.(new Event("error"));
          const onErrorErr = await awaitWithBound(pOnError, "onErrorErr");
          const onErrorScriptsLeft = document.head.querySelectorAll("script").length;
          const onErrAdded = addSpy.mock.calls.filter((c) => c[0] === "musickitloaded").length;
          const onErrRemoved = remSpy.mock.calls.filter((c) => c[0] === "musickitloaded").length;
          const onErrorListenerRemoved = onErrAdded === 1 && onErrRemoved === 1;
          globalThis.process = origProcess;

          // 4) Full retry succeeds when musickitloaded fires, and non-Node vite process shim IS deleted
          addSpy.mockClear();
          const clearSpy = vi.spyOn(globalThis, "clearTimeout");
          const stubMusic = makeMusicInstance();
          const fakeShim = { env: { ...origProcess.env, TSS_INLINE_CSS_ENABLED: "true" } };
          setGlobalProcess(fakeShim);
          const pOk = mod.getMusicKit();
          const okScript = await flushUntilScript(true);
          const fakeShimDeleted = isGlobalProcessMissing();
          globalThis.process = origProcess;
          const successAddOnceOption = hasOnceTrue(
            addSpy.mock.calls.find((c) => c[0] === "musickitloaded")?.[2],
          );

          window.MusicKit = {
            configure: async (opts) => {
              configureDeveloperToken = opts.developerToken;
              configureAppName = opts.app.name;
              configureAppBuild = opts.app.build;
              return stubMusic;
            },
          };
          clearSpy.mockClear();
          document.dispatchEvent(new Event("musickitloaded"));
          const clearTimeoutCalledOnSuccess = clearSpy.mock.calls.length >= 1;
          const okInstance = await awaitWithBound(pOk, "okInstance");
          const scriptOnErrorClearedOnSuccess = okScript?.onerror === null;

          clearSpy.mockRestore();
          addSpy.mockRestore();
          remSpy.mockRestore();

          observe("lifecycle", {
            initialLoadedNull,
            tokenErrInstance: tokenErr instanceof errMod.MusicKitSetupError,
            tokenErrHasCause: hasErrorCause(tokenErr),
            tokenErrMsg: tokenErr instanceof Error ? tokenErr.message : null,
            scriptSrc,
            scriptAsync,
            scriptCrossOrigin,
            pendingAt14999,
            timeoutErrInstance: timeoutState.result instanceof errMod.MusicKitSetupError,
            timeoutErrHasCause: hasErrorCause(timeoutState.result),
            timeoutScriptsLeft,
            timeoutListenerRemoved,
            nodeProcessIntactAfterTimeout,
            onErrorErrInstance: onErrorErr instanceof errMod.MusicKitSetupError,
            onErrorErrHasCause: hasErrorCause(onErrorErr),
            onErrorScriptsLeft,
            onErrorListenerRemoved,
            successAddOnceOption,
            clearTimeoutCalledOnSuccess,
            scriptOnErrorClearedOnSuccess,
            recoveredLoadedMatches: okInstance === stubMusic,
            loadedGetterAfterSuccess: mod.getLoadedMusicKit() === stubMusic,
            fakeShimDeleted,
            tokenCallsCount,
            configureDeveloperToken,
            configureAppName,
            configureAppBuild,
          });
          return;
        }

        // configureFailurePartialGlobalAndSuccessCache
        let tokenCalls = 0;
        let configureCalls = 0;
        globalThis.fetch = async () => {
          tokenCalls += 1;
          return Response.json({ token: "dev-jwt-2", expiresAt: 999_999 }, { status: 200 });
        };
        const [mod, errMod] = await Promise.all([
          import("./musickit"),
          import("./musickit-errors"),
        ]);

        // Case A: musickitloaded fires while window.MusicKit is still undefined
        const pNoGlobal = mod.getMusicKit();
        await flushUntilScript();
        document.dispatchEvent(new Event("musickitloaded"));
        const missingGlobalRes = await awaitWithBound(pNoGlobal, "missingGlobalRes");
        globalThis.process = origProcess;
        document.head.querySelectorAll("script").forEach((s) => s.remove());

        // Case B: window.MusicKit is partial object without configure()
        Reflect.set(window, "MusicKit", {});
        const pNoCfg = mod.getMusicKit();
        await flushUntilScript();
        document.dispatchEvent(new Event("musickitloaded"));
        const missingConfigureRes = await awaitWithBound(pNoCfg, "missingConfigureRes");
        globalThis.process = origProcess;
        document.head.querySelectorAll("script").forEach((s) => s.remove());

        // Case C: configure throws synchronously (not returns rejected promise) -> resets instance!
        window.MusicKit = {
          configure: () => {
            throw new Error("sync configure crash");
          },
        };
        const nonDevShim = { env: { ...origProcess.env, DEV: "" } };
        setGlobalProcess(nonDevShim);
        await awaitWithBound(mod.getMusicKit(), "nonDevShim");
        const nonDevShimPreserved = Object.is(globalThis.process, nonDevShim);
        globalThis.process = origProcess;

        const undefVerShim = { env: { ...origProcess.env }, versions: undefined };
        setGlobalProcess(undefVerShim);
        await awaitWithBound(mod.getMusicKit(), "undefVerShim");
        const undefVerShimDeleted = isGlobalProcessMissing();
        globalThis.process = origProcess;

        const nullVerShim = { env: { ...origProcess.env }, versions: null };
        setGlobalProcess(nullVerShim);
        await awaitWithBound(mod.getMusicKit(), "nullVerShim");
        const nullVerShimDeleted = isGlobalProcessMissing();
        globalThis.process = origProcess;

        const emptyVerObjShim = { env: { ...origProcess.env }, versions: {} };
        setGlobalProcess(emptyVerObjShim);
        await awaitWithBound(mod.getMusicKit(), "emptyVerObjShim");
        const emptyVerObjShimDeleted = isGlobalProcessMissing();
        globalThis.process = origProcess;

        const numNodeShim = { env: { ...origProcess.env }, versions: { node: 123 } };
        setGlobalProcess(numNodeShim);
        await awaitWithBound(mod.getMusicKit(), "numNodeShim");
        const numNodeShimDeleted = isGlobalProcessMissing();
        globalThis.process = origProcess;

        const fnShim = Object.assign(() => {}, {
          env: { ...origProcess.env },
          versions: { node: "20" },
        });
        setGlobalProcess(fnShim);
        await awaitWithBound(mod.getMusicKit(), "fnShim");
        const fnShimDeleted = isGlobalProcessMissing();
        globalThis.process = origProcess;

        const syncThrowRes = await awaitWithBound(mod.getMusicKit(), "syncThrowRes");
        globalThis.process = origProcess;

        // Case D: configure rejects asynchronously -> resets instance!
        window.MusicKit = {
          configure: async () => {
            throw new Error("async configure reject");
          },
        };
        const asyncRejectRes = await awaitWithBound(mod.getMusicKit(), "asyncRejectRes");
        globalThis.process = origProcess;
        const loadedStillNullOnFailure = mod.getLoadedMusicKit() === null;

        // Case E: concurrent getMusicKit() calls share one configure() & cache result
        const winner = makeMusicInstance({ storefrontId: "us" });
        window.MusicKit = {
          configure: async () => {
            configureCalls += 1;
            return winner;
          },
        };
        const [first, second] = await Promise.all([
          awaitWithBound(mod.getMusicKit(), "concurrent1"),
          awaitWithBound(mod.getMusicKit(), "concurrent2"),
        ]);
        const cachedThird = await awaitWithBound(mod.getMusicKit(), "cachedThird");
        const realProcessIntactInPreloadedPath =
          typeof globalThis.process === "object" &&
          typeof globalThis.process?.versions?.node === "string";

        observe("lifecycle", {
          missingGlobalErr: missingGlobalRes instanceof errMod.MusicKitSetupError,
          missingGlobalHasNoCause: hasNoCause(missingGlobalRes),
          missingConfigureErr: missingConfigureRes instanceof errMod.MusicKitSetupError,
          missingConfigureHasNoCause: hasNoCause(missingConfigureRes),
          nonDevShimPreserved,
          undefVerShimDeleted,
          nullVerShimDeleted,
          emptyVerObjShimDeleted,
          numNodeShimDeleted,
          fnShimDeleted,
          syncThrowErr: syncThrowRes instanceof errMod.MusicKitSetupError,
          syncThrowHasCause: hasErrorCause(syncThrowRes),
          asyncRejectErr: asyncRejectRes instanceof errMod.MusicKitSetupError,
          asyncRejectHasCause: hasErrorCause(asyncRejectRes),
          loadedStillNullOnFailure,
          concurrentSameInstance: first === winner && second === winner,
          cachedThirdSameInstance: cachedThird === winner,
          configureCallsAfterConcurrent: configureCalls,
          tokenCallsAfterConcurrent: tokenCalls,
          loadedMatchesWinner: mod.getLoadedMusicKit() === winner,
          realProcessIntactInPreloadedPath,
        });
      } catch (error) {
        observe("threw", String(error));
      } finally {
        vi.useRealTimers();
        vi.restoreAllMocks();
        globalThis.fetch = origFetch;
        globalThis.process = origProcess;
        if (origMusicKit === undefined) {
          delete window.MusicKit;
        } else {
          window.MusicKit = origMusicKit;
        }
        document.head.querySelectorAll("script").forEach((s) => s.remove());
      }
    }),
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_LIFECYCLE);
    }
    const obs = trace.find((o) => o.checkpoint === "lifecycle")?.value;
    if (!obs) {
      return violation("lifecycle", "missing lifecycle observation", L_LIFECYCLE);
    }
    return differs("lifecycle", L_LIFECYCLE, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "loadScript timeout leaks listener and script element",
      law: L_LIFECYCLE,
      history: { enumerated: "tokenFailureScriptTimeoutErrorAndRetry" },
      corrupt: () => [{ checkpoint: "lifecycle", value: { timeoutListenerRemoved: false } }],
    },
    {
      name: "removeViteProcessShim deletes real Node process in DEV",
      law: L_LIFECYCLE,
      history: { enumerated: "tokenFailureScriptTimeoutErrorAndRetry" },
      corrupt: () => [{ checkpoint: "lifecycle", value: { nodeProcessIntactAfterTimeout: false } }],
    },
  ],
});

// =====================================================================
// Property 2: MusicKit Catalog Queries, ISRC Lookup & Artwork Helper
// =====================================================================

const CATALOG_CASES = ["isrcAndSearchCatalog", "catalogSongsQueryAndBatching"] as const;

oracleProperty({
  id: "website/musickit-catalog-and-helpers",
  owns: [
    "src/lib/musickit.ts#findSongIdByIsrc",
    "src/lib/musickit.ts#searchSongs",
    "src/lib/musickit.ts#searchArtists",
    "src/lib/musickit.ts#catalogSongsQuery",
    "src/lib/musickit.ts#artworkUrl",
  ],
  law: {
    statement: L_CATALOG,
    authority: AUTHORITY,
    limits: "Uses stubbed window.MusicKit and fetch.",
  },
  histories: {
    enumerated: CATALOG_CASES.map((id) => ({ id })),
    states: [...CATALOG_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof CATALOG_CASES)[number] }) =>
    h.id === "isrcAndSearchCatalog"
      ? {
          art: "https://img/240x240/a240x240.jpg",
          blankIsrcRes: null,
          blankIsrcCalls: 0,
          hitId: "s-hit",
          hitPath: "/v1/catalog/us%2Fwest/songs",
          hitIsrc: "JP001",
          blankSfPath: "/v1/catalog/jp/songs",
          blankSfRes: null,
          undefSfPath: "/v1/catalog/jp/songs",
          undefSfRes: null,
          missingDataRes: null,
          emptyArrayDataRes: null,
          isrcAsyncErr: true,
          isrcAsyncErrHasCause: true,
          isrcSyncErr: true,
          isrcSyncErrHasCause: true,
          blankSearchResLen: 0,
          blankSpaceSearchResLen: 0,
          searchSongsCallsBeforeInit: 0,
          searchSetupErr: true,
          searchSetupErrName: "MusicKitSetupError",
          songsQueryTerm: "piano",
          songsQueryType: "songs",
          songsQueryLimit: 10,
          songsQueryLang: "ja",
          songsHitCount: 1,
          artistsQueryType: "artists",
          artistsHitName: "Artist 1",
          searchMissingResultsEmpty: true,
          searchUndefinedDataEmpty: true,
          searchMissingTypeEmpty: true,
          searchAsyncErr: true,
          searchAsyncErrName: "MusicKitRequestError",
          searchAsyncErrHasCause: true,
          searchSyncErr: true,
          reqErrMsg: "Apple Music のカタログを読めませんでした",
        }
      : {
          emptyEnabled: false,
          blankOnlyEnabled: false,
          normalizedKey: ["musickit", "songs", ["1", "2", "3"]],
          enabledValid: true,
          staleTime: 600_000,
          retry: false,
          emptyQueryResLen: 0,
          setupErrRejected: true,
          reqErrRejected: true,
          syncErrRejected: true,
          undefinedDataResLen: 0,
          batch100CallCount: 1,
          batch100ResLen: 100,
          batch205CallCount: 3,
          batch205Sizes: [100, 100, 5],
          batch205Langs: ["ja"],
          batch205ResLen: 205,
        },
  driver: async (h: { id: (typeof CATALOG_CASES)[number] }, observe) =>
    withDom(async () => {
      const origFetch = globalThis.fetch;
      const origProcess = globalThis.process;
      const origMusicKit = window.MusicKit;
      try {
        vi.resetModules();
        delete window.MusicKit;

        if (h.id === "isrcAndSearchCatalog") {
          let setupFail = true;
          let tokenFetchCalls = 0;
          globalThis.fetch = async () => {
            tokenFetchCalls += 1;
            if (setupFail) {
              return Response.json({ error: "token down" }, { status: 500 });
            }
            return Response.json({ token: "dev-jwt", expiresAt: 999_999 }, { status: 200 });
          };

          const isrcCalls: Array<{ path: string; isrc: string }> = [];
          const [mod, errMod] = await Promise.all([
            import("./musickit"),
            import("./musickit-errors"),
          ]);
          const art = mod.artworkUrl("https://img/{w}x{h}/a{w}x{h}.jpg", 240);

          // Blank ISRC must short-circuit before calling music.api.music
          const dummyMusic = makeMusicInstance({
            api: {
              music: makeMusicApi((path, query) => {
                isrcCalls.push({ path, isrc: String(query?.["filter[isrc]"] ?? "") });
                return { data: {} };
              }),
            },
          });
          const blankIsrcRes = await mod.findSongIdByIsrc(dummyMusic, "   ");
          const blankIsrcCalls = isrcCalls.length;

          const hitId = await mod.findSongIdByIsrc(
            makeMusicInstance({
              storefrontId: " us/west ",
              api: {
                music: makeMusicApi((path, query) => {
                  isrcCalls.push({ path, isrc: String(query?.["filter[isrc]"] ?? "") });
                  return { data: { data: [{ id: "s-hit" }] } };
                }),
              },
            }),
            "  JP001  ",
          );

          const blankSfRes = await mod.findSongIdByIsrc(
            makeMusicInstance({
              storefrontId: "   ",
              api: {
                music: makeMusicApi((path, query) => {
                  isrcCalls.push({ path, isrc: String(query?.["filter[isrc]"] ?? "") });
                  return { data: {} };
                }),
              },
            }),
            "JP002",
          );

          const undefSfRes = await mod.findSongIdByIsrc(
            makeMusicInstance({
              storefrontId: undefined,
              api: {
                music: makeMusicApi((path, query) => {
                  isrcCalls.push({ path, isrc: String(query?.["filter[isrc]"] ?? "") });
                  return { data: {} };
                }),
              },
            }),
            "JP002B",
          );

          const missingDataRes = await mod.findSongIdByIsrc(
            makeMusicInstance({ api: { music: makeMusicApi(() => ({ data: undefined })) } }),
            "JP003",
          );
          const emptyArrayDataRes = await mod.findSongIdByIsrc(
            makeMusicInstance({ api: { music: makeMusicApi(() => ({ data: { data: [] } })) } }),
            "JP003B",
          );
          const isrcAsyncErr = await mod.findSongIdByIsrc(
            makeMusicInstance({
              api: {
                music: async () => {
                  throw new Error("async err");
                },
              },
            }),
            "JP004",
          );
          const isrcSyncErr = await mod.findSongIdByIsrc(
            makeMusicInstance({
              api: {
                music: () => {
                  throw new Error("sync err");
                },
              },
            }),
            "JP005",
          );

          // Blank search terms short-circuit BEFORE calling getMusicKit()
          const blankSearch = await mod.searchSongs("");
          const blankSpaceSearch = await mod.searchArtists("   ");
          const searchSongsCallsBeforeInit = tokenFetchCalls;

          // Setup failure propagates MusicKitSetupError
          const searchSetupRes = await awaitWithBound(mod.searchSongs("yoasobi"), "searchSetupRes");

          // Configure valid MusicKit for catalog search checks
          setupFail = false;
          let searchMode:
            | "ok"
            | "missing"
            | "undefinedData"
            | "missingType"
            | "asyncErr"
            | "syncErr" = "ok";
          const searchQueries: Array<{
            path: string;
            query: Record<string, string | number> | undefined;
          }> = [];
          window.MusicKit = {
            configure: async () =>
              makeMusicInstance({
                api: {
                  music: makeMusicApi((path, query) => {
                    searchQueries.push({ path, query });
                    if (searchMode === "asyncErr") {
                      return Promise.reject(new Error("async search boom"));
                    }
                    if (searchMode === "syncErr") {
                      throw new Error("sync search boom");
                    }
                    if (searchMode === "undefinedData") {
                      return { data: undefined };
                    }
                    if (searchMode === "missingType") {
                      return { data: { results: {} } };
                    }
                    if (searchMode === "missing") {
                      return { data: {} };
                    }
                    if (query?.types === "songs") {
                      return { data: { results: { songs: { data: [makeSong("s1")] } } } };
                    }
                    return {
                      data: { results: { artists: { data: [makeArtist("a1", "Artist 1")] } } },
                    };
                  }),
                },
              }),
          };

          const songsRes = await awaitWithBound(mod.searchSongs("  piano  "), "songsRes");
          const artistsRes = await awaitWithBound(mod.searchArtists("Artist"), "artistsRes");
          searchMode = "missing";
          const searchMissingRes = await awaitWithBound(
            mod.searchSongs("empty"),
            "searchMissingRes",
          );
          searchMode = "undefinedData";
          const searchUndefinedDataRes = await awaitWithBound(
            mod.searchSongs("undef"),
            "searchUndefinedDataRes",
          );
          searchMode = "missingType";
          const searchMissingTypeRes = await awaitWithBound(
            mod.searchSongs("notype"),
            "searchMissingTypeRes",
          );
          searchMode = "asyncErr";
          const searchAsyncRes = await awaitWithBound(mod.searchSongs("err"), "searchAsyncRes");
          // Test synchronous throw from music.api.music directly
          vi.resetModules();
          window.MusicKit = {
            configure: async () =>
              makeMusicInstance({
                api: {
                  music: () => {
                    throw new Error("sync throw");
                  },
                },
              }),
          };
          const [syncMod, syncErrMod] = await Promise.all([
            import("./musickit"),
            import("./musickit-errors"),
          ]);
          const searchSyncRes = await awaitWithBound(syncMod.searchSongs("sync"), "searchSyncRes");

          observe("catalog", {
            art,
            blankIsrcRes,
            blankIsrcCalls,
            hitId,
            hitPath: isrcCalls[0]?.path,
            hitIsrc: isrcCalls[0]?.isrc,
            blankSfPath: isrcCalls[1]?.path,
            blankSfRes,
            undefSfPath: isrcCalls[2]?.path,
            undefSfRes,
            missingDataRes,
            emptyArrayDataRes,
            isrcAsyncErr: isrcAsyncErr instanceof errMod.MusicKitRequestError,
            isrcAsyncErrHasCause: hasErrorCause(isrcAsyncErr),
            isrcSyncErr: isrcSyncErr instanceof errMod.MusicKitRequestError,
            isrcSyncErrHasCause: hasErrorCause(isrcSyncErr),
            blankSearchResLen: Array.isArray(blankSearch) ? blankSearch.length : -1,
            blankSpaceSearchResLen: Array.isArray(blankSpaceSearch) ? blankSpaceSearch.length : -1,
            searchSongsCallsBeforeInit,
            searchSetupErr: searchSetupRes instanceof errMod.MusicKitSetupError,
            searchSetupErrName: searchSetupRes instanceof Error ? searchSetupRes.name : null,
            songsQueryTerm: searchQueries[0]?.query?.term,
            songsQueryType: searchQueries[0]?.query?.types,
            songsQueryLimit: searchQueries[0]?.query?.limit,
            songsQueryLang: searchQueries[0]?.query?.l,
            songsHitCount: Array.isArray(songsRes) ? songsRes.length : -1,
            artistsQueryType: searchQueries[1]?.query?.types,
            artistsHitName:
              Array.isArray(artistsRes) && artistsRes[0] ? artistsRes[0].attributes.name : null,
            searchMissingResultsEmpty:
              Array.isArray(searchMissingRes) && searchMissingRes.length === 0,
            searchUndefinedDataEmpty:
              Array.isArray(searchUndefinedDataRes) && searchUndefinedDataRes.length === 0,
            searchMissingTypeEmpty:
              Array.isArray(searchMissingTypeRes) && searchMissingTypeRes.length === 0,
            searchAsyncErr: searchAsyncRes instanceof errMod.MusicKitRequestError,
            searchAsyncErrName: searchAsyncRes instanceof Error ? searchAsyncRes.name : null,
            searchAsyncErrHasCause: hasErrorCause(searchAsyncRes),
            searchSyncErr: searchSyncRes instanceof syncErrMod.MusicKitRequestError,
            reqErrMsg: searchAsyncRes instanceof Error ? searchAsyncRes.message : null,
          });
          return;
        }

        // catalogSongsQueryAndBatching
        let tokenFail = true;
        globalThis.fetch = async () => {
          if (tokenFail) {
            return Response.json({ error: "token down" }, { status: 500 });
          }
          return Response.json({ token: "dev-jwt", expiresAt: 999_999 }, { status: 200 });
        };
        const [mod, errMod] = await Promise.all([
          import("./musickit"),
          import("./musickit-errors"),
        ]);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const emptyQ = mod.catalogSongsQuery([]);
        const blankQ = mod.catalogSongsQuery(["", "  "]);
        const normQ = mod.catalogSongsQuery([" 2 ", "1", "", "3", "2"]);
        const emptyQueryRes = await qc.fetchQuery({
          queryKey: emptyQ.queryKey,
          queryFn: emptyQ.queryFn,
        });

        // Setup error rejects queryFn with MusicKitSetupError
        const setupErrRejected = await awaitWithBound(
          qc.fetchQuery(normQ).then(
            () => false,
            (error: unknown) => error instanceof errMod.MusicKitSetupError,
          ),
          "setupErrRejected",
        );

        tokenFail = false;
        let musicMode: "ok" | "undefinedData" | "asyncErr" | "syncErr" = "asyncErr";
        const batchCalls: Array<Array<string>> = [];
        const batchQueryLangs: Array<unknown> = [];
        window.MusicKit = {
          configure: async () =>
            makeMusicInstance({
              api: {
                music: makeMusicApi((_path, query) => {
                  const rawIds = String(query?.ids ?? "");
                  const list = rawIds ? rawIds.split(",") : [];
                  batchCalls.push(list);
                  batchQueryLangs.push(query?.l);
                  if (musicMode === "syncErr") {
                    throw new Error("sync batch boom");
                  }
                  if (musicMode === "asyncErr") {
                    return Promise.reject(new Error("async batch boom"));
                  }
                  if (musicMode === "undefinedData") {
                    return Promise.resolve({ data: undefined });
                  }
                  return Promise.resolve({
                    data: { data: list.map((id) => makeSong(id)) },
                  });
                }),
              },
            }),
        };

        const reqErrRejected = await awaitWithBound(
          qc.fetchQuery(mod.catalogSongsQuery(["a"])).then(
            () => false,
            (error: unknown) => error instanceof errMod.MusicKitRequestError,
          ),
          "reqErrRejected",
        );

        musicMode = "syncErr";
        const syncErrRejected = await awaitWithBound(
          qc.fetchQuery(mod.catalogSongsQuery(["b"])).then(
            () => false,
            (error: unknown) => error instanceof errMod.MusicKitRequestError,
          ),
          "syncErrRejected",
        );

        musicMode = "undefinedData";
        const undefinedDataResRaw = await awaitWithBound(
          qc.fetchQuery(mod.catalogSongsQuery(["c"])),
          "undefinedDataRes",
        );
        if (typeof undefinedDataResRaw === "string") {
          observe("threw", undefinedDataResRaw);
          return;
        }
        const undefinedDataRes = undefinedDataResRaw;

        musicMode = "ok";
        batchCalls.length = 0;
        const ids100 = Array.from({ length: 100 }, (_, i) => `s-${String(i).padStart(3, "0")}`);
        const batch100ResRaw = await awaitWithBound(
          qc.fetchQuery(mod.catalogSongsQuery(ids100)),
          "batch100Res",
        );
        if (typeof batch100ResRaw === "string") {
          observe("threw", batch100ResRaw);
          return;
        }
        const batch100Res = batch100ResRaw;
        const batch100CallCount = batchCalls.length;

        batchCalls.length = 0;
        batchQueryLangs.length = 0;
        const ids205 = Array.from({ length: 205 }, (_, i) => `k-${String(i).padStart(3, "0")}`);
        const batch205ResRaw = await awaitWithBound(
          qc.fetchQuery(mod.catalogSongsQuery(ids205)),
          "batch205Res",
        );
        if (typeof batch205ResRaw === "string") {
          observe("threw", batch205ResRaw);
          return;
        }
        const batch205Res = batch205ResRaw;
        const batch205CallCount = batchCalls.length;
        const batch205Sizes = batchCalls.map((b) => b.length);
        const batch205Langs = Array.from(new Set(batchQueryLangs));

        observe("catalog", {
          emptyEnabled: emptyQ.enabled,
          blankOnlyEnabled: blankQ.enabled,
          normalizedKey: normQ.queryKey,
          enabledValid: normQ.enabled,
          staleTime: normQ.staleTime,
          retry: normQ.retry,
          emptyQueryResLen: emptyQueryRes.length,
          setupErrRejected,
          reqErrRejected,
          syncErrRejected,
          undefinedDataResLen: undefinedDataRes.length,
          batch100CallCount,
          batch100ResLen: batch100Res.length,
          batch205CallCount,
          batch205Sizes,
          batch205Langs,
          batch205ResLen: batch205Res.length,
        });
      } catch (error) {
        observe("threw", String(error));
      } finally {
        vi.useRealTimers();
        vi.restoreAllMocks();
        globalThis.fetch = origFetch;
        globalThis.process = origProcess;
        if (origMusicKit === undefined) {
          delete window.MusicKit;
        } else {
          window.MusicKit = origMusicKit;
        }
        document.head.querySelectorAll("script").forEach((s) => s.remove());
      }
    }),
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_CATALOG);
    }
    const obs = trace.find((o) => o.checkpoint === "catalog")?.value;
    if (!obs) {
      return violation("catalog", "missing catalog observation", L_CATALOG);
    }
    return differs("catalog", L_CATALOG, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "fetchSongsByIds sends >200 IDs in one unchunked request or crashes on undefined data",
      law: L_CATALOG,
      history: { enumerated: "catalogSongsQueryAndBatching" },
      corrupt: () => [{ checkpoint: "catalog", value: { batch205CallCount: 1 } }],
    },
  ],
});
