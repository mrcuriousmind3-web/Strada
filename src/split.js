// Live Side-by-Side Party Race Telemetry Comparison helper.
// Runs in full-screen single-camera mode during Multiplayer Party sessions:
// Player 1 (Host) starts on the LEFT lane (l = -1.45) and Player 2 (first Guest)
// starts beside them on the RIGHT lane (l = +1.45) so both see each other side by side.

import { mapById } from './maps.js'
import { carMeta } from './catalog.js'
import { clamp, LENGTH } from './route.js'

const { abs, max } = Math

export function getPartyComparison(app) {
  const party = app?.party
  if (!party?.inSession || !party.net) return null
  const members = Array.from(party.net.members.values())
  const host = members.find(m => m.isHost) || members[0]
  const others = members.filter(m => m.id !== host?.id).sort((a, b) => a.id.localeCompare(b.id))
  const guest = others[0]
  if (!host || !guest) return null

  const s = app.state
  const p = app.prefs
  const map = mapById(party.settings.mapId)
  const start = map.start, end = map.end ?? LENGTH
  const span = max(1, end - start)

  const pack = (m, laneDefault) => {
    const isMe = m.id === party.net.selfId
    if (isMe) {
      return {
        label: m.isHost ? 'P1' : 'P2',
        name: m.name || (m.isHost ? 'Host' : 'Guest'),
        carName: carMeta(s.carId).name,
        carId: s.carId,
        d: s.d,
        l: s.l,
        prog: clamp((s.d - start) / span, 0, 1),
        speed: s.kmh,
        nitro: clamp((s.turbo ?? 100) / (s.turboCap || 100), 0, 1),
        boosting: !!s.boosting,
        isMe: true
      }
    }
    const rc = party.remoteCars.get(m.id)
    const carId = rc?.carId ?? m.carId ?? 0
    const d = rc?.active ? rc.d : start
    return {
      label: m.isHost ? 'P1' : 'P2',
      name: m.name || (m.isHost ? 'Host' : 'Guest'),
      carName: carMeta(carId).name,
      carId,
      d,
      l: rc?.active ? rc.l : laneDefault,
      prog: clamp((d - start) / span, 0, 1),
      speed: rc?.active ? abs(rc.speed || 0) * 3.6 : 0,
      nitro: clamp(rc?.turboPct ?? 1, 0, 1),
      boosting: (rc?.boostLevel || 0) > 0.25,
      isMe: false
    }
  }

  const p1 = pack(host, -1.45)
  const p2 = pack(guest, 1.45)
  const gapM = p1.d - p2.d
  const avgSpd = max(10, (p1.speed + p2.speed) / 7.2)
  return {
    active: true,
    mode: 'party',
    start,
    end,
    p1,
    p2,
    gapM,
    gapS: gapM / avgSpd,
    leader: gapM >= 0.35 ? 1 : gapM <= -0.35 ? 2 : 0,
    time: s.timing || 0
  }
}