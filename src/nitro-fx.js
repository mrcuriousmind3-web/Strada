import * as T from 'three'
import { binary } from './asset.js'

// Real Blender-authored volumetric Nitro exhaust plume FX.
// Loads public/models/fx/nitro.nfx (NFX1 binary built from art/NitroFX.blend)
// and drives 5 layered supersonic plasma meshes + animated Mach shock diamonds
// + flying incandescent exhaust embers + wet-road dynamic bounce lighting.

const NFX_MAGIC = 0x3158464e // 'NFX1' little-endian
let cachedGeoPromise = null

function parseNfx(buf) {
  const header = new Uint32Array(buf, 0, 3)
  if (header[0] !== NFX_MAGIC) throw new Error('Invalid NFX1 magic')
  const nVerts = header[1]
  const nIdx = header[2]
  const raw = new Float32Array(buf, 12, nVerts * 9)
  const idx = new Uint32Array(buf, 12 + nVerts * 9 * 4, nIdx)

  const pos = new Float32Array(nVerts * 3)
  const norm = new Float32Array(nVerts * 3)
  const uv = new Float32Array(nVerts * 2)
  const layer = new Float32Array(nVerts)

  for (let i = 0; i < nVerts; i++) {
    const b = i * 9
    pos[i * 3] = raw[b]
    pos[i * 3 + 1] = raw[b + 1]
    pos[i * 3 + 2] = raw[b + 2]
    norm[i * 3] = raw[b + 3]
    norm[i * 3 + 1] = raw[b + 4]
    norm[i * 3 + 2] = raw[b + 5]
    uv[i * 2] = raw[b + 6]
    uv[i * 2 + 1] = raw[b + 7]
    layer[i] = raw[b + 8]
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.BufferAttribute(norm, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setAttribute('aLayer', new T.BufferAttribute(layer, 1))
  geo.setIndex(new T.BufferAttribute(idx, 1))
  geo.computeBoundingSphere()
  return geo
}

// Lightweight multi-layer placeholder geometry used ONLY until nitro.nfx finishes fetching
// (never blocky solid cones — smooth layered tapered spindles matching NFX1 attributes).
function buildPlaceholderGeo() {
  const pos = [], norm = [], uv = [], layer = [], idx = []
  let off = 0
  const addLayer = (id, len, rBase, rMid, ny, ns, pinchAmt) => {
    for (let r = 0; r < ny; r++) {
      const v = r / (ny - 1)
      const z = v * len
      const env = Math.sin(Math.min(1, Math.pow(v, 0.56)) * Math.PI)
      const rad = Math.max(0.004, (rBase * (1 - v) + rMid * env) * (1 + pinchAmt * Math.cos(v * Math.PI * 6)))
      for (let i = 0; i < ns; i++) {
        const u = i / ns
        const a = u * Math.PI * 2
        const ca = Math.cos(a), sa = Math.sin(a)
        pos.push(rad * ca, rad * sa, z)
        norm.push(ca, sa, 0.15)
        uv.push(u, v)
        layer.push(id)
      }
    }
    for (let r = 0; r < ny - 1; r++) {
      const a = off + r * ns, b = off + (r + 1) * ns
      for (let i = 0; i < ns; i++) {
        const j = (i + 1) % ns
        idx.push(a + i, a + j, b + j, a + i, b + j, b + i)
      }
    }
    off += ny * ns
  }
  addLayer(0, 1.12, 0.032, 0.045, 16, 16, 0.2)
  addLayer(1, 1.65, 0.046, 0.095, 18, 20, 0.1)
  addLayer(2, 2.15, 0.056, 0.155, 14, 18, 0.06)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aLayer', new T.Float32BufferAttribute(layer, 1))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  return geo
}

export function loadNitroGeometry() {
  if (!cachedGeoPromise) {
    cachedGeoPromise = binary('./models/fx/nitro.nfx')
      .then(res => {
        if (!res.ok) throw new Error('nitro.nfx unavailable')
        return res.arrayBuffer()
      })
      .then(parseNfx)
      .catch(err => {
        console.warn('Nitro FX fallback:', err?.message)
        return null
      })
  }
  return cachedGeoPromise
}

const flameVert = /*glsl*/`
  attribute float aLayer;
  uniform float uTime;
  uniform float uPower;
  uniform float uBurst;
  uniform float uSeed;
  varying vec2 vUv;
  varying float vLayer;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vLayer = aLayer;
    vec3 p = position;
    float axial = clamp(uv.y, 0.0, 1.0);
    // Keep exhaust lip firmly anchored, flutter plume organically downstream
    if (aLayer < 3.5) {
      float flutterAmp = (0.018 + 0.042 * uPower + 0.025 * uBurst) * axial * axial;
      float t = uTime * 36.0 + uSeed * 17.3;
      float waveX = sin(axial * 12.0 - t + aLayer * 1.4) + 0.45 * cos(axial * 23.0 - t * 1.6);
      float waveY = cos(axial * 10.5 - t * 1.15 + uSeed * 7.1) + 0.4 * sin(axial * 19.0 - t * 1.45);
      p.x += waveX * flutterAmp;
      p.y += waveY * flutterAmp * 0.85;
      // Subtle supersonic breathing stretch
      float stretch = 0.25 + 0.95 * uPower + 0.35 * uBurst;
      float pulse = 1.0 + 0.09 * sin(t * 2.1 + uSeed * 9.0) + 0.05 * cos(t * 3.7);
      p.z *= stretch * pulse;
      float widthBoost = 0.68 + 0.48 * uPower + 0.36 * uBurst;
      if (aLayer > 1.5 && aLayer < 2.5) widthBoost *= 1.08;
      p.xy *= widthBoost * (1.0 + 0.08 * sin(uv.x * 18.8495 - t * 0.9));
    } else {
      // Afterburner collar anchored inside tailpipe rim
      float cs = 0.85 + 0.35 * (uPower + uBurst * 0.5);
      p.xy *= cs;
    }
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const flameFrag = /*glsl*/`
  uniform float uTime;
  uniform float uPower;
  uniform float uBurst;
  uniform float uSeed;
  varying vec2 vUv;
  varying float vLayer;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.07 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float v = clamp(vUv.y, 0.0, 1.0);
    float power = clamp(max(uPower, uBurst * 0.85), 0.0, 1.35);
    if (power < 0.02) discard;

    // Seamless wrapped circumferential coordinate for scrolling jet plasma
    float ang = vUv.x * 6.2831853;
    vec2 flowUv = vec2(cos(ang) * 1.45 + uSeed * 3.1, sin(ang) * 1.45 + v * 5.2 - uTime * 24.0);
    float turb = fbm(flowUv);
    float fine = fbm(flowUv * 2.35 - vec2(0.0, uTime * 19.0));
    float plasma = mix(turb, fine, 0.42);

    // View-angle Fresnel softness — eliminates EVERY hard polygon/cone silhouette edge
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
    float softEdge = pow(clamp(ndv, 0.0, 1.0), 1.35);
    float innerSoft = pow(clamp(ndv, 0.0, 1.0), 0.72);

    // Afterfire orange/amber blend on lift-off & shift crackle pops
    float popMix = smoothstep(0.18, 0.82, uBurst * (1.0 - uPower * 0.68));

    // Forza-inspired Nitro palette: incandescent white-blue -> electric cyan -> deep indigo/violet
    vec3 colWhite   = vec3(0.96, 0.99, 1.0);
    vec3 colCyan    = vec3(0.0, 0.84, 1.0);
    vec3 colViolet  = vec3(0.32, 0.14, 1.0);
    vec3 colFireHot = vec3(1.0, 0.86, 0.45);
    vec3 colFireMid = vec3(1.0, 0.34, 0.05);

    vec3 col = colCyan;
    float alpha = 0.0;

    if (vLayer < 0.5) {
      // Layer 0: Inner supersonic Mach core
      float tailFade = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.45, 0.98, v + (plasma - 0.5) * 0.25));
      float coreHeat = mix(1.0, 0.55 + 0.45 * plasma, v);
      vec3 nitroCore = mix(colCyan, colWhite, clamp(1.18 - v * 0.85, 0.0, 1.0));
      vec3 fireCore = mix(colFireMid, colFireHot, clamp(1.12 - v * 0.9, 0.0, 1.0));
      col = mix(nitroCore, fireCore, popMix) * (1.65 * coreHeat + 0.55 * plasma);
      alpha = tailFade * innerSoft * 0.95;
    } else if (vLayer < 1.5) {
      // Layer 1: Fluted helical plasma plume (dissolves smoothly into wisps at tail)
      float dissolve = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.22, 0.96, v - (plasma - 0.45) * 0.46));
      float streaks = 0.62 + 0.78 * smoothstep(0.24, 0.82, plasma);
      vec3 nitroPlume = mix(colCyan, colViolet, smoothstep(0.18, 0.92, v));
      vec3 firePlume = mix(colFireHot, colFireMid, smoothstep(0.12, 0.86, v));
      col = mix(nitroPlume, firePlume, popMix) * (1.15 * streaks + 0.35 * (1.0 - v));
      alpha = dissolve * softEdge * (0.48 + 0.42 * streaks);
    } else if (vLayer < 2.5) {
      // Layer 2: Wide wispy outer ionized halo
      float billow = smoothstep(0.02, 0.14, v) * (1.0 - smoothstep(0.16, 0.98, v - (plasma - 0.5) * 0.52));
      float edgeGlow = pow(clamp(ndv, 0.0, 1.0), 1.9);
      vec3 nitroHalo = mix(colCyan * 0.75, colViolet * 1.15, smoothstep(0.08, 0.85, v));
      vec3 fireHalo = colFireMid * 0.85;
      col = mix(nitroHalo, fireHalo, popMix) * (0.55 + 0.75 * plasma);
      alpha = billow * edgeGlow * (0.18 + 0.24 * plasma);
    } else if (vLayer < 3.5) {
      // Layer 3: Pulsing supersonic Mach shock diamonds
      float pulse = 0.72 + 0.45 * sin(uTime * 54.0 - v * 19.0 + uSeed * 11.0);
      vec3 dCol = mix(vec3(0.88, 0.99, 1.0), colFireHot, popMix * 0.8);
      col = dCol * (2.1 * pulse);
      alpha = innerSoft * 0.88 * (1.0 - popMix * 0.35) * (1.0 - v * 0.32);
    } else {
      // Layer 4: Afterburner exhaust rim glow collar
      vec3 cCol = mix(colCyan * 1.4 + colWhite * 0.5, colFireHot * 1.6, popMix);
      col = cCol * (1.1 + 0.35 * sin(uTime * 48.0 + uSeed * 5.0));
      alpha = (0.55 + 0.45 * innerSoft) * 0.85;
    }

    alpha *= clamp(power, 0.0, 1.0);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`

function makeSparkTexture() {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  if (!g) return null
  const grad = g.createRadialGradient(16, 16, 1, 16, 16, 16)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.35, 'rgba(210, 245, 255, 0.9)')
  grad.addColorStop(0.7, 'rgba(0, 217, 255, 0.35)')
  grad.addColorStop(1, 'rgba(0, 217, 255, 0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 32, 32)
  const tex = new T.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

function makeSparkSystem(offsets) {
  const perPipe = 11
  const total = Math.max(12, offsets.length * perPipe)
  const positions = new Float32Array(total * 3)
  const colors = new Float32Array(total * 3)
  const life = new Float32Array(total)
  const maxLife = new Float32Array(total)
  const vel = new Float32Array(total * 3)
  const origin = new Uint8Array(total)

  for (let i = 0; i < total; i++) {
    origin[i] = i % offsets.length
    life[i] = -1
    maxLife[i] = 0.16 + Math.random() * 0.22
    positions[i * 3 + 1] = -999
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))

  const sparkTex = makeSparkTexture()
  const mat = new T.PointsMaterial({
    size: 0.15,
    map: sparkTex || undefined,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: T.AdditiveBlending,
    depthWrite: false
  })

  const pts = new T.Points(geo, mat)
  pts.name = 'NitroSparks'
  pts.frustumCulled = false

  let lastT = 0
  return {
    points: pts,
    update(power, burst, time) {
      const dt = Math.min(0.06, Math.max(0.004, lastT ? time - lastT : 0.016))
      lastT = time
      const active = Math.max(power, burst * 0.95) > 0.06
      let any = false
      const popMix = burst > 0.22 && power < 0.35

      for (let i = 0; i < total; i++) {
        let l = life[i]
        if (l < 0) {
          if (active && Math.random() < (0.35 + burst * 0.55) * dt * 28) {
            const [ox, oy, oz] = offsets[origin[i]]
            positions[i * 3] = ox + (Math.random() - 0.5) * 0.06
            positions[i * 3 + 1] = oy + (Math.random() - 0.5) * 0.05
            positions[i * 3 + 2] = oz + 0.04
            const spd = 7.5 + Math.random() * 9.5 + burst * 5.0
            vel[i * 3] = (Math.random() - 0.5) * (1.2 + burst * 1.4)
            vel[i * 3 + 1] = (Math.random() - 0.35) * 0.9
            vel[i * 3 + 2] = spd
            maxLife[i] = 0.14 + Math.random() * 0.20
            life[i] = maxLife[i]
            l = life[i]
          } else continue
        }

        l -= dt
        life[i] = l
        if (l <= 0) {
          positions[i * 3 + 1] = -999
          life[i] = -1
          continue
        }
        any = true
        const k = l / maxLife[i]
        positions[i * 3] += vel[i * 3] * dt
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt
        vel[i * 3 + 1] -= 1.6 * dt
        vel[i * 3 + 2] *= 1 - 1.5 * dt

        // Hot incandescent core fading from white -> electric cyan or blazing orange
        if (popMix) {
          colors[i * 3] = 1.0 * k
          colors[i * 3 + 1] = (0.45 + 0.5 * k) * k
          colors[i * 3 + 2] = 0.14 * k * k
        } else {
          colors[i * 3] = (0.25 + 0.75 * k * k) * k
          colors[i * 3 + 1] = (0.72 + 0.28 * k) * k
          colors[i * 3 + 2] = 1.0 * k
        }
      }

      pts.visible = any || active
      if (any) {
        geo.attributes.position.needsUpdate = true
        geo.attributes.color.needsUpdate = true
      }
    }
  }
}

export function createNitroRig(offsets, layer = 2) {
  const group = new T.Group()
  group.name = 'NitroFlames'

  const baseGeo = buildPlaceholderGeo()
  const jets = offsets.map(([x, y, z], i) => {
    const mat = new T.ShaderMaterial({
      vertexShader: flameVert,
      fragmentShader: flameFrag,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uBurst: { value: 0 },
        uSeed: { value: i * 1.73 + 0.37 }
      }
    })
    const mesh = new T.Mesh(baseGeo, mat)
    mesh.position.set(x, y, z)
    mesh.frustumCulled = false
    mesh.renderOrder = 25
    mesh.layers.set(layer)
    group.add(mesh)
    return { mesh, mat }
  })

  // Upgrade seamlessly to the real Blender-exported nitro.nfx mesh as soon as loaded
  loadNitroGeometry().then(realGeo => {
    if (!realGeo) return
    for (const j of jets) j.mesh.geometry = realGeo
  })

  // Incandescent exhaust ember/spark particle trail
  const sparks = makeSparkSystem(offsets)
  sparks.points.layers.set(layer)
  sparks.points.renderOrder = 26
  group.add(sparks.points)

  // Soft ground plasma bounce light sheet (reflects vividly off wet asphalt!)
  const poolGeo = new T.PlaneGeometry(2.6, 4.4)
  poolGeo.rotateX(-Math.PI * 0.5)
  const poolMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uPower: { value: 0 },
      uBurst: { value: 0 },
      uTime: { value: 0 }
    },
    vertexShader: /*glsl*/`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /*glsl*/`
      uniform float uPower, uBurst, uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.28)) * vec2(2.1, 1.8);
        float d = length(p);
        float fall = exp(-d * d * 3.8) * smoothstep(1.0, 0.15, d);
        float flick = 0.85 + 0.18 * sin(uTime * 72.0) + 0.09 * cos(uTime * 117.0);
        float pop = smoothstep(0.2, 0.8, uBurst * (1.0 - uPower * 0.65));
        vec3 col = mix(vec3(0.0, 0.72, 1.0), vec3(1.0, 0.36, 0.06), pop);
        float a = fall * clamp(max(uPower, uBurst * 0.72), 0.0, 1.0) * 0.36 * flick;
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
      }
    `
  })
  const pool = new T.Mesh(poolGeo, poolMat)
  pool.name = 'NitroGroundGlow'
  pool.position.set(0, 0.035, (offsets[0]?.[2] ?? 2.24) + 1.05)
  pool.layers.set(layer)
  pool.renderOrder = 22
  group.add(pool)

  // Dynamic wet-road reflection bounce light (electric cyan / amber pop)
  const glow = new T.PointLight(0x00d9ff, 0, 12, 1.65)
  glow.position.set(0, 0.38, (offsets[0]?.[2] ?? 2.24) + 0.65)
  glow.layers.set(layer)
  group.add(glow)

  group.visible = false
  return {
    group,
    update(level = 0, burst = 0, time = 0) {
      const power = Math.max(level, burst * 0.72)
      sparks.update(level, burst, time)
      if (power < 0.025 && !sparks.points.visible) {
        group.visible = false
        glow.intensity = 0
        return
      }
      group.visible = true
      const pop = burst > 0.25 && level < 0.35
      for (const j of jets) {
        j.mesh.visible = power >= 0.025
        j.mat.uniforms.uTime.value = time
        j.mat.uniforms.uPower.value = level
        j.mat.uniforms.uBurst.value = burst
      }
      pool.visible = power >= 0.025
      poolMat.uniforms.uTime.value = time
      poolMat.uniforms.uPower.value = level
      poolMat.uniforms.uBurst.value = burst
      const flicker = 0.85 + 0.22 * Math.sin(time * 92) + 0.12 * Math.sin(time * 149)
      glow.color.setHex(pop ? 0xff6b1a : 0x00d9ff)
      glow.intensity = power * 9.5 * flicker
    }
  }
}