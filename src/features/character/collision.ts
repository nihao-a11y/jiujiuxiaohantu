import { MeshBVH } from 'three-mesh-bvh'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { PLUM_PLACEMENT } from '../../app/sceneConfig'
import { createPlanetGeometry } from '../world/Planet'

/** 碰撞用的四合院模型（比渲染用的简化很多，专门拿来做碰撞检测）。 */
export const COLLISION_MODEL_URL = '/assets/models/siheyuan-collision.glb'

/**
 * 碰撞检测用的几何体：把所有「会挡住人物」的东西的顶点换算到世界坐标，
 * 合并成一个只含顶点位置的大网格。
 *
 * 为什么只留位置：碰撞只需要知道「面在哪里」，不需要法线、UV、颜色。
 */
function toWorldGeometry(mesh: THREE.Mesh) {
  const source = mesh.geometry
  const position = source.getAttribute('position')
  const array = new Float32Array(position.count * 3)
  const vertex = new THREE.Vector3()

  // fromBufferAttribute 会自动处理「压缩过的顶点」（模型文件里顶点是 16 位整数），
  // 再乘上这个网格的世界矩阵，就得到世界坐标。
  for (let index = 0; index < position.count; index++) {
    vertex.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld)
    array[index * 3] = vertex.x
    array[index * 3 + 1] = vertex.y
    array[index * 3 + 2] = vertex.z
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(array, 3))
  if (source.index) {
    geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(source.index.array), 1))
  }
  return geometry
}

/** 把一个几何体「剥」到只剩顶点位置和三角形连接关系。 */
function stripToPosition(geometry: THREE.BufferGeometry) {
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', geometry.getAttribute('position').clone())
  if (geometry.index) result.setIndex(geometry.index.clone())
  return result
}

/**
 * 建立碰撞世界：四合院 + 星球 + 梅树树干。
 *
 * 返回的 MeshBVH 是 three-mesh-bvh 库提供的数据结构：
 * 它把三角形按空间分块整理好，之后查询「胶囊体碰到了哪些三角形」非常快。
 */
export function createCollisionBVH(siheyuan: THREE.Object3D) {
  const geometries: THREE.BufferGeometry[] = []

  // 四合院：模型文件里已经是世界坐标（离线弯好的），直接取顶点即可。
  siheyuan.updateMatrixWorld(true)
  siheyuan.traverse((object) => {
    if (object instanceof THREE.Mesh) geometries.push(toWorldGeometry(object))
  })

  // 星球：人物要能站在地面上，也要能沿着球面走到院外。
  geometries.push(stripToPosition(createPlanetGeometry()))

  // 梅树树干用一个圆柱代替，避免人物从树里穿过去。
  const trunk = new THREE.CylinderGeometry(0.42, 0.55, 3.2, 12)
  trunk.translate(
    PLUM_PLACEMENT.position[0],
    PLUM_PLACEMENT.position[1] + 1.6,
    PLUM_PLACEMENT.position[2],
  )
  geometries.push(stripToPosition(trunk))

  const merged = mergeGeometries(geometries, false)
  if (!merged) throw new Error('碰撞几何体合并失败')
  return new MeshBVH(merged)
}

// 下面这些是每次碰撞计算时反复用的临时对象。
// 提前建好、反复复用，避免每帧新建对象造成内存垃圾。
const box = new THREE.Box3()
const trianglePoint = new THREE.Vector3()
const capsulePoint = new THREE.Vector3()

/**
 * 把胶囊体从模型里「推出来」。
 *
 * 胶囊体 = 一条线段（segment）+ 一个半径（radius）。
 * 做法：在碰撞世界里找出离这条线段最近的三角形；
 * 如果距离小于半径，就把线段沿「三角形 → 胶囊」的方向推出去，直到刚好贴住。
 * 推完以后 segment.start / segment.end 就是不会穿模的位置。
 */
export function pushOutCapsule(bvh: MeshBVH, segment: THREE.Line3, radius: number) {
  // 先算出一个包围盒，只检查可能碰到的三角形，不必遍历整个模型。
  box.makeEmpty()
  box.expandByPoint(segment.start)
  box.expandByPoint(segment.end)
  box.min.addScalar(-radius)
  box.max.addScalar(radius)

  bvh.shapecast({
    // 包围盒粗筛：不相交的块直接跳过。
    intersectsBounds: (bounds) => bounds.intersectsBox(box),
    // 三角形细查：算出三角形到线段的最近距离。
    intersectsTriangle: (triangle) => {
      const distance = triangle.closestPointToSegment(segment, trianglePoint, capsulePoint)
      if (distance >= radius) return
      const depth = radius - distance
      const direction = capsulePoint.sub(trianglePoint).normalize()
      segment.start.addScaledVector(direction, depth)
      segment.end.addScaledVector(direction, depth)
    },
  })
}
