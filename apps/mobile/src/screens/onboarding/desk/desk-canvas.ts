import type { RNCanvasContext } from "react-native-webgpu";

/**
 * three.js に渡す、画面の Canvas の代わり（Canvas と、その WebGPU の context を兼ねる）。
 * 画面が開くまでは、見えないテクスチャへ描く。画面の Canvas が出来たら attach でつなぎ、そこからは画面へ描く。
 * 画面を待たずに、シェーダーの組み立てと最初の 1 枚までを済ませておける。
 */
export class DeskCanvas {
  #width = 1;
  #height = 1;
  #screen: RNCanvasContext | null = null;
  #configuration: GPUCanvasConfiguration | null = null;
  #hidden: GPUTexture | null = null;

  /** 画面の Canvas につながっているか。 */
  get attached(): boolean {
    return this.#screen !== null;
  }

  get width(): number {
    return this.#width;
  }

  set width(width: number) {
    this.#width = width;
    this.#resized();
  }

  get height(): number {
    return this.#height;
  }

  set height(height: number) {
    this.#height = height;
    this.#resized();
  }

  configure(configuration: GPUCanvasConfiguration): void {
    this.#configuration = configuration;
    this.#screen?.configure(configuration);
  }

  /** 描く先。three.js は、描く前に必ず configure を呼ぶ。 */
  getCurrentTexture(): GPUTexture | null {
    if (this.#screen) {
      return this.#screen.getCurrentTexture();
    }
    if (this.#configuration && !this.#hidden) {
      const { device, format, usage } = this.#configuration;
      this.#hidden = device.createTexture({
        size: [this.#width, this.#height],
        format,
        usage: usage ?? GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    return this.#hidden;
  }

  /** 画面の Canvas につなぐ。 */
  attach(screen: RNCanvasContext): void {
    this.#screen = screen;
    this.#resized();
    if (this.#configuration) {
      screen.configure(this.#configuration);
    }
  }

  present(): void {
    this.#screen?.present();
  }

  /** 見えないテクスチャを手放す。 */
  dispose(): void {
    this.#hidden?.destroy();
    this.#hidden = null;
  }

  #resized(): void {
    this.dispose();
    if (this.#screen) {
      this.#screen.canvas.width = this.#width;
      this.#screen.canvas.height = this.#height;
    }
  }
}
