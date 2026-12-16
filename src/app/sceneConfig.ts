// 场景尺寸与摆放的唯一配置处。
// 「这个模型放哪、多大」的所有数字都集中在这里：改这一处，整个场景跟着变，
// 不用去各个组件里翻。

/** 星球参数（单位：米）。星球中心在原点，最高点在 y = radius。 */
export const PLANET = {
  /**
   * 星球半径，也是四合院地面所在的球面半径。
   *
   * 四合院占地 29.66 × 56.68 米，半对角线约 32 米，所以半径取 33 米：
   * 四合院占星球正面投影面积的 29.66 × 56.68 ÷ (π × 33²) ≈ 49%，
   * 四角刚好贴在赤道附近，不会翻到背面去。
   *
   * 想让四合院更「包住」星球就调小这个数（房子会越来越往外倾），
   * 想让星球更圆、院外地方更多就调大。改完要重新跑一次
   * art-source/tools/build-whitebox.mjs，让模型按新的半径重新弯一遍。
   */
  radius: 33,
  /**
   * 星球本体比四合院地面低这么多（米）。
   * 四合院的地面是弯的，三角形切得再碎也有 2 厘米左右的弦高误差；
   * 让星球本体低 5 厘米，星球就不会从院子里「冒」出来。
   */
  groundClearance: 0.05,
}

/**
 * 四合院占地中心在模型原始坐标里的位置（米）。
 * 离线脚本会把模型挪到星球正上方再弯曲，运行时用不到这个数，
 * 留在这里是为了和 art-source/tools/build-whitebox.mjs 里的同名数字对得上。
 */
export const SIHEYUAN_FOOTPRINT_CENTER = { x: 14.8, z: -26.358 }

/**
 * 平面坐标 (u, v) + 离地高度 h → 星球上的世界坐标。
 *
 * u、v 是「以四合院占地中心为原点」的平面坐标（米），h 是离地高度（米）。
 * 做法和离线弯曲脚本里的 warpToPlanet 完全一样：
 * 先把平面点 (u, v) 抬到球面上，再沿着球面法线把高度 h 加上去。
 * 所以运行时算出来的位置，和弯好的模型严丝合缝。
 */
export function planetPoint(u: number, v: number, h = 0): [number, number, number] {
  const rise = Math.sqrt(Math.max(0, PLANET.radius ** 2 - u * u - v * v))
  return [
    u + (u / PLANET.radius) * h,
    rise + (rise / PLANET.radius) * h,
    v + (v / PLANET.radius) * h,
  ]
}

/** 平面坐标 (u, v) 处的「上」方向（球面法线，从球心指向该点）。 */
export function planetNormal(u: number, v: number): [number, number, number] {
  const rise = Math.sqrt(Math.max(0, PLANET.radius ** 2 - u * u - v * v))
  return [u / PLANET.radius, rise / PLANET.radius, v / PLANET.radius]
}

/** 世界坐标 (x, z) 处星球表面的高度（米）。用来告诉雪花「落到哪儿算落地」。 */
export function planetSurfaceY(x: number, z: number) {
  return Math.sqrt(Math.max(0, PLANET.radius ** 2 - x * x - z * z))
}

/** 梅花树在庭院里的摆放。 */
export const PLUM_PLACEMENT = {
  /**
   * 梅花树在四合院占地正中心，也就是星球的最高点。
   * 这个点的「上」方向正好是 +Y，树不用转就能立住。
   */
  position: planetPoint(0, 0),
  /** 缩放。梅花树原始高度约 7 米。 */
  scale: 1,
}

/** 降雪体积：雪花只在这个长方体里飘，飘到底就回到顶部。 */
export const SNOW_VOLUME = {
  /**
   * 长方体要盖住整座四合院：四合院最远的角落地面在 y ≈ 8，最高点在 y = 33，
   * 所以从 6 米到 46 米。
   */
  center: [0, 26, 0] as [number, number, number],
  size: [38, 40, 62] as [number, number, number],
}

/** 雪花粒子数量。体积越大，需要的粒子越多，否则会显得稀。 */
export const SNOW_COUNT = 6000

/** 落花堆积范围：花瓣落地后停留在这块矩形里（世界坐标的 x、z）。 */
export const PETAL_LITTER_BOUNDS = {
  minX: -14.8,
  maxX: 14.8,
  minZ: -28.3,
  maxZ: 28.3,
}

/**
 * 人物出生的位置（世界坐标，脚底）。
 *
 * 用平面坐标写：离四合院占地中心右前方 3.5 米、1.5 米。
 * 梅花树在正中心，离树干够远不会一出生就卡在树里；
 * 身后（垂花门方向）还留出四米左右，相机有地方站，一抬眼就能看到整座内院。
 * 高度比地面高 5 厘米，让人物先落下来站稳，而不是一开始就嵌在地面里。
 */
export const PLAYER_START: [number, number, number] = planetPoint(3.5, 1.5, 0.05)
