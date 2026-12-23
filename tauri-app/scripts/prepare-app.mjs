import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TAURI_DIR = path.resolve(HERE, '..')
const ROOT_DIST = path.resolve(TAURI_DIR, '..', 'dist')
const DESKTOP_DIR = path.resolve(TAURI_DIR, '..', 'desktop')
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
  fs.copyFileSync(path.join(DESKTOP_DIR, asset), path.join(APP_DIR, asset))
}

fs.copyFileSync(path.join(TAURI_DIR, 'tauri-bridge.js'), path.join(APP_DIR, 'tauri-bridge.js'))

const indexPath = path.join(APP_DIR, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')
if (!html.includes('forza-features.css')) {
  html = html.replace('</head>', '  <link rel="stylesheet" href="./forza-features.css">\n</head>')
}
if (!html.includes('tauri-bridge.js')) {
  html = html.replace('</body>', '  <script src="./tauri-bridge.js"></script>\n</body>')
}
if (!html.includes('forza-features.js')) {
  html = html.replace('</body>', '  <script type="module" src="./forza-features.js"></script>\n</body>')
}
fs.writeFileSync(indexPath, html, 'utf8')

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

console.log(`Prepared VELOCE v5.0.0 Tauri v2 app bundle at ${APP_DIR}.`)
