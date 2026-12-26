import { DoubleSide, Material, Mesh } from "three/webgpu";
import type { BufferGeometry, Group, Object3D } from "three/webgpu";
import type { World } from "cannon-es";
import type { DeskAction } from "./desk-action.ts";
import { poseNotebook } from "./desk-body.ts";
import type { DeskBody } from "./desk-body.ts";
import type { Triple } from "./desk-colliders.ts";
import { clamp01 } from "./easing.ts";
import type { LoadedModel } from "./glb.ts";
import {
  COVER_OPEN_ANGLE,
  PAGE_COUNT,
  PAGE_LEFT_STEP,
  PAGE_LEFT_Z,
  PAGE_MAX_ANGLE,
  PAGE_REST_ARCH,
  PAGE_WIDTH,
  pageMaxAngle,
  restingPageZ,
} from "./notebook-leaves.ts";

/**
 * 見本（recoda_3d_master_luxury_cream_linen_hardcover_notebook.html）のめくり方。
 * - 表紙は、自分の付け根（綴じ目の上端、モデルの z = 0.074）を軸に、0.97π（174.6°）まで回す。机まで倒しきらない。
 * - ページは、自分の付け根を軸に回し、途中で弓なりに反り、先が遅れる。めくり終えたページは、
 *   表紙の内側より上の高さ（0.094 + 0.0038 × 番号）へ移り、左に順に重なる。表紙を越えて回らない。
 * - しおりは、3 枚目と 4 枚目のあいだに挟まって、4 枚目と一緒に動く。
 */

/** 見本は 1 フレームごとに、目標へ一定の割合で寄せる。その割合を、60 fps で同じになる、1 秒あたりの速さにする。 */
function ratePerSecond(fraction: number): number {
  return -Math.log(1 - fraction) * 60;
}
const COVER_OPEN_RATE = ratePerSecond(0.11);
const COVER_CLOSE_RATE = ratePerSecond(0.085);
const PAGE_OPEN_RATE = ratePerSecond(0.1);
const PAGE_CLOSE_RATE = ratePerSecond(0.2);
/** 表紙を開くタップで、これだけも開けなければ（表紙に物が載っていれば）開かない（rad）。 */
const COVER_MIN_OPEN = 0.3;
/** 表紙とページが回りきれたとみなす角度の誤差（rad）。 */
const LEAF_TOLERANCE = 0.001;

/** めくる途中のページの、弓なりの反りの高さ（モデルの単位）と、先の遅れ（rad）。 */
const PAGE_ARCH = 0.24;
const PAGE_LAG = 0.34;
/** 目標との差がこれより小さければ、止まったとみなす（表紙は rad、ページは進み具合）。 */
const SETTLED = 0.0008;
/** しおりは 3 枚目と 4 枚目のあいだに挟まる（ページの番号を 0 から数えて 2.5 枚目）。 */
const RIBBON_INDEX = 2.5;

type PageSheet = {
  node: Group;
  mesh: Mesh;
  base: Float32Array;
  /** 右に閉じているときの高さ（モデルの z）。 */
  baseZ: number;
  progress: number;
  target: number;
};

/**
 * めくっている途中のページを 1 枚の板とみなしたときの角度（0 は右、π は左）。
 * 付け根とページの中ほどを結ぶ線の向きで、弓なりに反った分だけ起きる。
 */
function pageChordAngle(p: number, maxAngle: number): number {
  const lift = Math.sin(p * Math.PI);
  const local = Math.max(0, Math.min(maxAngle, p * maxAngle - lift * 0.25 * PAGE_LAG));
  const half = PAGE_WIDTH / 2;
  const x = Math.cos(local) * half;
  const z = Math.sin(local) * half + lift * PAGE_ARCH + PAGE_REST_ARCH * p;
  return Math.atan2(z, x);
}

function pivotOf(node: Object3D): Triple {
  return [node.position.x, node.position.y, node.position.z];
}

/** 見本の updatePageBend。progress（0 は右、1 は左）と、今の表紙の角度から、ページの形と高さを決める。 */
function bendPage(sheet: PageSheet, index: number, coverAngle: number): void {
  const { mesh, base, progress: p } = sheet;
  const geometry: BufferGeometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const out = position.array;
  const maxAngle = pageMaxAngle(index, coverAngle);
  const angle = p * maxAngle;
  // めくる途中（p = 0.5）でいちばん弓なりに反り、左に載ると収まる
  const lift = Math.sin(p * Math.PI);
  for (let v = 0; v < base.length; v += 3) {
    const x0 = base[v] ?? 0;
    const z0 = base[v + 2] ?? 0;
    const u = clamp01(x0 / PAGE_WIDTH);
    const lag = lift * u * u * PAGE_LAG;
    const local = Math.max(0, Math.min(maxAngle, angle - lag));
    const arch =
      lift * PAGE_ARCH * Math.sin(u * Math.PI) +
      (p > 0.02 ? PAGE_REST_ARCH * Math.sin(u * Math.PI) * p : 0);
    // 表と裏の面を、曲がった紙の法線の向きにずらしたまま回す（重ならない）
    out[v] = Math.cos(local) * x0 - Math.sin(local) * z0;
    out[v + 2] = Math.sin(local) * x0 + arch + Math.cos(local) * z0;
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  sheet.node.position.z = sheet.baseZ * (1 - p) + restingPageZ(index) * p;
}

function firstMesh(node: Group | undefined): Mesh | null {
  for (const child of node?.children ?? []) {
    if (child instanceof Mesh) {
      return child;
    }
  }
  return null;
}

/** 6 枚のページ。モデルに足りない部品があれば null。 */
function pageSheets(parts: LoadedModel["parts"]): Array<PageSheet> | null {
  const sheets: Array<PageSheet> = [];
  for (let index = 1; index <= PAGE_COUNT; index += 1) {
    const node = parts.get(`Page_0${index}`);
    const mesh = firstMesh(node);
    const positions = mesh?.geometry.getAttribute("position").array;
    if (!node || !mesh || !(positions instanceof Float32Array)) {
      return null;
    }
    // 曲げると元の外接球からはみ出すので、画面の外で消さない
    mesh.frustumCulled = false;
    // 左へめくると裏の面が上を向く。裏の面も描き、光は裏の向きで受ける
    const material: unknown = mesh.material;
    if (material instanceof Material) {
      material.side = DoubleSide;
      material.needsUpdate = true;
    }
    const base = Float32Array.from(positions);
    sheets.push({ node, mesh, base, baseZ: node.position.z, progress: 0, target: 0 });
  }
  return sheets;
}

/** ページの影の形（merge-static.ts が、曲げる部品の子に置く）を、影の地図に描くかどうかを決める。 */
function showPageShadows(sheets: ReadonlyArray<PageSheet>, shown: boolean): void {
  for (const { mesh } of sheets) {
    for (const proxy of mesh.children) {
      proxy.visible = shown;
    }
  }
}

/** 表紙（"open"）かページ（"page"）を、物に当たらずに回せる角度を求める（DeskBody.sweepLimit）。 */
type Sweep = (group: "open" | "page", pivot: Triple, from: number, to: number) => number;

/**
 * 角度は、物が動いたか、聞かれる角度が変わったときだけ調べ直す（表紙は毎フレーム聞くが、ほかの物の形の点を
 * 毎フレーム写さない）。物が止まった直後に 1 度は調べ直す。
 */
function createSweep(world: World, physics: DeskBody, physicsActive: () => boolean): Sweep {
  let cached: { group: string; from: number; to: number; limit: number; active: boolean } | null =
    null;
  return (group, pivot, from, to) => {
    // 動かないのなら、当たる物を調べるまでもない（表紙が止まっているあいだ、毎フレーム呼ばれる）
    if (from === to) {
      return to;
    }
    const active = physicsActive();
    if (
      cached &&
      !active &&
      !cached.active &&
      cached.group === group &&
      cached.to === to &&
      Math.abs(cached.from - from) < 0.0005
    ) {
      return cached.limit;
    }
    const limit = physics.sweepLimit(world, group, pivot, from, to);
    cached = { group, from, to, limit, active };
    return limit;
  };
}

/**
 * めくっている途中のページを、付け根を軸に回る 1 枚の板として当てる（ページの上に落ちてきた物を受け止める）。
 * めくっているページが無ければ null を渡す。
 */
function createPageBoard(
  physics: DeskBody,
): (pose: { angle: number; pivot: Triple } | null) => void {
  let shown = true;
  let shownAngle: number | null = null;
  return (pose) => {
    // 物に当たって待っているあいだは、同じ姿勢を置き直さない（置くたびに体が起き、物理が止まらない）
    if (pose && pose.angle !== shownAngle) {
      physics.poseGroup("page", pose.pivot, -pose.angle);
    }
    shownAngle = pose?.angle ?? null;
    if ((pose !== null) !== shown) {
      shown = pose !== null;
      physics.enableGroup("page", shown);
    }
  };
}

/**
 * ノートのめくり。1 回目のタップで表紙を開き、続くタップでページを 1 枚ずつめくる。
 * 6 枚めくり終えた次のタップで、表紙とページを全部閉じる（見本の「表紙を閉じる」。ページは表紙より速く戻る）。
 * 左に物があれば、表紙はその物に当たって止まり、ページは表紙より上に留まる。
 * 表紙もページも物を突き抜けない。回る先（板の上に載った物、倒れる先の物）に物があれば、
 * 開く・めくる・閉じるのタップは何もしない。回っている途中で物が来たら、表紙はその物に当たって止まり、
 * ページはその物がどくまで待つ。
 */
export function createNotebookAction(
  { parts }: LoadedModel,
  world: World,
  physics: DeskBody,
  physicsActive: () => boolean,
): DeskAction | null {
  const cover = parts.get("Cover_Front");
  const sheets = pageSheets(parts);
  if (!cover || !sheets) {
    return null;
  }
  const ribbon = parts.get("Ribbon_Bookmark");
  const ribbonBaseZ = ribbon?.position.z ?? 0;
  const sweep = createSweep(world, physics, physicsActive);
  const placePageBoard = createPageBoard(physics);
  const coverPivot = pivotOf(cover);
  // 閉じたノートでは、ページの影は表紙と土台の影に隠れて見えない。開くまで描かない
  showPageShadows(sheets, false);

  let coverOpen = false;
  /** 表紙の rotation.y（0 は閉じた向き、開くほど負）。 */
  let coverAngle = 0;
  let turned = 0;

  /** 表紙を to まで回すとき、物に当たらずに回れる角度。 */
  const sweepCover = (to: number) => sweep("open", coverPivot, Math.abs(coverAngle), to);

  /** 進み具合が progress のときの、index 枚目のページの板の角度。 */
  const chordOf = (index: number, progress: number) =>
    pageChordAngle(progress, pageMaxAngle(index, coverAngle));

  /** 開いているページと表紙を、物に当たらずに閉じられるか。 */
  const canClose = () =>
    sweepCover(0) <= LEAF_TOLERANCE &&
    sheets.every(
      ({ node, progress }, index) =>
        progress <= 0.001 ||
        sweep("page", pivotOf(node), chordOf(index, progress), 0) <= LEAF_TOLERANCE,
    );

  const close = () => {
    coverOpen = false;
    turned = 0;
    for (const sheet of sheets) {
      sheet.target = 0;
    }
  };

  /** 表紙を回す。開くなら 0.97π へ、閉じるなら 0 へ。途中に物があれば、その物に当たる角度で止まる。 */
  const stepCover = (dt: number, closing: boolean) => {
    const target = -sweepCover(coverOpen ? COVER_OPEN_ANGLE : 0);
    if (coverAngle === target) {
      return { moved: false, turning: false };
    }
    const rate = closing ? COVER_CLOSE_RATE : COVER_OPEN_RATE;
    coverAngle =
      Math.abs(target - coverAngle) > SETTLED
        ? coverAngle + (target - coverAngle) * (1 - Math.exp(-dt * rate))
        : target;
    cover.rotation.y = coverAngle;
    return { moved: true, turning: Math.abs(target - coverAngle) > SETTLED };
  };

  /** index 枚目のページを、目標へ回す。回る先に物が来ていれば、その物がどくまで待つ。回したら true。 */
  const turnPage = (sheet: PageSheet, index: number, rate: number, dt: number) => {
    const { node, progress, target } = sheet;
    let next = progress + (target - progress) * (1 - Math.exp(-dt * rate));
    if (Math.abs(target - next) < 0.0005) {
      next = target;
    }
    const to = chordOf(index, next);
    if (Math.abs(sweep("page", pivotOf(node), chordOf(index, progress), to) - to) > 0.0005) {
      return false;
    }
    sheet.progress = next;
    return true;
  };

  /** めくっている途中のページの当たりを、ページの今の角度に合わせる。 */
  const poseTurningPage = () => {
    const index = sheets.findIndex(
      ({ progress, target }) =>
        progress > 0.001 && progress < 0.999 && Math.abs(target - progress) > SETTLED,
    );
    const sheet = sheets[index];
    placePageBoard(
      sheet ? { angle: chordOf(index, sheet.progress), pivot: pivotOf(sheet.node) } : null,
    );
  };

  /** 当たりの形を、表紙と、左に倒しきったページ（1 枚目から続くもの）と、右に寝ていないページに合わせる。 */
  const poseLeaves = () => {
    const resting = sheets.findIndex(({ progress }) => progress < 0.999);
    poseNotebook(physics, {
      coverAngle: Math.abs(coverAngle),
      resting: resting === -1 ? sheets.length : resting,
      lifted: sheets.filter(({ progress }) => progress > 0.001).length,
    });
  };

  /** しおりを、4 枚目のページと一緒に回す（表紙を越えない）。 */
  const poseRibbon = () => {
    const progress = sheets[3]?.progress ?? 0;
    if (!ribbon) {
      return;
    }
    const maxAngle = Math.min(
      PAGE_MAX_ANGLE - RIBBON_INDEX * 0.01,
      Math.max(0, Math.abs(coverAngle) - 0.06),
    );
    ribbon.rotation.y = -progress * maxAngle;
    const zLeft = PAGE_LEFT_Z + RIBBON_INDEX * PAGE_LEFT_STEP + 0.0503;
    const lifted = Math.min(progress, maxAngle / PAGE_MAX_ANGLE);
    ribbon.position.z = ribbonBaseZ * (1 - lifted) + zLeft * lifted;
  };

  return {
    tap() {
      if (!coverOpen) {
        // 表紙に物が載っていれば、開かない
        coverOpen = sweepCover(COVER_OPEN_ANGLE) >= COVER_MIN_OPEN;
        return;
      }
      const next = sheets[turned];
      if (next) {
        // めくる先（右のページの上から、左に重ねたページの上まで）に物があれば、めくらない
        const maxAngle = pageMaxAngle(turned, coverAngle);
        if (sweep("page", pivotOf(next.node), 0, maxAngle) >= maxAngle - LEAF_TOLERANCE) {
          next.target = 1;
          turned += 1;
        }
        return;
      }
      if (canClose()) {
        close();
      }
    },

    reset: close,

    changed: () =>
      coverOpen || Math.abs(coverAngle) > 0.001 || sheets.some(({ progress }) => progress > 0),

    step(dt) {
      // 閉じるときは、表紙がページより少しゆっくり戻る
      const closing = !coverOpen && Math.abs(coverAngle) > 0.001;
      const coverStep = stepCover(dt, closing);
      let moving = coverStep.moved;
      const pageRate = closing ? PAGE_CLOSE_RATE : PAGE_OPEN_RATE;
      sheets.forEach((sheet, index) => {
        const turning = Math.abs(sheet.target - sheet.progress) > SETTLED;
        const carried = coverStep.turning && sheet.progress > 0.001;
        if (turning ? turnPage(sheet, index, pageRate, dt) : carried) {
          bendPage(sheet, index, coverAngle);
          moving = true;
        }
      });
      poseTurningPage();
      if (moving) {
        poseLeaves();
        poseRibbon();
        showPageShadows(
          sheets,
          coverAngle !== 0 || sheets.some(({ progress }) => progress > 0.001),
        );
      }
      return moving;
    },
  };
}
