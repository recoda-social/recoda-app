import { useSyncExternalStore } from "react";
import type { ReelAudio } from "./reel-audio";

/** 消音の切り替えボタン。チャットとリールで同じ状態（ReelAudio）を読むので、どちらで切り替えても揃う。 */
export function MuteButton({ audio, className }: { audio: ReelAudio; className: string }) {
  const muted = useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.isMuted(),
  );
  return (
    <button
      type="button"
      className={className}
      aria-pressed={muted}
      aria-label={muted ? "音を出す" : "音を消す"}
      onClick={() => audio.setMuted(!muted)}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        {muted ? (
          <path
            d="M16 9.5l5 5M21 9.5l-5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}
