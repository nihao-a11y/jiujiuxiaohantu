import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GROUND_RADIUS, surfaceNormal, surfacePoint } from './surface'
import type { Stroke } from './layout'

/**
 * 院外景物用的几何体：全部用代码拼出来，不依赖任何外部模型文件。
 * 每个几何体都带「顶点色」，这样一座山可以山脚是灰的、山顶是白的，而不用贴图。
 */

/** 给几何体整体刷上一种颜色（写进顶点色）。 */
function paint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const tone = new THREE.Color(color)
  const count = geometry.getAttribute('position').count
  const array = new Float32Array(count * 3)
  for (let index = 0; index < count; index++) {
    array[index * 3] = tone.r
    array[index * 3 + 1] = tone.g
    array[index * 3 + 2] = tone.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(array, 3))
  return geometry
}

/**
 * 合并前的统一格式：去掉 uv，变成「每个三角形各自一套顶点」的列表。
 * 合并要求所有几何体的格式一模一样；不共享顶点也让棱角更分明。
 */
function prepare(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const result = geometry.index ? geometry.toNonIndexed() : geometry
  result.deleteAttribute('uv')
  return paint(result, color)
}

/**
 * 山：一个圆锥，顶上被雪盖住，底座往下埋 2.5 米。
 * 星球是圆的，山脚那一圈会翘起来；埋进地里就看不出来了。
 */
export function createMountainGeometry(radius: number, height: number, seed: number) {
  const SKIRT = 2.5
  const total = height + SKIRT
  const geometry = new THREE.ConeGeometry(radius, total, 18, 7, true)
  geometry.translate(0, total / 2 - SKIRT, 0)

  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const rock = new THREE.Color('#8b8e93')
  const snow = new THREE.Color('#f5f7f9')
  const tone = new THREE.Color()

  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index)
    const y = position.getY(index)
    const z = position.getZ(index)
    // t：0 是山脚，1 是山顶。
    const t = THREE.MathUtils.clamp((y + SKIRT) / total, 0, 1)
    const angle = Math.atan2(z, x)
    // 山体起伏：离山顶越远起伏越大（山顶始终是一个尖）。
    const wobble = 1 + (1 - t) * (0.3 * Math.sin(angle * 3 + seed) + 0.16 * Math.sin(angle * 7 + seed * 2.3))
    position.setXYZ(
      index,
      x * wobble,
      y + (1 - t) * 0.6 * Math.sin(angle * 5 + seed),
      z * wobble,
    )
    // 雪线：山腰以上是白的，雪线本身也歪歪扭扭。
    const snowiness = THREE.MathUtils.smoothstep(t + 0.12 * Math.sin(angle * 4 + seed), 0.3, 0.58)
    tone.copy(rock).lerp(snow, snowiness)
    colors[index * 3] = tone.r
    colors[index * 3 + 1] = tone.g
    colors[index * 3 + 2] = tone.b
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.deleteAttribute('uv')
  geometry.computeVertexNormals()
  return geometry
}

/** 雪松：一根树干 + 三层圆锥，越往上越白（像是压着雪）。 */
export function createPineGeometry() {
  const trunk = new THREE.CylinderGeometry(0.13, 0.18, 1, 6)
  trunk.translate(0, 0.5, 0)

  const tiers = [
    { radius: 1.15, height: 1.5, y: 1.5, color: '#3f5b4c' },
    { radius: 0.9, height: 1.35, y: 2.35, color: '#4a6657' },
    { radius: 0.62, height: 1.2, y: 3.15, color: '#7f958c' },
  ]

  const parts = [prepare(trunk, '#6e5d4d')]
  for (const tier of tiers) {
    const cone = new THREE.ConeGeometry(tier.radius, tier.height, 8)
    cone.translate(0, tier.y, 0)
    parts.push(prepare(cone, tier.color))
  }
  return mergeGeometries(parts, false)!
}

/** 屋顶：一个三棱柱（人字顶）。 */
function createRoofPrism(width: number, height: number, length: number) {
  const halfWidth = width / 2
  const halfLength = length / 2
  const A = [-halfWidth, 0, -halfLength]
  const B = [halfWidth, 0, -halfLength]
  const C = [0, height, -halfLength]
  const D = [-halfWidth, 0, halfLength]
  const E = [halfWidth, 0, halfLength]
  const F = [0, height, halfLength]
  // 两个坡面 + 两头山墙。每个三角形都按「从外面看是逆时针」的顺序写。
  const corners = [A, D, F, A, F, C, B, C, F, B, F, E, A, C, B, D, E, F]
  const positions = new Float32Array(corners.length * 3)
  corners.forEach((corner, index) => positions.set(corner, index * 3))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** 邻舍：白墙 + 灰瓦人字顶。墙体往下多留 0.3 米埋进地里，四角才不会悬空。 */
export function createHouseGeometry() {
  const body = new THREE.BoxGeometry(3.4, 2.6, 4.4)
  body.translate(0, 1, 0)
  const roof = createRoofPrism(3.9, 1.25, 4.9)
  roof.translate(0, 2.3, 0)
  return mergeGeometries([prepare(body, '#ebe7df'), prepare(roof, '#8f9296')], false)!
}

/** 卧石：一个被压扁、坑坑洼洼的二十面体。 */
export function createRockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index)
    const y = position.getY(index)
    const z = position.getZ(index)
    // 凹凸只看顶点自己的位置，所以同一个位置的顶点会挪到同一个地方，面不会裂开。
    const bump = 1 + 0.22 * Math.sin(x * 5.1 + y * 3.7) + 0.14 * Math.sin(z * 6.3 - x * 2.9)
    position.setXYZ(index, x * bump, y * bump * 0.62, z * bump * 0.85)
  }
  geometry.deleteAttribute('uv')
  geometry.computeVertexNormals()
  return paint(geometry, '#9a9c9f')
}

/** 雪堆：一个压扁的半球，一半埋在地下。 */
export function createDriftGeometry() {
  const geometry = new THREE.SphereGeometry(1, 14, 8)
  geometry.scale(1, 0.34, 0.82)
  geometry.translate(0, 0.04, 0)
  return prepare(geometry, '#f3f5f7')
}

/**
 * 贴地的圆片（雪斑、冰湖）：从「和星球一样大的球」上切下一小块球冠，
 * 再把球冠的顶点挪到原点。这样贴在地面上时，它完全顺着星球的弧度，不会悬空。
 */
export function createCapGeometry(radiusInMeters: number, lift: number) {
  const sphereRadius = GROUND_RADIUS + lift
  const geometry = new THREE.SphereGeometry(
    sphereRadius,
    18,
    4,
    0,
    Math.PI * 2,
    0,
    radiusInMeters / GROUND_RADIUS,
  )
  // 球冠的球心比球心偏移了 lift，光平移 -sphereRadius 会让球冠正好落在地面球壳上，
  // 和星球表面共面闪屏；再抬 lift 米，整片球冠才真正浮在地面之上。
  geometry.translate(0, -sphereRadius + lift, 0)
  geometry.deleteAttribute('uv')
  return geometry
}

/**
 * 沿着一条线铺在星球表面的带子（河、路）。
 *
 * 先在平面坐标里把线描圆滑，再逐点换算到球面上；
 * 每一点朝两侧各挪半个宽度，然后拉回球面——所以带子的宽度在星球上处处一致。
 */
export function createRibbonGeometry(stroke: Stroke, lift: number, width = stroke.width) {
  const curve = new THREE.CatmullRomCurve3(
    stroke.points.map(([u, v]) => new THREE.Vector3(u, v, 0)),
  )
  const samples = Math.max(24, Math.round(curve.getLength() * 2.5))
  const points = curve.getSpacedPoints(samples)

  const positions: number[] = []
  const indices: number[] = []
  const center = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const side = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const left = new THREE.Vector3()
  const right = new THREE.Vector3()

  points.forEach((point, index) => {
    const next = points[Math.min(index + 1, points.length - 1)]
    const previous = points[Math.max(index - 1, 0)]
    surfacePoint(point.x, point.y, lift, stroke.hemisphere, center)
    surfaceNormal(point.x, point.y, stroke.hemisphere, normal)

    // 朝前走的方向：最后一个点没有「下一个点」，就用「上一个点」反过来算。
    surfacePoint(next.x, next.y, lift, stroke.hemisphere, ahead)
    tangent.copy(ahead).sub(center)
    if (index === points.length - 1) {
      surfacePoint(previous.x, previous.y, lift, stroke.hemisphere, ahead)
      tangent.copy(center).sub(ahead)
    }
    tangent.normalize()

    side.crossVectors(normal, tangent).normalize()
    left.copy(center).addScaledVector(side, width / 2).setLength(GROUND_RADIUS + lift)
    right.copy(center).addScaledVector(side, -width / 2).setLength(GROUND_RADIUS + lift)
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z)

    if (index > 0) {
      const base = (index - 1) * 2
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 石桥：一条中间拱起、两头落地的桥面，两侧各有一道矮栏杆。
 * 桥的长轴是 x 方向；摆放时让 x 方向横跨河流。
 */
export function createBridgeGeometry(length: number, rise: number) {
  const SEGMENTS = 8
  const parts: THREE.BufferGeometry[] = []
  const deckY = (x: number) => rise * Math.cos((x / (length / 2)) * (Math.PI / 2))

  for (let index = 0; index < SEGMENTS; index++) {
    const x0 = -length / 2 + (index / SEGMENTS) * length
    const x1 = -length / 2 + ((index + 1) / SEGMENTS) * length
    const y0 = deckY(x0)
    const y1 = deckY(x1)
    const span = Math.hypot(x1 - x0, y1 - y0)
    const slope = Math.atan2(y1 - y0, x1 - x0)

    const deck = new THREE.BoxGeometry(span + 0.06, 0.3, 1.9)
    deck.rotateZ(slope)
    deck.translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
    parts.push(prepare(deck, '#a9a6a0'))

    for (const z of [-0.85, 0.85]) {
      const rail = new THREE.BoxGeometry(span + 0.06, 0.5, 0.14)
      rail.rotateZ(slope)
      rail.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.38, z)
      parts.push(prepare(rail, '#97948e'))
    }
  }
  return mergeGeometries(parts, false)!
}

/** 灯笼：一根灯杆 + 一盏红灯笼。灯光另由 Exterior 里的光晕负责。 */
export function createLanternGeometry() {
  const pole = new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6)
  pole.translate(0, 0.85, 0)
  const body = new THREE.SphereGeometry(0.26, 12, 10)
  body.scale(1, 1.2, 1)
  body.translate(0, 1.95, 0)
  const cap = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 8)
  cap.translate(0, 2.3, 0)
  return mergeGeometries(
    [prepare(pole, '#5c4f45'), prepare(body, '#c8372d'), prepare(cap, '#5c4f45')],
    false,
  )!
}
