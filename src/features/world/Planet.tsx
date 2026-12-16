import { useMemo } from 'react'
import * as THREE from 'three'
import { PLANET } from '../../app/sceneConfig'
import { useTimelineStore } from '../timeline/timelineStore'
import { groundSnowAmountAt } from '../weather/snowProfile'

/**
 * 星球本体的几何体：一个普通的球。
 *
 * 四合院已经在离线脚本里弯到「半径 = PLANET.radius」的球面上了，
 * 星球本体比它低 groundClearance（5 厘米），这样星球不会从院子里冒出来。
 */
export function createPlanetGeometry() {
  return new THREE.SphereGeometry(PLANET.radius - PLANET.groundClearance, 96, 64)
}

/**
 * 星球表面在某个位置上的「上」方向（地面的法线）。
 *
 * 星球是球，所以「上」就是「从球心指向该点」：人物永远垂直于脚下的地面站立，
 * 走到星球侧面时人和房子一起往外倾，重力也始终把人物按在地面上。
 */
export function planetUpAt(position: THREE.Vector3, out: THREE.Vector3) {
  return out.copy(position).normalize()
}

/**
 * 星球本体。
 * 白模阶段只用一种浅灰色材质：先确认形状和贴合度，贴图以后再换。
 * 地面的颜色跟着「数九第几天」走：雪越积越厚，地面就越来越白。
 */
export function Planet({ print = false }: { print?: boolean }) {
  const geometry = useMemo(() => createPlanetGeometry(), [])
  const day = useTimelineStore((state) => state.day)
  const color = useMemo(
    () =>
      new THREE.Color('#cbc5b7').lerp(
        new THREE.Color('#eef1f4'),
        groundSnowAmountAt(day) * 0.85,
      ),
    [day],
  )

  // print：四幕的版画世界，地面只留一块浅灰褐平涂，不随天数变白。
  return (
    <mesh geometry={geometry} receiveShadow={!print}>
      {print ? (
        <meshLambertMaterial color="#d3c9b6" />
      ) : (
        <meshStandardMaterial color={color} roughness={0.95} metalness={0} />
      )}
    </mesh>
  )
}
