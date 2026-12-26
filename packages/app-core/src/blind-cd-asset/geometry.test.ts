import {
  DoubleSide,
  FrontSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Vector3,
} from "three";
import { describe, expect, it } from "vite-plus/test";
import {
  BLIND_CD_ENVELOPE_SIZE,
  createPillowyEnvelopeGeometry,
  hitsBlindCdSealAtRest,
  intersectBlindCdEnvelopeFront,
  updateSealGeometry,
} from "./geometry.ts";

const { width: w, height: h } = BLIND_CD_ENVELOPE_SIZE;
// 未開封のフォーカス表示と同じカメラの位置
const eye = new Vector3(0, 0.06, 5.8);
// 指に合わせて封筒が傾く範囲を含めて調べる
const tilts = [
  { x: 0, y: 0 },
  { x: 0.12, y: -0.18 },
  { x: -0.1, y: 0.2 },
];

type Sample = { raycaster: Raycaster; group: Group; toLocal: Matrix4 };

/** 傾けた封筒の前の、格子状の点へ向かう視線を順に返す。 */
function* samplesOver(mesh: Mesh, columns: number, rows: number): Generator<Sample> {
  for (const tilt of tilts) {
    const group = new Group();
    group.rotation.set(tilt.x, tilt.y, 0);
    group.add(mesh);
    group.updateMatrixWorld(true);
    const toLocal = new Matrix4().copy(group.matrixWorld).invert();
    for (let i = 0; i <= columns; i++) {
      for (let j = 0; j <= rows; j++) {
        const target = new Vector3(-2.2 + (4.4 * i) / columns, -2.2 + (4.6 * j) / rows, 0);
        yield { raycaster: new Raycaster(eye, target.sub(eye).normalize()), group, toLocal };
      }
    }
  }
}

describe("intersectBlindCdEnvelopeFront", () => {
  it("描画用の細かい形状へのレイキャストと、同じ点・同じ内外を返す", () => {
    const front = new Mesh(
      createPillowyEnvelopeGeometry(w, h, 1),
      new MeshBasicMaterial({ side: FrontSide }),
    );
    let compared = 0;
    let worstInner = 0;
    let worstEdge = 0;
    let missed = 0;
    let missedButInside = 0;
    for (const { raycaster, group, toLocal } of samplesOver(front, 24, 26)) {
      const point = intersectBlindCdEnvelopeFront(
        raycaster.ray.clone().applyMatrix4(toLocal),
        w,
        h,
      );
      const hit = raycaster.intersectObject(front)[0];
      if (!hit?.uv) {
        missed++;
        const inside =
          point !== null && point.u >= 0 && point.u <= 1 && point.v >= 0 && point.v <= 1;
        // 親指くぼみの奥（背面の紙が見える）は、内側として扱う
        if (inside && (point?.v ?? 0) < 0.88) {
          missedButInside++;
        }
        continue;
      }
      // 親指くぼみのある上端は、形の頂点がずれているので比べない
      if (hit.uv.y > 0.85) {
        continue;
      }
      compared++;
      const local = group.worldToLocal(hit.point.clone());
      expect(point).not.toBeNull();
      const gap = Math.hypot(
        (point?.x ?? Number.NaN) - local.x,
        (point?.y ?? Number.NaN) - local.y,
      );
      const onEdge = hit.uv.x < 0.08 || hit.uv.x > 0.92 || hit.uv.y < 0.1;
      if (onEdge) {
        worstEdge = Math.max(worstEdge, gap);
      } else {
        worstInner = Math.max(worstInner, gap);
      }
    }
    expect(compared).toBeGreaterThan(800);
    expect(missed).toBeGreaterThan(200);
    // 内側は描画用の形状とほぼ一致する（封筒の幅は 3.6）
    expect(worstInner).toBeLessThan(0.001);
    // 縁の急なふくらみは、描画用の形状が 2 本ほどの折れ線で近似しているので、その分だけずれる
    expect(worstEdge).toBeLessThan(0.1);
    expect(missedButInside).toBe(0);
  });
});

describe("hitsBlindCdSealAtRest", () => {
  it("剥がしていないシールの、前から見える部分へのレイキャストと同じ範囲で当たる", () => {
    const geom = new PlaneGeometry(0.48, 1.0, 12, 36);
    updateSealGeometry(geom, 0, h);
    const seal = new Mesh(geom, new MeshBasicMaterial({ side: DoubleSide }));
    let hits = 0;
    let mismatched = 0;
    for (const { raycaster, group, toLocal } of samplesOver(seal, 60, 64)) {
      // 背面へ回り込んだフラップ（z < 0）は封筒に隠れて見えないので、前側の当たりだけを数える
      const expected = raycaster
        .intersectObject(seal)
        .some((hit) => group.worldToLocal(hit.point.clone()).z > 0);
      const actual = hitsBlindCdSealAtRest(raycaster.ray.clone().applyMatrix4(toLocal), h);
      hits += expected ? 1 : 0;
      mismatched += expected === actual ? 0 : 1;
    }
    expect(hits).toBeGreaterThan(30);
    // 描画用の形状は折り返しの曲面を 8 本の折れ線で近似しているので、縁の数点だけ食い違ってよい
    expect(mismatched / hits).toBeLessThan(0.05);
  });
});
