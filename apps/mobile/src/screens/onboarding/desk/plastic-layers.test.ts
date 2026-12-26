import {
  BackSide,
  Box3,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from "three/webgpu";
import { describe, expect, it } from "vite-plus/test";
import { meshParts } from "./merge-static.ts";
import { areApart, layerCdPlastic, plasticLayer, splitCdPlastic } from "./plastic-layers.ts";

const CAMERA_HEIGHT = 10;

/** 中心が (x, y)、1 辺が 1、上の面の高さが top の箱。 */
function boxAt(x: number, y: number, top: number): Box3 {
  return new Box3(new Vector3(x - 0.5, y - 0.5, top - 0.1), new Vector3(x + 0.5, y + 0.5, top));
}

describe("areApart", () => {
  it("画面の上で離れている物は、離れているとみなす", () => {
    expect(areApart(boxAt(0, 0, 0.1), boxAt(0, 2, 0.1), CAMERA_HEIGHT)).toBe(true);
  });

  it("重なっている物と、樹脂が曲げて見せる幅より近い物は、離れているとみなさない", () => {
    expect(areApart(boxAt(0, 0, 0.1), boxAt(0.5, 0.5, 0.5), CAMERA_HEIGHT)).toBe(false);
    expect(areApart(boxAt(0, 0, 0.1), boxAt(0, 1.2, 0.1), CAMERA_HEIGHT)).toBe(false);
  });

  it("高く持ち上げた物は、画面の外側へ広がって見える分も数える", () => {
    const low = boxAt(2, 0, 0.1);
    const other = boxAt(3.5, 0, 0.1);
    expect(areApart(low, other, CAMERA_HEIGHT)).toBe(true);
    expect(areApart(boxAt(2, 0, 1), other, CAMERA_HEIGHT)).toBe(false);
  });
});

describe("CD の樹脂", () => {
  it("裏の面と表の面に分け、写しを一緒に使うときだけ、奥の組と手前の組に入れる", () => {
    const root = new Group();
    const material = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide });
    root.add(new Mesh(new BufferGeometry(), material));
    splitCdPlastic(root);
    const layers = () => {
      const found: Array<[unknown, string | null]> = [];
      root.traverse((object) => {
        const parts = meshParts(object);
        if (parts) {
          found.push([parts.material.side, plasticLayer(object.renderOrder)]);
        }
      });
      return found;
    };
    layerCdPlastic(root, true);
    expect(layers()).toEqual([
      [BackSide, "rear"],
      [FrontSide, "front"],
    ]);
    layerCdPlastic(root, false);
    expect(layers()).toEqual([
      [BackSide, null],
      [FrontSide, null],
    ]);
  });
});
