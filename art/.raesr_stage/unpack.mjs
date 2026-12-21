import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'

const MAT = { PAINT: 0, GLASS: 1, TIRE: 6, STOP: 8, LED: 9, WHITE: 10, RED: 16, STEEL: 17 }
const SPEC = { offset: 0.878, radius: 0.360, frontRadius: 0.360, rear: 1.456, front: -1.472, tail: 2.410 }

function decodeGeom(buf, offset, qScale = 250) {
  const n = buf.readUInt32LE(offset), tc = buf.readUInt32LE(offset + 4)
  let p = offset + 8
  const xs = buf.subarray(p, p + n * 2); p += n * 2
  const ys = buf.subarray(p, p + n * 2); p += n * 2
  const zs = buf.subarray(p, p + n * 2); p += n * 2
  const ms = buf.subarray(p, p + n); p += n
  const ts = buf.subarray(p, p + tc * 6); p += tc * 6
  const verts = new Array(n), norms = new Array(n)
  let px = 0, py = 0, pz = 0
  for (let k = 0; k < n; k++) {
    px += ((xs[n + k] << 24) >> 16) | xs[k]
    py += ((ys[n + k] << 24) >> 16) | ys[k]
    pz += ((zs[n + k] << 24) >> 16) | zs[k]
    verts[k] = [px / qScale, py / qScale, pz / qScale, ms[k]]
    norms[k] = [0, 0, 0]
  }
  const tris = new Array(tc); let pi = 0
  for (let t = 0; t < tc; t++) {
    const tri = [0, 0, 0]
    for (let q = 0; q < 3; q++) {
      const col = q * tc + t
      const d = ((ts[tc * 3 + col] << 24) >> 16) | ts[col]
      pi = (pi + d) | 0; tri[q] = pi
    }
    const a = verts[tri[0]], b = verts[tri[1]], c = verts[tri[2]]
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    for (const vi of tri) { norms[vi][0] += nx; norms[vi][1] += ny; norms[vi][2] += nz }
    tris[t] = tri
  }
  return {
    nextOffset: p,
    tris: tris.map(([a, b, c]) => {
      const va = verts[a], vb = verts[b], vc = verts[c]
      const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l] }
      return [[va[0], va[1], va[2]], [vb[0], vb[1], vb[2]], [vc[0], vc[1], vc[2]], nrm(norms[a]), nrm(norms[b]), nrm(norms[c]), va[3]]
    })
  }
}

function addBoxTris(tris, cx, cy, cz, sx, sy, sz, matId, rx = 0, ry = 0, rz = 0) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5
  const cxR = Math.cos(rx), sxR = Math.sin(rx), cyR = Math.cos(ry), syR = Math.sin(ry), czR = Math.cos(rz), szR = Math.sin(rz)
  const xform = (x, y, z) => {
    const x1 = x * czR - y * szR, y1 = x * szR + y * czR, z1 = z
    const y2 = y1 * cxR - z1 * sxR, z2 = y1 * sxR + z1 * cxR, x2 = x1
    const x3 = x2 * cyR + z2 * syR, z3 = -x2 * syR + z2 * cyR, y3 = y2
    return [x3 + cx, y3 + cy, z3 + cz]
  }
  const faces = [
    [[ hx,-hy,-hz],[ hx, hy,-hz],[ hx, hy, hz],[ hx,-hy, hz], [ 1, 0, 0]],
    [[-hx,-hy, hz],[-hx, hy, hz],[-hx, hy,-hz],[-hx,-hy,-hz], [-1, 0, 0]],
    [[-hx, hy,-hz],[-hx, hy, hz],[ hx, hy, hz],[ hx, hy,-hz], [ 0, 1, 0]],
    [[-hx,-hy, hz],[-hx,-hy,-hz],[ hx,-hy,-hz],[ hx,-hy, hz], [ 0,-1, 0]],
    [[-hx,-hy, hz],[ hx,-hy, hz],[ hx, hy, hz],[-hx, hy, hz], [ 0, 0, 1]],
    [[ hx,-hy,-hz],[-hx,-hy,-hz],[-hx, hy,-hz],[ hx, hy,-hz], [ 0, 0,-1]]
  ]
  for (const [a, b, c, d, fn] of faces) {
    const pa = xform(...a), pb = xform(...b), pc = xform(...c), pd = xform(...d)
    const n0 = xform(fn[0], fn[1], fn[2]); const n = [n0[0]-cx, n0[1]-cy, n0[2]-cz]
    const l = Math.hypot(n[0], n[1], n[2]) || 1; const un = [n[0]/l, n[1]/l, n[2]/l]
    tris.push([pa, pb, pc, un, un, un, matId], [pa, pc, pd, un, un, un, matId])
  }
}

function addRotorX(tris, cx, cy, cz, r, w, segs, matId) {
  const hx = w * 0.5
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2
    const y0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r, y1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r
    const cL = [cx - hx, cy, cz], cR = [cx + hx, cy, cz]
    const p0L = [cx - hx, cy + y0, cz + z0], p1L = [cx - hx, cy + y1, cz + z1]
    const p0R = [cx + hx, cy + y0, cz + z0], p1R = [cx + hx, cy + y1, cz + z1]
    const ym = (y0 + y1) * 0.5, zm = (z0 + z1) * 0.5, inv = 1 / (Math.hypot(ym, zm) || 1)
    const rn = [0, ym * inv, zm * inv]
    tris.push([cR, p0R, p1R, [1,0,0],[1,0,0],[1,0,0], matId])
    tris.push([cL, p1L, p0L, [-1,0,0],[-1,0,0],[-1,0,0], matId])
    tris.push([p0L, p1L, p1R, rn,rn,rn, matId], [p0L, p1R, p0R, rn,rn,rn, matId])
  }
}

function addCanopy(tris) {
  const nU = 12, nV = 16, zF = -1.39, zR = 0.20, verts = [], norms = []
  for (let iv = 0; iv <= nV; iv++) {
    const v = iv / nV, z = zF + (zR - zF) * v
    const hw = (0.37 + 0.14 * Math.sin(v * Math.PI * 0.85)) * (1 - 0.10 * v * v)
    const ry = 0.755 + 0.265 * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.5)
    const cb = 0.125 * Math.pow(Math.sin(v * Math.PI), 0.78)
    for (let iu = 0; iu <= nU; iu++) {
      const u = (iu / nU) * 2 - 1, x = u * hw, y = ry + cb * Math.sqrt(Math.max(0, 1 - u * u * 0.92))
      verts.push([x, y, z])
      const nx = u * 0.48, nz = (0.5 - v) * 0.35 - 0.22, ny = 0.85, inv = 1 / Math.hypot(nx, ny, nz)
      norms.push([nx * inv, ny * inv, nz * inv])
    }
  }
  const s = nU + 1
  for (let iv = 0; iv < nV; iv++) for (let iu = 0; iu < nU; iu++) {
    const a = iv * s + iu, b = a + 1, c = (iv + 1) * s + iu, d = c + 1
    tris.push([verts[a], verts[c], verts[b], norms[a], norms[c], norms[b], MAT.GLASS])
    tris.push([verts[b], verts[c], verts[d], norms[b], norms[c], norms[d], MAT.GLASS])
  }
}

function addLights(tris) {
  for (const s of [-1, 1]) {
    addBoxTris(tris, s * 0.76, 0.565, -2.06, 0.22, 0.048, 0.14, MAT.WHITE, -0.18, s * 0.22, s * 0.08)
    addBoxTris(tris, s * 0.77, 0.575, -2.11, 0.24, 0.062, 0.09, MAT.GLASS, -0.22, s * 0.22, s * 0.08)
  }
}

function decimate(tris, cell) {
  const inv = 1 / cell, acc = new Map(), raw = []
  const cid = (p, m) => Math.round(p[0]*inv)+','+Math.round(p[1]*inv)+','+Math.round(p[2]*inv)+','+m
  for (const [p0, p1, p2, n0, n1, n2, m] of tris) {
    const k0 = cid(p0, m), k1 = cid(p1, m), k2 = cid(p2, m)
    if (k0 === k1 || k1 === k2 || k0 === k2) continue
    raw.push([k0, k1, k2, m])
    for (const [k, p, n] of [[k0, p0, n0], [k1, p1, n1], [k2, p2, n2]]) {
      let a = acc.get(k); if (!a) { a = [0,0,0,0,0,0,0]; acc.set(k, a) }
      a[0]+=p[0]; a[1]+=p[1]; a[2]+=p[2]; a[3]+=n[0]; a[4]+=n[1]; a[5]+=n[2]; a[6]+=1
    }
  }
  const rep = new Map()
  for (const [k, a] of acc) {
    const nl = Math.hypot(a[3], a[4], a[5]) || 1
    rep.set(k, [[a[0]/a[6], a[1]/a[6], a[2]/a[6]], [a[3]/nl, a[4]/nl, a[5]/nl]])
  }
  const seen = new Set(), out = []
  for (const [k0, k1, k2, m] of raw) {
    const tk = [k0, k1, k2].sort().join('|') + '|' + m
    if (seen.has(tk)) continue; seen.add(tk)
    const [p0, n0] = rep.get(k0), [p1, n1] = rep.get(k1), [p2, n2] = rep.get(k2)
    const ax=p1[0]-p0[0],ay=p1[1]-p0[1],az=p1[2]-p0[2],bx=p2[0]-p0[0],by=p2[1]-p0[1],bz=p2[2]-p0[2]
    const cx=ay*bz-az*by,cy=az*bx-ax*bz,cz=ax*by-ay*bx
    if (cx*cx+cy*cy+cz*cz < 1e-10) continue
    out.push([p0, p1, p2, n0, n1, n2, m])
  }
  return out
}

function packGroup(tris, calSets) {
  const verts = [], idx = [], map = new Map()
  function intern(p, n, m) {
    const qx = Math.max(-32767, Math.min(32767, Math.round(p[0]*12000)))
    const qy = Math.max(-32767, Math.min(32767, Math.round(p[1]*12000)))
    const qz = Math.max(-32767, Math.min(32767, Math.round(p[2]*12000)))
    const l = Math.hypot(n[0], n[1], n[2]) || 1
    const nx = Math.round(n[0]/l*32000), ny = Math.round(n[1]/l*32000), nz = Math.round(n[2]/l*32000)
    const k = qx+','+qy+','+qz+','+nx+','+ny+','+nz+','+m
    let slot = map.get(k)
    if (slot === undefined) {
      slot = verts.length; map.set(k, slot)
      const ao = Math.round(255 * Math.max(m===MAT.PAINT||m===MAT.GLASS?0.44:0.24, Math.min(1, 0.48+0.52*Math.max(0, Math.min(1, p[1]/0.85)))))
      verts.push([qx, qy, qz, nx, ny, nz, m, ao])
    }
    return slot
  }
  function pushSet(list, dedup) {
    if (!dedup) map.clear()
    for (const [p0, p1, p2, n0, n1, n2, m] of list) {
      const a = intern(p0, n0, m), b = intern(p1, n1, m), c = intern(p2, n2, m)
      if (a===b||b===c||a===c) continue
      const va=verts[a],vb=verts[b],vc=verts[c]
      const ax=vb[0]-va[0],ay=vb[1]-va[1],az=vb[2]-va[2],bx=vc[0]-va[0],by=vc[1]-va[1],bz=vc[2]-va[2]
      const cx=ay*bz-az*by,cy=az*bx-ax*bz,cz=ax*by-ay*bx
      if (cx*cx+cy*cy+cz*cz===0) continue
      idx.push(a, b, c)
    }
  }
  pushSet(tris, true)
  if (calSets) for (const set of calSets) pushSet(set, false)
  const out = Buffer.alloc(8 + verts.length * 16 + idx.length * 4)
  out.writeUInt32LE(verts.length, 0); out.writeUInt32LE(idx.length, 4)
  let p = 8
  for (const v of verts) for (let k = 0; k < 8; k++) { out.writeInt16LE(v[k], p); p += 2 }
  for (let i = 0; i < idx.length; i++) { out.writeUInt32LE(idx[i], p); p += 4 }
  return out
}

export function buildRaesrCarsFromChunks(stageDir, outDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(stageDir, 'manifest.json'), 'utf8'))
  let b64 = ''
  for (let i = 0; i < manifest.chunks; i++) {
    const raw = fs.readFileSync(path.join(stageDir, 'r' + i + '.txt'), 'utf8')
    b64 += raw.split(/\r?\n/).filter(Boolean).map(l => l.replace(/^\d+:/, '')).join('')
  }
  const gz = Buffer.from(b64, 'base64')
  const raw = zlib.gunzipSync(gz)
  const bodyDec = decodeGeom(raw, 0)
  const wheelDec = decodeGeom(raw, bodyDec.nextOffset)
  const detailBody = []; addCanopy(detailBody); addLights(detailBody)
  const detailWheel = []; addRotorX(detailWheel, 0.015, 0, 0, 0.215, 0.026, 16, MAT.STEEL)
  const wheels = [[-SPEC.offset,SPEC.radius,SPEC.rear,-1],[SPEC.offset,SPEC.radius,SPEC.rear,1],[-SPEC.offset,SPEC.frontRadius,SPEC.front,-1],[SPEC.offset,SPEC.frontRadius,SPEC.front,1]]
  const calipers = wheels.map(([wx,wy,wz,side]) => { const t=[]; addBoxTris(t, wx+side*0.015, wy+0.06, wz+0.145, 0.065, 0.13, 0.09, MAT.RED, 0.35, 0, 0); return t })
  const header = Buffer.alloc(28)
  header.write('STR1', 0, 'ascii'); header.writeFloatLE(SPEC.offset, 4); header.writeFloatLE(SPEC.radius, 8)
  header.writeFloatLE(SPEC.frontRadius, 12); header.writeFloatLE(SPEC.rear, 16); header.writeFloatLE(SPEC.front, 20); header.writeFloatLE(SPEC.tail, 24)
  fs.mkdirSync(outDir, { recursive: true })
  const car8 = Buffer.concat([header, packGroup([...bodyDec.tris, ...detailBody], calipers), packGroup([...wheelDec.tris, ...detailWheel])])
  const car8L = Buffer.concat([header, packGroup([...decimate(bodyDec.tris, 0.135), ...detailBody], null), packGroup([...decimate(wheelDec.tris, 0.065), ...detailWheel])])
  fs.writeFileSync(path.join(outDir, '8.car'), car8)
  fs.writeFileSync(path.join(outDir, '8-lite.car'), car8L)
  return { car8, car8L }
}

buildRaesrCarsFromChunks(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../public/models/cars'))