/**
 * VELOCE Desktop v4.0 — Reflection Physics, Downforce/Tire-Temp Model,
 * Rolling Rewind Buffer, Speed Traps & Drift Chain Events.
 */

export const REFLECTION_MODES = {
  standard: { label: 'Clear Day',    sheenOpacity: 0.08, vignette: 0.16, bloom: 'brightness(1.02) contrast(1.02)' },
  wet:      { label: 'Wet Tarmac',   sheenOpacity: 0.24, vignette: 0.24, bloom: 'brightness(1.04) contrast(1.10) saturate(1.12)' },
  golden:   { label: 'Golden Hour',  sheenOpacity: 0.18, vignette: 0.20, bloom: 'sepia(0.16) saturate(1.22) contrast(1.06)' },
  night:    { label: 'Midnight Neon',sheenOpacity: 0.28, vignette: 0.34, bloom: 'contrast(1.14) saturate(1.20) brightness(0.95)' }
}

/**
 * Compute real-time aerodynamic downforce, tire temperature, and estimated G-load.
 */
export function computeAeroPhysics(speedKmh, prevSpeedKmh = 0, dt = 0.016, tuning = {}, surfaceMode = 'standard') {
  const vMs = Math.max(0, speedKmh) / 3.6
  const aeroScale = 0.7 + ((tuning.aeroDownforce ?? 60) / 100) * 0.75
  const downforceKg = +(0.042 * vMs * vMs * aeroScale).toFixed(1)
  const rawG = dt > 0 ? ((speedKmh - prevSpeedKmh) / 3.6) / dt / 9.81 : 0
  const longitudinalG = +Math.max(-2.5, Math.min(2.5, rawG)).toFixed(2)
  const baseGrip = surfaceMode === 'wet' ? 0.86 : surfaceMode === 'night' ? 0.94 : 1.0
  const effectiveGrip = +Math.max(0.4, baseGrip + downforceKg * 0.0012).toFixed(3)
  const tireTempC = Math.round(42 + Math.min(68, (speedKmh / 400) * 58 + Math.abs(longitudinalG) * 14))
  return { downforceKg, longitudinalG, effectiveGrip, tireTempC }
}

/**
 * Rolling 10-second rewind checkpoint ring buffer.
 */
export class RewindBuffer {
  constructor(maxSeconds = 10, sampleHz = 4) {
    this.maxItems = Math.max(4, maxSeconds * sampleHz)
    this.minIntervalMs = Math.round(1000 / sampleHz)
    this.lastAt = 0
    this.items = []
  }

  push(snapshot, nowMs = Date.now()) {
    if (nowMs - this.lastAt < this.minIntervalMs) return false
    this.lastAt = nowMs
    this.items.push({ ...snapshot, t: nowMs })
    if (this.items.length > this.maxItems) this.items.shift()
    return true
  }

  rewind(steps = 8) {
    if (!this.items.length) return null
    const targetIdx = Math.max(0, this.items.length - 1 - Math.max(1, steps))
    const snap = this.items[targetIdx]
    this.items.length = targetIdx
    return snap
  }

  get size() {
    return this.items.length
  }
}

/**
 * Tracks Speed Trap personal records & continuous high-speed chains.
 */
export class EventTracker {
  constructor(initialBestTrap = 0) {
    this.bestTrapKmh = initialBestTrap
    this.chainScore = 0
    this.chainActive = false
    this.lastTrapAt = 0
  }

  step(speedKmh, dt, nowMs = Date.now()) {
    const events = []
    if (speedKmh >= 180) {
      this.chainActive = true
      this.chainScore += speedKmh * dt * (speedKmh >= 300 ? 18 : 8)
    } else if (this.chainActive && speedKmh < 120) {
      const banked = Math.round(this.chainScore)
      if (banked >= 1500) events.push({ kind: 'chain_banked', score: banked, cr: Math.round(banked * 0.5) })
      this.chainScore = 0
      this.chainActive = false
    }
    if (speedKmh > this.bestTrapKmh + 5 && speedKmh >= 160 && nowMs - this.lastTrapAt > 4000) {
      this.bestTrapKmh = Math.round(speedKmh)
      this.lastTrapAt = nowMs
      events.push({ kind: 'speed_trap', speed: this.bestTrapKmh, cr: Math.round(this.bestTrapKmh * 30) })
    }
    return events
  }
}

/**
 * Mounts lightweight GPU-accelerated wet-road reflection sheen & boost chromatic flare.
 */
export function createReflectionFXLayer() {
  if (typeof document === 'undefined') return { setMode() {}, update() {} }
  const layer = document.createElement('div')
  layer.className = 'vd-fx-layer'
  layer.innerHTML = `<div class="vd-fx-sheen"></div><div class="vd-fx-vignette"></div>`
  document.body.appendChild(layer)
  const sheen = layer.querySelector('.vd-fx-sheen')
  const vig = layer.querySelector('.vd-fx-vignette')
  let mode = 'standard'
  const applyMode = (m) => {
    const cfg = REFLECTION_MODES[m] || REFLECTION_MODES.standard
    mode = m
    sheen.style.opacity = String(cfg.sheenOpacity)
    vig.style.opacity = String(cfg.vignette)
    layer.dataset.mode = m
  }
  applyMode('standard')
  return {
    get mode() { return mode },
    setMode: applyMode,
    update(speedKmh, boosting) {
      const cfg = REFLECTION_MODES[mode] || REFLECTION_MODES.standard
      const speedFactor = Math.min(1, speedKmh / 360)
      sheen.style.opacity = String(+(cfg.sheenOpacity + speedFactor * 0.08 + (boosting ? 0.08 : 0)).toFixed(3))
      vig.style.opacity = String(+(cfg.vignette + speedFactor * 0.14 + (boosting ? 0.12 : 0)).toFixed(3))
    }
  }
}