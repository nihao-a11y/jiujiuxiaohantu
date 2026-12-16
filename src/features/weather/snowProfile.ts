// PORTABLE WEATHER PROFILE: seasonal curves for falling, branch, and ground snow.
const SNOW_PROFILE = [
  { day: 1, amount: 0.14 },
  { day: 9, amount: 0.26 },
  { day: 18, amount: 0.5 },
  { day: 27, amount: 0.96 },
  { day: 36, amount: 1 },
  { day: 45, amount: 0.76 },
  { day: 54, amount: 0.36 },
  { day: 63, amount: 0.07 },
  { day: 72, amount: 0 },
  { day: 81, amount: 0 },
]

const GROUND_SNOW_PROFILE = [
  { day: 1, amount: 0 },
  { day: 9, amount: 0.12 },
  { day: 18, amount: 0.42 },
  { day: 27, amount: 0.86 },
  { day: 36, amount: 1 },
  { day: 45, amount: 0.9 },
  { day: 54, amount: 0.58 },
  { day: 63, amount: 0.24 },
  { day: 72, amount: 0.045 },
  { day: 81, amount: 0 },
]

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(value: number, min: number, max: number) {
  const x = clamp((value - min) / (max - min), 0, 1)
  return x * x * (3 - 2 * x)
}

function sampleProfile(day: number, profile: typeof SNOW_PROFILE) {
  const clamped = clamp(day, 1, 81)
  const nextIndex = profile.findIndex(item => item.day >= clamped)
  if (nextIndex <= 0) return profile[0].amount
  const from = profile[nextIndex - 1]
  const to = profile[nextIndex]
  return from.amount + (to.amount - from.amount) * smoothstep(clamped, from.day, to.day)
}

export function snowAmountAt(day: number) {
  return sampleProfile(day, SNOW_PROFILE)
}

export function branchSnowAmountAt(day: number) {
  return sampleProfile(day, GROUND_SNOW_PROFILE)
}

export function groundSnowAmountAt(day: number) {
  return sampleProfile(day, GROUND_SNOW_PROFILE)
}

export function groundSurfaceHeightAt(day: number) {
  return -0.052 + groundSnowAmountAt(day) * 0.13
}
