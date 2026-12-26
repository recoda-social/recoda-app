import { tryFn } from "errore";

export const STORAGE_KEYS = {
  actingProfile: "recoda:acting-profile",
  reelMuted: "recoda:reel-muted",
  blindGuestOpenedPostId: "recoda:blind-guest-opened-post-id",
  blindPendingPostId: "recoda:blind-pending-post-id",
  composerDraft: "recoda:composer-draft",
  appleMusicLinked: "recoda:apple-music-linked",
} as const;

export type SyncStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function createMemoryStorage(): SyncStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

/**
 * SyncStorage を useSyncExternalStore から購読できるストアに包む。
 */
export function createStorageStore(storage: SyncStorage, key: string) {
  const listeners = new Set<() => void>();

  const read = (): string | null => {
    const result = tryFn(() => storage.getItem(key));
    return result instanceof Error ? null : result;
  };

  const write = (value: string | null) => {
    const result = tryFn(() => {
      if (value === null) {
        storage.removeItem(key);
      } else {
        storage.setItem(key, value);
      }
    });
    if (result instanceof Error) {
      return;
    }
    for (const listener of listeners) {
      listener();
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return { read, write, subscribe };
}
