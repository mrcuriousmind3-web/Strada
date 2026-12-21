import * as T from 'three'
import { MathUtils } from 'three'

const { clamp, lerp } = MathUtils
const { abs, cos, max, min, sin, sqrt } = Math

export const TEST_LENGTH = 4800
export const TEST_STAGE = 800
export const TEST_FINISH_NAME = 'Proving Finish'

export const TEST_SECTIONS = [
  { name: 'Launch & Speed Strip', label: '0–350 km/h test', start: 0 },
  { name: 'Stunt Ramp Park', label: 'Jumps & tabletops', start: 800 },
  { name: 'Ice & Skidpad Arena', label: 'Slide & split-μ', start: 1600 },
  { name: 'Off-Road & Washboard', label: 'Dirt & mogul bumps', start: 2400 },
  { name: 'Slalom & Hill Climb', label: 'Handling & torque', start: 3200 },
  { name: 'High-Banked Bowl', label: 'Banking & top speed', start: 4000 }
]

const smooth = (a, b, x) => {
  const f = clamp((x - a) / (b - a || 1), 0, 1)
  return f * f * (3 - 2 * f)
}
const mix = lerp

// Proving grounds spline tables (independent coordinates so Passo stays bit-exact)
const PAD = 320
const SIZE = TEST_LENGTH + PAD * 2 + 16
const TX = new Float64Array(SIZE)
const TZ = new Float64Array(SIZE)
const TY = new Float64Array(SIZE)
const TA = new Float64Array(SIZE)
const TK = new Float64Array(SIZE)
const TS = new Float64Array(SIZE)
const TB = new Float64Array(SIZE)

const CURVE_K = [
  [-400, 0], [0, 0], [1480, 0],
  [1620, 0.0085], [1760, 0.0085], [1860, -0.0075], [2020, -0.0075], [2180, 0],
  [2450, 0], [2680, 0.0065], [2830, -0.0065], [2980, 0],
  [3180, 0], [3260, 0.020], [3350, -0.022], [3440, 0.022], [3530, -0.022], [3620, 0.018], [3710, 0],
  [4180, 0], [4280, -0.0095], [4560, -0.0095], [4680, 0], [5200, 0]
]

const ELEV_Y = [
  [-400, 14], [0, 14], [1480, 14], [2440, 14],
  [2660, 15.5], [2800, 13.8], [2960, 14.5], [3180, 14],
  [3710, 14], [3850, 24.5], [3990, 38.0], [4060, 36.0], [4210, 18.0], [4300, 14.0],
  [4850, 14.0], [5200, 14.0]
]

const BANK_B = [
  [-400, 0], [4180, 0], [4260, 0.25], [4580, 0.25], [4670, 0], [5200, 0]
]

function sampleLinear(tbl, d) {
  if (d <= tbl[0][0]) return tbl[0][1]
  for (let i = 0; i < tbl.length - 1; i++) {
    const [a, v0] = tbl[i], [b, v1] = tbl[i + 1]
    if (d <= b) {
      const t = smooth(a, b, d)
      return mix(v0, v1, t)
    }
  }
  return tbl[tbl.length - 1][1]
}

function buildTestPath() {
  let headingAcc = 0
  for (let i = 0; i < SIZE; i++) {
    const d = i - PAD
    TK[i] = sampleLinear(CURVE_K, d)
    if (i > 0) headingAcc += 0.5 * (TK[i - 1] + TK[i])
    TA[i] = headingAcc
    TY[i] = sampleLinear(ELEV_Y, d)
    TB[i] = sampleLinear(BANK_B, d)
    if (i > 0) {
      const theta = 0.5 * (TA[i - 1] + TA[i])
      const len = Math.sqrt(Math.max(0.1, 1 - (TY[i] - TY[i - 1]) ** 2))
      TX[i] = TX[i - 1] + Math.sin(theta) * len
      TZ[i] = TZ[i - 1] - Math.cos(theta) * len
    }
  }
  for (let i = 1; i < SIZE - 1; i++) {
    TS[i] = (TY[i + 1] - TY[i - 1]) * 0.5
  }
  const ox = TX[PAD], oz = TZ[PAD]
  for (let i = 0; i < SIZE; i++) {
    TX[i] -= ox
    TZ[i] -= oz
  }
}
buildTestPath()

const tGet = (arr, d) => {
  const a = clamp(d + PAD, 1, SIZE - 3)
  const i = Math.floor(a)
  return mix(arr[i], arr[i + 1], a - i)
}

export const testHeading = d => tGet(TA, d)
export const testGrade = d => tGet(TS, d)
export const testAltitude = d => tGet(TY, d)
export const testCurve = d => tGet(TK, d)
export const testBank = d => tGet(TB, d)

// Track half-width in metres per proving-ground sector
export function testWidth(d) {
  let w = 6.8
  // Ramp Park widens for side-by-side jumps & tabletops
  w = mix(w, 8.8, smooth(720, 770, d) * (1 - smooth(1430, 1490, d)))
  // Ice & Wet Skidpad Arena opens out to +/-14 m wide pad
  w = mix(w, 14.0, smooth(1440, 1520, d) * (1 - smooth(2350, 2430, d)))
  // Off-road & Moguls +/-8.2 m
  w = mix(w, 8.2, smooth(2410, 2460, d) * (1 - smooth(3160, 3220, d)))
  // Banked Bowl +/-9.0 m
  w = mix(w, 9.0, smooth(4190, 4270, d) * (1 - smooth(4580, 4660, d)))
  return w
}

// Physical 3D Ramps definition: [dStart, dEnd, lMin, lMax, heightFn, colorHex]
export const TEST_RAMPS = [
  // 1. Warmup Kicker (Left lane only; right remains flat bypass)
  { id: 'kicker-L', a: 760, b: 794, l0: -7.6, l1: -1.1, topY: 1.65, kind: 'wedge', color: 0xff9f1c },
  // 2. Side-by-Side Twin Ramps (Left + Right symmetric for P1 & P2 party jumps!)
  { id: 'twin-L', a: 890, b: 926, l0: -7.6, l1: -1.0, topY: 2.50, kind: 'wedge', color: 0xff4d6d },
  { id: 'twin-R', a: 890, b: 926, l0: 1.0, l1: 7.6, topY: 2.50, kind: 'wedge', color: 0x00d9ff },
  // 3. Full-width Tabletop Jump (up-ramp, elevated flat plateau, catch down-ramp)
  { id: 'tabletop', a: 1050, b: 1152, l0: -8.1, l1: 8.1, topY: 2.40, kind: 'tabletop', upEnd: 1082, downStart: 1120, color: 0x34e6a3 },
  // 4. Mega Launch Ramp + Gap + Landing Catch Deck
  { id: 'mega-launch', a: 1250, b: 1294, l0: -7.0, l1: 7.0, topY: 4.00, kind: 'wedge', color: 0xfacc15 },
  { id: 'mega-land', a: 1338, b: 1420, l0: -7.5, l1: 7.5, topY: 3.10, kind: 'down', color: 0x38bdf8 }
]

function rampElevationAt(r, d, l) {
  if (d < r.a || d > r.b || l < r.l0 || l > r.l1) return 0
  if (r.kind === 'wedge') {
    const t = clamp((d - r.a) / (r.b - r.a), 0, 1)
    return r.topY * (0.28 * t + 0.72 * t * t)
  }
  if (r.kind === 'down') {
    const t = clamp((d - r.a) / (r.b - r.a), 0, 1)
    return r.topY * (1 - t)
  }
  // Tabletop
  if (d <= r.upEnd) {
    const t = clamp((d - r.a) / (r.upEnd - r.a), 0, 1)
    return r.topY * smooth(0, 1, t)
  }
  if (d <= r.downStart) return r.topY
  const t = clamp((d - r.downStart) / (r.b - r.downStart), 0, 1)
  return r.topY * (1 - smooth(0, 1, t))
}

function rampSlopeAt(r, d, l) {
  if (d < r.a || d > r.b || l < r.l0 || l > r.l1) return 0
  if (r.kind === 'wedge') {
    const span = r.b - r.a
    const t = clamp((d - r.a) / span, 0, 1)
    return (r.topY * (0.28 + 1.44 * t)) / span
  }
  if (r.kind === 'down') {
    return -r.topY / (r.b - r.a)
  }
  if (d <= r.upEnd) {
    const span = r.upEnd - r.a
    const t = clamp((d - r.a) / span, 0, 1)
    return (r.topY * 6 * t * (1 - t)) / span
  }
  if (d <= r.downStart) return 0
  const span = r.b - r.downStart
  const t = clamp((d - r.downStart) / span, 0, 1)
  return (-r.topY * 6 * t * (1 - t)) / span
}

// Integrated road displacement (washboard + dirt moguls baked into road mesh)
export function testRoadDisplacement(d, l) {
  let y = 0
  // Washboard suspension strips (2420..2640)
  if (d > 2420 && d < 2640) {
    const env = smooth(2420, 2440, d) * (1 - smooth(2620, 2640, d))
    const asym = l < 0 ? 1 : -1
    y += env * (0.052 * Math.sin(d * 1.9) + 0.032 * asym * Math.sin(d * 0.95))
  }
  // Rhythm dirt moguls (2990..3190)
  if (d > 2990 && d < 3190) {
    const env = smooth(2990, 3015, d) * (1 - smooth(3165, 3190, d))
    y += env * 1.05 * Math.pow(Math.max(0, Math.sin((d - 2990) * Math.PI / 50)), 1.35)
  }
  return y
}

// Complete proving-ground surface query for physics (ramps, grip, drag, bumps)
export function testSurfaceAt(d, l) {
  const disp = testRoadDisplacement(d, l)
  let rampY = disp
  let activeRamp = null
  for (let i = 0; i < TEST_RAMPS.length; i++) {
    const h = rampElevationAt(TEST_RAMPS[i], d, l)
    if (h > rampY) { rampY = h; activeRamp = TEST_RAMPS[i] }
  }

  // Analytical slope along active ramp prevents lip discontinuity dropoffs
  const slope = activeRamp
    ? rampSlopeAt(activeRamp, d, l)
    : (testRoadDisplacement(d + 0.5, l) - testRoadDisplacement(d - 0.5, l))

  let grip = 1.05
  let drag = 0
  let bump = 0
  let zone = 0

  if (d < 750) {
    grip = 1.12; zone = 0 // High-grip launchpad
  } else if (d < 1580) {
    grip = 1.06; zone = 1 // Ramp park
  } else if (d < 1865) {
    grip = 0.56; zone = 2 // Wet polished skidpad
  } else if (d < 2165) {
    grip = 0.34; drag = 0.015; zone = 3 // Blue Ice / Zero-Grip Slide Sheet
  } else if (d < 2390) {
    grip = l < 0 ? 0.35 : 1.10; zone = 4 // Split-mu Left Ice / Right Sticky Tarmac
  } else if (d < 2655) {
    grip = 0.90; drag = 0.03; zone = 5 // Washboard cobble & bump test
    bump = 0.022 * sin(d * 1.9 + (l < 0 ? 0 : 1.5))
  } else if (d < 3200) {
    grip = 0.62; drag = 0.16; zone = 6 // Dirt, loose gravel & moguls
    bump = 0.012 * sin(d * 1.1 + l * 0.7) + 0.008 * cos(d * 2.7 - l)
  } else if (d < 3720) {
    grip = 1.08; zone = 7 // Slalom chicane
  } else {
    grip = 1.10; zone = 8 // Hill climb & high-banked bowl
  }

  return { rampY, slope, grip, drag, bump, zone }
}

export function testRoadPoint(d, l = 0, h = 0, target = new T.Vector3()) {
  const a = testHeading(d)
  return target.set(
    tGet(TX, d) + l * Math.cos(a),
    tGet(TY, d) + h + l * testBank(d),
    tGet(TZ, d) + l * Math.sin(a)
  )
}

export function testTerrainHeight(d, l) {
  const w = testWidth(d)
  const y0 = tGet(TY, d) + testBank(d) * clamp(l, -w - 2, w + 2)
  const edge = Math.max(0, Math.abs(l) - (w + 0.6))
  if (edge <= 0) return y0 - 0.05
  // Rolling proving-grounds infill around tarmac, safely dropping off very far left for Chart waterline compatibility
  if (l <= -166) return -6
  const hill = smooth(1, 34, edge) * (1.2 + 5.5 * (0.5 + 0.5 * Math.sin(d * 0.013 + l * 0.031)) + Math.min(28, edge * 0.14))
  let y = y0 - 0.04 + hill
  if (l < -120) y = mix(y, -6, smooth(-120, -162, l))
  return y
}

// Lightweight 3D proving-grounds props (ramps, zone portal gantries, slalom cones, 100-700m distance markers)
export class TestSiteArena {
  constructor() {
    this.root = new T.Group()
    this.root.name = 'TestSiteArena'
    this.root.visible = false
    this.built = false
  }

  ensureBuilt() {
    if (this.built) return
    this.built = true
    this.buildRamps()
    this.buildZonePortals()
    this.buildSlalomAndMarkers()
    this.root.updateMatrixWorld(true)
    this.root.traverse(o => {
      o.layers.enable(0)
      o.layers.enable(1)
      o.layers.enable(3)
    })
  }

  buildRamps() {
    const steelMat = new T.MeshLambertMaterial({ color: 0x262c36, side: T.DoubleSide })
    const p = new T.Vector3(), p2 = new T.Vector3()
    for (const r of TEST_RAMPS) {
      const steps = Math.max(8, Math.round((r.b - r.a) / 2))
      const pos = [], idx = []
      for (let i = 0; i <= steps; i++) {
        const d = lerp(r.a, r.b, i / steps)
        const h = rampElevationAt(r, d, (r.l0 + r.l1) * 0.5)
        const aL = testRoadPoint(d, r.l0, h, new T.Vector3())
        const aR = testRoadPoint(d, r.l1, h, new T.Vector3())
        const bL = testRoadPoint(d, r.l0, 0, new T.Vector3())
        const bR = testRoadPoint(d, r.l1, 0, new T.Vector3())
        const base = pos.length / 3
        pos.push(aL.x, aL.y, aL.z, aR.x, aR.y, aR.z, bL.x, bL.y, bL.z, bR.x, bR.y, bR.z)
        if (i > 0) {
          const prev = base - 4
          // Top deck
          idx.push(prev, base, base + 1, prev, base + 1, prev + 1)
          // Left side skirt
          idx.push(prev + 2, prev, base, prev + 2, base, base + 2)
          // Right side skirt
          idx.push(prev + 1, prev + 3, base + 3, prev + 1, base + 3, base + 1)
        }
      }
      // Cap tall launch/end face (and leading bulkhead on landing catcher ramps)
      const end = steps * 4
      idx.push(end + 2, end, end + 1, end + 2, end + 1, end + 3)
      if (r.kind === 'down') idx.push(0, 2, 3, 0, 3, 1)

      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const mat = new T.MeshLambertMaterial({ color: r.color, side: T.DoubleSide })
      const mesh = new T.Mesh(geo, mat)
      mesh.name = 'Ramp_' + r.id
      this.root.add(mesh)

      // High-visibility white/dark edge curbs along ramp edges
      for (const lSide of [r.l0, r.l1]) {
        testRoadPoint(r.a, lSide, 0.25, p)
        testRoadPoint(r.b, lSide, 0.25, p2)
        const beacon = new T.Mesh(new T.BoxGeometry(0.26, r.topY + 0.6, 0.26), steelMat)
        beacon.position.set(p2.x, testAltitude(r.b) + r.topY * 0.5, p2.z)
        this.root.add(beacon)
      }
    }
  }

  buildZonePortals() {
    const portals = [
      { d: 0, color: 0x00f5d4 },
      { d: 750, color: 0xff9f1c },
      { d: 1580, color: 0x38bdf8 },
      { d: 2400, color: 0xea580c },
      { d: 3200, color: 0xff4d6d },
      { d: 4220, color: 0xa855f7 }
    ]
    const darkMat = new T.MeshBasicMaterial({ color: 0x11161f })
    for (const gate of portals) {
      const w = testWidth(gate.d) + 0.5
      const grp = new T.Group()
      const stripMat = new T.MeshBasicMaterial({ color: gate.color })
      for (const s of [-1, 1]) {
        const post = new T.Mesh(new T.BoxGeometry(0.45, 7.0, 0.55), darkMat)
        post.position.set(s * w, 3.5, 0)
        grp.add(post)
        const glow = new T.Mesh(new T.BoxGeometry(0.16, 6.6, 0.60), stripMat)
        glow.position.set(s * (w - 0.2), 3.3, 0)
        grp.add(glow)
      }
      const beam = new T.Mesh(new T.BoxGeometry(w * 2 + 0.8, 0.95, 0.68), darkMat)
      beam.position.set(0, 6.6, 0)
      grp.add(beam)
      const trim = new T.Mesh(new T.BoxGeometry(w * 2 + 0.9, 0.16, 0.72), stripMat)
      trim.position.set(0, 6.08, 0)
      grp.add(trim)
      grp.position.copy(testRoadPoint(gate.d, 0, 0))
      grp.rotation.set(0, -testHeading(gate.d), testBank(gate.d))
      this.root.add(grp)
    }
  }

  buildSlalomAndMarkers() {
    // Distance markers along Launch Strip (100m, 200m, 400m, 600m) + Slalom Pylons (3220..3680)
    const pylonGeo = new T.ConeGeometry(0.22, 0.72, 8)
    const pylonMat = new T.MeshBasicMaterial({ color: 0xff5a1f })
    const stripeMat = new T.MeshBasicMaterial({ color: 0xffffff })
    const distPosts = [100, 200, 400, 600]
    for (const dm of distPosts) {
      for (const s of [-1, 1]) {
        const p = testRoadPoint(dm, s * (testWidth(dm) + 0.5), 1.4)
        const board = new T.Mesh(new T.BoxGeometry(0.9, 0.6, 0.18), s < 0 ? pylonMat : stripeMat)
        board.position.copy(p)
        board.rotation.y = -testHeading(dm)
        this.root.add(board)
      }
    }
    // Slalom gate cones along chicane shoulders & alternating weave checkpoints
    for (let d = 3210; d <= 3690; d += 24) {
      const k = testCurve(d)
      const side = k >= 0 ? -1 : 1
      const p = testRoadPoint(d, side * 3.8, 0.36)
      const cone = new T.Mesh(pylonGeo, pylonMat)
      cone.position.copy(p)
      this.root.add(cone)
    }
  }
}