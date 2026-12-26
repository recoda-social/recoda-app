import { tryFn } from "errore";
import { Body } from "cannon-es";
import {
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
} from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import type { RNCanvasContext } from "react-native-webgpu";
import { isAwake } from "./body-shapes.ts";
import { createCassetteAction } from "./cassette-action.ts";
import { itemOf, placeOnDesk, poseOf, shownBox } from "./desk-item.ts";
import type { DeskItem } from "./desk-item.ts";
import { prepareDeskModel } from "./desk-models.ts";
import { DeskCanvas } from "./desk-canvas.ts";
import {
  compileHidden,
  createRenderer,
  disposeScene,
  finishDrawing,
  placeCamera,
  visibleHeight,
} from "./desk-renderer.ts";
import type { DeskSize, DeskStatus } from "./desk-renderer.ts";
import { addWalls, keepInside } from "./desk-walls.ts";
import { DeskWorld } from "./desk-world.ts";
import { describeFailure } from "./describe-failure.ts";
import { buildGlbModel } from "./glb.ts";
import type { GlbSource, LoadedModel } from "./glb.ts";
import { Grip, stepFrame } from "./grip.ts";
import { createReset, createRetreat, createRighting } from "./item-motions.ts";
import type { Motion } from "./item-motions.ts";
import { DESK_ITEMS, DESK_VISIBLE_WIDTH } from "./layout.ts";
import { deskMaterialTuner } from "./materials.ts";
import type { DeskModelKind } from "./materials.ts";
import { SHADOW_LAYER } from "./merge-static.ts";
import { createNotebookAction } from "./notebook-action.ts";
import { createPenCap } from "./pen-cap.ts";
import type { PenCap } from "./pen-cap.ts";
import type { DecodedImage } from "./pixel-texture.ts";
import { areApart, layerCdPlastic } from "./plastic-layers.ts";
import { addDeskStudio } from "./studio.ts";

/** 指がこれより動いたら、タップではなく持ち上げて動かす（pt）。 */
const DRAG_THRESHOLD = 8;
/** 指を止めてからこの時間（ms）がたって離したら、慣性を残さない（止めて置いた物は、その場に落ちる）。 */
const RELEASE_IDLE_MS = 80;

/** 指が触れてから離れるまで。 */
type Touch = {
  item: DeskItem;
  /** 指の下の点を通る、机と平行な面。物はこの面に沿って動かす。 */
  plane: Plane;
  /** 指の下の点から、物の中心までのずれ。 */
  offset: Vector2;
  start: Vector2;
  lastTime: number;
  /** 指が動いて持ち上げたあとの、物を持つ手。持ち上げるまでは null。 */
  grip: Grip | null;
};

export type DeskScene = {
  /** 画面につなぐ。準備が済みしだい、机を見せる。 */
  attach: (view: DeskView) => void;
  resize: (size: DeskSize) => void;
  /**
   * 指が触れた。物に触れていれば true を返す（まだ持ち上げない）。位置は Canvas の左上を原点にした pt。
   * 指が少し動けば持ち上げて動かす。
   */
  grab: (x: number, y: number) => boolean;
  /** 指が動いた。持ち上げ始めたときだけ true を返す。 */
  drag: (x: number, y: number) => boolean;
  /** 指が離れた。持ち上げていた物を落とす。 */
  release: () => void;
  /** タップした。物に当たれば、物ごとの動きを起こして true を返す。 */
  tap: (x: number, y: number) => boolean;
  /** すべての物を、はじめに置いた姿へ戻す。 */
  reset: () => void;
  /** 次のページへ移るとき、机の上の物を上下左右の画面外へ退避させ、戻るときに元の位置へ戻す。 */
  setRetreat: (retreating: boolean, delayMs?: number) => void;
  /**
   * 読み終えた物のモデルを渡す（JS スレッドで読んだ .glb の中身）。読めなかった物は null を渡す。
   * 6 つの物それぞれに 1 度ずつ渡す。受け取った物から準備し、6 つが揃ってから机を見せる。
   */
  provide: (kind: DeskModelKind, source: GlbSource | null) => void;
  dispose: () => void;
};

/** 机を見せる画面。 */
export type DeskView = {
  context: RNCanvasContext;
  onStatus: (status: DeskStatus) => void;
  /** 6 つの物を置き終えた（置けなかった物も含む）。重い準備が済んだので、ほかの 3D の準備を始めてよい。 */
  onSettled: () => void;
  /** 物が、はじめに置いた姿から変わった・戻った（リセットのボタンを出し入れする）。 */
  onChanged: (changed: boolean) => void;
  /** 動きを減らす設定。true なら、退避と復帰の動きを見せずに、すぐに移す。 */
  reducedMotion: boolean;
};

/** 画面が無くても決められる、机の場面の設定。 */
export type DeskSetup = {
  size: DeskSize;
  pixelRatio: number;
  /** スタジオの環境マップ（JS スレッドの Skia で描いた画素。studio-environment.ts）。 */
  environment: DecodedImage;
  /** 物を置けなかった理由（開発中の確かめ用。机のスレッドの例外は、ほかに表へ出ない）。 */
  onTrace: (message: string) => void;
};

/** はじめに置いた姿から変わったか（位置・向き・タップの動き）。 */
function isChanged({ physics, home, halfHeight, action }: DeskItem): boolean {
  const { position, quaternion } = poseOf(physics.body);
  return (
    Math.hypot(position.x - home.x, position.y - home.y) > 0.02 ||
    Math.abs(position.z - halfHeight) > 0.02 ||
    quaternion.angleTo(new Quaternion()) > 0.04 ||
    (action?.changed() ?? false)
  );
}

/**
 * オンボーディングの机の場面。6 つのモデルを机に並べ、指で動かせるようにする。
 * 光・環境マップ・カメラは固定し、一度置いたら二度と動かさない。動くのは物だけなので、
 * 物を動かすと、固定した光に対して映り込み（CD の虹、金属の帯）と影が変わる。
 * 物は物理の体（cannon-es）を持ち、本当の厚みで重なる。持ち上げた物は下にある物の上まで浮かせ、
 * 離すと落ちて、上に重なったり、傾いたりする。
 * 何も動いていない間（体がすべて眠っていて、タップの動きもない間）は描き直さない。
 *
 * 作るとすぐに準備を始める。画面（attach）はあとからつなげばよく、つなぐ前に、最初の 1 枚を見えない所へ描くまで済ませる。
 */
export function createDeskScene({
  size: initialSize,
  pixelRatio,
  environment,
  onTrace,
}: DeskSetup): DeskScene {
  let size = initialSize;
  let cancelled = false;
  let renderer: WebGPURenderer | null = null;
  let dirty = true;
  let changed = false;
  let touch: Touch | null = null;
  let penCap: PenCap | null = null;
  /** すべての物を、はじめの位置へ戻している途中。 */
  let reset: Motion | null = null;
  /** 裏返ったノートを表に戻している途中。 */
  let righting: Motion | null = null;
  let retreat = createRetreat(false);
  const canvas = new DeskCanvas();
  let view: DeskView | null = null;
  const items: Array<DeskItem> = [];
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, size.width / size.height, 1, 40);
  placeCamera(camera, size, DESK_VISIBLE_WIDTH);
  const raycaster = new Raycaster();
  const world = new DeskWorld();
  /** この 1 フレームで、物理の世界に起きている体があるか（眠っていれば、光線で調べ直す必要もない）。 */
  let physicsActive = true;
  /** 机を見せたか（見せる前は、物に触れられない）。 */
  let shown = false;

  /** 画面の点 (x, y) の下へ向かう光線。 */
  const rayAt = (x: number, y: number) => {
    raycaster.setFromCamera(
      new Vector2((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1),
      camera,
    );
    return raycaster.ray;
  };

  /** 画面の点 (x, y) の下にある物。見せる前と、戻している・退避しているあいだは、どの物にも触れられない。 */
  const pick = (x: number, y: number) => {
    if (!shown || reset || righting || retreat.active()) {
      return null;
    }
    rayAt(x, y);
    const [hit] = raycaster.intersectObjects(
      items.map(({ holder }) => holder),
      true,
    );
    const item = hit ? itemOf(hit.object, items) : null;
    return hit && item ? { item, point: hit.point } : null;
  };

  /** 触れている物を離す。moving なら、運んでいた速さを残す。 */
  const letGo = (moving = false) => {
    touch?.grip?.release(moving);
    touch = null;
  };

  /** 指の動きが閾値を越えた。物を持ち上げる。 */
  const lift = ({ holder, physics, halfHeight }: DeskItem): Grip => {
    // 持った物を手前に描くため（半透明の重なりの順）、シーンの最後に付け直す
    scene.remove(holder);
    scene.add(holder);
    return new Grip(world, physics.body, halfHeight);
  };

  /** 物理を dt 秒すすめる。体がすべて眠っていて、動かしている物もなければ、何も動かないので計算を省く。 */
  const stepPhysics = (dt: number) => {
    physicsActive =
      world.hand !== null ||
      reset !== null ||
      righting !== null ||
      (penCap?.returning() ?? false) ||
      world.bodies.some(isAwake);
    if (physicsActive) {
      touch?.grip?.aim();
      stepFrame(world, dt);
    }
  };

  /** 場面を dt 秒すすめる。描き直すなら true。 */
  const step = (dt: number): boolean => {
    stepPhysics(dt);
    if (reset?.(dt)) {
      reset = null;
    }
    if (righting?.(dt)) {
      righting = null;
    }
    const capMoving = penCap?.step(dt) ?? false;

    let moving = world.hand !== null;
    for (const { holder, physics, action } of items) {
      const { body } = physics;
      holder.position.copy(body.position);
      holder.quaternion.copy(body.quaternion);
      const acting = action?.step(dt) ?? false;
      moving ||= acting || body.sleepState !== Body.SLEEPING;
    }
    const nowChanged = reset !== null || items.some(isChanged);
    if (nowChanged !== changed) {
      changed = nowChanged;
      view?.onChanged(changed);
    }
    return moving || capMoving || reset !== null;
  };

  /** 退避中・退避済みのあいだ、それぞれの物を画面の中心から外側（上下左右）へ押し出す。描き直すなら true。 */
  const applyRetreat = (now: number): boolean => {
    const { progress, shifted, drawn } = retreat.advance(now);
    if (shifted) {
      const shiftX = DESK_VISIBLE_WIDTH * 0.95 * progress;
      const shiftY = visibleHeight(size, DESK_VISIBLE_WIDTH) * 0.9 * progress;
      for (const { holder, physics, home } of items) {
        const { x, y, z } = physics.body.position;
        // 画面の中心にある物は、はじめの位置の向きへ押し出す
        const from = Math.abs(x) + Math.abs(y) > 0.05 ? { x, y } : home;
        const length = Math.hypot(from.x, from.y);
        const dx = length > 0.01 ? from.x / length : 1;
        const dy = length > 0.01 ? from.y / length : 0;
        holder.position.set(x + dx * shiftX, y + dy * shiftY, z);
      }
    }
    return drawn;
  };

  /** 読めたモデルから、机の物を作る。まだ場面にも物理の世界にも入れない。 */
  const buildItem = (kind: DeskModelKind, source: GlbSource) => {
    const spec = DESK_ITEMS.find((candidate) => candidate.kind === kind);
    if (!spec) {
      return null;
    }
    const model = buildGlbModel(source, deskMaterialTuner(kind));
    prepareDeskModel(kind, model);
    const item = placeOnDesk(spec, model.root, size);
    addAction(item, model);
    item.holder.updateMatrixWorld(true);
    return item;
  };

  /** タップしたときの動きを、物の種類ごとに付ける。 */
  const addAction = (item: DeskItem, model: LoadedModel) => {
    const { kind } = item.spec;
    if (kind === "notebook") {
      item.action = createNotebookAction(model, world, item.physics, () => physicsActive);
    } else if (kind === "cassette") {
      item.action = createCassetteAction(model);
    } else if (kind === "pen") {
      const letGoOf = (held: DeskItem) => {
        if (touch?.item === held) {
          letGo();
        }
      };
      penCap = createPenCap({ scene, world, items, size: () => size, letGo: letGoOf }, item, model);
    }
  };

  /** 作った物を机に置く（場面と物理の世界に入れ、見えない壁を付ける）。 */
  const addItem = (item: DeskItem) => {
    const { spec, physics, holder, bounds } = item;
    items.push(item);
    world.addBody(physics.body);
    // はじめから机に触れる高さに置くので、眠らせておく（起きていると、机が現れるあいだ、止まるまで描き続ける）
    physics.body.sleep();
    // 画面の外へ失くさないよう、物ごとに、その物だけが当たる見えない壁を置く（端からはみ出して置くノートには置かない）。
    // 壁の当たりの番号は、読み終えた順ではなく DESK_ITEMS の順で決める（後から加わるキャップの番号と重ならない）
    if (spec.kind !== "notebook") {
      addWalls(world, physics.body, bounds, 2 << DESK_ITEMS.indexOf(spec));
    }
    scene.add(holder);
  };

  /** 受け取った物を組み立てて、机に置く。置けたら true。 */
  const placeItem = (kind: DeskModelKind, source: GlbSource | null): boolean => {
    const trace = (message: string) => onTrace(`${kind}: ${message}`);
    if (!source) {
      trace("モデルを受け取れなかった");
      return false;
    }
    const item = tryFn(() => buildItem(kind, source));
    if (item instanceof Error) {
      trace(`組み立てで失敗した: ${describeFailure(item)}`);
      return false;
    }
    if (!item) {
      return false;
    }
    const added = tryFn(() => addItem(item));
    if (added instanceof Error) {
      trace(`机に置けなかった: ${describeFailure(added)}`);
      return false;
    }
    return true;
  };

  const provided = new Set<DeskModelKind>();
  /** 受け取って、まだ準備していない物。 */
  let received: Array<{ kind: DeskModelKind; source: GlbSource | null }> = [];

  /** 受け取ってある物をすべて置き、シェーダーをまとめて組む（まとめるほど、GPU の側の組み立てが並んで進む）。 */
  const placeReceived = async () => {
    const batch = received;
    received = [];
    if (!renderer || cancelled || batch.length === 0) {
      return;
    }
    for (const { kind, source } of batch) {
      placeItem(kind, source);
    }
    const failure = await compileHidden(renderer, scene, camera);
    if (failure) {
      onTrace(`シェーダーを組めなかった: ${describeFailure(failure)}`);
    }
    if (provided.size === DESK_ITEMS.length && received.length === 0) {
      await finishPreparing();
    }
  };

  /** CD とカセットが画面の上で離れていれば、樹脂の画面の写しを一緒に使う（plastic-layers.ts）。 */
  const layerPlastics = () => {
    const cd = items.find(({ spec }) => spec.kind === "cd");
    const cassette = items.find(({ spec }) => spec.kind === "cassette");
    if (cd && cassette) {
      layerCdPlastic(cd.holder, areApart(shownBox(cd), shownBox(cassette), camera.position.z));
    }
  };

  /** 準備が済んだか（失敗して、机の色だけを見せるときも含む）。 */
  let prepared = false;
  /** 3D を出せない端末か。 */
  let unsupported = false;
  /** 1 枚描くたびに呼ぶ（drawOnce が待つ）。 */
  let onDrawn: (() => void) | null = null;
  let lastTime = 0;
  const tick = (now: number) => {
    if (cancelled || !renderer) {
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    const moving = step(dt);
    const nowMs = performance.now();
    const retreated = applyRetreat(nowMs);
    if (moving || dirty || retreated) {
      dirty = false;
      layerPlastics();
      renderer.render(scene, camera);
      canvas.present();
      onDrawn?.();
    }
  };

  /** 次に描いた 1 枚を、GPU が描き終えるまで待つ。 */
  const drawOnce = async () => {
    await new Promise<void>((resolve) => {
      onDrawn = resolve;
      dirty = true;
    });
    onDrawn = null;
    if (renderer) {
      await finishDrawing(renderer);
    }
  };

  /** 物が揃った。画面がまだ無ければ、最初の 1 枚を見えない所へ描いておく。画面があれば、すぐに見せる。 */
  const finishPreparing = async () => {
    if (!renderer || cancelled) {
      return;
    }
    if (items.length > 0) {
      // three.js のループで回す。three.js はこのループの頭でフレームの番号を進め、影の地図や画面の写しは
      // 番号が進んだときにだけ描き直す。別の requestAnimationFrame で回すと、重いフレームで番号が進まず、
      // 影が物より 1 フレーム以上遅れて見える
      void renderer.setAnimationLoop(tick);
      if (!view) {
        await drawOnce();
      }
    }
    prepared = true;
    await show();
  };

  /**
   * 準備が済み、画面もつながっていれば、机を見せる。最初の 1 枚は、影のシェーダーの組み立てを含むので重い。
   * GPU がそれを描き終えてから知らせ、画面のほうがフェードで見せる（DeskScene.tsx）。重い作業が、見えている動きを止めない。
   */
  const show = async () => {
    if (!view || !prepared || cancelled) {
      return;
    }
    const { onStatus, onSettled } = view;
    // 1 つも置けなかったときだけ、机の色だけを見せる（文字とボタンはその上にあるので、案内は続けられる）
    if (items.length === 0) {
      onStatus("error");
      onSettled();
      return;
    }
    await drawOnce();
    if (!cancelled) {
      shown = true;
      onStatus("ready");
      onSettled();
    }
  };

  const boot = async () => {
    const bounds = {
      halfWidth: DESK_VISIBLE_WIDTH / 2,
      halfHeight: visibleHeight(size, DESK_VISIBLE_WIDTH) / 2,
    };
    addDeskStudio(scene, bounds, environment, SHADOW_LAYER);
    const created = await createRenderer(canvas, size, pixelRatio);
    if (created instanceof Error) {
      unsupported = true;
      view?.onStatus("error");
      return;
    }
    if (cancelled) {
      void created.dispose();
      return;
    }
    renderer = created;
  };

  /**
   * 準備の列。レンダラーを用意したあと、受け取った物を順に準備する。
   * three.js の compileAsync は、同時に 2 つ走らせると、途中の状態を互いに壊して失敗することがある。
   */
  let preparing = boot();

  return {
    attach(next) {
      view = next;
      retreat = createRetreat(next.reducedMotion);
      canvas.attach(next.context);
      if (unsupported) {
        next.onStatus("error");
        return;
      }
      void show();
    },

    resize(next) {
      const same = next.width === size.width && next.height === size.height;
      if (same || next.width <= 0 || next.height <= 0) {
        return;
      }
      size = next;
      placeCamera(camera, size, DESK_VISIBLE_WIDTH);
      renderer?.setSize(size.width, size.height, false);
      dirty = true;
    },

    grab(x, y) {
      const picked = pick(x, y);
      if (!picked || (penCap?.returning() && penCap.loose() === picked.item)) {
        return false;
      }
      // 指の下の点の高さで、机と平行な面に沿って動かす。掴んだ点が指の下から離れない
      const plane = new Plane(new Vector3(0, 0, 1), -picked.point.z);
      const point = rayAt(x, y).intersectPlane(plane, new Vector3());
      if (!point) {
        return false;
      }
      const { item } = picked;
      const { position } = item.physics.body;
      touch = {
        item,
        plane,
        offset: new Vector2(position.x - point.x, position.y - point.y),
        start: new Vector2(x, y),
        lastTime: performance.now(),
        grip: null,
      };
      return true;
    },

    drag(x, y) {
      if (!touch) {
        return false;
      }
      const { item, plane, offset } = touch;
      const started = !touch.grip;
      if (started && touch.start.distanceTo(new Vector2(x, y)) < DRAG_THRESHOLD) {
        return false;
      }
      const grip = touch.grip ?? lift(item);
      touch.grip = grip;
      const point = rayAt(x, y).intersectPlane(plane, new Vector3());
      if (!point) {
        return started;
      }
      touch.lastTime = performance.now();
      // 画面の外へ失くさないよう、外接箱ごと、出てよい範囲の内側に留める
      const goal = { x: point.x + offset.x, y: point.y + offset.y };
      const inside = keepInside(item.physics.body, item.bounds, goal);
      grip.moveTo(inside.x, inside.y);
      dirty = true;
      return started;
    },

    release() {
      if (!touch) {
        return;
      }
      // 離した物は、手で動かしていた速さのまま進み（慣性）、重力で落ち、机との摩擦で止まる
      letGo(performance.now() - touch.lastTime <= RELEASE_IDLE_MS);
      dirty = true;
    },

    tap(x, y) {
      const item = pick(x, y)?.item;
      // メモはタップしても動かさない。指で動かすことだけができる
      if (!item || touch?.grip || item.spec.kind === "memo") {
        return false;
      }
      righting = item.spec.kind === "notebook" ? createRighting(item) : null;
      if (!righting) {
        item.action?.tap();
      }
      dirty = true;
      return true;
    },

    reset() {
      letGo();
      righting = null;
      for (const item of items) {
        item.action?.reset();
      }
      // 外したキャップは、万年筆の reset が本体へ戻す。ほかの物を、はじめの位置へ戻す
      const loose = penCap?.loose();
      reset = createReset(items.filter((item) => item !== loose));
      dirty = true;
    },

    setRetreat(retreating, delayMs = 0) {
      if (!retreat.aim(retreating, delayMs)) {
        return;
      }
      if (retreating) {
        letGo();
      }
      dirty = true;
    },

    provide(kind, source) {
      if (provided.has(kind)) {
        return;
      }
      provided.add(kind);
      received.push({ kind, source });
      preparing = preparing.then(placeReceived);
    },

    dispose() {
      cancelled = true;
      void renderer?.setAnimationLoop(null);
      // 形・材質・テクスチャの GPU のメモリを返す（開き直したり、作り直したりするたびに積み上がらないように）
      disposeScene(scene);
      // removeBody は world.bodies から外すので、先頭から順に外す
      for (let body = world.bodies[0]; body; body = world.bodies[0]) {
        world.removeBody(body);
      }
      void renderer?.dispose();
      canvas.dispose();
    },
  };
}
