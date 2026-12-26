import type { AppleArtist, AppleSong } from "app-core";
import { MusicKitRequestError, MusicKitSetupError } from "app-core/playback";
import { client, readApi } from "./api.ts";
import { API_BASE_URL } from "./config.ts";
import { appFetch } from "./fetch.ts";

let cachedToken: { token: string; fetchedAt: number } | null = null;
const TOKEN_TTL_MS = 15 * 60 * 1000;

async function getDeveloperToken(): Promise<string | MusicKitSetupError> {
  if (cachedToken && Date.now() - cachedToken.fetchedAt < TOKEN_TTL_MS) {
    return cachedToken.token;
  }
  const result = await readApi(client.api.music.token.$get());
  if (result instanceof Error) {
    return new MusicKitSetupError({ cause: result });
  }
  cachedToken = { token: result.token, fetchedAt: Date.now() };
  return result.token;
}

type AppleSearchResponse = {
  data?: Array<AppleSong>;
  results?: {
    songs?: { data?: Array<AppleSong> };
    artists?: { data?: Array<AppleArtist> };
  };
};

function isAppleSearchResponse(value: unknown): value is AppleSearchResponse {
  return typeof value === "object" && value !== null;
}

async function queryAppleMusic(
  path: string,
  signal: AbortSignal,
): Promise<AppleSearchResponse | MusicKitSetupError | MusicKitRequestError> {
  const token = await getDeveloperToken();
  if (token instanceof Error) {
    return token;
  }
  const res = await appFetch(`https://api.music.apple.com${path}`, {
    // API が発行するトークンは API のオリジンでだけ使える（ADR 0010）。ネイティブの通信は Origin を送らないため、明示する。
    headers: { Authorization: `Bearer ${token}`, Origin: API_BASE_URL },
    signal,
  }).catch((error: unknown) => new MusicKitRequestError({ cause: error }));

  if (res instanceof Error) {
    return res;
  }
  if (!res.ok) {
    return new MusicKitRequestError({ cause: new Error(`Apple Music HTTP ${res.status}`) });
  }
  const raw: unknown = await res
    .json()
    .catch((error: unknown) => new MusicKitRequestError({ cause: error }));
  if (raw instanceof MusicKitRequestError) {
    return raw;
  }
  return isAppleSearchResponse(raw) ? raw : {};
}

export async function searchAppleSongs(
  term: string,
  signal: AbortSignal,
): Promise<Array<AppleSong> | MusicKitSetupError | MusicKitRequestError> {
  const trimmed = term.trim();
  if (!trimmed) {
    return [];
  }
  const encoded = encodeURIComponent(trimmed);
  const data = await queryAppleMusic(
    `/v1/catalog/jp/search?term=${encoded}&types=songs&limit=12`,
    signal,
  );
  if (data instanceof Error) {
    return data;
  }
  return data.results?.songs?.data ?? [];
}

const CATALOG_SONGS_BATCH_SIZE = 100;

/** カタログの曲を Apple Music の ID でまとめて取得する。試聴の URL とジャケットの色が入る（web の fetchSongsByIds と同じ）。 */
export async function fetchAppleSongsByIds(
  ids: ReadonlyArray<string>,
  signal: AbortSignal,
): Promise<Array<AppleSong> | MusicKitSetupError | MusicKitRequestError> {
  const songs: Array<AppleSong> = [];
  for (let i = 0; i < ids.length; i += CATALOG_SONGS_BATCH_SIZE) {
    const chunk = ids.slice(i, i + CATALOG_SONGS_BATCH_SIZE).map(encodeURIComponent);
    const data = await queryAppleMusic(`/v1/catalog/jp/songs?ids=${chunk.join(",")}&l=ja`, signal);
    if (data instanceof Error) {
      return data;
    }
    songs.push(...(data.data ?? []));
  }
  return songs;
}
