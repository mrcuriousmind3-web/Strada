const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('veloceDesktop', {
  isDesktop: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('veloce:get-version'),
  getProfile: () => ipcRenderer.invoke('veloce:get-profile'),
  saveProfile: (patch) => ipcRenderer.invoke('veloce:save-profile', patch),
  toggleFullscreen: () => ipcRenderer.invoke('veloce:toggle-fullscreen'),
  setTitle: (text) => ipcRenderer.invoke('veloce:set-title', text),
  checkForUpdates: () => ipcRenderer.invoke('veloce:check-updates'),
  installUpdate: () => ipcRenderer.invoke('veloce:install-update'),
  exportFile: (payload) => ipcRenderer.invoke('veloce:export-file', payload),
  openExternal: (url) => ipcRenderer.invoke('veloce:open-external', url),
  quit: () => ipcRenderer.invoke('veloce:quit'),
  onUpdateStatus: (cb) => {
    const handler = (_event, payload) => cb(payload)
    ipcRenderer.on('veloce:update-status', handler)
    return () => ipcRenderer.removeListener('veloce:update-status', handler)
  }
})
