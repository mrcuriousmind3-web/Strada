// Vercel Serverless Function: Open Party Lobby Registry & Signaling Directory.
// Zero external database required on Hobby tier. WebRTC PeerJS handles real-time
// cross-network driving data directly between browsers; this endpoint enables
// live Public Lobby discovery and room metadata lookup.

const rooms = new Map()
const TTL_MS = 90_000

function prune() {
  const now = Date.now()
  for (const [code, room] of rooms) {
    if (now - room.updatedAt > TTL_MS) rooms.delete(code)
  }
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  prune()

  if (req.method === 'GET') {
    const code = String(req.query?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    if (code) {
      const room = rooms.get(code)
      if (!room) return res.status(404).json({ error: 'Room not found or expired' })
      return res.status(200).json({ room })
    }
    const list = Array.from(rooms.values())
      .filter(r => r.isPublic)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 24)
    return res.status(200).json({ rooms: list })
  }

  if (req.method === 'POST') {
    let body = req.body || {}
    if (typeof body === 'string') {
      try { body = JSON.parse(body) } catch { body = {} }
    }
    const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    if (code.length < 4) return res.status(400).json({ error: 'Invalid code' })

    if (body.action === 'close') {
      rooms.delete(code)
      return res.status(200).json({ ok: true })
    }

    const room = {
      code,
      hostName: String(body.hostName || 'Driver').slice(0, 16),
      mapId: String(body.mapId || 'passo-sera').slice(0, 32),
      mode: body.mode === 'race' ? 'race' : 'drive',
      weather: Number.isFinite(body.weather) ? body.weather : 0,
      sky: Number.isFinite(body.sky) ? body.sky : 0,
      count: Math.max(1, Math.min(8, Number(body.count) || 1)),
      max: 8,
      isPublic: body.isPublic !== false,
      updatedAt: Date.now()
    }
    rooms.set(code, room)
    return res.status(200).json({ ok: true, room })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
