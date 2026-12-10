import { fetchCatalogArtist, fetchCatalogSong } from "./catalog.ts";
import type { DeveloperToken } from "./token-provider.ts";
import type { DeveloperTokenError } from "./errors.ts";

export type GetDeveloperToken = (args: {
  origin: string | null;
}) => Promise<DeveloperTokenError | DeveloperToken>;

/** Worker / テスト共通の Apple Music クライアントを組み立てる。 */
export function createAppleMusicClient({
  getDeveloperToken,
}: {
  getDeveloperToken: GetDeveloperToken;
}) {
  return {
    getDeveloperToken,
    fetchSong: async (songId: string) => {
      const token = await getDeveloperToken({ origin: null });
      if (token instanceof Error) {
        return token;
      }
      return fetchCatalogSong({ songId, developerToken: token.token });
    },
    fetchArtist: async (artistId: string) => {
      const token = await getDeveloperToken({ origin: null });
      if (token instanceof Error) {
        return token;
      }
      return fetchCatalogArtist({ artistId, developerToken: token.token });
    },
  };
}

export type AppleMusicClient = ReturnType<typeof createAppleMusicClient>;
