import type { AppleSong } from "app-core";
import { AppleMusicAuthorizeError, FullPlaybackError, NotInCatalogError } from "app-core/playback";
import {
  ApplicationMusicPlayer,
  ApplicationMusicPlayer_Queue,
  JSONDecoder,
  MusicAuthorization,
  MusicCatalogResourceRequest,
  Song,
} from "musickit";

/**
 * Apple Music のフル再生（packages/musickit の ApplicationMusicPlayer）。
 * 曲は、手元にあるカタログの JSON（Apple Music API の resource）から MusicKit の Song を作り、
 * キューに入れて初めから流す。JSON がないときや作れないときだけ、カタログから ID で引き直す。
 */

/** この端末で MusicKit が使えるか（Android と、MusicKit を含まないビルドでは使えない）。 */
export function isMusicKitAvailable(): boolean {
  return !(MusicAuthorization.currentStatus instanceof Error);
}

/** Apple Music へのアクセスを、iOS の設定で許可しているか。 */
export function isAppleMusicAuthorized(): boolean {
  return MusicAuthorization.currentStatus === "authorized";
}

/**
 * Apple Music へのアクセスを求める。許可されたら true を返す。
 * 1 度断られると、iOS はもうダイアログを出さず、"denied" を返す（設定アプリで変えるしかない）。
 */
export async function requestAppleMusicAuthorization(): Promise<
  boolean | AppleMusicAuthorizeError
> {
  const status = await MusicAuthorization.request();
  if (status instanceof Error) {
    return new AppleMusicAuthorizeError({ cause: status });
  }
  return status === "authorized";
}

/** カタログの JSON から Song を作る。Song は Apple Music API の resource の JSON から decode できる。 */
function decodeSong(catalogSong: AppleSong): Song | undefined {
  const song = new JSONDecoder().decode(Song, { from: JSON.stringify(catalogSong) });
  return song instanceof Error ? undefined : song;
}

/** カタログの曲を ID で引く。 */
async function fetchSong(
  appleSongId: string,
): Promise<Song | FullPlaybackError | NotInCatalogError> {
  const request = MusicCatalogResourceRequest.init(Song, { matching: "id", equalTo: appleSongId });
  if (request instanceof Error) {
    return new FullPlaybackError({ cause: request });
  }
  const response = await request.response();
  if (response instanceof Error) {
    return new FullPlaybackError({ cause: response });
  }
  return response.items.at(0) ?? new NotInCatalogError({ songId: appleSongId });
}

/** 曲を、キューをその 1 曲にして初めから流す。曲の長さ（秒）を返す。 */
export async function playFullSong(
  appleSongId: string,
  catalogSong: AppleSong | null,
): Promise<number | FullPlaybackError | NotInCatalogError> {
  const song =
    (catalogSong ? decodeSong(catalogSong) : undefined) ?? (await fetchSong(appleSongId));
  if (song instanceof Error) {
    return song;
  }
  const player = ApplicationMusicPlayer.shared;
  if (player instanceof Error) {
    return new FullPlaybackError({ cause: player });
  }
  const queue = ApplicationMusicPlayer_Queue.init({ for: [song] });
  if (queue instanceof Error) {
    return new FullPlaybackError({ cause: queue });
  }
  // キューを差し替えると、新しい曲は 0 秒から始まる。
  player.queue = queue;
  const played = await player.play();
  if (played instanceof Error) {
    return new FullPlaybackError({ cause: played });
  }
  return song.duration ?? 0;
}

/** 流している曲の状態。 */
export type FullPlaybackSnapshot = { playing: boolean; time: number };

const STOPPED: FullPlaybackSnapshot = { playing: false, time: 0 };

export function readFullPlayback(): FullPlaybackSnapshot {
  const player = ApplicationMusicPlayer.shared;
  if (player instanceof Error) {
    return STOPPED;
  }
  return { playing: player.state.playbackStatus === "playing", time: player.playbackTime };
}

/**
 * 再生状態が変わったら listener を呼ぶ。objectWillChange は変わる直前に届くので、次のタスクで読む。
 * 戻り値で購読をやめる。
 */
export function subscribeFullPlayback(listener: () => void): () => void {
  const player = ApplicationMusicPlayer.shared;
  if (player instanceof Error) {
    return () => undefined;
  }
  const cancellable = player.state.objectWillChange.sink({
    receiveValue: () => {
      setTimeout(listener, 0);
    },
  });
  return () => cancellable.cancel();
}

export function pauseFullPlayback(): void {
  const player = ApplicationMusicPlayer.shared;
  if (!(player instanceof Error)) {
    player.pause();
  }
}

export async function resumeFullPlayback(): Promise<FullPlaybackError | undefined> {
  const player = ApplicationMusicPlayer.shared;
  if (player instanceof Error) {
    return new FullPlaybackError({ cause: player });
  }
  const played = await player.play();
  return played instanceof Error ? new FullPlaybackError({ cause: played }) : undefined;
}

export function stopFullPlayback(): void {
  const player = ApplicationMusicPlayer.shared;
  if (!(player instanceof Error)) {
    player.stop();
  }
}
