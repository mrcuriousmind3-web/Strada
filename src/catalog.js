// Extended Veloce 8-car catalog. Indices 0, 1, 2 use original Verona models
// (art/Verona.blend -> public/models/{0,1,2}.car). Indices 3..7 are 5 brand-new
// custom 3D cars built in Blender (art/veloce_cars.py -> art/cars/*.blend +
// art/VeloceFleet.blend -> public/models/cars/{3..7}{,-lite}.car).

export const PI_CLASSES = {
  X:  { label: 'X',  color: '#34e6a3', bg: 'rgba(52,230,163,.16)' },
  S2: { label: 'S2', color: '#4589ff', bg: 'rgba(69,137,255,.18)' },
  S1: { label: 'S1', color: '#a855f7', bg: 'rgba(168,85,247,.18)' },
  A:  { label: 'A',  color: '#ff4d6d', bg: 'rgba(255,77,109,.18)' },
  B:  { label: 'B',  color: '#ff9f1c', bg: 'rgba(255,159,28,.18)' }
}

export const extendedLineup = [
  {
    name: 'Corsa 6S', brand: 'Verona', year: '2025', type: 'Twin-turbo flat six',
    drivetrain: 'AWD', modelId: 0, customMesh: false,
    meshPath: './models/0', blendPath: 'art/Verona.blend',
    pi: 862, cls: 'S1', aeroKit: 'none',
    exhaustOffsets: [[-0.36, 0.31, 2.24], [0.36, 0.31, 2.24]],
    power: 518, weight: 1510, speed: 305, grip: 1.08, edge: 0.994, tint: 0,
    turboPower: 1.38, turboCap: 100, turboDrain: 24, turboRecharge: 1.0, turboTopBonus: 40,
    defaultDesign: [0, 0, 0], pitchScale: 1.0,
    tagline: 'Balanced grand tourer with twin-turbo torque and active wing.'
  },
  {
    name: 'Falco R', brand: 'Verona', year: '2026', type: 'Naturally aspirated V10',
    drivetrain: 'RWD', modelId: 1, customMesh: false,
    meshPath: './models/1', blendPath: 'art/Verona.blend',
    pi: 942, cls: 'S2', aeroKit: 'none',
    exhaustOffsets: [[-0.24, 0.34, 2.34], [0.24, 0.34, 2.34]],
    power: 702, weight: 1430, speed: 335, grip: 1.16, edge: 1.04, tint: 1,
    turboPower: 1.44, turboCap: 100, turboDrain: 25, turboRecharge: 1.05, turboTopBonus: 45,
    defaultDesign: [0, 0, 0], pitchScale: 1.12,
    tagline: 'Screaming V10 weapon honed for blistering apex speeds.'
  },
  {
    name: 'Strale 82', brand: 'Verona', year: '1982', type: 'Turbocharged V6',
    drivetrain: 'RWD', modelId: 2, customMesh: false,
    meshPath: './models/2', blendPath: 'art/Verona.blend',
    pi: 785, cls: 'A', aeroKit: 'none',
    exhaustOffsets: [[-0.48, 0.30, 2.18], [0.48, 0.30, 2.18]],
    power: 362, weight: 1150, speed: 278, grip: 0.98, edge: 0.955, tint: 3,
    turboPower: 1.48, turboCap: 100, turboDrain: 22, turboRecharge: 1.25, turboTopBonus: 42,
    defaultDesign: [0, 0, 0], pitchScale: 0.88,
    tagline: 'Featherweight retro legend that loves long smoky slides.'
  },
  {
    name: 'Apex GT3 RS', brand: 'Veloce', year: '2026', type: 'Widebody flat six · Twin-turbo',
    drivetrain: 'RWD', modelId: 0, customMesh: true,
    meshPath: './models/cars/3', blendPath: 'art/cars/apex-gt3.blend',
    pi: 968, cls: 'S2', aeroKit: 'none',
    exhaustOffsets: [[-0.11, 0.26, 2.34], [0.11, 0.26, 2.34]],
    power: 690, weight: 1365, speed: 338, grip: 1.24, edge: 1.03, tint: 4,
    turboPower: 1.48, turboCap: 110, turboDrain: 24, turboRecharge: 1.18, turboTopBonus: 48,
    defaultDesign: [0, 0, 0], pitchScale: 1.06,
    tagline: 'Custom widebody GT3 coupe with louvered fenders, swan-neck wing, and center titanium exhausts.'
  },
  {
    name: 'Solstice Hyper X', brand: 'Veloce', year: '2027', type: 'LMP Hybrid Twin-turbo V10',
    drivetrain: 'AWD', modelId: 1, customMesh: true,
    meshPath: './models/cars/4', blendPath: 'art/cars/solstice-hyper.blend',
    pi: 998, cls: 'X', aeroKit: 'none',
    exhaustOffsets: [[-0.34, 0.48, 2.42], [-0.18, 0.48, 2.42], [0.18, 0.48, 2.42], [0.34, 0.48, 2.42]],
    power: 980, weight: 1380, speed: 382, grip: 1.32, edge: 1.06, tint: 6,
    turboPower: 1.62, turboCap: 125, turboDrain: 26, turboRecharge: 1.2, turboTopBonus: 58,
    defaultDesign: [0, 0, 0], pitchScale: 1.19,
    tagline: 'Teardrop LMP hypercar with sculpted aero pods, dorsal shark fin, turbofan rims, and quad cannons.'
  },
  {
    name: 'Delta Stratos B', brand: 'Veloce', year: '1986', type: 'Group B Rally Twin-turbo V6',
    drivetrain: 'AWD', modelId: 2, customMesh: true,
    meshPath: './models/cars/5', blendPath: 'art/cars/delta-stratos.blend',
    pi: 848, cls: 'S1', aeroKit: 'none',
    exhaustOffsets: [[-0.46, 0.25, 2.08], [0.46, 0.25, 2.08]],
    power: 540, weight: 1120, speed: 298, grip: 1.19, edge: 0.99, tint: 2,
    turboPower: 1.54, turboCap: 110, turboDrain: 22, turboRecharge: 1.32, turboTopBonus: 44,
    defaultDesign: [0, 0, 0], pitchScale: 0.93,
    tagline: 'Box-fender Group B hatch with 4-lamp rally bar, roof scoop, twin-plane wing, and mud flaps.'
  },
  {
    name: 'Barchetta Spyder', brand: 'Veloce', year: '2026', type: 'Open-top flat six · Twin-turbo',
    drivetrain: 'AWD', modelId: 0, customMesh: true,
    meshPath: './models/cars/6', blendPath: 'art/cars/barchetta-spyder.blend',
    pi: 894, cls: 'S1', aeroKit: 'none',
    exhaustOffsets: [[-0.46, 0.25, 2.28], [0.46, 0.25, 2.28]],
    power: 615, weight: 1475, speed: 322, grip: 1.13, edge: 1.00, tint: 7,
    turboPower: 1.44, turboCap: 105, turboDrain: 23, turboRecharge: 1.12, turboTopBonus: 46,
    defaultDesign: [0, 0, 0], pitchScale: 1.02,
    tagline: 'Roof-less speedster with wrap-around glass, twin headrest humps, visible cockpit, and ducktail.'
  },
  {
    name: 'Kuro Drift 84', brand: 'Veloce', year: '1984', type: 'High-angle Twin-turbo V6',
    drivetrain: 'RWD', modelId: 2, customMesh: true,
    meshPath: './models/cars/7', blendPath: 'art/cars/kuro-drift.blend',
    pi: 799, cls: 'A', aeroKit: 'none',
    exhaustOffsets: [[0.48, 0.24, 2.26]],
    power: 485, weight: 1090, speed: 292, grip: 0.94, edge: 1.00, tint: 5,
    turboPower: 1.58, turboCap: 120, turboDrain: 20, turboRecharge: 1.6, turboTopBonus: 48,
    defaultDesign: [0, 0, 0], pitchScale: 0.85,
    tagline: 'Angular fastback drift icon with pop-up pods, rear louvers, intercooler, and deep-dish rims.'
  },
  {
    name: 'Tachyon Tartarus', brand: 'RAESR', year: '2026', type: 'Direct-Drive Hyper EV · Quad Motor',
    drivetrain: 'AWD', modelId: 1, customMesh: true,
    meshPath: './models/cars/8', blendPath: 'art/cars/raesr-tachyon-tartarus.glb',
    pi: 999, cls: 'X', aeroKit: 'none',
    exhaustOffsets: [[-0.44, 0.36, 2.38], [-0.22, 0.36, 2.38], [0.22, 0.36, 2.38], [0.44, 0.36, 2.38]],
    power: 1250, weight: 1338, speed: 396, grip: 1.44, edge: 1.057, tint: 5,
    turboPower: 1.65, turboCap: 130, turboDrain: 24, turboRecharge: 1.28, turboTopBonus: 62,
    defaultDesign: [0, 2, 3], pitchScale: 1.24,
    tagline: 'Fighter-canopy hyper-EV imported from RAESR Tachyon Tartarus 3D mesh with quad-motor torque vectoring & ground-effect aero.'
  },
  {
    name: 'Skymaster Remastered', brand: 'Berchtold', year: '2026', type: 'Hover-Turbine · Magnetic Lift',
    drivetrain: 'AWD', modelId: 1, customMesh: true, hoverHeight: 0.28,
    meshPath: './models/cars/9', blendPath: 'art/cars/skymaster-remastered.glb',
    pi: 988, cls: 'X', aeroKit: 'none',
    exhaustOffsets: [[-0.42, 0.34, 2.38], [0.42, 0.34, 2.38]],
    power: 940, weight: 1240, speed: 356, grip: 1.46, edge: 1.15, tint: 6,
    turboPower: 1.58, turboCap: 120, turboDrain: 22, turboRecharge: 1.35, turboTopBonus: 54,
    defaultDesign: [0, 1, 2], pitchScale: 1.16,
    tagline: 'Low-hovering magnetic-lift coupe that floats just above the tarmac with razor-sharp cornering.'
  },
  {
    name: 'Devel Sixteen', brand: 'Devel', year: '2014', type: '12.3L Quad-Turbo V16',
    drivetrain: 'RWD', modelId: 1, customMesh: true,
    meshPath: './models/cars/10', blendPath: 'art/cars/devel-sixteen-prototype.glb',
    pi: 995, cls: 'X', aeroKit: 'none',
    exhaustOffsets: [[-0.36, 0.42, 2.46], [0.36, 0.42, 2.46]],
    power: 1650, weight: 1580, speed: 440, grip: 1.04, edge: 1.15, tint: 2,
    turboPower: 1.68, turboCap: 130, turboDrain: 25, turboRecharge: 1.15, turboTopBonus: 70,
    defaultDesign: [0, 0, 1], pitchScale: 0.92,
    tagline: 'Extreme quad-turbo V16 prototype built for blistering straight-line velocity.'
  },
  {
    name: 'Monza Stradale', brand: 'Veloce', year: '2026', type: '4.0L Twin-Turbo V8',
    drivetrain: 'RWD', modelId: 0, customMesh: true,
    meshPath: './models/cars/11', blendPath: 'art/cars/monza-stradale.car',
    pi: 865, cls: 'S1', aeroKit: 'none',
    exhaustOffsets: [[-0.44, 0.30, 2.26], [-0.28, 0.30, 2.26], [0.28, 0.30, 2.26], [0.44, 0.30, 2.26]],
    power: 560, weight: 1390, speed: 314, grip: 1.14, edge: 1.00, tint: 4,
    turboPower: 1.46, turboCap: 105, turboDrain: 23, turboRecharge: 1.14, turboTopBonus: 42,
    defaultDesign: [0, 1, 0], pitchScale: 0.99,
    tagline: 'Clean sculpted twin-turbo V8 coupe with balanced pace and effortless everyday poise.'
  }
]

export const extendedSetup = [
  // 0: Corsa 6S (exact original)
  { wb: 2.54, radius: 0.352, front: 0.421, height: 0.465, inertia: 1.55, drive: 0.34,
    nose: 2.24, tail: 2.274, redline: 7850, gears: [72, 113, 159, 204, 248, 283, 318],
    corner: 11.2, aero: 0.000143, delivery: 0.104, spring: 1, brakes: 0.604, lock: 0.487, boost: 0.994 },
  // 1: Falco R (exact original)
  { wb: 2.77, radius: 0.364, front: 0.438, height: 0.412, inertia: 1.624, drive: 0,
    nose: 2.305, tail: 2.36, redline: 8850, gears: [89, 132, 180, 228, 273, 313, 349],
    corner: 12.4, aero: 0.000196, delivery: 0.068, spring: 1.115, brakes: 0.615, lock: 0.441, boost: 0.969 },
  // 2: Strale 82 (exact original)
  { wb: 2.49, radius: 0.334, front: 0.484, height: 0.528, inertia: 1.47, drive: 0,
    nose: 2.215, tail: 2.208, redline: 7440, gears: [82, 133, 191, 243, 292],
    corner: 10.1, aero: 0.000089, delivery: 0.235, spring: 0.873, brakes: 0.646, lock: 0.524, boost: 0.941 },
  // 3: Apex GT3 RS (matches apex-gt3.blend)
  { wb: 2.54, radius: 0.358, front: 0.412, height: 0.435, inertia: 1.48, drive: 0,
    nose: 2.28, tail: 2.26, redline: 8600, gears: [78, 122, 172, 221, 268, 308, 355],
    corner: 13.4, aero: 0.000245, delivery: 0.062, spring: 1.24, brakes: 0.625, lock: 0.495, boost: 1.07, shiftTime: 0.088 },
  // 4: Solstice Hyper X (matches solstice-hyper.blend)
  { wb: 2.77, radius: 0.372, front: 0.442, height: 0.392, inertia: 1.56, drive: 0.38,
    nose: 2.38, tail: 2.36, redline: 9200, gears: [94, 146, 200, 254, 306, 352, 405],
    corner: 14.2, aero: 0.00029, delivery: 0.045, spring: 1.28, brakes: 0.635, lock: 0.47, boost: 1.15, shiftTime: 0.068 },
  // 5: Delta Stratos B (matches delta-stratos.blend)
  { wb: 2.49, radius: 0.336, front: 0.468, height: 0.492, inertia: 1.42, drive: 0.44,
    nose: 2.08, tail: 2.02, redline: 7950, gears: [74, 118, 166, 215, 264, 310],
    corner: 12.6, aero: 0.000148, delivery: 0.09, spring: 1.02, brakes: 0.638, lock: 0.56, boost: 1.08, shiftTime: 0.115 },
  // 6: Barchetta Spyder (matches barchetta-spyder.blend)
  { wb: 2.54, radius: 0.354, front: 0.425, height: 0.458, inertia: 1.53, drive: 0.36,
    nose: 2.26, tail: 2.22, redline: 8100, gears: [75, 118, 166, 214, 258, 298, 340],
    corner: 12.0, aero: 0.000168, delivery: 0.082, spring: 1.06, brakes: 0.612, lock: 0.49, boost: 1.03, shiftTime: 0.11 },
  // 7: Kuro Drift 84 (matches kuro-drift.blend)
  { wb: 2.49, radius: 0.338, front: 0.49, height: 0.502, inertia: 1.39, drive: 0,
    nose: 2.22, tail: 2.18, redline: 8000, gears: [78, 126, 178, 232, 286, 316],
    corner: 10.6, aero: 0.000112, delivery: 0.095, spring: 0.96, brakes: 0.652, lock: 0.64, boost: 1.06, shiftTime: 0.12 },
  // 8: RAESR Tachyon Tartarus (matches raesr_tachyon_tartarus.glb)
  { wb: 2.928, radius: 0.360, front: 0.445, height: 0.375, inertia: 1.54, drive: 0.42,
    nose: 2.55, tail: 2.41, redline: 9800, gears: [98, 154, 212, 268, 326, 378, 430],
    corner: 16.0, aero: 0.00034, delivery: 0.034, spring: 1.34, brakes: 0.652, lock: 0.53, boost: 1.18, shiftTime: 0.055 },
  // 9: Skymaster Remastered (hoverboard float + great handling + good speed)
  { wb: 2.96, radius: 0.340, front: 0.45, height: 0.36, inertia: 1.38, drive: 0.45,
    nose: 2.54, tail: 2.52, redline: 9400, gears: [92, 142, 194, 246, 298, 346, 392],
    corner: 16.2, aero: 0.00031, delivery: 0.035, spring: 1.28, brakes: 0.655, lock: 0.56, boost: 1.16, shiftTime: 0.055 },
  // 10: 2014 Devel Sixteen Prototype (extreme speed + mid handling)
  { wb: 3.04, radius: 0.368, front: 0.43, height: 0.41, inertia: 1.72, drive: 0,
    nose: 2.61, tail: 2.50, redline: 9000, gears: [108, 172, 238, 304, 368, 424, 480],
    corner: 10.8, aero: 0.00022, delivery: 0.058, spring: 1.12, brakes: 0.608, lock: 0.44, boost: 1.22, shiftTime: 0.072 },
  // 11: Monza Stradale (balanced mid/good S1 grand tourer coupe)
  { wb: 2.68, radius: 0.348, front: 0.428, height: 0.442, inertia: 1.50, drive: 0,
    nose: 2.24, tail: 2.28, redline: 8200, gears: [76, 118, 165, 212, 256, 296, 336],
    corner: 12.2, aero: 0.000175, delivery: 0.078, spring: 1.09, brakes: 0.618, lock: 0.49, boost: 1.04, shiftTime: 0.098 }
]

export const modelIdOf = id => {
  const n = Number(id) || 0
  return extendedLineup[n]?.modelId ?? ((n % 3 + 3) % 3)
}

export const carMeta = id => extendedLineup[id] ?? extendedLineup[0]

// Normalized 0..100 stat ratings for the Forza Horizon garage cards
export function carRatings(id) {
  const c = carMeta(id)
  return {
    speed: Math.min(100, Math.round((c.speed - 240) / 1.5)),
    handling: Math.min(100, Math.round((c.grip - 0.85) / 0.005)),
    accel: Math.min(100, Math.round(((c.power / c.weight) - 0.22) / 0.0052)),
    boost: Math.min(100, Math.round((c.turboPower - 1.25) / 0.004)),
    braking: Math.min(100, Math.round(((extendedSetup[id]?.brakes ?? 0.61) - 0.56) * 900 + 25))
  }
}
