import { describePlaybackError } from "app-core/playback";
import { createStorageStore, STORAGE_KEYS } from "app-core/storage";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
  isAppleMusicAuthorized,
  isMusicKitAvailable,
  requestAppleMusicAuthorization,
} from "@/lib/apple-music-player.ts";
import { mobileStorage } from "@/lib/storage.ts";

const linkedStore = createStorageStore(mobileStorage, STORAGE_KEYS.appleMusicLinked);

export type AppleMusicLink = {
  /** この端末で MusicKit が使えるか。使えなければ連携の欄を出さない。 */
  available: boolean;
  /** 連携していて、iOS の設定でも Apple Music へのアクセスを許可しているか。 */
  linked: boolean;
  linking: boolean;
  message: string | null;
  link: () => Promise<void>;
  unlink: () => void;
};

/**
 * Apple Music との連携（web の useAppleMusicConnection と同じ役目）。
 * iOS ではアプリから Apple Music へのアクセスを取り消せないため、連携したかはこの端末に覚え、
 * 解除はその記録を消す。アクセスの許可は、設定アプリで変えられる。
 */
export function useAppleMusicLink(): AppleMusicLink {
  const available = isMusicKitAvailable();
  const linkedFlag = useSyncExternalStore(linkedStore.subscribe, linkedStore.read) === "1";
  const [authorized, setAuthorized] = useState(isAppleMusicAuthorized);
  const [linking, setLinking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // 設定アプリでアクセスを変えて戻ってきたときに、読み直す。
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        setAuthorized(isAppleMusicAuthorized());
      }
    });
    return () => sub.remove();
  }, []);

  const link = async () => {
    setMessage(null);
    setLinking(true);
    const granted = await requestAppleMusicAuthorization();
    setLinking(false);
    if (granted instanceof Error) {
      setMessage(describePlaybackError(granted));
      return;
    }
    setAuthorized(granted);
    if (!granted) {
      setMessage(
        "設定アプリの「プライバシーとセキュリティ」→「メディアと Apple Music」で許可してください",
      );
      return;
    }
    linkedStore.write("1");
  };

  const unlink = () => {
    setMessage(null);
    linkedStore.write(null);
  };

  return {
    available,
    linked: available && linkedFlag && authorized,
    linking,
    message,
    link,
    unlink,
  };
}
