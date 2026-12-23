import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(HERE, '..', 'app-icon.png')
const SIZE = 512

const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
  crcTable[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

function pointInPoly(px, py, pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1]
    const xj = pts[j][0], yj = pts[j][1]
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
    if (intersect) inside = !inside
  }
  return inside
}

// Rounded square SDF
function inRoundedRect(x, y, s, r) {
  const qx = Math.abs(x - s / 2) - (s / 2 - r)
  const qy = Math.abs(y - s / 2) - (s / 2 - r)
  const dx = Math.max(qx, 0)
  const dy = Math.max(qy, 0)
  return Math.hypot(dx, dy) + Math.min(Math.max(qx, qy), 0) - r <= 0
}

// Skewed VELOCE 'V' and pink slash scaled to 512x512
const vPoly = [
  [120, 128], [210, 128], [248, 305], [342, 128],
  [426, 128], [272, 392], [202, 392]
]
const slashPoly = [
  [376, 260], [428, 260], [392, 392], [340, 392]
]

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4))
for (let y = 0; y < SIZE; y++) {
  const row = y * (1 + SIZE * 4)
  raw[row] = 0 // filter None
  for (let x = 0; x < SIZE; x++) {
    const off = row + 1 + x * 4
    if (!inRoundedRect(x + 0.5, y + 0.5, SIZE, 108)) {
      raw[off] = 0; raw[off + 1] = 0; raw[off + 2] = 0; raw[off + 3] = 0
      continue
    }
    const px = x + 0.5
    const py = y + 0.5
    if (pointInPoly(px, py, vPoly)) {
      raw[off] = 0; raw[off + 1] = 217; raw[off + 2] = 255; raw[off + 3] = 255 // #00d9ff
    } else if (pointInPoly(px, py, slashPoly)) {
      raw[off] = 255; raw[off + 1] = 77; raw[off + 2] = 109; raw[off + 3] = 255 // #ff4d6d
    } else {
      // Subtle radial depth on #0b0f18 background
      const dist = Math.hypot(px - 256, py - 210) / 360
      const boost = Math.max(0, 1 - dist) * 18
      raw[off] = Math.round(11 + boost * 0.25)
      raw[off + 1] = Math.round(15 + boost * 0.9)
      raw[off + 2] = Math.round(24 + boost * 1.6)
      raw[off + 3] = 255
    }
  }
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8  // bit depth
ihdr[9] = 6  // RGBA
ihdr[10] = 0 // compression
ihdr[11] = 0 // filter
ihdr[12] = 0 // interlace

const idat = zlib.deflateSync(raw, { level: 9 })
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0))
])
fs.writeFileSync(OUT, png)
console.log(`Generated ${OUT} (${png.length} bytes, ${SIZE}x${SIZE} RGBA PNG).`)
