import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export interface SnowOverlayMaterialProps {
  material: THREE.MeshStandardMaterial
  snow: number
  depth?: number
  coverage?: number
  noiseScale?: number
  normalThreshold?: number
  color?: THREE.ColorRepresentation
}

// PORTABLE MATERIAL: clones the host PBR material and adds a world-space snow shell.
export function SnowOverlayMaterial({
  material,
  snow,
  depth = 0.045,
  coverage = 0.92,
  noiseScale = 0.72,
  normalThreshold = 0.18,
  color = '#f4f7f5',
}: SnowOverlayMaterialProps) {
  const snowUniformRef = useRef({ value: snow })
  const targetSnowRef = useRef({ value: snow })
  const depthUniformRef = useRef({ value: depth })
  const coverageUniformRef = useRef({ value: coverage })
  const noiseScaleUniformRef = useRef({ value: noiseScale })
  const normalThresholdUniformRef = useRef({ value: normalThreshold })
  const colorUniformRef = useRef({ value: new THREE.Color(color) })
  const overlay = useMemo(() => {
    const value = material.clone()
    const baseOnBeforeCompile = value.onBeforeCompile
    const baseProgramCacheKey = material.customProgramCacheKey()
    value.onBeforeCompile = (shader, renderer) => {
      baseOnBeforeCompile.call(value, shader, renderer)
      shader.uniforms.uSnowAmount = snowUniformRef.current
      shader.uniforms.uSnowDepth = depthUniformRef.current
      shader.uniforms.uSnowCoverage = coverageUniformRef.current
      shader.uniforms.uSnowNoiseScale = noiseScaleUniformRef.current
      shader.uniforms.uSnowNormalThreshold = normalThresholdUniformRef.current
      shader.uniforms.uSnowColor = colorUniformRef.current
      shader.vertexShader = `uniform float uSnowAmount;
        uniform float uSnowDepth;
        uniform float uSnowCoverage;
        uniform float uSnowNoiseScale;
        uniform float uSnowNormalThreshold;
        varying float vSnowMask;
        float snowHash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float snowNoise(vec3 p) {
          vec3 cell = floor(p);
          vec3 fraction = fract(p);
          fraction = fraction * fraction * (3.0 - 2.0 * fraction);
          return mix(
            mix(mix(snowHash(cell), snowHash(cell + vec3(1, 0, 0)), fraction.x),
                mix(snowHash(cell + vec3(0, 1, 0)), snowHash(cell + vec3(1, 1, 0)), fraction.x), fraction.y),
            mix(mix(snowHash(cell + vec3(0, 0, 1)), snowHash(cell + vec3(1, 0, 1)), fraction.x),
                mix(snowHash(cell + vec3(0, 1, 1)), snowHash(cell + vec3(1, 1, 1)), fraction.x), fraction.y),
            fraction.z
          );
        }
      ` + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
        vec3 snowWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 snowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        float snowMacro = snowNoise(snowWorldPosition * uSnowNoiseScale);
        float snowDetail = snowNoise(snowWorldPosition * uSnowNoiseScale * 3.7 + vec3(17.3, 8.1, 3.7));
        float snowPatch = smoothstep(0.34, 0.72, snowMacro * 0.78 + snowDetail * 0.22);
        float snowFacing = smoothstep(uSnowNormalThreshold, uSnowNormalThreshold + 0.42, snowWorldNormal.y);
        vSnowMask = snowPatch * snowFacing * smoothstep(0.015, 0.22, uSnowAmount) * uSnowCoverage;
        transformed += objectNormal * uSnowDepth * vSnowMask;
      `)
      shader.fragmentShader = `uniform vec3 uSnowColor;
        varying float vSnowMask;
      ` + shader.fragmentShader
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, vSnowMask);
        `)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.98, vSnowMask);
        `)
    }
    value.customProgramCacheKey = () => JSON.stringify({
      base: baseProgramCacheKey,
      map: !!value.map,
      normalMap: !!value.normalMap,
      roughnessMap: !!value.roughnessMap,
      metalnessMap: !!value.metalnessMap,
      aoMap: !!value.aoMap,
      alphaMap: !!value.alphaMap,
      vertexColors: value.vertexColors,
      transparent: value.transparent,
      alphaTest: value.alphaTest,
      side: value.side,
      flatShading: value.flatShading,
    })
    return value
  }, [material])
  useEffect(() => { targetSnowRef.current.value = snow }, [snow])
  useEffect(() => { depthUniformRef.current.value = depth }, [depth])
  useEffect(() => { coverageUniformRef.current.value = coverage }, [coverage])
  useEffect(() => { noiseScaleUniformRef.current.value = noiseScale }, [noiseScale])
  useEffect(() => { normalThresholdUniformRef.current.value = normalThreshold }, [normalThreshold])
  useEffect(() => { colorUniformRef.current.value.set(color) }, [color])
  useFrame((_, delta) => {
    const current = snowUniformRef.current.value
    const target = targetSnowRef.current.value
    const next = THREE.MathUtils.damp(current, target, 2.4, delta)
    snowUniformRef.current.value = Math.abs(next - target) < 0.0005 ? target : next
  })
  useEffect(() => () => overlay.dispose(), [overlay])
  return <primitive object={overlay} attach="material" />
}
