import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PLUM_PLACEMENT, planetSurfaceY } from '../../app/sceneConfig'
import { random, tree } from '../world/plum/treeModel'
import { useStoryStore } from './storyStore'
import { wind } from './windState'

/**
 * 第一幕《起风》的落叶：全部用代码驱动。
 *
 * 每片叶子有四种状态：
 *   挂在枝上 → 被风扯下 → 贴地/落地 → 被吹出画面（清场）
 * 叶子长在梅花树最细的枝梢上（树模型里的花苞锚点）：叶柄一端贴着枝条，叶尖朝外略垂，
 * 所以仰望时是「枝上挂着枯叶」，而不是悬在半空的一团。
 * 风力来自两处：空气里本来就有的微风，以及用户顺风横扫攒下的阵风（见下面的指针监听）。
 */
/** 只在六成的花苞锚点上挂叶：树冠疏朗，才看得出枝条。 */
const LEAF_SHARE = 0.6
const ANCHORS = tree.blossoms.filter((_, index) => random(index * 17 + 12) < LEAF_SHARE)
const COUNT = ANCHORS.length
/** 每隔几片有一片会朝镜头飞：飞到镜头跟前，贴着画面掠过，像被风打在镜头上。 */
const LENS_EVERY = 48
const ATTACHED = 0
const FREE = 1
const RESTING = 2
const GONE = 3

/** 枯金、焦糖褐、浅金、深褐：版画套色只用这几种平涂色。 */
const LEAF_COLORS = ['#b98a3a', '#8c5a2b', '#c8a04c', '#6e4a26']

interface Leaves {
  home: Float32Array
  position: Float32Array
  velocity: Float32Array
  state: Uint8Array
  threshold: Float32Array
  phase: Float32Array
  size: Float32Array
  angle: Float32Array
  rest: Float32Array
  tint: Uint8Array
  orientation: Float32Array
  lens: Uint8Array
}

function createLeaves(): Leaves {
  const home = new Float32Array(COUNT * 3)
  const position = new Float32Array(COUNT * 3)
  const velocity = new Float32Array(COUNT * 3)
  const state = new Uint8Array(COUNT)
  const threshold = new Float32Array(COUNT)
  const phase = new Float32Array(COUNT)
  const size = new Float32Array(COUNT)
  const angle = new Float32Array(COUNT)
  const rest = new Float32Array(COUNT)
  const tint = new Uint8Array(COUNT)
  const orientation = new Float32Array(COUNT * 4)
  const lens = new Uint8Array(COUNT)
  const origin = PLUM_PLACEMENT.position
  const scale = PLUM_PLACEMENT.scale
  const up = new THREE.Vector3(0, 1, 0)
  const direction = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const twist = new THREE.Quaternion()

  ANCHORS.forEach((blossom, i) => {
    const seed = i * 17 + 3
    const i3 = i * 3
    const i4 = i * 4
    size[i] = 0.1 + random(seed + 5) * 0.07
    // 叶柄一端贴着枝条（锚点在枝条中线上），叶尖朝外、略垂。
    direction.copy(blossom.normal).multiplyScalar(0.7)
    direction.x += (random(seed) - 0.5) * 0.5
    direction.y += (random(seed + 1) - 0.5) * 0.5 - 0.45
    direction.z += (random(seed + 2) - 0.5) * 0.5
    direction.normalize()
    quaternion.setFromUnitVectors(up, direction)
    twist.setFromAxisAngle(up, random(seed + 7) * Math.PI * 2)
    quaternion.multiply(twist)
    orientation[i4] = quaternion.x
    orientation[i4 + 1] = quaternion.y
    orientation[i4 + 2] = quaternion.z
    orientation[i4 + 3] = quaternion.w
    // 叶形以中心为原点，所以叶片中心要沿叶尖方向退半个叶长，叶柄才正好落在枝上。
    home[i3] = origin[0] + (blossom.anchor.x + direction.x * size[i] * 0.5) * scale
    home[i3 + 1] = origin[1] + (blossom.anchor.y + direction.y * size[i] * 0.5) * scale
    home[i3 + 2] = origin[2] + (blossom.anchor.z + direction.z * size[i] * 0.5) * scale
    // 约 3% 的叶子是「零星飘落」的那几片：开场就在空中打旋，暗示风向。
    const drifter = random(seed + 3) < 0.03
    threshold[i] = drifter ? 0 : 0.05 + random(seed + 3) * 0.93
    state[i] = drifter ? FREE : ATTACHED
    position[i3] = home[i3]
    position[i3 + 1] = home[i3 + 1]
    position[i3 + 2] = home[i3 + 2]
    phase[i] = random(seed + 4) * Math.PI * 2
    tint[i] = Math.floor(random(seed + 6) * LEAF_COLORS.length)
    lens[i] = i % LENS_EVERY === 7 ? 1 : 0
  })
  return { home, position, velocity, state, threshold, phase, size, angle, rest, tint, orientation, lens }
}

// 叶子的状态每帧都在改，所以整份数据只建一份、放在组件外面（和风况一样），不进 React 的记忆。
const leaves = createLeaves()

export function LeafFall() {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const lastGale = useRef(-1)

  // 叶形：两头尖的椭圆片，尺寸由每片叶子的 size 决定。
  const geometry = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, -0.5)
    shape.quadraticCurveTo(0.36, -0.08, 0, 0.5)
    shape.quadraticCurveTo(-0.36, -0.08, 0, -0.5)
    return new THREE.ShapeGeometry(shape, 5)
  }, [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const color = useMemo(() => new THREE.Color(), [])
  const flutterEuler = useMemo(() => new THREE.Euler(), [])
  const flutterQuaternion = useMemo(() => new THREE.Quaternion(), [])

  useEffect(() => {
    const instances = mesh.current
    if (!instances) return
    for (let i = 0; i < COUNT; i++) instances.setColorAt(i, color.set(LEAF_COLORS[leaves.tint[i]]))
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true
  }, [color])

  // 输入：按住向左横扫攒风；键盘按住空格等同持续刮风。
  useEffect(() => {
    let dragging = false
    let lastX = 0
    const onDown = (event: PointerEvent) => {
      dragging = true
      lastX = event.clientX
    }
    const onMove = (event: PointerEvent) => {
      if (!dragging) return
      const dx = event.clientX - lastX
      lastX = event.clientX
      if (dx < 0) wind.gust = Math.min(0.95, wind.gust + (-dx / window.innerWidth) * 2.6)
    }
    const onUp = () => {
      dragging = false
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === ' ') wind.gust = Math.max(wind.gust, 0.7)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05)
    wind.time += dt
    wind.gust *= Math.exp(-1.1 * dt)
    // 微风：两层不同频率的正弦，凑出不规则的呼吸感。
    const breeze = 0.06 + 0.035 * Math.sin(wind.time * 0.9) + 0.025 * Math.sin(wind.time * 2.3 + 1.3)
    wind.strength = Math.min(1, breeze + wind.gust)
    // 清场进度只靠「超出微风的那部分风力」累积，所以必须持续扫，风停它就停。
    if (wind.gale < 1) {
      wind.gale = Math.min(1, wind.gale + Math.max(0, wind.strength - 0.14) * 0.36 * dt)
    }

    const quantized = Math.round(wind.gale * 40) / 40
    if (quantized !== lastGale.current) {
      lastGale.current = quantized
      useStoryStore.getState().setGale(quantized)
    }

    const { home, position, velocity, state, threshold, phase, size, angle, rest, orientation, lens } = leaves
    const w = wind.strength
    const dir = wind.direction
    const speed = 3 + 22 * w
    // 风的「向下」分量：风小的时候叶子还是慢慢落，风大了才跟着风斜着走。
    const lift = Math.min(1, w * 1.6)
    const t = wind.time
    const instances = mesh.current
    if (!instances) return

    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3

      if (state[i] === ATTACHED) {
        if (wind.gale >= 1 || wind.gale > threshold[i]) {
          // 扯下：初速度顺着风，带一点随机，免得整齐划一。
          state[i] = FREE
          velocity[i3] = dir.x * speed * 0.4 + (random(i * 31 + 7) - 0.5) * 2
          velocity[i3 + 1] = 0.6 + random(i * 31 + 8) * 1.6
          velocity[i3 + 2] = dir.z * speed * 0.4 + (random(i * 31 + 9) - 0.5) * 2
        } else {
          // 挂在枝上：以叶柄为轴，风越大抖得越厉害。
          const flutter = Math.sin(t * (3 + phase[i]) + phase[i]) * (0.12 + 0.9 * w)
          dummy.position.set(home[i3], home[i3 + 1], home[i3 + 2])
          dummy.quaternion.set(orientation[i * 4], orientation[i * 4 + 1], orientation[i * 4 + 2], orientation[i * 4 + 3])
          dummy.quaternion.multiply(flutterQuaternion.setFromEuler(flutterEuler.set(flutter, flutter * 0.6, flutter * 0.4)))
          dummy.scale.setScalar(size[i])
          dummy.updateMatrix()
          instances.setMatrixAt(i, dummy.matrix)
          continue
        }
      }

      if (state[i] === GONE) {
        dummy.position.set(0, -999, 0)
        dummy.scale.setScalar(0)
        dummy.updateMatrix()
        instances.setMatrixAt(i, dummy.matrix)
        continue
      }

      let x = position[i3]
      let y = position[i3 + 1]
      let z = position[i3 + 2]
      let vx = velocity[i3]
      let vy = velocity[i3 + 1]
      let vz = velocity[i3 + 2]

      if (state[i] === FREE) {
        const pull = (0.9 + 2.6 * w) * dt
        if (lens[i] === 1) {
          // 朝镜头飞的那几片：瞄准镜头左下方一点（风刮过去的方向），
          // 贴到镜头跟前就交给风，从画面左下掠出去——不直直撞进镜头，否则会穿过近裁面突然消失。
          const cx = camera.position.x - x
          const cy = camera.position.y - y
          const cz = camera.position.z - z
          if (Math.hypot(cx, cy, cz) < 0.45) {
            lens[i] = 0
          } else {
            const ax = cx + dir.x * 0.3
            const ay = cy + dir.y * 0.3
            const az = cz + dir.z * 0.3
            const aim = (speed * 1.1) / Math.hypot(ax, ay, az)
            vx += (ax * aim - vx) * pull * 1.8
            vy += (ay * aim - vy) * pull * 1.8
            vz += (az * aim - vz) * pull * 1.8
          }
        }
        if (lens[i] === 0) {
          // 叶子被风拖着走：速度向风速靠拢，所以是斜着刮向画面左下；风越大，落得越慢。
          vx += (dir.x * speed - vx) * pull
          vy += (dir.y * speed * lift - vy) * pull
          vz += (dir.z * speed - vz) * pull
          vy -= 1.5 * (1 - 0.7 * w) * dt
        }
        // 乱流：每片叶子按自己的相位乱晃，整体才不呆板。
        const swirl = (0.7 + 3.2 * w) * dt
        vx += Math.sin(t * 3.1 + phase[i]) * swirl
        vy += Math.sin(t * 2.3 + phase[i] * 1.7) * swirl * 0.8
        vz += Math.cos(t * 2.7 + phase[i] * 0.9) * swirl
        x += vx * dt
        y += vy * dt
        z += vz * dt

        const ground = planetSurfaceY(x, z) + 0.03
        if (y <= ground) {
          y = ground
          if (w > 0.3) {
            // 风够大就贴地掠起，不落地。
            vy = 0.4 + random(i + Math.floor(t * 10)) * 1.2
          } else {
            state[i] = RESTING
            rest[i] = 0
            vx = vy = vz = 0
          }
        }
        // 被吹出这一带就算清场。
        if (x * x + z * z > 85 * 85) state[i] = GONE
        angle[i] += (2 + 9 * w) * dt
      } else {
        rest[i] += dt
        if (w > 0.38 || wind.gale >= 1) {
          // 地面上的残叶被重新卷起。
          state[i] = FREE
          vx = dir.x * speed * 0.3
          vy = 0.8 + random(i + Math.floor(t * 10)) * 1.8
          vz = dir.z * speed * 0.3
        } else if (threshold[i] === 0 && rest[i] > 4 && wind.gale < 0.15) {
          // 开场那几片零星落叶：躺一会儿回到枝头，再飘下来。
          state[i] = FREE
          x = home[i3]
          y = home[i3 + 1]
          z = home[i3 + 2]
          vx = vy = vz = 0
        }
      }

      position[i3] = x
      position[i3 + 1] = y
      position[i3 + 2] = z
      velocity[i3] = vx
      velocity[i3 + 1] = vy
      velocity[i3 + 2] = vz

      dummy.position.set(x, y, z)
      if (state[i] === RESTING) {
        dummy.rotation.set(-Math.PI / 2, 0, phase[i])
      } else {
        const spin = angle[i]
        dummy.rotation.set(phase[i] + spin, phase[i] * 1.7 + spin * 0.6, phase[i] + spin * 0.8)
      }
      dummy.scale.setScalar(state[i] === GONE ? 0 : size[i])
      dummy.updateMatrix()
      instances.setMatrixAt(i, dummy.matrix)
    }
    instances.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, COUNT]} frustumCulled={false} raycast={() => null}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </instancedMesh>
  )
}
