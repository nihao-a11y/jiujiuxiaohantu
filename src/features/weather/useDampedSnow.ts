import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'

export interface SnowLevel {
  value: number
}

export function useDampedSnow(target: number) {
  const level = useRef<SnowLevel>({ value: target })
  useFrame((_, delta) => {
    const next = THREE.MathUtils.damp(level.current.value, target, 0.42, Math.min(delta, 0.05))
    level.current.value = Math.abs(next - target) < 0.0001 ? target : next
  })
  return level
}
