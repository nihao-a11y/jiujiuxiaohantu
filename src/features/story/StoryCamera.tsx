import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { FollowCamera } from '../character/FollowCamera'
import { useStoryStore } from './storyStore'
import { WindCamera } from './WindCamera'

/**
 * 开卷页相机：退到太空外缓绕星球。
 */
const OPENING_DISTANCE = 340
const UP = new THREE.Vector3(0, 1, 0)

function OpeningCamera() {
  const direction = useMemo(() => new THREE.Vector3(116, 131, 178).normalize(), [])
  const position = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera, clock }) => {
    position
      .copy(direction)
      .multiplyScalar(OPENING_DISTANCE)
      .applyAxisAngle(UP, clock.getElapsedTime() * 0.05)
    camera.position.copy(position)
    camera.up.copy(UP)
    camera.lookAt(0, 0, 0)
  })

  return null
}

/** 按叙事阶段切换相机：开卷页缓绕、第一幕仰视、游玩跟随。 */
export function StoryCamera({ bvh }: { bvh: MeshBVH }) {
  const stage = useStoryStore((state) => state.stage)

  if (stage === 'opening') return <OpeningCamera />
  if (stage === 'acts') return <WindCamera />
  if (stage === 'roam') return <FollowCamera bvh={bvh} />
  return null
}
