import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyXp, evaluateAchievements } from './forza-features.js'
import { ENGINE_PROFILES, enginePitchHz } from './audio-engine.js'
import { DESKTOP_CARS_PACK, LIVERY_PRESETS, computeTuningStats } from './cars-pack.js'
import { REFLECTION_MODES, computeAeroPhysics, RewindBuffer, EventTracker } from './physics-fx.js'
import { PHOTO_FILTERS, getDailyChallenges, recordLeaderboard } from './horizon-suite.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

test('v5.0 desktop package.json defines Windows NSIS + Portable build and GitHub auto-updates', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'veloce-desktop')
  assert.equal(pkg.version, '5.0.0')
  assert.equal(pkg.main, 'main.cjs')
  assert.ok(pkg.dependencies['electron-updater'])
  assert.ok(pkg.devDependencies.electron)
  assert.ok(pkg.devDependencies['electron-builder'])
  const targets = pkg.build.win.target.map(t => t.target)
  assert.ok(targets.includes('nsis'), 'Builds NSIS installer')
  assert.ok(targets.includes('portable'), 'Builds Portable .exe')
  assert.equal(pkg.build.publish[0].provider, 'github')
  assert.equal(pkg.build.publish[0].owner, 'mrcuriousmind3-web')
  assert.equal(pkg.build.publish[0].repo, 'Strada')
})

test('v3.0 audio engine, cars pack, liveries, and tuning math work accurately', () => {
  assert.ok(Object.keys(ENGINE_PROFILES).length >= 6)
  assert.ok(enginePitchHz('v16', 320, 4) > enginePitchHz('v16', 80, 2))
  assert.equal(DESKTOP_CARS_PACK.length, 4)
  assert.ok(LIVERY_PRESETS.length >= 6)
  const highAero = computeTuningStats({ aeroDownforce: 90, suspension: 75, turboPressure: 85, brakeBias: 55 })
  assert.ok(highAero.gripDelta > 0)
  assert.ok(highAero.stability > 55)
})

test('v4.0 reflection modes, aero physics, rewind buffer, and speed trap events work cleanly', () => {
  assert.ok(Object.keys(REFLECTION_MODES).length >= 4)
  const dry = computeAeroPhysics(280, 260, 0.2, { aeroDownforce: 80 }, 'standard')
  const wet = computeAeroPhysics(280, 260, 0.2, { aeroDownforce: 80 }, 'wet')
  assert.ok(dry.downforceKg > 150)
  assert.ok(dry.effectiveGrip > wet.effectiveGrip)
  assert.ok(dry.tireTempC >= 42)
  const rw = new RewindBuffer(10, 4)
  for (let i = 0; i < 12; i++) rw.push({ speed: i * 20 }, i * 300)
  assert.ok(rw.size >= 10)
  const back = rw.rewind(4)
  assert.ok(back && back.speed < 220)
  const ev = new EventTracker(0)
  const hits = ev.step(260, 1.0, 5000)
  assert.ok(hits.some(e => e.kind === 'speed_trap' && e.speed === 260))
})

test('v5.0 Horizon Suite daily challenges, leaderboard, and photo filters work cleanly', () => {
  assert.ok(PHOTO_FILTERS.length >= 5)
  const dc = getDailyChallenges('2026-12-22')
  assert.equal(dc.length, 3)
  assert.ok(dc.every(c => c.cr > 0))
  let lb = []
  lb = recordLeaderboard(lb, { speedKmh: 310, car: 'Monza Stradale', score: 1200 })
  lb = recordLeaderboard(lb, { speedKmh: 440, car: 'Devel Sixteen', score: 5400 })
  assert.equal(lb[0].speedKmh, 440)
  assert.equal(lb[1].speedKmh, 310)
})

test('Career XP and achievements unlock without duplicates and root Vercel index.html stays untouched', () => {
  const res = applyXp({ level: 1, xp: 800 }, 500)
  assert.equal(res.level, 2)
  assert.equal(res.xp, 300)
  const r1 = evaluateAchievements({ unlockedAchievements: [] }, {
    topSpeedKmh: 360, totalDistanceKm: 6, openedTelemetry: true, usedFullscreen: true
  })
  assert.ok(r1.unlocked.includes('speed_350'))
  assert.ok(!r1.unlocked.includes('speed_400'))
  const rootHtml = fs.readFileSync(path.resolve(HERE, '..', 'index.html'), 'utf8')
  assert.ok(!rootHtml.includes('forza-features'), 'Vercel trial index.html stays untouched')
})
