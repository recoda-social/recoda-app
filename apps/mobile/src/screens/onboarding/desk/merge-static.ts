import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Material,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  Sphere,
  Vector3,
} from "three/webgpu";
import type { Object3D, Side } from "three/webgpu";

/**
 * 動かない部品の、同じ材質のメッシュを 1 つにまとめる（描く回数を減らす）。
 * three.js は、メッシュ 1 つごとに JS で描く準備をする（影の描画でもう一度）。部品が多いと、ここが重い。
 * - keep の名前の部品（めくる・回す・外すなど、別々に動かす部品）の中は、その部品の中だけでまとめ、部品の子に置く。
 * - exclude の名前の部品（形を毎フレーム曲げるもの）は、まとめない。
 * 描く順（renderOrder）は保つ。半透明のものは、同じ部品の中のものだけをまとめる。
 */
export function mergeStaticMeshes(
  root: Object3D,
  keep: ReadonlySet<string>,
  exclude: ReadonlySet<string> = new Set(),
): void {
  root.updateWorldMatrix(true, true);
  const groups = new Map<
    string,
    Array<{ mesh: Object3D; owner: Object3D; geometry: BufferGeometry; material: Material }>
  >();
  root.traverse((object) => {
    const parts = meshParts(object);
    if (!parts || nearestNamed(object, root, exclude)) {
      return;
    }
    const { geometry, material } = parts;
    // 別々に動かす部品（keep）の中は、その部品の中だけでまとめる（部品と一緒に回る・外れる）
    const owner = nearestNamed(object.parent, root, keep) ?? root;
    const names = attributeNames(geometry);
    // 描く順を決めたメッシュは、同じ順のものだけをまとめる。半透明のものは、同じ部品の中だけでまとめる
    // （部品どうしの重なりの順は、three.js が物ごとの距離で並べるので、別の部品とはまとめない）
    const parent = material.transparent ? (object.parent?.uuid ?? "") : "";
    const key = `${owner.uuid}|${material.uuid}|${names}|${object.castShadow}|${object.receiveShadow}|${object.renderOrder}|${parent}`;
    const list = groups.get(key) ?? [];
    list.push({ mesh: object, owner, geometry, material });
    groups.set(key, list);
  });
  for (const list of groups.values()) {
    const first = list[0];
    if (!first || list.length < 2) {
      continue;
    }
    const ownerInverse = new Matrix4().copy(first.owner.matrixWorld).invert();
    const parts = list.map(({ mesh, geometry }) =>
      transformed(geometry, new Matrix4().multiplyMatrices(ownerInverse, mesh.matrixWorld)),
    );
    const merged = concatGeometries(parts);
    for (const part of parts) {
      part.dispose();
    }
    const mesh = new Mesh(merged, first.material);
    mesh.renderOrder = first.mesh.renderOrder;
    mesh.name = `merged:${first.material.name}`;
    mesh.castShadow = first.mesh.castShadow;
    mesh.receiveShadow = first.mesh.receiveShadow;
    first.owner.add(mesh);
    for (const { mesh: original, geometry } of list) {
      original.removeFromParent();
      geometry.dispose();
    }
  }
}

/** メッシュなら、その形と（1 つだけの）材質。 */
export function meshParts(
  object: Object3D,
): { geometry: BufferGeometry; material: Material } | null {
  if (!(object instanceof Mesh)) {
    return null;
  }
  const geometry: unknown = object.geometry;
  const material: unknown = object.material;
  return isGeometry(geometry) && isMaterial(material) ? { geometry, material } : null;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function isMaterial(value: unknown): value is Material {
  return value instanceof Material;
}

/** object から root の手前まで親をたどり、最初に見つかる names の名前の部品。無ければ null。 */
function nearestNamed(
  object: Object3D | null,
  root: Object3D,
  names: ReadonlySet<string>,
): Object3D | null {
  for (let node = object; node && node !== root; node = node.parent) {
    if (names.has(node.name)) {
      return node;
    }
  }
  return null;
}

/** 形が持つ属性の名前（同じ属性の形だけを、1 つにまとめられる）。 */
function attributeNames(geometry: BufferGeometry): string {
  return Object.keys(geometry.attributes).sort().join(",");
}

/**
 * matrix で動かした形。位置と法線だけを新しく作り、ほかの属性と添字は元の形と共有する。
 * three.js の applyMatrix4 と同じ値になる。three.js は頂点ごとに Vector3 の関数を何度も呼ぶので、読み込みが遅くなる。
 */
function transformed(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setIndex(geometry.index);
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(name);
    if (name === "position") {
      shape.setAttribute(name, transformedBy(attribute.array, matrix.elements, 4, false));
    } else if (name === "normal") {
      const { elements } = new Matrix3().getNormalMatrix(matrix);
      shape.setAttribute(name, transformedBy(attribute.array, elements, 3, true));
    } else {
      shape.setAttribute(name, attribute);
    }
  }
  return shape;
}

/** 詰めて並んだ 3 つ組に、列優先の行列（1 列に rows 個）を掛ける。4 列目があれば、平行移動として足す。 */
function transformedBy(
  source: ArrayLike<number>,
  elements: ReadonlyArray<number>,
  rows: 3 | 4,
  unit: boolean,
): BufferAttribute {
  const column = (index: number) => {
    const [x = 0, y = 0, z = 0] = elements.slice(index * rows, index * rows + 3);
    return { x, y, z };
  };
  const [a, b, c, move] = [column(0), column(1), column(2), column(3)];
  const array = new Float32Array(source.length);
  for (let i = 0; i < source.length; i += 3) {
    const px = source[i] ?? 0;
    const py = source[i + 1] ?? 0;
    const pz = source[i + 2] ?? 0;
    const x = a.x * px + b.x * py + c.x * pz + move.x;
    const y = a.y * px + b.y * py + c.y * pz + move.y;
    const z = a.z * px + b.z * py + c.z * pz + move.z;
    const scale = unit ? 1 / (Math.sqrt(x * x + y * y + z * z) || 1) : 1;
    array[i] = x * scale;
    array[i + 1] = y * scale;
    array[i + 2] = z * scale;
  }
  return new BufferAttribute(array, 3);
}

/** 同じ属性を持つ形を、頂点と添字をつないで 1 つにする。 */
function concatGeometries(parts: ReadonlyArray<BufferGeometry>): BufferGeometry {
  const merged = new BufferGeometry();
  const first = parts[0];
  if (!first) {
    return merged;
  }
  let vertexTotal = 0;
  let indexTotal = 0;
  for (const part of parts) {
    const count = part.getAttribute("position").count;
    vertexTotal += count;
    indexTotal += part.index?.count ?? count;
  }
  for (const name of Object.keys(first.attributes)) {
    const itemSize = first.getAttribute(name).itemSize;
    const array = new Float32Array(vertexTotal * itemSize);
    let offset = 0;
    for (const part of parts) {
      const attribute = part.getAttribute(name);
      const source = attribute.array;
      if (
        attribute instanceof BufferAttribute &&
        !attribute.normalized &&
        source.length === attribute.count * itemSize
      ) {
        // 詰めて並んだ属性は、まとめて写す（1 要素ずつ getComponent で読むと、頂点が多いときに遅い）
        array.set(source, offset * itemSize);
      } else {
        for (let i = 0; i < attribute.count; i += 1) {
          for (let c = 0; c < itemSize; c += 1) {
            array[(offset + i) * itemSize + c] = attribute.getComponent(i, c);
          }
        }
      }
      offset += attribute.count;
    }
    merged.setAttribute(name, new BufferAttribute(array, itemSize));
  }
  const index = new Uint32Array(indexTotal);
  let base = 0;
  let cursor = 0;
  for (const part of parts) {
    const count = part.getAttribute("position").count;
    const source = part.index?.array;
    for (let i = 0; i < (source?.length ?? count); i += 1) {
      index[cursor] = base + (source ? (source[i] ?? 0) : i);
      cursor += 1;
    }
    base += count;
  }
  merged.setIndex(new BufferAttribute(index, 1));
  setBounds(merged);
  return merged;
}

/**
 * 詰めて並んだ位置から、外接箱と外接球を求めて持たせる。three.js の computeBoundingBox と computeBoundingSphere と
 * 同じ値になる。three.js は頂点ごとに Vector3 と Box3 の関数を何度も呼ぶので、頂点が多いと読み込みが遅くなる。
 */
export function setBounds(geometry: BufferGeometry): void {
  const { array } = geometry.getAttribute("position");
  let [minX, minY, minZ] = [Infinity, Infinity, Infinity];
  let [maxX, maxY, maxZ] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < array.length; i += 3) {
    const x = array[i] ?? 0;
    const y = array[i + 1] ?? 0;
    const z = array[i + 2] ?? 0;
    minX = x < minX ? x : minX;
    maxX = x > maxX ? x : maxX;
    minY = y < minY ? y : minY;
    maxY = y > maxY ? y : maxY;
    minZ = z < minZ ? z : minZ;
    maxZ = z > maxZ ? z : maxZ;
  }
  const box = new Box3(new Vector3(minX, minY, minZ), new Vector3(maxX, maxY, maxZ));
  const center = box.getCenter(new Vector3());
  let farthest = 0;
  for (let i = 0; i < array.length; i += 3) {
    const dx = center.x - (array[i] ?? 0);
    const dy = center.y - (array[i + 1] ?? 0);
    const dz = center.z - (array[i + 2] ?? 0);
    const distance = dx * dx + dy * dy + dz * dz;
    farthest = distance > farthest ? distance : farthest;
  }
  geometry.boundingBox = box;
  geometry.boundingSphere = new Sphere(center, Math.sqrt(farthest));
}

/** 影だけを描く層。机の光の影のカメラは、この層だけを見る（studio.ts）。画面のカメラは見ない。 */
export const SHADOW_LAYER = 1;

const plainShadowMaterials = new Map<Side, Material>();

/** 影の形だけに使う、何も描かない材質（面の向きごとに 1 つ）。 */
function plainShadowMaterial(side: Side): Material {
  const found = plainShadowMaterials.get(side);
  if (found) {
    return found;
  }
  const material = new MeshBasicNodeMaterial();
  material.side = side;
  material.name = "shadow-proxy";
  plainShadowMaterials.set(side, material);
  return material;
}

/**
 * 影を落とす部品を、影を描くためだけの形にまとめる（影を描く回数を減らす）。
 * 影は形しか見ないので、材質が違っても、同じ部品（keep の名前の部品、なければ物全体）の中なら 1 つにできる。
 * - 影の形は SHADOW_LAYER だけに置くので、画面には描かれない。元の部品は画面にだけ描かれる。
 * - 半透明の材質（網点で影を薄くするもの）は、材質ごとにまとめる。
 * - bent の名前の部品（めくるときに両面を見せて曲げるもの）はまとめず、部品ごとに、位置と添字の配列を元の部品と
 *   共有した形を置く（曲げると、影も一緒に曲がる）。
 * 不透明の部品の影は、元の材質では描かない。画像の付いた材質で影を描くと、three.js が材質ごとに影のシェーダーを組む。
 */
export function buildShadowProxies(
  root: Object3D,
  keep: ReadonlySet<string>,
  bent: ReadonlySet<string>,
): void {
  root.updateWorldMatrix(true, true);
  const groups = new Map<
    string,
    { owner: Object3D; material: Material; parts: Array<BufferGeometry> }
  >();
  const bending: Array<{ object: Object3D; geometry: BufferGeometry }> = [];
  root.traverse((object) => {
    const parts = meshParts(object);
    if (!parts || !object.castShadow || !object.visible) {
      return;
    }
    const { geometry, material } = parts;
    if (nearestNamed(object, root, bent)) {
      bending.push({ object, geometry });
      return;
    }
    const owner = nearestNamed(object.parent, root, keep) ?? root;
    // 半透明の材質（カセットの樹脂）は、網点で影を薄くする（maskShadowNode）ので、その材質のまま影を描く
    const plain = !material.transparent;
    const names = plain ? "position" : attributeNames(geometry);
    const key = `${owner.uuid}|${plain ? `plain:${material.side}` : material.uuid}|${names}`;
    const relative = new Matrix4().copy(owner.matrixWorld).invert().multiply(object.matrixWorld);
    const shape = transformed(plain ? positionOnly(geometry) : geometry, relative);
    const group = groups.get(key) ?? {
      owner,
      material: plain ? plainShadowMaterial(material.side) : material,
      parts: [],
    };
    group.parts.push(shape);
    groups.set(key, group);
  });
  for (const { owner, material, parts } of groups.values()) {
    addShadowProxy(owner, concatGeometries(parts), material);
    for (const part of parts) {
      part.dispose();
    }
  }
  for (const { object, geometry } of bending) {
    const proxy = addShadowProxy(object, positionOnly(geometry), plainShadowMaterial(DoubleSide));
    // 曲げると元の外接球からはみ出すので、影の範囲の外で消さない
    proxy.frustumCulled = false;
  }
}

/** 影だけを描く形を、owner の子として置く。 */
export function addShadowProxy(
  owner: Object3D,
  geometry: BufferGeometry,
  material: Material,
): Mesh {
  const proxy = new Mesh(geometry, material);
  proxy.name = "shadow-proxy";
  proxy.layers.set(SHADOW_LAYER);
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  owner.add(proxy);
  return proxy;
}

/** 位置と添字だけの形（影には法線も UV もいらない）。配列は元の形と共有する。 */
function positionOnly(geometry: BufferGeometry): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setAttribute("position", geometry.getAttribute("position"));
  shape.setIndex(geometry.index);
  return shape;
}
