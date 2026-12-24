import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ANDROID_DIR = path.resolve(HERE, '..')
const ROOT_DIST = path.resolve(ANDROID_DIR, '..', 'dist')
const FORZA_DIR = path.resolve(ANDROID_DIR, '..', 'tauri-app', 'forza-suite')
const WWW_DIR = path.join(ANDROID_DIR, 'www')

if (!fs.existsSync(ROOT_DIST)) {
  throw new Error(`Missing root build at ${ROOT_DIST}. Run "npm run build" in repo root first.`)
}

fs.rmSync(WWW_DIR, { recursive: true, force: true })
fs.cpSync(ROOT_DIST, WWW_DIR, { recursive: true })

for (const asset of [
  'forza-features.js',
  'forza-features.css',
  'audio-engine.js',
  'cars-pack.js',
  'physics-fx.js',
  'horizon-suite.js'
]) {
  fs.copyFileSync(path.join(FORZA_DIR, asset), path.join(WWW_DIR, asset))
}

const indexPath = path.join(WWW_DIR, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')
if (!html.includes('forza-features.css')) {
  html = html.replace('</head>', '  <link rel="stylesheet" href="./forza-features.css">\n</head>')
}
if (!html.includes('forza-features.js')) {
  html = html.replace('</body>', '  <script type="module" src="./forza-features.js"></script>\n</body>')
}
fs.writeFileSync(indexPath, html, 'utf8')

console.log(`Prepared VELOCE v5.0 Android web bundle at ${WWW_DIR}.`)
