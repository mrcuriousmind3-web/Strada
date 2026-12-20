// Dual-transport real-time networking for Veloce Party Multiplayer (up to 8 players).
// Uses PeerJS (WebRTC DataChannel via public STUN + deterministic host room ID)
// for zero-config cross-device play on Vercel, PLUS BroadcastChannel for instant
// zero-latency multi-tab play on the same device.

async function loadPeer(){
  const mod = await import('peerjs')
  return mod.Peer || mod.default?.Peer || mod.default
}

const ROOM_PREFIX = 'veloce-p1-'
const MAX_PLAYERS = 8
const STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
]

export function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  const buf = new Uint8Array(6)
  crypto.getRandomValues(buf)
  for (let i = 0; i < 6; i++) out += chars[buf[i] % chars.length]
  return out
}

export function cleanCode(v) {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
}

export function makePeerId() {
  const arr = new Uint8Array(4)
  crypto.getRandomValues(arr)
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('')
}

export class PartyNet {
  constructor(handlers) {
    this.h = handlers
    this.role = null // 'host' | 'guest'
    this.code = ''
    this.selfId = makePeerId()
    this.peer = null
    this.bc = null
    this.conns = new Map()    // guestId -> DataConnection (host side)
    this.hostConn = null      // DataConnection (guest side)
    this.members = new Map()  // id -> { id, name, carId, tint, design, ready, isHost, color, lastSeen, state }
    this.closed = false
    this.joined = false
    this.selfReady = false
    this.pingTimer = null
    this._visHandler = null
  }

  hostPeerId(code) {
    return `${ROOM_PREFIX}${code}-host`
  }

  async openHost(code, profile, settings) {
    this.role = 'host'
    this.code = cleanCode(code)
    this.closed = false
    this.settings = { ...settings }
    this.members.set(this.selfId, {
      ...profile,
      id: this.selfId,
      isHost: true,
      ready: true,
      lastSeen: Date.now(),
      state: null
    })

    // Local same-device multi-tab transport
    this.attachBroadcast()

    // Cross-device WebRTC transport via PeerJS
    try {
      const Peer = await loadPeer()
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('peer-timeout')), 7000)
        const p = new Peer(this.hostPeerId(this.code), {
          config: { iceServers: STUN_SERVERS },
          debug: 0
        })
        this.peer = p
        p.on('open', () => {
          clearTimeout(timeout)
          resolve()
        })
        p.on('connection', conn => this.bindHostConn(conn))
        p.on('error', err => {
          clearTimeout(timeout)
          if (err.type === 'unavailable-id') reject(new Error('room-taken'))
          else reject(err)
        })
      })
    } catch (e) {
      if (e.message === 'room-taken') throw e
      // Still allow same-device BroadcastChannel even if public PeerJS broker is blocked
      console.warn('Veloce Party WebRTC broker unavailable, using local channel fallback:', e.message)
      this.h.onNotice?.('Online relay slow — local tab mode active. Retry if friends cannot connect.')
    }

    this.pingTimer = setInterval(() => this.pruneAndBroadcast(), 1200)
    this.h.onUpdate?.()
    return this.code
  }

  startGuestKeepalive() {
    clearInterval(this.pingTimer)
    const sendPing = () => {
      if (this.closed || this.role !== 'guest') return
      this.sendToHost({ t: 'ping', profile: this.selfProfile, ready: this.selfReady })
    }
    this.pingTimer = setInterval(sendPing, 4000)
    if (!this._visHandler && typeof document !== 'undefined') {
      this._visHandler = () => { if (!document.hidden) sendPing() }
      document.addEventListener('visibilitychange', this._visHandler)
    }
  }

  async joinGuest(code, profile) {
    this.role = 'guest'
    this.code = cleanCode(code)
    this.closed = false
    this.joined = false
    this.selfReady = false
    this.selfProfile = { ...profile, id: this.selfId }
    this.attachBroadcast()

    // First send a quick local BroadcastChannel knock in case host is another tab on this device
    let joinedLocal = false
    this.localJoinResolve = () => { joinedLocal = true; this.joined = true }
    this.sendBC({ t: 'hello', from: this.selfId, profile: this.selfProfile })

    await new Promise(r => setTimeout(r, 380))
    if (joinedLocal || this.closed) {
      if (!this.closed) this.startGuestKeepalive()
      this.h.onUpdate?.()
      return this.code
    }

    // Otherwise connect via PeerJS WebRTC to remote host (still allowing late BC roster resolution)
    const Peer = await loadPeer()
    await new Promise((resolve, reject) => {
      const done = err => {
        clearTimeout(timeout)
        if (this.joined || this.closed) { resolve(); return }
        if (err) reject(err); else resolve()
      }
      this.localJoinResolve = () => { joinedLocal = true; this.joined = true; done() }
      const timeout = setTimeout(() => done(new Error('host-unreachable')), 12000)
      const p = new Peer(`${ROOM_PREFIX}${this.code}-${this.selfId}`, {
        config: { iceServers: STUN_SERVERS },
        debug: 0
      })
      this.peer = p
      p.on('open', () => {
        if (this.closed || this.joined) { done(); return }
        const conn = p.connect(this.hostPeerId(this.code), { reliable: false, serialization: 'json' })
        this.hostConn = conn
        conn.on('open', () => {
          conn.send({ t: 'hello', from: this.selfId, profile: this.selfProfile, ready: this.selfReady })
          done()
        })
        conn.on('data', msg => this.handleMessage(msg, null))
        conn.on('close', () => {
          if (!this.closed && !joinedLocal) this.h.onClosed?.('Host closed the party.')
        })
        conn.on('error', err => done(err))
      })
      p.on('error', err => done(err))
    })
    if (!this.closed) this.startGuestKeepalive()
    this.h.onUpdate?.()
    return this.code
  }

  attachBroadcast() {
    try {
      if (this.bc) this.bc.close()
      this.bc = new BroadcastChannel(`veloce-party-${this.code}`)
      this.bc.onmessage = e => {
        const msg = e.data
        if (!msg || msg.from === this.selfId) return
        if (this.role === 'host' && msg.to && msg.to !== this.selfId) return
        if (this.role === 'guest' && msg.to && msg.to !== this.selfId && msg.to !== '*') return
        this.handleMessage(msg, 'bc')
      }
    } catch {}
  }

  sendBC(msg) {
    try { this.bc?.postMessage(msg) } catch {}
  }

  bindHostConn(conn) {
    conn.on('open', () => {
      if (this.members.size >= MAX_PLAYERS) {
        try { conn.send({ t: 'full' }); conn.close() } catch {}
        return
      }
    })
    conn.on('data', msg => this.handleMessage(msg, conn))
    conn.on('close', () => {
      for (const [id, c] of this.conns) {
        if (c === conn) {
          this.conns.delete(id)
          this.members.delete(id)
          this.broadcastRoster()
          this.h.onUpdate?.()
          break
        }
      }
    })
  }

  handleMessage(msg, via) {
    if (!msg || this.closed) return
    if (this.role === 'host') {
      if (msg.t === 'hello') {
        if (this.members.size >= MAX_PLAYERS && !this.members.has(msg.from)) {
          if (via && via !== 'bc') via.send({ t: 'full' })
          else this.sendBC({ t: 'full', from: this.selfId, to: msg.from })
          return
        }
        if (via && via !== 'bc') this.conns.set(msg.from, via)
        this.members.set(msg.from, {
          ...msg.profile,
          id: msg.from,
          isHost: false,
          ready: !!msg.ready,
          lastSeen: Date.now(),
          state: null
        })
        this.broadcastRoster()
        this.h.onUpdate?.()
      } else if (msg.t === 'ping') {
        const m = this.members.get(msg.from)
        if (m) {
          m.lastSeen = Date.now()
        } else if (msg.profile && this.members.size < MAX_PLAYERS) {
          if (via && via !== 'bc') this.conns.set(msg.from, via)
          this.members.set(msg.from, {
            ...msg.profile,
            id: msg.from,
            isHost: false,
            ready: !!msg.ready,
            lastSeen: Date.now(),
            state: null
          })
          this.broadcastRoster()
          this.h.onUpdate?.()
        }
      } else if (msg.t === 'profile') {
        const m = this.members.get(msg.from)
        if (m) {
          Object.assign(m, msg.profile, { lastSeen: Date.now() })
          this.broadcastRoster()
          this.h.onUpdate?.()
        }
      } else if (msg.t === 'ready') {
        const m = this.members.get(msg.from)
        if (m) {
          m.ready = !!msg.ready
          m.lastSeen = Date.now()
          this.broadcastRoster()
          this.h.onUpdate?.()
        }
      } else if (msg.t === 'state') {
        const m = this.members.get(msg.from)
        if (m) {
          m.state = msg.state
          m.lastSeen = Date.now()
        }
        this.h.onRemoteState?.(msg.from, msg.state)
      } else if (msg.t === 'chat') {
        const m = this.members.get(msg.from)
        const payload = { t: 'chat', from: msg.from, name: m?.name || 'Driver', text: String(msg.text || '').slice(0, 48), color: m?.color || '#00d9ff' }
        this.broadcast(payload)
        this.h.onChat?.(payload)
      } else if (msg.t === 'leave') {
        this.conns.delete(msg.from)
        this.members.delete(msg.from)
        this.broadcastRoster()
        this.h.onUpdate?.()
      }
      return
    }

    // Guest side
    if (msg.t === 'full') {
      this.h.onClosed?.('That party is full (8 / 8 players).')
      return
    }
    if (msg.t === 'roster') {
      this.joined = true
      this.localJoinResolve?.()
      this.localJoinResolve = null
      this.settings = msg.settings
      this.members.clear()
      for (const m of msg.members) this.members.set(m.id, m)
      this.h.onUpdate?.()
    } else if (msg.t === 'states') {
      for (const [id, st] of msg.list) {
        if (id === this.selfId) continue
        const m = this.members.get(id)
        if (m) { m.state = st; m.lastSeen = Date.now() }
        this.h.onRemoteState?.(id, st)
      }
    } else if (msg.t === 'start') {
      this.settings = msg.settings
      this.h.onStart?.(msg.settings, msg.startAt)
    } else if (msg.t === 'regroup') {
      this.h.onRegroup?.(msg.d, msg.l)
    } else if (msg.t === 'chat') {
      this.h.onChat?.(msg)
    } else if (msg.t === 'kick' && msg.target === this.selfId) {
      this.h.onClosed?.('Removed from the party by host.')
    } else if (msg.t === 'closed') {
      this.h.onClosed?.('Host ended the party.')
    }
  }

  broadcast(msg) {
    this.sendBC({ ...msg, from: this.selfId, to: '*' })
    for (const conn of this.conns.values()) {
      if (conn.open) try { conn.send(msg) } catch {}
    }
  }

  sendToHost(msg) {
    const out = { ...msg, from: this.selfId }
    if (this.hostConn?.open) {
      try { this.hostConn.send(out) } catch {}
    } else {
      this.sendBC(out)
    }
  }

  broadcastRoster() {
    if (this.role !== 'host') return
    const list = Array.from(this.members.values()).map(m => ({
      id: m.id, name: m.name, carId: m.carId, tint: m.tint, design: m.design,
      ready: m.ready, isHost: m.isHost, color: m.color
    }))
    this.broadcast({ t: 'roster', settings: this.settings, members: list })
  }

  pruneAndBroadcast() {
    if (this.role !== 'host' || this.closed) return
    const now = Date.now()
    let changed = false
    for (const [id, m] of this.members) {
      if (!m.isHost && now - (m.lastSeen || 0) > 90000) {
        this.conns.delete(id)
        this.members.delete(id)
        changed = true
      }
    }
    if (changed) {
      this.broadcastRoster()
      this.h.onUpdate?.()
    }
  }

  updateSelf(profile) {
    this.selfProfile = { ...this.selfProfile, ...profile, id: this.selfId }
    const m = this.members.get(this.selfId)
    if (m) Object.assign(m, profile)
    if (this.role === 'host') {
      this.broadcastRoster()
      this.h.onUpdate?.()
    } else {
      this.sendToHost({ t: 'profile', profile })
    }
  }

  setReady(ready) {
    this.selfReady = !!ready
    const m = this.members.get(this.selfId)
    if (m) m.ready = !!ready
    if (this.role === 'host') {
      this.broadcastRoster()
      this.h.onUpdate?.()
    } else {
      this.sendToHost({ t: 'ready', ready: !!ready })
    }
  }

  updateSettings(settings) {
    if (this.role !== 'host') return
    this.settings = { ...this.settings, ...settings }
    this.broadcastRoster()
    this.h.onUpdate?.()
  }

  sendStart(startAt) {
    if (this.role !== 'host') return
    this.broadcast({ t: 'start', settings: this.settings, startAt })
  }

  sendState(state) {
    if (this.role === 'host') {
      const m = this.members.get(this.selfId)
      if (m) m.state = state
      const list = []
      for (const [id, mem] of this.members) {
        if (mem.state) list.push([id, mem.state])
      }
      this.broadcast({ t: 'states', list })
    } else {
      this.sendToHost({ t: 'state', state })
    }
  }

  sendChat(text, profile) {
    if (this.role === 'host') {
      const msg = { t: 'chat', from: this.selfId, name: profile.name, text: String(text).slice(0, 48), color: profile.color }
      this.broadcast(msg)
      this.h.onChat?.(msg)
    } else {
      this.sendToHost({ t: 'chat', text })
    }
  }

  sendRegroup(d, l) {
    if (this.role === 'host') this.broadcast({ t: 'regroup', d, l })
  }

  kick(id) {
    if (this.role !== 'host' || id === this.selfId) return
    const conn = this.conns.get(id)
    if (conn) try { conn.send({ t: 'kick', target: id }); conn.close() } catch {}
    this.sendBC({ t: 'kick', from: this.selfId, target: id })
    this.conns.delete(id)
    this.members.delete(id)
    this.broadcastRoster()
    this.h.onUpdate?.()
  }

  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.pingTimer)
    if (this._visHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._visHandler)
      this._visHandler = null
    }
    if (this.role === 'host') this.broadcast({ t: 'closed' })
    else this.sendToHost({ t: 'leave' })
    try { this.bc?.close() } catch {}
    for (const c of this.conns.values()) try { c.close() } catch {}
    try { this.hostConn?.close() } catch {}
    try { this.peer?.destroy() } catch {}
    this.conns.clear()
    this.hostConn = null
    this.peer = null
    this.bc = null
    this.members.clear()
  }
}