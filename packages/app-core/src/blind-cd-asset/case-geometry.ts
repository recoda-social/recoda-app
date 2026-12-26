import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Matrix4,
  Path,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";

/** PremiumCDCase の物理寸法（1 unit = 44mm）。Web（GLSL）とモバイル（TSL）で共有する。 */
export const PREMIUM_CD_CASE_DIMS = {
  W: 3.227,
  H: 2.841,
  D: 0.236,
  R_OUT: 0.052,
  WALL: 0.036,
  SPINE_W: 0.305,
  WELL_X: 0.145,
  DISC_R: 1.355,
  CD_R_OUTER: 1.335,
  CD_R_DATA: 1.298,
  CD_R_PROG: 1.17,
  CD_R_MIRROR: 0.512,
  CD_R_STACK: 0.392,
  CD_R_CLAMP: 0.378,
  CD_R_STEP: 0.289,
  CD_R_HOLE: 0.167,
  CD_THICK: 0.028,
  CD_Z: 0.006,
} as const;

const {
  W,
  H,
  D,
  R_OUT,
  WALL,
  SPINE_W,
  WELL_X,
  DISC_R,
  CD_R_OUTER,
  CD_R_DATA,
  CD_R_STACK,
  CD_R_CLAMP,
  CD_R_STEP,
  CD_R_HOLE,
  CD_THICK,
  CD_Z,
} = PREMIUM_CD_CASE_DIMS;

const hingeX = -W / 2 + SPINE_W - 0.02;
const lidW = W - (SPINE_W - 0.02);
const lidCenterX = hingeX + lidW / 2;
const lidZ = D / 2 - 0.044;

const obiFrontW = 0.41;
const obiBackW = 0.41;
const obiH = H + 0.012;
const obiFrontZ = lidZ + 0.057;
const obiBackZ = -D / 2 - 0.008;
const obiSpineX = -W / 2 - 0.009;
const obiDepth = obiFrontZ - obiBackZ;

/** ケース内のパーツ配置に使う導出座標。 */
export const PREMIUM_CD_CASE_LAYOUT = {
  hingeX,
  lidW,
  lidCenterX,
  lidZ,
  cdZ: CD_Z,
  obiFrontW,
  obiBackW,
  obiH,
  obiFrontZ,
  obiBackZ,
  obiSpineX,
  obiDepth,
} as const;

function bakeGeom(
  geom: BufferGeometry,
  pos?: readonly [number, number, number],
  rot?: readonly [number, number, number],
  scale?: readonly [number, number, number],
): BufferGeometry {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0);
  q.setFromEuler(e);
  m.compose(
    new Vector3(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0),
    q,
    new Vector3(scale ? scale[0] : 1, scale ? scale[1] : 1, scale ? scale[2] : 1),
  );
  g.applyMatrix4(m);
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  geom.dispose();
  return g;
}

function mergeBaked(list: ReadonlyArray<BufferGeometry>): BufferGeometry {
  let totalVerts = 0;
  for (const item of list) {
    const posAttr = item.attributes.position;
    if (posAttr) {
      totalVerts += posAttr.count;
    }
  }
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const item of list) {
    const p = item.attributes.position?.array;
    const n = item.attributes.normal?.array;
    if (p && n) {
      posArr.set(p, offset);
      normArr.set(n, offset);
      offset += p.length;
    }
    item.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute("position", new BufferAttribute(posArr, 3));
  merged.setAttribute("normal", new BufferAttribute(normArr, 3));
  return merged;
}

function roundedRectPath(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function roundedRectHole(w: number, h: number, r: number): Path {
  const p = new Path();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  p.moveTo(-hw + cr, -hh);
  p.lineTo(hw - cr, -hh);
  p.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  p.lineTo(hw, hh - cr);
  p.quadraticCurveTo(hw, hh, hw - cr, hh);
  p.lineTo(-hw + cr, hh);
  p.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  p.lineTo(-hw, -hh + cr);
  p.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return p;
}

export interface PremiumCaseGeometries {
  basePlate: BufferGeometry;
  baseWall: BufferGeometry;
  trayDeck: BufferGeometry;
  trayEdge: BufferGeometry;
  trayCdShadow: BufferGeometry;
  trayHub: BufferGeometry;
  cdMetal: BufferGeometry;
  cdPoly: BufferGeometry;
  cdEdge: BufferGeometry;
  jacket: BufferGeometry;
  lidPane: BufferGeometry;
  lidRim: BufferGeometry;
  hypeSticker: BufferGeometry;
  obiFront: BufferGeometry;
  obiSpine: BufferGeometry;
  obiBack: BufferGeometry;
  obiShadow: BufferGeometry;
}

/** 閉じた透明ジュエルケース＋無地シルバー CD＋帯の静的ジオメトリをマテリアル単位に結合して作る。 */
function buildPremiumCaseGeometries(): PremiumCaseGeometries {
  const bPlate: Array<BufferGeometry> = [];
  const bWall: Array<BufferGeometry> = [];
  const tDeck: Array<BufferGeometry> = [];
  const tEdge: Array<BufferGeometry> = [];
  const tHub: Array<BufferGeometry> = [];
  const cdEdge: Array<BufferGeometry> = [];
  const lidRimList: Array<BufferGeometry> = [];

  // --- BaseShell + Tray Floor ---
  {
    const g1 = new ExtrudeGeometry(roundedRectPath(W, H, R_OUT), {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 8,
    });
    g1.center();
    bPlate.push(bakeGeom(g1, [0, 0, -D / 2 + 0.012]));

    const gFloor = new CylinderGeometry(DISC_R + 0.01, DISC_R + 0.01, 0.012, 56);
    bPlate.push(bakeGeom(gFloor, [WELL_X, 0, -0.052], [Math.PI / 2, 0, 0]));

    const outerRimShape = roundedRectPath(W, H, R_OUT);
    outerRimShape.holes.push(
      roundedRectHole(W - WALL * 2, H - WALL * 2, Math.max(0.02, R_OUT - WALL)),
    );
    const gOuter = new ExtrudeGeometry(outerRimShape, {
      depth: D - 0.044,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 8,
    });
    gOuter.center();
    bWall.push(bakeGeom(gOuter, [0, 0, -0.01]));

    const innerStepShape = roundedRectPath(W - WALL * 2.1, H - WALL * 2.1, 0.025);
    innerStepShape.holes.push(roundedRectHole(W - WALL * 3.8, H - WALL * 3.8, 0.018));
    const gInner = new ExtrudeGeometry(innerStepShape, {
      depth: D - 0.088,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
      curveSegments: 6,
    });
    gInner.center();
    bWall.push(
      bakeGeom(gInner, [0, 0, -0.022]),
      bakeGeom(new BoxGeometry(0.024, H - 0.14, D - 0.06), [-W / 2 + SPINE_W, 0, -0.008]),
      bakeGeom(new BoxGeometry(0.014, H - 0.52, D - 0.1), [-W / 2 + 0.082, 0, -0.014]),
    );

    for (const sy of [-1, 1] as const) {
      const gBlk = new ExtrudeGeometry(roundedRectPath(SPINE_W - 0.02, 0.24, 0.018), {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 1,
      });
      gBlk.center();
      bWall.push(bakeGeom(gBlk, [-W / 2 + SPINE_W / 2 + 0.01, sy * (H / 2 - 0.16), 0.005]));
      for (let k = 0; k < 5; k++) {
        bWall.push(
          bakeGeom(new BoxGeometry(0.028, 0.016, 0.06), [
            -W / 2 + 0.06 + k * 0.045,
            sy * (H / 2 - 0.014),
            0.01,
          ]),
        );
      }
      bWall.push(
        bakeGeom(new BoxGeometry(0.11, 0.34, 0.075), [W / 2 - WALL - 0.065, sy * 0.78, -0.005]),
      );
      tEdge.push(
        bakeGeom(new BoxGeometry(0.065, 0.16, 0.085), [
          -W / 2 + SPINE_W + 0.045,
          sy * (H / 2 - 0.56),
          0.005,
        ]),
        bakeGeom(new BoxGeometry(0.036, 0.14, 0.092), [W / 2 - WALL - 0.04, sy * 0.78, 0.015]),
      );
    }
    tEdge.push(bakeGeom(new BoxGeometry(0.032, 0.42, 0.065), [W / 2 - WALL * 0.7, 0, 0.025]));
  }

  // --- Disc Tray ---
  {
    const trayLeftX = -W / 2 + SPINE_W + 0.018;
    const trayRightX = W / 2 - WALL - 0.022;
    const trayW = trayRightX - trayLeftX;
    const trayCenterX = (trayLeftX + trayRightX) / 2;
    const trayH = H - WALL * 2 - 0.035;

    const deckShape = roundedRectPath(trayW, trayH, 0.028);
    const wellHole = new Path();
    wellHole.absarc(WELL_X - trayCenterX, 0, DISC_R, 0, Math.PI * 2, true);
    deckShape.holes.push(wellHole);
    const gDeck = new ExtrudeGeometry(deckShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 48,
    });
    gDeck.center();
    tDeck.push(
      bakeGeom(gDeck, [trayCenterX, 0, -0.02]),
      bakeGeom(new TorusGeometry(DISC_R - 0.032, 0.008, 8, 64), [WELL_X, 0, -0.034]),
    );
    tEdge.push(bakeGeom(new TorusGeometry(DISC_R + 0.004, 0.013, 10, 64), [WELL_X, 0, 0.01]));

    const pocketInnerR = DISC_R + 0.025;
    const corners: ReadonlyArray<readonly [number, number]> = [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ];
    for (const [sx, sy] of corners) {
      const aStart = 0.32;
      const aEnd = 1.18;
      const segs = 18;
      const wallPts: Array<Vector2> = [];
      const innerPts: Array<Vector2> = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const ang = aStart + (aEnd - aStart) * t;
        const r = pocketInnerR + 0.018 + Math.sin(t * Math.PI) * 0.255;
        const px = Math.cos(ang) * r * sx;
        const py = Math.sin(ang) * r * sy;
        const maxX = sx > 0 ? trayRightX - WELL_X - 0.045 : WELL_X - trayLeftX - 0.045;
        const maxY = trayH / 2 - 0.045;
        wallPts.push(
          new Vector2(
            Math.sign(px) * Math.min(Math.abs(px), maxX),
            Math.sign(py) * Math.min(Math.abs(py), maxY),
          ),
        );
      }
      for (let i = segs; i >= 0; i--) {
        const t = i / segs;
        const ang = aStart + (aEnd - aStart) * t;
        const r = pocketInnerR + 0.012;
        innerPts.push(new Vector2(Math.cos(ang) * r * sx, Math.sin(ang) * r * sy));
      }
      tEdge.push(
        bakeGeom(
          new TubeGeometry(
            new CatmullRomCurve3(wallPts.map((p) => new Vector3(p.x, p.y, 0.008))),
            22,
            0.019,
            8,
            false,
          ),
          [WELL_X, 0, 0],
        ),
      );
      tDeck.push(
        bakeGeom(
          new TubeGeometry(
            new CatmullRomCurve3(wallPts.map((p) => new Vector3(p.x * 0.985, p.y * 0.985, -0.022))),
            20,
            0.015,
            8,
            false,
          ),
          [WELL_X, 0, 0],
        ),
      );
      tEdge.push(
        bakeGeom(
          new TubeGeometry(
            new CatmullRomCurve3(innerPts.map((p) => new Vector3(p.x, p.y, 0.006))),
            18,
            0.01,
            8,
            false,
          ),
          [WELL_X, 0, 0],
        ),
      );

      const cs = new Shape();
      const first = wallPts[0];
      if (first) {
        cs.moveTo(first.x, first.y);
      }
      for (let i = 1; i < wallPts.length; i++) {
        const p = wallPts[i];
        if (p) {
          cs.lineTo(p.x, p.y);
        }
      }
      for (const p of innerPts) {
        cs.lineTo(p.x, p.y);
      }
      cs.closePath();
      tDeck.push(
        bakeGeom(
          new ExtrudeGeometry(cs, {
            depth: 0.022,
            bevelEnabled: true,
            bevelThickness: 0.005,
            bevelSize: 0.004,
            bevelSegments: 1,
          }),
          [WELL_X, 0, -0.036],
        ),
      );
    }

    const hz = -0.044;
    tHub.push(bakeGeom(new TorusGeometry(0.275, 0.011, 10, 40), [WELL_X, 0, hz + 0.016]));
    tDeck.push(bakeGeom(new TorusGeometry(0.242, 0.008, 8, 40), [WELL_X, 0, hz + 0.008]));
    tHub.push(
      bakeGeom(new TorusGeometry(0.072, 0.014, 10, 24), [WELL_X, 0, hz + 0.056]),
      bakeGeom(
        new CylinderGeometry(0.062, 0.076, 0.066, 20),
        [WELL_X, 0, hz + 0.034],
        [Math.PI / 2, 0, 0],
      ),
    );

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const armShape = new Shape();
      armShape.moveTo(-0.02, 0.058);
      armShape.lineTo(-0.013, 0.145);
      armShape.quadraticCurveTo(0, 0.166, 0.013, 0.145);
      armShape.lineTo(0.02, 0.058);
      armShape.closePath();
      const gArm = new ExtrudeGeometry(armShape, {
        depth: 0.058,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 1,
      });
      gArm.center();
      const rx = -Math.sin(a) * 0.112;
      const ry = Math.cos(a) * 0.112;
      tHub.push(
        bakeGeom(gArm, [WELL_X + rx, ry, hz + 0.044], [0, 0, a]),
        bakeGeom(
          new TorusGeometry(0.165, 0.011, 8, 12, Math.PI * 0.21),
          [WELL_X, 0, hz + 0.054],
          [0, 0, a + Math.PI * 0.5 - Math.PI * 0.105],
        ),
      );
    }

    tDeck.push(
      bakeGeom(new BoxGeometry(0.46, 0.012, 0.012), [WELL_X, -0.7, -0.044]),
      bakeGeom(new BoxGeometry(0.46, 0.012, 0.012), [WELL_X, -1.02, -0.044]),
    );
    for (let i = 0; i < 3; i++) {
      tDeck.push(
        bakeGeom(new BoxGeometry(0.012, trayH - 0.52, 0.048), [
          -W / 2 + 0.115 + i * 0.068,
          0,
          -0.016,
        ]),
      );
    }
  }

  // --- Unprinted 4-Layer Silver CD ---
  const cdDiscShape = new Shape();
  cdDiscShape.absarc(0, 0, CD_R_OUTER, 0, Math.PI * 2, false);
  const cdHole = new Path();
  cdHole.absarc(0, 0, CD_R_HOLE, 0, Math.PI * 2, true);
  cdDiscShape.holes.push(cdHole);
  const gCdPoly = new ExtrudeGeometry(cdDiscShape, {
    depth: CD_THICK - 0.004,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
    curveSegments: 64,
  });
  gCdPoly.center();

  cdEdge.push(
    bakeGeom(
      new CylinderGeometry(CD_R_OUTER, CD_R_OUTER, CD_THICK, 64, 1, true),
      [WELL_X, 0, CD_Z],
      [Math.PI / 2, 0, 0],
    ),
    bakeGeom(
      new CylinderGeometry(CD_R_HOLE, CD_R_HOLE, CD_THICK, 40, 1, true),
      [WELL_X, 0, CD_Z],
      [Math.PI / 2, 0, 0],
    ),
    bakeGeom(new TorusGeometry(CD_R_STACK, 0.008, 10, 56), [
      WELL_X,
      0,
      CD_Z - CD_THICK / 2 - 0.003,
    ]),
    bakeGeom(new TorusGeometry(CD_R_STEP, 0.0045, 8, 48), [WELL_X, 0, CD_Z]),
    bakeGeom(new TorusGeometry(CD_R_CLAMP, 0.0045, 8, 56), [WELL_X, 0, CD_Z]),
  );

  // --- Closed Front Lid ---
  const gLidPane = new ExtrudeGeometry(roundedRectPath(lidW, H, R_OUT), {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  gLidPane.center();

  const skirtShape = roundedRectPath(lidW, H, R_OUT);
  skirtShape.holes.push(roundedRectHole(lidW - 0.072, H - 0.072, Math.max(0.02, R_OUT - 0.03)));
  const gSkirt = new ExtrudeGeometry(skirtShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  gSkirt.center();
  lidRimList.push(bakeGeom(gSkirt, [lidCenterX, 0, lidZ + 0.018]));

  for (const sy of [-1, 1] as const) {
    const gArm = new ExtrudeGeometry(roundedRectPath(0.16, 0.085, 0.018), {
      depth: 0.062,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 1,
    });
    gArm.center();
    lidRimList.push(
      bakeGeom(gArm, [hingeX + 0.02, sy * (H / 2 - 0.095), lidZ + 0.002]),
      bakeGeom(new CylinderGeometry(0.022, 0.022, 0.082, 14), [hingeX, sy * (H / 2 - 0.082), lidZ]),
    );
  }

  const tabShape = new Shape();
  tabShape.moveTo(-0.095, 0);
  tabShape.absarc(0, 0, 0.045, Math.PI, 0, true);
  tabShape.lineTo(0.095, 0);
  tabShape.closePath();
  const tabBaseGeom = new ExtrudeGeometry(tabShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 10,
  });
  tabBaseGeom.center();
  const tabPositions: ReadonlyArray<readonly [number, number, number]> = [
    [hingeX + lidW * 0.28, H / 2 - 0.052, 0],
    [hingeX + lidW * 0.76, H / 2 - 0.052, 0],
    [hingeX + lidW * 0.28, -H / 2 + 0.052, Math.PI],
    [hingeX + lidW * 0.76, -H / 2 + 0.052, Math.PI],
  ];
  for (const [tx, ty, rz] of tabPositions) {
    lidRimList.push(bakeGeom(tabBaseGeom.clone(), [tx, ty, lidZ + 0.022], [0, 0, rz]));
  }
  tabBaseGeom.dispose();

  return {
    basePlate: mergeBaked(bPlate),
    baseWall: mergeBaked(bWall),
    trayDeck: mergeBaked(tDeck),
    trayEdge: mergeBaked(tEdge),
    trayCdShadow: new CircleGeometry(DISC_R + 0.02, 56),
    trayHub: mergeBaked(tHub),
    cdMetal: new RingGeometry(CD_R_CLAMP, CD_R_DATA, 72, 2),
    cdPoly: gCdPoly,
    cdEdge: mergeBaked(cdEdge),
    jacket: new PlaneGeometry(2.74, 2.66),
    lidPane: gLidPane,
    lidRim: mergeBaked(lidRimList),
    hypeSticker: new PlaneGeometry(1.26, 0.69),
    obiFront: new PlaneGeometry(obiFrontW, obiH),
    obiSpine: new PlaneGeometry(obiDepth, obiH),
    obiBack: new PlaneGeometry(obiBackW, obiH),
    obiShadow: new PlaneGeometry(0.04, obiH),
  };
}

let cachedPremiumCaseGeometries: PremiumCaseGeometries | null = null;

/**
 * マージ済みジオメトリをプロセス内で共有する。
 * 頂点バッファは全カードで同一のため、2 枚目以降や画面再訪時の生成コストを 0 にする。
 */
export function getSharedPremiumCaseGeometries(): PremiumCaseGeometries {
  cachedPremiumCaseGeometries ??= buildPremiumCaseGeometries();
  return cachedPremiumCaseGeometries;
}
