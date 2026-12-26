import {
  Fn,
  acesFilmicToneMapping,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  mix,
  mod,
  normalView,
  output,
  positionViewDirection,
  pow,
  sRGBTransferOETF,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { Vector3, ViewportSharedTextureNode } from "three/webgpu";
import type { Node, NodeFrame, NodeMaterial } from "three/webgpu";
import { plasticLayer } from "./plastic-layers.ts";
import { DESK_TONE_MAPPING_EXPOSURE } from "./studio.ts";

/**
 * 机の材質（TSL）で共通の部品。three.js r128 の描き方に合わせる。
 *
 * 見本の HTML は three.js r128 の WebGLRenderer で、材質ごとに onBeforeCompile で GLSL を差し込む。
 * 差し込む場所（dithering_fragment）は、トーンマッピングと sRGB への変換を終えた後の gl_FragColor である。
 * そこでこのアプリでは、レンダラーの出力変換を切り（NoToneMapping・LinearSRGB の出力）、
 * 材質ごとに outputNode の中で ACES Filmic と sRGB の変換を行ってから、同じ式を同じ順で足す。
 * こうすると、画面に書く値も、半透明を重ねる計算も、r128 と同じ「表示の値」で行われる。
 */

export type Vec2Node = Node<"vec2">;
export type Vec3Node = Node<"vec3">;
export type Vec4Node = Node<"vec4">;
export type FloatNode = Node<"float">;

/**
 * @types/three の一部の関数（トーンマッピング・色空間・光の入力）は、型の付かない Node を返す。
 * three.js の Node であることを確かめて、vec3 として扱う。
 */
function isNode(node: Node): node is Vec3Node {
  return node.isNode;
}

/** 型の付かない Node を vec3 として扱う。 */
export function vec3Of(node: Node): Vec3Node {
  return isNode(node) ? node : vec3(0.0);
}

/** 照らした結果（線形）を、r128 の toneMapping_fragment と encodings_fragment と同じく表示の値にする。 */
function toDisplay(linear: Vec3Node): Vec3Node {
  return vec3Of(
    sRGBTransferOETF(vec3Of(acesFilmicToneMapping(linear, float(DESK_TONE_MAPPING_EXPOSURE)))),
  );
}

type DisplayPost = (display: Vec3Node, alpha: FloatNode) => Vec4Node;

/** 材質の出力の式を作る。同じ式を使う材質どうしでは、作った 1 つを使い回す（下の PLAIN_OUTPUT を参照）。 */
export function displayNode(post: DisplayPost): Vec4Node {
  return post(toDisplay(output.rgb), output.a);
}

/**
 * 見本で書き換えていない材質の出力（変換だけを行う）。three.js は、出力の式が同じ 1 つの物である材質どうしでだけ、
 * 組んだシェーダーを使い回す。材質ごとに式を作ると、中身の同じシェーダーを材質の数だけ組み直し、読み込みが遅くなる。
 */
const PLAIN_OUTPUT = displayNode((display, alpha) => vec4(display, alpha));

/**
 * 材質の出力を r128 と同じ表示の値にし、必要なら dithering_fragment に差し込んでいた式をその後に足す。
 * post を省くと、見本で書き換えていない材質（変換だけを行う）になる。
 */
export function displayOutput<T extends NodeMaterial>(material: T, post?: DisplayPost): T {
  material.outputNode = post ? displayNode(post) : PLAIN_OUTPUT;
  return material;
}

/**
 * 描いている材質が userData に持つ値。式が同じで値だけが違う材質どうしで、組んだシェーダーを使い回せる
 * （数を式に直に書くと、値ごとに別のシェーダーになる）。
 */
export function ownFloat(name: string): FloatNode {
  return uniform(0).onObjectUpdate(({ material }) => material?.userData[name]);
}

/** ownFloat と同じ。値は Vector3 で持つ。 */
export function ownVec3(name: string): Vec3Node {
  return uniform(new Vector3()).onObjectUpdate(({ material }) => material?.userData[name]);
}

/**
 * 画面の、ここまで描いた絵。three.js の viewportSharedTexture は、読む所 1 つごとに画面全体を写し直す
 * （カセットの曇りは 25 か所を読むので、1 フレームに何十回も写し、GPU の時間をほとんど使ってしまう）。
 * 同じ screen から作った読み取りを 1 つとみなさせ、描く材質ごとに 1 度だけ写す。
 * 続けて描く樹脂の組（plastic-layers.ts）では、組の最初の 1 度の写しを、組の全員で使う。
 */
class ScreenBehindNode extends ViewportSharedTextureNode {
  /** 最後に写した画面。どの描画の、どの組（plastic-layers.ts）のために写したか。 */
  static #latest: { renderer: unknown; renderId: number; layer: string | null } | null = null;

  override updateBefore(frame: NodeFrame): boolean | undefined {
    const { renderer, renderId } = frame;
    const layer = plasticLayer(frame.object?.renderOrder ?? 0);
    const latest = ScreenBehindNode.#latest;
    if (
      layer !== null &&
      latest?.layer === layer &&
      latest.renderId === renderId &&
      latest.renderer === renderer
    ) {
      return undefined;
    }
    ScreenBehindNode.#latest = { renderer, renderId, layer };
    return super.updateBefore(frame);
  }

  override updateReference(): Node {
    return this.referenceNode ?? this;
  }
}

/** 透かして見る、奥の絵を読む関数を作る。1 つの材質の中では、同じものを使い回す。 */
export function readScreenBehind(): (uv: Vec2Node) => Vec4Node {
  const screen = new ScreenBehindNode();
  return (uv) => screen.sample(uv);
}

/** 1 - x。 */
export function inv(x: FloatNode): FloatNode {
  return float(1.0).sub(x);
}

/** exp(-x²)。 */
export function gauss(x: FloatNode): FloatNode {
  return exp(pow(x, 2.0).negate());
}

/** 0〜1 に収める。 */
export function saturate(x: FloatNode): FloatNode {
  return clamp(x, 0.0, 1.0);
}

/** r128 の GLSL の normal（視点の座標、法線マップと裏面の反転を済ませたもの）と vViewPosition の内積。 */
export function viewNdv(): FloatNode {
  return saturate(dot(normalView, positionViewDirection));
}

// 見本の pHash / pNoise / mbHash / mbNoise / suedeHash / suedeNoise（どれも同じ式）
function hash3(p: Vec3Node): FloatNode {
  const q = fract(p.mul(0.3183099).add(vec3(0.1, 0.2, 0.3))).mul(17.0);
  return fract(q.x.mul(q.y).mul(q.z).mul(q.x.add(q.y).add(q.z)));
}

const valueNoise = Fn(([x]: [Vec3Node]) => {
  const i = floor(x);
  const f0 = fract(x);
  const f = f0.mul(f0).mul(vec3(3.0).sub(f0.mul(2.0)));
  const corner = (a: number, b: number, c: number) => hash3(i.add(vec3(a, b, c)));
  return mix(
    mix(
      mix(corner(0, 0, 0), corner(1, 0, 0), f.x),
      mix(corner(0, 1, 0), corner(1, 1, 0), f.x),
      f.y,
    ),
    mix(
      mix(corner(0, 0, 1), corner(1, 0, 1), f.x),
      mix(corner(0, 1, 1), corner(1, 1, 1), f.x),
      f.y,
    ),
    f.z,
  );
});
// シェーダーの中で 1 つの関数にする。付けないと、使う所ごとに式が丸ごと書き出され（スエードは 26 か所）、組み立てが遅くなる
valueNoise.setLayout({
  name: "valueNoise",
  type: "float",
  inputs: [{ name: "x", type: "vec3" }],
});

export function noise(x: Vec3Node): FloatNode {
  return valueNoise(x);
}

/** 2×2 の Bayer 行列（0〜3）。a と b は 0 か 1。 */
function bayer2(a: FloatNode, b: FloatNode): FloatNode {
  return a.mul(2.0).add(b.mul(3.0)).sub(a.mul(b).mul(4.0));
}

/** 見本の 4×4 の Bayer 行列（0/16 … 15/16）を、2×2 の行列を 2 段に重ねて求める。 */
export function bayer4(coord: Vec2Node): FloatNode {
  const x = floor(coord.x);
  const y = floor(coord.y);
  const fine = bayer2(mod(x, 2.0), mod(y, 2.0));
  const coarse = bayer2(mod(floor(x.div(2.0)), 2.0), mod(floor(y.div(2.0)), 2.0));
  return fine.mul(4.0).add(coarse).div(16.0);
}
