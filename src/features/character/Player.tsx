import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { PLAYER_START } from '../../app/sceneConfig'
import { planetUpAt } from '../world/Planet'
import { pushOutCapsule } from './collision'
import { playerState } from './playerState'
import { useKeyboard } from './useKeyboard'

/** 人物尺寸（米）。长方体：宽 0.5、高 1.7、厚 0.35。 */
const WIDTH = 0.5
const HEIGHT = 1.7
const DEPTH = 0.35
/** 碰撞用的胶囊体半径。 */
const RADIUS = 0.35
/** 行走速度（米/秒）。 */
const SPEED = 5.5
/** 重力加速度（米/秒²）。 */
const GRAVITY = 24

/**
 * 人物：一个长方体，会走、会转向、不会穿墙。
 *
 * 每一帧（useFrame）做四件事：
 *   1. 读键盘，算出这一步要往哪走；
 *   2. 加重力，让人物往下掉；
 *   3. 用胶囊体做碰撞检测，把人物从墙和地面里推出来；
 *   4. 把结果写到共享状态里，相机跟着读。
 *
 * bvh 是整个场景的碰撞世界（四合院 + 星球 + 梅树树干），由 World 加载后传进来，
 * 这样人物和相机可以共用同一份。
 */
export function Player({ bvh }: { bvh: MeshBVH }) {
  const group = useRef<THREE.Group>(null)
  const keys = useKeyboard()

  // 人物自己的状态：脚底位置、面朝方向、竖直方向的速度、是否站在地上。
  const position = useMemo(() => new THREE.Vector3(...PLAYER_START), [])
  const facing = useMemo(() => new THREE.Vector3(0, 0, -1), [])
  const radialVelocity = useRef(0)
  const onGround = useRef(false)

  // 下面这些都是每帧反复用的临时对象，提前建好、反复复用，避免每帧新建对象。
  const segment = useMemo(() => new THREE.Line3(), [])
  const resolved = useMemo(() => new THREE.Vector3(), [])
  const push = useMemo(() => new THREE.Vector3(), [])
  const move = useMemo(() => new THREE.Vector3(), [])
  const right = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  const basis = useMemo(() => new THREE.Matrix4(), [])

  useFrame((_, delta) => {
    // delta 是距离上一帧过了多少秒。切到别的标签页再回来时 delta 会很大，
    // 所以限制在 0.05 秒以内，避免人物一步跨出很远。
    const step = Math.min(delta, 0.05)
    const up = playerState.up
    const cameraForward = playerState.cameraForward

    // 「上」的方向：垂直于人物脚下的地面。站在平台上时它就是 (0,1,0)，
    // 和四合院一致；走到星球侧面时它会跟着球面歪过来——这样重力始终把人物按在地面上。
    planetUpAt(position, up)

    // 相机朝向要贴着地面：去掉它在「上」方向上的分量，剩下的就是水平朝向。
    cameraForward.addScaledVector(up, -cameraForward.dot(up)).normalize()

    // 右手方向 = 朝向 × 上。
    right.crossVectors(cameraForward, up)

    // 键盘 → 这一步的移动方向（相对相机朝向，所以「前」永远是屏幕里远离相机的方向）。
    const state = keys.current
    move.set(0, 0, 0)
    if (state.forward) move.add(cameraForward)
    if (state.backward) move.sub(cameraForward)
    if (state.right) move.add(right)
    if (state.left) move.sub(right)
    if (move.lengthSq() > 0) {
      move.normalize()
      // 人物面朝的方向慢慢转向移动方向（lerp 是线性插值，1 - exp(...) 让转向有缓动感）。
      facing.lerp(move, 1 - Math.exp(-14 * step))
    }
    // 面朝方向同样要贴着地面。
    facing.addScaledVector(up, -facing.dot(up)).normalize()

    // 重力：不在地面上就往下掉。速度是累加的，所以越掉越快。
    if (!onGround.current) radialVelocity.current -= GRAVITY * step

    // 移动：水平方向按键盘走，竖直方向按重力走。
    position.addScaledVector(move, SPEED * step)
    position.addScaledVector(up, radialVelocity.current * step)

    // 碰撞：胶囊体是「从脚底上方 RADIUS 到头顶下方 RADIUS」的一条线段。
    segment.start.copy(position).addScaledVector(up, RADIUS)
    segment.end.copy(position).addScaledVector(up, HEIGHT - RADIUS)
    pushOutCapsule(bvh, segment, RADIUS)

    // 线段被推出来多少，人物就跟着挪多少。
    resolved.copy(segment.start).addScaledVector(up, -RADIUS)
    push.copy(resolved).sub(position)

    // 被往上推了，说明脚下有地面。
    onGround.current = push.dot(up) > Math.abs(step * radialVelocity.current * 0.25)
    position.copy(resolved)
    if (onGround.current) radialVelocity.current = 0

    // 写回共享状态，相机要用。
    playerState.position.copy(position)

    // 让长方体站在脚底位置上，并且头顶朝「上」、正面朝移动方向。
    if (group.current) {
      side.crossVectors(up, facing)
      basis.makeBasis(side, up, facing)
      group.current.position.copy(position)
      group.current.quaternion.setFromRotationMatrix(basis)
    }
  })

  return (
    <group ref={group}>
      {/* 几何体的中心在正中，所以往上抬半个身高，让 group 的原点落在脚底。 */}
      <mesh position={[0, HEIGHT / 2, 0]} castShadow>
        <boxGeometry args={[WIDTH, HEIGHT, DEPTH]} />
        <meshStandardMaterial color="#b84a3a" roughness={0.8} />
      </mesh>
    </group>
  )
}
