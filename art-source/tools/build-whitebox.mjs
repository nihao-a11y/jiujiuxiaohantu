// 白模构建脚本：把 SketchUp 导出的四合院原始 GLB 合并成单个网格，并做焊接 / 简化 / 量化，
// 最后把整座四合院「掰」到星球表面上。
// 产出两个文件：
//   public/assets/models/siheyuan-whitebox.glb    渲染用（保留 UV，后期贴图直接可用）
//   public/assets/models/siheyuan-collision.glb  碰撞用（更激进的简化，只给 BVH 用）
//
// 用法：node art-source/tools/build-whitebox.mjs
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, quantize, simplify, weld } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(here, '../..')
const SOURCE = path.resolve(projectRoot, '../02_建模资产/模型成品/四合院（三进院）.glb')
const OUT_DIR = path.resolve(projectRoot, 'public/assets/models')

await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

/** 从 4x4 变换矩阵（列主序 16 元素）里取出左上角的 3x3（列主序 9 元素）。 */
function toMat3(m) {
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]
}

/** 计算 3x3 矩阵的行列式（列主序 9 元素）。 */
function det3(m) {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  )
}

/** 求 3x3 的逆转置，用于法线变换。 */
function normalMatrix(m) {
  const d = det3(m)
  if (Math.abs(d) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const inv = [
    (m[4] * m[8] - m[5] * m[7]) / d,
    (m[2] * m[7] - m[1] * m[8]) / d,
    (m[1] * m[5] - m[2] * m[4]) / d,
    (m[5] * m[6] - m[3] * m[8]) / d,
    (m[0] * m[8] - m[2] * m[6]) / d,
    (m[2] * m[3] - m[0] * m[5]) / d,
    (m[3] * m[7] - m[4] * m[6]) / d,
    (m[1] * m[6] - m[0] * m[7]) / d,
    (m[0] * m[4] - m[1] * m[3]) / d,
  ]
  // 逆转置 = (M^-1)^T，列主序下把 inv 转置即可
  return [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]]
}

/** 把源文档的所有网格烘焙到世界坐标，合并成一个网格。 */
function mergeAll(doc) {
  const root = doc.getRoot()
  const scene = root.getDefaultScene() ?? root.listScenes()[0]

  let vertexTotal = 0
  let indexTotal = 0
  const parts = []
  const visit = (node) => {
    const mesh = node.getMesh()
    if (mesh) {
      const m = node.getWorldMatrix()
      const m3 = toMat3(m)
      const n = normalMatrix(m3)
      const flip = det3(m3) < 0
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION').getArray()
        const nor = prim.getAttribute('NORMAL').getArray()
        const uv = prim.getAttribute('TEXCOORD_0')?.getArray() ?? null
        const idx = prim.getIndices().getArray()
        parts.push({ pos, nor, uv, idx, m, n, flip })
        vertexTotal += pos.length / 3
        indexTotal += idx.length
      }
    }
    for (const child of node.listChildren()) visit(child)
  }
  for (const node of scene.listChildren()) visit(node)

  const positions = new Float32Array(vertexTotal * 3)
  const normals = new Float32Array(vertexTotal * 3)
  const uvs = new Float32Array(vertexTotal * 2)
  const indices = new Uint32Array(indexTotal)

  let vOffset = 0
  let iOffset = 0
  for (const part of parts) {
    const { pos, nor, uv, idx, m, n, flip } = part
    const count = pos.length / 3
    for (let i = 0; i < count; i++) {
      const x = pos[i * 3]
      const y = pos[i * 3 + 1]
      const z = pos[i * 3 + 2]
      const o = (vOffset + i) * 3
      positions[o] = m[0] * x + m[4] * y + m[8] * z + m[12]
      positions[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      positions[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]

      const nx = nor[i * 3]
      const ny = nor[i * 3 + 1]
      const nz = nor[i * 3 + 2]
      const rx = n[0] * nx + n[3] * ny + n[6] * nz
      const ry = n[1] * nx + n[4] * ny + n[7] * nz
      const rz = n[2] * nx + n[5] * ny + n[8] * nz
      const len = Math.hypot(rx, ry, rz) || 1
      normals[o] = rx / len
      normals[o + 1] = ry / len
      normals[o + 2] = rz / len

      if (uv) {
        uvs[(vOffset + i) * 2] = uv[i * 2]
        uvs[(vOffset + i) * 2 + 1] = uv[i * 2 + 1]
      }
    }
    for (let t = 0; t < idx.length; t += 3) {
      // 镜像节点（行列式为负）需要翻转三角形绕序，否则面会朝里
      const a = idx[t] + vOffset
      const b = idx[t + 1] + vOffset
      const c = idx[t + 2] + vOffset
      indices[iOffset + t] = a
      indices[iOffset + t + 1] = flip ? c : b
      indices[iOffset + t + 2] = flip ? b : c
    }
    vOffset += count
    iOffset += idx.length
  }

  return { positions, normals, uvs, indices }
}

/** 用合并后的数组建一个新文档（单网格、单材质）。 */
function buildDocument(merged) {
  const doc = new Document()
  const buffer = doc.createBuffer('buffer')
  const material = doc
    .createMaterial('siheyuan_whitebox')
    .setBaseColorFactor([0.86, 0.86, 0.84, 1])
    .setRoughnessFactor(0.92)
    .setMetallicFactor(0)
    .setDoubleSided(false)
  const position = doc
    .createAccessor('POSITION')
    .setType('VEC3')
    .setArray(new Float32Array(merged.positions))
    .setBuffer(buffer)
  const normal = doc
    .createAccessor('NORMAL')
    .setType('VEC3')
    .setArray(new Float32Array(merged.normals))
    .setBuffer(buffer)
  const uv = doc
    .createAccessor('TEXCOORD_0')
    .setType('VEC2')
    .setArray(new Float32Array(merged.uvs))
    .setBuffer(buffer)
  const index = doc
    .createAccessor('INDICES')
    .setType('SCALAR')
    .setArray(new Uint32Array(merged.indices))
    .setBuffer(buffer)

  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', position)
    .setAttribute('NORMAL', normal)
    .setAttribute('TEXCOORD_0', uv)
    .setIndices(index)
    .setMaterial(material)
  const mesh = doc.createMesh('siheyuan').addPrimitive(prim)
  const node = doc.createNode('siheyuan').setMesh(mesh)
  doc.createScene('scene').addChild(node)
  return doc
}

// ── 星球贴合（离线弯曲）──────────────────────────────────────────────
// 下面三个数字必须和 src/app/sceneConfig.ts 里的 PLANET.radius、
// SIHEYUAN_FOOTPRINT_CENTER 保持一致：改了一边就要改另一边。
/** 四合院地面所在的球面半径（米）。 */
const PLANET_RADIUS = 33
/** 模型占地中心在原始坐标里的位置：把它挪到星球正上方（球面的最高点）。 */
const FOOTPRINT_CENTER_X = 14.8
const FOOTPRINT_CENTER_Z = -26.358
/**
 * 弯曲前把大三角形切碎的最大边长（米）。
 * 一条 20 米长的直边贴到半径 33 米的球上，中点会陷进地面约 1.5 米；
 * 切成 2.5 米一段，误差就只剩 2 厘米。
 */
const MAX_EDGE = 2.5

/** 读回文档里唯一的那个网格（合并之后整个模型只有一个网格、一个图元）。 */
function readMesh(doc) {
  const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0]
  return {
    positions: Array.from(primitive.getAttribute('POSITION').getArray()),
    normals: Array.from(primitive.getAttribute('NORMAL').getArray()),
    uvs: Array.from(primitive.getAttribute('TEXCOORD_0').getArray()),
    indices: Array.from(primitive.getIndices().getArray()),
  }
}

/**
 * 把边长超过 maxEdge 的三角形切碎（位置、法线、UV 都按中点插值）。
 *
 * 切的是「边」而不是「三角形」：一条边被两个三角形共用，就一起切，
 * 这样相邻三角形之间不会出现裂缝。切完再检查，直到没有超长的边为止。
 */
function subdivideLongEdges(mesh, maxEdge) {
  const { positions, normals, uvs } = mesh
  let indices = mesh.indices
  const limit = maxEdge * maxEdge

  for (let pass = 0; pass < 12; pass++) {
    // 记录每条被切开的边中点的新编号。key 用「小编号 × 2^21 + 大编号」拼出来，
    // 顶点数小于两百万时这个数字不会超过 2^42，普通数字能精确表示。
    const midpoints = new Map()
    const midpointOf = (a, b) => {
      const key = a < b ? a * 2097152 + b : b * 2097152 + a
      const known = midpoints.get(key)
      if (known !== undefined) return known
      const index = positions.length / 3
      for (let k = 0; k < 3; k++) {
        positions.push((positions[a * 3 + k] + positions[b * 3 + k]) / 2)
        normals.push((normals[a * 3 + k] + normals[b * 3 + k]) / 2)
      }
      for (let k = 0; k < 2; k++) uvs.push((uvs[a * 2 + k] + uvs[b * 2 + k]) / 2)
      midpoints.set(key, index)
      return index
    }

    const isLong = (a, b) => {
      const dx = positions[a * 3] - positions[b * 3]
      const dy = positions[a * 3 + 1] - positions[b * 3 + 1]
      const dz = positions[a * 3 + 2] - positions[b * 3 + 2]
      return dx * dx + dy * dy + dz * dz > limit
    }

    const next = []
    let split = 0
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t]
      const b = indices[t + 1]
      const c = indices[t + 2]
      const ab = isLong(a, b)
      const bc = isLong(b, c)
      const ca = isLong(c, a)
      const count = (ab ? 1 : 0) + (bc ? 1 : 0) + (ca ? 1 : 0)
      if (count === 0) {
        next.push(a, b, c)
        continue
      }
      split++
      // 下面每一种切法都保持原来的绕序（新三角形和原三角形朝向一致）。
      if (count === 3) {
        const mab = midpointOf(a, b)
        const mbc = midpointOf(b, c)
        const mca = midpointOf(c, a)
        next.push(a, mab, mca, mab, b, mbc, mca, mbc, c, mab, mbc, mca)
      } else if (count === 1) {
        if (ab) {
          const m = midpointOf(a, b)
          next.push(a, m, c, m, b, c)
        } else if (bc) {
          const m = midpointOf(b, c)
          next.push(a, b, m, a, m, c)
        } else {
          const m = midpointOf(c, a)
          next.push(a, b, m, m, b, c)
        }
      } else if (!ab) {
        // bc 和 ca 两条边长
        const mbc = midpointOf(b, c)
        const mca = midpointOf(c, a)
        next.push(a, b, mbc, a, mbc, mca, mca, mbc, c)
      } else if (!bc) {
        // ab 和 ca 两条边长
        const mab = midpointOf(a, b)
        const mca = midpointOf(c, a)
        next.push(a, mab, mca, mab, b, c, mab, c, mca)
      } else {
        // ab 和 bc 两条边长
        const mab = midpointOf(a, b)
        const mbc = midpointOf(b, c)
        next.push(a, mab, c, mab, mbc, c, mab, b, mbc)
      }
    }

    indices = next
    if (split === 0) break
  }

  return { positions, normals, uvs, indices }
}

/**
 * 把平地上的模型「包」到星球表面。
 *
 * 模型坐标里 y 是离地高度，x、z 是平面位置。做法：
 *   1. 把占地中心挪到原点，得到平面坐标 (u, v) 和高度 h；
 *   2. 把平面上的点 (u, v) 抬到球面上（球心在原点，最高点在 y = 半径）；
 *   3. 沿着球面法线把高度 h 加上去——所以房子是「垂直于脚下的地面」立着的，
 *      站在星球侧面看，房子会跟着地面一起往外倾。
 *
 * 法线不能原样照搬：弯曲之后墙面朝向变了，要用雅可比矩阵的逆转置换算一次。
 */
function warpToPlanet(mesh) {
  const { positions, normals } = mesh
  for (let i = 0; i < positions.length; i += 3) {
    const u = positions[i] - FOOTPRINT_CENTER_X
    const h = positions[i + 1]
    const v = positions[i + 2] - FOOTPRINT_CENTER_Z

    // 平面点 (u, v) 对应的球面高度，以及该点的球面法线。
    const rise = Math.sqrt(Math.max(1e-6, PLANET_RADIUS ** 2 - u * u - v * v))
    const nx = u / PLANET_RADIUS
    const ny = rise / PLANET_RADIUS
    const nz = v / PLANET_RADIUS

    // 这个变换的雅可比矩阵（列主序）。模型坐标的顺序是 x、y、z，
    // 对应的是 u、h、v，所以三列依次是：沿 u 走一步、沿 h 升高一步、沿 v 走一步。
    // 离地越高，水平方向被拉得越开（1 + h/半径）。
    const stretch = 1 + h / PLANET_RADIUS
    const jacobian = [
      stretch, (stretch * -u) / rise, 0,
      nx, ny, nz,
      0, (stretch * -v) / rise, stretch,
    ]
    const n = normalMatrix(jacobian)

    positions[i] = u + nx * h
    positions[i + 1] = rise + ny * h
    positions[i + 2] = v + nz * h

    const rx = n[0] * normals[i] + n[3] * normals[i + 1] + n[6] * normals[i + 2]
    const ry = n[1] * normals[i] + n[4] * normals[i + 1] + n[7] * normals[i + 2]
    const rz = n[2] * normals[i] + n[5] * normals[i + 1] + n[8] * normals[i + 2]
    const length = Math.hypot(rx, ry, rz) || 1
    normals[i] = rx / length
    normals[i + 1] = ry / length
    normals[i + 2] = rz / length
  }
  return mesh
}

async function main() {
  console.log('读取源文件:', SOURCE)
  const src = await io.read(SOURCE)
  const merged = mergeAll(src)
  console.log(
    `合并完成：顶点 ${(merged.positions.length / 3).toLocaleString()}，三角形 ${(merged.indices.length / 3).toLocaleString()}`,
  )

  fs.mkdirSync(OUT_DIR, { recursive: true })

  const targets = [
    { file: 'siheyuan-whitebox.glb', ratio: 0.4, error: 0.0015, label: '渲染用' },
    { file: 'siheyuan-collision.glb', ratio: 0.06, error: 0.02, label: '碰撞用' },
  ]

  for (const target of targets) {
    // 每份产出都从合并结果重新建文档，避免两次简化互相影响
    const doc = buildDocument(merged)

    await doc.transform(
      dedup(),
      weld({}),
      simplify({ simplifier: MeshoptSimplifier, ratio: target.ratio, error: target.error }),
    )

    // 简化之后再切碎、弯曲：先简化可以少切很多三角形，
    // 而且简化不会把已经弯好的地面重新压平。
    const flat = readMesh(doc)
    const subdivided = subdivideLongEdges(flat, MAX_EDGE)
    const warped = warpToPlanet(subdivided)
    console.log(
      `  切碎后三角形 ${(subdivided.indices.length / 3).toLocaleString()}（原 ${(flat.indices.length / 3).toLocaleString()}）`,
    )

    const bent = buildDocument(warped)
    await bent.transform(
      quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
      prune(),
    )

    const glb = await io.writeBinary(bent)
    const outPath = path.resolve(OUT_DIR, target.file)
    fs.writeFileSync(outPath, glb)

    let triangles = 0
    for (const m of bent.getRoot().listMeshes()) {
      for (const p of m.listPrimitives()) triangles += p.getIndices().getCount() / 3
    }
    console.log(
      `${target.label} ${target.file}: ${(glb.byteLength / 1024 / 1024).toFixed(2)} MB，三角形 ${Math.round(triangles).toLocaleString()}`,
    )
  }
}

await main()
