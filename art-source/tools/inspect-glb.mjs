// 资产判别脚本：读取 GLB，输出场景尺寸、节点结构、网格/三角形数量、材质与贴图占用。
// 用法：node art-source/tools/inspect-glb.mjs <文件.glb>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { getBounds } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'
import fs from 'node:fs'

const file = process.argv[2]
if (!file) { console.error('用法: node inspect-glb.mjs <文件.glb>'); process.exit(1) }

await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(file)
const root = doc.getRoot()

const scene = root.getDefaultScene() ?? root.listScenes()[0]
const bounds = getBounds(scene)
const size = bounds.max.map((v, i) => v - bounds.min[i])

const fmt = (n) => Number(n.toFixed(3))
console.log('文件:', file)
console.log('字节:', fs.statSync(file).size.toLocaleString())
console.log('生成器:', root.getAsset().generator, '| 版本', root.getAsset().version)
console.log('扩展:', root.listExtensionsUsed().map((e) => e.extensionName).join(', ') || '(无)')
console.log('场景数:', root.listScenes().length, '| 节点数:', root.listNodes().length, '| 网格数:', root.listMeshes().length)
console.log('材质数:', root.listMaterials().length, '| 贴图数:', root.listTextures().length, '| 动画数:', root.listAnimations().length)
console.log('包围盒 min:', bounds.min.map(fmt).join(', '))
console.log('包围盒 max:', bounds.max.map(fmt).join(', '))
console.log('尺寸 X/Y/Z:', size.map(fmt).join(' / '))

let triangles = 0
let vertices = 0
for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    if (pos) vertices += pos.getCount()
    const idx = prim.getIndices()
    triangles += idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0
  }
}
console.log('三角形总数:', Math.round(triangles).toLocaleString(), '| 顶点总数:', vertices.toLocaleString())

let texBytes = 0
const texRows = []
for (const tex of root.listTextures()) {
  const image = tex.getImage()
  const bytes = image ? image.byteLength : 0
  texBytes += bytes
  texRows.push(`  - ${tex.getName() || '(未命名)'} | ${tex.getMimeType()} | ${(bytes / 1024 / 1024).toFixed(2)} MB | ${tex.getURI() || '(内嵌)'}`)
}
console.log(`贴图总字节: ${(texBytes / 1024 / 1024).toFixed(2)} MB`)
if (texRows.length) console.log(texRows.slice(0, 40).join('\n'))

console.log('材质列表:')
for (const mat of root.listMaterials()) {
  const base = mat.getBaseColorTexture()
  const nrm = mat.getNormalTexture()
  const orm = mat.getMetallicRoughnessTexture()
  console.log(`  - ${mat.getName() || '(未命名)'} | base:${base ? '有' : '无'} normal:${nrm ? '有' : '无'} mr:${orm ? '有' : '无'} | 双面:${mat.getDoubleSided()} | 透明:${mat.getAlphaMode()}`)
}

console.log('节点树 (前 60 个):')
const walk = (node, depth) => {
  const mesh = node.getMesh()
  const t = node.getWorldTranslation()
  const s = node.getWorldScale()
  console.log(`${'  '.repeat(depth)}- ${node.getName() || '(未命名)'}${mesh ? ` [mesh: ${mesh.listPrimitives().length} prim]` : ''} | world(${fmt(t[0])}, ${fmt(t[1])}, ${fmt(t[2])}) | scale(${fmt(s[0])}, ${fmt(s[1])}, ${fmt(s[2])})`)
  for (const child of node.listChildren()) walk(child, depth + 1)
}
let shown = 0
for (const node of scene.listChildren()) {
  if (shown++ > 60) break
  walk(node, 0)
}
