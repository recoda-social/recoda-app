import { createFileRoute } from "@tanstack/react-router";
import { DopaReelDemo } from "#/prototypes/dopa-reel/DopaReelDemo";

// プロトタイプ。本番に組み込んだら、このルートと src/prototypes/dopa-reel を消す。
export const Route = createFileRoute("/prototypes/dopa-reel")({ component: DopaReelDemo });
