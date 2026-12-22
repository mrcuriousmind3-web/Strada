import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP_DIR = path.resolve(HERE, '..')
const ROOT_DIST = path.resolve(DESKTOP_DIR, '..', 'dist')
const APP_DIR = path.join(DESKTOP_DIR, 'app')

if (!fs.existsSync(ROOT_DIST)) {
  throw new Error(`Missing root build at ${ROOT_DIST}. Run "npm run build" in repo root first.`)
}

fs.rmSync(APP_DIR, { recursive: true, force: true })
fs.cpSync(ROOT_DIST, APP_DIR, { recursive: true })

fs.copyFileSync(path.join(DESKTOP_DIR, 'forza-features.js'), path.join(APP_DIR, 'forza-features.js'))
fs.copyFileSync(path.join(DESKTOP_DIR, 'forza-features.css'), path.join(APP_DIR, 'forza-features.css'))

const indexPath = path.join(APP_DIR, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')
if (!html.includes('forza-features.css')) {
  html = html.replace('</head>', '  <link rel="stylesheet" href="./forza-features.css">\n</head>')
}
if (!html.includes('forza-features.js')) {
  html = html.replace('</body>', '  <script type="module" src="./forza-features.js"></script>\n</body>')
}
fs.writeFileSync(indexPath, html, 'utf8')

console.log(`Prepared Electron app bundle at ${APP_DIR} with Forza desktop features injected.`)
