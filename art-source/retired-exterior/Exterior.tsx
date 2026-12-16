import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  createBridgeGeometry,
  createCapGeometry,
  createDriftGeometry,
  createHouseGeometry,
  createLanternGeometry,
  createMountainGeometry,
  createPineGeometry,
  createRibbonGeometry,
  createRockGeometry,
} from './geometries'
import {
  BRIDGE,
  DRIFTS,
  HOUSES,
  LAKE,
  LANTERNS,
  MOUNTAINS,
  PATHS,
  PINES,
  RIVERS,
  ROCKS,
  SMOKE_SOURCES,
  SNOW_PATCHES,
} from './layout'
import type { Placement } from './layout'
import { surfaceNormal, surfacePoint, surfaceQuaternion } from './surface'
import { useTimelineStore } from '../../timeline/timelineStore'
import { groundSnowAmountAt } from '../../weather/snowProfile'

/**
 * 院外场景：远山、冰河、石桥、邻舍、雪松、卧石、雪堆、灯笼、炊烟。
 *
 * 所有东西都是用代码拼出来的简单形体（白模阶段），贴图以后再换。
 * 摆放位置写在 layout.ts 里；这里只负责「照着布局图把东西摆上去」。
 */

/** 带棱角的材质：山、石头、房子用，颜色来自顶点色。 */
const facetedMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.95,
  metalness: 0,
})

/** 圆润的材质：雪堆用。 */
const smoothMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.95,
  metalness: 0,
})

/** 冰面：比别的东西光滑一点，颜色偏青。 */
const iceMaterial = new THREE.MeshStandardMaterial({
  color: '#b7d2df',
  roughness: 0.28,
  metalness: 0.05,
  side: THREE.DoubleSide,
})

/** 河岸：比冰面宽一圈的雪白色。 */
const bankMaterial = new THREE.MeshStandardMaterial({
  color: '#e8edf0',
  roughness: 0.95,
  side: THREE.DoubleSide,
})

/** 小路：踩实的土路，颜色比雪地深一点。 */
const pathMaterial = new THREE.MeshStandardMaterial({
  color: '#cbc3b4',
  roughness: 0.95,
  side: THREE.DoubleSide,
})

/** 雪斑。 */
const patchMaterial = new THREE.MeshStandardMaterial({
  color: '#f6f8fa',
  roughness: 0.95,
})

/** 把一批摆放点换算成实例矩阵（位置 + 朝向 + 缩放）。 */
function useInstances(placements: Placement[], lift = 0) {
  return useMemo(() => {
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    return placements.map((placement) => {
      surfacePoint(placement.u, placement.v, lift, placement.hemisphere, position)
      surfaceQuaternion(placement.u, placement.v, placement.hemisphere, placement.yaw, quaternion)
      scale.setScalar(placement.scale)
      return new THREE.Matrix4().compose(position, quaternion, scale)
    })
  }, [placements, lift])
}

/**
 * 把同一个几何体画很多遍（实例化）。
 * 100 多棵雪松如果各画一遍就是 100 多次绘制，很慢；实例化只需要画一次。
 */
function Instances({
  geometry,
  material,
  matrices,
  castShadow = true,
}: {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  matrices: THREE.Matrix4[]
  castShadow?: boolean
}) {
  const ref = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
  }, [matrices])

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, matrices.length]}
      castShadow={castShadow}
      receiveShadow
      frustumCulled={false}
    />
  )
}

/** 远山：每座山形状都不一样，所以各画各的。 */
function Mountains() {
  const mountains = useMemo(
    () =>
      MOUNTAINS.map((mountain) => ({
        geometry: createMountainGeometry(mountain.radius, mountain.height, mountain.seed),
        position: surfacePoint(mountain.u, mountain.v, 0, mountain.hemisphere),
        quaternion: surfaceQuaternion(mountain.u, mountain.v, mountain.hemisphere, mountain.yaw),
      })),
    [],
  )

  return (
    <>
      {mountains.map((mountain, index) => (
        <mesh
          key={index}
          geometry={mountain.geometry}
          material={facetedMaterial}
          position={mountain.position}
          quaternion={mountain.quaternion}
          castShadow
          receiveShadow
        />
      ))}
    </>
  )
}

/** 冰河：下面一层宽一点的雪岸，上面一层窄一点的冰面。 */
function Rivers() {
  const ribbons = useMemo(
    () =>
      RIVERS.flatMap((river) => [
        { geometry: createRibbonGeometry(river, 0.02, river.width + 1.8), material: bankMaterial },
        { geometry: createRibbonGeometry(river, 0.06), material: iceMaterial },
      ]),
    [],
  )

  return (
    <>
      {ribbons.map((ribbon, index) => (
        <mesh key={index} geometry={ribbon.geometry} material={ribbon.material} receiveShadow />
      ))}
    </>
  )
}

/** 冰湖。比河冰再高一点，河水流到湖边就「钻」进冰面下面。 */
function Lake() {
  const geometry = useMemo(() => createCapGeometry(LAKE.radius, 0.09), [])
  const position = useMemo(() => surfacePoint(LAKE.u, LAKE.v, 0, LAKE.hemisphere), [])
  const quaternion = useMemo(() => surfaceQuaternion(LAKE.u, LAKE.v, LAKE.hemisphere, 0), [])

  return (
    <mesh geometry={geometry} material={iceMaterial} position={position} quaternion={quaternion} receiveShadow />
  )
}

/** 小路。 */
function Paths() {
  const ribbons = useMemo(
    () => PATHS.map((path) => createRibbonGeometry(path, 0.03)),
    [],
  )

  return (
    <>
      {ribbons.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={pathMaterial} receiveShadow />
      ))}
    </>
  )
}

/** 石桥。 */
function Bridge() {
  const geometry = useMemo(() => createBridgeGeometry(7, 1), [])
  const position = useMemo(() => surfacePoint(BRIDGE.u, BRIDGE.v, 0, BRIDGE.hemisphere), [])
  const quaternion = useMemo(
    () => surfaceQuaternion(BRIDGE.u, BRIDGE.v, BRIDGE.hemisphere, BRIDGE.yaw),
    [],
  )

  return (
    <mesh
      geometry={geometry}
      material={facetedMaterial}
      position={position}
      quaternion={quaternion}
      castShadow
      receiveShadow
    />
  )
}

/** 邻舍、雪松、卧石、雪堆、雪斑：都是「同一个形体摆很多遍」。 */
function Scattered() {
  const house = useMemo(() => createHouseGeometry(), [])
  const pine = useMemo(() => createPineGeometry(), [])
  const rock = useMemo(() => createRockGeometry(), [])
  const drift = useMemo(() => createDriftGeometry(), [])
  const patch = useMemo(() => createCapGeometry(1, 0.05), [])

  return (
    <>
      <Instances geometry={house} material={facetedMaterial} matrices={useInstances(HOUSES)} />
      <Instances geometry={pine} material={facetedMaterial} matrices={useInstances(PINES)} />
      <Instances geometry={rock} material={facetedMaterial} matrices={useInstances(ROCKS)} />
      {/* 雪堆不投影：雪融化消失后，地上不能留下一圈莫名其妙的黑影子。 */}
      <Instances geometry={drift} material={smoothMaterial} matrices={useInstances(DRIFTS)} castShadow={false} />
      <Instances geometry={patch} material={patchMaterial} matrices={useInstances(SNOW_PATCHES)} castShadow={false} />
    </>
  )
}

/** 画一张「中间亮、边缘淡」的圆形贴图，用来做光晕和炊烟。 */
function createSoftTexture(inner: string, outer: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, inner)
  gradient.addColorStop(1, outer)
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

/** 灯笼：灯杆和灯身是实体，外面再罩一团暖色的光晕。 */
function Lanterns() {
  const geometry = useMemo(() => createLanternGeometry(), [])
  const matrices = useInstances(LANTERNS, -0.05)
  const glow = useMemo(
    () => createSoftTexture('rgba(255,206,140,0.85)', 'rgba(255,120,60,0)'),
    [],
  )
  const glowPositions = useMemo(
    () => LANTERNS.map((lantern) => surfacePoint(lantern.u, lantern.v, 1.95, lantern.hemisphere)),
    [],
  )

  return (
    <>
      <Instances geometry={geometry} material={facetedMaterial} matrices={matrices} />
      {glowPositions.map((position, index) => (
        <sprite key={index} position={position} scale={2.8}>
          <spriteMaterial
            map={glow}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}
    </>
  )
}

/** 炊烟：每户人家四团烟，贴着地面法线往上飘，越飘越大、越淡。 */
function Smoke() {
  const puffs = useMemo(
    () =>
      SMOKE_SOURCES.flatMap((source, sourceIndex) => {
        const base = surfacePoint(source.u, source.v, 0, source.hemisphere)
        const normal = surfaceNormal(source.u, source.v, source.hemisphere)
        return Array.from({ length: 4 }, (_, puffIndex) => ({
          base,
          normal,
          offset: puffIndex / 4,
          seed: sourceIndex * 7.3 + puffIndex * 1.9,
        }))
      }),
    [],
  )
  const texture = useMemo(
    () => createSoftTexture('rgba(255,255,255,0.5)', 'rgba(255,255,255,0)'),
    [],
  )
  const sprites = useRef<(THREE.Sprite | null)[]>([])

  useFrame(({ clock }) => {
    const time = clock.getElapsedTime()
    puffs.forEach((puff, index) => {
      const sprite = sprites.current[index]
      if (!sprite) return
      // phase 从 0 到 1 循环：一团烟从屋顶飘到最高处，然后回到屋顶重新开始。
      const phase = (time * 0.085 + puff.offset) % 1
      sprite.position
        .copy(puff.base)
        .addScaledVector(puff.normal, 3.4 + phase * 6)
      sprite.position.x += Math.sin(time * 0.6 + puff.seed) * 0.35 * phase
      sprite.scale.setScalar(1.1 + phase * 2.6)
      ;(sprite.material as THREE.SpriteMaterial).opacity = (1 - phase) * 0.55
    })
  })

  return (
    <>
      {puffs.map((_, index) => (
        <sprite
          key={index}
          ref={(sprite) => {
            sprites.current[index] = sprite
          }}
        >
          <spriteMaterial map={texture} transparent depthWrite={false} opacity={0} />
        </sprite>
      ))}
    </>
  )
}

/** 院外场景的全部内容。 */
export function Exterior() {
  const day = useTimelineStore((state) => state.day)

  // 雪斑和雪堆跟着积雪量走：数九头几天还没下雪，地上不该有白点；
  // 雪越积越厚，它们才慢慢浮现出来。
  useLayoutEffect(() => {
    const amount = THREE.MathUtils.clamp(groundSnowAmountAt(day) * 1.25, 0, 1)
    for (const material of [patchMaterial, smoothMaterial]) {
      material.transparent = true
      material.opacity = amount
      material.visible = amount > 0.02
    }
  }, [day])

  return (
    <group>
      <Rivers />
      <Lake />
      <Paths />
      <Mountains />
      <Bridge />
      <Scattered />
      <Lanterns />
      <Smoke />
    </group>
  )
}
