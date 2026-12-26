import { Box3, Group, PerspectiveCamera, Quaternion, Scene, Sphere, Vector3 } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import type { RNCanvasContext } from "react-native-webgpu";
import { DESK_ASSETS } from "./desk-assets.ts";
import { prepareDeskModel } from "./desk-models.ts";
import { DeskCanvas } from "./desk-canvas.ts";
import { createRenderer, disposeScene, placeCamera } from "./desk-renderer.ts";
import type { DeskSize, DeskStatus } from "./desk-renderer.ts";
import { loadGlbModel } from "./glb-source.ts";
import { DESK_ITEMS, deskItemOrientation } from "./layout.ts";
import { deskMaterialTuner } from "./materials.ts";
import type { DeskModelKind } from "./materials.ts";
import { SHADOW_LAYER } from "./merge-static.ts";
import { addDeskStudio } from "./studio.ts";
import { createStudioEnvironment } from "./studio-environment.ts";

/** 画面の幅に写る机の広さ。1 つの物を大きく見せる。 */
const LAB_VISIBLE_WIDTH = 1.7;
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 3;
/** 指で 1 pt 動かしたときに回す角度（ラジアン）。 */
const ROTATE_PER_POINT = 0.01;

export type LabScene = {
  resize: (size: DeskSize) => void;
  /** 見る物を替える。読み込みとシェーダーの準備が終わるまで、前の物を見せたままにする。 */
  show: (kind: DeskModelKind) => void;
  /** 指の移動量（pt）だけ、画面の縦横の軸のまわりに回す。 */
  rotate: (dx: number, dy: number) => void;
  /** 指の移動量（pt）だけ、机と平行に動かす。 */
  move: (dx: number, dy: number) => void;
  /** 指で広げ始めたときの大きさに対する倍率。 */
  beginZoom: () => void;
  zoom: (scale: number) => void;
  /** 向き・位置・大きさを、机に置いたときと同じに戻す。 */
  reset: () => void;
  /** いまの向き（四元数 x, y, z, w）。layout.ts の pose にそのまま書ける。 */
  pose: () => readonly [number, number, number, number] | null;
  dispose: () => void;
};

type MountOptions = {
  context: RNCanvasContext;
  size: DeskSize;
  pixelRatio: number;
  initialKind: DeskModelKind;
  onStatus: (status: DeskStatus) => void;
};

type LabItem = {
  /** 回す中心を外接球の中心に合わせた入れ物。 */
  pivot: Group;
  /** 外接球の半径。机に潜らないよう、この高さに浮かせる。 */
  radius: number;
  /** 置いたときの向き（layout.ts の pose か lay）。 */
  orientation: Quaternion;
};

/** 向きの数値を、小数 4 桁に丸める。 */
function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * 見本の HTML と見比べるための場面。6 つの物から 1 つだけを机の中央に浮かせて置き、指で回して動かす。
 * 光・環境・机・カメラはオンボーディングの机と同じで、固定する。
 */
export function mountLabScene({
  context,
  size: initialSize,
  pixelRatio,
  initialKind,
  onStatus,
}: MountOptions): LabScene {
  let size = initialSize;
  let cancelled = false;
  let renderer: WebGPURenderer | null = null;
  let dirty = true;
  let current: LabItem | null = null;
  let requested: DeskModelKind = initialKind;
  let zoom = 1;
  let zoomStart = 1;
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, size.width / size.height, 1, 40);
  placeCamera(camera, size, LAB_VISIBLE_WIDTH);
  const holder = new Group();
  scene.add(holder);
  const cache = new Map<DeskModelKind, LabItem | Error>();
  const axisX = new Vector3(1, 0, 0);
  const axisY = new Vector3(0, 1, 0);

  const prepare = async (kind: DeskModelKind): Promise<LabItem | Error> => {
    const cached = cache.get(kind);
    if (cached) {
      return cached;
    }
    const spec = DESK_ITEMS.find((item) => item.kind === kind);
    if (!spec) {
      return new Error(`${kind} の見本がありません`);
    }
    const model = await loadGlbModel(DESK_ASSETS[kind], deskMaterialTuner(kind));
    if (model instanceof Error) {
      cache.set(kind, model);
      return model;
    }
    prepareDeskModel(kind, model);
    // 机に置いたときと同じ向きで始める（机の上の回転 spin は除く）
    const orientation = deskItemOrientation(spec);
    const orient = new Group();
    orient.quaternion.copy(orientation);
    if (kind === "cd") {
      // CD のモデルはメートル単位（半径 0.06）なので、他の物（デシメートル基準）と同じ大きさに揃える
      orient.scale.setScalar(10);
    }
    orient.add(model.root);
    orient.updateMatrixWorld(true);
    const sphere = new Box3().setFromObject(orient).getBoundingSphere(new Sphere());
    orient.position.copy(sphere.center).negate();
    const pivot = new Group();
    pivot.add(orient);
    const item: LabItem = {
      pivot,
      radius: sphere.radius,
      orientation,
    };
    cache.set(kind, item);
    return item;
  };

  const applyZoom = () => {
    if (current) {
      // 大きくしても机に潜らないよう、外接球の半径の分だけ浮かせる
      holder.scale.setScalar(zoom);
      holder.position.z = current.radius * zoom + 0.02;
    }
  };

  const reset = () => {
    zoom = 1;
    holder.position.set(0, 0, 0);
    holder.quaternion.identity();
    applyZoom();
    dirty = true;
  };

  const swapTo = async (kind: DeskModelKind) => {
    if (!renderer) {
      return;
    }
    onStatus("loading");
    const item = await prepare(kind);
    if (cancelled || requested !== kind) {
      return;
    }
    if (item instanceof Error) {
      onStatus("error");
      return;
    }
    if (current) {
      holder.remove(current.pivot);
    }
    holder.add(item.pivot);
    current = item;
    reset();
    await renderer.compileAsync(scene, camera).catch(() => undefined);
    if (cancelled || requested !== kind) {
      return;
    }
    dirty = true;
    onStatus("ready");
  };

  const boot = async () => {
    const canvas = new DeskCanvas();
    canvas.attach(context);
    const created = await createRenderer(canvas, size, pixelRatio);
    if (cancelled) {
      if (!(created instanceof Error)) {
        void created.dispose();
      }
      return;
    }
    if (created instanceof Error) {
      onStatus("error");
      return;
    }
    renderer = created;
    addDeskStudio(scene, { halfWidth: 2, halfHeight: 4 }, createStudioEnvironment(), SHADOW_LAYER);
    await swapTo(requested);

    const tick = () => {
      if (cancelled || !renderer) {
        return;
      }
      if (dirty && current) {
        dirty = false;
        renderer.render(scene, camera);
        context.present();
      }
    };
    // three.js のループで回す（影の地図を毎フレーム描き直すため。desk-scene.ts と同じ）
    void renderer.setAnimationLoop(tick);
  };

  void boot();

  return {
    resize(next) {
      if (next.width <= 0 || next.height <= 0) {
        return;
      }
      size = next;
      placeCamera(camera, size, LAB_VISIBLE_WIDTH);
      renderer?.setSize(size.width, size.height, false);
      dirty = true;
    },

    show(kind) {
      requested = kind;
      void swapTo(kind);
    },

    rotate(dx, dy) {
      // 画面の横の動きは縦の軸のまわりに、縦の動きは横の軸のまわりに回す（指で球を転がす向き）
      const turn = new Quaternion()
        .setFromAxisAngle(axisY, dx * ROTATE_PER_POINT)
        .multiply(new Quaternion().setFromAxisAngle(axisX, dy * ROTATE_PER_POINT));
      holder.quaternion.premultiply(turn).normalize();
      dirty = true;
    },

    move(dx, dy) {
      const scale = LAB_VISIBLE_WIDTH / size.width;
      holder.position.x += dx * scale;
      holder.position.y -= dy * scale;
      dirty = true;
    },

    beginZoom() {
      zoomStart = zoom;
    },

    zoom(scale) {
      zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomStart * scale));
      applyZoom();
      dirty = true;
    },

    reset,

    pose() {
      if (!current) {
        return null;
      }
      const q = holder.quaternion.clone().multiply(current.orientation).normalize();
      return [round4(q.x), round4(q.y), round4(q.z), round4(q.w)];
    },

    dispose() {
      cancelled = true;
      void renderer?.setAnimationLoop(null);
      // 読み込んだ物（cache の物も含めて場面の外にある物）の GPU のメモリを返す
      for (const item of cache.values()) {
        if (!(item instanceof Error)) {
          scene.add(item.pivot);
        }
      }
      disposeScene(scene);
      void renderer?.dispose();
    },
  };
}
