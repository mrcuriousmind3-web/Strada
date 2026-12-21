/**
 * Convert the RAESR Tachyon Tartarus GLB + OSGJS transform manifest into
 * Strada/VELOCE STR1 binary vehicle packets (public/models/cars/8.car & 8-lite.car).
 *
 * Usage:
 *   node art/import_raesr_glb.mjs [path-to-folder]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_GLB = path.join(ROOT, 'art', 'cars', 'raesr-tachyon-tartarus.glb')
const REPO_OSG = path.join(ROOT, 'art', 'cars', 'raesr-tachyon-tartarus.osgjs')
const SRC_DIR = process.argv[2] || 'C:\\Users\\ACER\\Dropbox\\raesr_tachyon_tartarus-d9f7964b'
const GLB_PATH = !process.argv[2] && fs.existsSync(REPO_GLB) ? REPO_GLB : path.join(SRC_DIR, 'raesr_tachyon_tartarus.glb')
const OSG_PATH = !process.argv[2] && fs.existsSync(REPO_OSG) ? REPO_OSG : path.join(SRC_DIR, 'file.osgjs')

// Exact STR1 material IDs matching src/motor.js & art/veloce_cars.py
const MAT = {
  PAINT: 0,
  GLASS: 1,
  PIANO: 2,
  DARK: 3,
  SILVER: 4,
  CHROME: 5,
  TIRE: 6,
  RUBY: 7,
  STOP: 8,
  LED: 9,
  WHITE: 10,
  IVORY: 11,
  BLUE: 12,
  GOLD: 13,
  CARBON: 14,
  ALLOY: 15,
  RED: 16,
  STEEL: 17,
  ACCENT: 18
}

// Vehicle dimensions matching transformed RAESR Tachyon Tartarus mesh (metres)
const SPEC = {
  offset: 0.878,      // hub X half-track
  radius: 0.360,      // rear tire radius
  frontRadius: 0.360, // front tire radius
  rear: 1.456,        // +Z rear axle
  front: -1.472,      // -Z front axle
  tail: 2.410,        // +Z rear bumper extremity
  bodyLiftY: 0.014    // ensures splitter > 0.16 m and symmetrical arch clearance
}

function extractLeafTranslations(osgJson) {
  const map = {}
  function walk(node) {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (!node || typeof node !== 'object') return
    if (node.Name && Array.isArray(node.Matrix) && node.Matrix.length === 16) {
      const m = node.Matrix
      if (Math.abs(m[0] - 1) < 1e-4 && Math.abs(m[5] - 1) < 1e-4 && Math.abs(m[10] - 1) < 1e-4) {
        map[node.Name] = [m[12], m[13], m[14]]
      }
    }
    for (const k of Object.keys(node)) {
      if (k !== 'VertexAttributeList' && k !== 'PrimitiveSetList') walk(node[k])
    }
  }
  walk(osgJson)
  return map
}

function materialForMesh(name, cx, cy, cz) {
  if (name.startsWith('chassis_carpaint_custom02') || name.startsWith('chassis_carpaint_custom03')) return MAT.CARBON
  if (name.startsWith('chassis_carpaint_custom01')) return MAT.PAINT
  if (name.startsWith('chassis_carpaint_black')) return MAT.PIANO
  if (name.startsWith('detach_skirt_L_10_carpaint_black') || name.startsWith('detach_skirt_R_10_carpaint_black')) return MAT.CARBON
  if (name.startsWith('chassis_carpaint')) return MAT.PAINT
  if (name.startsWith('chassis_emissive_ID_rear')) return MAT.LED
  if (name.startsWith('chassis_emissive_ID_thirdlight')) return MAT.STOP
  if (name.startsWith('chassis_licenceplate')) return MAT.IVORY
  if (name.startsWith('chassis_underside')) return MAT.DARK
  if (name.startsWith('detach_anim_01')) return MAT.SILVER
  if (name.startsWith('steering_wheel')) return MAT.CARBON
  if (name.startsWith('chassis_details_normal')) {
    if (cz < -1.75 && Math.abs(cx) > 0.42 && cy > 0.36 && cy < 0.72) return MAT.SILVER
    return MAT.CARBON
  }
  if (name.startsWith('chassis_details')) {
    if (Math.abs(cx) < 0.56 && cz > -1.28 && cz < 0.48) return MAT.DARK
    if (cz < -1.85 && Math.abs(cx) > 0.44 && cy > 0.42 && cy < 0.72) return MAT.CHROME
    return MAT.CARBON
  }
  if (name.includes('_rims')) return MAT.ALLOY
  if (name.includes('_tire_details_normal')) return MAT.SILVER
  if (name.includes('_tire_tires')) return MAT.TIRE
  return MAT.PIANO
}

function addBoxTris(tris, cx, cy, cz, sx, sy, sz, matId, rotX = 0, rotY = 0, rotZ = 0) {
  const g = new T.BoxGeometry(sx, sy, sz)
  const m = new T.Matrix4()
    .makeTranslation(cx, cy, cz)
    .multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(rotX, rotY, rotZ)))
  g.applyMatrix4(m)
  appendGeometryTris(tris, g, [0, 0, 0], matId, false)
  g.dispose()
}

function addCylinderTris(tris, cx, cy, cz, rTop, rBot, h, segs, matId, axis = 'X') {
  const g = new T.CylinderGeometry(rTop, rBot, h, segs)
  if (axis === 'X') g.rotateZ(Math.PI * 0.5)
  else if (axis === 'Z') g.rotateX(Math.PI * 0.5)
  g.translate(cx, cy, cz)
  appendGeometryTris(tris, g, [0, 0, 0], matId, false)
  g.dispose()
}

function addFighterCanopyGlass(tris) {
  // Sculpted double-curved tandem fighter canopy dome fitting RAESR chassis cutout
  const nU = 18, nV = 22
  const zFront = -1.39, zRear = 0.20
  const verts = []
  const norms = []
  for (let iv = 0; iv <= nV; iv++) {
    const v = iv / nV // 0 nose -> 1 roof join
    const z = zFront + (zRear - zFront) * v
    const halfW = (0.37 + 0.14 * Math.sin(v * Math.PI * 0.85)) * (1 - 0.10 * v * v)
    const rimY = 0.755 + 0.265 * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.5)
    const crownBoost = 0.125 * Math.pow(Math.sin(v * Math.PI), 0.78)
    for (let iu = 0; iu <= nU; iu++) {
      const u = (iu / nU) * 2 - 1 // -1 .. +1
      const x = u * halfW
      const arch = Math.sqrt(Math.max(0, 1 - u * u * 0.92))
      const y = rimY + crownBoost * arch
      verts.push([x, y, z])
      // Approximate smooth outward normal
      const nx = u * 0.48
      const nz = (0.5 - v) * 0.35 - 0.22
      const ny = 0.85
      const inv = 1 / Math.hypot(nx, ny, nz)
      norms.push([nx * inv, ny * inv, nz * inv])
    }
  }
  const stride = nU + 1
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = (iv + 1) * stride + iu
      const d = c + 1
      const tri1 = [verts[a], verts[c], verts[b], norms[a], norms[c], norms[b], MAT.GLASS]
      const tri2 = [verts[b], verts[c], verts[d], norms[b], norms[c], norms[d], MAT.GLASS]
      tris.push(tri1, tri2)
    }
  }
}

function addFrontHeadlights(tris) {
  // Twin recessed aerodynamic LED blade projectors on outer front fenders
  for (const s of [-1, 1]) {
    addBoxTris(tris, s * 0.76, 0.565, -2.06, 0.22, 0.048, 0.14, MAT.WHITE, -0.18, s * 0.22, s * 0.08)
    addBoxTris(tris, s * 0.77, 0.575, -2.11, 0.24, 0.062, 0.09, MAT.GLASS, -0.22, s * 0.22, s * 0.08)
  }
}

function appendGeometryTris(tris, geometry, tr, matId, convertFromOsgGlb = true, liftY = 0) {
  const pos = geometry.attributes.position
  const norm = geometry.attributes.normal
  const index = geometry.index
  const getV = (idx) => {
    const gx = pos.getX(idx), gy = pos.getY(idx), gz = pos.getZ(idx)
    if (!convertFromOsgGlb) return [gx + tr[0], gy + tr[1] + liftY, gz + tr[2]]
    return [gx + tr[0], -gz + tr[1] + liftY, gy + tr[2]]
  }
  const getN = (idx) => {
    if (!norm) return [0, 1, 0]
    const gx = norm.getX(idx), gy = norm.getY(idx), gz = norm.getZ(idx)
    const v = convertFromOsgGlb ? [gx, -gz, gy] : [gx, gy, gz]
    const l = Math.hypot(v[0], v[1], v[2]) || 1
    return [v[0] / l, v[1] / l, v[2] / l]
  }
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3)
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
    const p0 = getV(i0), p1 = getV(i1), p2 = getV(i2)
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
    if (cx * cx + cy * cy + cz * cz < 1e-12) continue
    const n0 = getN(i0), n1 = getN(i1), n2 = getN(i2)
    const nx = n0[0] + n1[0] + n2[0], ny = n0[1] + n1[1] + n2[1], nz = n0[2] + n1[2] + n2[2]
    if (cx * nx + cy * ny + cz * nz < 0) {
      tris.push([p0, p2, p1, n0, n2, n1, matId])
    } else {
      tris.push([p0, p1, p2, n0, n1, n2, matId])
    }
  }
}

function decimateTris(tris, cellSize) {
  if (!cellSize || cellSize <= 0) return tris
  const out = []
  const inv = 1 / cellSize
  // Rossignac-Borrel centroid vertex clustering preserves curved coachwork profiles smoothly
  const cellAcc = new Map()
  const cellIdOf = (p, m) => [
    Math.round(p[0] * inv),
    Math.round(p[1] * inv),
    Math.round(p[2] * inv),
    m
  ]
  const keyStr = (c) => `${c[0]},${c[1]},${c[2]},${c[3]}`
  const rawKept = []
  for (const [p0, p1, p2, n0, n1, n2, m] of tris) {
    const c0 = cellIdOf(p0, m), c1 = cellIdOf(p1, m), c2 = cellIdOf(p2, m)
    const k0 = keyStr(c0), k1 = keyStr(c1), k2 = keyStr(c2)
    if (k0 === k1 || k1 === k2 || k0 === k2) continue
    rawKept.push([k0, k1, k2, p0, p1, p2, n0, n1, n2, m])
    for (const [k, p, n] of [[k0, p0, n0], [k1, p1, n1], [k2, p2, n2]]) {
      let acc = cellAcc.get(k)
      if (!acc) { acc = [0, 0, 0, 0, 0, 0, 0]; cellAcc.set(k, acc) }
      acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]
      acc[3] += n[0]; acc[4] += n[1]; acc[5] += n[2]
      acc[6] += 1
    }
  }
  const rep = new Map()
  for (const [k, acc] of cellAcc) {
    const invC = 1 / acc[6]
    const px = acc[0] * invC, py = acc[1] * invC, pz = acc[2] * invC
    const nl = Math.hypot(acc[3], acc[4], acc[5]) || 1
    rep.set(k, [[px, py, pz], [acc[3] / nl, acc[4] / nl, acc[5] / nl]])
  }
  const seenTris = new Set()
  for (const [k0, k1, k2, , , , , , , m] of rawKept) {
    const triKey = [k0, k1, k2].sort().join('|') + '|' + m
    if (seenTris.has(triKey)) continue
    seenTris.add(triKey)
    const [p0, n0] = rep.get(k0), [p1, n1] = rep.get(k1), [p2, n2] = rep.get(k2)
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
    if (cx * cx + cy * cy + cz * cz < 1e-10) continue
    out.push([p0, p1, p2, n0, n1, n2, m])
  }
  return out
}

function packGroup(tris, caliperTris = null) {
  const verts = []
  const idx = []
  const keyMap = new Map()

  function intern(p, n, m) {
    const qx = Math.max(-32767, Math.min(32767, Math.round(p[0] * 12000)))
    const qy = Math.max(-32767, Math.min(32767, Math.round(p[1] * 12000)))
    const qz = Math.max(-32767, Math.min(32767, Math.round(p[2] * 12000)))
    const len = Math.hypot(n[0], n[1], n[2]) || 1
    const nx = Math.round((n[0] / len) * 32000)
    const ny = Math.round((n[1] / len) * 32000)
    const nz = Math.round((n[2] / len) * 32000)
    const key = `${qx},${qy},${qz},${nx},${ny},${nz},${m}`
    let slot = keyMap.get(key)
    if (slot === undefined) {
      slot = verts.length
      keyMap.set(key, slot)
      const ao = Math.round(255 * Math.max(m === MAT.PAINT || m === MAT.GLASS ? 0.44 : 0.24, Math.min(1.0, 0.48 + 0.52 * Math.max(0, Math.min(1, p[1] / 0.85)))))
      verts.push([qx, qy, qz, nx, ny, nz, m, ao])
    }
    return slot
  }

  function pushSet(list, deduplicate = true) {
    if (!deduplicate) keyMap.clear()
    for (const [p0, p1, p2, n0, n1, n2, m] of list) {
      const a = intern(p0, n0, m)
      const b = intern(p1, n1, m)
      const c = intern(p2, n2, m)
      if (a === b || b === c || a === c) continue
      // Verify non-degenerate quantized triangle area
      const va = verts[a], vb = verts[b], vc = verts[c]
      const ax = vb[0] - va[0], ay = vb[1] - va[1], az = vb[2] - va[2]
      const bx = vc[0] - va[0], by = vc[1] - va[1], bz = vc[2] - va[2]
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
      if (cx * cx + cy * cy + cz * cz === 0) continue
      idx.push(a, b, c)
    }
  }

  pushSet(tris, true)
  const mainVertCount = verts.length
  const mainTriCount = idx.length / 3
  if (mainVertCount > 1) {
    // Reorder non-caliper vertices spatially (material, z, x, y) and sort triangles for tiny deltas
    const perm = Array.from({ length: mainVertCount }, (_, i) => i)
    perm.sort((a, b) => {
      const va = verts[a], vb = verts[b]
      return (va[6] - vb[6]) || (va[2] - vb[2]) || (va[0] - vb[0]) || (va[1] - vb[1]) || (va[3] - vb[3])
    })
    const invPerm = new Int32Array(mainVertCount)
    const sortedVerts = new Array(mainVertCount)
    for (let i = 0; i < mainVertCount; i++) {
      sortedVerts[i] = verts[perm[i]]
      invPerm[perm[i]] = i
    }
    for (let i = 0; i < mainVertCount; i++) verts[i] = sortedVerts[i]
    const triTuples = []
    for (let t = 0; t < mainTriCount; t++) {
      const a = invPerm[idx[t * 3]], b = invPerm[idx[t * 3 + 1]], c = invPerm[idx[t * 3 + 2]]
      triTuples.push([a, b, c])
    }
    triTuples.sort((u, v) => (Math.min(u[0], u[1], u[2]) - Math.min(v[0], v[1], v[2])) || (u[0] - v[0]) || (u[1] - v[1]))
    for (let t = 0; t < mainTriCount; t++) {
      idx[t * 3] = triTuples[t][0]
      idx[t * 3 + 1] = triTuples[t][1]
      idx[t * 3 + 2] = triTuples[t][2]
    }
  }
  if (caliperTris) {
    // Isolate caliper vertices strictly at end of body buffer in wheel order (0..3)
    for (const set of caliperTris) {
      keyMap.clear()
      pushSet(set, false)
    }
  }

  const out = Buffer.alloc(8 + verts.length * 16 + idx.length * 4)
  out.writeUInt32LE(verts.length, 0)
  out.writeUInt32LE(idx.length, 4)
  let p = 8
  for (const v of verts) {
    for (let k = 0; k < 8; k++) {
      out.writeInt16LE(v[k], p)
      p += 2
    }
  }
  for (let i = 0; i < idx.length; i++) {
    out.writeUInt32LE(idx[i], p)
    p += 4
  }
  return { buffer: out, verts: verts.length, tris: idx.length / 3 }
}

function buildCalipers() {
  // Ordered strictly: 0=RL(-X,+Z), 1=RR(+X,+Z), 2=FL(-X,-Z), 3=FR(+X,-Z)
  const wheels = [
    [-SPEC.offset, SPEC.radius, SPEC.rear, -1],
    [SPEC.offset, SPEC.radius, SPEC.rear, 1],
    [-SPEC.offset, SPEC.frontRadius, SPEC.front, -1],
    [SPEC.offset, SPEC.frontRadius, SPEC.front, 1]
  ]
  return wheels.map(([wx, wy, wz, side]) => {
    const t = []
    addBoxTris(t, wx + side * 0.015, wy + 0.06, wz + 0.145, 0.065, 0.13, 0.09, MAT.RED, 0.35, 0, 0)
    return t
  })
}

async function main() {
  if (!fs.existsSync(GLB_PATH) || !fs.existsSync(OSG_PATH)) {
    throw new Error(`Missing source files in ${SRC_DIR}`)
  }
  const osg = JSON.parse(fs.readFileSync(OSG_PATH, 'utf8'))
  const leafTr = extractLeafTranslations(osg)
  const leafKeys = Object.keys(leafTr).sort((a, b) => b.length - a.length)

  const glbBuf = fs.readFileSync(GLB_PATH)
  const gltf = await new Promise((resolve, reject) => {
    new GLTFLoader().parse(glbBuf.buffer.slice(glbBuf.byteOffset, glbBuf.byteOffset + glbBuf.byteLength), '', resolve, reject)
  })

  const bodyTris = []
  const bodyDetailDense = []
  const wheelTris = []

  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    const key = leafKeys.find(k => o.name.startsWith(k))
    const tr = leafTr[key] || [0, 0, 0]

    // Use wheelFR as canonical wheel master centered at (0,0,0), outer face +X
    if (o.name.startsWith('wheel')) {
      if (o.name.startsWith('wheelFR_')) {
        const localTr = [tr[0] - SPEC.offset, tr[1] - SPEC.frontRadius, tr[2] - SPEC.front]
        const matId = materialForMesh(o.name, 0, 0, 0)
        appendGeometryTris(wheelTris, o.geometry, localTr, matId, true, 0)
      }
      return
    }

    const matId = materialForMesh(o.name, tr[0], tr[1], tr[2])
    const isDenseDetail = o.name.startsWith('chassis_details') || o.name.startsWith('steering_wheel') || o.name.startsWith('chassis_underside') || o.name.startsWith('detach_anim')
    appendGeometryTris(isDenseDetail ? bodyDetailDense : bodyTris, o.geometry, tr, matId, true, SPEC.bodyLiftY)
  })

  const bodyDetailTris = []
  const wheelDetailTris = []
  // Add fighter-jet glass canopy + front fender DRL lenses + ventilated brake rotor
  addFighterCanopyGlass(bodyDetailTris)
  addFrontHeadlights(bodyDetailTris)
  addCylinderTris(wheelDetailTris, 0.015, 0, 0, 0.215, 0.215, 0.026, 16, MAT.STEEL, 'X')

  const calipers = buildCalipers()

  const outDir = path.join(ROOT, 'public', 'models', 'cars')
  fs.mkdirSync(outDir, { recursive: true })

  for (const lod of [false, true]) {
    const bSrc = [
      ...decimateTris(bodyTris, lod ? 0.125 : 0.082),
      ...decimateTris(bodyDetailDense, lod ? 0.240 : 0.160),
      ...bodyDetailTris
    ]
    const wSrc = [...decimateTris(wheelTris, lod ? 0.062 : 0.042), ...wheelDetailTris]
    const calSrc = lod ? null : calipers
    const header = Buffer.alloc(28)
    header.write('STR1', 0, 'ascii')
    header.writeFloatLE(SPEC.offset, 4)
    header.writeFloatLE(SPEC.radius, 8)
    header.writeFloatLE(SPEC.frontRadius, 12)
    header.writeFloatLE(SPEC.rear, 16)
    header.writeFloatLE(SPEC.front, 20)
    header.writeFloatLE(SPEC.tail, 24)

    const bodyGrp = packGroup(bSrc, calSrc)
    const wheelGrp = packGroup(wSrc)
    const full = Buffer.concat([header, bodyGrp.buffer, wheelGrp.buffer])
    const targetPath = path.join(outDir, lod ? '8-lite.car' : '8.car')
    fs.writeFileSync(targetPath, full)
    console.log(`Wrote ${path.relative(ROOT, targetPath)}: ${(full.length / 1024).toFixed(1)} KB | body=${bodyGrp.verts}v/${bodyGrp.tris}t | wheel=${wheelGrp.verts}v/${wheelGrp.tris}t`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })