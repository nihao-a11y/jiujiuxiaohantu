import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Blossom } from '../world/plum/treeModel'
import { seasonAt, useTimelineStore } from '../timeline/timelineStore'
import type { Weather } from '../timeline/timelineStore'
import { groundSurfaceHeightAt, snowAmountAt } from './snowProfile'

const DEFAULT_SNOW_COUNT = 1100
const PETAL_COUNT = 84
const PETAL_LITTER_COUNT = 220

export interface WeatherVolume {
  center: [number, number, number]
  size: [number, number, number]
}

export type SurfaceHeightSampler = (x: number, z: number, day: number) => number

export interface WeatherSystemProps {
  blossoms: Blossom[]
  day?: number
  weather?: Weather
  snowfall?: number
  snowCount?: number
  volume?: WeatherVolume
  surfaceHeightAt?: SurfaceHeightSampler
  litterBounds?: { minX: number; maxX: number; minZ: number; maxZ: number }
  windScale?: number
  petalAmount?: number
}

const DEFAULT_VOLUME: WeatherVolume = { center: [0, 3.7, 0], size: [14, 7.4, 10] }
const DEFAULT_LITTER_BOUNDS = { minX: -5.42, maxX: 5.42, minZ: -5.42, maxZ: 5.42 }
const defaultSurfaceHeightAt: SurfaceHeightSampler = (_x, _z, day) => groundSurfaceHeightAt(day)

function random(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

function smoothNoise(value: number) {
  const cell = Math.floor(value)
  const fraction = value - cell
  const blend = fraction * fraction * (3 - 2 * fraction)
  return THREE.MathUtils.lerp(random(cell + 17.3), random(cell + 91.7), blend)
}

function petalGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.bezierCurveTo(-0.035, 0.025, -0.05, 0.085, -0.006, 0.125)
  shape.bezierCurveTo(0.03, 0.15, 0.056, 0.1, 0.038, 0.056)
  shape.bezierCurveTo(0.025, 0.025, 0.01, 0.008, 0, 0)
  return new THREE.ShapeGeometry(shape, 5)
}

class SnowSimulation {
  private positionData: Float32Array
  readonly sizes: Float32Array
  private speedData: Float32Array
  readonly thresholds: Float32Array
  readonly seeds: Float32Array

  constructor(count: number, volume: WeatherVolume) {
    this.positionData = new Float32Array(count * 3)
    this.sizes = new Float32Array(count)
    this.speedData = new Float32Array(count)
    this.thresholds = new Float32Array(count)
    this.seeds = new Float32Array(count)
    const [centerX, centerY, centerZ] = volume.center
    const [sizeX, sizeY, sizeZ] = volume.size
    for (let index = 0; index < count; index++) {
      this.positionData[index * 3] = centerX + (random(index * 3 + 1) - 0.5) * sizeX
      this.positionData[index * 3 + 1] = centerY - sizeY * 0.5 + random(index * 7 + 2) * sizeY
      this.positionData[index * 3 + 2] = centerZ + (random(index * 11 + 3) - 0.5) * sizeZ
      this.sizes[index] = 2.4 + random(index * 13 + 4) * 4.4
      this.speedData[index] = 0.55 + random(index * 17 + 5) * 1.25
      this.thresholds[index] = random(index * 19 + 6) * 0.96
      this.seeds[index] = random(index * 23 + 8)
    }
  }

  get positions() { return this.positionData }
  seed(index: number) { return this.seeds[index] }
  speed(index: number) { return this.speedData[index] }
  setPosition(index: number, x: number, y: number, z: number) {
    const offset = index * 3
    this.positionData[offset] = x
    this.positionData[offset + 1] = y
    this.positionData[offset + 2] = z
  }
}

class PetalLitter {
  cursor = 0
  day = 1
  previousPhases = new Float32Array(PETAL_COUNT)
  items = Array.from({ length: PETAL_LITTER_COUNT }, () => ({
    x: 0,
    z: 0,
    yaw: 0,
    tilt: 0,
    scale: 0,
    born: -1000,
    life: 1,
    tint: 0,
  }))

  reset(day: number) {
    if (day < this.day || day === 1) {
      for (const item of this.items) item.born = -1000
      this.previousPhases.fill(0)
    }
    this.day = day
  }

  phase(index: number) {
    return this.previousPhases[index]
  }

  setPhase(index: number, phase: number) {
    this.previousPhases[index] = phase
  }

  deposit(index: number, time: number, day: number, emitter: Blossom, seed: number, x: number, z: number, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    const slot = this.cursor
    const item = this.items[slot]
    item.x = THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX)
    item.z = THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ)
    item.yaw = random(index * 37 + Math.floor(time)) * Math.PI * 2
    item.tilt = (random(index * 41 + Math.floor(time)) - 0.5) * 0.18
    item.scale = 0.62 + seed * 0.38
    item.born = time
    item.life = (34 + seed * 28) * (day > 63 ? 0.72 : 1)
    item.tint = emitter.tint
    this.cursor = (this.cursor + 1) % PETAL_LITTER_COUNT
    return slot
  }

  item(index: number) {
    return this.items[index]
  }
}

function petalColor(target: THREE.Color, tint: number) {
  if (tint < 0.25) target.set('#fff1ec')
  else if (tint < 0.7) target.set('#efbdb6')
  else target.set('#d98278')
}

// PORTABLE WEATHER: world-space snowfall volume, host surface sampling, and blossom-origin petal drift.
export function WeatherSystem({
  blossoms,
  day: controlledDay,
  weather: controlledWeather,
  snowfall: controlledSnowfall,
  snowCount = DEFAULT_SNOW_COUNT,
  volume = DEFAULT_VOLUME,
  surfaceHeightAt = defaultSurfaceHeightAt,
  litterBounds,
  windScale = 1,
  petalAmount: controlledPetalAmount,
}: WeatherSystemProps) {
  const storedDay = useTimelineStore(state => state.day)
  const storedWeather = useTimelineStore(state => state.records[state.scheme][state.day]?.weather ?? 'sunny')
  const day = controlledDay ?? storedDay
  const weather = controlledWeather ?? storedWeather
  const season = seasonAt(day)
  const snowRef = useRef<THREE.Points>(null)
  const petalRef = useRef<THREE.InstancedMesh>(null)
  const litterRef = useRef<THREE.InstancedMesh>(null)
  const litter = useMemo(() => new PetalLitter(), [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const color = useMemo(() => new THREE.Color(), [])
  const petals = useMemo(() => petalGeometry(), [])
  const [centerX, centerY, centerZ] = volume.center
  const [sizeX, sizeY, sizeZ] = volume.size
  const particleCount = Math.max(1, Math.round(snowCount))
  const snowSimulation = useMemo(() => new SnowSimulation(particleCount, {
    center: [centerX, centerY, centerZ],
    size: [sizeX, sizeY, sizeZ],
  }), [particleCount, centerX, centerY, centerZ, sizeX, sizeY, sizeZ])
  const activeLitterBounds = litterBounds ?? (volume === DEFAULT_VOLUME ? DEFAULT_LITTER_BOUNDS : {
    minX: centerX - sizeX * 0.5,
    maxX: centerX + sizeX * 0.5,
    minZ: centerZ - sizeZ * 0.5,
    maxZ: centerZ + sizeZ * 0.5,
  })
  const seasonalSnowfall = snowAmountAt(day)
  const snowfall = controlledSnowfall ?? (weather === 'snow'
    ? Math.max(0.94, seasonalSnowfall)
    : seasonalSnowfall * (weather === 'rain' ? 0.35 : weather === 'cloudy' ? 0.84 : 1))
  const emitters = useMemo(() => blossoms.filter(blossom =>
    blossom.bloomDay + 5 <= day && blossom.openness > 0.55,
  ), [blossoms, day])
  const petalAmount = controlledPetalAmount ?? (emitters.length ? THREE.MathUtils.smoothstep(season.bloom, 0.4, 0.82) : 0)
  const snowController = useMemo(() => {
    const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.6) },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aThreshold;
      attribute float aSeed;
      uniform float uPixelRatio;
      uniform float uIntensity;
      varying float vAlpha;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = aSize * uPixelRatio * (0.82 + uIntensity * 0.32) * (10.0 / max(1.0, -viewPosition.z));
        float reveal = smoothstep(aThreshold - 0.06, aThreshold + 0.025, uIntensity);
        vAlpha = reveal * (0.62 + aSeed * 0.38);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        vec2 point = gl_PointCoord - 0.5;
        float distanceToCenter = length(point);
        if (distanceToCenter > 0.5 || vAlpha < 0.01) discard;
        float softEdge = 1.0 - smoothstep(0.22, 0.5, distanceToCenter);
        float crystal = 0.82 + 0.18 * smoothstep(0.34, 0.0, abs(point.x) + abs(point.y));
        gl_FragColor = vec4(vec3(0.98, 0.99, 1.0) * crystal, softEdge * vAlpha * 0.92);
      }
    `,
    })
    return {
      material,
      setIntensity(value: number) { material.uniforms.uIntensity.value = value },
    }
  }, [])
  useEffect(() => () => {
    petals.dispose()
    snowController.material.dispose()
  }, [petals, snowController])
  useLayoutEffect(() => {
    if (!litterRef.current) return
    dummy.scale.setScalar(0)
    dummy.updateMatrix()
    for (let index = 0; index < PETAL_LITTER_COUNT; index++) litterRef.current.setMatrixAt(index, dummy.matrix)
    litterRef.current.instanceMatrix.needsUpdate = true
  }, [dummy])
  useEffect(() => {
    litter.reset(day)
  }, [day, litter])
  useEffect(() => {
    if (!petalRef.current || !emitters.length) return
    for (let index = 0; index < PETAL_COUNT; index++) {
      const emitter = emitters[index % emitters.length]
      petalColor(color, emitter.tint)
      petalRef.current.setColorAt(index, color)
    }
    if (petalRef.current.instanceColor) petalRef.current.instanceColor.needsUpdate = true
  }, [emitters, color])

  useFrame(({ clock }, delta) => {
    const time = clock.getElapsedTime()
    const step = Math.min(delta, 0.05)
    const storm = 0.58
      + smoothNoise(time * 0.13 + day * 1.71) * 0.52
      + smoothNoise(time * 0.037 + day * 2.93) * 0.22
    const liveSnowfall = Math.min(1, snowfall * storm)
    const minX = centerX - sizeX * 0.5
    const maxX = centerX + sizeX * 0.5
    const minZ = centerZ - sizeZ * 0.5
    const maxZ = centerZ + sizeZ * 0.5
    const topY = centerY + sizeY * 0.5
    const wind = (0.2 + storm * 0.38
      + smoothNoise(time * 0.09 + day * 0.83) * 0.3
      + Math.sin(time * 0.23 + day * 0.17) * 0.12
      + (weather === 'wind' ? 0.42 : 0)) * windScale
    snowController.setIntensity(liveSnowfall)
    if (snowRef.current && liveSnowfall > 0.005) {
      const attribute = snowRef.current.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let index = 0; index < particleCount; index++) {
        const offset = index * 3
        const seed = snowSimulation.seed(index)
        let x = snowSimulation.positions[offset] + (wind * 0.7 + Math.sin(time * (0.55 + seed * 0.5) + index * 1.7) * 0.18) * step
        let y = snowSimulation.positions[offset + 1] - snowSimulation.speed(index) * (0.66 + liveSnowfall * 0.7 + storm * 0.15) * step
        let z = snowSimulation.positions[offset + 2] + Math.sin(time * (0.38 + seed * 0.32) + index * 0.9) * 0.09 * step
        if (x > maxX) x = minX
        if (x < minX) x = maxX
        if (z > maxZ) z = minZ
        if (z < minZ) z = maxZ
        if (y < surfaceHeightAt(x, z, day) + 0.012) y = topY
        snowSimulation.setPosition(index, x, y, z)
      }
      attribute.array.set(snowSimulation.positions)
      attribute.needsUpdate = true
    }
    if (petalRef.current && emitters.length) {
      for (let index = 0; index < PETAL_COUNT; index++) {
        const seed = random(index * 23 + 11)
        const phase = (time * (0.052 + seed * 0.032) + random(index * 29 + 7)) % 1
        const emitter = emitters[index % emitters.length]
        const drift = phase * (1.2 + seed * 0.8)
        const landingX = THREE.MathUtils.clamp(
          emitter.point.x + wind * (1.2 + seed * 0.8) + Math.sin(9 + index) * 0.3,
          activeLitterBounds.minX,
          activeLitterBounds.maxX,
        )
        const landingZ = THREE.MathUtils.clamp(
          emitter.point.z + Math.cos(7 + index * 0.7) * 0.42,
          activeLitterBounds.minZ,
          activeLitterBounds.maxZ,
        )
        const landingY = surfaceHeightAt(landingX, landingZ, day)
        const fallDistance = Math.max(0, emitter.point.y - landingY - 0.02)
        dummy.position.set(
          THREE.MathUtils.clamp(emitter.point.x + wind * drift + Math.sin(phase * 9 + index) * 0.3 * phase, activeLitterBounds.minX, activeLitterBounds.maxX),
          emitter.point.y - Math.pow(phase, 1.28) * fallDistance,
          THREE.MathUtils.clamp(emitter.point.z + Math.cos(phase * 7 + index * 0.7) * 0.42 * phase, activeLitterBounds.minZ, activeLitterBounds.maxZ),
        )
        if (phase < litter.phase(index) && litterRef.current) {
          const slot = litter.deposit(index, time, day, emitter, seed, landingX, landingZ, activeLitterBounds)
          petalColor(color, litter.item(slot).tint)
          litterRef.current.setColorAt(slot, color)
        }
        litter.setPhase(index, phase)
        dummy.quaternion.copy(emitter.quaternion)
        dummy.rotateX(time * (0.7 + seed) + index)
        dummy.rotateY(time * (0.45 + seed * 0.6) + index * 0.3)
        dummy.rotateZ(Math.sin(time * 1.1 + index) * 0.8)
        const landingFade = 1 - THREE.MathUtils.smoothstep(phase, 0.94, 1)
        const scale = Math.max(0.001, petalAmount * (0.62 + seed * 0.5) * landingFade)
        dummy.scale.set(scale, scale, scale)
        dummy.updateMatrix()
        petalRef.current.setMatrixAt(index, dummy.matrix)
      }
      petalRef.current.instanceMatrix.needsUpdate = true
      if (litterRef.current?.instanceColor) litterRef.current.instanceColor.needsUpdate = true
    }
    if (litterRef.current) {
      for (let index = 0; index < PETAL_LITTER_COUNT; index++) {
        const item = litter.item(index)
        const age = time - item.born
        const decomposition = age > 0 ? THREE.MathUtils.smoothstep(age, item.life * 0.55, item.life) : 1
        const scale = age > 0 && age < item.life ? item.scale * (1 - decomposition) : 0
        dummy.position.set(item.x, surfaceHeightAt(item.x, item.z, day) + 0.007 - decomposition * 0.004, item.z)
        dummy.rotation.set(-Math.PI / 2 + item.tilt, item.yaw, item.tilt * 0.6)
        dummy.scale.setScalar(scale)
        dummy.updateMatrix()
        litterRef.current.setMatrixAt(index, dummy.matrix)
      }
      litterRef.current.instanceMatrix.needsUpdate = true
    }
  })

  return <>
    <points ref={snowRef} visible={snowfall > 0.005} geometry={undefined} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[snowSimulation.positions, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[snowSimulation.sizes, 1]} />
        <bufferAttribute attach="attributes-aThreshold" args={[snowSimulation.thresholds, 1]} />
        <bufferAttribute attach="attributes-aSeed" args={[snowSimulation.seeds, 1]} />
      </bufferGeometry>
      <primitive object={snowController.material} attach="material" />
    </points>
    <instancedMesh ref={petalRef} visible={petalAmount > 0 && emitters.length > 0} args={[petals, undefined, PETAL_COUNT]} frustumCulled={false}>
      <meshStandardMaterial color="#ffffff" roughness={0.72} side={THREE.DoubleSide} transparent opacity={0.94} depthWrite={false} />
    </instancedMesh>
    <instancedMesh ref={litterRef} args={[petals, undefined, PETAL_LITTER_COUNT]} frustumCulled={false} receiveShadow>
      <meshStandardMaterial color="#ffffff" roughness={0.92} side={THREE.DoubleSide} />
    </instancedMesh>
  </>
}
