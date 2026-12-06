import { useEffect, useRef } from "react";
import type { ReelAudio } from "./reel-audio";
import { MuteButton } from "./MuteButton";

/** 探索用の案で共通の上の操作。左に閉じる、右に消音。 */
export function ReelChrome({ audio, onClose }: { audio: ReelAudio; onClose: () => void }) {
  return (
    <div className="xr-chrome">
      <button type="button" className="xr-icon" onClick={onClose} aria-label="チャットに戻る">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <MuteButton audio={audio} className="xr-icon" />
      {SHOW_DEBUG ? <DebugReadout audio={audio} /> : null}
    </div>
  );
}

/** URL に ?debug を付けたときだけ、拍の測り方を画面に出す（実機で確かめるため）。 */
const SHOW_DEBUG = new URLSearchParams(window.location.search).has("debug");

function DebugReadout({ audio }: { audio: ReelAudio }) {
  const ref = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const s = audio.status();
      if (ref.current) {
        ref.current.textContent = s.analyzed
          ? `${s.bpm.toFixed(0)} BPM ・ 打楽器 ${s.percussion.toFixed(2)} ・ 勢い ${s.drive.toFixed(2)} ・ 拍 ${s.strength.toFixed(2)}`
          : "拍を測っています";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio]);
  return <p ref={ref} className="xr-debug" />;
}
