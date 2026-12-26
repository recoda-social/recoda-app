import type {
  BlindCdCanvas2D,
  BlindCdCanvasGradient,
  BlindCdDraw,
  BlindCdTextureFactory,
} from "app-core/blind-cd-asset";
import { createTaggedError, tryFn } from "errore";
import { Image } from "react-native";
import {
  AlphaType,
  BlurStyle,
  ClipOp,
  ColorType,
  FilterMode,
  FontWeight,
  MipmapMode,
  PaintStyle,
  Skia,
  TileMode,
} from "react-native-skia";
import type {
  SkCanvas,
  SkColor,
  SkImage,
  SkPaint,
  SkParagraph,
  SkPathBuilder,
  SkShader,
} from "react-native-skia";
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  UnsignedByteType,
} from "three/webgpu";
import envelopeBlankAsset from "../../../assets/blind-cd/envelope_blank_sticker.jpg";

class BlindCdImageLoadError extends createTaggedError({
  name: "BlindCdImageLoadError",
  message: "ブラインド CD の画像を読み込めませんでした: $uri",
}) {}

class BlindCdTextureDrawError extends createTaggedError({
  name: "BlindCdTextureDrawError",
  message: "ブラインド CD のテクスチャを描けませんでした",
}) {}

// ---------------------------------------------------------------------------
// CSS の色とフォント
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** CSS の色（#rgb・#rrggbb・rgb()・rgba()）を Skia の色にする。それ以外は Skia.Color に任せる。 */
function parseCssColor(input: string): SkColor {
  const value = input.trim();
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const channel = (i: number) => Number.parseInt(hex.charAt(i).repeat(2), 16) / 255;
      return Float32Array.of(channel(0), channel(1), channel(2), hex.length === 4 ? channel(3) : 1);
    }
    if (hex.length === 6 || hex.length === 8) {
      const channel = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return Float32Array.of(channel(0), channel(2), channel(4), hex.length === 8 ? channel(6) : 1);
    }
  }
  const fn = /^rgba?\(([^)]*)\)$/i.exec(value);
  if (fn?.[1] !== undefined) {
    const [r = 0, g = 0, b = 0, a = 1] = fn[1]
      .split(/[\s,/]+/)
      .filter((part) => part.length > 0)
      .map((part) => Number.parseFloat(part));
    return Float32Array.of(clamp01(r / 255), clamp01(g / 255), clamp01(b / 255), clamp01(a));
  }
  if (value === "transparent") {
    return Float32Array.of(0, 0, 0, 0);
  }
  return Skia.Color(value);
}

type ParsedFont = {
  size: number;
  weight: FontWeight;
  families: Array<string>;
};

/**
 * CSS の総称フォントを、iOS の Chrome / Safari が選ぶ書体に寄せる。
 * 日本語の字形は欧文の書体に無いので、同じ系統の日本語書体を後ろに足す。
 */
function genericFamilies(family: string): Array<string> | null {
  switch (family.toLowerCase()) {
    case "serif": {
      return ["Times New Roman", "Hiragino Mincho ProN"];
    }
    case "sans-serif": {
      return ["Helvetica Neue", "Hiragino Sans"];
    }
    case "monospace": {
      return ["Menlo", "Courier New", "Hiragino Sans"];
    }
    default: {
      return null;
    }
  }
}

const FONT_WEIGHTS: ReadonlyArray<FontWeight> = [
  FontWeight.Thin,
  FontWeight.ExtraLight,
  FontWeight.Light,
  FontWeight.Normal,
  FontWeight.Medium,
  FontWeight.SemiBold,
  FontWeight.Bold,
  FontWeight.ExtraBold,
  FontWeight.Black,
];

function toFontWeight(token: string | undefined): FontWeight {
  if (!token || token === "normal") {
    return FontWeight.Normal;
  }
  if (token === "bold") {
    return FontWeight.Bold;
  }
  const index = Math.round(Number.parseInt(token, 10) / 100) - 1;
  return FONT_WEIGHTS[Math.max(0, Math.min(FONT_WEIGHTS.length - 1, index))] ?? FontWeight.Normal;
}

const DEFAULT_FONT: ParsedFont = {
  size: 10,
  weight: FontWeight.Normal,
  families: genericFamilies("sans-serif") ?? [],
};
const fontCache = new Map<string, ParsedFont>();

/** CSS の font 指定（例: 700 44px Georgia, "Times New Roman", serif）を読む。 */
function parseCssFont(font: string): ParsedFont {
  const cached = fontCache.get(font);
  if (cached) {
    return cached;
  }
  const match =
    /^\s*(?:(?:italic|oblique|normal)\s+)?(?:(normal|bold|\d{3})\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/i.exec(
      font,
    );
  // 1: 太さ、2: 大きさ（px）、3: 書体の並び
  const [, weight, size, familyList] = match ?? [];
  if (!size || !familyList) {
    return DEFAULT_FONT;
  }
  const families = familyList
    .split(",")
    .map((family) => family.trim().replaceAll(/^["']|["']$/g, ""))
    .flatMap((family) => genericFamilies(family) ?? [family]);
  const parsed: ParsedFont = {
    size: Number.parseFloat(size),
    weight: toFontWeight(weight?.toLowerCase()),
    families: [...new Set(families)],
  };
  fontCache.set(font, parsed);
  return parsed;
}

// ---------------------------------------------------------------------------
// 文字組み
// ---------------------------------------------------------------------------

const LAYOUT_WIDTH = 100_000;

function buildParagraph(text: string, font: ParsedFont, paint: SkPaint | null): SkParagraph {
  const builder = Skia.ParagraphBuilder.Make({ maxLines: 1 });
  const style = {
    fontFamilies: font.families,
    fontSize: font.size,
    fontStyle: { weight: font.weight },
  };
  if (paint) {
    builder.pushStyle(style, paint);
  } else {
    builder.pushStyle(style);
  }
  // Canvas 2D の fillText と同じく、改行は空白として 1 行に組む
  builder.addText(text.replaceAll(/[\n\r]/g, " "));
  const paragraph = builder.build();
  paragraph.layout(LAYOUT_WIDTH);
  // ParagraphBuilder は型には dispose() があるが、実機のネイティブ実装には無い（呼ぶと TypeError）。
  // 組み終えた builder は参照を外し、ガベージコレクションに任せる。
  return paragraph;
}

/** font ごとに、文字列の幅を覚えておく。折り返しの計算で同じ文字列を何度も測るため。 */
const measureCache = new Map<string, Map<string, number>>();
let measureCacheSize = 0;

function measureTextWidth(text: string, font: string): number {
  let byText = measureCache.get(font);
  const cached = byText?.get(text);
  if (cached !== undefined) {
    return cached;
  }
  const paragraph = buildParagraph(text, parseCssFont(font), null);
  const width = paragraph.getMaxIntrinsicWidth();
  paragraph.dispose();
  if (measureCacheSize > 4000) {
    measureCache.clear();
    measureCacheSize = 0;
    byText = undefined;
  }
  if (!byText) {
    byText = new Map();
    measureCache.set(font, byText);
  }
  byText.set(text, width);
  measureCacheSize += 1;
  return width;
}

function alignOffset(align: BlindCdCanvas2D<SkImage>["textAlign"], width: number): number {
  if (align === "center") {
    return width / 2;
  }
  if (align === "right" || align === "end") {
    return width;
  }
  return 0;
}

/**
 * textBaseline の基準線から、文字のベースラインまでの距離（下向きが正）。
 * Chrome と同じく、ascent と descent の比で文字サイズを分けた em ボックスを基準にする。
 */
function baselineShift(
  baseline: BlindCdCanvas2D<SkImage>["textBaseline"],
  fontSize: number,
  ascent: number,
  descent: number,
): number {
  const emAscent = ascent + descent > 0 ? (fontSize * ascent) / (ascent + descent) : fontSize * 0.8;
  const emDescent = fontSize - emAscent;
  switch (baseline) {
    case "top": {
      return emAscent;
    }
    case "hanging": {
      return emAscent * 0.8;
    }
    case "middle": {
      return (emAscent - emDescent) / 2;
    }
    case "bottom":
    case "ideographic": {
      return -emDescent;
    }
    case "alphabetic": {
      return 0;
    }
  }
}

// ---------------------------------------------------------------------------
// グラデーション
// ---------------------------------------------------------------------------

type GradientShape =
  | { kind: "linear"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "radial"; x0: number; y0: number; r0: number; x1: number; y1: number; r1: number };

class SkiaCanvasGradient implements BlindCdCanvasGradient {
  private readonly stops: Array<{ offset: number; color: SkColor }> = [];
  private shader: SkShader | null = null;

  constructor(private readonly shape: GradientShape) {}

  addColorStop(offset: number, color: string): void {
    this.stops.push({ offset: clamp01(offset), color: parseCssColor(color) });
    this.stops.sort((a, b) => a.offset - b.offset);
    this.shader = null;
  }

  toShader(): SkShader {
    if (this.shader) {
      return this.shader;
    }
    const colors = this.stops.map((stop) => stop.color);
    const positions = this.stops.map((stop) => stop.offset);
    const { shape } = this;
    this.shader =
      shape.kind === "linear"
        ? Skia.Shader.MakeLinearGradient(
            { x: shape.x0, y: shape.y0 },
            { x: shape.x1, y: shape.y1 },
            colors,
            positions,
            TileMode.Clamp,
          )
        : Skia.Shader.MakeTwoPointConicalGradient(
            { x: shape.x0, y: shape.y0 },
            shape.r0,
            { x: shape.x1, y: shape.y1 },
            shape.r1,
            colors,
            positions,
            TileMode.Clamp,
          );
    return this.shader;
  }
}

// ---------------------------------------------------------------------------
// Canvas 2D の実装
// ---------------------------------------------------------------------------

type PaintStyleValue = BlindCdCanvas2D<SkImage>["fillStyle"];

type DrawState = {
  fillStyle: PaintStyleValue;
  strokeStyle: PaintStyleValue;
  lineWidth: number;
  font: string;
  textAlign: BlindCdCanvas2D<SkImage>["textAlign"];
  textBaseline: BlindCdCanvas2D<SkImage>["textBaseline"];
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  lineDash: Array<number>;
};

function initialState(): DrawState {
  return {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineDash: [],
  };
}

function applyPaintStyle(paint: SkPaint, style: PaintStyleValue): void {
  if (typeof style === "string") {
    paint.setShader(null);
    paint.setColor(parseCssColor(style));
    return;
  }
  if (style instanceof SkiaCanvasGradient) {
    paint.setColor(Float32Array.of(0, 0, 0, 1));
    paint.setShader(style.toShader());
    return;
  }
  // パターンは共有の描画処理が使わないので、塗らない
  paint.setShader(null);
  paint.setColor(Float32Array.of(0, 0, 0, 0));
}

/**
 * Skia の SkCanvas の上に、ブラインド CD のテクスチャ描画が使う Canvas 2D の API を作る。
 * 状態（塗り・線・文字・影）は Canvas 2D と同じく save / restore で積み戻す。
 */
class SkiaCanvas2D implements BlindCdCanvas2D<SkImage> {
  private state: DrawState = initialState();
  private readonly stack: Array<DrawState> = [];
  private path: SkPathBuilder = Skia.PathBuilder.Make();
  private readonly fillPaint: SkPaint = Skia.Paint();
  private readonly strokePaint: SkPaint = Skia.Paint();
  private appliedFill: PaintStyleValue | null = null;

  /**
   * pixelScale は、描く座標 1 に対するサーフェスの画素の数。CanvasRenderingContext2D と同じく
   * 影のぼかしを画素の単位で付けるので、拡大して描くときはぼかしにもこの倍率を掛け、見た目を揃える。
   */
  constructor(
    private readonly canvas: SkCanvas,
    private readonly pixelScale = 1,
  ) {
    this.fillPaint.setAntiAlias(true);
    this.fillPaint.setStyle(PaintStyle.Fill);
    this.strokePaint.setAntiAlias(true);
    this.strokePaint.setStyle(PaintStyle.Stroke);
  }

  get fillStyle(): PaintStyleValue {
    return this.state.fillStyle;
  }
  set fillStyle(value: PaintStyleValue) {
    this.state.fillStyle = value;
  }
  get strokeStyle(): PaintStyleValue {
    return this.state.strokeStyle;
  }
  set strokeStyle(value: PaintStyleValue) {
    this.state.strokeStyle = value;
  }
  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(value: number) {
    this.state.lineWidth = value;
  }
  get font(): string {
    return this.state.font;
  }
  set font(value: string) {
    this.state.font = value;
  }
  get textAlign(): DrawState["textAlign"] {
    return this.state.textAlign;
  }
  set textAlign(value: DrawState["textAlign"]) {
    this.state.textAlign = value;
  }
  get textBaseline(): DrawState["textBaseline"] {
    return this.state.textBaseline;
  }
  set textBaseline(value: DrawState["textBaseline"]) {
    this.state.textBaseline = value;
  }
  get shadowColor(): string {
    return this.state.shadowColor;
  }
  set shadowColor(value: string) {
    this.state.shadowColor = value;
  }
  get shadowBlur(): number {
    return this.state.shadowBlur;
  }
  set shadowBlur(value: number) {
    this.state.shadowBlur = value;
  }
  get shadowOffsetX(): number {
    return this.state.shadowOffsetX;
  }
  set shadowOffsetX(value: number) {
    this.state.shadowOffsetX = value;
  }
  get shadowOffsetY(): number {
    return this.state.shadowOffsetY;
  }
  set shadowOffsetY(value: number) {
    this.state.shadowOffsetY = value;
  }

  save(): void {
    this.stack.push({ ...this.state, lineDash: [...this.state.lineDash] });
    this.canvas.save();
  }

  restore(): void {
    const previous = this.stack.pop();
    if (!previous) {
      return;
    }
    this.state = previous;
    this.canvas.restore();
  }

  translate(x: number, y: number): void {
    this.canvas.translate(x, y);
  }

  rotate(angle: number): void {
    this.canvas.rotate((angle * 180) / Math.PI, 0, 0);
  }

  setLineDash(segments: Array<number>): void {
    this.state.lineDash = [...segments];
  }

  beginPath(): void {
    this.path = Skia.PathBuilder.Make();
  }

  moveTo(x: number, y: number): void {
    this.path.moveTo(x, y);
  }

  lineTo(x: number, y: number): void {
    this.path.lineTo(x, y);
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void {
    const fullTurn = Math.PI * 2;
    let sweep = endAngle - startAngle;
    if (Math.abs(sweep) >= fullTurn - 1e-6) {
      this.path.addCircle(x, y, radius);
      return;
    }
    // Canvas 2D の時計回りの弧と同じく、負の掃引角は 1 周足して正に直す
    if (sweep < 0) {
      sweep = (sweep % fullTurn) + fullTurn;
    }
    this.path.arcToOval(
      Skia.XYWHRect(x - radius, y - radius, radius * 2, radius * 2),
      (startAngle * 180) / Math.PI,
      (sweep * 180) / Math.PI,
      false,
    );
  }

  fill(): void {
    const path = this.path.build();
    const paint = this.currentFillPaint();
    this.withShadow(paint, (shadowPaint) => this.canvas.drawPath(path, shadowPaint));
    this.canvas.drawPath(path, paint);
  }

  stroke(): void {
    const path = this.path.build();
    const paint = this.currentStrokePaint();
    this.withShadow(paint, (shadowPaint) => this.canvas.drawPath(path, shadowPaint));
    this.canvas.drawPath(path, paint);
  }

  clip(): void {
    this.canvas.clipPath(this.path.build(), ClipOp.Intersect, true);
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    const rect = Skia.XYWHRect(x, y, width, height);
    const paint = this.currentFillPaint();
    this.withShadow(paint, (shadowPaint) => this.canvas.drawRect(rect, shadowPaint));
    this.canvas.drawRect(rect, paint);
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    const rect = Skia.XYWHRect(x, y, width, height);
    const paint = this.currentStrokePaint();
    this.withShadow(paint, (shadowPaint) => this.canvas.drawRect(rect, shadowPaint));
    this.canvas.drawRect(rect, paint);
  }

  fillText(text: string, x: number, y: number): void {
    const font = parseCssFont(this.state.font);
    const paint = this.currentFillPaint();
    const paragraph = buildParagraph(text, font, paint);
    const metrics = paragraph.getLineMetrics()[0];
    const ascent = metrics?.ascent ?? font.size * 0.8;
    const descent = metrics?.descent ?? font.size * 0.2;
    const left = x - alignOffset(this.state.textAlign, paragraph.getMaxIntrinsicWidth());
    const baselineY = y + baselineShift(this.state.textBaseline, font.size, ascent, descent);
    const top = baselineY - (metrics?.baseline ?? ascent);
    this.withShadow(paint, (shadowPaint) => {
      const shadow = buildParagraph(text, font, shadowPaint);
      shadow.paint(this.canvas, left, top);
      shadow.dispose();
    });
    paragraph.paint(this.canvas, left, top);
    paragraph.dispose();
  }

  measureText(text: string) {
    return { width: measureTextWidth(text, this.state.font) };
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): BlindCdCanvasGradient {
    return new SkiaCanvasGradient({ kind: "linear", x0, y0, x1, y1 });
  }

  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): BlindCdCanvasGradient {
    return new SkiaCanvasGradient({ kind: "radial", x0, y0, r0, x1, y1, r1 });
  }

  drawImage(image: SkImage, dx: number, dy: number, dw: number, dh: number): void {
    this.canvas.drawImageRectOptions(
      image,
      Skia.XYWHRect(0, 0, image.width(), image.height()),
      Skia.XYWHRect(dx, dy, dw, dh),
      FilterMode.Linear,
      MipmapMode.Linear,
      null,
    );
  }

  /** 塗りのペイントを今の fillStyle に合わせる。同じ値が続くときは設定し直さない。 */
  private currentFillPaint(): SkPaint {
    const style = this.state.fillStyle;
    if (style !== this.appliedFill) {
      applyPaintStyle(this.fillPaint, style);
      this.appliedFill = style;
    }
    return this.fillPaint;
  }

  private currentStrokePaint(): SkPaint {
    const paint = this.strokePaint;
    applyPaintStyle(paint, this.state.strokeStyle);
    paint.setStrokeWidth(this.state.lineWidth);
    const dash = this.state.lineDash;
    paint.setPathEffect(dash.length > 0 ? Skia.PathEffect.MakeDash(dash, 0) : null);
    return paint;
  }

  /**
   * Canvas 2D の影を描く。影の色で同じ形をぼかし、オフセット分ずらして本体の下に描く。
   * ぼかしの標準偏差は Canvas 2D と同じく shadowBlur の半分にする。
   */
  private withShadow(paint: SkPaint, draw: (shadowPaint: SkPaint) => void): void {
    const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY } = this.state;
    const color = parseCssColor(shadowColor);
    const alpha = color[3] ?? 0;
    if (alpha <= 0 || (shadowBlur <= 0 && shadowOffsetX === 0 && shadowOffsetY === 0)) {
      return;
    }
    const shadowPaint = paint.copy();
    shadowPaint.setShader(null);
    shadowPaint.setColor(color);
    if (shadowBlur > 0) {
      shadowPaint.setMaskFilter(
        Skia.MaskFilter.MakeBlur(BlurStyle.Normal, (shadowBlur / 2) * this.pixelScale, false),
      );
    }
    this.canvas.save();
    this.canvas.translate(shadowOffsetX, shadowOffsetY);
    draw(shadowPaint);
    this.canvas.restore();
    shadowPaint.dispose();
  }
}

// ---------------------------------------------------------------------------
// テクスチャ
// ---------------------------------------------------------------------------

/**
 * Skia の CPU サーフェスに描き、ピクセル（RGBA、ストレートアルファ、上の行から）を読み出す。
 * width と height はサーフェスの画素の数。draw は scale で割った大きさの座標で描く。
 */
async function drawSkiaPixels(
  width: number,
  height: number,
  scale: number,
  draw: BlindCdDraw<SkImage>,
): Promise<Uint8Array | BlindCdTextureDrawError> {
  const surface = tryFn(() => Skia.Surface.MakeRaster(width, height));
  if (surface instanceof Error) {
    return new BlindCdTextureDrawError({ cause: surface });
  }
  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  const drawn = tryFn(() => draw(new SkiaCanvas2D(canvas, scale)));
  if (drawn instanceof Error) {
    surface.dispose();
    return new BlindCdTextureDrawError({ cause: drawn });
  }
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  const pixels = await image
    .readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    })
    .catch((error: unknown) => new BlindCdTextureDrawError({ cause: error }));
  image.dispose();
  if (pixels instanceof Error) {
    return pixels;
  }
  if (!(pixels instanceof Uint8Array)) {
    return new BlindCdTextureDrawError();
  }
  return pixels;
}

/**
 * Skia で描いた内容を持つ DataTexture を作る。
 * 行の並びを上下に入れ替えて、Web の CanvasTexture（flipY）と同じ向きで貼られるようにする。
 * 描き直しのたびに版を数え、遅れて届いた古い版のピクセルは捨てる。
 */
export const skiaBlindCdTextures: BlindCdTextureFactory<SkImage> = {
  create(drawWidth, drawHeight, draw, scale = 1) {
    const width = Math.round(drawWidth * scale);
    const height = Math.round(drawHeight * scale);
    const data = new Uint8Array(width * height * 4);
    const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
    texture.flipY = false;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;

    let version = 0;
    let ready: Promise<void> = Promise.resolve();
    const rowBytes = width * 4;

    const redraw = (next: BlindCdDraw<SkImage>) => {
      version += 1;
      const drawnVersion = version;
      ready = drawSkiaPixels(width, height, scale, next).then((pixels) => {
        // 描けなかったときは前の内容を残す
        if (pixels instanceof Error || drawnVersion !== version) {
          return;
        }
        for (let y = 0; y < height; y += 1) {
          const source = y * rowBytes;
          data.set(pixels.subarray(source, source + rowBytes), (height - 1 - y) * rowBytes);
        }
        texture.needsUpdate = true;
      });
    };

    redraw(draw);
    return { texture, redraw, whenReady: () => ready };
  },
};

// ---------------------------------------------------------------------------
// 画像の読み込み
// ---------------------------------------------------------------------------

/** URI（http(s)・file・Metro のアセット）の画像を Skia の画像として読み込む。 */
async function loadSkiaImage(uri: string): Promise<SkImage | BlindCdImageLoadError> {
  const data = await Skia.Data.fromURI(uri).catch(
    (error: unknown) => new BlindCdImageLoadError({ uri, cause: error }),
  );
  if (data instanceof Error) {
    return data;
  }
  return Skia.Image.MakeFromEncodedAsync(data).catch(
    (error: unknown) => new BlindCdImageLoadError({ uri, cause: error }),
  );
}

let envelopeBaseImage: Promise<SkImage | null> | null = null;

/** 封筒の紙の下地画像（Web の /assets/envelope_blank_sticker.jpg と同じもの）を一度だけ読み込む。 */
export function loadEnvelopeBaseImage(): Promise<SkImage | null> {
  envelopeBaseImage ??= (async () => {
    const uri = Image.resolveAssetSource(envelopeBlankAsset)?.uri;
    if (!uri) {
      return null;
    }
    const image = await loadSkiaImage(uri);
    if (image instanceof Error) {
      // 次に頼まれたときに読み込み直す。下地が無い間は単色の封筒で描く
      envelopeBaseImage = null;
      return null;
    }
    return image;
  })();
  return envelopeBaseImage;
}

/** Apple Music のアートワーク URL のひな形（{w}x{h}）から、ジャケットの画像を読み込む。 */
export async function loadJacketImage(
  template: string | null | undefined,
): Promise<SkImage | null> {
  if (!template) {
    return null;
  }
  const image = await loadSkiaImage(template.replace("{w}", "600").replace("{h}", "600"));
  return image instanceof Error ? null : image;
}
