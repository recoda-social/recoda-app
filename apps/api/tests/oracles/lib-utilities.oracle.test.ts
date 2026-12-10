/**
 * This oracle owns utility modules (`src/lib/log.ts`, `src/lib/env.ts`,
 * `src/lib/find-or-create.ts`) and Apple Music key/token helpers
 * (`src/lib/apple-music/private-key.ts`, and in Step 3 `token-provider.ts`).
 *
 * ```ts
 * redactError(error)                  // -> PII-safe error tree bounded by MAX_DEPTH=8
 * requireEnv(name)                    // -> non-empty env value | Error
 * findOrCreate / insertOrFindExisting // -> find-first / insert-then-find coordination
 * normalizePkcs8Pem(value)            // -> canonical PKCS#8 PEM importable by ES256
 * ```
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { DrizzleQueryError } from "drizzle-orm";
import { createTaggedError } from "errore";
import { decodeProtectedHeader, exportPKCS8, importPKCS8, jwtVerify } from "jose";
import { vi } from "vite-plus/test";
import { DeveloperTokenError } from "../../src/lib/apple-music/errors.ts";

const AUTHORITY =
  "apps/api/src/lib/log.ts; apps/api/src/lib/env.ts; apps/api/src/lib/find-or-create.ts; " +
  "apps/api/src/lib/apple-music/private-key.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: prevent PII leak in redactError via stack replace before Caused-by split with dollar-safe replacer, and handle escaped CRLF in normalizePkcs8Pem.";

const L_LOG =
  "L1 redactError strips bound SQL params (even with newlines or $ tokens), bounds cause depth at 8, and log* delegate to console";
const L_ENV =
  "L2 requireEnv returns non-empty env values and throws descriptive Error on missing or blank values";
const L_FOC =
  "L3 findOrCreate and insertOrFindExisting coordinate lookup, creation, and conflict fallback";
const L_PEM =
  "L4 normalizePkcs8Pem normalizes escaped newlines/CRLF, quotes, whitespace, and missing headers into valid ES256 PKCS#8 PEM";

class SampleTagError extends createTaggedError({
  name: "SampleTagError",
  message: "タグ付きエラー $code",
}) {}

let cachedKeyPairPromise: Promise<{ pem: string; publicKey: CryptoKey }> | null = null;
function getTestKeyPair(): Promise<{ pem: string; publicKey: CryptoKey }> {
  cachedKeyPairPromise ??= (async () => {
    const { privateKey, publicKey } = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const pem = await exportPKCS8(privateKey);
    return { pem, publicKey };
  })();
  return cachedKeyPairPromise;
}
async function getTestPem(): Promise<string> {
  return (await getTestKeyPair()).pem;
}

// =====================================================================
// Property 1: redactError / logInfo / logError / logWarning
// =====================================================================

type LogCaseId = "redactionAndDepth" | "consoleWrappers";
const LOG_CASES: ReadonlyArray<LogCaseId> = ["redactionAndDepth", "consoleWrappers"];

oracleProperty({
  id: "lib/log-redact-and-wrappers",
  owns: ["src/lib/log.ts"],
  law: {
    statement: String.raw`redactError serializes non-Errors cleanly, strips bound parameter values from DrizzleQueryError message and stack even when parameters contain '\nCaused by:' or SQL contains '$&', truncates recursive causes at MAX_DEPTH=8 without infinite loops, and logInfo/logError/logWarning forward to console.`,
    authority: AUTHORITY,
    limits: "Mocks console methods while asserting wrapper forwarding.",
  },
  histories: {
    enumerated: LOG_CASES.map((id) => ({ id })),
    states: [...LOG_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: LogCaseId }, observe) => {
    try {
      const { redactError, logInfo, logError, logWarning } = await import("../../src/lib/log.ts");

      if (h.id === "redactionAndDepth") {
        const primNum = redactError(42);
        const primStr = redactError("raw-str");

        const query1 = "insert into post_ip_logs (post_id, ip_address) values (?, ?)";
        const qErrNormal = new DrizzleQueryError(
          query1,
          ["p1", "203.0.113.1"],
          new Error("SQLITE_BUSY"),
        );
        const taggedNormal = new SampleTagError({ code: "E1", cause: qErrNormal });
        const redTagged = redactError(taggedNormal);
        const redNormal = JSON.stringify(redTagged);
        const redStackOk =
          typeof redTagged === "object" &&
          typeof redTagged.stack === "string" &&
          redTagged.stack.includes("SampleTagError") &&
          typeof redTagged.cause === "object" &&
          typeof redTagged.cause.stack === "string" &&
          redTagged.cause.stack.includes(query1) &&
          !redTagged.cause.stack.includes("\nCaused by:");

        // Param contains "\nCaused by:" — stack replacement MUST still strip params
        const qErrNewlineCausedBy = new DrizzleQueryError(
          query1,
          ["p2", "203.0.113.9\nCaused by: fake"],
          new Error("SQLITE_BUSY"),
        );
        const redNewline = JSON.stringify(redactError(qErrNewlineCausedBy));

        // SQL contains "$&" — String.prototype.replace must not re-expand matched error.message
        const queryDollar = "select $& as x from t where ip = ?";
        const qErrDollar = new DrizzleQueryError(
          queryDollar,
          ["203.0.113.8"],
          new Error("SQLITE_BUSY"),
        );
        const redDollar = JSON.stringify(redactError(qErrDollar));

        // Missing stack property
        const noStackErr = new Error("no-stack");
        noStackErr.stack = undefined;
        const redNoStack = redactError(noStackErr);

        // Depth boundary: chain of 10 errors -> depth=0..7 recurse, depth=8 stops with cause: undefined
        const chain: Array<Error> = Array.from({ length: 10 }, (_, i) => new Error(`lvl-${i}`));
        for (let i = 0; i < chain.length - 1; i++) {
          chain[i].cause = chain[i + 1];
        }
        const redChain = redactError(chain[0]);
        let depthCount = 0;
        let cur: unknown = redChain;
        while (
          cur &&
          typeof cur === "object" &&
          "cause" in cur &&
          (cur as { cause?: unknown }).cause !== undefined
        ) {
          depthCount += 1;
          cur = (cur as { cause?: unknown }).cause;
        }
        const leafMsg =
          cur && typeof cur === "object" && "message" in cur && typeof cur.message === "string"
            ? cur.message
            : "";

        // Cyclic cause terminates without throwing
        const a = new Error("cyc-a");
        const b = new Error("cyc-b", { cause: a });
        a.cause = b;
        const cyclicSafe = JSON.stringify(redactError(a));

        observe("log", {
          ok:
            primNum === "42" &&
            primStr === "raw-str" &&
            redStackOk &&
            !redNormal.includes("203.0.113.1") &&
            !redNormal.includes("\nCaused by:") &&
            redNormal.includes(query1) &&
            redNormal.includes("タグ付きエラー E1") &&
            redNormal.includes("SQLITE_BUSY") &&
            !redNewline.includes("203.0.113.9") &&
            redNewline.includes(query1) &&
            !redDollar.includes("203.0.113.8") &&
            redDollar.includes(queryDollar) &&
            typeof redNoStack === "object" &&
            redNoStack.stack === undefined &&
            depthCount === 8 &&
            leafMsg === "lvl-8" &&
            cyclicSafe.includes("cyc-a"),
        });
        return;
      }

      // consoleWrappers
      const infoCalls: Array<Array<unknown>> = [];
      const errCalls: Array<Array<unknown>> = [];
      const warnCalls: Array<Array<unknown>> = [];
      const logSpy = vi.spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
        infoCalls.push(args);
      });
      const errSpy = vi.spyOn(console, "error").mockImplementation((...args: Array<unknown>) => {
        errCalls.push(args);
      });
      const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args: Array<unknown>) => {
        warnCalls.push(args);
      });
      try {
        const qErr = new DrizzleQueryError("select ? as p", ["secret-ip"], new Error("fail"));
        logInfo("hello", 123);
        logError(qErr);
        logWarning("rate limit", qErr);

        observe("log", {
          ok:
            infoCalls.length === 1 &&
            infoCalls[0][0] === "hello" &&
            infoCalls[0][1] === 123 &&
            errCalls.length === 1 &&
            !JSON.stringify(errCalls[0][0]).includes("secret-ip") &&
            JSON.stringify(errCalls[0][0]).includes("select ? as p") &&
            warnCalls.length === 1 &&
            warnCalls[0][0] === "rate limit" &&
            !JSON.stringify(warnCalls[0][1]).includes("secret-ip"),
        });
      } finally {
        logSpy.mockRestore();
        errSpy.mockRestore();
        warnSpy.mockRestore();
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_LOG);
    }
    const obs = trace.find((o) => o.checkpoint === "log")?.value;
    if (!obs) {
      return violation("log", "missing log observation", L_LOG);
    }
    return differs("log", L_LOG, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: String.raw`redactError leaks IP parameter when value contains '\nCaused by:'`,
      law: L_LOG,
      history: { enumerated: "redactionAndDepth" },
      corrupt: () => [{ checkpoint: "log", value: { ok: false } }],
    },
  ],
});

/** Runs `run` and returns the Error it throws, or null when it does not throw an Error. */
function errorThrownBy(run: () => void): Error | null {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error : null;
  }
  return null;
}

// =====================================================================
// Property 2: requireEnv
// =====================================================================

const ENV_CASES = ["setAndMissingAndEmpty"] as const;

oracleProperty({
  id: "lib/require-env",
  owns: ["src/lib/env.ts"],
  law: {
    statement:
      "requireEnv returns exact string value when present and non-empty, and throws an Error mentioning the variable name when missing or empty.",
    authority: AUTHORITY,
    limits: "Mutates a dedicated test key on process.env and restores it in finally.",
  },
  histories: {
    enumerated: ENV_CASES.map((id) => ({ id })),
    states: [...ENV_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    const KEY = "RECODA_ORACLE_TEST_ENV_KEY";
    const hadKey = Object.hasOwn(process.env, KEY);
    const prev = process.env[KEY];
    try {
      const { requireEnv } = await import("../../src/lib/env.ts");

      delete process.env[KEY];
      const missingErr = errorThrownBy(() => {
        requireEnv(KEY);
      });

      process.env[KEY] = "";
      const emptyErr = errorThrownBy(() => {
        requireEnv(KEY);
      });

      process.env[KEY] = "present-value";
      const val = requireEnv(KEY);

      observe("env", {
        ok:
          missingErr instanceof Error &&
          missingErr.message.includes(KEY) &&
          emptyErr instanceof Error &&
          emptyErr.message.includes(KEY) &&
          val === "present-value",
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      if (hadKey) {
        process.env[KEY] = prev;
      } else {
        delete process.env[KEY];
      }
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ENV);
    }
    const obs = trace.find((o) => o.checkpoint === "env")?.value;
    if (!obs) {
      return violation("env", "missing env observation", L_ENV);
    }
    return differs("env", L_ENV, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 3: findOrCreate & insertOrFindExisting
// =====================================================================

const FOC_CASES = ["allCoordinationBranches"] as const;

oracleProperty({
  id: "lib/find-or-create",
  owns: ["src/lib/find-or-create.ts"],
  law: {
    statement:
      "findOrCreate returns existing non-null results without calling create and delegates null to create; insertOrFindExisting returns insert Error without calling find/missing, returns inserted row when present, falls back to find on empty insert, and calls missing only when find returns null.",
    authority: AUTHORITY,
    limits: "Uses pure in-memory stub callbacks.",
  },
  histories: {
    enumerated: FOC_CASES.map((id) => ({ id })),
    states: [...FOC_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const { findOrCreate, insertOrFindExisting } =
        await import("../../src/lib/find-or-create.ts");

      let createCalls = 0;
      const foundRow = { id: "row-1" };
      const rFound = await findOrCreate({
        find: async () => foundRow,
        create: async () => {
          createCalls += 1;
          return { id: "new" };
        },
      });
      const findErr = new Error("find fail");
      const rFindErr = await findOrCreate({
        find: async () => findErr,
        create: async () => {
          createCalls += 1;
          return { id: "new" };
        },
      });
      const rCreated = await findOrCreate({
        find: async () => null,
        create: async () => {
          createCalls += 1;
          return { id: "created-1" };
        },
      });

      const insErr = new Error("ins fail");
      const missingErr = new Error("missing row");
      let findCalls = 0;
      let missingCalls = 0;

      const iErr = await insertOrFindExisting({
        insert: async () => insErr,
        find: async () => {
          findCalls += 1;
          return foundRow;
        },
        missing: () => {
          missingCalls += 1;
          return missingErr;
        },
      });
      const iInserted = await insertOrFindExisting({
        insert: async () => [foundRow],
        find: async () => {
          findCalls += 1;
          return { id: "other" };
        },
        missing: () => {
          missingCalls += 1;
          return missingErr;
        },
      });
      const countsAfterDirect = findCalls === 0 && missingCalls === 0;

      const iFallbackHit = await insertOrFindExisting({
        insert: async () => [] as Array<{ id: string }>,
        find: async () => {
          findCalls += 1;
          return foundRow;
        },
        missing: () => {
          missingCalls += 1;
          return missingErr;
        },
      });
      const iFallbackMissing = await insertOrFindExisting({
        insert: async () => [] as Array<{ id: string }>,
        find: async () => {
          findCalls += 1;
          return null;
        },
        missing: () => {
          missingCalls += 1;
          return missingErr;
        },
      });

      observe("foc", {
        ok:
          createCalls === 1 &&
          rFound === foundRow &&
          rFindErr === findErr &&
          rCreated.id === "created-1" &&
          countsAfterDirect &&
          iErr === insErr &&
          iInserted === foundRow &&
          iFallbackHit === foundRow &&
          iFallbackMissing === missingErr &&
          findCalls === 2 &&
          missingCalls === 1,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_FOC);
    }
    const obs = trace.find((o) => o.checkpoint === "foc")?.value;
    if (!obs) {
      return violation("foc", "missing foc observation", L_FOC);
    }
    return differs("foc", L_FOC, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 4: normalizePkcs8Pem
// =====================================================================

const PEM_CASES = ["variantsAndCrlfAndHeaders"] as const;

oracleProperty({
  id: "apple-music/private-key-pem",
  owns: ["src/lib/apple-music/private-key.ts"],
  law: {
    statement: String.raw`normalizePkcs8Pem decodes escaped \n and \r, extracts the Base64 body between BEGIN/END headers (with FOOTER searched after HEADER), strips non-Base64 characters, wraps at 64 chars with trailing newline, and keeps valid P-256 keys importable by jose importPKCS8.`,
    authority: AUTHORITY,
    limits: "Uses generated WebCrypto P-256 PKCS#8 PEM and jose importPKCS8.",
  },
  histories: {
    enumerated: PEM_CASES.map((id) => ({ id })),
    states: [...PEM_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const { normalizePkcs8Pem } = await import("../../src/lib/apple-music/private-key.ts");
      const pem = await getTestPem();
      const canonical = normalizePkcs8Pem(pem);
      const bodyOnly = pem
        .split("\n")
        .filter((line) => line && !line.startsWith("-----"))
        .join("");

      const variants = [
        pem,
        `"${pem}"`,
        `  ${pem}\n\n`,
        pem.replaceAll("\n", String.raw`\n`),
        pem.replaceAll("\n", String.raw`\r\n`),
        pem.replaceAll("\n", " "),
        bodyOnly,
        `-----END PRIVATE KEY-----\nJUNKDATA\n${pem}`,
        `-----BEGIN PRIVATE KEY-----\n${bodyOnly}`,
      ];

      const allMatchCanonical = variants.every((v) => normalizePkcs8Pem(v) === canonical);
      const importOk = await importPKCS8(
        normalizePkcs8Pem(pem.replaceAll("\n", String.raw`\r\n`)),
        "ES256",
      ).then(
        () => true,
        () => false,
      );
      const lines = canonical.split("\n");
      const lineWrappingOk =
        lines[0] === "-----BEGIN PRIVATE KEY-----" &&
        lines.at(-2) === "-----END PRIVATE KEY-----" &&
        lines.at(-1) === "" &&
        lines.slice(1, -3).every((l) => l.length === 64);
      const emptyNormalized = normalizePkcs8Pem("");

      observe("pem", {
        ok:
          allMatchCanonical &&
          importOk &&
          lineWrappingOk &&
          emptyNormalized === "-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----\n",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_PEM);
    }
    const obs = trace.find((o) => o.checkpoint === "pem")?.value;
    if (!obs) {
      return violation("pem", "missing pem observation", L_PEM);
    }
    return differs("pem", L_PEM, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: String.raw`normalizePkcs8Pem leaves literal 'r' from escaped \r\n in base64 body`,
      law: L_PEM,
      history: { enumerated: "variantsAndCrlfAndHeaders" },
      corrupt: () => [{ checkpoint: "pem", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 5: createDeveloperTokenProvider
// =====================================================================

const L_TOK =
  "L5 createDeveloperTokenProvider mints ES256 JWTs scoped by origin, rejects blank origins, renews at 3600s boundary, and wraps key/sign faults";

const TOKEN_CASES = ["jwtClaimsCacheAndBoundary", "invalidKeyAndSignFaults"] as const;

oracleProperty({
  id: "apple-music/token-provider",
  owns: ["src/lib/apple-music/token-provider.ts"],
  law: {
    statement:
      "createDeveloperTokenProvider rejects empty/whitespace origin strings, mints ES256 JWTs with iss/kid/iat/exp (and origin array only when non-null), isolates caches between null and trimmed origins, reuses tokens strictly when remaining > 3600s, and converts key/sign failures into DeveloperTokenError.",
    authority: AUTHORITY,
    limits: "Uses generated WebCrypto P-256 keypair and injected deterministic clock.",
  },
  histories: {
    enumerated: TOKEN_CASES.map((id) => ({ id })),
    states: [...TOKEN_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof TOKEN_CASES)[number] }, observe) => {
    try {
      const { createDeveloperTokenProvider } =
        await import("../../src/lib/apple-music/token-provider.ts");
      const { pem, publicKey } = await getTestKeyPair();

      if (h.id === "jwtClaimsCacheAndBoundary") {
        let nowMs = 1_700_000_000_000;
        const getToken = createDeveloperTokenProvider({
          teamId: "TEAM123",
          keyId: "KEY456",
          privateKeyPem: pem.replaceAll("\n", String.raw`\r\n`),
          now: () => nowMs,
        });

        // Blank non-null origins must fail without minting or polluting null cache
        const emptyErr = await getToken({ origin: "" });
        const wsErr = await getToken({ origin: "   " });

        // Worker token (origin: null)
        const workerTok = await getToken({ origin: null });
        if (workerTok instanceof Error) {
          observe("tok", { ok: false });
          return;
        }
        const workerHeader = decodeProtectedHeader(workerTok.token);
        const workerVerified = await jwtVerify(workerTok.token, publicKey, {
          currentDate: new Date(nowMs),
        });

        // Browser origin token (trimmed, isolated cache entry)
        const originTok = await getToken({ origin: "  https://app.example.com  " });
        if (originTok instanceof Error) {
          observe("tok", { ok: false });
          return;
        }
        const originVerified = await jwtVerify(originTok.token, publicKey, {
          currentDate: new Date(nowMs),
        });
        const otherOriginTok = await getToken({ origin: "https://other.example.com" });
        if (otherOriginTok instanceof Error) {
          observe("tok", { ok: false });
          return;
        }
        const otherVerified = await jwtVerify(otherOriginTok.token, publicKey, {
          currentDate: new Date(nowMs),
        });

        // Cached at remaining = 3601s (> 3600)
        nowMs = (workerTok.expiresAt - 3601) * 1000;
        const workerCached = await getToken({ origin: null });
        const workerCachedExact = await getToken({ origin: null });
        // Trimmed cache hit on same origin (within same valid window)
        const originStillCached = await getToken({ origin: "https://app.example.com" });

        // Renewed at exact remaining = 3600s (not > 3600)
        nowMs = (workerTok.expiresAt - 3600) * 1000;
        const workerRenewed = await getToken({ origin: null });

        observe("tok", {
          ok:
            emptyErr instanceof DeveloperTokenError &&
            emptyErr.cause instanceof Error &&
            wsErr instanceof DeveloperTokenError &&
            wsErr.cause instanceof Error &&
            workerHeader.alg === "ES256" &&
            workerHeader.kid === "KEY456" &&
            workerVerified.payload.iss === "TEAM123" &&
            workerVerified.payload.iat === 1_700_000_000 &&
            workerVerified.payload.exp === 1_700_043_200 &&
            !("origin" in workerVerified.payload) &&
            workerTok.expiresAt === 1_700_043_200 &&
            originTok.token !== workerTok.token &&
            Array.isArray(originVerified.payload.origin) &&
            originVerified.payload.origin.join(",") === "https://app.example.com" &&
            otherOriginTok.token !== originTok.token &&
            otherOriginTok.token !== workerTok.token &&
            Array.isArray(otherVerified.payload.origin) &&
            otherVerified.payload.origin.join(",") === "https://other.example.com" &&
            workerCached === workerTok &&
            workerCachedExact === workerTok &&
            !(workerRenewed instanceof Error) &&
            workerRenewed.token !== workerTok.token &&
            workerRenewed.expiresAt === workerTok.expiresAt - 3600 + 43_200 &&
            !(originStillCached instanceof Error) &&
            originStillCached === originTok &&
            originStillCached !== workerTok,
        });
        return;
      }

      // invalidKeyAndSignFaults
      const badProvider = createDeveloperTokenProvider({
        teamId: "T",
        keyId: "K",
        privateKeyPem: "not-a-valid-pem",
        now: () => 1_700_000_000_000,
      });
      const keyErr1 = await badProvider({ origin: null });
      const keyErr2 = await badProvider({ origin: "https://a.example" });

      // Default now parameter + crypto.subtle.sign failure
      const goodProvider = createDeveloperTokenProvider({
        teamId: "T",
        keyId: "K",
        privateKeyPem: pem,
      });
      const origSign = crypto.subtle.sign.bind(crypto.subtle);
      const signBoom = new Error("kms down");
      crypto.subtle.sign = async () => {
        throw signBoom;
      };
      try {
        const signErr = await goodProvider({ origin: null });
        observe("tok", {
          ok:
            keyErr1 instanceof DeveloperTokenError &&
            keyErr1.cause instanceof Error &&
            keyErr2 instanceof DeveloperTokenError &&
            keyErr1 === keyErr2 &&
            signErr instanceof DeveloperTokenError &&
            signErr.cause === signBoom,
        });
      } finally {
        crypto.subtle.sign = origSign;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_TOK);
    }
    const obs = trace.find((o) => o.checkpoint === "tok")?.value;
    if (!obs) {
      return violation("tok", "missing tok observation", L_TOK);
    }
    return differs("tok", L_TOK, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "createDeveloperTokenProvider treats blank origin as unrestricted null token",
      law: L_TOK,
      history: { enumerated: "jwtClaimsCacheAndBoundary" },
      corrupt: () => [{ checkpoint: "tok", value: { ok: false } }],
    },
  ],
});
