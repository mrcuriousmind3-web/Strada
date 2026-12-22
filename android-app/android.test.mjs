import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

test('Android Capacitor config and package.json match VELOCE v5.0', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'))
  const cap = JSON.parse(fs.readFileSync(path.join(HERE, 'capacitor.config.json'), 'utf8'))
  assert.equal(pkg.name, 'veloce-android')
  assert.equal(pkg.version, '5.0.0')
  assert.ok(pkg.dependencies['@capacitor/core'])
  assert.ok(pkg.devDependencies['@capacitor/android'])
  assert.ok(pkg.devDependencies['@capacitor/cli'])
  assert.equal(cap.appId, 'com.veloce.racing')
  assert.equal(cap.appName, 'VELOCE')
  assert.equal(cap.webDir, 'www')
  assert.equal(cap.server.androidScheme, 'https')
})

test('Linux build targets AppImage and DEB in desktop/package.json', () => {
  const dPkg = JSON.parse(fs.readFileSync(path.resolve(HERE, '..', 'desktop', 'package.json'), 'utf8'))
  assert.equal(dPkg.version, '5.0.0')
  const linuxTargets = dPkg.build.linux.target.map(t => t.target)
  assert.ok(linuxTargets.includes('AppImage'), 'Linux builds AppImage')
  assert.ok(linuxTargets.includes('deb'), 'Linux builds DEB')
  assert.equal(dPkg.build.linux.category, 'Game')
})

test('Android prepare-app script exists and root index.html stays untouched', () => {
  assert.ok(fs.existsSync(path.join(HERE, 'scripts', 'prepare-app.mjs')))
  const rootHtml = fs.readFileSync(path.resolve(HERE, '..', 'index.html'), 'utf8')
  assert.ok(!rootHtml.includes('forza-features'), 'Vercel trial index.html stays untouched')
})
