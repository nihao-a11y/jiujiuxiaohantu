import * as THREE from 'three'
import { PLANET } from '../../../app/sceneConfig'

/**
 * 院外景物摆放用的球面半径：星球本体的半径（比四合院地面低 5 厘米）。
 * 院外的山、树、房子都贴在这个球面上。
 */
export const GROUND_RADIUS = PLANET.radius - PLANET.groundClearance

/** 半球：north 是四合院所在的那一半（星球上半），south 是背面。 */
export type Hemisphere = 'north' | 'south'

const UP = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3()
const yawQuaternion = new THREE.Quaternion()

/**
 * 平面坐标 (u, v) 处、离地 h 米的世界坐标。
 *
 * u、v 是「从星球正上方往下看」时的平面坐标（米），和四合院占地用同一套坐标：
 * u 是东西方向，v 是南北方向，v 为正的一端是倒座房（大门）那一头。
 * 北半球取 y = +球面高度，南半球取 y = -球面高度；两个半球在赤道上正好接上。
 */
export function surfacePoint(
  u: number,
  v: number,
  h: number,
  hemisphere: Hemisphere,
  out = new THREE.Vector3(),
) {
  const rise = Math.sqrt(Math.max(0, GROUND_RADIUS ** 2 - u * u - v * v))
  const y = hemisphere === 'north' ? rise : -rise
  return out.set(
    u + (u / GROUND_RADIUS) * h,
    y + (y / GROUND_RADIUS) * h,
    v + (v / GROUND_RADIUS) * h,
  )
}

/** 平面坐标 (u, v) 处的「上」方向（从球心指向该点）。 */
export function surfaceNormal(
  u: number,
  v: number,
  hemisphere: Hemisphere,
  out = new THREE.Vector3(),
) {
  const rise = Math.sqrt(Math.max(0, GROUND_RADIUS ** 2 - u * u - v * v))
  return out.set(u, hemisphere === 'north' ? rise : -rise, v).normalize()
}

/**
 * 让物体的「上」（+Y）对准地面法线，再绕着法线转 yaw 弧度。
 * 这样房子、树放在星球侧面时是垂直于地面立着的，不会歪。
 */
export function surfaceQuaternion(
  u: number,
  v: number,
  hemisphere: Hemisphere,
  yaw = 0,
  out = new THREE.Quaternion(),
) {
  surfaceNormal(u, v, hemisphere, normal)
  out.setFromUnitVectors(UP, normal)
  if (yaw !== 0) out.multiply(yawQuaternion.setFromAxisAngle(UP, yaw))
  return out
}

/** 平面点 (u, v) 是否还在星球上（没越过赤道）。margin 是往里收多少米。 */
export function insidePlanet(u: number, v: number, margin = 0) {
  return u * u + v * v <= (GROUND_RADIUS - margin) ** 2
}

/**
 * 四合院占地的矩形（院外景物要避开它）。
 * 真实占地是 29.66 × 56.68 米，这里各往外留了 0.8 米，免得东西贴着墙根长。
 */
export const COURTYARD_RECT = { halfU: 15.6, halfV: 29.1 }

export function insideCourtyard(u: number, v: number) {
  return Math.abs(u) < COURTYARD_RECT.halfU && Math.abs(v) < COURTYARD_RECT.halfV
}
