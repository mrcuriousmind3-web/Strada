/**
 * VELOCE Tauri v2 v5.1 — Optimized Forza-Inspired Desktop Suite.
 * Zero per-frame CSS filter / backdrop-blur stalls, cached DOM refs,
 * throttled telemetry & dirty-only atomic profile persistence, plus
 * live Performance Mode governor (Ultra Smooth / Balanced / Cinematic).
 */
import { DesktopAudioEngine, ENGINE_PROFILES } from './audio-engine.js'
import { DESKTOP_CARS_PACK, LIVERY_PRESETS, DEFAULT_TUNING, computeTuningStats } from './cars-pack.js'
import { REFLECTION_MODES, computeAeroPhysics, RewindBuffer, EventTracker, createReflectionFXLayer } from './physics-fx.js'
import { PHOTO_FILTERS, getDailyChallenges, recordLeaderboard, pulseGamepadRumble, drawSparkline } from './horizon-suite.js'

const ACHIEVEMENTS = [
  { id: 'first_drive',   title: 'First Ignition',   desc: 'Hit 100 km/h on the open road',     xp: 250,  cr: 10000 },
  { id: 'speed_250',     title: 'Horizon Cruiser',  desc: 'Break 250 km/h',                    xp: 450,  cr: 20000 },
  { id: 'speed_350',     title: 'Hypercar Club',    desc: 'Reach 350 km/h',                    xp: 900,  cr: 45000 },
  { id: 'speed_400',     title: 'Velocity Legend',  desc: 'Shatter 400 km/h',                  xp: 1500, cr: 100000 },
  { id: 'dist_5km',      title: 'Pass Explorer',    desc: 'Drive 5 km in VELOCE Desktop',      xp: 400,  cr: 15000 },
  { id: 'dist_25km',     title: 'Grand Tourer',     desc: 'Drive 25 km total',                 xp: 1000, cr: 50000 },
  { id: 'telemetry_pro', title: 'Race Engineer',    desc: 'Open live Telemetry panel (T)',     xp: 200,  cr: 5000 },
  { id: 'photo_pro',     title: 'Auto Photographer',desc: 'Open Photo Mode Studio (P)',        xp: 200,  cr: 5000 },
  { id: 'fullscreen',    title: 'Cinema Cockpit',   desc: 'Enter borderless fullscreen (F11)', xp: 150,  cr: 5000 }
]

const XP_PER_LEVEL = (lvl) => Math.round(1000 * Math.pow(1.25, Math.max(0, lvl - 1)))

export function applyXp(profile, gained) {
  let xp = (profile.xp || 0) + gained
  let level = profile.level || 1
  let leveled = false
  while (xp >= XP_PER_LEVEL(level)) {
    xp -= XP_PER_LEVEL(level)
    level++
    leveled = true
  }
  return { level, xp, leveled }
}

export function evaluateAchievements(profile, stats) {
  const unlocked = new Set(profile.unlockedAchievements || [])
  const fresh = []
  const tryUnlock = (id, cond) => {
    if (cond && !unlocked.has(id)) {
      const meta = ACHIEVEMENTS.find(a => a.id === id)
      if (meta) { unlocked.add(id); fresh.push(meta) }
    }
  }
  tryUnlock('first_drive', stats.topSpeedKmh >= 100)
  tryUnlock('speed_250', stats.topSpeedKmh >= 250)
  tryUnlock('speed_350', stats.topSpeedKmh >= 350)
  tryUnlock('speed_400', stats.topSpeedKmh >= 400)
  tryUnlock('dist_5km', stats.totalDistanceKm >= 5)
  tryUnlock('dist_25km', stats.totalDistanceKm >= 25)
  tryUnlock('telemetry_pro', !!stats.openedTelemetry)
  tryUnlock('photo_pro', !!stats.openedPhoto)
  tryUnlock('fullscreen', !!stats.usedFullscreen)
  return { unlocked: [...unlocked], fresh }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const bridge = window.veloceDesktop || {
    isDesktop: false,
    platform: 'web',
    getVersion: async () => '5.1.0',
    getProfile: async () => {
      try { return JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}') } catch { return {} }
    },
    saveProfile: async (patch) => {
      const prev = JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}')
      const next = { ...prev, ...patch }
      localStorage.setItem('veloce.desktop.profile', JSON.stringify(next))
      return next
    },
    flushProfile: async () => false,
    resetProfile: async () => ({}),
    getSystemInfo: async () => ({ os: 'web', cpuThreads: navigator.hardwareConcurrency || 0, scaleFactor: devicePixelRatio || 1 }),
    toggleFullscreen: async () => {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      else await document.exitFullscreen?.()
      return !!document.fullscreenElement
    },
    toggleMaximize: async () => false,
    setAlwaysOnTop: async () => {},
    checkForUpdates: async () => ({ state: 'latest', version: '5.1.0' }),
    installUpdate: async () => {},
    exportFile: async () => ({ ok: false }),
    openExternal: async (u) => window.open(u, '_blank', 'noopener,noreferrer'),
    quit: () => {},
    onUpdateStatus: () => () => {}
  }

  const perf = window.veloceTauriPerf || {
    modes: {
      ultra:     { label: 'Ultra Smooth', dprCap: 1.0,  blur: false, fxLayer: false, canvasFilter: false },
      balanced:  { label: 'Balanced',     dprCap: 1.25, blur: false, fxLayer: false, canvasFilter: false },
      cinematic: { label: 'Cinematic',    dprCap: 2.0,  blur: true,  fxLayer: true,  canvasFilter: true }
    },
    realDpr: window.devicePixelRatio || 1,
    getMode: () => 'balanced',
    getConfig: () => ({ label: 'Balanced', dprCap: 1.25, blur: false, fxLayer: false, canvasFilter: false }),
    getEffectiveDpr: () => Math.min(window.devicePixelRatio || 1, 1.25),
    setMode: () => 'balanced',
    cycleMode: () => 'balanced',
    getGpu: () => 'WebGL GPU',
    onChange: () => () => {}
  }

  let profile = {
    driverName: 'Driver', level: 1, xp: 0, credits: 50000,
    totalDistanceKm: 0, topSpeedKmh: 0, bestTrapKmh: 0,
    unlockedAchievements: [], ownedDesktopCars: [],
    leaderboard: [], completedChallenges: [],
    livery: 'stock', reflectionMode: 'standard',
    engineAudio: 'v8', audioEnabled: false, audioVolume: 0.25,
    perfMode: perf.getMode(),
    tuning: { ...DEFAULT_TUNING }
  }
  const audio = new DesktopAudioEngine()
  const fx = createReflectionFXLayer()
  const rewindBuf = new RewindBuffer(10, 4)
  const events = new EventTracker(0)
  const speedHistory = []
  const frameDts = new Float32Array(120)
  let dtIdx = 0, dtCount = 0
  const daily = getDailyChallenges()

  let version = '5.1.0'
  let sessionPeak = 0, sessionDistKm = 0, prevKmh = 0
  let lastFrame = performance.now(), lastLogic = lastFrame, lastSpark = lastFrame, lastSave = lastFrame
  let fps = 0, avgMs = 0, low1Fps = 0
  let profileDirty = false
  let openedTelemetry = false, openedPhoto = false, usedFullscreen = false
  let photoFilterIdx = 0
  let activeTab = 'career'
  let updateUrl = null
  let alwaysOnTop = false
  let sysInfo = null
  let lastCanvasFilter = '__init__'

  const fmt = (n) => Math.round(n).toLocaleString()
  const markDirty = () => { profileDirty = true }

  const el = (tag, cls, html) => {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (html != null) n.innerHTML = html
    return n
  }

  // Toast notifications
  const toasts = el('div', 'vd-toasts')
  document.body.appendChild(toasts)
  function notify(title, sub = '', accent = '#00d9ff') {
    const card = el('div', 'vd-toast')
    card.style.setProperty('--vd-accent', accent)
    card.innerHTML = `<strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}`
    toasts.appendChild(card)
    requestAnimationFrame(() => card.classList.add('in'))
    setTimeout(() => { card.classList.remove('in'); setTimeout(() => card.remove(), 280) }, 3200)
  }

  // Apply livery + reflection filter ONLY when needed (zero GPU filter pass in default Clear Day!)
  let worldCanvas = null
  function applyCanvasLook() {
    const canvas = worldCanvas || (worldCanvas = document.getElementById('world'))
    if (!canvas) return
    const pCfg = perf.getConfig()
    const photoOpen = !photoBar.hidden
    const liv = LIVERY_PRESETS.find(l => l.id === profile.livery) || LIVERY_PRESETS[0]
    const ref = REFLECTION_MODES[profile.reflectionMode] || REFLECTION_MODES.standard
    const photo = photoOpen ? PHOTO_FILTERS[photoFilterIdx]?.css : 'none'

    const allowFilters = photoOpen || pCfg.canvasFilter || liv.id !== 'stock' || profile.reflectionMode !== 'standard'
    const parts = allowFilters
      ? [liv.filter, ref.bloom, photo].filter(p => p && p !== 'none')
      : []
    const nextFilter = parts.length ? parts.join(' ') : ''
    if (nextFilter !== lastCanvasFilter) {
      lastCanvasFilter = nextFilter
      canvas.style.filter = nextFilter
    }
    fx.setEnabled(!!pCfg.fxLayer || profile.reflectionMode !== 'standard')
    fx.setMode(profile.reflectionMode || 'standard')
  }

  // Bottom-left compact badge with live FPS & frame time
  const pill = el('button', 'vd-pill',
    `<span class="vd-dot" id="vdDot"></span><b id="vdLvl">LVL 1</b><span id="vdCr">50,000 CR</span><span class="vd-pill-perf" id="vdPillFps">-- FPS</span><kbd>F2</kbd>`)
  pill.title = 'F2 Hub · T Telemetry · P Photo · Y Rewind · M Audio · F9 Perf Mode · F10 Hide · F11 Fullscreen'
  document.body.appendChild(pill)

  // Live Telemetry panel (T) with sparkline graph + 1% low FPS + aero/tire physics
  const tele = el('aside', 'vd-tele', `
    <div class="vd-tele-head"><span>TELEMETRY v5.1</span><kbd>T</kbd></div>
    <canvas id="vdSpark" width="218" height="44"></canvas>
    <div class="vd-tele-grid">
      <div><small>SPEED</small><b id="vdTSpd">0</b></div>
      <div><small>PEAK</small><b id="vdTPeak">0</b></div>
      <div><small>FPS / MS</small><b id="vdTFps">--</b></div>
      <div><small>1% LOW</small><b id="vdTLow">--</b></div>
      <div><small>DOWNFORCE</small><b id="vdTDf">0 kg</b></div>
      <div><small>TIRE TEMP</small><b id="vdTTemp">42 °C</b></div>
      <div><small>GRIP / G</small><b id="vdTGrip">1.00</b></div>
      <div><small>PERF / DPR</small><b id="vdTPerf">BAL 1.0x</b></div>
    </div>
    <div class="vd-tele-foot"><span id="vdTChain">CHAIN 0</span><span id="vdTGear">READY</span></div>
  `)
  tele.hidden = true
  document.body.appendChild(tele)

  // Photo Mode Studio (P)
  const photoGrid = el('div', 'vd-photo-grid')
  photoGrid.hidden = true
  document.body.appendChild(photoGrid)
  const photoBar = el('div', 'vd-photo-bar', `
    <span>PHOTO STUDIO</span>
    <div id="vdPhotoFilters"></div>
    <button id="vdPhotoSave">Save PNG</button>
    <button id="vdPhotoClose">Exit (P)</button>
  `)
  photoBar.hidden = true
  document.body.appendChild(photoBar)
  const filterWrap = document.getElementById('vdPhotoFilters')
  PHOTO_FILTERS.forEach((f, idx) => {
    const b = el('button', idx === 0 ? 'on' : '', f.name)
    b.addEventListener('click', () => {
      photoFilterIdx = idx
      filterWrap.querySelectorAll('button').forEach((x, i) => x.classList.toggle('on', i === idx))
      applyCanvasLook()
    })
    filterWrap.appendChild(b)
  })

  const platformLabel = bridge.platform === 'linux' ? 'LINUX EDITION' : bridge.platform === 'win32' ? 'WINDOWS EDITION' : 'DESKTOP EDITION'

  // Main Tabbed Tauri v2 Hub (F2)
  const hub = el('div', 'vd-hub-backdrop')
  hub.hidden = true
  hub.innerHTML = `
    <div class="vd-hub" role="dialog" aria-label="VELOCE v5.1 Tauri Hub">
      <header>
        <div>
          <span class="vd-tag">TAURI v2 · ${platformLabel} · FORZA SUITE</span>
          <h2>VELOCE <small id="vdVer">v5.1.0</small></h2>
        </div>
        <button class="vd-close" id="vdClose" aria-label="Close">×</button>
      </header>
      <nav class="vd-tabs">
        <button data-tab="career" class="on">Career & Goals</button>
        <button data-tab="garage">Cars & Tuning</button>
        <button data-tab="system">Performance & Audio</button>
      </nav>

      <div class="vd-pane" data-pane="career">
        <section class="vd-profile">
          <div class="vd-lvl-box"><small>DRIVER</small><strong id="vdHubLvl">1</strong></div>
          <div class="vd-prog">
            <div class="vd-prog-top"><b id="vdHubName">Driver</b><span id="vdHubCr">50,000 CR</span></div>
            <div class="vd-bar"><i id="vdHubXpBar"></i></div>
            <small id="vdHubXpText">0 / 1,000 XP</small>
          </div>
        </section>
        <h4 class="vd-sub">Daily Challenges</h4>
        <div class="vd-ach-list" id="vdDailyList"></div>
        <h4 class="vd-sub">Achievements</h4>
        <div class="vd-ach-list" id="vdAchList"></div>
        <h4 class="vd-sub">Personal Top-10 Leaderboard</h4>
        <div class="vd-lb" id="vdLb"></div>
      </div>

      <div class="vd-pane" data-pane="garage" hidden>
        <h4 class="vd-sub">Desktop Cars Pack</h4>
        <div class="vd-ach-list" id="vdCarsList"></div>
        <h4 class="vd-sub">Livery Paint Preset</h4>
        <div class="vd-swatches" id="vdSwatches"></div>
        <h4 class="vd-sub">Reflection & Surface Mode <small>Clear Day = fastest</small></h4>
        <div class="vd-actions" id="vdRefModes"></div>
        <h4 class="vd-sub">Tuning Workshop <small id="vdTuneSummary"></small></h4>
        <div class="vd-tuning" id="vdTuning"></div>
      </div>

      <div class="vd-pane" data-pane="system" hidden>
        <h4 class="vd-sub">Tauri v2 Performance Mode (F9) <small id="vdPerfNote"></small></h4>
        <div class="vd-actions three" id="vdPerfModes"></div>
        <div class="vd-sys-grid">
          <div class="vd-sys-card"><small>GPU Renderer</small><b id="vdSysGpu">Detecting…</b></div>
          <div class="vd-sys-card"><small>System / Timer</small><b id="vdSysOs">—</b></div>
          <div class="vd-sys-card"><small>Effective DPR</small><b id="vdSysDpr">—</b></div>
          <div class="vd-sys-card"><small>Live Frame Pacing</small><b id="vdSysFps">—</b></div>
        </div>
        <h4 class="vd-sub">Window Controls</h4>
        <div class="vd-actions">
          <button id="vdBtnFull">Fullscreen (F11)</button>
          <button id="vdBtnMax">Maximize</button>
          <button id="vdBtnPin">Pin Top: OFF</button>
          <button id="vdBtnExport">Backup Profile</button>
        </div>
        <h4 class="vd-sub">Web Audio Synthesizer Engine</h4>
        <div class="vd-actions">
          <button id="vdBtnAudio">Enable Audio (M)</button>
          <button id="vdBtnTestBov">Test Turbo BOV</button>
          <button id="vdBtnTele">Telemetry (T)</button>
          <button id="vdBtnPhoto">Photo Mode (P)</button>
        </div>
        <div class="vd-tune-row">
          <label>Engine Sound</label>
          <select id="vdEngineSel"></select>
        </div>
        <div class="vd-tune-row">
          <label>Volume</label>
          <input type="range" id="vdVol" min="0" max="100" value="25">
        </div>
        <h4 class="vd-sub">Updates & Actions</h4>
        <div class="vd-actions three">
          <button id="vdBtnUpd">Check Releases</button>
          <button id="vdBtnRewind">Rewind (Y)</button>
          <button id="vdBtnReset">Reset Stats</button>
        </div>
        <p class="vd-upd" id="vdUpdLine">Checks github.com/mrcuriousmind3-web/Strada/releases/latest.</p>
      </div>

      <footer>
        <span class="vd-hint"><b>F2</b> Hub · <b>F9</b> Perf · <b>F10</b> Hide · <b>T</b> Tele · <b>P</b> Photo · <b>M</b> Audio · <b>F11</b> Full</span>
        <button class="vd-quit" id="vdBtnQuit">Quit to Desktop</button>
      </footer>
    </div>
  `
  document.body.appendChild(hub)

  // Cache hot DOM refs once (zero getElementById calls inside the hot loop!)
  const dom = {
    dot: document.getElementById('vdDot'),
    pillLvl: document.getElementById('vdLvl'),
    pillCr: document.getElementById('vdCr'),
    pillFps: document.getElementById('vdPillFps'),
    tSpark: document.getElementById('vdSpark'),
    tSpd: document.getElementById('vdTSpd'),
    tPeak: document.getElementById('vdTPeak'),
    tFps: document.getElementById('vdTFps'),
    tLow: document.getElementById('vdTLow'),
    tDf: document.getElementById('vdTDf'),
    tTemp: document.getElementById('vdTTemp'),
    tGrip: document.getElementById('vdTGrip'),
    tPerf: document.getElementById('vdTPerf'),
    tChain: document.getElementById('vdTChain'),
    tGear: document.getElementById('vdTGear'),
    sysGpu: document.getElementById('vdSysGpu'),
    sysOs: document.getElementById('vdSysOs'),
    sysDpr: document.getElementById('vdSysDpr'),
    sysFps: document.getElementById('vdSysFps'),
    gameSpeed: null,
    gameUnits: null,
    gameGear: null,
    gameHud: null
  }

  function renderAll() {
    const need = XP_PER_LEVEL(profile.level || 1)
    const pct = Math.min(100, Math.round(((profile.xp || 0) / need) * 100))
    dom.pillLvl.textContent = `LVL ${profile.level || 1}`
    dom.pillCr.textContent = `${fmt(profile.credits || 0)} CR`
    document.getElementById('vdHubLvl').textContent = String(profile.level || 1)
    document.getElementById('vdHubName').textContent = profile.driverName || 'Driver'
    document.getElementById('vdHubCr').textContent = `${fmt(profile.credits || 0)} CR`
    document.getElementById('vdHubXpBar').style.width = `${pct}%`
    document.getElementById('vdHubXpText').textContent =
      `${fmt(profile.xp || 0)} / ${fmt(need)} XP · Top ${Math.round(profile.topSpeedKmh || 0)} km/h · ${(profile.totalDistanceKm || 0).toFixed(1)} km`

    const doneDc = new Set(profile.completedChallenges || [])
    document.getElementById('vdDailyList').innerHTML = daily.map(c => `
      <div class="vd-ach ${doneDc.has(c.id) ? 'done' : ''}">
        <b>${doneDc.has(c.id) ? '✓ ' : ''}${c.title}</b>
        <small>${c.desc}</small>
        <span>+${fmt(c.cr)} CR</span>
      </div>
    `).join('')

    const unlocked = new Set(profile.unlockedAchievements || [])
    document.getElementById('vdAchList').innerHTML = ACHIEVEMENTS.map(a => `
      <div class="vd-ach ${unlocked.has(a.id) ? 'done' : ''}">
        <b>${unlocked.has(a.id) ? '✓ ' : ''}${a.title}</b>
        <small>${a.desc}</small>
        <span>+${fmt(a.cr)} CR</span>
      </div>
    `).join('')

    const lb = profile.leaderboard || []
    document.getElementById('vdLb').innerHTML = lb.length
      ? lb.map((r, i) => `<div class="vd-lb-row"><b>#${i + 1}</b><span>${r.car}</span><strong>${r.speedKmh} km/h</strong></div>`).join('')
      : `<small class="vd-upd">Drive fast to record your first Top-10 speed entry!</small>`

    const owned = new Set(profile.ownedDesktopCars || [])
    const carsEl = document.getElementById('vdCarsList')
    carsEl.innerHTML = DESKTOP_CARS_PACK.map(c => `
      <div class="vd-ach ${owned.has(c.id) ? 'done' : ''}">
        <b>${c.cls} ${c.pi} · ${c.name}</b>
        <small>${c.power} hp · ${c.speed} km/h · ${c.audio.toUpperCase()}</small>
        <button class="vd-mini-btn" data-buy="${c.id}">${owned.has(c.id) ? 'Equip Sound' : `Buy ${fmt(c.cost)} CR`}</button>
      </div>
    `).join('')
    carsEl.querySelectorAll('button[data-buy]').forEach(btn => {
      btn.addEventListener('click', () => {
        const car = DESKTOP_CARS_PACK.find(x => x.id === btn.dataset.buy)
        if (!car) return
        if (owned.has(car.id)) {
          profile.engineAudio = car.audio
          audio.setProfile(car.audio)
          markDirty()
          notify(`Equipped ${car.name}`, `Engine profile set to ${car.audio.toUpperCase()}`)
        } else if ((profile.credits || 0) >= car.cost) {
          profile.credits -= car.cost
          profile.ownedDesktopCars = [...owned, car.id]
          profile.engineAudio = car.audio
          audio.setProfile(car.audio)
          markDirty()
          notify(`Unlocked ${car.name}!`, `Audio set to ${car.audio.toUpperCase()}`, '#34e6a3')
        } else {
          notify('Not Enough Credits', `Need ${fmt(car.cost)} CR`, '#ff4d6d')
        }
        flushIfDirty(true)
        renderAll()
      })
    })

    const sw = document.getElementById('vdSwatches')
    sw.innerHTML = LIVERY_PRESETS.map(l => `
      <button class="vd-swatch ${profile.livery === l.id ? 'on' : ''}" data-liv="${l.id}" title="${l.name}" style="background:${l.swatch}"></button>
    `).join('')
    sw.querySelectorAll('button[data-liv]').forEach(b => b.addEventListener('click', () => {
      profile.livery = b.dataset.liv
      markDirty()
      applyCanvasLook()
      renderAll()
    }))

    const rm = document.getElementById('vdRefModes')
    rm.innerHTML = Object.entries(REFLECTION_MODES).map(([k, v]) => `
      <button class="${profile.reflectionMode === k ? 'on' : ''}" data-ref="${k}">${v.label}</button>
    `).join('')
    rm.querySelectorAll('button[data-ref]').forEach(b => b.addEventListener('click', () => {
      profile.reflectionMode = b.dataset.ref
      markDirty()
      applyCanvasLook()
      renderAll()
    }))

    const modeKey = perf.getMode()
    const pm = document.getElementById('vdPerfModes')
    pm.innerHTML = Object.entries(perf.modes).map(([k, v]) => `
      <button class="${modeKey === k ? 'on' : ''}" data-perf="${k}">${v.label}<br><small>DPR ≤ ${v.dprCap.toFixed(2)}x</small></button>
    `).join('')
    pm.querySelectorAll('button[data-perf]').forEach(b => b.addEventListener('click', () => {
      const m = b.dataset.perf
      perf.setMode(m)
      profile.perfMode = m
      markDirty()
      applyCanvasLook()
      notify(`Perf Mode: ${perf.modes[m].label}`, `Effective DPR ${perf.getEffectiveDpr().toFixed(2)}x`, '#00d9ff')
      renderAll()
    }))
    document.getElementById('vdPerfNote').textContent = perf.getConfig().label
    dom.sysGpu.textContent = perf.getGpu()
    dom.sysOs.textContent = sysInfo
      ? `${sysInfo.os} · ${sysInfo.cpuThreads || '?'}T${sysInfo.timer1ms ? ' · 1ms timer' : ''}`
      : bridge.platform
    dom.sysDpr.textContent = `${perf.getEffectiveDpr().toFixed(2)}x (native ${perf.realDpr.toFixed(2)}x)`
    dom.sysFps.textContent = fps ? `${fps} FPS · ${avgMs.toFixed(1)} ms · low ${low1Fps}` : 'Measuring…'

    const tStats = computeTuningStats(profile.tuning)
    document.getElementById('vdTuneSummary').textContent =
      `Grip ${tStats.gripDelta >= 0 ? '+' : ''}${tStats.gripDelta} · Top ${tStats.topSpeedDeltaKmh >= 0 ? '+' : ''}${tStats.topSpeedDeltaKmh} km/h · Stability ${tStats.stability}%`

    const tWrap = document.getElementById('vdTuning')
    if (!tWrap.childElementCount) {
      for (const [key, label] of [
        ['aeroDownforce', 'Aero Downforce'],
        ['suspension', 'Suspension Stiffness'],
        ['turboPressure', 'Turbo Pressure'],
        ['brakeBias', 'Brake Bias'],
        ['steeringSens', 'Steering Sensitivity']
      ]) {
        const row = el('div', 'vd-tune-row', `<label>${label}</label><input type="range" min="0" max="100" data-tune="${key}" value="${profile.tuning?.[key] ?? DEFAULT_TUNING[key]}">`)
        row.querySelector('input').addEventListener('input', (e) => {
          profile.tuning = { ...(profile.tuning || DEFAULT_TUNING), [key]: Number(e.target.value) }
          markDirty()
          renderAll()
        })
        tWrap.appendChild(row)
      }
    }

    const engSel = document.getElementById('vdEngineSel')
    if (!engSel.childElementCount) {
      for (const k of Object.keys(ENGINE_PROFILES)) {
        const opt = document.createElement('option')
        opt.value = k; opt.textContent = k.toUpperCase()
        engSel.appendChild(opt)
      }
      engSel.addEventListener('change', (e) => {
        profile.engineAudio = e.target.value
        audio.setProfile(e.target.value)
        markDirty()
      })
    }
    engSel.value = profile.engineAudio || 'v8'
    document.getElementById('vdBtnAudio').textContent = profile.audioEnabled ? 'Mute Audio (M)' : 'Enable Audio (M)'
    document.getElementById('vdBtnPin').textContent = `Pin Top: ${alwaysOnTop ? 'ON' : 'OFF'}`
  }

  function grantProgress(xp, cr = 0) {
    const { level, xp: nextXp, leveled } = applyXp(profile, xp)
    profile.level = level; profile.xp = nextXp; profile.credits = (profile.credits || 0) + cr
    markDirty()
    if (leveled) notify(`LEVEL ${level}!`, `Bonus unlocked`, '#34e6a3')
  }

  function checkProgress() {
    const { unlocked, fresh } = evaluateAchievements(profile, {
      topSpeedKmh: profile.topSpeedKmh || 0,
      totalDistanceKm: profile.totalDistanceKm || 0,
      openedTelemetry, openedPhoto, usedFullscreen
    })
    if (fresh.length) {
      profile.unlockedAchievements = unlocked
      for (const a of fresh) {
        grantProgress(a.xp, a.cr)
        notify(`Achievement: ${a.title}`, `+${fmt(a.cr)} CR`, '#ff9f1c')
      }
    }
    const doneDc = new Set(profile.completedChallenges || [])
    for (const c of daily) {
      if (doneDc.has(c.id)) continue
      const ok = (c.metric === 'speed' && (profile.topSpeedKmh || 0) >= c.target) ||
                 (c.metric === 'dist' && sessionDistKm >= c.target) ||
                 (c.metric === 'chain' && events.chainScore >= c.target)
      if (ok) {
        doneDc.add(c.id)
        profile.completedChallenges = [...doneDc]
        grantProgress(400, c.cr)
        notify(`Daily Complete: ${c.title}`, `+${fmt(c.cr)} CR`, '#34e6a3')
      }
    }
  }

  function flushIfDirty(force = false) {
    if (!profileDirty && !force) return
    profileDirty = false
    bridge.saveProfile(profile).catch(() => {})
  }

  // Tabs
  hub.querySelectorAll('.vd-tabs button').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab
      hub.querySelectorAll('.vd-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === activeTab))
      hub.querySelectorAll('.vd-pane').forEach(p => { p.hidden = p.dataset.pane !== activeTab })
    })
  })

  const toggleHub = () => { hub.hidden = !hub.hidden; if (!hub.hidden) renderAll() }
  const toggleTele = () => { tele.hidden = !tele.hidden; if (!tele.hidden) { openedTelemetry = true; checkProgress() } }
  const togglePhoto = () => {
    const open = photoBar.hidden
    photoBar.hidden = !open
    photoGrid.hidden = !open
    if (open) { openedPhoto = true; checkProgress() }
    applyCanvasLook()
  }
  const toggleAudio = () => {
    profile.audioEnabled = !profile.audioEnabled
    audio.setProfile(profile.engineAudio || 'v8')
    audio.setEnabled(profile.audioEnabled)
    markDirty()
    notify(profile.audioEnabled ? 'Audio Engine ON' : 'Audio Engine Muted', `Profile: ${(profile.engineAudio || 'v8').toUpperCase()}`)
    renderAll()
  }
  const triggerRewind = () => {
    const snap = rewindBuf.rewind(6)
    if (snap) {
      notify('⏪ Rewind Checkpoint', `Restored telemetry (${Math.round(snap.speed)} km/h)`, '#ff9f1c')
      pulseGamepadRumble(0.35, 0.25, 110)
    } else {
      notify('Rewind Buffer Warming', 'Drive a few seconds first', '#94a3b8')
    }
  }

  pill.addEventListener('click', toggleHub)
  document.getElementById('vdClose').addEventListener('click', () => { hub.hidden = true })
  hub.addEventListener('click', (e) => { if (e.target === hub) hub.hidden = true })
  document.getElementById('vdBtnTele').addEventListener('click', toggleTele)
  document.getElementById('vdBtnPhoto').addEventListener('click', () => { hub.hidden = true; togglePhoto() })
  document.getElementById('vdPhotoClose').addEventListener('click', togglePhoto)
  document.getElementById('vdBtnRewind').addEventListener('click', triggerRewind)
  document.getElementById('vdBtnAudio').addEventListener('click', toggleAudio)
  document.getElementById('vdBtnTestBov').addEventListener('click', () => {
    if (!profile.audioEnabled) toggleAudio()
    audio.triggerBurst('bov')
  })
  document.getElementById('vdVol').addEventListener('input', (e) => {
    profile.audioVolume = Number(e.target.value) / 100
    audio.setVolume(profile.audioVolume)
    markDirty()
  })
  document.getElementById('vdBtnFull').addEventListener('click', async () => {
    await bridge.toggleFullscreen(); usedFullscreen = true; checkProgress()
  })
  document.getElementById('vdBtnMax').addEventListener('click', () => bridge.toggleMaximize())
  document.getElementById('vdBtnPin').addEventListener('click', async () => {
    alwaysOnTop = !alwaysOnTop
    await bridge.setAlwaysOnTop(alwaysOnTop)
    renderAll()
  })
  document.getElementById('vdBtnReset').addEventListener('click', async () => {
    profile = { ...(await bridge.resetProfile()), perfMode: perf.getMode() }
    sessionPeak = 0; sessionDistKm = 0; events.bestTrapKmh = 0; events.chainScore = 0
    applyCanvasLook()
    renderAll()
    notify('Profile Reset', 'Starting fresh on Level 1', '#ff9f1c')
  })
  document.getElementById('vdBtnQuit').addEventListener('click', () => {
    flushIfDirty(true)
    bridge.quit()
  })
  document.getElementById('vdBtnExport').addEventListener('click', async () => {
    const res = await bridge.exportFile({ defaultName: `veloce-v5-profile-lvl${profile.level}.json`, content: JSON.stringify(profile, null, 2) })
    if (res?.ok) notify('Profile Exported', res.filePath, '#34e6a3')
  })
  document.getElementById('vdPhotoSave').addEventListener('click', () => {
    const c = worldCanvas || document.getElementById('world')
    if (!c) return
    try {
      const a = document.createElement('a')
      a.href = c.toDataURL('image/png')
      a.download = `veloce-photo-${Date.now()}.png`
      a.click()
      notify('Photo Saved', a.download, '#34e6a3')
    } catch {
      notify('Screenshot Blocked', 'Try saving in fullscreen mode', '#ff9f1c')
    }
  })
  document.getElementById('vdBtnUpd').addEventListener('click', async () => {
    const line = document.getElementById('vdUpdLine')
    if (updateUrl) { bridge.openExternal(updateUrl); return }
    line.textContent = 'Checking GitHub Releases…'
    const res = await bridge.checkForUpdates()
    if (res?.state === 'error') line.textContent = `Update check failed: ${res.message}`
  })

  bridge.onUpdateStatus((p) => {
    const line = document.getElementById('vdUpdLine')
    const btn = document.getElementById('vdBtnUpd')
    if (p.state === 'available') {
      updateUrl = p.url || 'https://github.com/mrcuriousmind3-web/Strada/releases/latest'
      line.textContent = `New release v${p.version} available on GitHub Releases.`
      btn.textContent = `Open v${p.version}`
      notify(`Update v${p.version} Available`, 'Open Hub (F2) to download', '#34e6a3')
    } else if (p.state === 'latest') {
      line.textContent = `Up to date (v${p.version}).`
    }
  })

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
    const k = e.key
    if (k === 'F2') { e.preventDefault(); toggleHub() }
    else if (k === 'F9') {
      e.preventDefault()
      const next = perf.cycleMode()
      profile.perfMode = next
      markDirty()
      applyCanvasLook()
      notify(`Perf Mode: ${perf.modes[next].label}`, `Effective DPR ${perf.getEffectiveDpr().toFixed(2)}x`, '#00d9ff')
      if (!hub.hidden) renderAll()
    }
    else if (k === 't' || k === 'T') toggleTele()
    else if (k === 'p' || k === 'P') togglePhoto()
    else if (k === 'y' || k === 'Y') triggerRewind()
    else if (k === 'm' || k === 'M') toggleAudio()
  })
  window.addEventListener('gamepadconnected', (e) => {
    notify('Controller Connected', e.gamepad?.id?.slice(0, 42) || 'Gamepad ready', '#34e6a3')
    pulseGamepadRumble(0.25, 0.25, 140)
  })
  window.addEventListener('visibilitychange', () => {
    if (document.hidden) flushIfDirty()
  })
  window.addEventListener('pagehide', () => flushIfDirty())

  function computeFrameStats() {
    if (dtCount < 10) return
    let sum = 0
    const copy = new Float32Array(dtCount)
    for (let i = 0; i < dtCount; i++) {
      const v = frameDts[i]
      copy[i] = v
      sum += v
    }
    avgMs = sum / dtCount
    fps = avgMs > 0 ? Math.round(1000 / avgMs) : 0
    copy.sort()
    const worstIdx = Math.min(dtCount - 1, Math.floor(dtCount * 0.99))
    low1Fps = copy[worstIdx] > 0 ? Math.round(1000 / copy[worstIdx]) : 0
  }

  let lastPillText = ''
  function loop(now) {
    const rawDt = now - lastFrame
    lastFrame = now

    if (!document.hidden && rawDt > 0 && rawDt < 500) {
      frameDts[dtIdx] = rawDt
      dtIdx = (dtIdx + 1) % frameDts.length
      if (dtCount < frameDts.length) dtCount++
    }

    // Throttle wrapper work to ~20 Hz so the main thread stays free for Three.js WebGL rendering
    if (!document.hidden && now - lastLogic >= 50) {
      const dt = Math.min(0.25, Math.max(0, (now - lastLogic) / 1000))
      lastLogic = now

      const spdEl = dom.gameSpeed || (dom.gameSpeed = document.getElementById('speed'))
      const unitEl = dom.gameUnits || (dom.gameUnits = document.getElementById('units'))
      const gearEl = dom.gameGear || (dom.gameGear = document.getElementById('gear'))
      const hudEl = dom.gameHud || (dom.gameHud = document.getElementById('hud'))

      const rawSpd = spdEl ? Number(spdEl.textContent) || 0 : 0
      const kmh = unitEl && unitEl.textContent === 'mph' ? rawSpd * 1.609344 : rawSpd
      const gear = gearEl ? (Number(String(gearEl.textContent).replace(/\D/g, '')) || 1) : 1
      const boosting = hudEl ? hudEl.classList.contains('boosting') : false

      if (kmh > sessionPeak) sessionPeak = kmh
      if (kmh > (profile.topSpeedKmh || 0)) { profile.topSpeedKmh = kmh; markDirty() }
      const dKm = (kmh / 3600) * dt
      if (dKm > 0 && dKm < 0.1) {
        sessionDistKm += dKm
        profile.totalDistanceKm = (profile.totalDistanceKm || 0) + dKm
        if (kmh > 40) grantProgress(dKm * 180, dKm * 2200)
      }

      const aero = computeAeroPhysics(kmh, prevKmh, dt, profile.tuning, profile.reflectionMode)
      prevKmh = kmh
      fx.update(kmh, boosting)
      if (profile.audioEnabled) audio.update(kmh, gear, boosting)
      if (boosting && kmh > 160) pulseGamepadRumble(0.18, 0.30, 55)

      rewindBuf.push({ speed: kmh, gear })
      const fired = events.step(kmh, dt)
      for (const ev of fired) {
        if (ev.kind === 'speed_trap') {
          profile.bestTrapKmh = ev.speed
          profile.leaderboard = recordLeaderboard(profile.leaderboard, { speedKmh: ev.speed, car: (profile.engineAudio || 'v8').toUpperCase(), score: Math.round(events.chainScore) })
          grantProgress(350, ev.cr)
          notify(`Speed Trap: ${ev.speed} km/h!`, `New Record · +${fmt(ev.cr)} CR`, '#ff9f1c')
        } else if (ev.kind === 'chain_banked') {
          grantProgress(250, ev.cr)
          notify(`Speed Chain Banked!`, `${fmt(ev.score)} pts · +${fmt(ev.cr)} CR`, '#34e6a3')
        }
      }

      speedHistory.push(kmh)
      if (speedHistory.length > 90) speedHistory.shift()

      // Refresh FPS badge & Telemetry panel at 4–10 Hz
      if (now - lastSpark >= (tele.hidden ? 250 : 100)) {
        lastSpark = now
        computeFrameStats()
        if (fps > 0) {
          const pillText = `${fps} FPS`
          if (pillText !== lastPillText) {
            lastPillText = pillText
            dom.pillFps.textContent = pillText
            dom.dot.classList.toggle('low', fps < 35)
            dom.dot.classList.toggle('warn', fps >= 35 && fps < 52)
          }
        }
        if (!tele.hidden) {
          const mLabel = perf.getMode().slice(0, 3).toUpperCase()
          dom.tSpd.textContent = `${Math.round(kmh)} km/h`
          dom.tPeak.textContent = `${Math.round(sessionPeak)}`
          dom.tFps.textContent = fps ? `${fps} · ${avgMs.toFixed(1)}` : '--'
          dom.tLow.textContent = low1Fps ? `${low1Fps} FPS` : '--'
          dom.tDf.textContent = `${aero.downforceKg} kg`
          dom.tTemp.textContent = `${aero.tireTempC} °C`
          dom.tGrip.textContent = `${aero.effectiveGrip} · ${aero.longitudinalG}G`
          dom.tPerf.textContent = `${mLabel} ${perf.getEffectiveDpr().toFixed(2)}x`
          dom.tChain.textContent = `CHAIN ${Math.round(events.chainScore)}`
          dom.tGear.textContent = `GEAR ${gear}`
          drawSparkline(dom.tSpark, speedHistory, 460)
        }
        if (!hub.hidden && activeTab === 'system' && fps > 0) {
          dom.sysFps.textContent = `${fps} FPS · ${avgMs.toFixed(1)} ms · low ${low1Fps}`
        }
      }

      // Only persist to Rust/disk every 8s when state actually changed
      if (now - lastSave >= 8000) {
        lastSave = now
        checkProgress()
        if (!hub.hidden && activeTab === 'career') renderAll()
        flushIfDirty()
      }
    }

    requestAnimationFrame(loop)
  }

  Promise.all([bridge.getVersion(), bridge.getProfile(), bridge.getSystemInfo()]).then(([v, p, info]) => {
    version = v || '5.1.0'
    sysInfo = info || null
    profile = { ...profile, ...(p || {}) }
    if (profile.perfMode && perf.modes[profile.perfMode] && profile.perfMode !== perf.getMode()) {
      perf.setMode(profile.perfMode)
    }
    events.bestTrapKmh = profile.bestTrapKmh || 0
    audio.setProfile(profile.engineAudio || 'v8')
    audio.setVolume(profile.audioVolume ?? 0.25)
    document.getElementById('vdVer').textContent = `v${version}`
    applyCanvasLook()
    renderAll()
    notify(`VELOCE v${version} Ready (${perf.getConfig().label})`, 'F2 Hub · F9 Perf Mode · T Telemetry · F11 Fullscreen', '#00d9ff')
    requestAnimationFrame(loop)
  })
}
