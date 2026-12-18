import { tryFn } from "errore";
import { useSyncExternalStore } from "react";

// 管理者が切り替えた代理のプロフィール（docs/adr/0029-managed-profiles-for-admins.md）。
// 選んだプロフィールの公開 ID を sessionStorage に入れ、API を呼ぶたびにヘッダーで送る（lib/api.ts）。
// sessionStorage はタブごとに分かれるので、新しいタブは管理者本人として開く。
// 他のタブの切り替えが、このタブの表示中のデータと食い違うことも無い。

const STORAGE_KEY = "recoda:acting-profile";

// 名前は API の apps/api/src/admin/acting-profile.ts と同じにする。
export const ACTING_PROFILE_HEADER = "x-acting-profile";
export const ACTING_PROFILE_REJECTED_HEADER = "x-acting-profile-rejected";

const listeners = new Set<() => void>();

/** 切り替えた代理のプロフィールの公開 ID。管理者本人のときと、読めないときは null。 */
export function readActingProfile(): string | null {
  const value = tryFn(() => window.sessionStorage.getItem(STORAGE_KEY));
  return value instanceof Error ? null : value;
}

/** 代理のプロフィールに切り替える。null を渡すと、管理者本人に戻る。 */
export function writeActingProfile(publicId: string | null) {
  if (publicId === readActingProfile()) {
    return;
  }
  tryFn(() =>
    publicId === null
      ? window.sessionStorage.removeItem(STORAGE_KEY)
      : window.sessionStorage.setItem(STORAGE_KEY, publicId),
  );
  for (const listener of listeners) {
    listener();
  }
}

/** 切り替えを知らせる。戻り値を呼ぶと、知らせるのをやめる。 */
export function subscribeActingProfile(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 切り替えた代理のプロフィールの公開 ID を読み、切り替えたら描き直す。 */
export function useActingProfile() {
  return useSyncExternalStore(subscribeActingProfile, readActingProfile, () => null);
}
