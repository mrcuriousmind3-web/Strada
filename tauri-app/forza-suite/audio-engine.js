/**
 * VELOCE Desktop v3.0 — Real-Time Web Audio Synthesizer
 * Synthesizes multi-harmonic engine tone, turbo spool whine, blow-off valve flutter,
 * gear-shift exhaust crackle, hover-turbine hum, and aerodynamic wind rush.
 * Zero external audio files needed — ultra-lightweight for laptops & desktops.
 */

export const ENGINE_PROFILES = {
  v8:     { baseHz: 52, harmonics: [1, 2, 3, 4],     filterHz: 620,  turboGain: 0.08, hover: false },
  v10:    { baseHz: 68, harmonics: [1, 1.5, 2.5, 4], filterHz: 940,  turboGain: 0.09, hover: false },
  v12:    { baseHz: 76, harmonics: [1, 2, 3, 5],     filterHz: 1120, turboGain: 0.07, hover: false },
  v16:    { baseHz: 88, harmonics: [1, 1.5, 3, 4.5], filterHz: 1280, turboGain: 0.14, hover: false },
  ev:     { baseHz: 140, harmonics: [1, 2, 4],       filterHz: 1800, turboGain: 0.11, hover: false },
  hover:  { baseHz: 110, harmonics: [1, 1.25, 2],    filterHz: 780,  turboGain: 0.12, hover: true  }
}

export function enginePitchHz(profileKey, speedKmh, gear = 1) {
  const p = ENGINE_PROFILES[profileKey] || ENGINE_PROFILES.v8
  const g = Math.max(1, Math.min(8, Number(gear) || 1))
  const gearFactor = 1 + (speedKmh / (52 * g + 28)) * 2.15
  return Math.max(36, Math.min(920, p.baseHz * gearFactor))
}

export class DesktopAudioEngine {
  constructor() {
    this.ctx = null
    this.master = null
    this.oscs = []
    this.turboOsc = null
    this.turboGain = null
    this.windGain = null
    this.filter = null
    this.enabled = false
    this.volume = 0.25
    this.profile = 'v8'
    this.lastGear = 1
    this.lastBoost = false
  }

  init() {
    if (this.ctx || typeof window === 'undefined') return
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 640
    filter.connect(master)

    const prof = ENGINE_PROFILES[this.profile] || ENGINE_PROFILES.v8
    const oscs = prof.harmonics.map((mult, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = prof.hover ? 'sine' : idx === 0 ? 'sawtooth' : 'triangle'
      o.frequency.value = prof.baseHz * mult
      g.gain.value = 0.22 / (idx + 1)
      o.connect(g)
      g.connect(filter)
      o.start()
      return { o, g, mult }
    })

    // Turbo spool whine
    const turboOsc = ctx.createOscillator()
    const turboGain = ctx.createGain()
    turboOsc.type = 'sine'
    turboOsc.frequency.value = 1200
    turboGain.gain.value = 0
    turboOsc.connect(turboGain)
    turboGain.connect(master)
    turboOsc.start()

    // Wind rush noise buffer
    const bufLen = ctx.sampleRate * 1.5
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate)
    const data = noiseBuf.getChannelData(0)
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1
    const windSrc = ctx.createBufferSource()
    windSrc.buffer = noiseBuf
    windSrc.loop = true
    const windFilter = ctx.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.frequency.value = 520
    windFilter.Q.value = 0.7
    const windGain = ctx.createGain()
    windGain.gain.value = 0
    windSrc.connect(windFilter)
    windFilter.connect(windGain)
    windGain.connect(master)
    windSrc.start()

    this.ctx = ctx
    this.master = master
    this.filter = filter
    this.oscs = oscs
    this.turboOsc = turboOsc
    this.turboGain = turboGain
    this.windGain = windGain
    this.noiseBuf = noiseBuf
  }

  setProfile(key) {
    if (!ENGINE_PROFILES[key]) return
    this.profile = key
    if (this.ctx && this.filter) {
      this.filter.frequency.setTargetAtTime(ENGINE_PROFILES[key].filterHz, this.ctx.currentTime, 0.08)
    }
  }

  setEnabled(on) {
    this.enabled = !!on
    if (this.enabled) {
      this.init()
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {})
    }
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.08)
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0))
    if (this.ctx && this.master && this.enabled) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05)
    }
  }

  triggerBurst(kind = 'shift') {
    if (!this.ctx || !this.enabled || !this.noiseBuf) return
    const now = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = this.ctx.createBiquadFilter()
    const g = this.ctx.createGain()
    if (kind === 'bov') {
      // Turbo blow-off valve "psshhh" flutter
      f.type = 'bandpass'; f.frequency.setValueAtTime(2400, now); f.frequency.exponentialRampToValueAtTime(680, now + 0.28); f.Q.value = 3.2
      g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.30)
    } else {
      // Exhaust gear-shift pop/crackle
      f.type = 'lowpass'; f.frequency.setValueAtTime(420, now)
      g.gain.setValueAtTime(0.24, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    }
    src.connect(f); f.connect(g); g.connect(this.master)
    src.start(now); src.stop(now + 0.32)
  }

  update(speedKmh, gear = 1, boosting = false) {
    if (!this.ctx || !this.enabled) return
    const now = this.ctx.currentTime
    const prof = ENGINE_PROFILES[this.profile] || ENGINE_PROFILES.v8
    const hz = enginePitchHz(this.profile, speedKmh, gear)
    for (const item of this.oscs) {
      item.o.frequency.setTargetAtTime(hz * item.mult, now, 0.04)
    }
    this.filter.frequency.setTargetAtTime(prof.filterHz * (0.6 + Math.min(1.6, speedKmh / 220)), now, 0.06)
    const turboLevel = boosting ? 1 : Math.min(0.65, speedKmh / 360)
    this.turboOsc.frequency.setTargetAtTime(950 + turboLevel * 2100, now, 0.05)
    this.turboGain.gain.setTargetAtTime(prof.turboGain * turboLevel, now, 0.05)
    this.windGain.gain.setTargetAtTime(Math.min(0.22, (speedKmh / 420) * 0.22), now, 0.08)

    if (gear !== this.lastGear && speedKmh > 35) {
      this.triggerBurst('shift')
      this.lastGear = gear
    }
    if (this.lastBoost && !boosting && speedKmh > 50) {
      this.triggerBurst('bov')
    }
    this.lastBoost = boosting
  }
}