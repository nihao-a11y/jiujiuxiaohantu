import * as THREE from 'three'

/**
 * 人物和相机共用的「当前状态」。
 *
 * 人物组件每帧更新 position 和 up，相机组件每帧读取它们。
 * 两边都要用，所以放在一个独立的模块里，用普通对象而不是 React 状态——
 * 每帧都变的数据放进 React 状态会触发大量重新渲染，很慢。
 */
export const playerState = {
  /** 人物脚底的世界坐标。 */
  position: new THREE.Vector3(),
  /** 人物所在位置的「上」方向：垂直于脚下的地面（平台上就是 +Y）。 */
  up: new THREE.Vector3(0, 1, 0),
  /** 相机水平朝向（世界空间）。它会被重新投影到人物脚下的地面上。 */
  cameraForward: new THREE.Vector3(0, 0, -1),
}
