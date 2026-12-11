import { SignJWT, importPKCS8 } from "jose";
import { DeveloperTokenError } from "./errors.ts";
import { normalizePkcs8Pem } from "./private-key.ts";

// 開発者トークンの作り方は docs/adr/0010-sign-apple-music-developer-token-in-worker.md を参照。
const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;
const RENEW_BEFORE_SECONDS = 60 * 60;

export type DeveloperToken = { token: string; expiresAt: number };

/**
 * Apple Music API 用の開発者トークンを生成・キャッシュする関数を返す。
 * origin を渡すとそのオリジンに限定したトークンを、null なら制限なしの Worker 用トークンを発行する。
 */
export function createDeveloperTokenProvider({
  teamId,
  keyId,
  privateKeyPem,
  now = Date.now,
}: {
  teamId: string;
  keyId: string;
  privateKeyPem: string;
  now?: () => number;
}) {
  const normalizedPem = normalizePkcs8Pem(privateKeyPem);
  // 鍵の読み込みは非同期なので、最初に使うときに 1 回だけ行う。
  let privateKey: Promise<DeveloperTokenError | CryptoKey> | null = null;
  const loadPrivateKey = () => {
    privateKey ??= importPKCS8(normalizedPem, "ES256").catch(
      (error: unknown) => new DeveloperTokenError({ cause: error }),
    );
    return privateKey;
  };

  // キーはトークンの origin クレーム。Worker から Apple を呼ぶ用のトークンは空文字列。
  const cache = new Map<string, DeveloperToken>();

  return async function getDeveloperToken({ origin }: { origin: string | null }) {
    const scopedOrigin = origin === null ? null : origin.trim();
    if (scopedOrigin === "") {
      return new DeveloperTokenError({ cause: new Error("origin が空です") });
    }

    const nowSeconds = Math.floor(now() / 1000);
    const cacheKey = scopedOrigin ?? "";
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt - nowSeconds > RENEW_BEFORE_SECONDS) {
      return cached;
    }

    const key = await loadPrivateKey();
    if (key instanceof Error) {
      return key;
    }

    const expiresAt = nowSeconds + TOKEN_LIFETIME_SECONDS;
    const token = await new SignJWT(scopedOrigin ? { origin: [scopedOrigin] } : {})
      .setProtectedHeader({ alg: "ES256", kid: keyId })
      .setIssuer(teamId)
      .setIssuedAt(nowSeconds)
      .setExpirationTime(expiresAt)
      .sign(key)
      .catch((error: unknown) => new DeveloperTokenError({ cause: error }));
    if (token instanceof Error) {
      return token;
    }

    const entry = { token, expiresAt };
    cache.set(cacheKey, entry);
    return entry;
  };
}
