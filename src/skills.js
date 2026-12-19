// Forza Horizon-inspired skill chains, XP, Credits (CR), and Driver Level.
// Persists cleanly to localStorage.

const SAVE_KEY = 'veloce-profile-v1'

export class SkillBook {
  constructor(staging = false) {
    this.staging = staging
    this.xp = 0
    this.credits = 25000
    this.bestChain = 0
    this.totalWins = 0
    this.totalDrives = 0
    this.mapBests = {} // mapId -> best seconds
    this.load()
    this.resetChain()
    this.lastEvent = null // { label, pts, time }
    this.bankFlash = null // { total, mult, time }
  }
  get level() {
    return Math.floor(Math.sqrt(this.xp / 250)) + 1
  }
  get levelProgress() {
    const lv = this.level
    const floor = (lv - 1) * (lv - 1) * 250
    const next = lv * lv * 250
    return Math.max(0, Math.min(1, (this.xp - floor) / Math.max(1, next - floor)))
  }
  load() {
    if (this.staging) return
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY))
      if (!d) return
      if (Number.isFinite(d.xp)) this.xp = Math.max(0, d.xp)
      if (Number.isFinite(d.credits)) this.credits = Math.max(0, d.credits)
      if (Number.isFinite(d.bestChain)) this.bestChain = Math.max(0, d.bestChain)
      if (Number.isFinite(d.totalWins)) this.totalWins = Math.max(0, d.totalWins)
      if (Number.isFinite(d.totalDrives)) this.totalDrives = Math.max(0, d.totalDrives)
      if (d.mapBests && typeof d.mapBests === 'object') this.mapBests = d.mapBests
    } catch {}
  }
  save() {
    if (this.staging) return
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        xp: Math.round(this.xp),
        credits: Math.round(this.credits),
        bestChain: Math.round(this.bestChain),
        totalWins: this.totalWins,
        totalDrives: this.totalDrives,
        mapBests: this.mapBests
      }))
    } catch {}
  }
  resetChain() {
    this.score = 0
    this.mult = 1
    this.timer = 0
    this.driftAcc = 0
    this.speedAcc = 0
    this.boostAcc = 0
    this.airAcc = 0
    this.tags = []
  }
  add(label, pts, boostMult = false) {
    if (pts <= 0) return
    this.score += pts
    this.timer = 4.2
    if (boostMult || this.score > this.mult * this.mult * 900) {
      this.mult = Math.min(5, this.mult + (boostMult ? 1 : 0.25))
    }
    this.lastEvent = { label, pts: Math.round(pts), time: performance.now() }
    if (!this.tags.includes(label)) {
      this.tags.unshift(label)
      if (this.tags.length > 3) this.tags.length = 3
    }
  }
  bank() {
    const mult = Math.floor(this.mult)
    const total = Math.round(this.score * mult)
    if (total >= 100) {
      this.xp += Math.round(total * 0.25)
      this.credits += Math.round(total * 0.5)
      if (total > this.bestChain) this.bestChain = total
      this.bankFlash = { total, mult, time: performance.now() }
      this.save()
    }
    this.resetChain()
  }
  breakChain() {
    if (this.score > 150) {
      this.bankFlash = { broken: true, total: 0, mult: 1, time: performance.now() }
    }
    this.resetChain()
  }
  awardEvent(map, place = 1, time = null) {
    let xp = map?.xpReward ?? 1000
    let cr = map?.crReward ?? 5000
    if (place === 1) {
      this.totalWins++
      xp = Math.round(xp * 1.4)
      cr = Math.round(cr * 1.5)
    } else if (place === 2) {
      xp = Math.round(xp * 1.1)
      cr = Math.round(cr * 1.15)
    }
    this.totalDrives++
    this.xp += xp
    this.credits += cr
    if (map?.id && time > 0 && (!this.mapBests[map.id] || time < this.mapBests[map.id])) {
      this.mapBests[map.id] = time
    }
    this.save()
    return { xp, cr }
  }
  tick(s, dt) {
    if (s.wrecked) {
      this.breakChain()
      return
    }
    if (this.timer > 0) {
      this.timer -= dt
      if (this.timer <= 0) this.bank()
    }
    if (!s.started || s.finished) return
    const speed = s.kmh
    // Drift detection
    if (speed > 45 && Math.abs(s.rearSlip || 0) > 0.14) {
      this.driftAcc += dt * (1 + Math.abs(s.rearSlip) * 3)
      if (this.driftAcc > 0.45) {
        this.driftAcc = 0
        this.add(Math.abs(s.rearSlip) > 0.28 ? 'Great Drift' : 'Drift', Math.round(120 + speed * 1.4), Math.abs(s.rearSlip) > 0.34)
      }
    } else {
      this.driftAcc = Math.max(0, this.driftAcc - dt)
    }
    // Speed skill
    if (speed > 200) {
      this.speedAcc += dt
      if (this.speedAcc > 1.6) {
        this.speedAcc = 0
        this.add(speed > 290 ? 'Ultimate Speed' : speed > 245 ? 'Awesome Speed' : 'Speed', Math.round(speed * 1.2))
      }
    }
    // Turbo surge skill
    if (s.boosting && speed > 100) {
      this.boostAcc += dt
      if (this.boostAcc > 0.85) {
        this.boostAcc = 0
        this.add('Nitro Surge', Math.round(180 + speed * 0.8), true)
      }
    }
    // Crest / light air
    if ((s.normalG ?? 1) < 0.78 && speed > 90) {
      this.airAcc += dt
      if (this.airAcc > 0.28) {
        this.airAcc = 0
        this.add('Crest Air', 260, true)
      }
    }
  }
  pass(gap) {
    if (gap < 2.35) this.add('Near Miss', 350, true)
    else this.add('Clean Pass', 160)
  }
  snapshot() {
    if (this.score <= 0 && (!this.bankFlash || performance.now() - this.bankFlash.time > 1800)) return null
    return {
      score: Math.round(this.score),
      mult: Math.floor(this.mult),
      total: Math.round(this.score * Math.floor(this.mult)),
      tags: this.tags,
      last: this.lastEvent && performance.now() - this.lastEvent.time < 1200 ? this.lastEvent : null,
      flash: this.bankFlash && performance.now() - this.bankFlash.time < 1700 ? this.bankFlash : null,
      ratio: Math.max(0, Math.min(1, this.timer / 4.2))
    }
  }
}
