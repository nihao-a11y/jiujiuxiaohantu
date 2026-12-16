import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BRIDGE, HOUSES, MOUNTAINS, PINES, ROCKS } from './layout'
import { surfacePoint, surfaceQuaternion } from './surface'
import type { Hemisphere } from './surface'

/**
 * 院外景物的碰撞体。
 *
 * 人物不能从房子、山、树干、石头里穿过去，所以这些形体要进碰撞世界。
 * 这里用比画面更简单的形体代替（比如山用十边形的圆锥），
 * 碰撞只需要「大概在哪儿」，越简单算得越快。
 */

/** 把一个几何体摆到星球上，再剥到只剩顶点位置。 */
function place(
  geometry: THREE.BufferGeometry,
  u: number,
  v: number,
  hemisphere: Hemisphere,
  yaw: number,
  scale = 1,
) {
  const matrix = new THREE.Matrix4().compose(
    surfacePoint(u, v, 0, hemisphere),
    surfaceQuaternion(u, v, hemisphere, yaw),
    new THREE.Vector3(scale, scale, scale),
  )
  const placed = geometry.clone().applyMatrix4(matrix)
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', placed.getAttribute('position').clone())
  if (placed.index) result.setIndex(placed.index.clone())
  return result
}

/** 桥面：和画面一样是一条拱起的板，这里用六段直板拼出来。 */
function createBridgeDeck() {
  const LENGTH = 7
  const RISE = 1
  const SEGMENTS = 6
  const parts: THREE.BufferGeometry[] = []
  for (let index = 0; index < SEGMENTS; index++) {
    const x0 = -LENGTH / 2 + (index / SEGMENTS) * LENGTH
    const x1 = -LENGTH / 2 + ((index + 1) / SEGMENTS) * LENGTH
    const y0 = RISE * Math.cos((x0 / (LENGTH / 2)) * (Math.PI / 2))
    const y1 = RISE * Math.cos((x1 / (LENGTH / 2)) * (Math.PI / 2))
    const deck = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.06, 0.34, 1.9)
    deck.rotateZ(Math.atan2(y1 - y0, x1 - x0))
    deck.translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
    parts.push(deck)
  }
  return mergeGeometries(parts, false)!
}

export function createExteriorCollisionGeometries() {
  const geometries: THREE.BufferGeometry[] = []

  const house = new THREE.BoxGeometry(3.4, 2.9, 4.4)
  house.translate(0, 1.15, 0)
  for (const item of HOUSES) {
    geometries.push(place(house, item.u, item.v, item.hemisphere, item.yaw, item.scale))
  }

  for (const mountain of MOUNTAINS) {
    const cone = new THREE.ConeGeometry(mountain.radius, mountain.height + 2.5, 10, 1, true)
    cone.translate(0, (mountain.height + 2.5) / 2 - 2.5, 0)
    geometries.push(place(cone, mountain.u, mountain.v, mountain.hemisphere, mountain.yaw))
  }

  const trunk = new THREE.CylinderGeometry(0.28, 0.34, 3.2, 6)
  trunk.translate(0, 1.6, 0)
  for (const item of PINES) {
    geometries.push(place(trunk, item.u, item.v, item.hemisphere, item.yaw, item.scale))
  }

  const rock = new THREE.SphereGeometry(1, 6, 4)
  rock.scale(1, 0.62, 0.85)
  for (const item of ROCKS) {
    geometries.push(place(rock, item.u, item.v, item.hemisphere, item.yaw, item.scale))
  }

  geometries.push(place(createBridgeDeck(), BRIDGE.u, BRIDGE.v, BRIDGE.hemisphere, BRIDGE.yaw))

  return geometries
}
