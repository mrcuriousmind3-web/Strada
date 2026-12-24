/**
 * VELOCE Desktop v5.0 — Complete Forza-Inspired Suite (Desktop App ONLY).
 * Leaves the Vercel web trial completely untouched.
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
    getVersion: async () => '5.0.0',
    getProfile: async () => {
      try { return JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}') } catch { return {} }
    },
    saveProfile: async (patch) => {
      const prev = JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}')
      const next = { ...prev, ...patch }
      localStorage.setItem('veloce.desktop.profile', JSON.stringify(next))
      return next
    },
    toggleFullscreen: async () => {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      else await document.exitFullscreen?.()
      return !!document.fullscreenElement
    },
    checkForUpdates: async () => ({ state: 'dev', version: '5.0.0' }),
    installUpdate: async () => {},
    exportFile: async () => ({ ok: false }),
    quit: () => {},
    onUpdateStatus: () => () => {}
  }

  let profile = {
    driverName: 'Driver', level: 1, xp: 0, credits: 50000,
    totalDistanceKm: 0, topSpeedKmh: 0, bestTrapKmh: 0,
    unlockedAchievements: [], ownedDesktopCars: [],
    leaderboard: [], completedChallenges: [],
    livery: 'stock', reflectionMode: 'standard',
    engineAudio: 'v8', audioEnabled: false, audioVolume: 0.25,
    tuning: { ...DEFAULT_TUNING }
  }
  const audio = new DesktopAudioEngine()
  const fx = createReflectionFXLayer()
  const rewindBuf = new RewindBuffer(10, 4)
  const events = new EventTracker(0)
  const speedHistory = []
  const daily = getDailyChallenges()

  let version = '5.0.0'
  let sessionPeak = 0, sessionDistKm = 0, prevKmh = 0
  let lastTick = performance.now(), frames = 0, fps = 0, fpsAt = performance.now(), saveTimer = 0
  let openedTelemetry = false, openedPhoto = false, usedFullscreen = false
  let photoFilterIdx = 0
  let activeTab = 'career'
  let updateState = { state: 'idle' }
  const fmt = (n) => Math.round(n).toLocaleString()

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
    setTimeout(() => { card.classList.remove('in'); setTimeout(() => card.remove(), 350) }, 3400)
  }

  // Apply livery + reflection filter to WebGL canvas
  function applyCanvasLook() {
    const canvas = document.getElementById('world')
    if (!canvas) return
    const liv = LIVERY_PRESETS.find(l => l.id === profile.livery) || LIVERY_PRESETS[0]
    const ref = REFLECTION_MODES[profile.reflectionMode] || REFLECTION_MODES.standard
    const photo = !photoBar.hidden ? PHOTO_FILTERS[photoFilterIdx]?.css : 'none'
    const parts = [liv.filter, ref.bloom, photo].filter(p => p && p !== 'none')
    canvas.style.filter = parts.length ? parts.join(' ') : 'none'
    fx.setMode(profile.reflectionMode || 'standard')
  }

  // Bottom-left compact badge
  const pill = el('button', 'vd-pill', `<span class="vd-dot"></span><b id="vdLvl">LVL 1</b><span id="vdCr">50,000 CR</span><kbd>F2</kbd>`)
  pill.title = 'F2 Hub · T Telemetry · P Photo · Y Rewind · M Audio · F11 Fullscreen'
  document.body.appendChild(pill)

  // Live Telemetry panel (T) with sparkline graph + aero/tire physics
  const tele = el('aside', 'vd-tele', `
    <div class="vd-tele-head"><span>TELEMETRY v5</span><kbd>T</kbd></div>
    <canvas id="vdSpark" width="206" height="44"></canvas>
    <div class="vd-tele-grid">
      <div><small>SPEED</small><b id="vdTSpd">0</b></div>
      <div><small>PEAK</small><b id="vdTPeak">0</b></div>
      <div><small>DOWNFORCE</small><b id="vdTDf">0 kg</b></div>
      <div><small>TIRE TEMP</small><b id="vdTTemp">42 °C</b></div>
      <div><small>GRIP / G</small><b id="vdTGrip">1.00</b></div>
      <div><small>FPS</small><b id="vdTFps">0</b></div>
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

  // Main Tabbed Desktop Hub (F2)
  const hub = el('div', 'vd-hub-backdrop')
  hub.hidden = true
  hub.innerHTML = `
    <div class="vd-hub" role="dialog" aria-label="VELOCE v5.0 Desktop Hub">
      <header>
        <div>
          <span class="vd-tag">WINDOWS EDITION · FORZA SUITE</span>
          <h2>VELOCE <small id="vdVer">v5.0.0</small></h2>
        </div>
        <button class="vd-close" id="vdClose" aria-label="Close">×</button>
      </header>
      <nav class="vd-tabs">
        <button data-tab="career" class="on">Career & Goals</button>
        <button data-tab="garage">Cars & Tuning</button>
        <button data-tab="system">Audio & Updates</button>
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
        <h4 class="vd-sub">Reflection & Surface Mode</h4>
        <div class="vd-actions" id="vdRefModes"></div>
        <h4 class="vd-sub">Tuning Workshop <small id="vdTuneSummary"></small></h4>
        <div class="vd-tuning" id="vdTuning"></div>
      </div>

      <div class="vd-pane" data-pane="system" hidden>
        <h4 class="vd-sub">Web Audio Synthesizer Engine</h4>
        <div class="vd-actions">
          <button id="vdBtnAudio">Enable Audio (M)</button>
          <button id="vdBtnTestBov">Test Turbo BOV</button>
          <button id="vdBtnFull">Fullscreen (F11)</button>
          <button id="vdBtnExport">Backup Profile</button>
        </div>
        <div class="vd-tune-row">
          <label>Engine Sound</label>
          <select id="vdEngineSel"></select>
        </div>
        <div class="vd-tune-row">
          <label>Volume</label>
          <input type="range" id="vdVol" min="0" max="100" value="25">
        </div>
        <h4 class="vd-sub">Software Updates (GitHub Releases)</h4>
        <div class="vd-actions">
          <button id="vdBtnUpd">Check Updates</button>
          <button id="vdBtnTele">Telemetry (T)</button>
          <button id="vdBtnPhoto">Photo Mode (P)</button>
          <button id="vdBtnRewind">Rewind (Y)</button>
        </div>
        <p class="vd-upd" id="vdUpdLine">Auto-update enabled for installed Windows releases (mrcuriousmind3-web/Strada).</p>
      </div>

      <footer>
        <span class="vd-hint"><b>F2</b> Hub · <b>T</b> Tele · <b>P</b> Photo · <b>Y</b> Rewind · <b>M</b> Audio · <b>F11</b> Full</span>
        <button class="vd-quit" id="vdBtnQuit">Quit to Desktop</button>
      </footer>
    </div>
  `
  document.body.appendChild(hub)

  function renderAll() {
    const need = XP_PER_LEVEL(profile.level || 1)
    const pct = Math.min(100, Math.round(((profile.xp || 0) / need) * 100))
    document.getElementById('vdLvl').textContent = `LVL ${profile.level || 1}`
    document.getElementById('vdCr').textContent = `${fmt(profile.credits || 0)} CR`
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
          notify(`Equipped ${car.name}`, `Engine profile set to ${car.audio.toUpperCase()}`)
        } else if ((profile.credits || 0) >= car.cost) {
          profile.credits -= car.cost
          profile.ownedDesktopCars = [...owned, car.id]
          profile.engineAudio = car.audio
          audio.setProfile(car.audio)
          notify(`Unlocked ${car.name}!`, `Audio set to ${car.audio.toUpperCase()}`, '#34e6a3')
        } else {
          notify('Not Enough Credits', `Need ${fmt(car.cost)} CR`, '#ff4d6d')
        }
        bridge.saveProfile(profile).catch(() => {})
        renderAll()
      })
    })

    const sw = document.getElementById('vdSwatches')
    sw.innerHTML = LIVERY_PRESETS.map(l => `
      <button class="vd-swatch ${profile.livery === l.id ? 'on' : ''}" data-liv="${l.id}" title="${l.name}" style="background:${l.swatch}"></button>
    `).join('')
    sw.querySelectorAll('button[data-liv]').forEach(b => b.addEventListener('click', () => {
      profile.livery = b.dataset.liv
      applyCanvasLook()
      bridge.saveProfile(profile).catch(() => {})
      renderAll()
    }))

    const rm = document.getElementById('vdRefModes')
    rm.innerHTML = Object.entries(REFLECTION_MODES).map(([k, v]) => `
      <button class="${profile.reflectionMode === k ? 'on' : ''}" data-ref="${k}">${v.label}</button>
    `).join('')
    rm.querySelectorAll('button[data-ref]').forEach(b => b.addEventListener('click', () => {
      profile.reflectionMode = b.dataset.ref
      applyCanvasLook()
      bridge.saveProfile(profile).catch(() => {})
      renderAll()
    }))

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
        bridge.saveProfile(profile).catch(() => {})
      })
    }
    engSel.value = profile.engineAudio || 'v8'
    document.getElementById('vdBtnAudio').textContent = profile.audioEnabled ? 'Mute Audio (M)' : 'Enable Audio (M)'
  }

  function grantProgress(xp, cr = 0) {
    const { level, xp: nextXp, leveled } = applyXp(profile, xp)
    profile.level = level; profile.xp = nextXp; profile.credits = (profile.credits || 0) + cr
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
  })
  document.getElementById('vdBtnFull').addEventListener('click', async () => {
    await bridge.toggleFullscreen(); usedFullscreen = true; checkProgress()
  })
  document.getElementById('vdBtnQuit').addEventListener('click', () => bridge.quit())
  document.getElementById('vdBtnExport').addEventListener('click', async () => {
    const res = await bridge.exportFile({ defaultName: `veloce-v5-profile-lvl${profile.level}.json`, content: JSON.stringify(profile, null, 2) })
    if (res?.ok) notify('Profile Exported', res.filePath, '#34e6a3')
  })
  document.getElementById('vdPhotoSave').addEventListener('click', () => {
    const c = document.getElementById('world')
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
    if (updateState.state === 'ready') { bridge.installUpdate(); return }
    line.textContent = 'Checking GitHub Releases…'
    const res = await bridge.checkForUpdates()
    if (res?.state === 'dev') line.textContent = `Running v${res.version} — install the release .exe for auto-updates.`
    else if (res?.state === 'error') line.textContent = `Update check failed: ${res.message}`
  })

  bridge.onUpdateStatus((p) => {
    updateState = p || { state: 'idle' }
    const line = document.getElementById('vdUpdLine')
    const btn = document.getElementById('vdBtnUpd')
    if (p.state === 'available') { line.textContent = `Downloading v${p.version}…`; notify('Update Available', `Downloading VELOCE v${p.version}`) }
    else if (p.state === 'downloading') line.textContent = `Downloading… ${p.percent || 0}%`
    else if (p.state === 'ready') {
      line.textContent = `VELOCE v${p.version} ready! Click to restart & install.`
      btn.textContent = `Restart for v${p.version}`
      notify(`VELOCE v${p.version} Ready`, 'Open Hub (F2) to restart', '#34e6a3')
    } else if (p.state === 'latest') line.textContent = `Latest version installed (v${p.version}).`
  })

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
    const k = e.key
    if (k === 'F2') { e.preventDefault(); toggleHub() }
    else if (k === 't' || k === 'T') toggleTele()
    else if (k === 'p' || k === 'P') togglePhoto()
    else if (k === 'y' || k === 'Y') triggerRewind()
    else if (k === 'm' || k === 'M') toggleAudio()
  })
  window.addEventListener('gamepadconnected', (e) => {
    notify('Controller Connected', e.gamepad?.id?.slice(0, 42) || 'Gamepad ready', '#34e6a3')
    pulseGamepadRumble(0.25, 0.25, 140)
  })

  function loop(now) {
    frames++
    if (now - fpsAt >= 500) { fps = Math.round((frames * 1000) / (now - fpsAt)); frames = 0; fpsAt = now }
    const dt = Math.min(0.25, Math.max(0, (now - lastTick) / 1000)); lastTick = now

    const rawSpd = Number(document.getElementById('speed')?.textContent || 0) || 0
    const unit = document.getElementById('units')?.textContent
    const kmh = unit === 'mph' ? rawSpd * 1.609344 : rawSpd
    const gear = Number(String(document.getElementById('gear')?.textContent || '1').replace(/\D/g, '')) || 1
    const boosting = !!document.getElementById('hud')?.classList.contains('boosting')

    if (kmh > sessionPeak) sessionPeak = kmh
    if (kmh > (profile.topSpeedKmh || 0)) profile.topSpeedKmh = kmh
    const dKm = (kmh / 3600) * dt
    if (dKm > 0 && dKm < 0.1) {
      sessionDistKm += dKm
      profile.totalDistanceKm = (profile.totalDistanceKm || 0) + dKm
      if (kmh > 40) grantProgress(dKm * 180, dKm * 2200)
    }

    const aero = computeAeroPhysics(kmh, prevKmh, dt, profile.tuning, profile.reflectionMode)
    prevKmh = kmh
    fx.update(kmh, boosting)
    audio.update(kmh, gear, boosting)
    if (boosting && kmh > 160) pulseGamepadRumble(0.2, 0.35, 65)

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
    if (!tele.hidden) {
      document.getElementById('vdTSpd').textContent = `${Math.round(kmh)} km/h`
      document.getElementById('vdTPeak').textContent = `${Math.round(sessionPeak)}`
      document.getElementById('vdTDf').textContent = `${aero.downforceKg} kg`
      document.getElementById('vdTTemp').textContent = `${aero.tireTempC} °C`
      document.getElementById('vdTGrip').textContent = `${aero.effectiveGrip} · ${aero.longitudinalG}G`
      document.getElementById('vdTFps').textContent = String(fps)
      document.getElementById('vdTChain').textContent = `CHAIN ${Math.round(events.chainScore)}`
      document.getElementById('vdTGear').textContent = `GEAR ${gear}`
      drawSparkline(document.getElementById('vdSpark'), speedHistory, 460)
    }

    saveTimer += dt
    if (saveTimer >= 4) {
      saveTimer = 0
      checkProgress()
      if (!hub.hidden) renderAll()
      bridge.saveProfile(profile).catch(() => {})
    }
    requestAnimationFrame(loop)
  }

  Promise.all([bridge.getVersion(), bridge.getProfile()]).then(([v, p]) => {
    version = v || '5.0.0'
    profile = { ...profile, ...(p || {}) }
    events.bestTrapKmh = profile.bestTrapKmh || 0
    audio.setProfile(profile.engineAudio || 'v8')
    audio.setVolume(profile.audioVolume ?? 0.25)
    document.getElementById('vdVer').textContent = `v${version}`
    applyCanvasLook()
    renderAll()
    notify(`VELOCE v${version} Desktop Ready`, 'F2 Hub · T Telemetry · P Photo · Y Rewind · M Audio', '#00d9ff')
    requestAnimationFrame(loop)
  })
}