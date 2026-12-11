import { resolveDecisionAdapter } from "./adapter.ts";
import type { RunAiFn } from "./adapter.ts";

/** 感想記述支援の判断モデル（HTTP / Workers AI）のアダプターを組み立てる。 */
export function createDraftAssistRuntime({
  env,
  runAi,
  fetchImpl,
}: {
  env: Record<string, string | undefined>;
  runAi?: RunAiFn;
  fetchImpl?: typeof fetch;
}) {
  return {
    getDecisionAdapter: () => resolveDecisionAdapter({ env, runAi, fetchImpl }),
  };
}

export type DraftAssistRuntime = ReturnType<typeof createDraftAssistRuntime>;
