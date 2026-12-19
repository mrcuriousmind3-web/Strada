// Veloce Turbo / Nitro boost simulation.
// Keeps state strictly serializable and zero-impact when inactive (boostInput=0)
// so original Strada physics invariants remain intact.

import { carMeta } from './catalog.js'
import { clamp } from './route.js'

export function resetTurbo(s) {
  const meta = carMeta(s.carId)
  s.turboCap = meta.turboCap ?? 100
  s.turbo = s.turboCap
  s.boosting = false
  s.boostLevel = 0      // smoothed 0..1 visual/audio level
  s.boostCooldown = 0   // brief pause after fully draining tank
  s.boostBurst = 0      // triggers blow-off valve audio & backfire pop
  s.boostEvents = 0
}

export function stepTurbo(s, wantBoost, dt) {
  if (s.turbo == null) resetTurbo(s)
  const meta = carMeta(s.carId)
  const cap = meta.turboCap ?? 100
  s.turboCap = cap
  if (s.turbo > cap) s.turbo = cap

  s.boostCooldown = Math.max(0, (s.boostCooldown || 0) - dt)
  s.boostBurst = Math.max(0, (s.boostBurst || 0) - dt * 3.8)

  const wasBoosting = !!s.boosting
  const forward = s.vel > 1.5 && s.gear > 0 && !s.wrecked && !s.finished && !s.autopilot
  const canBoost = forward && s.boostCooldown <= 0 && s.turbo > (wasBoosting ? 0.5 : 8)
  const active = !!wantBoost && canBoost

  if (active) {
    const drain = meta.turboDrain ?? 24
    s.turbo = Math.max(0, s.turbo - drain * dt)
    if (s.turbo <= 0.1) s.boostCooldown = 0.75
  } else {
    // Recharge from driving skill: drifting, high speed, braking regen, passive trickle
    const speed = Math.abs(s.vel)
    const driftCharge = s.slipRatio > 0.12 && speed > 10 ? 15 * Math.min(1, s.slipRatio * 1.35) : 0
    const speedCharge = speed > 44 ? Math.min(7, (speed - 44) * 0.24) : 0
    const brakeCharge = s.brake > 0.35 && speed > 16 ? 6.5 : 0
    const passive = s.racing || s.competing ? 3.2 : 4.8
    const rate = (driftCharge + speedCharge + brakeCharge + passive) * (meta.turboRecharge ?? 1)
    s.turbo = Math.min(cap, s.turbo + rate * dt)
  }

  s.boosting = active
  const target = active ? 1 : 0
  const rate = active ? 14 : 9
  s.boostLevel = (s.boostLevel || 0) + (target - (s.boostLevel || 0)) * (1 - Math.exp(-rate * dt))

  if (active && !wasBoosting) {
    s.boostEvents = (s.boostEvents || 0) + 1
    s.event?.('turboStart', s.turbo / cap)
  } else if (!active && wasBoosting) {
    s.boostBurst = 1
    s.event?.('turboRelease', s.turbo / cap)
  }
}

export function grantTurbo(s, amount) {
  if (s.turbo == null) resetTurbo(s)
  s.turbo = clamp(s.turbo + amount, 0, s.turboCap ?? 100)
}

export function turboThrustMultiplier(s) {
  if (!s.boosting) return 1
  const meta = carMeta(s.carId)
  return meta.turboPower ?? 1.42
}

export function turboTopBonusMs(s) {
  if (!s.boosting && (s.boostLevel || 0) < 0.05) return 0
  const meta = carMeta(s.carId)
  return ((meta.turboTopBonus ?? 42) * (s.boostLevel || 0)) / 3.6
}
