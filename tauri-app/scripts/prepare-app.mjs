import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TAURI_DIR = path.resolve(HERE, '..')
const ROOT_DIST = path.resolve(TAURI_DIR, '..', 'dist')
const FORZA_DIR = path.join(TAURI_DIR, 'forza-suite')
const APP_DIR = path.join(TAURI_DIR, 'app')

if (!fs.existsSync(ROOT_DIST)) {
  throw new Error(`Missing root build at ${ROOT_DIST}. Run "npm run build" in repo root first.`)
}

fs.rmSync(APP_DIR, { recursive: true, force: true })
fs.cpSync(ROOT_DIST, APP_DIR, { recursive: true })

for (const asset of [
  'forza-features.js',
  'forza-features.css',
  'audio-engine.js',
  'cars-pack.js',
  'physics-fx.js',
  'horizon-suite.js'
]) {
  fs.copyFileSync(path.join(FORZA_DIR, asset), path.join(APP_DIR, asset))
}

fs.copyFileSync(path.join(TAURI_DIR, 'tauri-bridge.js'), path.join(APP_DIR, 'tauri-bridge.js'))

const indexPath = path.join(APP_DIR, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')

// Inject tauri-bridge.js in <head> BEFORE the Three.js module bundle so DPI governor & IPC bridge are active immediately
if (!html.includes('tauri-bridge.js')) {
  const modMatch = html.match(/<script\s+type="module"[^>]*>/i)
  if (modMatch && modMatch.index != null) {
    html = html.slice(0, modMatch.index) +
      '<script src="./tauri-bridge.js"></script>\n  ' +
      html.slice(modMatch.index)
  } else {
    html = html.replace('</head>', '  <script src="./tauri-bridge.js"></script>\n</head>')
  }
}

if (!html.includes('forza-features.css')) {
  html = html.replace('</head>', '  <link rel="stylesheet" href="./forza-features.css">\n</head>')
}
if (!html.includes('forza-features.js')) {
  html = html.replace('</body>', '  <script type="module" src="./forza-features.js"></script>\n</body>')
}
fs.writeFileSync(indexPath, html, 'utf8')

// Guard: verify bridge executes strictly before app module script
const bridgeIdx = html.indexOf('tauri-bridge.js')
const moduleIdx = html.search(/<script\s+type="module"[^>]*src="\.\/assets\//i)
if (bridgeIdx === -1 || (moduleIdx !== -1 && bridgeIdx > moduleIdx)) {
  throw new Error('tauri-bridge.js must be injected in <head> before the module bundle.')
}

for (const required of [
  'index.html',
  'tauri-bridge.js',
  'forza-features.js',
  'forza-features.css',
  'models/0.car',
  'models/cars/9.car',
  'models/cars/10.car',
  'models/cars/11.car'
]) {
  const full = path.join(APP_DIR, required)
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required bundled asset: ${full}`)
  }
}

console.log(`Prepared VELOCE v5.1.0 Tauri v2 app bundle at ${APP_DIR}.`)
