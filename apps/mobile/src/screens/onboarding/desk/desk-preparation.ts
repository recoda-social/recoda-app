import { Dimensions, PixelRatio } from "react-native";
import { devWarn } from "@/lib/log.ts";
import { DESK_ASSETS } from "./desk-assets.ts";
import { prepareDesk, provideDesk } from "./desk-thread.ts";
import { readGlbSource } from "./glb-source.ts";
import { DESK_ITEMS } from "./layout.ts";
import { deskReplacedMaterials } from "./materials.ts";
import { createStudioEnvironment } from "./studio-environment.ts";

/**
 * オンボーディングの机の準備（モデルの読み込み・組み立て・シェーダー・最初の 1 枚）を、JS スレッドから始める。
 * 画面を開く前に始めておける（preloadDesk）。画面は openDesk で受け取る。先に始めていなければ、そのとき始める。
 */

/** 描く解像度の上限（画面の pt に対する倍率）。3 倍で描くと、MSAA と影・透過の画面のコピーで GPU のメモリが大きくなる。 */
const MAX_PIXEL_RATIO = 2;

/** 次に作る場面の番号（机のスレッドの場面を見分ける）。 */
let nextId = 1;
/** 先に準備を始めて、まだ画面が受け取っていない場面の番号。 */
let preloadedId: number | null = null;

/** 机の場面が物を置けなかった理由を、開発中だけ Metro のログに出す。 */
function deskTrace(message: string): void {
  // 机のスレッドの失敗は、ほかに表へ出ないので、ログに出す
  devWarn(`[desk] ${message}`);
}

function startPreparing(id: number): void {
  // 机は画面いっぱいに広げるので、画面の大きさで準備する。実際の大きさが違えば、画面が resize で合わせる
  const { width, height } = Dimensions.get("window");
  prepareDesk(id, {
    size: { width, height },
    pixelRatio: Math.min(PixelRatio.get(), MAX_PIXEL_RATIO),
    environment: createStudioEnvironment(),
    onTrace: deskTrace,
  });
  // 読めたものから渡す。机のスレッドは、受け取った物から準備する
  for (const { kind } of DESK_ITEMS) {
    void readGlbSource(DESK_ASSETS[kind], deskReplacedMaterials(kind)).then((source) => {
      if (source instanceof Error) {
        deskTrace(`${kind}: 読み込めなかった: ${source.message}`);
      }
      provideDesk(id, kind, source instanceof Error ? null : source);
    });
  }
}

/** 画面を開く前に、準備を始めておく。何度呼んでもよい。 */
export function preloadDesk(): void {
  if (preloadedId === null) {
    preloadedId = nextId;
    nextId += 1;
    startPreparing(preloadedId);
  }
}

/** 画面が使う場面の番号。先に準備を始めた場面があれば、その番号。 */
export function nextDeskId(): number {
  if (preloadedId !== null) {
    return preloadedId;
  }
  const id = nextId;
  nextId += 1;
  return id;
}

/** 画面が場面を使い始める。まだ準備を始めていなければ、始める。 */
export function openDesk(id: number): void {
  if (id === preloadedId) {
    preloadedId = null;
    return;
  }
  startPreparing(id);
}
