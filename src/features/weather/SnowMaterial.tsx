import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { useDampedSnow } from './useDampedSnow'
import type { SnowLevel } from './useDampedSnow'

// PORTABLE SNOW: opaque accumulation that melts by settling into its host surface.
export function SnowMaterial({ snow, level: suppliedLevel, baseCoverage = 0 }: { snow?: number; level?: RefObject<SnowLevel>; baseCoverage?: number }) {
  const internalLevel = useDampedSnow(snow ?? 0)
  const level = suppliedLevel ?? internalLevel
  const baseCoverageUniformRef = useRef({ value: baseCoverage })
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  const material = useMemo(() => {
    const value = new THREE.MeshStandardMaterial({
      color: '#f6f8f7',
      roughness: 0.96,
      metalness: 0,
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
    })
    value.onBeforeCompile = shader => {
      shader.uniforms.snowAmount = level.current
      shader.uniforms.snowBaseCoverage = baseCoverageUniformRef.current
      shader.vertexShader = `attribute vec3 aSnowBase;
        attribute vec3 aSnowOffset;
        attribute float aMeltThreshold;
        uniform float snowAmount;
        uniform float snowBaseCoverage;
      ` + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `float patchPresence = smoothstep(aMeltThreshold, aMeltThreshold + 0.24, snowAmount);
        float settledPresence = smoothstep(0.006, 0.03, snowAmount);
        float snowPresence = settledPresence * mix(snowBaseCoverage, 1.0, patchPresence);
        vec3 transformed = aSnowBase + aSnowOffset * snowPresence;`)
    }
    value.customProgramCacheKey = () => 'plum-sculpted-snow-v13'
    return value
  }, [level])
  useEffect(() => { baseCoverageUniformRef.current.value = baseCoverage }, [baseCoverage])
  useFrame(() => {
    if (materialRef.current) materialRef.current.visible = level.current.value > 0.006
  })
  useEffect(() => () => material.dispose(), [material])
  return <primitive ref={materialRef} object={material} attach="material" />
}
