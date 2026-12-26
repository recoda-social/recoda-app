import { screenCoordinate } from "three/tsl";
import {
  BackSide,
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  ShadowNodeMaterial,
} from "three/webgpu";
import type { BufferGeometry, Object3D } from "three/webgpu";
import { bayer4 } from "./display-tsl.ts";
import { addShadowProxy, meshParts } from "./merge-static.ts";
import { DESK_SHADOW_OPACITY } from "./studio.ts";

/**
 * CD の影のうち、ほかの物と違う 2 つを足す。
 * アルミの面は、ほかの物と同じく影の地図に描く（merge-static.ts の buildShadowProxies）。
 */

/** 透明な樹脂の縁と中心が落とす影の濃さの、アルミの面の影に対する割合。 */
const PLASTIC_SHADOW_SHARE = 0.5;

/** 透明な樹脂の影を足す。網点で間引いて、アルミの面より薄くする（カセットの曇った樹脂と同じ）。 */
export function addCdPlasticShadow(root: Object3D): void {
  const material = new MeshBasicNodeMaterial();
  material.side = DoubleSide;
  material.maskShadowNode = bayer4(screenCoordinate).lessThan(PLASTIC_SHADOW_SHARE);
  const plastics: Array<{ owner: Object3D; geometry: BufferGeometry }> = [];
  root.traverse((object) => {
    const parts = meshParts(object);
    // 樹脂は裏の面と表の面の 2 つに分けてある（同じ形なので、影は片方だけに置く）
    if (parts?.material.transparent && parts.material.side === BackSide) {
      plastics.push({ owner: object, geometry: parts.geometry });
    }
  });
  for (const { owner, geometry } of plastics) {
    addShadowProxy(owner, geometry, material);
  }
}

/**
 * CD の読み取り面とラベル面は、見本と同じく光を計算しない材質（MeshBasicNodeMaterial）で描くので、影を受けない。
 * 同じ形の面を、影だけを描く材質で重ね、上に載った物の影が CD に落ちるようにする（机の影と同じ濃さ）。
 */
export function addCdShadowReceivers(root: Object3D): void {
  root.traverse((object) => {
    const source: unknown = object instanceof Mesh ? object.material : null;
    if (
      !(object instanceof Mesh) ||
      !(source instanceof MeshBasicNodeMaterial) ||
      source.transparent
    ) {
      return;
    }
    const material = new ShadowNodeMaterial({ opacity: DESK_SHADOW_OPACITY });
    material.side = source.side;
    material.depthWrite = false;
    // 同じ面に重ねるので、奥行きを少し手前へずらして、ちらつかないようにする
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -1;
    // 形（geometry）は共有し、材質だけを影の材質にした複製を、元の面の子として重ねる
    const overlay = object.clone(false);
    overlay.material = material;
    overlay.position.set(0, 0, 0);
    overlay.quaternion.identity();
    overlay.scale.setScalar(1);
    overlay.receiveShadow = true;
    overlay.castShadow = false;
    object.add(overlay);
  });
}
