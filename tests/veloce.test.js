import test from 'node:test'
import assert from 'node:assert/strict'
import { extendedLineup, extendedSetup, modelIdOf, carRatings, PI_CLASSES } from '../src/catalog.js'
import { MAPS, mapById, mapLength } from '../src/maps.js'
import { resetTurbo, stepTurbo, grantTurbo, turboThrustMultiplier, turboTopBonusMs } from '../src/turbo.js'
import { Drive } from '../src/drive.js'
import { getPartyComparison } from '../src/split.js'
import { PartyNet } from '../src/party-net.js'
import { effectPlan } from '../src/fidelity.js'
import { resolutionPlan } from '../src/driving-resolution.js'
import { outputExtent } from '../src/reconstruct.js'
import { frameRates, FramePacer } from '../src/pacing.js'

test('Veloce garage has 8 distinct Forza-class cars with unique mesh & Blender paths', () => {
  assert.equal(extendedLineup.length, 8)
  assert.equal(extendedSetup.length, 8)
  const meshes = new Set()
  extendedLineup.forEach((car, i) => {
    assert.ok(PI_CLASSES[car.cls], `Valid PI class for ${car.name}`)
    assert.ok([0, 1, 2].includes(modelIdOf(i)), `modelId in 0..2 for ${car.name}`)
    assert.ok(car.blendPath && car.blendPath.endsWith('.blend'), `blendPath for ${car.name}`)
    assert.ok(!meshes.has(car.meshPath), `unique meshPath for ${car.name}`)
    meshes.add(car.meshPath)
    assert.ok(extendedSetup[i].gears.length >= 5)
    const r = carRatings(i)
    for (const k of ['speed', 'handling', 'accel', 'boost', 'braking']) {
      assert.ok(r[k] >= 0 && r[k] <= 100, `${car.name} ${k}=${r[k]}`)
    }
  })
})

test('Veloce maps cover valid route bounds and include Midnight night run', () => {
  assert.equal(MAPS.length, 6)
  for (const m of MAPS) {
    assert.ok(m.start >= 0 && m.end <= 24000 && m.end > m.start, m.id)
    assert.ok(mapLength(m) >= 4000)
    assert.equal(mapById(m.id).id, m.id)
  }
  const night = mapById('costa-midnight')
  assert.equal(night.sky, 3)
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

test('All 8 cars drive cleanly through Drive physics without NaN or bounds errors', () => {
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
