(function () {
  const invoke = window.__TAURI__?.core?.invoke
  const hasTauri = typeof invoke === 'function'
  const ua = (navigator.userAgent || '').toLowerCase()
  const platform = ua.includes('win') ? 'win32' : ua.includes('linux') ? 'linux' : ua.includes('mac') ? 'darwin' : 'web'
  const updateListeners = new Set()

  // Performance Governor — runs in <head> BEFORE Three.js initializes render targets
  const PERF_KEY = 'veloce.tauri.perfMode'
  const PERF_MODES = {
    ultra:     { label: 'Ultra Smooth', dprCap: 1.0,  blur: false, fxLayer: false, canvasFilter: false },
    balanced:  { label: 'Balanced',     dprCap: 1.25, blur: false, fxLayer: false, canvasFilter: false },
    cinematic: { label: 'Cinematic',    dprCap: 2.0,  blur: true,  fxLayer: true,  canvasFilter: true }
  }
  const REAL_DPR = Math.max(1, Number(window.devicePixelRatio) || 1)
  let currentPerf = 'balanced'
  try {
    const saved = localStorage.getItem(PERF_KEY)
    if (saved && PERF_MODES[saved]) currentPerf = saved
  } catch {}

  const applyBodyPerfClasses = (mode) => {
    const cfg = PERF_MODES[mode] || PERF_MODES.balanced
    if (document.body) {
      document.body.classList.toggle('vd-no-blur', !cfg.blur)
      document.body.classList.toggle('vd-ultra', mode === 'ultra')
      document.body.dataset.perfMode = mode
    }
  }

  try {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get() {
        const cfg = PERF_MODES[currentPerf] || PERF_MODES.balanced
        return Math.min(REAL_DPR, cfg.dprCap)
      }
    })
  } catch {}

  const perfListeners = new Set()
  const setPerfMode = (mode) => {
    if (!PERF_MODES[mode]) return currentPerf
    currentPerf = mode
    try { localStorage.setItem(PERF_KEY, mode) } catch {}
    applyBodyPerfClasses(mode)
    window.dispatchEvent(new Event('resize'))
    for (const cb of perfListeners) {
      try { cb(mode, PERF_MODES[mode]) } catch {}
    }
    return mode
  }

  const cyclePerfMode = () => {
    const order = ['ultra', 'balanced', 'cinematic']
    const next = order[(order.indexOf(currentPerf) + 1) % order.length]
    return setPerfMode(next)
  }

  const detectGpu = () => {
    try {
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2') || c.getContext('webgl')
      if (!gl) return 'Unavailable'
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      const lose = gl.getExtension('WEBGL_lose_context')
      lose?.loseContext()
      return String(raw || 'WebGL GPU').slice(0, 72)
    } catch {
      return 'Unknown GPU'
    }
  }

  let cachedGpu = null
  window.veloceTauriPerf = {
    modes: PERF_MODES,
    realDpr: REAL_DPR,
    getMode: () => currentPerf,
    getConfig: () => PERF_MODES[currentPerf] || PERF_MODES.balanced,
    getEffectiveDpr: () => Math.min(REAL_DPR, (PERF_MODES[currentPerf] || PERF_MODES.balanced).dprCap),
    setMode: setPerfMode,
    cycleMode: cyclePerfMode,
    getGpu: () => (cachedGpu ??= detectGpu()),
    onChange: (cb) => {
      if (typeof cb === 'function') perfListeners.add(cb)
      return () => perfListeners.delete(cb)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => applyBodyPerfClasses(currentPerf), { once: true })
  } else {
    applyBodyPerfClasses(currentPerf)
  }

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

  const compareSemver = (a, b) => {
    const pa = String(a).split('.').map(n => parseInt(n, 10) || 0)
    const pb = String(b).split('.').map(n => parseInt(n, 10) || 0)
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
    }
    return 0
  }

  const bridge = {
    isDesktop: true,
    runtime: hasTauri ? 'tauri-v2' : 'tauri-fallback',
    platform,
    getVersion: async () => {
      if (hasTauri) {
        try { return await invoke('get_version') } catch {}
      }
      return '5.1.0'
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
    flushProfile: async () => {
      if (hasTauri) {
        try { return await invoke('flush_profile') } catch {}
      }
      return false
    },
    resetProfile: async () => {
      if (hasTauri) {
        try { return await invoke('reset_profile') } catch {}
      }
      localStorage.removeItem('veloce.desktop.profile')
      return {}
    },
    getSystemInfo: async () => {
      if (hasTauri) {
        try { return await invoke('get_system_info') } catch {}
      }
      return { os: platform, cpuThreads: navigator.hardwareConcurrency || 0, scaleFactor: REAL_DPR, timer1ms: false }
    },
    toggleFullscreen: async () => {
      if (hasTauri) {
        try { return await invoke('toggle_fullscreen') } catch {}
      }
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      else await document.exitFullscreen?.()
      return !!document.fullscreenElement
    },
    toggleMaximize: async () => {
      if (hasTauri) {
        try { return await invoke('toggle_maximize') } catch {}
      }
      return false
    },
    setAlwaysOnTop: async (enabled) => {
      if (hasTauri) {
        try { await invoke('set_always_on_top', { enabled: !!enabled }) } catch {}
      }
    },
    setTitle: async (text) => {
      if (hasTauri && typeof text === 'string') {
        try { await invoke('set_title', { text }) } catch {}
      }
    },
    checkForUpdates: async () => {
      emitUpdate({ state: 'checking' })
      try {
        const localVer = await bridge.getVersion()
        const res = await fetch('https://api.github.com/repos/mrcuriousmind3-web/Strada/releases/latest', {
          headers: { Accept: 'application/vnd.github+json' }
        })
        if (!res.ok) {
          const payload = { state: 'latest', version: localVer }
          emitUpdate(payload)
          return payload
        }
        const data = await res.json()
        const remoteVer = String(data.tag_name || localVer).replace(/^v/, '').replace(/-tauri$/, '')
        const payload = compareSemver(remoteVer, localVer) > 0
          ? { state: 'available', version: remoteVer, url: data.html_url }
          : { state: 'latest', version: localVer }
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
    } else if (e.key === 'F10') {
      e.preventDefault()
      const pill = document.querySelector('.vd-pill')
      if (pill) pill.hidden = !pill.hidden
    }
  })

  window.addEventListener('beforeunload', () => {
    bridge.flushProfile().catch(() => {})
  })
})()
