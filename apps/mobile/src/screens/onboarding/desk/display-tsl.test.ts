import { vec2 } from "three/tsl";
import { MeshPhysicalNodeMaterial, NodeFrame } from "three/webgpu";
import { describe, expect, it } from "vite-plus/test";
import { displayOutput, readScreenBehind } from "./display-tsl.ts";

/** three.js は、updateReference が同じものを返す読み取りを 1 つとみなし、1 回の描画で 1 度だけ画面を写す。 */
describe("readScreenBehind", () => {
  const frame = new NodeFrame();

  it("同じ材質の中の読み取りは、画面を 1 度だけ写す", () => {
    const screenAt = readScreenBehind();
    const [first, second] = [screenAt(vec2(0.1, 0.1)), screenAt(vec2(0.9, 0.9))];
    expect(second.updateReference(frame)).toBe(first.updateReference(frame));
  });

  it("別の材質は、それぞれの描く直前の画面を写す", () => {
    const [first, second] = [
      readScreenBehind()(vec2(0.5, 0.5)),
      readScreenBehind()(vec2(0.5, 0.5)),
    ];
    expect(second.updateReference(frame)).not.toBe(first.updateReference(frame));
  });
});

/** three.js は、出力の式が同じ 1 つの物である材質どうしでだけ、組んだシェーダーを使い回す。 */
describe("displayOutput", () => {
  it("書き換えのない材質どうしは、同じ出力の式を使う", () => {
    const [first, second] = [new MeshPhysicalNodeMaterial(), new MeshPhysicalNodeMaterial()];
    displayOutput(first);
    displayOutput(second);
    expect(second.customProgramCacheKey()).toBe(first.customProgramCacheKey());
  });
});
