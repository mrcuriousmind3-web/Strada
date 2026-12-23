(function () {
  const invoke = window.__TAURI__?.core?.invoke
  const hasTauri = typeof invoke === 'function'
  const ua = (navigator.userAgent || '').toLowerCase()
  const platform = ua.includes('win') ? 'win32' : ua.includes('linux') ? 'linux' : ua.includes('mac') ? 'darwin' : 'web'
  const updateListeners = new Set()

  const emitUpdate = (payload) => {
    for (const cb of updateListeners) {
      try { cb(payload) } catch {}
    }
  }

  const readLocalProfile = () => {
    try { return JSON.parse(localStorage.getItem('veloce.desktop.profile') || '{}') } catch { return {} }
  }

  const writeLocalProfile = (patch) => {
    const next = { ...readLocalProfile(), ...(patch || {}) }
    localStorage.setItem('veloce.desktop.profile', JSON.stringify(next))
    return next
  }

  const bridge = {
    isDesktop: true,
    runtime: hasTauri ? 'tauri-v2' : 'tauri-fallback',
    platform,
    getVersion: async () => {
      if (hasTauri) {
        try { return await invoke('get_version') } catch {}
      }
      return '5.0.0'
    },
    getProfile: async () => {
      if (hasTauri) {
        try { return await invoke('get_profile') } catch {}
      }
      return readLocalProfile()
    },
    saveProfile: async (patch) => {
      if (hasTauri) {
        try { return await invoke('save_profile', { patch: patch || {} }) } catch {}
      }
      return writeLocalProfile(patch)
    },
    toggleFullscreen: async () => {
      if (hasTauri) {
        try { return await invoke('toggle_fullscreen') } catch {}
      }
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      else await document.exitFullscreen?.()
      return !!document.fullscreenElement
    },
    setTitle: async (text) => {
      if (hasTauri && typeof text === 'string') {
        try { await invoke('set_title', { text }) } catch {}
      }
    },
    checkForUpdates: async () => {
      emitUpdate({ state: 'checking' })
      try {
        const res = await fetch('https://api.github.com/repos/mrcuriousmind3-web/Strada/releases/tags/v5.0.0-tauri', {
          headers: { Accept: 'application/vnd.github+json' }
        })
        if (!res.ok) {
          const payload = { state: 'latest', version: '5.0.0' }
          emitUpdate(payload)
          return payload
        }
        const data = await res.json()
        const tag = String(data.tag_name || '5.0.0').replace(/^v/, '').replace(/-tauri$/, '')
        const payload = { state: 'latest', version: tag }
        emitUpdate(payload)
        return payload
      } catch (err) {
        const payload = { state: 'error', message: err?.message || 'Unable to check releases' }
        emitUpdate(payload)
        return payload
      }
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
      if (typeof url === 'string' && /^https?:\/\//.test(url)) {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
    },
    quit: () => {
      if (hasTauri) invoke('quit_app').catch(() => {})
      else window.close()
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
