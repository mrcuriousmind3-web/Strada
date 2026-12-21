import * as T from 'three'
import { roadPoint, curve, heading, clamp, LENGTH, courseLength, isTestSite, surfaceAt } from './route.js'

// Colorblind-safe palettes for the Forza-style dynamic racing / braking line
const PALETTES = [
  // Standard (Cyan / Amber / Crimson)
  { fast: [0.06, 0.88, 1.0], caution: [1.0, 0.74, 0.12], brake: [1.0, 0.18, 0.28] },
  // Deuteranopia / Protanopia (Blue / Yellow / White-Magenta)
  { fast: [0.22, 0.62, 1.0], caution: [1.0, 0.88, 0.20], brake: [1.0, 0.30, 0.82] },
  // Tritanopia (Teal / Coral / Deep Orange)
  { fast: [0.12, 0.86, 0.78], caution: [1.0, 0.62, 0.35], brake: [1.0, 0.16, 0.16] }
]

const SEGMENTS = 48
const STEP = 4.2 // metres ahead per segment (~200 m preview)

// Real 3D Forza-style driving line painted gently above the asphalt with
// curvature-based speed/braking tinting + sleek Finish Gate arch!
export class HorizonGuides {
  constructor(scene) {
    this.scene = scene
    this.enabled = true
    this.palette = 0

    // Dynamic driving line ribbon (triangle strip via non-indexed triangles)
    const count = SEGMENTS * 6
    this.pos = new Float32Array(count * 3)
    this.col = new Float32Array(count * 3)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.BufferAttribute(this.col, 3))

    this.lineMat = new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
    this.ribbon = new T.Mesh(geo, this.lineMat)
    this.ribbon.frustumCulled = false
    this.ribbon.renderOrder = 3
    this.ribbon.layers.set(0)
    scene.add(this.ribbon)

    // Sleek Horizon Festival Start/Finish Gantry Arch
    this.arch = this.buildArch()
    this.archD = -1
    this.arch.visible = false
    scene.add(this.arch)
  }

  buildArch() {
    const g = new T.Group()
    g.name = 'FestivalArch'
    const dark = new T.MeshBasicMaterial({ color: 0x10141c })
    const glowA = new T.MeshBasicMaterial({ color: 0xff4d6d })
    const glowB = new T.MeshBasicMaterial({ color: 0x00d9ff })
    const checker = new T.MeshBasicMaterial({ color: 0xffffff })

    for (const s of [-1, 1]) {
      const post = new T.Mesh(new T.BoxGeometry(0.42, 7.2, 0.55), dark)
      post.position.set(s * 5.0, 3.6, 0)
      g.add(post)
      const strip = new T.Mesh(new T.BoxGeometry(0.14, 6.8, 0.60), s < 0 ? glowA : glowB)
      strip.position.set(s * 4.76, 3.4, 0)
      g.add(strip)
    }
    const bar = new T.Mesh(new T.BoxGeometry(10.6, 1.15, 0.72), dark)
    bar.position.set(0, 6.85, 0)
    g.add(bar)
    const trimTop = new T.Mesh(new T.BoxGeometry(10.6, 0.14, 0.78), glowA)
    trimTop.position.set(0, 7.45, 0)
    g.add(trimTop)
    const trimBot = new T.Mesh(new T.BoxGeometry(10.6, 0.14, 0.78), glowB)
    trimBot.position.set(0, 6.26, 0)
    g.add(trimBot)
    // Checkered blocks along banner
    for (let i = 0; i < 12; i++) {
      const b = new T.Mesh(new T.BoxGeometry(0.55, 0.36, 0.76), checker)
      b.position.set(-4.2 + i * 0.76, 6.85 + (i % 2 ? 0.18 : -0.18), 0)
      g.add(b)
    }
    g.traverse(o => o.layers.set(0))
    return g
  }

  update(s, enabled = true, paletteIndex = 0) {
    this.enabled = enabled
    this.palette = paletteIndex
    const endD = s.courseEnd ?? courseLength()
    const testSite = isTestSite()

    // Show Finish Festival Arch when within 750 m
    if (Math.abs(endD - s.d) < 750) {
      if (this.archD !== endD) {
        this.archD = endD
        this.arch.position.copy(roadPoint(endD, 0, 0))
        this.arch.rotation.set(0, -heading(endD), 0)
        this.arch.updateMatrixWorld(true)
      }
      this.arch.visible = true
    } else {
      this.arch.visible = false
    }

    if (!enabled || s.finished || s.wrecked) {
      this.ribbon.visible = false
      return
    }
    this.ribbon.visible = true
    const pal = PALETTES[paletteIndex] ?? PALETTES[0]
    const speed = Math.max(8, Math.abs(s.vel))
    const pA = new T.Vector3(), pB = new T.Vector3()
    const halfW = 0.42
    let vi = 0

    for (let i = 0; i < SEGMENTS; i++) {
      const d0 = s.d + 5.5 + i * STEP
      const d1 = d0 + STEP * 0.78
      if (d0 >= endD) {
        for (let k = 0; k < 6; k++) {
          this.pos[vi * 3] = this.pos[vi * 3 + 1] = this.pos[vi * 3 + 2] = 0
          this.col[vi * 3] = this.col[vi * 3 + 1] = this.col[vi * 3 + 2] = 0
          vi++
        }
        continue
      }
      // Subtle ideal racing line bias toward apex of upcoming curve
      const k0 = curve(d0 + 8)
      const k1 = curve(d1 + 8)
      const lane0 = clamp(-k0 * 165, -2.15, 2.15)
      const lane1 = clamp(-k1 * 165, -2.15, 2.15)

      // Compute safe speed at corner & braking urgency
      const maxK = Math.max(Math.abs(curve(d0)), Math.abs(curve(d0 + 18)), Math.abs(curve(d0 + 36)))
      const safeMs = maxK < 0.0012 ? 999 : Math.sqrt(8.9 / maxK)
      const urgency = clamp((speed - safeMs * 0.92) / 14, 0, 1)
      const r = urgency < 0.5 ? pal.fast[0] + (pal.caution[0] - pal.fast[0]) * urgency * 2 : pal.caution[0] + (pal.brake[0] - pal.caution[0]) * (urgency - 0.5) * 2
      const g = urgency < 0.5 ? pal.fast[1] + (pal.caution[1] - pal.fast[1]) * urgency * 2 : pal.caution[1] + (pal.brake[1] - pal.caution[1]) * (urgency - 0.5) * 2
      const b = urgency < 0.5 ? pal.fast[2] + (pal.caution[2] - pal.fast[2]) * urgency * 2 : pal.caution[2] + (pal.brake[2] - pal.caution[2]) * (urgency - 0.5) * 2

      // Fade tail gently over distance
      const fade = (1 - i / SEGMENTS) * (s.boosting ? 1.1 : 0.9)
      const cr = r * fade, cg = g * fade, cb = b * fade

      const lA = lane0 - halfW, rA = lane0 + halfW
      const lB = lane1 - halfW, rB = lane1 + halfW
      const yA = (testSite ? surfaceAt(d0, lane0).rampY : 0) + 0.065
      const yB = (testSite ? surfaceAt(d1, lane1).rampY : 0) + 0.065
      roadPoint(d0, lA, yA, pA); const x0l = pA.x, y0l = pA.y, z0l = pA.z
      roadPoint(d0, rA, yA, pB); const x0r = pB.x, y0r = pB.y, z0r = pB.z
      roadPoint(d1, lB, yB, pA); const x1l = pA.x, y1l = pA.y, z1l = pA.z
      roadPoint(d1, rB, yB, pB); const x1r = pB.x, y1r = pB.y, z1r = pB.z

      const verts = [
        [x0l, y0l, z0l], [x0r, y0r, z0r], [x1r, y1r, z1r],
        [x0l, y0l, z0l], [x1r, y1r, z1r], [x1l, y1l, z1l]
      ]
      for (const v of verts) {
        this.pos[vi * 3] = v[0]; this.pos[vi * 3 + 1] = v[1]; this.pos[vi * 3 + 2] = v[2]
        this.col[vi * 3] = cr; this.col[vi * 3 + 1] = cg; this.col[vi * 3 + 2] = cb
        vi++
      }
    }
    this.ribbon.geometry.attributes.position.needsUpdate = true
    this.ribbon.geometry.attributes.color.needsUpdate = true
    this.ribbon.updateMatrixWorld(true)
  }
}