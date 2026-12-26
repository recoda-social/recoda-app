import {
  Fn,
  If,
  Loop,
  clamp,
  cos,
  float,
  floor,
  interleavedGradientNoise,
  ivec2,
  max,
  min,
  screenCoordinate,
  sin,
  sqrt,
  texture,
  vec2,
  vec4,
} from "three/tsl";
import {
  FloatType,
  NearestFilter,
  NodeMaterial,
  QuadMesh,
  RGFormat,
  RenderTarget,
  ShadowNode,
} from "three/webgpu";
import type {
  DepthTexture,
  DirectionalLight,
  DirectionalLightShadow,
  NodeFrame,
  Renderer,
  Texture,
} from "three/webgpu";
import type { FloatNode, Vec2Node, Vec3Node, Vec4Node } from "./display-tsl.ts";

/**
 * 大きさのある光が落とす影。光を点ではなく円い面とみなすと、影の縁には、光の一部だけがさえぎられる所（半影）ができる。
 * 半影の幅は、影を落とす物から受ける面までの距離 × 光の見かけの大きさ。だから、机に触れた物の影は縁がはっきりし、
 * 高く浮いた物の影はぼける。
 *
 * 影の地図（光から見た、いちばん手前の物の深さ）を描いたあと、次の順に求める。
 * 1. 地図をマス（TILE × TILE 画素）に分け、マスごとに、そこへ影を落としうる範囲の、いちばん光に近い深さと、いちばん遠い深さを求める。
 * 2. 画面の画素ごとに、自分のマスを 1 回読む。影を落としうる物が無い所（机のほとんど）と、まわりの全部がさえぎられている所は、
 *    そこで終わる。
 * 3. 残った影の縁では、まわりを探して、光をさえぎる物までの距離を求め、その距離から決まる半影の円の中で、光が届く割合を数える。
 */

/** 光の見かけの半径（光までの距離に対する割合）。1.5 m 先にある、直径 15 cm の照明。 */
const LIGHT_RADIUS = 0.05;
/** 影を落とす物と受ける面の距離の上限（場面の単位）。物を重ねて持ち上げた高さより大きい。 */
const MAX_DISTANCE = 1.4;
/** 半影の円の半径の下限（影の地図の画素）。地図の画素の角と、透ける材質の網点が見えないようにする。 */
const MIN_RADIUS = 3;
/** マスの 1 辺（影の地図の画素）。 */
const TILE = 8;
const SEARCH_SAMPLES = 12;
const FILTER_SAMPLES = 16;
/** 光に対して傾いた面が、自分の影で暗くならないための、円の半径に掛けるゆとり（光と机の面の傾きの正接）。 */
const SLOPE = 0.65;
/** 円の中に点をむらなく並べるための、隣の点との角度（黄金角）。 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** 円の中の count 個の点（半径 1 の円）を順に渡す。start は、1 つ目の点の向き。 */
function eachDiskPoint(
  count: number,
  start: Vec2Node,
  visit: (point: Vec2Node, radius: FloatNode) => void,
): void {
  const turnCos = Math.cos(GOLDEN_ANGLE);
  const turnSin = Math.sin(GOLDEN_ANGLE);
  const direction = start.toVar();
  Loop(count, ({ i }) => {
    const radius = sqrt(float(i).add(0.5).div(count)).toVar();
    visit(direction.mul(radius), radius);
    // 三角関数を点ごとに計算しないよう、向きを黄金角だけ回していく
    direction.assign(
      vec2(
        direction.x.mul(turnCos).sub(direction.y.mul(turnSin)),
        direction.x.mul(turnSin).add(direction.y.mul(turnCos)),
      ),
    );
  });
}

/** side × side のマス目を順に渡す（0〜side-1 の横と縦の番号）。 */
function eachCell(side: number, visit: (cell: Vec2Node) => void): void {
  Loop(side * side, ({ i }) => {
    const index = float(i).toVar();
    const row = floor(index.add(0.5).div(side)).toVar();
    visit(vec2(index.sub(row.mul(side)), row));
  });
}

/** 画像の (x, y) の画素の値。範囲の外は、縁の画素の値にする。 */
function readAt(source: Texture, width: number, height: number) {
  const node = texture(source);
  return (at: Vec2Node): Vec4Node =>
    node.load(ivec2(clamp(at, vec2(0), vec2(width - 1, height - 1))));
}

/** 影の地図を描いたら、続けて renderTiles を呼ぶ影。 */
class TiledShadowNode extends ShadowNode {
  readonly #shadow: DirectionalLightShadow;
  readonly #renderTiles: (renderer: Renderer) => void;

  constructor(
    light: DirectionalLight,
    shadow: DirectionalLightShadow,
    renderTiles: (renderer: Renderer) => void,
  ) {
    super(light, shadow);
    this.#shadow = shadow;
    this.#renderTiles = renderTiles;
  }

  override updateBefore(frame: NodeFrame): boolean | undefined {
    // three.js は、影の地図を描いたときだけ needsUpdate を false に戻す（シェーダーを組むだけのときは描かない）
    this.#shadow.needsUpdate = true;
    const result = super.updateBefore(frame);
    if (!this.#shadow.needsUpdate && frame.renderer) {
      this.#renderTiles(frame.renderer);
    }
    return result;
  }
}

/** light の影を、大きさのある光の影にする。影のカメラの範囲と地図の大きさは、先に決めておく。 */
export function castSoftShadow(light: DirectionalLight): void {
  const { shadow } = light;
  const { camera, mapSize } = shadow;
  const width = camera.right - camera.left;
  const height = camera.top - camera.bottom;
  const depth = camera.far - camera.near;
  const texel = Math.max(width / mapSize.width, height / mapSize.height);
  const minRadius = texel * MIN_RADIUS;
  const columns = mapSize.width / TILE;
  const rows = mapSize.height / TILE;

  const tileTarget = () =>
    new RenderTarget(columns, rows, {
      type: FloatType,
      format: RGFormat,
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
  /** マスの中で、いちばん光に近い深さと、いちばん遠い深さ。 */
  const tiles = { target: tileTarget(), material: new NodeMaterial() };
  /** マスへ影を落としうる範囲の、いちばん光に近い深さと、いちばん遠い深さ。 */
  const around = { target: tileTarget(), material: new NodeMaterial() };

  /** 机の面の深さ（影の地図の上の位置 uv ごと）。物が受ける面は机より光に近いので、影が届く距離の上限になる。 */
  shadow.updateMatrices(light);
  const [, , rightZ = 0, , , , upZ = 0, , , , backZ = 1, , , , originZ = 0] =
    camera.matrixWorld.elements;
  const deskDepth = (uv: Vec2Node): FloatNode => {
    const right = uv.x.mul(width).add(camera.left);
    const up = uv.y.oneMinus().mul(height).add(camera.bottom);
    const distance = right.mul(rightZ).add(up.mul(upZ)).add(originZ).div(backZ);
    return distance.sub(camera.near).div(depth);
  };

  const prepareTiles = (depthTexture: DepthTexture) => {
    const depthAt = readAt(depthTexture, mapSize.width, mapSize.height);
    tiles.material.fragmentNode = Fn(() => {
      const corner = floor(screenCoordinate.xy).mul(TILE).toVar();
      const nearest = float(1).toVar();
      const farthest = float(0).toVar();
      eachCell(TILE, (cell) => {
        const found = depthAt(corner.add(cell)).x.toVar();
        nearest.assign(min(nearest, found));
        farthest.assign(max(farthest, found));
      });
      return vec4(nearest, farthest, 0, 1);
    })();
    const tileAt = readAt(tiles.target.texture, columns, rows);
    const reach = Math.ceil((LIGHT_RADIUS * MAX_DISTANCE) / (texel * TILE));
    around.material.fragmentNode = Fn(() => {
      const tile = floor(screenCoordinate.xy).toVar();
      const desk = deskDepth(tile.add(0.5).div(vec2(columns, rows))).toVar();
      /** 深さ near の物が、机の面に作る半影の半径（少し広めに取る）。 */
      const penumbraOf = (near: FloatNode) =>
        desk
          .sub(near)
          .mul(depth * LIGHT_RADIUS)
          .add(minRadius * 1.5);
      const eachTile = (visit: (found: Vec4Node, away: FloatNode) => void) =>
        eachCell(reach * 2 + 1, (cell) => {
          const offset = cell.sub(reach).toVar();
          // マスどうしの、いちばん近い所の距離
          const gap = max(offset.abs().sub(1), 0).length();
          visit(tileAt(tile.add(offset)).toVar(), gap.mul(TILE * texel).toVar());
        });
      const nearest = float(1).toVar();
      eachTile((found, away) => {
        const reaches = penumbraOf(found.x).greaterThanEqual(away);
        nearest.assign(reaches.select(min(nearest, found.x), nearest));
      });
      // 影を落とす物が無くても、自分のマスは必ず数える
      const radius = max(penumbraOf(nearest), 0).toVar();
      const farthest = float(0).toVar();
      eachTile((found, away) => {
        farthest.assign(radius.greaterThanEqual(away).select(max(farthest, found.y), farthest));
      });
      return vec4(nearest, farthest, 0, 1);
    })();
  };

  /** 光が届く割合（0〜1）。 */
  const filterNode = Fn(
    ({ depthTexture, shadowCoord }: { depthTexture: DepthTexture; shadowCoord: Vec3Node }) => {
      prepareTiles(depthTexture);
      const aroundAt = readAt(around.target.texture, columns, rows);
      const depthAt = readAt(depthTexture, mapSize.width, mapSize.height);
      const depthMap = texture(depthTexture);
      const uv = shadowCoord.xy;
      const lit = float(1).toVar();
      const range = aroundAt(uv.mul(vec2(columns, rows))).toVar();
      /** いちばん光に近い物と、いちばん遠い物から、受ける面までの距離。 */
      const longest = shadowCoord.z.sub(range.x).mul(depth).toVar();
      const shortest = shadowCoord.z.sub(range.y).mul(depth).toVar();
      If(shortest.greaterThan(max(longest.mul(LIGHT_RADIUS), minRadius).mul(SLOPE)), () => {
        // まわりの全部が、受ける面より光に近い。光はまったく届かない
        lit.assign(0);
      }).ElseIf(longest.greaterThan(minRadius * SLOPE), () => {
        // 点の並びを画素ごとに回して、縞をなくす
        const spin = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2);
        const start = vec2(cos(spin), sin(spin)).toVar();
        const searchRadius = max(longest.mul(LIGHT_RADIUS), minRadius).toVar();
        const total = float(0).toVar();
        const count = float(0).toVar();
        eachDiskPoint(SEARCH_SAMPLES, start, (point, radius) => {
          const at = uv.add(point.mul(searchRadius).div(vec2(width, height)));
          const distance = shadowCoord.z
            .sub(depthAt(at.mul(vec2(mapSize.width, mapSize.height))).x)
            .mul(depth)
            .toVar();
          // この点が、この距離から見える光の円の中にあるか（外なら、光をさえぎらない）
          const away = searchRadius.mul(radius);
          const inLight = distance.mul(LIGHT_RADIUS).add(minRadius).greaterThanEqual(away);
          // 光に対して傾いた面は、少し離れた所の自分の面のほうが光に近い。その分は、さえぎる物に数えない
          const isOther = distance.greaterThan(max(away, minRadius).mul(SLOPE));
          If(inLight.and(isOther), () => {
            total.addAssign(distance);
            count.addAssign(1);
          });
        });
        // まわりの全部がさえぎっていれば、光はまったく届かない
        If(count.greaterThan(SEARCH_SAMPLES - 0.5), () => {
          lit.assign(0);
        }).ElseIf(count.greaterThan(0), () => {
          const penumbra = max(total.div(count).mul(LIGHT_RADIUS), minRadius).toVar();
          const reference = shadowCoord.z.sub(penumbra.mul(SLOPE / depth)).toVar();
          const sum = float(0).toVar();
          eachDiskPoint(FILTER_SAMPLES, start, (point) => {
            const at = uv.add(point.mul(penumbra).div(vec2(width, height)));
            sum.addAssign(depthMap.sample(at).compare(reference));
          });
          lit.assign(sum.div(FILTER_SAMPLES));
        });
      });
      return lit;
    },
  );

  const quad = new QuadMesh(tiles.material);
  const renderTiles = (renderer: Renderer) => {
    const target = renderer.getRenderTarget();
    for (const pass of [tiles, around]) {
      renderer.setRenderTarget(pass.target);
      quad.material = pass.material;
      quad.render(renderer);
    }
    renderer.setRenderTarget(target);
  };
  light.addEventListener("dispose", () => {
    for (const { target, material } of [tiles, around]) {
      target.dispose();
      material.dispose();
    }
  });

  // three.js の型の定義に無い口（ぼかし方と、影の部品の差し替え）を使う
  Object.assign(shadow, {
    filterNode,
    shadowNode: new TiledShadowNode(light, shadow, renderTiles),
  });
}
