/** 場面の 1 単位の長さ（m）。 */
const METERS_PER_UNIT = 0.15;
/** 重力の強さ（9.81 m/s² を、場面の単位に直したもの）。 */
export const GRAVITY = 9.81 / METERS_PER_UNIT;
/** 空気の抵抗の係数 ½ρC（密度 1.2 kg/m³、平らな板の抵抗係数 1.2 を、場面の単位に直したもの）。 */
export const AIR_DRAG = 0.5 * 1.2 * 1.2 * METERS_PER_UNIT ** 3;
/**
 * 机の上の物が出せる速さ（単位/s）と回転（rad/s）の上限。高さ 40 cm から落ちた速さ（約 2.8 m/s）と、手で投げる程度の回転。
 * めり込んだ物を押し戻すときや、指に従う体に押されたとき、物理エンジンは現実にはない大きな速さを出すことがある
 * （上に物が載った物を持ち上げると、載った物が宙へはね飛ぶ）。1 歩ごとに、この上限で抑える。
 */
export const MAX_LINEAR_SPEED = 2.8 / METERS_PER_UNIT;
export const MAX_ANGULAR_SPEED = 10;
