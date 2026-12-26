import { authClient } from "@/lib/auth-client.ts";
import { preloadDesk } from "./desk/desk-preparation.ts";

/**
 * アプリの起動時に、オンボーディングの準備を始める。画面の組み立てを待たない。
 * cookie が無ければ、必ずオンボーディングを開く（lib/queries.ts の fetchMe）。cookie があれば、使わないので準備しない。
 */
export async function preloadOnboarding(): Promise<void> {
  const cookie = await authClient.getCookie().catch(() => null);
  if (cookie === "") {
    preloadDesk();
  }
}
