import { BackSide, FrontSide, Mesh } from "three/webgpu";
import type { Box3, BufferGeometry, Material, Object3D } from "three/webgpu";
import { meshParts } from "./merge-static.ts";

/**
 * 透ける樹脂（カセットの殻と CD の縁）を描く順。
 *
 * 樹脂は、ここまで描いた画面を写し取り、それを曲げて透かして見せる。画面を写すたびに GPU は描くのを中断するので、
 * 写す回数が、1 フレームの時間を大きく左右する。CD とカセットが画面の上で離れていれば、互いの絵は相手の写しに
 * 入らない。そこで、奥の樹脂どうし、手前の樹脂どうしを続けて描き、1 度の写しを一緒に使う（4 回を 2 回にする）。
 */
type PlasticLayer = "rear" | "front";

/** 奥の樹脂を描く順（この順に重ねる）。 */
export const REAR_ORDER = { back: 4, front: 5 };
/** 手前の樹脂を描く順。奥の樹脂を全部描いた後に描く。 */
export const FRONT_ORDER = { back: 6, front: 7 };

/** 描く順から、写しを一緒に使う組を求める。組に入らない物は null（自分だけの写しを使う）。 */
export function plasticLayer(renderOrder: number): PlasticLayer | null {
  if (renderOrder === REAR_ORDER.back || renderOrder === REAR_ORDER.front) {
    return "rear";
  }
  return renderOrder === FRONT_ORDER.back || renderOrder === FRONT_ORDER.front ? "front" : null;
}

/** CD の樹脂の、裏の面と表の面を、別のメッシュに分ける（別々の組に入れられるようにする）。 */
export function splitCdPlastic(root: Object3D): void {
  const plastics: Array<{ rear: Object3D; geometry: BufferGeometry; material: Material }> = [];
  root.traverse((object) => {
    const parts = meshParts(object);
    if (parts?.material.transparent) {
      plastics.push({ rear: object, ...parts });
    }
  });
  for (const { rear, geometry, material } of plastics) {
    // 組に入れないときは、裏、表の順に続けて描く。three.js は、同じ順の物を、先に作った物から描く
    const frontMaterial = material.clone();
    frontMaterial.side = FrontSide;
    material.side = BackSide;
    const front = new Mesh(geometry, frontMaterial);
    front.receiveShadow = rear.receiveShadow;
    rear.add(front);
  }
}

/** CD の描く順を決める。shared なら、カセットの樹脂と写しを一緒に使う。 */
export function layerCdPlastic(root: Object3D, shared: boolean): void {
  root.traverse((object) => {
    const parts = meshParts(object);
    if (parts?.material.transparent) {
      const order = parts.material.side === BackSide ? REAR_ORDER.back : FRONT_ORDER.back;
      object.renderOrder = shared ? order : 0;
    }
  });
}

/** 樹脂が画面を曲げて見せる幅と、外接箱と見た目の差より広い、余白（場面の単位）。 */
const APART_MARGIN = 0.3;

/** 2 つの物の外接箱が、カメラ（机の真上、高さ cameraHeight）から見て、余白を足しても重ならないか。 */
export function areApart(a: Box3, b: Box3, cameraHeight: number): boolean {
  return (["x", "y"] satisfies Array<"x" | "y">).some((axis) => {
    const [lowA, highA] = seenRange(a, axis, cameraHeight);
    const [lowB, highB] = seenRange(b, axis, cameraHeight);
    return highA + APART_MARGIN < lowB || highB + APART_MARGIN < lowA;
  });
}

/** 外接箱が、机の面のどこからどこまでを隠して見えるか（高い所ほど、画面の外側へ広がって見える）。 */
function seenRange({ min, max }: Box3, axis: "x" | "y", cameraHeight: number): [number, number] {
  const near = cameraHeight / (cameraHeight - max.z);
  return [Math.min(min[axis], min[axis] * near), Math.max(max[axis], max[axis] * near)];
}
