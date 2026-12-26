import type { AppleSong } from "app-core";
import { createCompoundContext } from "compound";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  pauseFullPlayback,
  playFullSong,
  readFullPlayback,
  resumeFullPlayback,
  stopFullPlayback,
  subscribeFullPlayback,
} from "@/lib/apple-music-player.ts";
import type { FullPlaybackSnapshot } from "@/lib/apple-music-player.ts";
import { useAppleMusicLink } from "./use-apple-music-link.ts";
import type { AppleMusicLink } from "./use-apple-music-link.ts";

export type PreviewTrack = {
  id: string;
  title: string;
  artistName: string;
  artworkUrl: string | null;
  /** 試聴の URL。ない曲は、Apple Music と連携していればフル再生だけできる。 */
  previewUrl: string | null;
  /** Apple Music のカタログの曲の ID。連携していれば、試聴の代わりにこの曲を初めからフル再生する。 */
  appleSongId: string | null;
  /** カタログの曲の JSON。あれば、フル再生のときに引き直さず、これから MusicKit の Song を作る。 */
  catalogSong: AppleSong | null;
};

/** 試聴（expo-audio）か、Apple Music のフル再生（MusicKit）か。 */
type PlaybackMode = "preview" | "full";

type PreviewAudioState = {
  track: PreviewTrack | null;
  mode: PlaybackMode | null;
  isPlaying: boolean;
  appleMusic: Pick<AppleMusicLink, "available" | "linked" | "linking" | "message">;
};

type PreviewAudioActions = {
  playTrack: (track: PreviewTrack) => void;
  togglePlay: () => void;
  stop: () => void;
  /** この曲を流せるか（試聴があるか、連携していてフル再生できるか）。 */
  canPlay: (track: PreviewTrack) => boolean;
  /** 押したら、試聴ではなくフル再生になるか。 */
  playsFull: (track: PreviewTrack) => boolean;
  linkAppleMusic: () => void;
  unlinkAppleMusic: () => void;
};

type PreviewAudioContextValue = {
  state: PreviewAudioState;
  actions: PreviewAudioActions;
  meta: Record<string, never>;
};

const [PreviewAudioContext, usePreviewAudio] = createCompoundContext<PreviewAudioContextValue>(
  "usePreviewAudio は PreviewAudioProvider の中で使ってください",
);

/** 再生の進み具合。流している間は変わり続けるので、曲や操作を読む部品まで描き直さないよう、context を分ける。 */
type PreviewProgressContextValue = {
  /** 0 から 1。 */
  state: { progress: number };
  actions: Record<string, never>;
  meta: Record<string, never>;
};

const [PreviewProgressContext, usePreviewProgress] =
  createCompoundContext<PreviewProgressContextValue>(
    "usePreviewProgress は PreviewAudioProvider の中で使ってください",
  );

export { usePreviewAudio, usePreviewProgress };

const FULL_PROGRESS_INTERVAL_MS = 500;

/** フル再生の状態を、変わったときと、流している間は一定の間隔で読む。 */
function useFullPlayback(active: boolean): FullPlaybackSnapshot {
  const [snapshot, setSnapshot] = useState<FullPlaybackSnapshot>({ playing: false, time: 0 });
  useEffect(() => {
    if (!active) {
      return;
    }
    const read = () => setSnapshot(readFullPlayback());
    read();
    const unsubscribe = subscribeFullPlayback(read);
    const timer = setInterval(read, FULL_PROGRESS_INTERVAL_MS);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [active]);
  return snapshot;
}

export function PreviewAudioProvider({ children }: { children: ReactNode }) {
  const [track, setTrack] = useState<PreviewTrack | null>(null);
  const [mode, setMode] = useState<PlaybackMode | null>(null);
  const [fullDuration, setFullDuration] = useState(0);
  // 続けて別の曲を押したとき、前の曲のフル再生の結果を捨てるための番号。
  const requestRef = useRef(0);
  // useAudioPlayer は、渡した音源が変わるとプレーヤーを作り直し、前のプレーヤーを捨てる。
  // 曲を選んで再生を押すと、replace と play は前のプレーヤーに届き、新しいプレーヤーは止まったまま残る。
  // そのため、音源は渡さずにプレーヤーを 1 つだけ作り、曲は replace で差し替える。
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const appleMusic = useAppleMusicLink();
  const full = useFullPlayback(mode === "full");

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: "mixWithOthers",
    }).catch(() => undefined);
  }, []);

  // togglePlay は、時刻まで含む status と full ではなく、この値だけを読む。
  // status と full を読むと、時刻が進むたびに actions が作り直され、曲や操作を読む部品まで描き直す。
  const isPlaying = mode === "full" ? full.playing : status.playing;

  const playsFull = (next: PreviewTrack) => appleMusic.linked && next.appleSongId !== null;
  const canPlay = (next: PreviewTrack) => next.previewUrl !== null || playsFull(next);

  const startPreview = (next: PreviewTrack) => {
    if (!next.previewUrl) {
      setTrack(null);
      setMode(null);
      return;
    }
    setMode("preview");
    player.replace({ uri: next.previewUrl });
    player.play();
  };

  const startFull = (next: PreviewTrack, appleSongId: string) => {
    player.pause();
    setMode("full");
    setFullDuration(0);
    const request = ++requestRef.current;
    void playFullSong(appleSongId, next.catalogSong).then((result) => {
      if (request !== requestRef.current) {
        return;
      }
      if (result instanceof Error) {
        // フル再生できない曲（カタログにない・有料プランでない）は、試聴に切り替える。
        startPreview(next);
        return;
      }
      setFullDuration(result);
    });
  };

  const togglePlay = () => {
    if (!track) {
      return;
    }
    if (mode === "full") {
      if (isPlaying) {
        pauseFullPlayback();
      } else {
        void resumeFullPlayback();
      }
      return;
    }
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
  };

  const playTrack = (next: PreviewTrack) => {
    if (track?.id === next.id && mode !== null) {
      togglePlay();
      return;
    }
    requestRef.current += 1;
    setTrack(next);
    if (next.appleSongId !== null && playsFull(next)) {
      startFull(next, next.appleSongId);
      return;
    }
    if (mode === "full") {
      stopFullPlayback();
    }
    startPreview(next);
  };

  const stop = () => {
    requestRef.current += 1;
    player.pause();
    if (mode === "full") {
      stopFullPlayback();
    }
    setTrack(null);
    setMode(null);
  };

  const unlinkAppleMusic = () => {
    if (mode === "full") {
      stop();
    }
    appleMusic.unlink();
  };

  const [time, duration] =
    mode === "full" ? [full.time, fullDuration] : [status.currentTime, status.duration];
  const progress = duration > 0 ? Math.max(0, Math.min(1, time / duration)) : 0;

  return (
    <PreviewAudioContext
      value={{
        state: {
          track,
          mode,
          isPlaying,
          appleMusic: {
            available: appleMusic.available,
            linked: appleMusic.linked,
            linking: appleMusic.linking,
            message: appleMusic.message,
          },
        },
        actions: {
          playTrack,
          togglePlay,
          stop,
          canPlay,
          playsFull,
          linkAppleMusic: () => void appleMusic.link(),
          unlinkAppleMusic,
        },
        meta: {},
      }}
    >
      <PreviewProgressContext value={{ state: { progress }, actions: {}, meta: {} }}>
        {children}
      </PreviewProgressContext>
    </PreviewAudioContext>
  );
}
