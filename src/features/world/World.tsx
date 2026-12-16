import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  PETAL_LITTER_BOUNDS,
  PLUM_PLACEMENT,
  SNOW_COUNT,
  SNOW_VOLUME,
  planetSurfaceY,
} from '../../app/sceneConfig'
import { inspecting } from '../../app/viewMode'
import { COLLISION_MODEL_URL, createCollisionBVH } from '../character/collision'
import { Player } from '../character/Player'
import { LeafFall } from '../story/LeafFall'
import { StoryCamera } from '../story/StoryCamera'
import { useStoryStore } from '../story/storyStore'
import { seasonAt, useTimelineStore } from '../timeline/timelineStore'
import { WeatherSystem } from '../weather/WeatherSystem'
import { groundSurfaceHeightAt } from '../weather/snowProfile'
import { Planet } from './Planet'
import { Siheyuan } from './Siheyuan'
import { PlumTree } from './plum/PlumTree'
import { tree } from './plum/treeModel'

/** 四幕的纸色：天、雾、留白共用一个颜色。 */
const PAPER = '#efe8da'

/**
 * 天空与灯光：颜色和亮度跟着「数九第几天」走。
 * 这就是从梅花树代码里移植过来的时间系统：拖动时间轴，天色、地面色、雪量都会跟着变。
 */
function SeasonLighting() {
  const day = useTimelineStore((state) => state.day)
  const season = seasonAt(day)
  const stage = useStoryStore((state) => state.stage)
  const sun = useRef<THREE.DirectionalLight>(null)

  // seasonAt 返回的是「上一关键帧」和「下一关键帧」，mix 是这一天在两者之间的位置（0~1）。
  // 用 mix 把两个关键帧的颜色按比例混起来，颜色就能逐日平滑变化。
  const sky = useMemo(
    () => new THREE.Color(season.from.sky).lerp(new THREE.Color(season.to.sky), season.mix),
    [season],
  )
  const lightColor = useMemo(
    () => new THREE.Color(season.from.light).lerp(new THREE.Color(season.to.light), season.mix),
    [season],
  )
  const intensity = season.from.intensity + (season.to.intensity - season.from.intensity) * season.mix

  // 开卷页的相机在太空，雾要推远，否则整颗星球会被雾吞掉。
  const cinematic = stage === 'opening'

  // 开卷页里场景本身不动，只有镜头在绕：阴影画一次就够，不必每帧重画那张 4096 的贴图，
  // 遮罩转场那两秒也就不容易掉帧。漫游时人物在走，阴影要跟着走。
  useEffect(() => {
    const shadow = sun.current?.shadow
    if (!shadow) return
    shadow.autoUpdate = !cinematic
    shadow.needsUpdate = true
  }, [cinematic])

  return (
    <>
      {/* 背景色：整个画面的底色。 */}
      <color attach="background" args={[sky]} />

      {/* 雾：远处的东西逐渐融进背景色，空间会有远近感。 */}
      <fog attach="fog" args={[sky, cinematic ? 420 : 130, cinematic ? 1200 : 340]} />

      {/* 半球光：模拟「天空从上往下照、地面从下往上反」的整体环境光。 */}
      <hemisphereLight args={['#eef3f5', '#8a8478', 1.1]} />

      {/* 主光（平行光）：相当于太阳，负责投影。 */}
      <directionalLight
        ref={sun}
        position={[42, 78, 30]}
        color={lightColor}
        intensity={intensity}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={52}
        shadow-camera-bottom={-52}
        shadow-camera-near={1}
        shadow-camera-far={220}
        shadow-normalBias={0.05}
      />

      {/* 补光：从另一侧打来的弱光，让背光面不至于一片死黑。 */}
      <directionalLight position={[-34, 22, -40]} color="#c8d9e5" intensity={0.45} />
    </>
  )
}

/**
 * 梅花树和它的落雪、落花。
 *
 * 梅花树组件内部用的是「树自己的坐标」（树根在原点）。
 * 但落雪和落花要知道花在世界的哪个位置，所以这里把每朵花的位置换算成世界坐标再传进去。
 */
function CourtyardPlum() {
  const worldBlossoms = useMemo(() => {
    const offset = new THREE.Vector3(...PLUM_PLACEMENT.position)
    return tree.blossoms.map((blossom) => ({
      ...blossom,
      anchor: blossom.anchor.clone().multiplyScalar(PLUM_PLACEMENT.scale).add(offset),
      point: blossom.point.clone().multiplyScalar(PLUM_PLACEMENT.scale).add(offset),
    }))
  }, [])

  // 庭院地面在世界里有多高？地面是弯的，所以要看雪花落在哪个 (x, z) 上：
  // 先算出星球表面在那里有多高，再加上当天的积雪厚度。
  return (
    <>
      <group position={PLUM_PLACEMENT.position} scale={PLUM_PLACEMENT.scale}>
        <PlumTree />
      </group>

      <WeatherSystem
        blossoms={worldBlossoms}
        snowCount={SNOW_COUNT}
        volume={SNOW_VOLUME}
        litterBounds={PETAL_LITTER_BOUNDS}
        // 雪花落到这个高度就回到顶部重新飘：星球表面 + 当天的积雪厚度。
        surfaceHeightAt={(x, z, day) => planetSurfaceY(x, z) + groundSurfaceHeightAt(day)}
      />
    </>
  )
}

/**
 * 远处漂移的墨点：开卷页的「移动背景」（对应信使开场的星点漂移）。
 * 点撒在星球外的球壳上，整组缓慢旋转；进入四幕或漫游后完全消失。
 */
function Motes() {
  const group = useRef<THREE.Group>(null)
  const material = useRef<THREE.PointsMaterial>(null)

  const geometry = useMemo(() => {
    const count = 320
    const positions = new Float32Array(count * 3)
    // 确定性伪随机：多次渲染结果一致，墨点布局不会跳。
    const rand = (seed: number) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
      return x - Math.floor(x)
    }
    for (let i = 0; i < count; i++) {
      const radius = 90 + rand(i * 3 + 1) * 150
      const theta = rand(i * 3 + 2) * Math.PI * 2
      const phi = Math.acos(2 * rand(i * 3 + 3) - 1)
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = radius * Math.cos(phi)
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta)
    }
    const result = new THREE.BufferGeometry()
    result.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return result
  }, [])

  // 柔边圆点贴图：硬方块点会像坏像素，径向渐隐才像墨点。
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
    return new THREE.CanvasTexture(canvas)
  }, [])

  useFrame((_, delta) => {
    group.current!.rotation.y += delta * 0.01
    const target = useStoryStore.getState().stage === 'opening' ? 0.5 : 0
    const mat = material.current!
    mat.opacity += (target - mat.opacity) * Math.min(1, delta * 2)
    mat.visible = mat.opacity > 0.02
  })

  return (
    <group ref={group}>
      <points geometry={geometry}>
        <pointsMaterial
          ref={material}
          map={texture}
          color="#8fa0a4"
          size={2.6}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
        />
      </points>
    </group>
  )
}

/**
 * 整个三维世界：灯光 + 星球 + 四合院 + 院外场景 + 梅花树与天气 + 人物 + 跟随相机。
 */
export function World() {
  // 碰撞世界：加载简化版四合院，和星球、梅树树干、院外景物合并成一个「碰不得」的整体。
  // useMemo 保证只要模型没变，碰撞世界只建一次。
  const gltf = useGLTF(COLLISION_MODEL_URL)
  const bvh = useMemo(() => createCollisionBVH(gltf.scene), [gltf])
  const stage = useStoryStore((state) => state.stage)
  const setLoaded = useStoryStore((state) => state.setLoaded)

  // 能挂载就说明模型加载完了：通知叙事层，把开卷页放出来。
  useEffect(() => {
    setLoaded()
  }, [setLoaded])

  // 四幕是另一个「网站」：东方版画的平涂世界——纸色的天与雾、淡彩的院落、墨色的枯枝、枯金的落叶。
  // 不要星球远景，不要天气和时间，也不要人物。
  const print = stage === 'acts'

  return (
    <>
      {print ? (
        <>
          <color attach="background" args={[PAPER]} />
          <fog attach="fog" args={[PAPER, 18, 80]} />
          {/* 一层天光加一层斜光：院落有形，但颜色很浅，像淡彩。 */}
          <hemisphereLight args={['#fffaf0', '#b8ad9b', 1.25]} />
          <directionalLight position={[30, 60, 24]} color="#fff3dc" intensity={1.1} />
          <Planet print />
          <Siheyuan print />
          <group position={PLUM_PLACEMENT.position} scale={PLUM_PLACEMENT.scale}>
            <PlumTree skeletonOnly print />
          </group>
          <LeafFall />
        </>
      ) : (
        <>
          <SeasonLighting />
          <Motes />
          <Planet />
          <Siheyuan />
          <CourtyardPlum />
          <Player bvh={bvh} />
        </>
      )}
      {/* 相机要排在人物后面：这样每帧先算人物的位置，相机再跟过去。
          带 ?view= 参数时不画跟随相机，改由 App 里的固定机位接管。 */}
      {inspecting ? null : <StoryCamera bvh={bvh} />}
    </>
  )
}

useGLTF.preload(COLLISION_MODEL_URL)
