import { GROUND_RADIUS, insideCourtyard, insidePlanet } from './surface'
import type { Hemisphere } from './surface'

/**
 * 院外景物的「布局图」。
 *
 * 这里只有数据和摆放规则，不画任何东西——画的事在 Exterior.tsx 里做。
 * 坐标都是平面坐标 (u, v)：u 是东西，v 是南北（v 为正的一端是四合院大门那一头）。
 * 北半球是四合院所在的那一半，南半球是星球背面。
 */

/** 一个摆放点：平面坐标、半球、朝向（弧度）、缩放。 */
export interface Placement {
  u: number
  v: number
  hemisphere: Hemisphere
  yaw: number
  scale: number
}

/** 一条带子（河、路）：沿着一串平面点走，width 是它在星球上的宽度（米）。 */
export interface Stroke {
  hemisphere: Hemisphere
  width: number
  points: [number, number][]
}

/** 一座山。 */
export interface MountainSpec extends Placement {
  radius: number
  height: number
  seed: number
}

/** 一片圆形的禁区：散布东西时要避开。 */
interface Zone {
  u: number
  v: number
  radius: number
}

/**
 * 冰河：从西边雪山脚下流出来，沿着西侧往南，
 * 到赤道后翻到星球背面，最后注入冰湖。
 * 两段在赤道上的同一个点 (-24, 22.58) 接上。
 */
export const RIVERS: Stroke[] = [
  {
    hemisphere: 'north',
    width: 3,
    points: [
      [-22.5, -9],
      [-24, -2],
      [-24.5, 6],
      [-24, 14],
      [-24, 22.58],
    ],
  },
  {
    hemisphere: 'south',
    width: 3.4,
    points: [
      [-24, 22.58],
      [-20, 17],
      [-14, 12],
      [-8, 10],
    ],
  },
]

/** 冰湖（背面）：河在这里汇成一汪冻住的水。 */
export const LAKE = { u: -5, v: 9, hemisphere: 'south' as Hemisphere, radius: 7 }

/** 小路：一条串起东侧三户邻舍，一条从背面的村子通向冰湖。 */
export const PATHS: Stroke[] = [
  {
    hemisphere: 'north',
    width: 1.5,
    points: [
      [24, -13],
      [26.5, 0],
      [24, 13],
    ],
  },
  {
    hemisphere: 'south',
    width: 1.7,
    points: [
      [1, 24],
      [-1, 18],
      [-3, 13],
    ],
  },
]

/** 石桥：跨在西边冰河上。yaw = 0 时桥面沿着东西方向，正好横跨南北走向的河。 */
export const BRIDGE = { u: -24.4, v: 5, hemisphere: 'north' as Hemisphere, yaw: 0.08 }

/** 远山。 */
export const MOUNTAINS: MountainSpec[] = [
  // 北半球西侧：河源头的雪山
  { u: -22, v: -15.5, hemisphere: 'north', radius: 6.2, height: 5.2, yaw: 0.4, scale: 1, seed: 1.7 },
  { u: -24.5, v: -6.5, hemisphere: 'north', radius: 3.8, height: 2.8, yaw: 1.9, scale: 1, seed: 4.1 },
  // 背面：一道山脉
  { u: 12, v: -18, hemisphere: 'south', radius: 10.5, height: 8.2, yaw: 0.2, scale: 1, seed: 2.3 },
  { u: -6, v: -22, hemisphere: 'south', radius: 9.5, height: 6.8, yaw: 2.2, scale: 1, seed: 5.9 },
  { u: 22, v: -6, hemisphere: 'south', radius: 8.2, height: 5.8, yaw: 4, scale: 1, seed: 8.4 },
  { u: -20, v: -12, hemisphere: 'south', radius: 7, height: 5.2, yaw: 3.1, scale: 1, seed: 6.6 },
]

/** 邻舍：东侧墙外三户，大门外（背面）一个小村子。 */
export const HOUSES: Placement[] = [
  { u: 21.5, v: -9, hemisphere: 'north', yaw: 0.3, scale: 1 },
  { u: 23, v: 1.5, hemisphere: 'north', yaw: -0.2, scale: 1.1 },
  { u: 21, v: 11, hemisphere: 'north', yaw: 0.5, scale: 0.95 },
  { u: -4, v: 27.5, hemisphere: 'south', yaw: 0.1, scale: 1 },
  { u: 5, v: 26.5, hemisphere: 'south', yaw: -0.15, scale: 1.05 },
  { u: 12, v: 23, hemisphere: 'south', yaw: 0.4, scale: 0.9 },
  { u: -12, v: 24, hemisphere: 'south', yaw: -0.4, scale: 1 },
]

/** 灯笼：桥头一盏，村口一盏。 */
export const LANTERNS: Placement[] = [
  { u: -21.2, v: 5.6, hemisphere: 'north', yaw: 0, scale: 1 },
  { u: 1.2, v: 25.5, hemisphere: 'south', yaw: 0, scale: 1 },
]

/** 炊烟：从哪几户人家的屋顶冒出来。 */
export const SMOKE_SOURCES: Placement[] = [HOUSES[1], HOUSES[3], HOUSES[5]]

/**
 * 固定的伪随机数：同一个种子永远算出同一串数。
 * 这样每次打开页面，树林和石头的位置都一样；改了种子，整片林子才会换位置。
 */
function mulberry32(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** 在一个半球上随机撒 count 个点，accept 说了算：返回 false 的位置不要。 */
function scatter(
  count: number,
  seed: number,
  hemisphere: Hemisphere,
  accept: (u: number, v: number) => boolean,
  scaleRange: [number, number] = [0.8, 1.25],
): Placement[] {
  const random = mulberry32(seed)
  const result: Placement[] = []
  let attempts = 0
  while (result.length < count && attempts < count * 80) {
    attempts++
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * (GROUND_RADIUS - 0.8)
    const u = Math.cos(angle) * distance
    const v = Math.sin(angle) * distance
    if (!accept(u, v)) continue
    result.push({
      u,
      v,
      hemisphere,
      yaw: random() * Math.PI * 2,
      scale: scaleRange[0] + random() * (scaleRange[1] - scaleRange[0]),
    })
  }
  return result
}

/** 把一条带子拆成很多小圆点，当作禁区用（东西不能长在河里、路上）。 */
function strokeZones(strokes: Stroke[], extra: number): Zone[] {
  const zones: Zone[] = []
  for (const stroke of strokes) {
    for (let index = 0; index < stroke.points.length - 1; index++) {
      const [u0, v0] = stroke.points[index]
      const [u1, v1] = stroke.points[index + 1]
      const steps = Math.max(2, Math.round(Math.hypot(u1 - u0, v1 - v0) / 1.5))
      for (let step = 0; step <= steps; step++) {
        const t = step / steps
        zones.push({ u: u0 + (u1 - u0) * t, v: v0 + (v1 - v0) * t, radius: stroke.width / 2 + extra })
      }
    }
  }
  return zones
}

/** 每个半球上的禁区：山、房子、湖、河、路。 */
function buildZones(hemisphere: Hemisphere): Zone[] {
  const zones: Zone[] = []
  for (const mountain of MOUNTAINS) {
    if (mountain.hemisphere === hemisphere) {
      zones.push({ u: mountain.u, v: mountain.v, radius: mountain.radius * 0.85 })
    }
  }
  for (const house of HOUSES) {
    if (house.hemisphere === hemisphere) zones.push({ u: house.u, v: house.v, radius: 3.4 })
  }
  for (const lantern of LANTERNS) {
    if (lantern.hemisphere === hemisphere) zones.push({ u: lantern.u, v: lantern.v, radius: 1 })
  }
  if (LAKE.hemisphere === hemisphere) zones.push({ u: LAKE.u, v: LAKE.v, radius: LAKE.radius + 0.5 })
  zones.push(...strokeZones(RIVERS.filter((river) => river.hemisphere === hemisphere), 1.2))
  zones.push(...strokeZones(PATHS.filter((path) => path.hemisphere === hemisphere), 0.6))
  return zones
}

const ZONES: Record<Hemisphere, Zone[]> = {
  north: buildZones('north'),
  south: buildZones('south'),
}

function clearOf(hemisphere: Hemisphere, u: number, v: number, margin: number) {
  if (!insidePlanet(u, v, margin)) return false
  if (hemisphere === 'north' && insideCourtyard(u, v)) return false
  for (const zone of ZONES[hemisphere]) {
    const reach = zone.radius + margin
    if ((u - zone.u) ** 2 + (v - zone.v) ** 2 < reach * reach) return false
  }
  return true
}

/** 雪松：北半球（院子东西两侧）一小片，背面一大片林子。 */
export const PINES: Placement[] = [
  ...scatter(26, 11, 'north', (u, v) => clearOf('north', u, v, 1.4), [0.85, 1.35]),
  ...scatter(96, 23, 'south', (u, v) => clearOf('south', u, v, 1.4), [0.85, 1.5]),
]

/** 卧石。 */
export const ROCKS: Placement[] = [
  ...scatter(26, 37, 'north', (u, v) => clearOf('north', u, v, 0.9), [0.5, 1.3]),
  ...scatter(46, 41, 'south', (u, v) => clearOf('south', u, v, 0.9), [0.5, 1.6]),
]

/** 雪堆。 */
export const DRIFTS: Placement[] = [
  ...scatter(40, 53, 'north', (u, v) => clearOf('north', u, v, 1.2), [0.8, 1.9]),
  ...scatter(70, 59, 'south', (u, v) => clearOf('south', u, v, 1.2), [0.8, 2.2]),
]

/** 雪斑：贴在地面上的一块块薄雪，只避开四合院和水面。 */
export const SNOW_PATCHES: Placement[] = [
  ...scatter(90, 71, 'north', (u, v) => clearOf('north', u, v, 0.2), [0.9, 2.4]),
  ...scatter(150, 73, 'south', (u, v) => clearOf('south', u, v, 0.2), [0.9, 2.6]),
]
