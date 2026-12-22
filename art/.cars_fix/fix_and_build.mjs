import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const MAT = {
  PAINT: 0, GLASS: 1, PIANO: 2, DARK: 3, SILVER: 4, CHROME: 5,
  TIRE: 6, RUBY: 7, STOP: 8, LED: 9, WHITE: 10, IVORY: 11,
  BLUE: 12, GOLD: 13, CARBON: 14, ALLOY: 15, RED: 16, STEEL: 17, ACCENT: 18
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex')

/** Rotate an STR1 car buffer 180 degrees around the Y axis (front <-> back). */
function flipCar180Y(buf, newFront) {
  if (buf.subarray(0, 4).toString('ascii') !== 'STR1') throw new Error('Invalid STR1 header')
  const out = Buffer.from(buf)
  if (typeof newFront === 'number') out.writeFloatLE(newFront, 20)
  else {
    const f = out.readFloatLE(20)
    if (f > 0) out.writeFloatLE(-f, 20)
  }
  let p = 28
  for (let g = 0; g < 2; g++) {
    const vCount = out.readUInt32LE(p)
    const iCount = out.readUInt32LE(p + 4)
    p += 8
    for (let k = 0; k < vCount; k++) {
      const vp = p + k * 16
      const qx = out.readInt16LE(vp)
      const qz = out.readInt16LE(vp + 4)
      const nx = out.readInt16LE(vp + 6)
      const nz = out.readInt16LE(vp + 10)
      out.writeInt16LE(Math.max(-32767, Math.min(32767, -qx)), vp)
      out.writeInt16LE(Math.max(-32767, Math.min(32767, -qz)), vp + 4)
      out.writeInt16LE(Math.max(-32767, Math.min(32767, -nx)), vp + 6)
      out.writeInt16LE(Math.max(-32767, Math.min(32767, -nz)), vp + 10)
    }
    p += vCount * 16 + iCount * 4
  }
  if (p !== out.length) throw new Error(`STR1 length mismatch: ${p} !== ${out.length}`)
  return out
}

function addTri(tris, a, b, c, mat) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
  const l = Math.hypot(nx, ny, nz)
  if (l < 1e-7) return
  const n = [nx / l, ny / l, nz / l]
  tris.push([a, b, c, n, n, n, mat])
}

function addBox(tris, cx, cy, cz, sx, sy, sz, mat, rx = 0, ry = 0, rz = 0) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5
  const cX = Math.cos(rx), sX = Math.sin(rx), cY = Math.cos(ry), sY = Math.sin(ry), cZ = Math.cos(rz), sZ = Math.sin(rz)
  const xf = (x, y, z) => {
    const x1 = x * cZ - y * sZ, y1 = x * sZ + y * cZ
    const y2 = y1 * cX - z * sX, z2 = y1 * sX + z * cX
    return [x1 * cY + z2 * sY + cx, y2 + cy, -x1 * sY + z2 * cY + cz]
  }
  const faces = [
    [[ hx,-hy,-hz],[ hx, hy,-hz],[ hx, hy, hz],[ hx,-hy, hz]],
    [[-hx,-hy, hz],[-hx, hy, hz],[-hx, hy,-hz],[-hx,-hy,-hz]],
    [[-hx, hy,-hz],[-hx, hy, hz],[ hx, hy, hz],[ hx, hy,-hz]],
    [[-hx,-hy, hz],[-hx,-hy,-hz],[ hx,-hy,-hz],[ hx,-hy, hz]],
    [[-hx,-hy, hz],[ hx,-hy, hz],[ hx, hy, hz],[-hx, hy, hz]],
    [[ hx,-hy,-hz],[-hx,-hy,-hz],[-hx, hy,-hz],[ hx, hy,-hz]]
  ]
  for (const [a, b, c, d] of faces) {
    const pa = xf(...a), pb = xf(...b), pc = xf(...c), pd = xf(...d)
    addTri(tris, pa, pb, pc, mat)
    addTri(tris, pa, pc, pd, mat)
  }
}

function smoothPatch(tris, grid, mat, flip = false) {
  const rows = grid.length, cols = grid[0].length
  const norms = Array.from({ length: rows }, () => Array.from({ length: cols }, () => [0, 0, 0]))
  const acc = (r0, c0, r1, c1, r2, c2) => {
    const a = grid[r0][c0], b = grid[r1][c1], c = grid[r2][c2]
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const [r, cl] of [[r0, c0], [r1, c1], [r2, c2]]) {
      norms[r][cl][0] += nx; norms[r][cl][1] += ny; norms[r][cl][2] += nz
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    if (!flip) { acc(r, c, r + 1, c, r + 1, c + 1); acc(r, c, r + 1, c + 1, r, c + 1) }
    else { acc(r, c, r + 1, c + 1, r + 1, c); acc(r, c, r, c + 1, r + 1, c + 1) }
  }
  const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const m = typeof mat === 'function' ? mat(r / (rows - 1), c / (cols - 1)) : mat
    const p0 = grid[r][c], p1 = grid[r + 1][c], p2 = grid[r + 1][c + 1], p3 = grid[r][c + 1]
    const n0 = nrm(norms[r][c]), n1 = nrm(norms[r + 1][c]), n2 = nrm(norms[r + 1][c + 1]), n3 = nrm(norms[r][c + 1])
    if (!flip) tris.push([p0, p1, p2, n0, n1, n2, m], [p0, p2, p3, n0, n2, n3, m])
    else tris.push([p0, p2, p1, n0, n2, n1, m], [p0, p3, p2, n0, n3, n2, m])
  }
}

function addCylX(tris, cx, cy, cz, r, w, segs, mat, inner = 0) {
  const hx = w * 0.5
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2
    const y0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r, y1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r
    const p0L = [cx - hx, cy + y0, cz + z0], p1L = [cx - hx, cy + y1, cz + z1]
    const p0R = [cx + hx, cy + y0, cz + z0], p1R = [cx + hx, cy + y1, cz + z1]
    const rn0 = [0, Math.sin(a0), Math.cos(a0)], rn1 = [0, Math.sin(a1), Math.cos(a1)]
    tris.push([p0L, p1L, p1R, rn0, rn1, rn1, mat], [p0L, p1R, p0R, rn0, rn1, rn0, mat])
    if (inner > 0) {
      const iy0 = Math.sin(a0) * inner, iz0 = Math.cos(a0) * inner, iy1 = Math.sin(a1) * inner, iz1 = Math.cos(a1) * inner
      const q0L = [cx - hx, cy + iy0, cz + iz0], q1L = [cx - hx, cy + iy1, cz + iz1]
      const q0R = [cx + hx, cy + iy0, cz + iz0], q1R = [cx + hx, cy + iy1, cz + iz1]
      tris.push([q0R, p0R, p1R, [1,0,0],[1,0,0],[1,0,0], mat], [q0R, p1R, q1R, [1,0,0],[1,0,0],[1,0,0], mat])
      tris.push([q0L, p1L, p0L, [-1,0,0],[-1,0,0],[-1,0,0], mat], [q0L, q1L, p1L, [-1,0,0],[-1,0,0],[-1,0,0], mat])
      const in0 = [0, -Math.sin(a0), -Math.cos(a0)], in1 = [0, -Math.sin(a1), -Math.cos(a1)]
      tris.push([q0R, q1R, q1L, in0, in1, in1, mat], [q0R, q1L, q0L, in0, in1, in0, mat])
    } else {
      tris.push([[cx + hx, cy, cz], p0R, p1R, [1,0,0],[1,0,0],[1,0,0], mat])
      tris.push([[cx - hx, cy, cz], p1L, p0L, [-1,0,0],[-1,0,0],[-1,0,0], mat])
    }
  }
}

function buildMonzaStradale(lite = false) {
  const nZ = lite ? 18 : 30
  const nU = lite ? 10 : 16
  const body = [], wheel = []
  const zMin = -2.24, zMax = 2.28

  const halfWidth = (t) => {
    const z = zMin + (zMax - zMin) * t
    let w = 0.94
    if (z < -1.85) w = 0.72 + 0.22 * Math.sqrt(Math.max(0, 1 - ((-1.85 - z) / 0.42) ** 2))
    else if (z > 1.85) w = 0.78 + 0.16 * Math.sqrt(Math.max(0, 1 - ((z - 1.85) / 0.46) ** 2))
    const fFlare = 0.045 * Math.exp(-(((z + 1.34) / 0.46) ** 2))
    const rFlare = 0.072 * Math.exp(-(((z - 1.34) / 0.52) ** 2))
    return w + fFlare + rFlare
  }

  const beltY = (t) => {
    const z = zMin + (zMax - zMin) * t
    if (z < -1.9) return 0.50 + 0.12 * ((z + 2.24) / 0.34)
    if (z < -0.8) return 0.62 + 0.24 * ((z + 1.9) / 1.1)
    if (z < 1.2) return 0.86 + 0.06 * Math.sin(((z + 0.8) / 2.0) * Math.PI * 0.8)
    if (z < 2.05) return 0.92 - 0.05 * ((z - 1.2) / 0.85)
    return 0.87 + 0.055 * ((z - 2.05) / 0.23)
  }

  const roofH = (t) => {
    const z = zMin + (zMax - zMin) * t
    if (z < -1.05 || z > 1.55) return 0
    const u = (z + 1.05) / 2.60
    return 0.39 * Math.sin(Math.pow(u, 0.78) * Math.PI)
  }

  const sillY = (t) => {
    const z = zMin + (zMax - zMin) * t
    let y = 0.155
    const fw = Math.exp(-(((z + 1.34) / 0.37) ** 4))
    const rw = Math.exp(-(((z - 1.34) / 0.39) ** 4))
    if (fw > 0.4) y = Math.max(y, 0.155 + 0.20 * (fw - 0.4) / 0.6)
    if (rw > 0.4) y = Math.max(y, 0.155 + 0.22 * (rw - 0.4) / 0.6)
    return y
  }

  const topGrid = []
  for (let iz = 0; iz <= nZ; iz++) {
    const t = iz / nZ, z = zMin + (zMax - zMin) * t
    const hw = halfWidth(t), by = beltY(t), rh = roofH(t)
    const row = []
    for (let iu = 0; iu <= nU; iu++) {
      const u = (iu / nU) * 2 - 1, au = Math.abs(u)
      let y = by
      if (rh > 0.01 && au < 0.78) {
        const gu = au / 0.78
        const dome = Math.sqrt(Math.max(0, 1 - gu * gu * 0.94))
        const bubble = 0.018 * Math.sin(Math.min(1, Math.max(0, (z + 0.35) / 1.15)) * Math.PI) * Math.sin(gu * Math.PI)
        y += rh * dome + bubble
      } else {
        y += 0.025 * Math.sqrt(Math.max(0, 1 - au * au))
      }
      if (z > -1.95 && z < -0.95 && au < 0.42) {
        y += 0.032 * Math.cos((au / 0.42) * Math.PI * 0.5) * Math.sin(((z + 1.95) / 1.0) * Math.PI)
      }
      row.push([u * hw, y, z])
    }
    topGrid.push(row)
  }
  smoothPatch(body, topGrid, (t, u) => {
    const z = zMin + (zMax - zMin) * t
    const au = Math.abs(u * 2 - 1)
    if (z > -0.92 && z < 0.95 && au < 0.68) return MAT.GLASS
    if (z > -0.25 && z < 0.58 && au < 0.52) return MAT.PIANO
    return MAT.PAINT
  }, false)

  for (const side of [-1, 1]) {
    const flank = [], nV = 6
    for (let iz = 0; iz <= nZ; iz++) {
      const t = iz / nZ, z = zMin + (zMax - zMin) * t
      const hw = halfWidth(t), by = beltY(t), sy = sillY(t)
      const row = []
      for (let iv = 0; iv <= nV; iv++) {
        const v = iv / nV, y = sy + (by - sy) * v
        const tumble = 0.055 * Math.sin(v * Math.PI) - 0.045 * Math.exp(-(((v - 0.42) / 0.18) ** 2)) * Math.exp(-(((z - 0.05) / 0.85) ** 2))
        row.push([side * (hw + tumble), y, z])
      }
      flank.push(row)
    }
    smoothPatch(body, flank, (t, v) => {
      const z = zMin + (zMax - zMin) * t
      if (v < 0.14) return MAT.CARBON
      if (z > 0.32 && z < 0.78 && v > 0.28 && v < 0.68) return MAT.DARK
      return MAT.PAINT
    }, side > 0)
  }

  addBox(body, 0, 0.28, -2.14, 1.56, 0.26, 0.26, MAT.DARK)
  addBox(body, 0, 0.145, -2.23, 1.88, 0.042, 0.22, MAT.CARBON)
  for (const s of [-1, 1]) {
    addBox(body, s * 0.62, 0.565, -2.07, 0.32, 0.055, 0.16, MAT.LED, 0.14, -s * 0.24, s * 0.08)
    addBox(body, s * 0.62, 0.575, -2.11, 0.34, 0.068, 0.10, MAT.GLASS, 0.14, -s * 0.24, s * 0.08)
    addBox(body, s * 1.00, 0.89, -0.58, 0.18, 0.075, 0.14, MAT.CARBON, 0, -s * 0.18, 0)
    addBox(body, s * 0.96, 0.16, 0.0, 0.08, 0.05, 1.98, MAT.CARBON)
  }
  addBox(body, 0, 0.52, 2.18, 1.72, 0.56, 0.22, MAT.DARK)
  addBox(body, 0, 0.72, 2.275, 1.56, 0.062, 0.055, MAT.STOP)
  addBox(body, 0, 0.72, 2.285, 1.48, 0.026, 0.035, MAT.LED)
  addBox(body, 0, 0.19, 2.24, 1.78, 0.12, 0.26, MAT.CARBON)
  for (const x of [-0.52, -0.26, 0, 0.26, 0.52]) addBox(body, x, 0.17, 2.27, 0.028, 0.14, 0.22, MAT.CARBON)
  for (const ex of [-0.44, -0.28, 0.28, 0.44]) {
    addBox(body, ex, 0.30, 2.26, 0.092, 0.092, 0.14, MAT.STEEL)
    addBox(body, ex, 0.30, 2.28, 0.068, 0.068, 0.12, MAT.DARK)
  }
  addBox(body, 0, 0.14, 0.02, 1.76, 0.04, 4.18, MAT.DARK)

  const wSegs = lite ? 14 : 24
  addCylX(wheel, 0, 0, 0, 0.348, 0.265, wSegs, MAT.TIRE, 0.238)
  addCylX(wheel, 0.01, 0, 0, 0.238, 0.22, wSegs, MAT.ALLOY, 0.205)
  addCylX(wheel, 0.02, 0, 0, 0.185, 0.028, lite ? 12 : 18, MAT.STEEL)
  addCylX(wheel, 0.055, 0, 0, 0.065, 0.06, 12, MAT.CARBON)
  const spokes = lite ? 5 : 10
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    addBox(wheel, 0.075, Math.sin(a) * 0.125, Math.cos(a) * 0.125, 0.024, 0.032, 0.165, MAT.ALLOY, a, 0, 0)
  }

  function packGrp(tris) {
    const verts = [], idx = [], map = new Map()
    const intern = (p, n, m) => {
      const qx = Math.max(-32767, Math.min(32767, Math.round(p[0] * 12000)))
      const qy = Math.max(-32767, Math.min(32767, Math.round(p[1] * 12000)))
      const qz = Math.max(-32767, Math.min(32767, Math.round(p[2] * 12000)))
      const l = Math.hypot(n[0], n[1], n[2]) || 1
      const nx = Math.round(n[0] / l * 32000), ny = Math.round(n[1] / l * 32000), nz = Math.round(n[2] / l * 32000)
      const k = `${qx},${qy},${qz},${nx},${ny},${nz},${m}`
      let s = map.get(k)
      if (s === undefined) {
        s = verts.length; map.set(k, s)
        const ao = Math.round(255 * Math.max(m === MAT.PAINT || m === MAT.GLASS ? 0.44 : 0.24, Math.min(1, 0.48 + 0.52 * Math.max(0, Math.min(1, p[1] / 0.85)))))
        verts.push([qx, qy, qz, nx, ny, nz, m, ao])
      }
      return s
    }
    for (const [p0, p1, p2, n0, n1, n2, m] of tris) {
      const a = intern(p0, n0, m), b = intern(p1, n1, m), c = intern(p2, n2, m)
      if (a === b || b === c || a === c) continue
      idx.push(a, b, c)
    }
    const out = Buffer.alloc(8 + verts.length * 16 + idx.length * 4)
    out.writeUInt32LE(verts.length, 0); out.writeUInt32LE(idx.length, 4)
    let p = 8
    for (const v of verts) for (let k = 0; k < 8; k++) { out.writeInt16LE(v[k], p); p += 2 }
    for (let i = 0; i < idx.length; i++) { out.writeUInt32LE(idx[i], p); p += 4 }
    return out
  }

  const header = Buffer.alloc(28)
  header.write('STR1', 0, 'ascii')
  header.writeFloatLE(0.86, 4)
  header.writeFloatLE(0.348, 8)
  header.writeFloatLE(0.348, 12)
  header.writeFloatLE(1.34, 16)
  header.writeFloatLE(-1.34, 20)
  header.writeFloatLE(2.28, 24)
  return Buffer.concat([header, packGrp(body), packGrp(wheel)])
}

export function runFixAndBuild(outDir) {
  fs.mkdirSync(outDir, { recursive: true })
  const results = {}
  for (const [name, newFront] of [['9.car', -1.48], ['9-lite.car', -1.48], ['10.car', -1.4425], ['10-lite.car', -1.4425]]) {
    const file = path.join(outDir, name)
    const flipped = flipCar180Y(fs.readFileSync(file), newFront)
    fs.writeFileSync(file, flipped)
    results[name] = { bytes: flipped.length, front: flipped.readFloatLE(20), sha256: sha256(flipped) }
    console.log(`FLIPPED ${name}: ${flipped.length} B | front=${flipped.readFloatLE(20).toFixed(4)} | sha256=${results[name].sha256}`)
  }
  const c11 = buildMonzaStradale(false)
  const c11L = buildMonzaStradale(true)
  fs.writeFileSync(path.join(outDir, '11.car'), c11)
  fs.writeFileSync(path.join(outDir, '11-lite.car'), c11L)
  results['11.car'] = { bytes: c11.length, front: c11.readFloatLE(20), sha256: sha256(c11) }
  results['11-lite.car'] = { bytes: c11L.length, front: c11L.readFloatLE(20), sha256: sha256(c11L) }
  console.log(`BUILT 11.car: ${c11.length} B | front=${c11.readFloatLE(20).toFixed(4)} | sha256=${results['11.car'].sha256}`)
  console.log(`BUILT 11-lite.car: ${c11L.length} B | front=${c11L.readFloatLE(20).toFixed(4)} | sha256=${results['11-lite.car'].sha256}`)
  return results
}

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
if (isMain) {
  runFixAndBuild(path.resolve(here, '../../public/models/cars'))
}
