/**
 * VELOCE Desktop v3.0 — Exclusive Desktop Cars Pack, Liveries & Tuning Definitions.
 */

export const DESKTOP_CARS_PACK = [
  {
    id: 'aurelia-v12',
    name: 'Aurelia V12 Spyder',
    brand: 'Veloce Works',
    cls: 'S2',
    pi: 938,
    power: 780,
    speed: 352,
    grip: 1.26,
    audio: 'v12',
    cost: 120000,
    desc: 'Open-top naturally aspirated V12 screamer with forged aero blades.'
  },
  {
    id: 'kuroda-apex',
    name: 'Kuroda Apex-R',
    brand: 'Kuroda',
    cls: 'A',
    pi: 812,
    power: 495,
    speed: 298,
    grip: 1.08,
    audio: 'v8',
    cost: 45000,
    desc: 'Twin-turbo drift icon tuned for effortless slip angles and turbo flutter.'
  },
  {
    id: 'tempest-evx',
    name: 'Tempest EV-X',
    brand: 'Tempest',
    cls: 'X',
    pi: 992,
    power: 1400,
    speed: 404,
    grip: 1.42,
    audio: 'ev',
    cost: 280000,
    desc: 'Quad-motor instant-torque hypercar engineered for brutal launches.'
  },
  {
    id: 'valkyrie-gt',
    name: 'Valkyrie Strada GT',
    brand: 'Veloce Works',
    cls: 'S1',
    pi: 888,
    power: 640,
    speed: 326,
    grip: 1.20,
    audio: 'v10',
    cost: 85000,
    desc: 'Balanced carbon-chassis grand tourer built for fast coastal sweeps.'
  }
]

export const LIVERY_PRESETS = [
  { id: 'stock',    name: 'Stock Clear',     filter: 'none',                                             swatch: '#dce8e7' },
  { id: 'cobalt',   name: 'Metallic Cobalt', filter: 'saturate(1.24) contrast(1.06) hue-rotate(-6deg)',  swatch: '#2b6cff' },
  { id: 'rosso',    name: 'Rosso Corsa',     filter: 'saturate(1.32) contrast(1.08) sepia(0.08)',        swatch: '#e63946' },
  { id: 'emerald',  name: 'Emerald Matte',   filter: 'saturate(1.18) contrast(1.04) hue-rotate(14deg)',  swatch: '#2ec4b6' },
  { id: 'solar',    name: 'Solar Gold',      filter: 'saturate(1.3) brightness(1.03) sepia(0.18)',       swatch: '#ff9f1c' },
  { id: 'midnight', name: 'Midnight Carbon', filter: 'contrast(1.16) brightness(0.95) saturate(0.92)',   swatch: '#1f2937' },
  { id: 'cyber',    name: 'Cyber Cyan',      filter: 'saturate(1.35) contrast(1.09) hue-rotate(-14deg)', swatch: '#00d9ff' }
]

export const DEFAULT_TUNING = {
  aeroDownforce: 60,
  suspension: 55,
  turboPressure: 75,
  brakeBias: 52,
  steeringSens: 65
}

export function computeTuningStats(tuning = DEFAULT_TUNING) {
  const t = { ...DEFAULT_TUNING, ...tuning }
  const gripBonus = ((t.aeroDownforce - 50) * 0.004) + ((t.suspension - 50) * 0.002)
  const topSpeedBonus = ((t.turboPressure - 50) * 0.65) - ((t.aeroDownforce - 50) * 0.25)
  const stability = Math.max(0, Math.min(100, Math.round(50 + (t.aeroDownforce - 50) * 0.55 + (t.brakeBias - 50) * 0.35)))
  return {
    gripDelta: +gripBonus.toFixed(3),
    topSpeedDeltaKmh: Math.round(topSpeedBonus),
    stability
  }
}
