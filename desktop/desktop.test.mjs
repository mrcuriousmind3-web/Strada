import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyXp, evaluateAchievements } from './forza-features.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

test('desktop package.json defines Windows NSIS + Portable build and GitHub auto-updates', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'veloce-desktop')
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

test('applyXp levels up driver profile cleanly', () => {
  const res = applyXp({ level: 1, xp: 800 }, 500)
  assert.equal(res.level, 2)
  assert.equal(res.xp, 300)
  assert.equal(res.leveled, true)
})

test('evaluateAchievements unlocks milestones without duplicates', () => {
  const r1 = evaluateAchievements({ unlockedAchievements: [] }, {
    topSpeedKmh: 360,
    totalDistanceKm: 6,
    openedTelemetry: true,
    usedFullscreen: true
  })
  assert.ok(r1.unlocked.includes('first_drive'))
  assert.ok(r1.unlocked.includes('speed_350'))
  assert.ok(r1.unlocked.includes('dist_5km'))
  assert.ok(r1.unlocked.includes('telemetry_pro'))
  assert.ok(r1.unlocked.includes('fullscreen'))
  assert.ok(!r1.unlocked.includes('speed_400'))

  const r2 = evaluateAchievements({ unlockedAchievements: r1.unlocked }, {
    topSpeedKmh: 410,
    totalDistanceKm: 6,
    openedTelemetry: true,
    usedFullscreen: true
  })
  assert.equal(r2.fresh.length, 1)
  assert.equal(r2.fresh[0].id, 'speed_400')
})

test('prepared desktop app injects Forza features without modifying root index.html', () => {
  const rootHtml = fs.readFileSync(path.resolve(HERE, '..', 'index.html'), 'utf8')
  assert.ok(!rootHtml.includes('forza-features'), 'Vercel trial index.html stays untouched')
  assert.ok(fs.existsSync(path.join(HERE, 'main.cjs')))
  assert.ok(fs.existsSync(path.join(HERE, 'preload.cjs')))
  assert.ok(fs.existsSync(path.join(HERE, 'scripts', 'prepare-app.mjs')))
})
