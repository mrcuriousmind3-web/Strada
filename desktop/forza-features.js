/**
 * VELOCE Desktop — Forza-grade features layer (Desktop App ONLY).
 * Leaves the Vercel web trial build completely untouched.
 */

const ACHIEVEMENTS = [
  { id: 'first_drive',   title: 'First Ignition',   desc: 'Hit 100 km/h on the open road',       xp: 250,  cr: 10000 },
  { id: 'speed_250',     title: 'Horizon Cruiser',  desc: 'Break 250 km/h',                      xp: 450,  cr: 20000 },
  { id: 'speed_350',     title: 'Hypercar Club',    desc: 'Reach 350 km/h',                      xp: 900,  cr: 45000 },
  { id: 'speed_400',     title: 'Velocity Legend',  desc: 'Shatter 400 km/h',                    xp: 1500, cr: 100000 },
  { id: 'dist_5km',      title: 'Pass Explorer',    desc: 'Drive 5 km in VELOCE Desktop',        xp: 400,  cr: 15000 },
  { id: 'dist_25km',     title: 'Grand Tourer',     desc: 'Drive 25 km total',                   xp: 1000, cr: 50000 },
  { id: 'telemetry_pro', title: 'Race Engineer',    desc: 'Open the live Telemetry panel (T)',   xp: 200,  cr: 5000 },
  { id: 'fullscreen',    title: 'Cinema Cockpit',   desc: 'Enter borderless fullscreen (F11)',   xp: 150,  cr: 5000 }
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
  tryUnlock('fullscreen', !!stats.usedFullscreen)
  return { unlocked: [...unlocked], fresh }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const bridge = window.veloceDesktop || {
    isDesktop: false,
    getVersion: async () => '2.1.0',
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
    checkForUpdates: async () => ({ state: 'dev', version: '2.1.0' }),
    installUpdate: async () => {},
    exportFile: async () => ({ ok: false }),
    quit: () => {},
    onUpdateStatus: () => () => {}
  }

  let profile = {
    driverName: 'Driver', level: 1, xp: 0, credits: 25000,
    totalDistanceKm: 0, topSpeedKmh: 0, unlockedAchievements: []
  }
  let version = '2.1.0'
  let sessionStart = performance.now()
  let sessionPeak = 0
  let sessionDistKm = 0
  let lastTick = performance.now()
  let frames = 0, fps = 0, fpsAt = performance.now()
  let saveTimer = 0
  let openedTelemetry = false
  let usedFullscreen = false
  let updateState = { state: 'idle', text: 'Up to date' }

  const el = (tag, cls, html) => {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (html != null) n.innerHTML = html
    return n
  }

  const toasts = el('div', 'vd-toasts')
  document.body.appendChild(toasts)
  function notify(title, sub = '', accent = '#00d9ff') {
    const card = el('div', 'vd-toast')
    card.style.setProperty('--vd-accent', accent)
    card.innerHTML = `<strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}`
    toasts.appendChild(card)
    requestAnimationFrame(() => card.classList.add('in'))
    setTimeout(() => {
      card.classList.remove('in')
      setTimeout(() => card.remove(), 350)
    }, 3600)
  }

  const pill = el('button', 'vd-pill', `<span class="vd-dot"></span><b id="vdLvl">LVL 1</b><span id="vdCr">25,000 CR</span><kbd>F2</kbd>`)
  pill.title = 'Open VELOCE Desktop Hub (F2) · Telemetry (T) · Fullscreen (F11)'
  document.body.appendChild(pill)

  const tele = el('aside', 'vd-tele', `
    <div class="vd-tele-head"><span>TELEMETRY</span><kbd>T</kbd></div>
    <div class="vd-tele-grid">
      <div><small>SPEED</small><b id="vdTSpd">0</b></div>
      <div><small>PEAK</small><b id="vdTPeak">0</b></div>
      <div><small>FPS</small><b id="vdTFps">0</b></div>
      <div><small>TRIP</small><b id="vdTDist">0.0 km</b></div>
    </div>
    <div class="vd-tele-foot"><span id="vdTTime">00:00</span><span id="vdTGear">READY</span></div>
  `)
  tele.hidden = true
  document.body.appendChild(tele)

  const hub = el('div', 'vd-hub-backdrop')
  hub.hidden = true
  hub.innerHTML = `
    <div class="vd-hub" role="dialog" aria-label="VELOCE Desktop Hub">
      <header>
        <div>
          <span class="vd-tag">WINDOWS EDITION</span>
          <h2>VELOCE <small id="vdVer">v2.1.0</small></h2>
        </div>
        <button class="vd-close" id="vdClose" aria-label="Close">×</button>
      </header>
      <section class="vd-profile">
        <div class="vd-lvl-box"><small>DRIVER</small><strong id="vdHubLvl">1</strong></div>
        <div class="vd-prog">
          <div class="vd-prog-top"><b id="vdHubName">Driver</b><span id="vdHubCr">25,000 CR</span></div>
          <div class="vd-bar"><i id="vdHubXpBar"></i></div>
          <small id="vdHubXpText">0 / 1,000 XP · Top 0 km/h · 0.0 km driven</small>
        </div>
      </section>
      <section class="vd-actions">
        <button id="vdBtnTele">Telemetry (T)</button>
        <button id="vdBtnFull">Fullscreen (F11)</button>
        <button id="vdBtnUpd">Check Updates</button>
        <button id="vdBtnExport">Backup Profile</button>
      </section>
      <p class="vd-upd" id="vdUpdLine">Update channel: GitHub Releases (auto-update enabled in installed app)</p>
      <div class="vd-ach-list" id="vdAchList"></div>
      <footer>
        <span class="vd-hint">Shortcuts: <b>F2</b> Hub · <b>T</b> Telemetry · <b>F11</b> Fullscreen</span>
        <button class="vd-quit" id="vdBtnQuit">Quit to Desktop</button>
      </footer>
    </div>
  `
  document.body.appendChild(hub)

  const fmt = (n) => Math.round(n).toLocaleString()
  function renderProfile() {
    const need = XP_PER_LEVEL(profile.level || 1)
    const pct = Math.min(100, Math.round(((profile.xp || 0) / need) * 100))
    document.getElementById('vdLvl').textContent = `LVL ${profile.level || 1}`
    document.getElementById('vdCr').textContent = `${fmt(profile.credits || 0)} CR`
    document.getElementById('vdHubLvl').textContent = String(profile.level || 1)
    document.getElementById('vdHubName').textContent = profile.driverName || 'Driver'
    document.getElementById('vdHubCr').textContent = `${fmt(profile.credits || 0)} CR`
    document.getElementById('vdHubXpBar').style.width = `${pct}%`
    document.getElementById('vdHubXpText').textContent =
      `${fmt(profile.xp || 0)} / ${fmt(need)} XP · Top ${Math.round(profile.topSpeedKmh || 0)} km/h · ${(profile.totalDistanceKm || 0).toFixed(1)} km driven`
    const unlocked = new Set(profile.unlockedAchievements || [])
    document.getElementById('vdAchList').innerHTML = ACHIEVEMENTS.map(a => `
      <div class="vd-ach ${unlocked.has(a.id) ? 'done' : ''}">
        <b>${unlocked.has(a.id) ? '✓ ' : ''}${a.title}</b>
        <small>${a.desc}</small>
        <span>+${fmt(a.cr)} CR</span>
      </div>
    `).join('')
  }

  function grantProgress(xp, cr = 0) {
    const { level, xp: nextXp, leveled } = applyXp(profile, xp)
    profile.level = level
    profile.xp = nextXp
    profile.credits = (profile.credits || 0) + cr
    if (leveled) notify(`LEVEL ${level}!`, `Earned +${fmt(cr)} CR bonus`, '#34e6a3')
    renderProfile()
  }

  function checkAch() {
    const { unlocked, fresh } = evaluateAchievements(profile, {
      topSpeedKmh: profile.topSpeedKmh || 0,
      totalDistanceKm: profile.totalDistanceKm || 0,
      openedTelemetry,
      usedFullscreen
    })
    if (!fresh.length) return
    profile.unlockedAchievements = unlocked
    for (const a of fresh) {
      grantProgress(a.xp, a.cr)
      notify(`Achievement: ${a.title}`, `${a.desc} · +${fmt(a.cr)} CR`, '#ff9f1c')
    }
    bridge.saveProfile(profile).catch(() => {})
  }

  const toggleHub = () => {
    hub.hidden = !hub.hidden
    if (!hub.hidden) renderProfile()
  }
  const toggleTele = () => {
    tele.hidden = !tele.hidden
    if (!tele.hidden) { openedTelemetry = true; checkAch() }
  }
  const toggleFull = async () => {
    await bridge.toggleFullscreen()
    usedFullscreen = true
    checkAch()
  }

  pill.addEventListener('click', toggleHub)
  document.getElementById('vdClose').addEventListener('click', () => { hub.hidden = true })
  hub.addEventListener('click', (e) => { if (e.target === hub) hub.hidden = true })
  document.getElementById('vdBtnTele').addEventListener('click', toggleTele)
  document.getElementById('vdBtnFull').addEventListener('click', toggleFull)
  document.getElementById('vdBtnQuit').addEventListener('click', () => bridge.quit())
  document.getElementById('vdBtnExport').addEventListener('click', async () => {
    const res = await bridge.exportFile({
      defaultName: `veloce-profile-lvl${profile.level || 1}.json`,
      content: JSON.stringify(profile, null, 2)
    })
    if (res?.ok) notify('Profile Exported', res.filePath, '#34e6a3')
  })
  document.getElementById('vdBtnUpd').addEventListener('click', async () => {
    const line = document.getElementById('vdUpdLine')
    if (updateState.state === 'ready') { bridge.installUpdate(); return }
    line.textContent = 'Checking GitHub Releases for updates…'
    const res = await bridge.checkForUpdates()
    if (res?.state === 'dev') line.textContent = `Running v${res.version} — install the Windows release .exe for auto-updates.`
    else if (res?.state === 'error') line.textContent = `Update check failed: ${res.message}`
  })

  bridge.onUpdateStatus((p) => {
    updateState = p || { state: 'idle' }
    const line = document.getElementById('vdUpdLine')
    const btn = document.getElementById('vdBtnUpd')
    if (!line || !btn) return
    if (p.state === 'available') {
      line.textContent = `Downloading update v${p.version}…`
      notify('Update Available', `Downloading VELOCE v${p.version}`, '#00d9ff')
    } else if (p.state === 'downloading') {
      line.textContent = `Downloading update… ${p.percent || 0}%`
    } else if (p.state === 'ready') {
      line.textContent = `VELOCE v${p.version} ready! Click to restart & install.`
      btn.textContent = `Restart for v${p.version}`
      notify(`VELOCE v${p.version} Ready`, 'Open Hub (F2) to restart & install', '#34e6a3')
    } else if (p.state === 'latest') {
      line.textContent = `You're on the latest version (v${p.version}).`
    }
  })

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
    if (e.key === 'F2') { e.preventDefault(); toggleHub() }
    else if (e.key === 't' || e.key === 'T') { toggleTele() }
  })

  window.addEventListener('gamepadconnected', (e) => {
    notify('Controller Connected', e.gamepad?.id?.slice(0, 42) || 'Gamepad ready', '#34e6a3')
  })

  function loop(now) {
    frames++
    if (now - fpsAt >= 500) {
      fps = Math.round((frames * 1000) / (now - fpsAt))
      frames = 0; fpsAt = now
    }
    const dt = Math.min(0.25, Math.max(0, (now - lastTick) / 1000))
    lastTick = now

    const spdEl = document.getElementById('speed')
    const gearEl = document.getElementById('gear')
    const unitEl = document.getElementById('units')
    const rawSpd = Number(spdEl?.textContent || 0) || 0
    const kmh = unitEl?.textContent === 'mph' ? rawSpd * 1.609344 : rawSpd

    if (kmh > sessionPeak) sessionPeak = kmh
    if (kmh > (profile.topSpeedKmh || 0)) profile.topSpeedKmh = kmh
    const dKm = (kmh / 3600) * dt
    if (dKm > 0 && dKm < 0.1) {
      sessionDistKm += dKm
      profile.totalDistanceKm = (profile.totalDistanceKm || 0) + dKm
      if (kmh > 40) {
        profile.xp = (profile.xp || 0) + dKm * 180
        profile.credits = (profile.credits || 0) + dKm * 2200
        const next = applyXp(profile, 0)
        if (next.level > (profile.level || 1)) {
          profile.level = next.level; profile.xp = next.xp
          notify(`LEVEL ${next.level}!`, 'Driver rank increased!', '#34e6a3')
        }
      }
    }

    if (!tele.hidden) {
      document.getElementById('vdTSpd').textContent = `${Math.round(kmh)} km/h`
      document.getElementById('vdTPeak').textContent = `${Math.round(sessionPeak)}`
      document.getElementById('vdTFps').textContent = String(fps)
      document.getElementById('vdTDist').textContent = `${sessionDistKm.toFixed(2)} km`
      const secs = Math.floor((now - sessionStart) / 1000)
      document.getElementById('vdTTime').textContent =
        `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`
      document.getElementById('vdTGear').textContent = `GEAR ${gearEl?.textContent || '1'}`
    }

    saveTimer += dt
    if (saveTimer >= 4) {
      saveTimer = 0
      checkAch()
      renderProfile()
      bridge.saveProfile(profile).catch(() => {})
    }
    requestAnimationFrame(loop)
  }

  Promise.all([bridge.getVersion(), bridge.getProfile()]).then(([v, p]) => {
    version = v || '2.1.0'
    profile = { ...profile, ...(p || {}) }
    document.getElementById('vdVer').textContent = `v${version}`
    renderProfile()
    notify(`VELOCE Desktop v${version}`, 'Press F2 for Career Hub · T for Telemetry', '#00d9ff')
    requestAnimationFrame(loop)
  })
}
