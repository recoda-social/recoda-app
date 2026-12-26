import type { SyncStorage } from "app-core/storage";
import { tryFn } from "errore";
import { SQLiteStorage } from "expo-sqlite/kv-store";

const kvStore = new SQLiteStorage("recoda_kv");

export const mobileStorage: SyncStorage = {
  getItem: (key) => {
    const result = tryFn(() => kvStore.getItemSync(key));
    return result instanceof Error ? null : result;
  },
  setItem: (key, value) => {
    tryFn(() => kvStore.setItemSync(key, value));
  },
  removeItem: (key) => {
    tryFn(() => kvStore.removeItemSync(key));
  },
};
