import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { playerState } from './playerState'

/** 俯仰角范围（弧度）：0 是贴着地面平视，1.45 接近从正上方往下看。 */
const MIN_PITCH = 0.08
const MAX_PITCH = 1.45
/** 相机和人物的距离范围（米）。 */
const MIN_DISTANCE = 4
const MAX_DISTANCE = 40
/** 相机离障碍物留出的空隙（米），否则画面边缘会看到墙的内部。 */
const WALL_GAP = 0.35
/**
 * 相机被墙挡住时，最多能贴到离人多近（米）。
 * 0.35 是人物碰撞体的半径：墙最近也只能离人物中心这么远，相机停在这里就不会钻进墙里。
 * 贴到这么近时，人物会被镜头的「近裁剪面」切掉，画面看起来像第一人称视角。
 */
const MIN_CAMERA_CLEARANCE = 0.35

/**
 * 跟随人物的第三人称相机。
 *
 * 鼠标左键拖动：绕着人物转（左右是水平转，上下是俯仰）。
 * 滚轮：拉近或拉远。
 * 相机始终用人物所在位置的「上」方向，这样人物走到星球侧面时画面也不会歪。
 * 相机和人物之间有墙、屋顶时，相机自动往前收，不会钻进建筑里。
 */
export function FollowCamera({ bvh }: { bvh: MeshBVH }) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)

  const pitch = useRef(0.5)
  const distance = useRef(9)
  /** 相机此刻实际离人物多远。被墙挡住时会小于 distance。 */
  const currentDistance = useRef(9)
  const target = useMemo(() => new THREE.Vector3(), [])
  const direction = useMemo(() => new THREE.Vector3(), [])
  const ray = useMemo(() => new THREE.Ray(), [])

  // 挂载时从相机当前所在位置「接手」：序幕镜头推到哪里，就从哪里继续跟，
  // 中途跳过序幕时画面也不会跳一下。
  useEffect(() => {
    const { position, up, cameraForward } = playerState
    target.copy(position).addScaledVector(up, 1.4)
    direction.copy(camera.position).sub(target)
    const span = direction.length()
    direction.normalize()
    pitch.current = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(direction.dot(up), -1, 1)),
      MIN_PITCH,
      MAX_PITCH,
    )
    distance.current = THREE.MathUtils.clamp(span, MIN_DISTANCE, MAX_DISTANCE)
    currentDistance.current = distance.current
    // 水平方向上「从相机指向人物」就是人物该面对的方向。
    direction.multiplyScalar(-1).addScaledVector(up, direction.dot(up))
    if (direction.lengthSq() > 1e-4) cameraForward.copy(direction.normalize())
    // camera / target / direction 在整个生命周期里都是同一个对象，
    // 所以这份依赖实际上等价于「只在挂载时执行一次」。
  }, [camera, target, direction])

  // 鼠标事件要绑在画布上；useEffect 里绑定、返回时解绑。
  useEffect(() => {
    const element = gl.domElement
    let dragging = false

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      dragging = true
      // 捕获指针：拖出画布范围也能继续收到移动事件。
      element.setPointerCapture(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return
      // 左右拖动：让相机朝向绕「上」方向转。
      playerState.cameraForward.applyAxisAngle(playerState.up, -event.movementX * 0.005)
      // 上下拖动：改变俯仰角，并限制在允许范围内。
      pitch.current = THREE.MathUtils.clamp(
        pitch.current + event.movementY * 0.004,
        MIN_PITCH,
        MAX_PITCH,
      )
    }

    const onPointerUp = (event: PointerEvent) => {
      dragging = false
      element.releasePointerCapture(event.pointerId)
    }

    const onWheel = (event: WheelEvent) => {
      // 阻止浏览器默认的滚动页面。
      event.preventDefault()
      distance.current = THREE.MathUtils.clamp(
        distance.current * (1 + event.deltaY * 0.001),
        MIN_DISTANCE,
        MAX_DISTANCE,
      )
    }

    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerUp)
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerUp)
      element.removeEventListener('wheel', onWheel)
    }
  }, [gl])

  useFrame((_, delta) => {
    const { position, up, cameraForward } = playerState

    // 相机盯着人物胸口的位置（脚底往上 1.4 米）。
    target.copy(position).addScaledVector(up, 1.4)

    // 从人物指向相机的方向：向后（水平朝向的反方向）并向上抬高。
    // 用三角函数把「俯仰角」换算成水平分量和竖直分量。
    direction
      .copy(cameraForward)
      .multiplyScalar(-Math.cos(pitch.current))
      .addScaledVector(up, Math.sin(pitch.current))

    // 相机不能钻进建筑里：从胸口朝相机方向打一条射线，
    // 碰到墙或屋顶就停在障碍物前面一点点的位置。DoubleSide 表示墙的正反面都算。
    ray.origin.copy(target)
    ray.direction.copy(direction)
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, distance.current)
    const allowed = hit
      ? Math.max(hit.distance - WALL_GAP, MIN_CAMERA_CLEARANCE)
      : distance.current

    // 被挡住时要立刻收近（否则相机会穿墙）；障碍物消失后慢慢拉远，镜头不会突然弹开。
    currentDistance.current =
      allowed < currentDistance.current
        ? allowed
        : THREE.MathUtils.damp(currentDistance.current, allowed, 6, Math.min(delta, 0.05))

    camera.position.copy(target).addScaledVector(direction, currentDistance.current)

    // 告诉相机「哪边是上」，再看过去。
    camera.up.copy(up)
    camera.lookAt(target)
  })

  // 这个组件只负责改相机，不画任何东西，所以返回 null。
  return null
}
