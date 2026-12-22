import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { extendedLineup, extendedSetup, modelIdOf, carRatings, PI_CLASSES } from '../src/catalog.js'
import { MAPS, mapById, mapLength } from '../src/maps.js'
import { setCourse, getCourse, isTestSite, courseLength, surfaceAt } from '../src/route.js'
import { resetTurbo, stepTurbo, grantTurbo, turboThrustMultiplier, turboTopBonusMs } from '../src/turbo.js'
import { Drive } from '../src/drive.js'
import { getPartyComparison } from '../src/split.js'
import { PartyNet } from '../src/party-net.js'
import { effectPlan } from '../src/fidelity.js'
import { resolutionPlan } from '../src/driving-resolution.js'
import { outputExtent } from '../src/reconstruct.js'
import { frameRates, FramePacer } from '../src/pacing.js'
import { tyreMessage } from '../src/casing.js'

test('Veloce garage has 12 distinct Forza-class cars including RAESR, Skymaster Remastered, Devel Sixteen, and Monza Stradale', () => {
  assert.equal(extendedLineup.length, 12)
  assert.equal(extendedSetup.length, 12)
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const meshes = new Set()
  extendedLineup.forEach((car, i) => {
    assert.ok(PI_CLASSES[car.cls], `Valid PI class for ${car.name}`)
    assert.ok([0, 1, 2].includes(modelIdOf(i)), `modelId in 0..2 for ${car.name}`)
    assert.ok(car.blendPath && (car.blendPath.endsWith('.blend') || car.blendPath.endsWith('.glb') || car.blendPath.endsWith('.car')), `blendPath for ${car.name}`)
    assert.ok(!meshes.has(car.meshPath), `unique meshPath for ${car.name}`)
    meshes.add(car.meshPath)
    assert.ok(extendedSetup[i].gears.length >= 5)
    const r = carRatings(i)
    for (const k of ['speed', 'handling', 'accel', 'boost', 'braking']) {
      assert.ok(r[k] >= 0 && r[k] <= 100, `${car.name} ${k}=${r[k]}`)
    }
  })
  const raesr = extendedLineup[8]
  assert.equal(raesr.name, 'Tachyon Tartarus')
  assert.equal(raesr.cls, 'X')
  assert.equal(raesr.meshPath, './models/cars/8')
  for (const variant of ['8.car', '8-lite.car', '9.car', '9-lite.car', '10.car', '10-lite.car', '11.car', '11-lite.car']) {
    const filePath = path.join(root, 'public', 'models', 'cars', variant)
    const buf = fs.readFileSync(filePath)
    assert.equal(buf.toString('ascii', 0, 4), 'STR1', `${variant} has STR1 header`)
    assert.ok(buf.byteLength > 10000, `${variant} has binary geometry (${buf.byteLength} bytes)`)
  }
  // Confirm Devel Sixteen (10.car) has front axle on -Z (facing forward, not reversed)
  const d10Buf = fs.readFileSync(path.join(root, 'public', 'models', 'cars', '10.car'))
  const d10Front = d10Buf.readFloatLE(20)
  assert.ok(d10Front < 0, `Devel Sixteen front axle should be negative Z (got ${d10Front})`)
  assert.ok(raesr.grip >= 1.4, 'RAESR handling boosted')
  const skymaster = extendedLineup[9]
  assert.equal(skymaster.name, 'Skymaster Remastered')
  assert.ok(skymaster.hoverHeight > 0.15 && skymaster.hoverHeight < 0.5, 'Skymaster floats slightly')
  assert.ok(skymaster.grip >= 1.4, 'Skymaster has great handling')
  // Confirm hovercar damage reports thruster pressure/failure instead of tyres
  assert.equal(tyreMessage({ carId: 9, ride: { wheels: [{ pressure: 1 }, { pressure: 0.6 }, { pressure: 1 }, { pressure: 1 }] } }), 'Right thruster losing pressure')
  assert.equal(tyreMessage({ carId: 9, ride: { wheels: [{ pressure: 0.5 }, { pressure: 1 }, { pressure: 1 }, { pressure: 1 }] } }), 'Left thruster losing pressure')
  assert.equal(tyreMessage({ carId: 9, ride: { wheels: [{ burst: true }, { pressure: 1 }, { pressure: 1 }, { pressure: 1 }] } }), 'Front left thruster failed')
  const devel = extendedLineup[10]
  assert.equal(devel.name, 'Devel Sixteen')
  assert.ok(devel.speed >= 430, 'Devel Sixteen has extreme speed')
  assert.ok(devel.grip < 1.1, 'Devel Sixteen has mid handling')
  const monza = extendedLineup[11]
  assert.equal(monza.name, 'Monza Stradale')
  assert.equal(monza.cls, 'S1')
  assert.ok(monza.speed >= 305 && monza.speed <= 325, 'Monza Stradale sits in balanced mid/good tier')
})

test('Veloce maps include Midnight run and opt-in Test Site Proving Grounds', () => {
  assert.equal(MAPS.length, 7)
  assert.equal(MAPS[0].id, 'passo-sera')
  assert.ok(!MAPS[0].noDefaultSpawn, 'Default startup map stays Passo Sera')
  for (const m of MAPS) {
    const maxEnd = m.id === 'test-site' ? 4800 : 24000
    assert.ok(m.start >= 0 && m.end <= maxEnd && m.end > m.start, m.id)
    assert.ok(mapLength(m) >= 4000)
    assert.equal(mapById(m.id).id, m.id)
  }
  const night = mapById('costa-midnight')
  assert.equal(night.sky, 3)
  const testSite = mapById('test-site')
  assert.equal(testSite.noDefaultSpawn, true)
  assert.equal(testSite.id, 'test-site')
  assert.equal(testSite.start, 0)
  assert.equal(testSite.end, 4800)
})

test('Turbo boost depletes, boosts thrust & top speed, recharges, and obeys cooldown', () => {
  const s = new Drive()
  s.select(4) // Falco Hyper X
  resetTurbo(s)
  s.vel = 30
  s.gear = 3
  const baseCap = s.turboCap
  assert.equal(s.turbo, baseCap)
  assert.equal(turboThrustMultiplier(s), 1)
  stepTurbo(s, true, 0.5)
  assert.equal(s.boosting, true)
  assert.ok(s.turbo < baseCap)
  assert.ok(turboThrustMultiplier(s) > 1.4)
  assert.ok(turboTopBonusMs(s) > 0)
  // Release triggers burst blow-off
  stepTurbo(s, false, 0.1)
  assert.equal(s.boosting, false)
  assert.ok(s.boostBurst > 0)
  // Grant refills cleanly and caps at max
  grantTurbo(s, 500)
  assert.equal(s.turbo, baseCap)
})

test('All 9 cars drive cleanly through Drive physics without NaN or bounds errors', () => {
  for (let id = 0; id < extendedLineup.length; id++) {
    const s = new Drive()
    s.select(id)
    for (let i = 0; i < 240; i++) {
      s.tick({ throttle: 1, brake: 0, turn: i % 20 < 10 ? 0.2 : -0.2, hand: 0, boost: i > 60 })
    }
    assert.ok(Number.isFinite(s.vel) && s.vel > 5, `car ${id} moves forward`)
    assert.ok(Number.isFinite(s.d) && s.d > 0)
    assert.ok(Number.isFinite(s.turbo))
  }
})

test('Test Site Proving Grounds stays opt-in and simulates ramps, ice, split-mu, and jumps', () => {
  assert.equal(getCourse(), 'passo')
  assert.equal(isTestSite(), false)
  assert.equal(courseLength(), 24000)
  try {
    setCourse('test-site')
    assert.equal(isTestSite(), true)
    assert.equal(courseLength(), 4800)

    // Verify ramp elevation, low-grip ice sheet, split-mu contrast, and dirt/washboard zones
    let maxRampY = 0
    for (let d = 700; d <= 1450; d += 2) {
      maxRampY = Math.max(maxRampY, surfaceAt(d, 0).rampY, surfaceAt(d, -2.5).rampY)
    }
    assert.ok(maxRampY > 1.0, `Test Site has physical ramp geometry (peak=${maxRampY.toFixed(2)}m)`)

    let minIceGrip = 1, maxDirtDrag = 0, maxBump = 0
    for (let d = 1600; d <= 3400; d += 5) {
      const s = surfaceAt(d, 0)
      minIceGrip = Math.min(minIceGrip, s.grip)
      maxDirtDrag = Math.max(maxDirtDrag, s.drag)
      maxBump = Math.max(maxBump, s.bump)
    }
    assert.ok(minIceGrip < 0.35, `Test Site includes low-grip ice surface (grip=${minIceGrip})`)
    assert.ok(maxDirtDrag > 0.1, `Test Site includes loose dirt/gravel rolling drag (drag=${maxDirtDrag})`)
    assert.ok(maxBump > 0, `Test Site includes washboard/bump terrain (bump=${maxBump})`)

    // Verify asymmetric split-mu grips (left ice vs right dry tarmac) around 2240..2360m
    let foundSplitMu = false
    for (let d = 2220; d <= 2390; d += 5) {
      const left = surfaceAt(d, -2.5), right = surfaceAt(d, 2.5)
      if (left.grip < 0.4 && right.grip >= 0.85) { foundSplitMu = true; break }
    }
    assert.ok(foundSplitMu, 'Split-mu section differentiates left ice from right dry tarmac')

    // Drive RAESR Tachyon Tartarus onto a ramp and verify airborne jump + landing event
    let landed = false
    const s = new Drive(kind => { if (kind === 'land') landed = true })
    s.courseStart = 0
    s.courseEnd = 4800
    s.select(8)
    s.reset(850)
    s.l = -2.2
    s.vel = 68
    let maxAirY = 0
    for (let i = 0; i < 360; i++) {
      s.tick({ throttle: 1, brake: 0, turn: 0, hand: 0, boost: true })
      maxAirY = Math.max(maxAirY, s.airY || 0)
    }
    assert.ok(Number.isFinite(s.vel) && Number.isFinite(s.airY) && Number.isFinite(s.airPitch))
    assert.ok(maxAirY > 0.2, `Car launches airborne off ramp (maxAirY=${maxAirY.toFixed(2)}m)`)
    assert.equal(landed, true, 'Landing emits land event')
  } finally {
    setCourse('passo')
  }
})

test('Party side-by-side comparison pairs P1 Host left and P2 Guest right with gap tracking', () => {
  const host = { id: 'h1', name: 'Alex', isHost: true, carId: 3 }
  const guest = { id: 'g1', name: 'Maya', isHost: false, carId: 4 }
  const mockApp = {
    state: { carId: 3, d: 120, l: -1.45, kmh: 180, turbo: 80, turboCap: 100, boosting: true, timing: 4.2 },
    prefs: { paints: { 3: 0, 4: 1 }, designs: {} },
    party: {
      inSession: true,
      settings: { mapId: MAPS[0].id },
      net: {
        selfId: 'h1',
        members: new Map([['h1', host], ['g1', guest]])
      },
      remoteCars: new Map([['g1', { active: true, carId: 4, d: 112, l: 1.45, speed: 46, turboPct: 0.9, boostLevel: 0 }]])
    }
  }
  const cmp = getPartyComparison(mockApp)
  assert.equal(cmp.active, true)
  assert.equal(cmp.p1.name, 'Alex')
  assert.equal(cmp.p2.name, 'Maya')
  assert.equal(cmp.leader, 1)
  assert.equal(cmp.gapM, 8)
})

async function waitUntil(pred, timeout = 1500) {
  const end = Date.now() + timeout
  while (!pred() && Date.now() < end) await new Promise(r => setTimeout(r, 15))
}

test('PartyNet syncs two local drivers over BroadcastChannel and recovers from ping keepalive', async () => {
  const host = new PartyNet({})
  const guest = new PartyNet({})
  try {
    host.role = 'host'
    host.code = 'TST42A'
    host.settings = { mapId: MAPS[0].id, mode: 'race', weather: 0, sky: 0, isPublic: true }
    host.members.set(host.selfId, { id: host.selfId, name: 'Host P1', carId: 3, isHost: true, ready: true, lastSeen: Date.now() })
    host.attachBroadcast()

    guest.role = 'guest'
    guest.code = 'TST42A'
    guest.selfProfile = { id: guest.selfId, name: 'Guest P2', carId: 4 }
    guest.selfReady = true
    guest.attachBroadcast()

    guest.sendBC({ t: 'hello', from: guest.selfId, profile: guest.selfProfile, ready: true })
    await waitUntil(() => host.members.size === 2 && guest.members.size === 2)
    assert.equal(host.members.size, 2, 'host sees guest after hello')
    assert.equal(guest.members.size, 2, 'guest sees roster after hello')

    // Verify 20s idle does NOT prune guest (timeout is now 90s)
    host.members.get(guest.selfId).lastSeen = Date.now() - 20000
    host.pruneAndBroadcast()
    assert.equal(host.members.size, 2, '20s idle keeps guest in party')

    // Verify >90s prune recovers automatically on next guest ping
    host.members.get(guest.selfId).lastSeen = Date.now() - 95000
    host.pruneAndBroadcast()
    assert.equal(host.members.size, 1, '95s idle prunes guest')
    guest.sendToHost({ t: 'ping', profile: guest.selfProfile, ready: true })
    await waitUntil(() => host.members.size === 2)
    assert.equal(host.members.size, 2, 'ping restores guest automatically')
    assert.equal(host.members.get(guest.selfId).ready, true, 'ping preserves guest ready state')
  } finally {
    guest.close()
    host.close()
  }
})

test('Lightweight mode automatically disables heavy AO/shadows and defaults cap to 120 FPS', async () => {
  const { profiles } = await import('../src/fidelity.js')
  assert.equal(frameRates[0], 120, 'Default frameLimit[0] is 120 FPS')
  const pacer = new FramePacer()
  let presented = 0
  for (let i = 0; i < 120; i++) {
    if (pacer.present(i * (1000 / 120), frameRates[0])) presented++
  }
  assert.ok(presented >= 118, `120 FPS pacer delivered ${presented}/120 frames`)
  const autoPlan = resolutionPlan(profiles[0], 1920, 1080, 1.25)
  assert.ok(autoPlan.floor <= 0.56, `Auto floor ${autoPlan.floor} allows scaling down cleanly`)
  const lightFx = effectPlan(profiles[0], 0.55, true)
  assert.ok(lightFx.detail <= 0.57, `Light Auto skips 15-tap cavity AO (detail=${lightFx.detail})`)
  assert.equal(lightFx.atlas, 1024, 'Light Auto drops shadow map to 1024')
  assert.equal(lightFx.paint, 128, 'Light Auto drops cubemap probe to 128')
  const [ow, oh] = outputExtent(640, 360, 1920, 1080, 1, true, 580000)
  assert.ok(ow * oh <= 600000, `Capped reconstruct output (${ow}x${oh}) saves bandwidth`)
})
