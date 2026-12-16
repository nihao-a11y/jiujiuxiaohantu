import * as THREE from 'three'

// PORTABLE TREE DATA: frozen branch topology and blossom anchors; no scene dependencies.
export function random(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

function hash3(x: number, y: number, z: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return value - Math.floor(value)
}

export function noise3(x: number, y: number, z: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const sz = fz * fz * (3 - 2 * fz)
  const a = THREE.MathUtils.lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), sx)
  const b = THREE.MathUtils.lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), sx)
  const c = THREE.MathUtils.lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), sx)
  const d = THREE.MathUtils.lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), sx)
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, sy), THREE.MathUtils.lerp(c, d, sy), sz) * 2 - 1
}

// PORTABLE TREE: deterministic frozen skeleton and blossom attachment data.
export interface Branch {
  curve: THREE.CatmullRomCurve3
  radius: number
  endRadius: number
  depth: number
  length: number
  group: number
  role: 'trunk' | 'root' | 'branch'
  seed: number
  parent: number
}

export interface Blossom {
  anchor: THREE.Vector3
  point: THREE.Vector3
  quaternion: THREE.Quaternion
  normal: THREE.Vector3
  scale: number
  openness: number
  bloomDay: number
  recordDay?: number
  tint: number
  group: number
}

export function branchRadiusAt(branch: Branch, index: number, t: number) {
  const gnarl = 1 + Math.sin(t * 29 + index * 2.7) * 0.055 + Math.sin(t * 61 + index) * 0.025
  const flare = branch.role === 'trunk' ? 1 + Math.pow(1 - t, 7) * 0.58 : 1
  const joint = branch.role === 'branch' ? 1 + Math.pow(1 - t, 12) * 0.18 : 1
  const taper = branch.role === 'root' ? Math.pow(t, 0.42) : Math.pow(t, 0.72)
  const tipFloor = branch.depth === 4
    ? THREE.MathUtils.lerp(0.0012, 0.00028, THREE.MathUtils.smoothstep(t, 0.68, 1))
    : branch.depth === 3
      ? THREE.MathUtils.lerp(0.0012, 0.00046, THREE.MathUtils.smoothstep(t, 0.78, 1))
      : 0.0014
  return Math.max(
    branch.role === 'root' ? 0.006 : tipFloor,
    THREE.MathUtils.lerp(branch.radius, branch.endRadius, taper) * gnarl * flare * joint,
  )
}

export const tree = (() => {
  const branches: Branch[] = []
  const candidates: Blossom[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  const groupAxes: THREE.Vector3[] = []
  let maxY = 0
  let maxRadius = 0

  const samplePath = (start: THREE.Vector3, direction: THREE.Vector3, length: number, depth: number) => {
    const points = [start.clone()]
    const point = start.clone()
    const tangent = direction.clone().normalize()
    const exposedLeft = start.x < -1.25 && start.z > 0.3 && Math.abs(direction.y) < 0.46
    const pathLength = depth >= 2 && exposedLeft && length > 1.5 ? 1.5 : length
    const segments = depth === 1
      ? Math.max(7, Math.round(6 + pathLength * 4.6))
      : Math.max(8, Math.round(7 + pathLength * 5.2))
    const step = pathLength / segments
    const curlSide = noise3(start.x * 2.3 + 17, start.y * 2.3, start.z * 2.3)
    const curlLift = 0.55 + random(start.x * 31 + start.y * 17 + start.z * 13 + depth) * 0.7
    const habit = noise3(start.x * 1.7 + 91, start.y * 1.7, start.z * 1.7 + depth * 8)
    const curveReference = Math.abs(direction.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    const curveAxis = new THREE.Vector3().crossVectors(direction, curveReference).normalize().multiplyScalar(curlSide >= 0 ? 1 : -1)
    const bendStrength = depth === 1 ? 0.082 : depth === 2 ? 0.098 : 0.122 + random(start.x * 41 + start.z * 23 + depth) * 0.038
    for (let index = 1; index <= segments; index++) {
      const along = index / segments
      const bend = new THREE.Vector3(
        noise3(point.x * 0.72 + 31.7, point.y * 0.72, point.z * 0.72),
        noise3(point.x * 0.72 + 7.1, point.y * 0.72, point.z * 0.72 + 53.9) * 0.62,
        noise3(point.x * 0.72, point.y * 0.72 + 17.3, point.z * 0.72),
      )
      bend.addScaledVector(tangent, -bend.dot(tangent))
      tangent.addScaledVector(bend, bendStrength)
      if (depth >= 2) {
        tangent.addScaledVector(curveAxis, (depth === 2 ? 0.0032 : depth === 3 ? 0.007 + random(start.y * 37 + depth) * 0.002 : 0.009 + random(start.y * 37 + depth) * 0.003) * (0.55 + along))
        tangent.y += depth >= 3 ? habit * 0.0045 - 0.0015 : -0.003
      } else {
        tangent.y -= 0.002
      }
      if (depth >= 3 && along > 0.52) {
        const tip = THREE.MathUtils.smoothstep(along, 0.52, 1)
        tangent.y += (0.032 * curlLift * (habit * 0.72 + 0.28) - 0.006) * tip
        tangent.addScaledVector(curveAxis, curlSide * (0.009 + random(start.z * 43 + depth) * 0.004) * tip)
        tangent.x += curlSide * 0.004 * tip
        tangent.z -= curlSide * 0.003 * tip
      }
      tangent.normalize()
      point.addScaledVector(tangent, step)
      if (depth >= 2 && (point.y < 3.9 || depth >= 3 && point.y < 5.25)) {
        const radial = new THREE.Vector3(point.x, 0, point.z)
        const minimumReach = depth >= 4
          ? 0.62 + Math.max(0, 4.8 - point.y) * 0.045
          : depth === 3
            ? 0.5 + Math.max(0, 4.6 - point.y) * 0.04
            : 0.3 + Math.max(0, 3.5 - point.y) * 0.055
        if (radial.length() < minimumReach) {
          if (radial.lengthSq() < 0.0001) radial.set(Math.cos(curlSide * Math.PI), 0, Math.sin(curlSide * Math.PI))
          else radial.normalize()
          tangent.addScaledVector(radial, depth >= 3 ? 0.026 : 0.008).normalize()
          radial.setLength(minimumReach)
          point.x = radial.x
          point.z = radial.z
        }
      }
      points.push(point.clone())
      if (point.y < 0.04) break
    }
    return points
  }

  const addBranch = (points: THREE.Vector3[], radius: number, endRadius: number, depth: number, group: number, role: Branch['role'] = 'branch', seed = 0, parent = -1) => {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
    const branch = { curve, radius, endRadius, depth, length: curve.getLength(), group, role, seed, parent }
    branches.push(branch)
    for (const point of points) {
      maxY = Math.max(maxY, point.y)
      maxRadius = Math.max(maxRadius, Math.hypot(point.x, point.z))
    }
    return branch
  }

  const scatterBlossoms = (branch: Branch, seed: number, extra = 0) => {
    const count = (branch.depth === 4 ? 24 : branch.depth === 3 ? 13 : 2) + extra
    const sparseSpray = branch.depth >= 3 && random(seed * 61) < 0.28
    const clusterCount = sparseSpray ? 1 : branch.depth === 4
      ? 3 + (random(seed * 3 + 7) > 0.48 ? 1 : 0)
      : branch.depth === 3 ? 2 : 1
    const clusterSize = sparseSpray ? (branch.depth === 4 ? 5 : 3) : Math.ceil(count / clusterCount)
    for (let index = 0; index < count; index++) {
      const cluster = Math.floor(index / clusterSize)
      const localIndex = index - cluster * clusterSize
      const localCount = Math.min(clusterSize, count - cluster * clusterSize)
      const clusterCenter = sparseSpray ? 0.58 + random(seed * 67) * 0.24 : (cluster + 0.5) / clusterCount
      const clusterSpread = branch.depth === 4 ? 0.15 : branch.depth === 3 ? 0.2 : 0.32
      const scattered = sparseSpray && localIndex >= clusterSize
      const at = scattered
        ? THREE.MathUtils.clamp(0.08 + ((index - clusterSize + 0.5) / Math.max(1, count - clusterSize)) * 0.84 + (random(seed * 71 + index) - 0.5) * 0.05, 0.055, 0.97)
        : THREE.MathUtils.clamp(
          clusterCenter + ((localIndex + 0.5) / localCount - 0.5) * clusterSpread + (random(seed * 17 + index * 3) - 0.5) * 0.026,
          0.055,
          0.97,
        )
      const anchor = branch.curve.getPointAt(at)
      const tangent = branch.curve.getTangentAt(at).normalize()
      const reference = Math.abs(tangent.y) > 0.94 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
      const side = new THREE.Vector3().crossVectors(tangent, reference).normalize()
      const up = new THREE.Vector3().crossVectors(side, tangent).normalize()
      const clusterAngle = random(seed * 23 + cluster * 7) * Math.PI * 2
      const angle = scattered ? random(seed * 19 + index * 5) * Math.PI * 2 : clusterAngle + (random(seed * 19 + index * 5) - 0.5) * 1.45
      const spread = 0.012 + random(seed * 23 + index * 7) * 0.032
      const point = anchor.clone()
        .addScaledVector(side, Math.cos(angle) * spread)
        .addScaledVector(up, Math.sin(angle) * spread)
      const normal = tangent.clone().multiplyScalar((random(seed * 29 + index) - 0.5) * 0.8)
        .addScaledVector(side, Math.cos(angle))
        .addScaledVector(up, Math.sin(angle))
        .normalize()
      candidates.push({
        anchor,
        point,
        quaternion: new THREE.Quaternion(),
        normal,
        scale: 0.09 + random(seed * 31 + index * 11) * 0.065,
        openness: 0.78 + random(seed * 43 + index * 7) * 0.22,
        bloomDay: 49 + random(seed * 37 + index * 13) * 25,
        tint: random(seed * 41 + index * 17),
        group: branch.group,
      })
    }
  }

  const grow = (parent: Branch, parentIndex: number, seed: number) => {
    if (parent.depth >= 4) return
    const forkRoll = random(seed * 5)
    const forks = parent.depth === 1
      ? (forkRoll < 0.38 ? 4 : 3)
      : forkRoll < 0.28 ? 4 : forkRoll < 0.84 ? 3 : 2
    for (let index = 0; index < forks; index++) {
      const continuation = index === 0 && random(seed * 7 + index) < (parent.depth === 1 ? 0.82 : parent.depth === 2 ? 0.62 : 0.38)
      const at = continuation
        ? 0.36 + random(seed * 17 + index) * 0.24
        : THREE.MathUtils.clamp(0.24 + 0.72 * ((index - 0.35 + random(seed * 7 + index) * 0.55) / forks), 0.18, 0.94)
      const start = parent.curve.getPointAt(at)
      const tangent = parent.curve.getTangentAt(at).normalize()
      const reference = Math.abs(tangent.y) > 0.94 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
      const side = new THREE.Vector3().crossVectors(tangent, reference).normalize()
      const up = new THREE.Vector3().crossVectors(side, tangent).normalize()
      const azimuth = golden * parent.depth * 1.7 + index * 2.41 + random(seed * 11 + index) * 1.32
      const pitch = THREE.MathUtils.degToRad(continuation
        ? 20 + random(seed * 13 + index) * 18
        : parent.depth === 1
          ? 46 + random(seed * 13 + index) * 32
          : parent.depth === 2
            ? 40 + random(seed * 13 + index) * 34
            : 47 + random(seed * 13 + index) * 35)
      const direction = tangent.clone().multiplyScalar(Math.cos(pitch))
        .addScaledVector(side, Math.sin(pitch) * Math.cos(azimuth))
        .addScaledVector(up, Math.sin(pitch) * Math.sin(azimuth))
        .normalize()
      const axis = groupAxes[parent.group] ?? new THREE.Vector3(0, 1, 0)
      const rightCrown = start.x > 0.65 && start.y > 2.2 && parent.depth >= 2
      direction.lerp(axis, rightCrown ? 0.07 : parent.depth === 1 ? 0.16 : parent.depth === 2 ? 0.23 : 0.17).normalize()
      if (parent.depth >= 3 && start.y < 5.25) {
        const radial = new THREE.Vector3(start.x, 0, start.z)
        if (radial.lengthSq() > 0.02) {
          radial.normalize()
          if (direction.dot(radial) < 0.12) direction.addScaledVector(radial, 0.2).normalize()
        }
      }
      direction.y += (random(seed * 31 + index) - (parent.depth >= 3 ? 0.58 : 0.5)) * (parent.depth >= 3 ? 0.3 : 0.17)
      if (rightCrown) {
        direction.y += (random(seed * 47 + index * 3) - 0.48) * 0.44
        direction.z += (random(seed * 53 + index * 7) - 0.5) * 0.32
        direction.x *= 0.94
      }
      direction.normalize()
      const lengthScale = parent.depth === 1
        ? (continuation ? 0.76 + random(seed * 19 + index) * 0.12 : 0.64 + random(seed * 19 + index) * 0.18)
        : parent.depth === 2
          ? (continuation ? 0.8 + random(seed * 19 + index) * 0.1 : 0.62 + random(seed * 19 + index) * 0.2)
          : (continuation ? 0.78 + random(seed * 19 + index) * 0.1 : 0.6 + random(seed * 19 + index) * 0.2)
      const length = parent.length * lengthScale
      const attachmentTaper = THREE.MathUtils.lerp(0.96, 0.82, at)
      const radius = Math.max(
        0.0024,
        parent.radius * attachmentTaper * (
          continuation
            ? 0.76 + random(seed * 23 + index) * 0.08
            : 0.68 + random(seed * 23 + index) * 0.1
        ),
      )
      const child = addBranch(samplePath(start, direction, length, parent.depth + 1), radius, Math.max(0.0012, radius * (0.22 + random(seed * 29 + index) * 0.1)), parent.depth + 1, parent.group, 'branch', seed * 3 + index + 1, parentIndex)
      grow(child, branches.length - 1, seed * 3 + index + 1)
    }
  }

  const trunkPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.1, 0.68, 0.04),
    new THREE.Vector3(0.08, 1.38, -0.06),
    new THREE.Vector3(-0.11, 2.14, 0.08),
    new THREE.Vector3(0.12, 2.86, -0.04),
    new THREE.Vector3(-0.06, 3.55, 0.03),
    new THREE.Vector3(0.03, 3.78, -0.02),
  ]
  const trunk = addBranch(trunkPoints, 0.3, 0.065, 0, 0, 'trunk')

  const rootSpecs = [
    [0.2, 0.92, 0.22], [1.38, 0.86, -0.18], [2.72, 1.02, 0.2],
    [3.94, 0.78, -0.2], [5.16, 0.94, 0.18], [5.84, 0.56, -0.12],
  ]
  rootSpecs.forEach(([angle, length, bend], index) => {
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    const lateral = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(bend)
    const points = [
      radial.clone().multiplyScalar(0.11).setY(0.27),
      radial.clone().multiplyScalar(0.27).addScaledVector(lateral, 0.12).setY(0.16),
      radial.clone().multiplyScalar(length * 0.54).addScaledVector(lateral, 0.42).setY(0.075),
      radial.clone().multiplyScalar(length * 0.84).addScaledVector(lateral, 0.78).setY(0.028),
      radial.clone().multiplyScalar(length).add(lateral).setY(0.016),
    ]
    addBranch(points, 0.15 - index * 0.004, 0.014, 0, 0, 'root')
  })

  const primarySpecs = [
    { at: 0.39, azimuth: 2.62, pitch: 31, length: 2.9 },
    { at: 0.46, azimuth: 0.12, pitch: 38, length: 2.55 },
    { at: 0.55, azimuth: 3.68, pitch: 47, length: 1.9 },
    { at: 0.62, azimuth: 1.12, pitch: 34, length: 2.25 },
    { at: 0.71, azimuth: 4.72, pitch: 51, length: 1.65 },
    { at: 0.8, azimuth: 5.62, pitch: 57, length: 1.45 },
    { at: 0.67, azimuth: 2.05, pitch: 43, length: 1.7 },
  ]
  primarySpecs.forEach(({ at, azimuth, pitch, length }, index) => {
    const start = trunk.curve.getPointAt(at)
    const tangent = trunk.curve.getTangentAt(at).normalize()
    const outward = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth))
    const direction = outward.add(new THREE.Vector3(0, Math.tan(THREE.MathUtils.degToRad(pitch)), 0)).normalize()
    direction.lerp(tangent, 0.16).normalize()
    const radius = branchRadiusAt(trunk, 0, at) * 0.56
    const branch = addBranch(samplePath(start, direction, length, 1), radius, radius * 0.34, 1, index)
    groupAxes[index] = branch.curve.getPointAt(1).sub(start).normalize()
    grow(branch, branches.length - 1, index + 11)
  })

  const top = trunk.curve.getPointAt(1)
  const leader = addBranch(samplePath(top, new THREE.Vector3(0.12, 1, -0.08), 1.25, 1), 0.075, 0.022, 1, 7)
  groupAxes[7] = new THREE.Vector3(0.12, 1, -0.08).normalize()
  grow(leader, branches.length - 1, 71)

  const parentIndexes = new Set(branches.map(branch => branch.parent).filter(index => index >= 0))
  const centralLeaves = branches
    .map((branch, index) => ({ branch, index }))
    .filter(({ branch, index }) => branch.depth === 4 && !parentIndexes.has(index) && Math.hypot(branch.curve.getPointAt(0).x, branch.curve.getPointAt(0).z) < 1.05)
    .map(({ branch, index }) => {
      let nearest = Infinity
      for (const t of [0.45, 0.65, 0.85]) {
        const point = branch.curve.getPointAt(t)
        branches.forEach((other, otherIndex) => {
          if (otherIndex === index || otherIndex === branch.parent || other.depth > 3) return
          for (const u of [0.2, 0.5, 0.8]) {
            nearest = Math.min(nearest, point.distanceTo(other.curve.getPointAt(u)))
          }
        })
      }
      const start = branch.curve.getPointAt(0)
      return { index, parent: branch.parent, nearest, radial: Math.hypot(start.x, start.z) }
    })
    .filter(item => item.nearest < 0.07)
    .sort((a, b) => a.nearest - b.nearest || a.radial - b.radial)
  const prunedIndexes = new Set<number>()
  const prunedParents = new Set<number>()
  for (const item of centralLeaves) {
    if (prunedIndexes.size >= 3 || prunedParents.has(item.parent)) continue
    prunedIndexes.add(item.index)
    prunedParents.add(item.parent)
  }
  const retainedBranches = branches.filter((_, index) => !prunedIndexes.has(index))
  const baseBlossomCount = retainedBranches.reduce((sum, branch) => sum + (branch.depth === 4 ? 24 : branch.depth === 3 ? 13 : branch.depth === 2 ? 2 : 0), 0)
  const outerLeafIndexes = retainedBranches
    .map((branch, index) => ({ branch, index }))
    .filter(({ branch }) => branch.depth === 4 && Math.hypot(branch.curve.getPointAt(0).x, branch.curve.getPointAt(0).z) > 1.45)
    .map(({ index }) => index)
  const extraBlossoms = new Map<number, number>()
  let remainingBlossoms = 1800 - baseBlossomCount
  for (let offset = 0; offset < outerLeafIndexes.length && remainingBlossoms > 0; offset++) {
    const index = outerLeafIndexes[offset]
    const extra = Math.min(3, remainingBlossoms)
    extraBlossoms.set(index, extra)
    remainingBlossoms -= extra
  }
  retainedBranches.forEach((branch, index) => {
    if (branch.depth >= 2) scatterBlossoms(branch, branch.seed, extraBlossoms.get(index) ?? 0)
  })

  const centers = Array.from({ length: 8 }, () => new THREE.Vector3())
  const counts = new Array(8).fill(0)
  candidates.forEach(blossom => {
    centers[blossom.group].add(blossom.point)
    counts[blossom.group]++
  })
  centers.forEach((center, index) => center.multiplyScalar(1 / Math.max(1, counts[index])))

  candidates.forEach((blossom, index) => {
    const normal = blossom.point.clone().sub(centers[blossom.group])
    if (normal.lengthSq() < 0.0001) normal.copy(blossom.normal)
    normal.y += 0.12
    blossom.normal.copy(normal.normalize())
    blossom.quaternion.setFromEuler(new THREE.Euler(
      (random(index + 910) - 0.5) * 0.72,
      (random(index + 930) - 0.5) * 0.72,
      random(index + 800) * Math.PI * 2,
    ))
  })

  const addressableIndexes = new Set(Array.from({ length: 81 }, (_, index) => Math.round(index / 80 * (candidates.length - 1))))
  const addressable = Array.from(addressableIndexes, (index, order) => ({
    ...candidates[index],
    recordDay: order + 1,
    bloomDay: 50 + order / 80 * 24,
  }))
  const remaining = candidates.filter((_, index) => !addressableIndexes.has(index))
  const decorativeCount = Math.min(1719, remaining.length)
  const occupiedCells = new Map<string, THREE.Vector3[]>()
  const cellSize = 0.1
  const cellKey = (point: THREE.Vector3) => `${Math.floor(point.x / cellSize)},${Math.floor(point.y / cellSize)},${Math.floor(point.z / cellSize)}`
  const fits = (point: THREE.Vector3, minimumDistance: number) => {
    const cx = Math.floor(point.x / cellSize)
    const cy = Math.floor(point.y / cellSize)
    const cz = Math.floor(point.z / cellSize)
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (let z = cz - 1; z <= cz + 1; z++) {
          for (const occupied of occupiedCells.get(`${x},${y},${z}`) ?? []) {
            if (occupied.distanceToSquared(point) < minimumDistance * minimumDistance) return false
          }
        }
      }
    }
    return true
  }
  const occupy = (point: THREE.Vector3) => {
    const key = cellKey(point)
    const cell = occupiedCells.get(key) ?? []
    cell.push(point)
    occupiedCells.set(key, cell)
  }
  addressable.forEach(blossom => occupy(blossom.point))
  const orderedRemaining = remaining
    .map((blossom, index) => ({ blossom, index, order: random(index * 19 + 1201) }))
    .sort((a, b) => a.order - b.order)
  const decorative: Blossom[] = []
  const selectedIndexes = new Set<number>()
  for (const minimumDistance of [0.082, 0.062, 0.045, 0]) {
    for (const { blossom, index } of orderedRemaining) {
      if (decorative.length >= decorativeCount) break
      if (selectedIndexes.has(index) || !fits(blossom.point, minimumDistance)) continue
      decorative.push(blossom)
      selectedIndexes.add(index)
      occupy(blossom.point)
    }
    if (decorative.length >= decorativeCount) break
  }
  return { branches: retainedBranches, blossoms: [...addressable, ...decorative], fit: { height: maxY, radius: maxRadius } }
})()

