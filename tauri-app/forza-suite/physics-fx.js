/**
 * VELOCE Tauri v2 — Reflection Physics, Downforce/Tire-Temp Model,
 * Rolling Rewind Buffer, Speed Traps & Drift Chain Events.
 * Optimized to avoid full-screen CSS filter & blend-mode compositor stalls by default.
 */

export const REFLECTION_MODES = {
  standard: { label: 'Clear Day',    sheenOpacity: 0.0,  vignette: 0.0,  bloom: 'none' },
  wet:      { label: 'Wet Tarmac',   sheenOpacity: 0.16, vignette: 0.18, bloom: 'contrast(1.06) saturate(1.08)' },
  golden:   { label: 'Golden Hour',  sheenOpacity: 0.12, vignette: 0.15, bloom: 'sepia(0.14) saturate(1.18) contrast(1.04)' },
  night:    { label: 'Midnight Neon',sheenOpacity: 0.20, vignette: 0.26, bloom: 'contrast(1.10) saturate(1.14) brightness(0.96)' }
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
 * Mounts lightweight GPU-friendly FX layer. Hidden completely in default Clear Day
 * mode unless boosting, and quantized so opacity mutations don't trigger repaints every frame.
 */
export function createReflectionFXLayer() {
  if (typeof document === 'undefined') return { setMode() {}, setEnabled() {}, update() {} }
  const layer = document.createElement('div')
  layer.className = 'vd-fx-layer'
  layer.hidden = true
  layer.innerHTML = `<div class="vd-fx-sheen"></div><div class="vd-fx-vignette"></div>`
  document.body.appendChild(layer)
  const sheen = layer.querySelector('.vd-fx-sheen')
  const vig = layer.querySelector('.vd-fx-vignette')
  let mode = 'standard'
  let enabled = true
  let lastSheen = -1
  let lastVig = -1

  const writeOpacity = (s, v) => {
    const qs = Math.round(s * 25) / 25
    const qv = Math.round(v * 25) / 25
    const active = enabled && (qs > 0.01 || qv > 0.01)
    if (layer.hidden === active) layer.hidden = !active
    if (!active) return
    if (qs !== lastSheen) { lastSheen = qs; sheen.style.opacity = String(qs) }
    if (qv !== lastVig) { lastVig = qv; vig.style.opacity = String(qv) }
  }

  const applyMode = (m) => {
    const cfg = REFLECTION_MODES[m] || REFLECTION_MODES.standard
    mode = m
    layer.dataset.mode = m
    writeOpacity(cfg.sheenOpacity, cfg.vignette)
  }

  applyMode('standard')
  return {
    get mode() { return mode },
    setMode: applyMode,
    setEnabled(on) {
      enabled = !!on
      applyMode(mode)
    },
    update(speedKmh, boosting) {
      if (!enabled) {
        if (!layer.hidden) layer.hidden = true
        return
      }
      const cfg = REFLECTION_MODES[mode] || REFLECTION_MODES.standard
      if (mode === 'standard' && !boosting) {
        if (!layer.hidden) layer.hidden = true
        return
      }
      const speedFactor = Math.min(1, speedKmh / 360)
      const s = mode === 'standard' ? 0 : cfg.sheenOpacity + speedFactor * 0.06 + (boosting ? 0.06 : 0)
      const v = cfg.vignette + speedFactor * 0.08 + (boosting ? 0.14 : 0)
      writeOpacity(s, v)
    }
  }
}
