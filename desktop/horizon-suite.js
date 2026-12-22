/**
 * VELOCE Desktop v5.0 — Horizon Suite
 * Adds Photo Mode Studio (P), Daily Challenges, Top-10 Personal Leaderboard,
 * Live Telemetry Sparkline Graphs, and Gamepad Dual-Rumble Haptics.
 */

export const PHOTO_FILTERS = [
  { id: 'neutral',    name: 'Neutral',      css: 'none' },
  { id: 'golden',     name: 'Golden Hour',  css: 'sepia(0.24) saturate(1.28) contrast(1.06)' },
  { id: 'cyberpunk',  name: 'Cyberpunk',    css: 'contrast(1.20) saturate(1.42) hue-rotate(-16deg)' },
  { id: 'motorsport', name: 'Motorsport',   css: 'contrast(1.16) saturate(0.92) brightness(1.03)' },
  { id: 'vintage',    name: 'Vintage Film', css: 'sepia(0.36) contrast(0.96) brightness(1.05)' }
]

const CHALLENGE_POOL = [
  { id: 'dc_200', title: 'Apex Sprint',     desc: 'Hit 200 km/h today',           target: 200,  metric: 'speed', cr: 15000 },
  { id: 'dc_300', title: 'Redline Rush',    desc: 'Break 300 km/h today',         target: 300,  metric: 'speed', cr: 35000 },
  { id: 'dc_380', title: 'Sonic Corridor',  desc: 'Reach 380 km/h today',         target: 380,  metric: 'speed', cr: 75000 },
  { id: 'dc_2km', title: 'Morning Warmup',  desc: 'Drive 2 km today',             target: 2,    metric: 'dist',  cr: 12000 },
  { id: 'dc_8km', title: 'Sunset Cruise',   desc: 'Drive 8 km today',             target: 8,    metric: 'dist',  cr: 30000 },
  { id: 'dc_15k', title: 'Chain Master',    desc: 'Bank a 1,500+ pt speed chain', target: 1500, metric: 'chain', cr: 25000 }
]

export function getDailyChallenges(dateStr = new Date().toISOString().slice(0, 10)) {
  let seed = 0
  for (let i = 0; i < dateStr.length; i++) seed = (seed * 31 + dateStr.charCodeAt(i)) >>> 0
  const picks = []
  const pool = [...CHALLENGE_POOL]
  for (let i = 0; i < 3 && pool.length; i++) {
    const idx = (seed + i * 7) % pool.length
    picks.push({ ...pool.splice(idx, 1)[0], date: dateStr })
  }
  return picks
}

export function recordLeaderboard(existing = [], entry) {
  if (!entry || !Number.isFinite(entry.speedKmh) || entry.speedKmh < 80) return existing.slice(0, 10)
  const list = [...existing, {
    speedKmh: Math.round(entry.speedKmh),
    car: String(entry.car || 'VELOCE'),
    score: Math.round(entry.score || 0),
    date: entry.date || new Date().toISOString().slice(0, 10)
  }]
  list.sort((a, b) => b.speedKmh - a.speedKmh || b.score - a.score)
  return list.slice(0, 10)
}

export function pulseGamepadRumble(strong = 0.4, weak = 0.2, durationMs = 90) {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false
  try {
    const pads = navigator.getGamepads()
    let hit = false
    for (const pad of pads) {
      const act = pad?.vibrationActuator
      if (act && typeof act.playEffect === 'function') {
        act.playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: Math.max(0, Math.min(1, strong)),
          weakMagnitude: Math.max(0, Math.min(1, weak))
        }).catch(() => {})
        hit = true
      }
    }
    return hit
  } catch {
    return false
  }
}

export function drawSparkline(canvas, values, maxVal = 450, stroke = '#00d9ff') {
  if (!canvas || !values?.length) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width, h = canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5)
  ctx.stroke()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 2
  ctx.beginPath()
  values.forEach((v, i) => {
    const x = values.length <= 1 ? 0 : (i / (values.length - 1)) * w
    const y = h - Math.max(0.05, Math.min(0.95, v / maxVal)) * h
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.stroke()
}
