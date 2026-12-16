import * as THREE from 'three'

/**
 * 第一幕《起风》的风况。每帧都在变，所以放在模块级的普通对象里，不进 React 状态（否则每帧重渲染）。
 *
 * strength   当前风力 0~1，只看瞬时值（落叶速度、镜头晃动、边缘风线都读它）；
 * gust       用户横扫攒下的风力，会随时间衰减；
 * gale       清场进度 0~1，只增不减：到 1 时枝头和地面的秋叶全部清空；
 * direction  世界坐标里的风向（由仰视相机每帧写入：风吹向画面左侧）。
 */
export const wind = {
  strength: 0,
  gust: 0,
  gale: 0,
  direction: new THREE.Vector3(1, 0, 0),
  time: 0,
}

// 调试用：网址加 ?gale=0.6 可以直接停在清场到六成的画面，方便截图检查。
const galeParam = Number(new URLSearchParams(window.location.search).get('gale'))
if (Number.isFinite(galeParam) && galeParam > 0) {
  wind.gale = Math.min(1, galeParam)
}
