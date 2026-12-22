const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

let autoUpdater = null
try {
  ({ autoUpdater } = require('electron-updater'))
} catch {}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.car': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2'
}

const DEFAULT_PROFILE = {
  driverName: 'Driver',
  level: 1,
  xp: 0,
  credits: 25000,
  totalDistanceKm: 0,
  topSpeedKmh: 0,
  racesCompleted: 0,
  wins: 0,
  unlockedAchievements: [],
  favoriteCarId: 0,
  unlockFps: false,
  telemetryVisible: false,
  createdAt: new Date().toISOString()
}

const APP_DIR = path.join(__dirname, 'app')
const profilePath = () => path.join(app.getPath('userData'), 'profile.json')

function loadProfile() {
  try {
    const raw = fs.readFileSync(profilePath(), 'utf8')
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_PROFILE }
  }
}

function saveProfile(data) {
  const merged = { ...loadProfile(), ...data }
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(profilePath(), JSON.stringify(merged, null, 2), 'utf8')
  return merged
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
      const fullPath = path.resolve(APP_DIR, rel)
      if (!fullPath.startsWith(path.resolve(APP_DIR))) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      fs.readFile(fullPath, (err, content) => {
        if (err) {
          res.writeHead(404)
          res.end('Not Found')
          return
        }
        const ext = path.extname(fullPath).toLowerCase()
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        })
        res.end(content)
      })
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, port: addr.port })
    })
  })
}

app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-webgl')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('disable-renderer-backgrounding')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow = null
let staticServer = null

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('veloce:update-status', payload)
  }
}

function wireAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }))
  autoUpdater.on('update-available', (info) => sendUpdateStatus({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => sendUpdateStatus({ state: 'latest', version: app.getVersion() }))
  autoUpdater.on('download-progress', (p) => sendUpdateStatus({ state: 'downloading', percent: Math.round(p.percent || 0) }))
  autoUpdater.on('update-downloaded', (info) => sendUpdateStatus({ state: 'ready', version: info.version }))
  autoUpdater.on('error', (err) => sendUpdateStatus({ state: 'error', message: err?.message || 'Update check failed' }))
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {})
  }, 5000)
}

async function createWindow() {
  const { server, port } = await startStaticServer()
  staticServer = server

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#0b0f18',
    title: `VELOCE v${app.getVersion()}`,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.loadURL(`http://127.0.0.1:${port}/index.html`)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen())
      event.preventDefault()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  wireAutoUpdater()
}

ipcMain.handle('veloce:get-version', () => app.getVersion())
ipcMain.handle('veloce:get-profile', () => loadProfile())
ipcMain.handle('veloce:save-profile', (_e, patch) => saveProfile(patch || {}))
ipcMain.handle('veloce:toggle-fullscreen', () => {
  if (!mainWindow) return false
  const next = !mainWindow.isFullScreen()
  mainWindow.setFullScreen(next)
  return next
})
ipcMain.handle('veloce:set-title', (_e, text) => {
  if (mainWindow && typeof text === 'string') mainWindow.setTitle(text.slice(0, 120))
})
ipcMain.handle('veloce:check-updates', async () => {
  if (!autoUpdater || !app.isPackaged) {
    return { state: 'dev', version: app.getVersion(), message: 'Packaged build required for auto-updates' }
  }
  try {
    const res = await autoUpdater.checkForUpdates()
    return { state: 'checked', version: res?.updateInfo?.version || app.getVersion() }
  } catch (err) {
    return { state: 'error', message: err?.message || 'Unable to reach update server' }
  }
})
ipcMain.handle('veloce:install-update', () => {
  if (autoUpdater && app.isPackaged) autoUpdater.quitAndInstall(false, true)
})
ipcMain.handle('veloce:export-file', async (_e, { defaultName, content, filters }) => {
  if (!mainWindow) return { ok: false }
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'veloce-export.json',
    filters: filters || [{ name: 'JSON', extensions: ['json'] }]
  })
  if (canceled || !filePath) return { ok: false }
  fs.writeFileSync(filePath, content, 'utf8')
  return { ok: true, filePath }
})
ipcMain.handle('veloce:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url)
})
ipcMain.handle('veloce:quit', () => app.quit())

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close()
    staticServer = null
  }
  if (process.platform !== 'darwin') app.quit()
})
