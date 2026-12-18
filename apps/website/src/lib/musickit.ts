import { queryOptions } from "@tanstack/react-query";
import { client, readApi } from "#/lib/api";
import { MusicKitRequestError, MusicKitSetupError } from "#/lib/musickit-errors";
import { toQueryFn } from "#/lib/query";

// MusicKit on the Web（v3）のうち、この画面で使う部分だけの型。
// https://js-cdn.music.apple.com/musickit/v3/docs/

/** Apple Music API のカタログのリソース（曲、アーティストなど）。 */
type CatalogResource<Attributes> = { id: string; attributes: Attributes };

/** Apple Music API のジャケット画像と代表色（# なしの 6 桁 16 進数）。 */
export type AppleArtwork = {
  url: string;
  bgColor?: string;
  textColor1?: string;
  textColor2?: string;
  textColor3?: string;
  textColor4?: string;
};

/** Apple Music API のカタログの曲（使う属性だけ）。 */
export type AppleSong = CatalogResource<{
  name: string;
  artistName: string;
  albumName?: string;
  artwork?: AppleArtwork;
  durationInMillis?: number;
  isrc?: string;
  url?: string;
  /** 試聴用の音源（約 30 秒）。 */
  previews?: Array<{ url: string }>;
}>;

/** Apple Music API のカタログのアーティスト（使う属性だけ）。 */
export type AppleArtist = CatalogResource<{
  name: string;
  artwork?: AppleArtwork;
  genreNames?: Array<string>;
}>;

export type MusicKitInstance = {
  isAuthorized: boolean;
  isPlaying?: boolean;
  queueIsEmpty?: boolean;
  queue?: { items?: Array<unknown>; isEmpty?: boolean };
  storefrontId?: string;
  playbackState?: number;
  currentPlaybackTime?: number;
  currentPlaybackDuration?: number;
  authorize: () => Promise<string | undefined>;
  unauthorize: () => Promise<void>;
  setQueue: (options: { song: string; startPlaying?: boolean }) => Promise<void>;
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  seekToTime: (time: number) => Promise<void>;
  addEventListener: (event: string, listener: (event: unknown) => void) => void;
  removeEventListener: (event: string, listener: (event: unknown) => void) => void;
  api: {
    music: <T>(path: string, query?: Record<string, string | number>) => Promise<{ data: T }>;
  };
};

declare global {
  interface Window {
    MusicKit?: {
      PlaybackStates?: {
        none: number;
        loading: number;
        playing: number;
        paused: number;
        stopped: number;
        ended: number;
        seeking: number;
        waiting: number;
        stalled: number;
        completed: number;
      };
      configure: (options: {
        developerToken: string;
        app: { name: string; build: string };
      }) => Promise<MusicKitInstance>;
    };
  }
}

const SCRIPT_URL = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";

const LOAD_TIMEOUT_MS = 15_000;

/**
 * 開発サーバーでは、Vite が define の値（TanStack Router のプラグインが足す process.env.TSS_INLINE_CSS_ENABLED）を
 * globalThis.process に置く。musickit.js は初期読み込み時だけでなく configure() や setQueue() で
 * プレイヤーのモジュールを遅延ロードするときも process があると Node.js 環境だと誤認し、
 * 再生機能が初期化されない。本番ビルドでは process は置かれないため、開発時のみ削除したままにする。
 */
function removeViteProcessShim() {
  const scope = globalThis as { process?: unknown };
  if (!import.meta.env.DEV || scope.process === undefined) {
    return;
  }
  // ユニットテストや SSR の本物の Node.js process は消さない。
  const proc = scope.process;
  if (
    typeof proc === "object" &&
    proc !== null &&
    "versions" in proc &&
    typeof proc.versions === "object" &&
    proc.versions !== null &&
    "node" in proc.versions &&
    typeof proc.versions.node === "string"
  ) {
    return;
  }
  delete scope.process;
}

/**
 * musickit.js を読み込む。MusicKit の準備ができると document に musickitloaded が発火する。
 * 発火しないまま待ち続けないよう、一定の時間で失敗にする。
 */
const loadScript = () =>
  new Promise<void>((resolve, reject) => {
    removeViteProcessShim();
    if (typeof window.MusicKit?.configure === "function") {
      resolve();
      return;
    }
    const script = document.createElement("script");
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener("musickitloaded", onLoaded);
      script.onerror = null;
    };
    const timer = setTimeout(() => {
      cleanup();
      script.remove();
      reject(new Error("MusicKit の準備ができませんでした。再読み込みしてください"));
    }, LOAD_TIMEOUT_MS);
    document.addEventListener("musickitloaded", onLoaded, { once: true });
    script.src = SCRIPT_URL;
    script.async = true;
    // CDN は CORS を許可している。crossOrigin を付けると、スクリプト内の例外の内容がコンソールに出る。
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      cleanup();
      script.remove();
      reject(new Error("MusicKit を読み込めませんでした"));
    };
    document.head.append(script);
  });

let instance: Promise<MusicKitSetupError | MusicKitInstance> | null = null;
let loadedInstance: MusicKitInstance | null = null;

/** すでに初期化済みの MusicKit を同期的に返す。Safari でクリック直後に呼ぶために使う。 */
export function getLoadedMusicKit() {
  return loadedInstance;
}

async function setUpMusicKit(): Promise<MusicKitSetupError | MusicKitInstance> {
  const body = await readApi(client.api.music.token.$get());
  if (body instanceof Error) {
    return new MusicKitSetupError({ cause: body });
  }
  const loaded = await loadScript().catch(
    (error: unknown) => new MusicKitSetupError({ cause: error }),
  );
  if (loaded instanceof Error) {
    return loaded;
  }
  const musicKit = window.MusicKit;
  if (typeof musicKit?.configure !== "function") {
    return new MusicKitSetupError();
  }
  const configured = await Promise.resolve()
    .then(() =>
      musicKit.configure({
        developerToken: body.token,
        app: { name: "Recoda", build: "0.0.0" },
      }),
    )
    .catch((error: unknown) => new MusicKitSetupError({ cause: error }));
  if (configured instanceof Error) {
    return configured;
  }
  loadedInstance = configured;
  return configured;
}

/**
 * 設定済みの MusicKit を返す。開発者トークンは API から受け取る（このページのオリジンでだけ使える）。
 * ページを開いている間は同じインスタンスを使う。失敗したときは、次の呼び出しでやり直す。
 */
export function getMusicKit(): Promise<MusicKitSetupError | MusicKitInstance> {
  instance ??= setUpMusicKit().then((result) => {
    if (result instanceof Error) {
      instance = null;
    }
    return result;
  });
  return instance;
}

function callMusicApi<Result>(run: () => Promise<Result>): Promise<MusicKitRequestError | Result> {
  return Promise.resolve()
    .then(run)
    .catch((error: unknown) => new MusicKitRequestError({ cause: error }));
}

/** ユーザーのストアフロントが異なる場合に ISRC から再生可能な曲 ID を引き直す。 */
export async function findSongIdByIsrc(music: MusicKitInstance, isrc: string) {
  const trimmedIsrc = isrc.trim();
  if (!trimmedIsrc) {
    return null;
  }
  const storefront = encodeURIComponent(music.storefrontId?.trim() || "jp");
  const response = await callMusicApi(() =>
    music.api.music<{ data?: Array<{ id: string }> }>(`/v1/catalog/${storefront}/songs`, {
      "filter[isrc]": trimmedIsrc,
    }),
  );
  if (response instanceof Error) {
    return response;
  }
  return response.data?.data?.[0]?.id ?? null;
}

/** 検索の種類と、返るリソースの型。 */
type SearchTypes = { songs: AppleSong; artists: AppleArtist };
type SearchResults = { [Type in keyof SearchTypes]?: { data: Array<SearchTypes[Type]> } };

/** カタログを 1 つの種類で検索する。ストアフロントは jp に固定する（API と同じ）。 */
async function searchCatalog<Type extends keyof SearchTypes>(term: string, type: Type) {
  const trimmedTerm = term.trim();
  if (!trimmedTerm) {
    return [];
  }
  const music = await getMusicKit();
  if (music instanceof Error) {
    return music;
  }
  const response = await callMusicApi(() =>
    music.api.music<{ results: SearchResults }>("/v1/catalog/jp/search", {
      term: trimmedTerm,
      types: type,
      limit: 10,
      l: "ja",
    }),
  );
  if (response instanceof Error) {
    return response;
  }
  const results: SearchResults | undefined = response.data?.results;
  return results?.[type]?.data ?? [];
}

/** 曲を検索する。 */
export const searchSongs = (term: string) => searchCatalog(term, "songs");

/** アーティストを検索する。 */
export const searchArtists = (term: string) => searchCatalog(term, "artists");

const CATALOG_SONGS_BATCH_SIZE = 100;

/** カタログの曲を Apple Music の ID でまとめて取得する。 */
async function fetchSongsByIds(
  ids: Array<string>,
): Promise<MusicKitSetupError | MusicKitRequestError | Array<AppleSong>> {
  if (ids.length === 0) {
    return [];
  }
  const music = await getMusicKit();
  if (music instanceof Error) {
    return music;
  }
  const songs: Array<AppleSong> = [];
  for (let i = 0; i < ids.length; i += CATALOG_SONGS_BATCH_SIZE) {
    const chunk = ids.slice(i, i + CATALOG_SONGS_BATCH_SIZE);
    const response = await callMusicApi(() =>
      music.api.music<{ data?: Array<AppleSong> }>("/v1/catalog/jp/songs", {
        ids: chunk.join(","),
        l: "ja",
      }),
    );
    if (response instanceof Error) {
      return response;
    }
    songs.push(...(response.data?.data ?? []));
  }
  return songs;
}

/** Apple Music の ID の一覧から、試聴 URL を含む曲の情報をまとめて取得するクエリ。 */
export const catalogSongsQuery = (ids: Array<string>) => {
  const normalizedSet = new Set<string>();
  for (const id of ids) {
    const trimmed = id.trim();
    if (trimmed) {
      normalizedSet.add(trimmed);
    }
  }
  const normalizedIds = Array.from(normalizedSet).sort();
  return queryOptions({
    queryKey: ["musickit", "songs", normalizedIds],
    queryFn: toQueryFn(() => fetchSongsByIds(normalizedIds)),
    enabled: normalizedIds.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
};

/** アーティストの代表曲を 1 曲取得する。代表曲がなければ null。 */
async function fetchArtistTopSong(
  artistId: string,
): Promise<MusicKitSetupError | MusicKitRequestError | AppleSong | null> {
  const music = await getMusicKit();
  if (music instanceof Error) {
    return music;
  }
  const response = await callMusicApi(() =>
    music.api.music<{ data?: Array<AppleSong> }>(
      `/v1/catalog/jp/artists/${encodeURIComponent(artistId)}/view/top-songs`,
      { limit: 1, l: "ja" },
    ),
  );
  if (response instanceof Error) {
    return response;
  }
  return response.data?.data?.[0] ?? null;
}

/** アーティストの代表曲（試聴 URL を含む）を取得するクエリ。 */
export const artistTopSongQuery = (artistId: string) =>
  queryOptions({
    queryKey: ["musickit", "artist-top-song", artistId],
    queryFn: toQueryFn(() => fetchArtistTopSong(artistId)),
    enabled: artistId.trim().length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

/** ジャケット画像の URL のテンプレート（{w}x{h}）に大きさを入れる。 */
export const artworkUrl = (template: string, size: number) =>
  template.replaceAll("{w}", String(size)).replaceAll("{h}", String(size));
