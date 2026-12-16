import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { planetNormal, planetPoint } from '../../app/sceneConfig'
import { wind } from './windState'

/**
 * 第一幕《起风》的相机：站在庭院里，正对正房，镜头向上仰。
 *
 * 机位在树的左后方、离地两米，镜头朝正房的屋脊仰起：正房的屋檐和门洞压在画面下方，
 * 梅树落在画面右侧，看不到树根——观众只知道「边上有一棵树，枝上挂着最后几片叶子」。
 * 左上角留一片空白给竖排的提示词（像画上的题款）。
 * 风越大镜头晃得越明显；风向每帧写进风况：和遮罩转场同一个角度，从右上刮向左下。
 */
export function WindCamera() {
  const position = useMemo(() => new THREE.Vector3(...planetPoint(-3.6, 5.2, 2.0)), [])
  const look = useMemo(() => new THREE.Vector3(...planetPoint(-0.6, -6, 6.6)), [])
  const up = useMemo(() => new THREE.Vector3(...planetNormal(-3.6, 5.2)), [])
  const right = useMemo(() => new THREE.Vector3(), [])
  const screenUp = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera, clock }) => {
    const t = clock.getElapsedTime()
    const w = wind.strength
    const shake = 0.04 + 0.22 * w
    camera.position.copy(position)
    camera.up.copy(up)
    camera.lookAt(
      look.x + Math.sin(t * 2.3) * shake,
      look.y + Math.sin(t * 3.1 + 1) * shake * 0.8,
      look.z + Math.cos(t * 2.7) * shake,
    )
    camera.rotateZ(Math.sin(t * 1.7) * 0.03 * (0.3 + w))
    camera.updateMatrixWorld()
    // 画面里的「左」加「下」：风从右上刮向左下。
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    screenUp.setFromMatrixColumn(camera.matrixWorld, 1)
    wind.direction.copy(right).negate().add(screenUp.negate()).normalize()
  })

  return null
}
