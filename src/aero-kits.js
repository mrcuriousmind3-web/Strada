import * as T from 'three'
import { carMeta } from './catalog.js'

// Procedural 3D aero kits (carbon swan-neck GT wings, splitters, diffusers,
// rally roof scoops) + glowing twin Nitro exhaust flame cones attached to Motor.
const carbonMat = () => new T.MeshStandardMaterial({
  color: 0x16191f,
  roughness: 0.34,
  metalness: 0.55
})

const accentMat = (hex = 0xff4d6d) => new T.MeshStandardMaterial({
  color: hex,
  emissive: hex,
  emissiveIntensity: 0.35,
  roughness: 0.25,
  metalness: 0.3
})

function buildWing({ width = 1.82, y = 1.06, z = 2.08, height = 0.24, chord = 0.28, accent = 0x38bdf8, swan = true }) {
  const g = new T.Group()
  g.name = 'AeroWing'
  const cMat = carbonMat()
  const aMat = accentMat(accent)

  const blade = new T.Mesh(new T.BoxGeometry(width, 0.032, chord), cMat)
  blade.position.set(0, y, z)
  blade.rotation.x = 0.14
  g.add(blade)

  // Gurney flap along trailing edge
  const flap = new T.Mesh(new T.BoxGeometry(width, 0.036, 0.025), aMat)
  flap.position.set(0, y + 0.028, z + chord * 0.48)
  g.add(flap)

  // Endplates
  const plateGeo = new T.BoxGeometry(0.024, 0.19, chord * 1.18)
  for (const s of [-1, 1]) {
    const plate = new T.Mesh(plateGeo, cMat)
    plate.position.set(s * (width * 0.5 + 0.01), y - 0.01, z + 0.02)
    g.add(plate)

    const stripe = new T.Mesh(new T.BoxGeometry(0.028, 0.032, chord * 0.96), aMat)
    stripe.position.set(s * (width * 0.5 + 0.011), y + 0.055, z + 0.02)
    g.add(stripe)

    // Pylons
    const pylon = new T.Mesh(new T.BoxGeometry(0.034, height, 0.09), cMat)
    pylon.position.set(s * 0.38, y - height * 0.5, z - (swan ? 0.06 : 0))
    pylon.rotation.x = swan ? -0.22 : 0.08
    g.add(pylon)
  }
  return g
}

function buildSplitter({ width = 1.88, y = 0.14, z = -2.18, depth = 0.24, accent = 0xff4d6d }) {
  const g = new T.Group()
  g.name = 'AeroSplitter'
  const cMat = carbonMat()
  const lip = new T.Mesh(new T.BoxGeometry(width, 0.026, depth), cMat)
  lip.position.set(0, y, z)
  g.add(lip)
  const trim = new T.Mesh(new T.BoxGeometry(width + 0.02, 0.012, 0.035), accentMat(accent))
  trim.position.set(0, y + 0.008, z - depth * 0.46)
  g.add(trim)
  // Canards
  const canGeo = new T.BoxGeometry(0.09, 0.018, 0.22)
  for (const s of [-1, 1]) {
    const c = new T.Mesh(canGeo, cMat)
    c.position.set(s * (width * 0.5 - 0.02), y + 0.19, z + 0.16)
    c.rotation.set(0.28, s * 0.22, s * -0.2)
    g.add(c)
  }
  return g
}

function buildRoofScoop(y = 1.31, z = -0.02, accent = 0xffc353) {
  const g = new T.Group()
  g.name = 'RallyScoop'
  const cMat = carbonMat()
  const body = new T.Mesh(new T.BoxGeometry(0.32, 0.085, 0.44), cMat)
  body.position.set(0, y, z)
  g.add(body)
  const rim = new T.Mesh(new T.BoxGeometry(0.33, 0.016, 0.05), accentMat(accent))
  rim.position.set(0, y + 0.038, z - 0.21)
  g.add(rim)
  // Front rally light pod
  const bar = new T.Mesh(new T.BoxGeometry(0.76, 0.09, 0.11), cMat)
  bar.position.set(0, 0.72, -2.02)
  g.add(bar)
  const lampGeo = new T.CylinderGeometry(0.055, 0.055, 0.04, 14)
  const lampMat = new T.MeshBasicMaterial({ color: 0xfff3cf })
  for (let i = 0; i < 4; i++) {
    const l = new T.Mesh(lampGeo, lampMat)
    l.rotation.x = Math.PI * 0.5
    l.position.set(-0.27 + i * 0.18, 0.72, -2.08)
    g.add(l)
  }
  return g
}

function buildExhaustFlames(modelId, customOffsets) {
  const g = new T.Group()
  g.name = 'NitroFlames'
  const outerGeo = new T.ConeGeometry(0.11, 1.35, 14, 1, true)
  outerGeo.rotateX(Math.PI * 0.5)
  outerGeo.translate(0, 0, 0.675)

  const innerGeo = new T.ConeGeometry(0.058, 0.92, 12, 1, true)
  innerGeo.rotateX(Math.PI * 0.5)
  innerGeo.translate(0, 0, 0.46)

  const outerMat = new T.MeshBasicMaterial({
    color: 0x00d9ff,
    transparent: true,
    opacity: 0.72,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  })
  const innerMat = new T.MeshBasicMaterial({
    color: 0xfff4ff,
    transparent: true,
    opacity: 0.95,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  })

  const offsets = customOffsets?.length
    ? customOffsets
    : modelId === 1
      ? [[-0.24, 0.34, 2.34], [0.24, 0.34, 2.34]]
      : modelId === 2
        ? [[-0.48, 0.30, 2.18], [0.48, 0.30, 2.18]]
        : [[-0.36, 0.31, 2.24], [0.36, 0.31, 2.24]]

  const jets = offsets.map(([x, y, z]) => {
    const j = new T.Group()
    j.position.set(x, y, z)
    j.add(new T.Mesh(outerGeo, outerMat))
    j.add(new T.Mesh(innerGeo, innerMat))
    g.add(j)
    return j
  })

  // Soft rear cyan exhaust glow point light
  const glow = new T.PointLight(0x00d9ff, 0, 9, 1.8)
  glow.position.set(0, 0.42, 2.7)
  g.add(glow)

  g.visible = false
  return {
    group: g,
    update(level = 0, burst = 0, time = 0) {
      const power = Math.max(level, burst * 0.68)
      if (power < 0.03) {
        g.visible = false
        glow.intensity = 0
        return
      }
      g.visible = true
      const flicker = 0.84 + 0.28 * Math.sin(time * 88) + 0.14 * Math.sin(time * 143)
      const scaleZ = Math.max(0.12, power * flicker * (1 + burst * 0.45))
      const scaleXY = 0.65 + 0.42 * power
      for (let i = 0; i < jets.length; i++) {
        jets[i].scale.set(scaleXY, scaleXY, scaleZ * (i ? 0.94 : 1.04))
      }
      outerMat.color.setHex(burst > 0.35 && level < 0.3 ? 0xff7a18 : 0x00d9ff)
      outerMat.opacity = Math.min(0.88, power * 0.78)
      innerMat.opacity = Math.min(1, power * 0.98)
      glow.color.setHex(burst > 0.35 && level < 0.3 ? 0xff8a24 : 0x00d9ff)
      glow.intensity = power * 5.2
    }
  }
}

export function attachAeroKit(motor, carId, layer = 2) {
  const existing = motor.shell.getObjectByName('VeloceKit')
  if (existing) existing.removeFromParent()
  const flamesExisting = motor.shell.getObjectByName('NitroFlames')
  if (flamesExisting) flamesExisting.removeFromParent()

  const meta = carMeta(carId)
  const kitGroup = new T.Group()
  kitGroup.name = 'VeloceKit'
  const kit = meta.customMesh ? 'none' : (meta.aeroKit || 'none')
  const mId = meta.modelId ?? 0

  if (kit === 'gt') {
    kitGroup.add(buildWing({ width: 1.92, y: 1.18, z: 2.02, height: 0.31, chord: 0.30, accent: 0xff4d6d, swan: true }))
    kitGroup.add(buildSplitter({ width: 1.92, y: 0.14, z: -2.18, depth: 0.25, accent: 0xff4d6d }))
  } else if (kit === 'hyper') {
    kitGroup.add(buildWing({ width: 2.04, y: 1.14, z: 2.18, height: 0.30, chord: 0.34, accent: 0x34e6a3, swan: true }))
    kitGroup.add(buildSplitter({ width: 2.02, y: 0.12, z: -2.26, depth: 0.28, accent: 0x34e6a3 }))
  } else if (kit === 'rally') {
    kitGroup.add(buildWing({ width: 1.66, y: 1.18, z: 2.02, height: 0.22, chord: 0.26, accent: 0xffc353, swan: false }))
    kitGroup.add(buildRoofScoop(1.30, -0.05, 0xffc353))
  } else if (kit === 'endurance') {
    kitGroup.add(buildWing({ width: 2.00, y: 1.22, z: 2.12, height: 0.35, chord: 0.36, accent: 0xff9f1c, swan: true }))
    kitGroup.add(buildSplitter({ width: 2.00, y: 0.13, z: -2.24, depth: 0.26, accent: 0xff9f1c }))
  } else if (kit === 'drift') {
    kitGroup.add(buildWing({ width: 1.88, y: 1.26, z: 2.10, height: 0.38, chord: 0.29, accent: 0xa855f7, swan: false }))
    kitGroup.add(buildSplitter({ width: 1.84, y: 0.14, z: -2.15, depth: 0.22, accent: 0xa855f7 }))
  } else if (kit === 'spyder') {
    // Clean subtle ducktail lip spoiler
    const lip = new T.Mesh(new T.BoxGeometry(1.56, 0.04, 0.16), carbonMat())
    lip.position.set(0, 0.89, 2.06)
    lip.rotation.x = 0.22
    kitGroup.add(lip)
  }

  kitGroup.traverse(o => { if (o.isMesh) o.layers.set(layer) })
  motor.shell.add(kitGroup)

  const flames = buildExhaustFlames(mId, meta.exhaustOffsets)
  flames.group.traverse(o => { if (o.isMesh || o.isLight) o.layers.set(layer) })
  motor.shell.add(flames.group)
  motor.updateFlames = flames.update
  motor.kitId = carId
}