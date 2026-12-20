// Local 2-Player Side-by-Side Split-Screen Race manager.
// P1 (LEFT half, LEFT lane l = -1.65): W/A/S/D + Left Shift (Nitro) + Space (Handbrake)
// P2 (RIGHT half, RIGHT lane l = +1.65): Arrow Keys + Right Shift (Nitro) + Numpad0/Slash (Handbrake)

import { Drive } from './drive.js'
import { MAPS, mapById, mapIndexById } from './maps.js'
import { carMeta, extendedLineup } from './catalog.js'
import { weatherNames } from './climate.js'
import { clamp, LENGTH } from './route.js'

const { abs, max } = Math

export class SplitRace {
  constructor(app) {
    this.app = app
    this.active = false
    this.finished = false
    this.winner = 0
    this.p1Car = 3       // Apex GT3 RS default
    this.p2Car = 4       // Solstice Hyper X default
    this.mapId = MAPS[0].id
    this.weather = 0
    this.sky = 0
    this.countdownEnd = 0
    this.p2 = new Drive((type, data) => {
      if (type === 'finish' && this.active) this.checkFinish()
    })
    this.p2.trafficEnabled = false
    this.p2.select(this.p2Car)
  }

  get locked() {
    return this.active && this.countdownEnd > Date.now()
  }

  async start() {
    const a = this.app
    const map = mapById(this.mapId)
    this.active = true
    this.finished = false
    this.winner = 0
    this.countdownEnd = Date.now() + 3400
    a.splitView = true
    a.prefs.weather = this.weather
    a.prefs.sky = this.sky
    a.activeMap = map
    a.prefs.mapId = map.id

    // Ensure P1 is using chosen P1 car and P2 is using chosen P2 car
    if (a.state.carId !== this.p1Car) {
      await a.select(this.p1Car)
    }

    // Spawn BOTH cars strictly SIDE BY SIDE at the exact same starting station
    const s1 = a.state
    s1.courseStart = map.start
    s1.courseEnd = map.end
    s1.trafficEnabled = false
    s1.reset(map.start, 'drive')
    s1.l = -1.65 // Player 1 STRICTLY on LEFT lane

    const s2 = this.p2
    s2.carId = this.p2Car
    s2.courseStart = map.start
    s2.courseEnd = map.end
    s2.trafficEnabled = false
    s2.weather = this.weather
    s2.reset(map.start, 'drive')
    s2.select(this.p2Car)
    s2.l = 1.65  // Player 2 STRICTLY on RIGHT lane

    a.applyPrefs()
    a.game.crashes.reset()
    a.game.trails.reset()
    a.game.leaves.reset()
    a.game.force = true
    a.menu.close()
    a.audio.cue('confirm')
    a.hud.toast(`${map.name} · 2P Side-by-Side Race`, 2.4)
  }

  step(in1, in2, dt) {
    if (!this.active) return
    const a = this.app
    const s1 = a.state
    const s2 = this.p2

    // Countdown gate
    if (this.countdownEnd > 0) {
      const rem = this.countdownEnd - Date.now()
      const flag = document.getElementById('duoCount')
      if (flag) {
        const text = rem > 2600 ? 'READY' : rem > 0 ? String(Math.ceil(rem / 1000)) : rem > -850 ? 'GO!' : ''
        if (flag.textContent !== text) {
          flag.textContent = text
          if (text) a.audio.cue(text === 'GO!' ? 'confirm' : 'tap')
        }
        flag.hidden = !text
      }
      if (rem < -850) this.countdownEnd = 0
      if (rem > 0) return
    }

    // Advance Player 2 physics independently with P2 inputs
    if (!s2.finished) {
      s2.tick(in2)
      if (s2.wrecked && s2.wreckTime > 2.2) {
        s2.recover()
        s2.l = 1.65
      }
    }

    // Light non-sticky bumper-to-bumper side-by-side contact guard
    const dd = s2.d - s1.d
    const dl = s2.l - s1.l
    if (abs(dd) < 4.5 && abs(dl) < 1.98) {
      const push = (1.98 - abs(dl)) * 0.5
      const dir = dl >= 0 ? 1 : -1
      s1.l = clamp(s1.l - dir * push, -3.45, 3.45)
      s2.l = clamp(s2.l + dir * push, -3.45, 3.45)
      const avgLat = (s1.lat + s2.lat) * 0.5
      s1.lat = avgLat - dir * 0.25
      s2.lat = avgLat + dir * 0.25
    }

    this.checkFinish()
  }

  checkFinish() {
    const s1 = this.app.state
    const s2 = this.p2
    if (!this.finished && (s1.finished || s2.finished)) {
      this.finished = true
      if (s1.finished && s2.finished) {
        this.winner = s1.timing <= s2.timing ? 1 : 2
      } else {
        this.winner = s1.finished ? 1 : 2
      }
      this.app.audio.cue('confirm')
      this.app.menu.show('splitFinish')
    }
  }

  exit() {
    const a = this.app
    this.active = false
    this.finished = false
    this.countdownEnd = 0
    const flag = document.getElementById('duoCount')
    if (flag) flag.hidden = true
    a.state.trafficEnabled = a.prefs.traffic
    a.game.removeP2?.()
    a.hud.hideSplit?.()
    a.applyPrefs()
  }

  getComparison() {
    const a = this.app
    const s1 = a.state
    const s2 = this.p2
    const map = mapById(this.mapId)
    const start = map.start, end = map.end ?? LENGTH
    const span = max(1, end - start)
    const gapM = s1.d - s2.d
    const avgSpd = max(10, (abs(s1.vel) + abs(s2.vel)) * 0.5)
    return {
      active: true,
      mode: 'local',
      start,
      end,
      p1: {
        label: 'P1',
        name: carMeta(s1.carId).name,
        carId: s1.carId,
        tint: a.prefs.paints[s1.carId],
        design: a.prefs.designs[s1.carId],
        d: s1.d,
        prog: clamp((s1.d - start) / span, 0, 1),
        speed: s1.kmh,
        gear: s1.gear,
        rpmPct: clamp(s1.rpm / max(1, s1.maxRPM), 0, 1),
        nitro: clamp((s1.turbo ?? 100) / (s1.turboCap || 100), 0, 1),
        boosting: !!s1.boosting,
        peak: s1.peak,
        time: s1.timing,
        finished: s1.finished,
        state: s1
      },
      p2: {
        label: 'P2',
        name: carMeta(s2.carId).name,
        carId: s2.carId,
        tint: a.prefs.paints[s2.carId],
        design: a.prefs.designs[s2.carId],
        d: s2.d,
        prog: clamp((s2.d - start) / span, 0, 1),
        speed: s2.kmh,
        gear: s2.gear,
        rpmPct: clamp(s2.rpm / max(1, s2.maxRPM), 0, 1),
        nitro: clamp((s2.turbo ?? 100) / (s2.turboCap || 100), 0, 1),
        boosting: !!s2.boosting,
        peak: s2.peak,
        time: s2.timing,
        finished: s2.finished,
        state: s2
      },
      gapM,
      gapS: gapM / avgSpd,
      leader: gapM >= 0.35 ? 1 : gapM <= -0.35 ? 2 : 0,
      time: max(s1.timing || 0, s2.timing || 0)
    }
  }

  act(name, step = 1) {
    if (name === 'p1car') {
      this.p1Car = (this.p1Car + step + extendedLineup.length) % extendedLineup.length
    } else if (name === 'p2car') {
      this.p2Car = (this.p2Car + step + extendedLineup.length) % extendedLineup.length
    } else if (name === 'swap') {
      const tmp = this.p1Car; this.p1Car = this.p2Car; this.p2Car = tmp
    } else if (name === 'map') {
      const idx = (mapIndexById(this.mapId) + step + MAPS.length) % MAPS.length
      this.mapId = MAPS[idx].id
      this.weather = MAPS[idx].weather
      this.sky = MAPS[idx].sky
    } else if (name === 'weather') {
      this.weather = (this.weather + step + weatherNames.length) % weatherNames.length
    } else if (name === 'sky') {
      this.sky = (this.sky + step + 4) % 4
    } else if (name === 'start') {
      this.start()
      return
    } else if (name === 'exit') {
      this.exit()
      this.app.menu.show('pause')
      return
    }
    this.app.menu.build()
  }

  markup(adjust) {
    const map = mapById(this.mapId)
    const skyNames = ['Journey', 'Afternoon', 'Sunset', 'Night']
    const c1 = carMeta(this.p1Car)
    const c2 = carMeta(this.p2Car)
    return `<div class="stack splitSetup">
      <div class="splitCards">
        <div class="splitCard p1">
          <span class="spTag">P1 · LEFT LANE</span>
          <b>${c1.name}</b>
          <small>${c1.cls} ${c1.pi} · ${c1.power} hp · ${c1.drivetrain}</small>
          <div class="spKeys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <kbd>L-Shift</kbd> Nitro <kbd>Space</kbd> Drift</div>
        </div>
        <div class="splitCard p2">
          <span class="spTag">P2 · RIGHT LANE</span>
          <b>${c2.name}</b>
          <small>${c2.cls} ${c2.pi} · ${c2.power} hp · ${c2.drivetrain}</small>
          <div class="spKeys"><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> <kbd>R-Shift</kbd> Nitro <kbd>Num 0</kbd> Drift</div>
        </div>
      </div>
      ${adjust('split-p1car', 'Player 1 Car (Left)', c1.name, 'car')}
      ${adjust('split-p2car', 'Player 2 Car (Right)', c2.name, 'car')}
      ${adjust('split-map', 'Track', map.name, 'pin')}
      ${adjust('split-weather', 'Weather', weatherNames[this.weather], 'sun')}
      ${adjust('split-sky', 'Lighting', skyNames[this.sky], 'view')}
      <button class="row" data-action="split-swap"><span class="ordinal">⇄</span><span>Swap Left / Right Cars</span></button>
      <button class="row entry ctaRow" data-action="split-start"><span class="ordinal">GO</span><span>Launch Side-by-Side Race</span></button>
    </div>`
  }

  finishMarkup() {
    const cmp = this.getComparison()
    const imp = this.app.prefs.imperial
    const spd = k => Math.round(k * (imp ? 0.621371 : 1)) + (imp ? ' mph' : ' km/h')
    const fmt = t => Number.isFinite(t) && t > 0 ? t.toFixed(2) + ' s' : '—'
    const winLabel = this.winner === 1 ? `P1 Wins · ${cmp.p1.name}` : `P2 Wins · ${cmp.p2.name}`
    return `<div class="stack splitFinish">
      <div class="kicker">Head-to-Head Result</div>
      <div class="subhead winBanner p${this.winner}">${winLabel}</div>
      <div class="splitCards">
        <div class="splitCard p1 ${this.winner === 1 ? 'won' : ''}">
          <span class="spTag">P1 · LEFT</span>
          <b>${cmp.p1.name}</b>
          <small>Time: ${cmp.p1.finished ? fmt(cmp.p1.time) : 'DNF'}</small>
          <small>Peak: ${spd(cmp.p1.peak)}</small>
        </div>
        <div class="splitCard p2 ${this.winner === 2 ? 'won' : ''}">
          <span class="spTag">P2 · RIGHT</span>
          <b>${cmp.p2.name}</b>
          <small>Time: ${cmp.p2.finished ? fmt(cmp.p2.time) : 'DNF'}</small>
          <small>Peak: ${spd(cmp.p2.peak)}</small>
        </div>
      </div>
      <button class="row entry ctaRow" data-action="split-start"><span class="ordinal">↻</span><span>Rematch Side-by-Side</span></button>
      <button class="row" data-action="split-swap"><span class="ordinal">⇄</span><span>Swap Cars</span></button>
      <button class="row" data-action="split-exit"><span class="ordinal">×</span><span>Return to Solo</span></button>
    </div>`
  }
}

// Builds consistent Left (P1 Host) | Right (P2 First Guest) comparison state for online/tab Party races.
export function getPartyComparison(app) {
  const party = app.party
  if (!party?.inSession || !party.net || party.remoteCars.size === 0) return null
  const s = app.state
  const p = app.prefs
  const members = Array.from(party.net.members.values())
  const host = members.find(m => m.isHost) || members[0]
  const guest = members.find(m => m.id !== host?.id)
  if (!host || !guest) return null

  const pack = m => {
    const isMe = m.id === party.net.selfId
    if (isMe) {
      return {
        label: m.isHost ? 'P1' : 'P2',
        name: m.name || (m.isHost ? 'Host' : 'Guest'),
        carName: carMeta(s.carId).name,
        carId: s.carId,
        tint: p.paints[s.carId],
        design: p.designs[s.carId],
        d: s.d,
        speed: s.kmh,
        gear: s.gear,
        rpmPct: clamp(s.rpm / max(1, s.maxRPM), 0, 1),
        nitro: clamp((s.turbo ?? 100) / (s.turboCap || 100), 0, 1),
        boosting: !!s.boosting,
        isMe: true,
        state: s
      }
    }
    const rc = party.remoteCars.get(m.id)
    if (!rc) return null
    return {
      label: m.isHost ? 'P1' : 'P2',
      name: m.name || (m.isHost ? 'Host' : 'Guest'),
      carName: carMeta(rc.carId).name,
      carId: rc.carId,
      tint: rc.tint,
      design: rc.design,
      d: rc.d,
      speed: abs(rc.speed || 0) * 3.6,
      gear: 1,
      rpmPct: 0.5,
      nitro: clamp(rc.turboPct ?? 1, 0, 1),
      boosting: (rc.boostLevel || 0) > 0.25,
      isMe: false,
      state: {
        d: rc.d, l: rc.l, vel: rc.speed || 0, yaw: rc.yaw || 0,
        steer: rc.steer || 0, pitch: rc.pitch || 0, roll: rc.roll || 0, heave: rc.heave || 0,
        brakeLight: rc.brakeLight || 0, reverseLight: rc.reverseLight || 0,
        boostLevel: rc.boostLevel || 0, boostBurst: rc.boostBurst || 0,
        time: s.time || 0, rearWheel: (rc.travel || 0) / 0.35, frontWheel: (rc.travel || 0) / 0.35,
        lamps: 0, ride: null
      }
    }
  }

  const p1 = pack(host)
  const p2 = pack(guest)
  if (!p1 || !p2) return null
  const map = mapById(party.settings.mapId)
  const start = map.start, end = map.end ?? LENGTH
  const span = max(1, end - start)
  p1.prog = clamp((p1.d - start) / span, 0, 1)
  p2.prog = clamp((p2.d - start) / span, 0, 1)
  const gapM = p1.d - p2.d
  const avgSpd = max(10, (p1.speed + p2.speed) / 7.2)
  return {
    active: true,
    mode: 'party',
    start,
    end,
    p1,
    p2,
    gapM,
    gapS: gapM / avgSpd,
    leader: gapM >= 0.35 ? 1 : gapM <= -0.35 ? 2 : 0,
    time: s.timing || 0
  }
}
