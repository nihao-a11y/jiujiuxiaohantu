import type { ThreeEvent } from '@react-three/fiber'
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
const barkColorUrl = '/assets/textures/plum/bark-color.jpg'
const barkNormalUrl = '/assets/textures/plum/bark-normal.jpg'
const barkRoughnessUrl = '/assets/textures/plum/bark-roughness.jpg'
const blossomUrl = '/assets/textures/plum/plum-blossom.png'
import { useTimelineStore, WEATHER } from '../../timeline/timelineStore'
import type { RecordMap, Scheme } from '../../timeline/timelineStore'
import { SnowMaterial } from '../../weather/SnowMaterial'
import { useDampedSnow } from '../../weather/useDampedSnow'
import type { SnowLevel } from '../../weather/useDampedSnow'
import { branchSnowAmountAt } from '../../weather/snowProfile'
import { branchRadiusAt, random, noise3, tree } from './treeModel'
import type { Branch } from './treeModel'

function branchGeometry(branch: Branch, index: number) {
  const { curve, depth, length, role } = branch
  const segments = [36, 24, 18, 15, 13][depth]
  const radial = [12, 9, 7, 6, 5][depth]
  const frames = curve.computeFrenetFrames(segments, false)
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (let step = 0; step <= segments; step++) {
    const t = step / segments
    const point = curve.getPointAt(t)
    const currentRadius = branchRadiusAt(branch, index, t)
    for (let side = 0; side <= radial; side++) {
      const angle = side / radial * Math.PI * 2
      const normal = frames.normals[step].clone().multiplyScalar(Math.cos(angle)).addScaledVector(frames.binormals[step], Math.sin(angle))
      if (role === 'root' && t > 0.42) normal.y *= 1 - THREE.MathUtils.smoothstep(t, 0.42, 1) * 0.62
      normal.normalize()
      const irregular = 1 + Math.sin(angle * 5 + t * 18 + index) * 0.035 * Math.min(1, branch.radius * 8)
      const vertex = point.clone().addScaledVector(normal, currentRadius * irregular)
      positions.push(vertex.x, vertex.y, vertex.z)
      normals.push(normal.x, normal.y, normal.z)
      uvs.push(side / radial * Math.max(1, Math.round(currentRadius * 9)), t * length * 0.75)
      const shade = 0.9 - depth * 0.045 + (1 - Math.abs(Math.cos(angle)) * 0.3) * 0.08
      colors.push(shade, shade * 0.96, shade * 0.9)
      if (step < segments && side < radial) {
        const a = step * (radial + 1) + side
        const b = a + radial + 1
        indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }

  const addCap = (at: number, centerIndex: number, outward: number) => {
    const point = curve.getPointAt(at)
    const tangent = curve.getTangentAt(at).normalize().multiplyScalar(outward)
    const center = positions.length / 3
    positions.push(point.x, point.y, point.z)
    normals.push(tangent.x, tangent.y, tangent.z)
    uvs.push(0.5, at)
    colors.push(0.78, 0.75, 0.7)
    for (let side = 0; side < radial; side++) {
      if (outward < 0) indices.push(center, centerIndex + side + 1, centerIndex + side)
      else indices.push(center, centerIndex + side, centerIndex + side + 1)
    }
  }
  addCap(0, 0, -1)
  addCap(1, segments * (radial + 1), 1)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function makeSnowGeometry(positions: number[], indices: number[], bases: number[], offsets: number[], thresholds: number[], colors: number[], uvs: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('aSnowBase', new THREE.Float32BufferAttribute(bases, 3))
  geometry.setAttribute('aSnowOffset', new THREE.Float32BufferAttribute(offsets, 3))
  geometry.setAttribute('aMeltThreshold', new THREE.Float32BufferAttribute(thresholds, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function branchSnowGeometry(branch: Branch, index: number) {
  const { curve, depth, length } = branch
  const positions: number[] = []
  const bases: number[] = []
  const offsets: number[] = []
  const thresholds: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const segments = [44, 32, 26, 20, 16][depth]
  const radial = 10
  const tangent = new THREE.Vector3()
  const up = new THREE.Vector3()
  const side = new THREE.Vector3()
  const radialDirection = new THREE.Vector3()
  const center = new THREE.Vector3()
  const base = new THREE.Vector3()
  const outer = new THREE.Vector3()

  for (let step = 0; step <= segments; step++) {
    const t = step / segments
    curve.getPointAt(t, center)
    curve.getTangentAt(t, tangent).normalize()
    up.set(0, 1, 0).addScaledVector(tangent, -tangent.y)
    if (up.lengthSq() < 0.015) up.set(1, 0, 0).addScaledVector(tangent, -tangent.x)
    up.normalize()
    side.crossVectors(tangent, up).normalize()
    const currentRadius = branchRadiusAt(branch, index, t)
    const patchNoise = noise3(center.x * 2.1 + index * 0.7, center.y * 2.1, center.z * 2.1)
    const patch = THREE.MathUtils.smoothstep(patchNoise + tangent.y * 0.22, -0.48, 0.34)
    const coverage = [0.46, 0.68, 0.78, 0.86, 0.92][depth] * (0.86 + patch * 0.14)
    const longitudinalNoise = noise3(t * 8.5 + index * 1.7, center.y * 1.3, center.z * 1.3)
    const snowGap = THREE.MathUtils.smoothstep(
      noise3(t * 4.8 + index * 4.1, center.y * 0.9, center.z * 0.9),
      0.28,
      0.58,
    )
    const thickness = Math.max(0.0018, 0.003 + currentRadius * 0.11)
      * patch
      * (0.72 + longitudinalNoise * 0.42)
      * (1 - snowGap)
    const threshold = THREE.MathUtils.clamp(
      0.1 + (1 - patch) * 0.7 + longitudinalNoise * 0.22 + snowGap * 0.78 + (depth === 0 ? 1.04 : 0),
      0,
      1.04,
    )

    for (let sideIndex = 0; sideIndex <= radial; sideIndex++) {
      const across = sideIndex / radial
      const edgeNoise = noise3(t * 10.5 + index * 2.1, across * 5.8, index * 0.37)
      const localCoverage = THREE.MathUtils.clamp(coverage * (0.82 + edgeNoise * 0.38), 0.24, 1.08)
      const angle = (across * 2 - 1) * localCoverage
      const profile = Math.pow(Math.max(0, Math.sin(across * Math.PI)), 0.48)
      const ripple = 0.58 + noise3(t * 18 + index, across * 6.5, index * 0.3) * 0.72
      radialDirection.copy(up).multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)).normalize()
      base.copy(center).addScaledVector(radialDirection, currentRadius * 0.982)
      outer.copy(center)
        .addScaledVector(radialDirection, currentRadius + thickness * profile * ripple)
        .addScaledVector(up, thickness * profile * 0.16)
      positions.push(outer.x, outer.y, outer.z)
      bases.push(base.x, base.y, base.z)
      offsets.push(outer.x - base.x, outer.y - base.y, outer.z - base.z)
      thresholds.push(THREE.MathUtils.clamp(threshold + (1 - profile) * 0.24 + edgeNoise * 0.2, 0, 1.04))
      const shade = 0.91 + profile * 0.065 + patch * 0.025
      colors.push(shade, Math.min(1, shade * 1.012), Math.min(1, shade * 1.035))
      uvs.push(across, t * Math.max(1, length))
    }
  }

  for (let step = 0; step < segments; step++) {
    for (let sideIndex = 0; sideIndex < radial; sideIndex++) {
      const a = step * (radial + 1) + sideIndex
      const b = a + 1
      const c = a + radial + 1
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }

  const templateSource = new THREE.IcosahedronGeometry(1, 1)
  templateSource.deleteAttribute('normal')
  templateSource.deleteAttribute('uv')
  const template = mergeVertices(templateSource, 0.0001)
  templateSource.dispose()
  const templatePositions = template.getAttribute('position')
  const clusterCount = Math.round([5, 4, 2, 0, 0][depth] * Math.min(1.3, 0.45 + length * 0.3))
  const clusterCenter = new THREE.Vector3()
  const vertex = new THREE.Vector3()
  const clusterRadial = new THREE.Vector3()
  const local = new THREE.Vector3()

  for (let cluster = 0; cluster < clusterCount; cluster++) {
    const seed = index * 97 + cluster * 13 + 5
    const t = THREE.MathUtils.clamp((cluster + 0.15 + random(seed) * 1.25) / clusterCount, 0.02, 0.98)
    curve.getPointAt(t, center)
    curve.getTangentAt(t, tangent).normalize()
    up.set(0, 1, 0).addScaledVector(tangent, -tangent.y)
    if (up.lengthSq() < 0.015) up.set(1, 0, 0).addScaledVector(tangent, -tangent.x)
    up.normalize()
    side.crossVectors(tangent, up).normalize()
    const patchNoise = noise3(center.x * 2.6 + index * 0.7, center.y * 2.6, center.z * 2.6)
    const exposure = THREE.MathUtils.clamp(0.58 + tangent.y * 0.4 + patchNoise * 0.3, 0, 1)
    if (random(seed + 1) > exposure * 0.9) continue
    const currentRadius = branchRadiusAt(branch, index, t)
    const scale = Math.max(0.003, currentRadius * (0.18 + random(seed + 2) * 0.16))
    const stretch = 2 + random(seed + 3) * 1.4
    clusterCenter.copy(center).addScaledVector(up, currentRadius * 0.68 + scale * 0.08)
    const threshold = THREE.MathUtils.clamp(0.06 + random(seed + 5) * 0.68 + (1 - exposure) * 0.24, 0, 1.04)
    const shade = 0.92 + random(seed + 6) * 0.06
    const vertexOffset = positions.length / 3

    for (let vertexIndex = 0; vertexIndex < templatePositions.count; vertexIndex++) {
      local.fromBufferAttribute(templatePositions, vertexIndex)
      const lump = 0.82 + noise3(local.x * 2.3 + seed, local.y * 2.3, local.z * 2.3 + seed * 0.3) * 0.38
      vertex.copy(clusterCenter)
        .addScaledVector(side, local.x * scale * 0.62 * lump)
        .addScaledVector(up, local.y * scale * 0.28 * lump)
        .addScaledVector(tangent, local.z * scale * stretch * lump)
      clusterRadial.copy(vertex).sub(center)
      if (clusterRadial.lengthSq() < 0.000001) clusterRadial.copy(up)
      clusterRadial.normalize()
      base.copy(center).addScaledVector(clusterRadial, currentRadius * 0.965)
      positions.push(vertex.x, vertex.y, vertex.z)
      bases.push(base.x, base.y, base.z)
      offsets.push(vertex.x - base.x, vertex.y - base.y, vertex.z - base.z)
      thresholds.push(threshold)
      colors.push(shade, Math.min(1, shade * 1.012), Math.min(1, shade * 1.035))
      uvs.push(Math.atan2(local.z, local.x) / (Math.PI * 2) + 0.5, local.y * 0.5 + 0.5)
    }

    if (template.index) {
      for (let tri = 0; tri < template.index.count; tri += 3) {
        indices.push(vertexOffset + template.index.getX(tri), vertexOffset + template.index.getX(tri + 1), vertexOffset + template.index.getX(tri + 2))
      }
    } else {
      for (let tri = 0; tri < templatePositions.count; tri += 3) {
        indices.push(vertexOffset + tri, vertexOffset + tri + 1, vertexOffset + tri + 2)
      }
    }
  }
  template.dispose()
  return makeSnowGeometry(positions, indices, bases, offsets, thresholds, colors, uvs)
}

// PORTABLE SNOW: branch snow geometry conforms to the frozen taper.
function makeBlossomSnowCapGeometry() {
  const positions: number[] = []
  const indices: number[] = []
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const x = column - 1
      const z = row - 1
      const edge = (1 - Math.abs(x)) * (1 - Math.abs(z))
      const irregular = 1 + noise3(x * 2.1 + 4, z * 2.1, 9) * 0.13
      positions.push(x * 0.5 * irregular, edge * 0.055, z * 0.5 * irregular)
    }
  }
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 2; column++) {
      const a = row * 3 + column
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

interface BarkTextures { color: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture }

function BarkMaterial({ textures }: { textures: BarkTextures }) {
  const material = useMemo(() => {
    const value = new THREE.MeshStandardMaterial({
      map: textures.color,
      normalMap: textures.normal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: textures.roughness,
      roughness: 0.98,
      color: '#a08d7d',
      vertexColors: true,
    })
    value.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float barkLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float barkHighlight = smoothstep(0.08, 0.3, barkLuma);
        diffuseColor.rgb *= mix(1.0, 0.5, barkHighlight);
      `)
    }
    value.customProgramCacheKey = () => 'plum-bark-albedo-v2'
    return value
  }, [textures])
  useEffect(() => () => material.dispose(), [material])
  return <primitive object={material} attach="material" />
}

function BlossomMaterial({ texture, snowLevel }: { texture: THREE.Texture; snowLevel: RefObject<SnowLevel> }) {
  const material = useMemo(() => {
    const value = new THREE.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0,
    })
    value.onBeforeCompile = shader => {
      shader.uniforms.snowAmount = snowLevel.current
      shader.vertexShader = `attribute vec3 aBloomNormal;
        attribute float aSnowSeed;
        varying vec3 vBloomNormal;
        varying float vBloomSnowSeed;
      ` + shader.vertexShader
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(aBloomNormal);
          vBloomNormal = objectNormal;
          vBloomSnowSeed = aSnowSeed;
        `)
        .replace('#include <defaultnormal_vertex>', `vec3 transformedNormal = normalMatrix * objectNormal;
          #ifdef FLIP_SIDED
            transformedNormal = -transformedNormal;
          #endif
        `)
      shader.fragmentShader = `uniform float snowAmount;
        varying vec3 vBloomNormal;
        varying float vBloomSnowSeed;
      ` + shader.fragmentShader
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float blossomSnow = smoothstep(vBloomSnowSeed * 0.26 - 0.02, vBloomSnowSeed * 0.26 + 0.06, snowAmount);
          blossomSnow *= smoothstep(0.006, 0.03, snowAmount);
          blossomSnow *= smoothstep(-0.08, 0.72, normalize(vBloomNormal).y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.94), blossomSnow * 0.84);
        `)
    }
    value.customProgramCacheKey = () => 'plum-blossom-spherical-snow-v5'
    return value
  }, [texture, snowLevel])
  useEffect(() => () => material.dispose(), [material])
  return <primitive object={material} attach="material" />
}

// PORTABLE TREE: day, snow, records, scheme, and rewind callback can all be supplied by the host scene.
export function PlumTree({
  skeletonOnly = false,
  print = false,
  day: controlledDay,
  snow: controlledSnow,
  records: controlledRecords,
  scheme: controlledScheme,
  onSelectDay,
}: {
  skeletonOnly?: boolean
  print?: boolean
  day?: number
  snow?: number
  records?: RecordMap
  scheme?: Scheme
  onSelectDay?: (day: number) => void
}) {
  const storedDay = useTimelineStore(state => state.day)
  const storedScheme = useTimelineStore(state => state.scheme)
  const storedRecords = useTimelineStore(state => state.records[state.scheme])
  const storedSelectDay = useTimelineStore(state => state.selectDay)
  const day = controlledDay ?? storedDay
  const scheme = controlledScheme ?? storedScheme
  const records = controlledRecords ?? storedRecords
  const selectDay = onSelectDay ?? storedSelectDay
  const blossomRef = useRef<THREE.InstancedMesh>(null)
  const budRef = useRef<THREE.InstancedMesh>(null)
  const stemRef = useRef<THREE.InstancedMesh>(null)
  const snowCapRef = useRef<THREE.InstancedMesh>(null)
  const blossomTexture = useMemo(() => {
    const texture = new THREE.TextureLoader().load(blossomUrl)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    return texture
  }, [])
  const flowerShape = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1)
    const normals = new Float32Array(tree.blossoms.length * 3)
    const snowSeeds = new Float32Array(tree.blossoms.length)
    tree.blossoms.forEach((blossom, index) => {
      normals[index * 3] = blossom.normal.x
      normals[index * 3 + 1] = blossom.normal.y
      normals[index * 3 + 2] = blossom.normal.z
      snowSeeds[index] = random(index * 13 + 401)
    })
    geometry.setAttribute('aBloomNormal', new THREE.InstancedBufferAttribute(normals, 3))
    geometry.setAttribute('aSnowSeed', new THREE.InstancedBufferAttribute(snowSeeds, 1))
    return geometry
  }, [])
  const snowCapGeometry = useMemo(() => makeBlossomSnowCapGeometry(), [])
  const bark = useMemo(() => {
    const loader = new THREE.TextureLoader()
    const color = loader.load(barkColorUrl)
    const normal = loader.load(barkNormalUrl)
    const roughness = loader.load(barkRoughnessUrl)
    for (const texture of [color, normal, roughness]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping
      texture.colorSpace = texture === color ? THREE.SRGBColorSpace : THREE.NoColorSpace
      texture.anisotropy = 4
    }
    return { color, normal, roughness }
  }, [])
  const wood = useMemo(() => {
    const geometries = tree.branches.map(branchGeometry)
    const merged = mergeGeometries(geometries)!
    geometries.forEach(geometry => geometry.dispose())
    return merged
  }, [])
  const branchSnow = useMemo(() => {
    const geometries = tree.branches.map(branchSnowGeometry)
    const merged = mergeGeometries(geometries)!
    geometries.forEach(geometry => geometry.dispose())
    return merged
  }, [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const color = useMemo(() => new THREE.Color(), [])
  const stemUp = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const stemDirection = useMemo(() => new THREE.Vector3(), [])
  const lastBillboardQuaternion = useMemo(() => new THREE.Quaternion(), [])
  const lastBillboardDay = useRef(-1)
  const lastSnowCapAmount = useRef(-1)
  const lastSnowCapDay = useRef(-1)
  const snow = controlledSnow ?? branchSnowAmountAt(day)
  const snowLevel = useDampedSnow(skeletonOnly ? 0 : snow)

  useEffect(() => () => {
    flowerShape.dispose()
    snowCapGeometry.dispose()
    wood.dispose()
    branchSnow.dispose()
    blossomTexture.dispose()
    Object.values(bark).forEach(texture => texture.dispose())
  }, [flowerShape, snowCapGeometry, wood, branchSnow, blossomTexture, bark])

  useLayoutEffect(() => {
    const mesh = blossomRef.current
    if (!mesh) return
    tree.blossoms.forEach((blossom, index) => {
      const opened = THREE.MathUtils.smoothstep(day, blossom.bloomDay - 5, blossom.bloomDay + 6) * blossom.openness
      const recorded = blossom.recordDay ? records[blossom.recordDay] : undefined
      const budPresence = day < 52 ? (random(index * 17 + 619) < 0.17 ? 1 : 0.001) : 1
      const budVisibility = 1 - THREE.MathUtils.smoothstep(day, 62, 76)
      const budAmount = (1 - opened) * budPresence * budVisibility
      const stemAmount = Math.max(opened, budAmount)
      dummy.position.copy(blossom.point)
      dummy.quaternion.copy(blossom.quaternion)
      dummy.scale.setScalar(Math.max(0.001, opened * blossom.scale * (blossom.recordDay ? 1.22 : 1)))
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      dummy.position.copy(blossom.anchor).add(blossom.point).multiplyScalar(0.5)
      stemDirection.copy(blossom.point).sub(blossom.anchor)
      const stemLength = stemDirection.length()
      dummy.quaternion.setFromUnitVectors(stemUp, stemDirection.normalize())
      dummy.scale.set(Math.max(0.001, stemAmount * 0.8), Math.max(0.001, stemLength * stemAmount), Math.max(0.001, stemAmount * 0.8))
      dummy.updateMatrix()
      stemRef.current?.setMatrixAt(index, dummy.matrix)
      dummy.position.copy(blossom.point)
      dummy.quaternion.copy(blossom.quaternion)
      dummy.scale.setScalar(Math.max(0.001, budAmount * blossom.scale * 0.17))
      dummy.updateMatrix()
      budRef.current?.setMatrixAt(index, dummy.matrix)
      if (recorded && scheme === 'weather') color.set(WEATHER[recorded.weather].color)
      else if (recorded) color.set('#c6554b')
      else if (blossom.tint < 0.2) color.set('#fff8f2')
      else if (blossom.tint < 0.58) color.set('#f5c9c8')
      else if (blossom.tint < 0.9) color.set('#e8a8a6')
      else color.set('#cf6256')
      mesh.setColorAt(index, color)
      budRef.current?.setColorAt(index, color.set(recorded ? '#9c4038' : '#81443f'))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    for (const instances of [stemRef.current, budRef.current]) {
      if (!instances) continue
      instances.instanceMatrix.needsUpdate = true
      if (instances.instanceColor) instances.instanceColor.needsUpdate = true
    }
  }, [day, records, scheme, dummy, stemDirection, stemUp, color])

  const updateSnowCaps = (amount: number) => {
    const capMesh = snowCapRef.current
    if (!capMesh) return
    capMesh.visible = !skeletonOnly && amount > 0.006
    if (!capMesh.visible) return
    tree.blossoms.forEach((blossom, index) => {
      const opened = THREE.MathUtils.smoothstep(day, blossom.bloomDay - 5, blossom.bloomDay + 6) * blossom.openness
      const snowThreshold = random(index * 13 + 401) * 0.24
      const capAmount = THREE.MathUtils.smoothstep(amount, snowThreshold, snowThreshold + 0.1)
        * THREE.MathUtils.smoothstep(blossom.normal.y, 0.02, 0.62)
        * opened
      const capScale = Math.max(0.0001, blossom.scale * 0.32 * capAmount)
      dummy.position.copy(blossom.point).addScaledVector(blossom.normal, blossom.scale * 0.035)
      dummy.quaternion.setFromUnitVectors(stemUp, blossom.normal)
      dummy.scale.set(capScale, capScale, capScale * 0.46)
      dummy.updateMatrix()
      capMesh.setMatrixAt(index, dummy.matrix)
    })
    capMesh.instanceMatrix.needsUpdate = true
  }

  useFrame(({ camera }) => {
    const mesh = blossomRef.current
    if (mesh && (lastBillboardDay.current !== day || lastBillboardQuaternion.angleTo(camera.quaternion) >= 0.0001)) {
      tree.blossoms.forEach((blossom, index) => {
        const opened = THREE.MathUtils.smoothstep(day, blossom.bloomDay - 5, blossom.bloomDay + 6) * blossom.openness
        dummy.position.copy(blossom.point)
        dummy.quaternion.copy(camera.quaternion).multiply(blossom.quaternion)
        dummy.scale.setScalar(Math.max(0.001, opened * blossom.scale * (blossom.recordDay ? 1.22 : 1)))
        dummy.updateMatrix()
        mesh.setMatrixAt(index, dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      lastBillboardQuaternion.copy(camera.quaternion)
      lastBillboardDay.current = day
    }
    const amount = snowLevel.current.value
    if (Math.abs(amount - lastSnowCapAmount.current) > 0.0001 || lastSnowCapDay.current !== day) {
      updateSnowCaps(amount)
      lastSnowCapAmount.current = amount
      lastSnowCapDay.current = day
    }
  })

  const selectBlossom = (event: ThreeEvent<MouseEvent>) => {
    if (event.instanceId === undefined) return
    const blossom = tree.blossoms[event.instanceId]
    if (!blossom.recordDay) return
    event.stopPropagation()
    selectDay(blossom.recordDay)
  }

  return <group position={[0, 0.015, 0]}>
    <mesh geometry={wood} castShadow={!print} receiveShadow={!print}>
      {print ? <meshBasicMaterial color="#5c4e42" /> : <BarkMaterial textures={bark} />}
    </mesh>
    <mesh geometry={branchSnow} visible={!skeletonOnly} receiveShadow>
      <SnowMaterial level={snowLevel} />
    </mesh>
    <instancedMesh ref={stemRef} visible={!skeletonOnly} args={[undefined, undefined, tree.blossoms.length]}>
      <cylinderGeometry args={[0.0016, 0.0022, 1, 4]} />
      <meshStandardMaterial color="#655346" roughness={0.9} />
    </instancedMesh>
    <instancedMesh ref={budRef} visible={!skeletonOnly} args={[undefined, undefined, tree.blossoms.length]}>
      <sphereGeometry args={[1, 6, 4]} />
      <meshStandardMaterial roughness={0.76} />
    </instancedMesh>
    <instancedMesh ref={blossomRef} visible={!skeletonOnly} args={[undefined, undefined, tree.blossoms.length]} geometry={flowerShape} onClick={selectBlossom} onPointerOver={event => { if (event.instanceId !== undefined && tree.blossoms[event.instanceId].recordDay) document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
      <BlossomMaterial texture={blossomTexture} snowLevel={snowLevel} />
    </instancedMesh>
    <instancedMesh ref={snowCapRef} visible={!skeletonOnly} args={[snowCapGeometry, undefined, tree.blossoms.length]} raycast={() => null}>
      <meshStandardMaterial color="#f4f7f4" roughness={0.97} />
    </instancedMesh>
  </group>
}
