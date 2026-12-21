// Veloce Party & Open Multiplayer manager (up to 8 players).
// Integrates cleanly with Drive, Renderer, Menu, and HUD.

import { PartyNet, cleanCode, makeRoomCode } from './party-net.js'
import { scanCode } from './invite-qr.js'
import { MAPS, mapById, mapIndexById } from './maps.js'
import { carMeta, PI_CLASSES } from './catalog.js'
import { colours } from './motor.js'
import { weatherNames } from './climate.js'
import { icon } from './icons.js'
import { clamp, LENGTH } from './route.js'

const PROFILE_KEY = 'veloce-driver-profile-v1'
const BADGE_COLORS = ['#00d9ff', '#ff4d6d', '#34e6a3', '#ff9f1c', '#a855f7', '#4589ff', '#facc15', '#f472b6']
const QUICK_EMOTES = ['Nice!', 'Boost!', 'Race?', 'Wait up!', 'GG!']

const $=id=>document.getElementById(id)

function loadProfile() {
  try {
    const d = JSON.parse(localStorage.getItem(PROFILE_KEY))
    if (d?.name) return { name: String(d.name).slice(0, 16), color: d.color || BADGE_COLORS[0] }
  } catch {}
  return { name: 'Driver ' + Math.floor(100 + Math.random() * 899), color: BADGE_COLORS[Math.floor(Math.random() * BADGE_COLORS.length)] }
}

function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)) } catch {}
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

export class Party {
  constructor(app, staging = false) {
    this.app = app
    this.online = !staging
    this.profile = loadProfile()
    this.net = null
    this.active = false
    this.inSession = false
    this.joinCode = ''
    this.tab = 'party' // 'party' | 'browse'
    this.notice = ''
    this.busy = false
    this.publicLobbies = []
    this.loadingLobbies = false
    this.countdownEnd = 0
    this.remoteCars = new Map() // peerId -> traffic-compatible remote car object
    this.chatFeed = []          // [{ name, text, color, expires }]
    this.syncTimer = 0
    this.hbTimer = null
    this.settings = {
      mapId: MAPS[0].id,
      mode: 'race', // 'drive' | 'race'
      weather: 0,
      sky: 0,
      isPublic: true
    }

    // Check URL for ?party=CODE invite link
    if (this.online) {
      const q = new URLSearchParams(location.search)
      const invite = cleanCode(q.get('party'))
      if (invite.length === 6) {
        this.joinCode = invite
        this.pendingInvite = true
      }
    }
  }

  ready() {
    if (this.pendingInvite && this.online) {
      this.pendingInvite = false
      this.app.menu.show('party')
      this.join(this.joinCode)
    }
  }

  get myCard() {
    const { state: s, prefs: p } = this.app
    return {
      name: this.profile.name,
      color: this.profile.color,
      carId: s.carId,
      tint: p.paints[s.carId],
      design: [...p.designs[s.carId]]
    }
  }

  get inviteUrl() {
    return location.origin + location.pathname + '?party=' + (this.net?.code || '')
  }

  get isHost() {
    return this.net?.role === 'host'
  }

  get memberCount() {
    return this.net?.members.size ?? 0
  }

  async fetchLobbies() {
    this.loadingLobbies = true
    this.refresh()
    try {
      const res = await fetch('/api/party')
      if (res.ok) {
        const data = await res.json()
        this.publicLobbies = Array.isArray(data.rooms) ? data.rooms : []
      }
    } catch {
      this.publicLobbies = []
    } finally {
      this.loadingLobbies = false
      this.refresh()
    }
  }

  async reportLobby(action = 'heartbeat') {
    if (!this.isHost || !this.net?.code) return
    try {
      await fetch('/api/party', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          code: this.net.code,
          hostName: this.profile.name,
          mapId: this.settings.mapId,
          mode: this.settings.mode,
          weather: this.settings.weather,
          sky: this.settings.sky,
          count: this.net.members.size,
          max: 8,
          isPublic: this.settings.isPublic
        })
      })
    } catch {}
  }

  makeHandlers() {
    return {
      onUpdate: () => {
        if (this.net?.settings) this.settings = { ...this.settings, ...this.net.settings }
        this.syncMembersToCars()
        this.refresh()
      },
      onNotice: msg => {
        this.notice = msg
        this.refresh()
      },
      onRemoteState: (id, st) => this.applyRemoteState(id, st),
      onStart: (settings, startAt) => this.enterSession(settings, startAt),
      onRegroup: (d, l) => {
        const a = this.app, s = a.state
        if (!this.inSession) return
        s.d = clamp(d - 8, s.courseStart ?? 0, (s.courseEnd ?? LENGTH) - 6)
        s.l = clamp(l >= 0 ? -1.7 : 1.7, -2.8, 2.8)
        s.vel = s.sideVel = s.rot = s.yaw = 0
        a.hud.toast('Regrouped with party host', 1.8)
      },
      onChat: msg => {
        this.chatFeed.push({ name: msg.name, text: msg.text, color: msg.color, expires: performance.now() + 5500 })
        if (this.chatFeed.length > 4) this.chatFeed.shift()
        this.app.audio.cue('tap')
        if (!this.app.menu.page) this.app.hud.toast(`${msg.name}: ${msg.text}`, 2.8)
        this.refresh()
      },
      onClosed: reason => {
        this.leave(reason)
      }
    }
  }

  async create() {
    if (this.busy || this.net) return
    this.busy = true
    this.notice = ''
    this.refresh()
    const code = makeRoomCode()
    this.settings.weather = this.app.prefs.weather
    this.settings.sky = this.app.prefs.sky
    this.settings.mapId = this.app.activeMap?.id || MAPS[0].id
    const net = this.net = new PartyNet(this.makeHandlers())
    try {
      await net.openHost(code, this.myCard, this.settings)
      this.active = true
      await this.reportLobby('register')
      this.hbTimer = setInterval(() => this.reportLobby('heartbeat'), 25000)
      this.app.audio.cue('confirm')
    } catch (e) {
      net.close()
      this.net = null
      this.notice = 'Could not create party: ' + (e.message || 'network error')
    } finally {
      this.busy = false
      this.refresh()
    }
  }

  async join(codeInput) {
    if (this.busy || this.net) return
    const code = cleanCode(codeInput || $('partyCode')?.value || this.joinCode)
    if (code.length < 4) {
      this.notice = 'Enter a 6-character party code.'
      this.refresh()
      return
    }
    this.busy = true
    this.notice = ''
    this.joinCode = code
    this.refresh()
    const net = this.net = new PartyNet(this.makeHandlers())
    try {
      await net.joinGuest(code, this.myCard)
      this.active = true
      this.app.audio.cue('confirm')
    } catch (e) {
      net.close()
      this.net = null
      this.notice = e.message === 'host-unreachable'
        ? 'Could not reach party ' + code + '. Check the code or ask the host to stay on the lobby.'
        : 'Connection failed. Try again.'
    } finally {
      this.busy = false
      this.refresh()
    }
  }

  startSession() {
    if (!this.isHost || !this.net) return
    const startAt = Date.now() + 3400
    this.net.updateSettings(this.settings)
    this.net.sendStart(startAt)
    this.enterSession(this.settings, startAt)
    this.reportLobby('heartbeat')
  }

  enterSession(settings, startAt) {
    const a = this.app
    this.settings = { ...this.settings, ...settings }
    const map = mapById(this.settings.mapId)
    this.inSession = true
    this.countdownEnd = startAt
    a.prefs.weather = this.settings.weather
    a.prefs.sky = this.settings.sky
    a.selectMap(map.id, false)

    // Assign even side-by-side grid slots: Host (P1) strictly LEFT (-1.45), first Guest (P2) strictly RIGHT (+1.45)
    const members = Array.from(this.net.members.values())
    const ordered = [
      ...members.filter(m => m.isHost),
      ...members.filter(m => !m.isHost).sort((x, y) => x.id.localeCompare(y.id))
    ].map(m => m.id)
    const slot = Math.max(0, ordered.indexOf(this.net.selfId))
    const startD = map.start + Math.floor(slot / 2) * 8.0
    const startL = slot % 2 === 0 ? -1.45 : 1.45

    a.state.partyActive = true
    a.restart(startD, 'drive')
    a.state.courseStart = map.start
    a.state.courseEnd = map.end
    a.state.l = startL
    a.state.trafficEnabled = this.settings.mode !== 'race' && a.prefs.traffic
    this.syncTimer = 0.2 // Broadcast starting grid slot immediately so cars sit side-by-side on frame 1
    a.applyPrefs()
    this.syncMembersToCars()
    a.audio.cue('confirm')
    a.hud.toast(map.name + ' · Party ' + (this.settings.mode === 'race' ? 'Race' : 'Free Roam'), 2.6)
  }

  syncMembersToCars() {
    if (!this.net) return
    const alive = new Set()
    for (const [id, m] of this.net.members) {
      if (id === this.net.selfId) continue
      alive.add(id)
      let car = this.remoteCars.get(id)
      if (!car) {
        car = {
          id: carMeta(m.carId).modelId,
          carId: m.carId,
          variant: carMeta(m.carId).modelId,
          tint: m.tint ?? 0,
          design: m.design ?? [0, 0, 0],
          name: m.name || 'Driver',
          color: m.color || '#00d9ff',
          remote: true,
          partyPeer: true,
          sign: 1,
          active: false,
          d: 0, l: 1.6, speed: 0, sideVel: 0, yaw: 0, rot: 0, steer: 0,
          pitch: 0, roll: 0, heave: 0, airY: 0, airPitch: 0, travel: 0,
          brake: 0, brakeLight: 0, reverseLight: 0,
          boostLevel: 0, boostBurst: 0,
          wrecked: false, finished: false, finishTime: null,
          target: null
        }
        this.remoteCars.set(id, car)
      }
      car.name = m.name || 'Driver'
      car.color = m.color || '#00d9ff'
      car.carId = m.carId ?? 0
      car.id = carMeta(car.carId).modelId
      car.variant = car.id
      car.tint = m.tint ?? 0
      car.design = m.design ?? [0, 0, 0]
    }
    for (const id of this.remoteCars.keys()) {
      if (!alive.has(id)) this.remoteCars.delete(id)
    }
  }

  applyRemoteState(id, st) {
    if (!st) return
    let car = this.remoteCars.get(id)
    if (!car) {
      this.syncMembersToCars()
      car = this.remoteCars.get(id)
      if (!car) return
    }
    car.carId = st.c ?? car.carId
    car.id = carMeta(car.carId).modelId
    car.variant = car.id
    car.tint = st.ti ?? car.tint
    car.design = st.de ?? car.design
    car.target = { ...st, at: performance.now() }
    if (!car.active) {
      car.d = st.d; car.l = st.l; car.speed = st.v; car.yaw = st.y
      car.active = true
    }
    car.finished = !!st.fn
    car.finishTime = st.ft ?? null
    car.wrecked = !!st.wr
    car.boostLevel = st.bo ?? 0
    car.boostBurst = st.bb ?? 0
    car.turboPct = st.tr ?? 1
  }

  tick(s, dt) {
    if (!this.active || !this.net) return

    // Countdown gate
    if (this.inSession && this.countdownEnd > 0) {
      const rem = this.countdownEnd - Date.now()
      const flag = $('duoCount')
      if (flag) {
        const text = rem > 2600 ? 'READY' : rem > 0 ? String(Math.ceil(rem / 1000)) : rem > -900 ? 'GO!' : ''
        if (flag.textContent !== text) {
          flag.textContent = text
          if (text) this.app.audio.cue(text === 'GO!' ? 'confirm' : 'tap')
        }
        flag.hidden = !text
      }
      if (rem < -900) this.countdownEnd = 0
    }

    // Smooth remote cars & inject into s.nearby for rendering & minimap
    const now = performance.now()
    for (const car of this.remoteCars.values()) {
      const t = car.target
      if (!t || now - t.at > 8000) { car.active = false; continue }
      const age = Math.min(0.25, (now - t.at) * 0.001)
      const predD = t.d + (t.v || 0) * age
      const k = 1 - Math.exp(-12 * Math.max(0.008, dt))
      car.d += (predD - car.d) * k
      car.l += (t.l - car.l) * k
      car.speed += (t.v - car.speed) * k
      car.yaw += (t.y - car.yaw) * k
      car.steer += ((t.st || 0) - car.steer) * k
      car.pitch += ((t.pi || 0) - car.pitch) * k
      car.roll += ((t.ro || 0) - car.roll) * k
      car.heave += ((t.he || 0) - car.heave) * k
      car.airY = (car.airY || 0) + (((t.ay || 0) - (car.airY || 0)) * k)
      car.airPitch = (car.airPitch || 0) + (((t.ap || 0) - (car.airPitch || 0)) * k)
      car.brakeLight = t.br || 0
      car.reverseLight = t.rv || 0
      car.travel += car.speed * dt
      car.active = true
      if (this.inSession && Math.abs(car.d - s.d) < 480) {
        if (!s.nearby.includes(car)) s.nearby.push(car)
      }
    }

    // Broadcast own snapshot at ~15 Hz
    this.syncTimer += dt
    if (this.syncTimer >= 0.066) {
      this.syncTimer = 0
      const p = this.app.prefs
      this.net.sendState({
        d: Math.round(s.d * 100) / 100,
        l: Math.round(s.l * 100) / 100,
        v: Math.round(s.vel * 100) / 100,
        y: Math.round(s.yaw * 1000) / 1000,
        st: Math.round((s.steer || 0) * 100) / 100,
        pi: Math.round((s.pitch || 0) * 1000) / 1000,
        ro: Math.round((s.roll || 0) * 1000) / 1000,
        he: Math.round((s.heave || 0) * 1000) / 1000,
        ay: Math.round((s.airY || 0) * 100) / 100,
        ap: Math.round((s.airPitch || 0) * 1000) / 1000,
        br: Math.round((s.brakeLight || 0) * 100) / 100,
        rv: s.reverseLight ? 1 : 0,
        bo: Math.round((s.boostLevel || 0) * 100) / 100,
        bb: Math.round((s.boostBurst || 0) * 100) / 100,
        tr: Math.round(((s.turbo ?? 100) / (s.turboCap || 100)) * 100) / 100,
        wr: s.wrecked ? 1 : 0,
        fn: s.finished ? 1 : 0,
        ft: s.finished ? s.timing : null,
        c: s.carId,
        ti: p.paints[s.carId],
        de: p.designs[s.carId]
      })
    }
  }

  getStandings() {
    if (!this.net) return []
    const s = this.app.state
    const rows = []
    for (const [id, m] of this.net.members) {
      const isMe = id === this.net.selfId
      const d = isMe ? s.d : (this.remoteCars.get(id)?.d ?? 0)
      const finished = isMe ? s.finished : !!this.remoteCars.get(id)?.finished
      const finishTime = isMe ? (s.finished ? s.timing : null) : this.remoteCars.get(id)?.finishTime
      rows.push({ id, name: m.name, color: m.color, carId: m.carId, tint: m.tint, isMe, isHost: m.isHost, d, finished, finishTime })
    }
    rows.sort((a, b) => {
      if (a.finished || b.finished) {
        if (!a.finished) return 1
        if (!b.finished) return -1
        return (a.finishTime ?? 9e9) - (b.finishTime ?? 9e9)
      }
      return b.d - a.d
    })
    return rows
  }

  get locked() {
    return this.inSession && this.countdownEnd > Date.now()
  }

  statusText() {
    if (!this.active || !this.net) return ''
    const n = this.net.members.size
    return `Party ${this.net.code} · ${n} driver${n === 1 ? '' : 's'}`
  }

  leave(reason = '') {
    clearInterval(this.hbTimer)
    this.hbTimer = null
    if (this.isHost) this.reportLobby('close')
    this.net?.close()
    this.net = null
    this.active = false
    const wasInSession = this.inSession
    this.inSession = false
    this.countdownEnd = 0
    this.remoteCars.clear()
    this.app.state.partyActive = false
    const flag = $('duoCount')
    if (flag) flag.hidden = true
    if (wasInSession) {
      this.app.state.trafficEnabled = this.app.prefs.traffic
      this.app.hud.toast(reason || 'Left party session', 2.8)
    } else if (reason) {
      this.notice = reason
    }
    this.refresh()
  }

  refresh() {
    if (this.app.menu.page === 'party') {
      this.app.menu.build()
    }
  }

  async act(name, step = 1) {
    const a = this.app
    if (name === 'tab-party') { this.tab = 'party'; this.refresh(); return }
    if (name === 'tab-browse') { this.tab = 'browse'; this.fetchLobbies(); return }
    if (name === 'refresh') { this.fetchLobbies(); return }
    if (name === 'create') { await this.create(); return }
    if (name === 'join') { await this.join(); return }
    if (name.startsWith('quick-')) { await this.join(name.slice(6)); return }
    if (name === 'leave') { this.leave(); return }
    if (name === 'start') { this.startSession(); return }
    if (name === 'ready' && this.net && !this.isHost) {
      const me = this.net.members.get(this.net.selfId)
      this.net.setReady(!me?.ready)
      return
    }
    if (name === 'copy' && this.net) {
      try {
        await navigator.clipboard.writeText(this.inviteUrl)
        this.notice = 'Party invite link copied!'
      } catch {
        this.notice = 'Link: ' + this.inviteUrl
      }
      this.refresh()
      return
    }
    if (name === 'regroup' && this.isHost) {
      this.net.sendRegroup(a.state.d, a.state.l)
      a.hud.toast('Pulled party to your position!', 1.8)
      return
    }
    if (name.startsWith('emote-') && this.net) {
      const txt = QUICK_EMOTES[Number(name.slice(6))]
      if (txt) this.net.sendChat(txt, this.profile)
      return
    }
    if (name.startsWith('kick-') && this.isHost) {
      this.net.kick(name.slice(5))
      return
    }
    if (name === 'color') {
      const i = (BADGE_COLORS.indexOf(this.profile.color) + step + BADGE_COLORS.length) % BADGE_COLORS.length
      this.profile.color = BADGE_COLORS[i]
      saveProfile(this.profile)
      this.net?.updateSelf(this.myCard)
      this.refresh()
      return
    }
    if (this.isHost) {
      if (name === 'map') {
        const idx = (mapIndexById(this.settings.mapId) + step + MAPS.length) % MAPS.length
        this.settings.mapId = MAPS[idx].id
        this.settings.weather = MAPS[idx].weather
        this.settings.sky = MAPS[idx].sky
      } else if (name === 'mode') {
        this.settings.mode = this.settings.mode === 'race' ? 'drive' : 'race'
      } else if (name === 'weather') {
        this.settings.weather = (this.settings.weather + step + weatherNames.length) % weatherNames.length
      } else if (name === 'sky') {
        this.settings.sky = (this.settings.sky + step + 4) % 4
      } else if (name === 'visibility') {
        this.settings.isPublic = !this.settings.isPublic
      }
      this.net.updateSettings(this.settings)
      this.reportLobby('heartbeat')
    }
  }

  markup(adjust) {
    const notice = this.notice ? `<p class="driveMessage" role="status">${esc(this.notice)}</p>` : ''
    const profileBar = `
      <div class="partyProfile">
        <span class="partyDot" style="background:${this.profile.color}"></span>
        <input id="partyName" type="text" maxlength="16" value="${esc(this.profile.name)}" aria-label="Driver name" placeholder="Driver name">
        <button class="partyColorBtn" data-action="party-color" aria-label="Cycle badge color">Color</button>
      </div>`

    if (this.active && this.net) {
      const map = mapById(this.settings.mapId)
      const skyNames = ['Journey', 'Afternoon', 'Sunset', 'Night']
      const rawMembers = Array.from(this.net.members.values())
      const members = [
        ...rawMembers.filter(m => m.isHost),
        ...rawMembers.filter(m => !m.isHost).sort((x, y) => x.id.localeCompare(y.id))
      ]
      const roster = members.map((m, idx) => {
        const c = carMeta(m.carId)
        const cls = PI_CLASSES[c.cls] || PI_CLASSES.A
        const kick = this.isHost && !m.isHost ? `<button class="kickBtn" data-action="party-kick-${esc(m.id)}" aria-label="Remove ${esc(m.name)}">×</button>` : ''
        const laneBadge = `<em class="gridLane ${idx % 2 === 0 ? 'left' : 'right'}">P${idx + 1} · ${idx % 2 === 0 ? 'LEFT' : 'RIGHT'}</em>`
        return `<div class="partyMember">
          <span class="partyDot" style="background:${esc(m.color || '#00d9ff')}"></span>
          <div class="pmInfo">
            <b>${esc(m.name)}${m.isHost ? ' <em>HOST</em>' : ''}${laneBadge}</b>
            <small><span class="piMini" style="background:${cls.color}">${cls.label} ${c.pi}</span> ${esc(c.name)}</small>
          </div>
          <span class="pmState ${m.ready ? 'ready' : ''}">${m.ready ? 'READY' : 'WAIT'}</span>
          ${kick}
        </div>`
      }).join('')

      const emotes = `<div class="emoteBar">${QUICK_EMOTES.map((t, i) => `<button data-action="party-emote-${i}">${t}</button>`).join('')}</div>`

      const primaryBtn = this.isHost
        ? `<button class="row entry" data-action="party-start">${icon('resume')}<span>${this.inSession ? 'Restart Side-by-Side (' + members.length + ')' : 'Start Side-by-Side (' + members.length + ')'}</span></button>`
        : `<button class="row entry" data-action="party-ready">${icon('check')}<span>${this.net.members.get(this.net.selfId)?.ready ? 'Unready' : 'Ready Up'}</span></button>`

      const controls = this.isHost ? `
        ${adjust('party-map', 'Map', map.name, 'pin')}
        ${adjust('party-mode', 'Mode', this.settings.mode === 'race' ? 'Party Race' : 'Free Roam', 'chequers')}
        ${adjust('party-weather', 'Weather', weatherNames[this.settings.weather], 'sun')}
        ${adjust('party-sky', 'Lighting', skyNames[this.settings.sky], 'view')}
        <button class="row" data-action="party-visibility" role="switch" aria-checked="${this.settings.isPublic}">
          ${icon('duo')}<span>Public Lobby</span><span class="switch" aria-hidden="true"></span>
        </button>
      ` : `
        <div class="partySummary">
          <span><b>Map</b> ${esc(map.name)}</span>
          <span><b>Mode</b> ${this.settings.mode === 'race' ? 'Party Race' : 'Free Roam'}</span>
          <span><b>Sky</b> ${skyNames[this.settings.sky]} · ${weatherNames[this.settings.weather]}</span>
        </div>
      `

      const inGame = this.inSession && this.isHost
        ? `<button class="row" data-action="party-regroup">${icon('duo')}<span>Regroup Party to Me</span></button>`
        : ''

      return `<div class="stack partyBody">
        ${notice}
        <div class="inviteBlock">
          ${scanCode(this.inviteUrl)}
          <div>
            <span class="driveTag">Party Code · ${members.length} / 8 Drivers</span>
            <strong class="roomCode">${this.net.code.slice(0, 3)} ${this.net.code.slice(3)}</strong>
            <button class="copyPill" data-action="party-copy">${icon('duoCopy', 14)} Copy Invite Link</button>
          </div>
        </div>
        ${profileBar}
        <div class="partyRoster">${roster}</div>
        <p class="driveNote">Grid: P1 Host starts Left · P2 starts Right side by side on full screen.</p>
        ${primaryBtn}
        ${inGame}
        ${controls}
        ${emotes}
        <button class="row" data-action="party-leave">${icon('close')}<span>Leave Party</span></button>
      </div>`
    }

    const tabs = `<div class="settingTabs" role="tablist" aria-label="Multiplayer views">
      <button role="tab" data-action="party-tab-party" aria-pressed="${this.tab === 'party'}">Create / Join</button>
      <button role="tab" data-action="party-tab-browse" aria-pressed="${this.tab === 'browse'}">Open Lobbies</button>
    </div>`

    if (this.tab === 'browse') {
      const list = this.loadingLobbies
        ? '<p class="driveNote" role="status">Scanning open lobbies…</p>'
        : this.publicLobbies.length
          ? this.publicLobbies.map(r => {
              const map = mapById(r.mapId)
              return `<button class="row lobbyCard" data-action="party-quick-${esc(r.code)}">
                ${icon('duo')}
                <span><b>${esc(r.hostName)}'s Party</b><small>${esc(map.name)} · ${r.mode === 'race' ? 'Race' : 'Free Roam'}</small></span>
                <span class="end">${r.count}/${r.max}</span>
              </button>`
            }).join('')
          : '<p class="driveNote">No public parties active right now. Start one and invite friends with your 6-letter code or QR!</p>'
      return `<div class="stack partyBody">${tabs}${notice}${profileBar}${list}
        <button class="row" data-action="party-refresh">${icon('restart')}<span>Refresh Lobbies</span></button>
        <button class="row entry" data-action="party-create">${icon('duo')}<span>Host New Public Party</span></button>
      </div>`
    }

    return `<div class="stack partyBody">
      ${tabs}${notice}${profileBar}
      <button class="row entry" data-action="party-create">${icon('duo')}<span>${this.busy ? 'Creating…' : 'Create Party (Up to 8 Players)'}</span></button>
      <div class="joinRow">
        <label for="partyCode" class="driveTag">Have a party code?</label>
        <div class="joinInline">
          <input id="partyCode" placeholder="ABC123" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" value="${esc(this.joinCode)}">
          <button class="joinBtn" data-action="party-join">${this.busy ? '…' : 'Join'}</button>
        </div>
      </div>
      <p class="driveNote">No account or host pass needed. Direct WebRTC links friends across phones & PCs, and works instantly across browser tabs locally too. Share your code or scan the QR inside the party!</p>
    </div>`
  }

  bind() {
    const nameIn = $('partyName')
    if (nameIn) {
      nameIn.addEventListener('change', () => {
        this.profile.name = nameIn.value.trim().slice(0, 16) || 'Driver'
        saveProfile(this.profile)
        this.net?.updateSelf(this.myCard)
      })
    }
    const codeIn = $('partyCode')
    if (codeIn) {
      codeIn.addEventListener('input', () => { codeIn.value = cleanCode(codeIn.value); this.joinCode = codeIn.value })
      codeIn.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this.join(codeIn.value) }
        if (e.key === 'Escape') { e.preventDefault(); codeIn.blur() }
      })
    }
  }
}