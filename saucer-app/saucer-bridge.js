(function () {
  const hasSaucer = () => typeof window.saucer?.call === 'function'
  const call = async (name, args = []) => {
    if (!hasSaucer()) throw new Error('Saucer bridge unavailable')
    return window.saucer.call(name, args)
  }

  const readLocalProfile = () => {
    try { return JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}') } catch { return {} }
  }

  const writeLocalProfile = (patch) => {
    const next = { ...readLocalProfile(), ...(patch || {}) }
    localStorage.setItem('veloce.desktop.profile', JSON.stringify(next))
    return next
  }

  const ua = (navigator.userAgent || '').toLowerCase()
  const platform = ua.includes('win') ? 'win32' : ua.includes('linux') ? 'linux' : ua.includes('mac') ? 'darwin' : 'web'
  const updateListeners = new Set()

  const bridge = {
    isDesktop: true,
    runtime: 'saucer-v8',
    platform,
    getVersion: async () => {
      try { return await call('get_version', []) } catch { return '5.0.0' }
    },
    getProfile: async () => {
      try {
        const raw = await call('get_profile_str', [])
        return raw ? JSON.parse(raw) : {}
      } catch {
        return readLocalProfile()
      }
    },
    saveProfile: async (patch) => {
      let current = {}
      try {
        const raw = await call('get_profile_str', [])
        current = raw ? JSON.parse(raw) : {}
      } catch {
        current = readLocalProfile()
      }
      const next = { ...current, ...(patch || {}) }
      try { await call('save_profile_str', [JSON.stringify(next)]) } catch {}
      writeLocalProfile(next)
      return next
    },
    toggleFullscreen: async () => {
      try { return await call('toggle_fullscreen', []) } catch {}
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      else await document.exitFullscreen?.()
      return !!document.fullscreenElement
    },
    setTitle: async (text) => {
      if (typeof text === 'string') {
        try { await call('set_title', [text]) } catch {}
      }
    },
    checkForUpdates: async () => {
      const payload = { state: 'latest', version: '5.0.0' }
      for (const cb of updateListeners) { try { cb(payload) } catch {} }
      return payload
    },
    installUpdate: async () => {},
    exportFile: async ({ defaultName, content } = {}) => {
      try {
        const blob = new Blob([String(content ?? '')], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = defaultName || 'veloce-export.json'
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        return { ok: true, filePath: a.download }
      } catch {
        return { ok: false }
      }
    },
    openExternal: async (url) => {
      if (typeof url === 'string' && /^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
    },
    quit: () => {
      call('quit_app', []).catch(() => window.close())
    },
    onUpdateStatus: (cb) => {
      if (typeof cb === 'function') updateListeners.add(cb)
      return () => updateListeners.delete(cb)
    }
  }

  window.veloceDesktop = bridge

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F11' || (e.altKey && e.key === 'Enter')) {
      e.preventDefault()
      bridge.toggleFullscreen()
    }
  })
})()
