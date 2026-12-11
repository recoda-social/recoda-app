import { requireEnv } from "../env.ts";
import { createDeveloperTokenProvider } from "./token-provider.ts";

export type { DeveloperToken } from "./token-provider.ts";

const provider = createDeveloperTokenProvider({
  teamId: requireEnv("APPLE_TEAM_ID"),
  keyId: requireEnv("APPLE_KEY_ID"),
  privateKeyPem: requireEnv("APPLE_MUSIC_PRIVATE_KEY"),
});

/**
 * Apple Music API の開発者トークンを返す。
 * origin を渡すと、そのオリジンのブラウザからだけ使えるトークンになる（MusicKit JS 用）。
 */
export const getDeveloperToken = (args: { origin: string | null }) => provider(args);
