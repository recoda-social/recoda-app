import { createTaggedError, tryFn } from "errore";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshPhysicalNodeMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
} from "three/webgpu";
import type { DataTexture, Material } from "three/webgpu";
import { pixelTexture } from "./pixel-texture.ts";
import type { DecodedImage } from "./pixel-texture.ts";

/**
 * このアプリの .glb（glTF 2.0 のバイナリ）を読み、three.js の物を組み立てる。
 * ファイルの読み込みと画像の展開（React Native と Skia を使う）は glb-source.ts にあり、ここには無い。
 * このファイルは worklet のスレッドでも読み込むので、React Native・Skia・Expo のモジュールを import しない。
 */
export class GlbLoadError extends createTaggedError({
  name: "GlbLoadError",
  message: "3D モデルを読み込めませんでした: $reason",
}) {}

// ---------------------------------------------------------------------------
// glTF 2.0 の JSON（このアプリの .glb が使う範囲だけ）
// ---------------------------------------------------------------------------

type GltfTextureRef = { index: number };

type GltfMaterial = {
  name?: string;
  alphaMode?: "OPAQUE" | "MASK" | "BLEND";
  doubleSided?: boolean;
  pbrMetallicRoughness?: {
    baseColorFactor?: [number, number, number, number];
    metallicFactor?: number;
    roughnessFactor?: number;
    baseColorTexture?: GltfTextureRef;
    metallicRoughnessTexture?: GltfTextureRef;
  };
  normalTexture?: GltfTextureRef & { scale?: number };
  extensions?: {
    KHR_materials_clearcoat?: { clearcoatFactor?: number; clearcoatRoughnessFactor?: number };
  };
};

type GltfPrimitive = {
  attributes: { POSITION: number; NORMAL?: number; TEXCOORD_0?: number };
  indices?: number;
  material?: number;
};

type GltfJson = {
  nodes: Array<{
    name?: string;
    mesh?: number;
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }>;
  meshes: Array<{ primitives: Array<GltfPrimitive> }>;
  accessors: Array<{
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: "SCALAR" | "VEC2" | "VEC3" | "VEC4";
  }>;
  bufferViews: Array<{ byteOffset?: number; byteLength: number }>;
  materials?: Array<GltfMaterial>;
  textures?: Array<{ source: number }>;
  images?: Array<{ bufferView: number; mimeType?: string }>;
};

/** 組み立てに使う配列（ノード・メッシュ・アクセサー・バッファービュー）があるかを確かめる。 */
function isGltfJson(value: unknown): value is GltfJson {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodes" in value &&
    Array.isArray(value.nodes) &&
    "meshes" in value &&
    Array.isArray(value.meshes) &&
    "accessors" in value &&
    Array.isArray(value.accessors) &&
    "bufferViews" in value &&
    Array.isArray(value.bufferViews)
  );
}

const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const COMPONENTS: Record<GltfJson["accessors"][number]["type"], number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
};

/** UTF-8 のバイト列を文字列にする（Hermes には TextDecoder が無いことがあるため自前で読む）。 */
function decodeUtf8(bytes: Uint8Array): string {
  let text = "";
  let codes: Array<number> = [];
  for (let i = 0; i < bytes.length;) {
    const head = bytes[i] ?? 0;
    // 先頭のバイトで、続くバイトの数と、先頭のバイトが持つ値の桁が決まる
    const extra = head >= 0xf0 ? 3 : head >= 0xe0 ? 2 : head >= 0xc0 ? 1 : 0;
    let code = extra === 0 ? head : head & (0x3f >> extra);
    for (let k = 1; k <= extra; k += 1) {
      code = (code << 6) | ((bytes[i + k] ?? 0) & 0x3f);
    }
    codes.push(code);
    i += extra + 1;
    // 関数に渡せる引数の数に上限があるので、区切って文字列にする
    if (codes.length === 8192 || i >= bytes.length) {
      text += String.fromCodePoint(...codes);
      codes = [];
    }
  }
  return text;
}

// ---------------------------------------------------------------------------
// 読み込み
// ---------------------------------------------------------------------------

export type GlbChunks = { json: GltfJson; binOffset: number };

/** .glb のバイト列から、JSON のチャンクと、バイナリのチャンクの位置を読む。 */
export function readChunks(buffer: ArrayBuffer): GlbChunks | GlbLoadError {
  if (buffer.byteLength < 28) {
    return new GlbLoadError({ reason: "ファイルが短すぎます" });
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return new GlbLoadError({ reason: "glb ではありません" });
  }
  const jsonLength = view.getUint32(12, true);
  const text = decodeUtf8(new Uint8Array(buffer, 20, jsonLength));
  const json = tryFn((): GltfJson | null => {
    const value: unknown = JSON.parse(text);
    return isGltfJson(value) ? value : null;
  });
  if (json instanceof Error) {
    return new GlbLoadError({ reason: "JSON を読めません", cause: json });
  }
  if (!json) {
    return new GlbLoadError({ reason: "glTF の形をしていません" });
  }
  // JSON チャンクの後ろに、8 バイトのヘッダーを挟んでバイナリのチャンクが続く
  return { json, binOffset: 20 + jsonLength + 8 };
}

function readAccessor(
  buffer: ArrayBuffer,
  { json, binOffset }: GlbChunks,
  index: number,
): Float32Array | Uint32Array | Uint16Array | null {
  const accessor = json.accessors[index];
  const bufferView = accessor ? json.bufferViews[accessor.bufferView] : undefined;
  if (!accessor || !bufferView) {
    return null;
  }
  const offset = binOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const length = accessor.count * COMPONENTS[accessor.type];
  switch (accessor.componentType) {
    case 5126: {
      return new Float32Array(buffer, offset, length);
    }
    case 5125: {
      return new Uint32Array(buffer, offset, length);
    }
    case 5123: {
      return new Uint16Array(buffer, offset, length);
    }
    default: {
      return null;
    }
  }
}

/** テクスチャの異方性フィルタの強さ（Metal は 16 まで）。 */
const TEXTURE_ANISOTROPY = 8;

/** glTF の UV は左上が原点なので、画素の行は入れ替えない。 */
function makeTexture(image: DecodedImage, colorSpace: string): DataTexture {
  const texture = pixelTexture(image, colorSpace, TEXTURE_ANISOTROPY);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** テクスチャが使う画像の番号。 */
function imageIndex(json: GltfJson, ref: GltfTextureRef | undefined): number | undefined {
  return ref ? json.textures?.[ref.index]?.source : undefined;
}

/**
 * glTF の材質を MeshPhysicalNodeMaterial にする。KHR_materials_clearcoat も読む。
 * 色のテクスチャは sRGB、法線のテクスチャは色空間なしで、同じ画素から別々に作る。
 */
function buildMaterial(
  def: GltfMaterial,
  images: ReadonlyArray<DecodedImage | null>,
  json: GltfJson,
) {
  const pbr = def.pbrMetallicRoughness ?? {};
  const [r = 1, g = 1, b = 1, a = 1] = pbr.baseColorFactor ?? [];
  const material = new MeshPhysicalNodeMaterial();
  material.name = def.name ?? "";
  material.color = new Color(r, g, b);
  material.metalness = pbr.metallicFactor ?? 1;
  material.roughness = pbr.roughnessFactor ?? 1;
  material.side = def.doubleSided ? DoubleSide : FrontSide;
  if (def.alphaMode === "BLEND") {
    material.transparent = true;
    material.opacity = a;
  }
  const clearcoat = def.extensions?.KHR_materials_clearcoat;
  if (clearcoat) {
    material.clearcoat = clearcoat.clearcoatFactor ?? 0;
    material.clearcoatRoughness = clearcoat.clearcoatRoughnessFactor ?? 0.15;
  }
  const imageOf = (ref: GltfTextureRef | undefined) => images[imageIndex(json, ref) ?? -1] ?? null;
  const baseImage = imageOf(pbr.baseColorTexture);
  if (baseImage) {
    material.map = makeTexture(baseImage, SRGBColorSpace);
  }
  const metallicRoughnessImage = imageOf(pbr.metallicRoughnessTexture);
  if (metallicRoughnessImage) {
    const metallicRoughnessMap = makeTexture(metallicRoughnessImage, NoColorSpace);
    material.metalnessMap = metallicRoughnessMap;
    material.roughnessMap = metallicRoughnessMap;
  }
  const normalImage = imageOf(def.normalTexture);
  if (normalImage) {
    const scale = def.normalTexture?.scale ?? 1;
    material.normalMap = makeTexture(normalImage, NoColorSpace);
    material.normalScale = new Vector2(scale, scale);
  }
  return material;
}

/** 位置・法線・UV・添字から形を作る。位置が無ければ null。 */
function buildGeometry(
  buffer: ArrayBuffer,
  chunks: GlbChunks,
  attributes: GltfPrimitive["attributes"],
  indices: number | undefined,
): BufferGeometry | null {
  const read = (index: number | undefined) =>
    index === undefined ? null : readAccessor(buffer, chunks, index);
  const position = read(attributes.POSITION);
  if (!(position instanceof Float32Array)) {
    return null;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  const normal = read(attributes.NORMAL);
  if (normal instanceof Float32Array) {
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  } else {
    geometry.computeVertexNormals();
  }
  const uv = read(attributes.TEXCOORD_0);
  if (uv instanceof Float32Array) {
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  }
  const index = read(indices);
  if (index instanceof Uint32Array || index instanceof Uint16Array) {
    geometry.setIndex(new BufferAttribute(index, 1));
  }
  return geometry;
}

/**
 * 同じシェーダーになる材質どうしで、組んだシェーダーを使い回せるようにする。
 * three.js は数値を「0 か、0 でないか」で見分けるので、metalness だけが 0 の材質は、中身の同じシェーダーを組み直す。
 * 0 の代わりに最も小さい数を入れる。GPU へは 32 ビットの数で送るので、ちょうど 0 になり、見た目は変わらない。
 */
function shareShader(material: Material): Material {
  if (material instanceof MeshPhysicalNodeMaterial && material.metalness === 0) {
    material.metalness = Number.MIN_VALUE;
  }
  return material;
}

/** 材質の名前を見て、見た目を詰めたり、別の材質に差し替えたりする。 */
export type MaterialTuner = (material: MeshPhysicalNodeMaterial) => Material;

export type LoadedModel = {
  root: Group;
  /** glTF のノード名ごとの Group。 */
  parts: ReadonlyMap<string, Group>;
};

/**
 * ファイルを読み、埋め込みの画像を展開し終えたもの（three.js の物はまだ作らない）。
 * 読み込みと展開は JS スレッド（glb-source.ts）で行い、three.js の物は机のスレッドで組み立てる。
 * スレッドの間で写せるよう、ArrayBuffer・型付き配列・素のオブジェクトだけで持つ。
 */
export type GlbSource = {
  buffer: ArrayBuffer;
  chunks: GlbChunks;
  images: ReadonlyArray<DecodedImage | null>;
};

/** skip の名前の材質（自前のシェーダーに差し替えるもの）を除いた材質が使う画像の番号。 */
export function neededImages(json: GltfJson, skip: ReadonlySet<string>): Set<number> {
  const needed = new Set<number>();
  const add = (ref: GltfTextureRef | undefined) => {
    const source = imageIndex(json, ref);
    if (source !== undefined) {
      needed.add(source);
    }
  };
  for (const def of json.materials ?? []) {
    if (skip.has(def.name ?? "")) {
      continue;
    }
    add(def.pbrMetallicRoughness?.baseColorTexture);
    add(def.pbrMetallicRoughness?.metallicRoughnessTexture);
    add(def.normalTexture);
  }
  return needed;
}

/**
 * 読み終えた .glb から、three.js の Group を組み立てる。React Native にも Skia にも頼らないので、
 * JS スレッドでも、机の worklet のスレッドでも動く。
 * 展開していない画像（glb-source.ts の skipTexturesOf の材質の画像）は、テクスチャを付けずに作る。
 */
export function buildGlbModel(source: GlbSource, tune: MaterialTuner): LoadedModel {
  const { buffer, chunks, images } = source;
  const { json } = chunks;
  const materials = (json.materials ?? []).map((def) =>
    shareShader(tune(buildMaterial(def, images, json))),
  );
  const fallback = new MeshPhysicalNodeMaterial();

  const root = new Group();
  const parts = new Map<string, Group>();
  for (const node of json.nodes) {
    const mesh = node.mesh === undefined ? undefined : json.meshes[node.mesh];
    const group = new Group();
    group.name = node.name ?? "";
    if (node.translation) {
      group.position.fromArray(node.translation);
    }
    if (node.rotation) {
      group.quaternion.fromArray(node.rotation);
    }
    if (node.scale) {
      group.scale.fromArray(node.scale);
    }
    for (const { attributes, indices, material: materialIndex } of mesh?.primitives ?? []) {
      const geometry = buildGeometry(buffer, chunks, attributes, indices);
      if (!geometry) {
        continue;
      }
      const material =
        materialIndex === undefined ? fallback : (materials[materialIndex] ?? fallback);
      const object = new Mesh(geometry, material);
      object.name = material.name;
      object.castShadow = !material.transparent;
      object.receiveShadow = true;
      group.add(object);
    }
    root.add(group);
    if (node.name) {
      parts.set(node.name, group);
    }
  }
  return { root, parts };
}
