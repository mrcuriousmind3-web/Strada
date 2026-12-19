// Extended Veloce car catalog. Indices 0, 1, 2 preserve original Strada specs
// and physics exactly so every simulation invariant stays faithful.
// Indices 3..8 introduce tuned Forza-class builds backed by the 3 high-detail
// car meshes (modelId 0|1|2) plus distinct procedural 3D aero kits & nitro specs.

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
    drivetrain: 'AWD', modelId: 0, pi: 862, cls: 'S1', aeroKit: 'none',
    power: 518, weight: 1510, speed: 305, grip: 1.08, edge: 0.994, tint: 0,
    turboPower: 1.38, turboCap: 100, turboDrain: 24, turboRecharge: 1.0, turboTopBonus: 40,
    defaultDesign: [0, 0, 0], pitchScale: 1.0,
    tagline: 'Balanced grand tourer with twin-turbo torque and active wing.'
  },
  {
    name: 'Falco R', brand: 'Verona', year: '2026', type: 'Naturally aspirated V10',
    drivetrain: 'RWD', modelId: 1, pi: 942, cls: 'S2', aeroKit: 'none',
    power: 702, weight: 1430, speed: 335, grip: 1.16, edge: 1.04, tint: 1,
    turboPower: 1.44, turboCap: 100, turboDrain: 25, turboRecharge: 1.05, turboTopBonus: 45,
    defaultDesign: [0, 0, 0], pitchScale: 1.12,
    tagline: 'Screaming V10 weapon honed for blistering apex speeds.'
  },
  {
    name: 'Strale 82', brand: 'Verona', year: '1982', type: 'Turbocharged V6',
    drivetrain: 'RWD', modelId: 2, pi: 785, cls: 'A', aeroKit: 'none',
    power: 362, weight: 1150, speed: 278, grip: 0.98, edge: 0.955, tint: 3,
    turboPower: 1.48, turboCap: 100, turboDrain: 22, turboRecharge: 1.25, turboTopBonus: 42,
    defaultDesign: [0, 0, 0], pitchScale: 0.88,
    tagline: 'Featherweight retro legend that loves long smoky slides.'
  },
  {
    name: 'Corsa GT3 RS', brand: 'Verona', year: '2026', type: 'Track flat six · Twin-turbo',
    drivetrain: 'RWD', modelId: 0, pi: 968, cls: 'S2', aeroKit: 'gt',
    power: 690, weight: 1365, speed: 338, grip: 1.24, edge: 0.994, tint: 4,
    turboPower: 1.48, turboCap: 110, turboDrain: 24, turboRecharge: 1.18, turboTopBonus: 48,
    defaultDesign: [2, 1, 3], pitchScale: 1.06,
    tagline: 'Swan-neck GT wing, splitter, and razor-sharp track suspension.'
  },
  {
    name: 'Falco Hyper X', brand: 'Verona', year: '2027', type: 'Hybrid Twin-turbo V10',
    drivetrain: 'AWD', modelId: 1, pi: 998, cls: 'X', aeroKit: 'hyper',
    power: 980, weight: 1380, speed: 382, grip: 1.32, edge: 1.04, tint: 6,
    turboPower: 1.62, turboCap: 125, turboDrain: 26, turboRecharge: 1.2, turboTopBonus: 58,
    defaultDesign: [1, 2, 2], pitchScale: 1.19,
    tagline: 'Flagship hypercar with brutal AWD launch and plasma nitro.'
  },
  {
    name: 'Strale Stratos', brand: 'Verona', year: '1986', type: 'Group B Rally Twin-turbo V6',
    drivetrain: 'AWD', modelId: 2, pi: 848, cls: 'S1', aeroKit: 'rally',
    power: 540, weight: 1120, speed: 298, grip: 1.19, edge: 0.955, tint: 2,
    turboPower: 1.54, turboCap: 110, turboDrain: 22, turboRecharge: 1.32, turboTopBonus: 44,
    defaultDesign: [3, 0, 2], pitchScale: 0.93,
    tagline: 'Homologation rally monster with instant rain grip and fast spool.'
  },
  {
    name: 'Corsa Spyder', brand: 'Verona', year: '2026', type: 'Twin-turbo flat six · Targa',
    drivetrain: 'AWD', modelId: 0, pi: 894, cls: 'S1', aeroKit: 'spyder',
    power: 615, weight: 1475, speed: 322, grip: 1.13, edge: 0.994, tint: 5,
    turboPower: 1.44, turboCap: 105, turboDrain: 23, turboRecharge: 1.12, turboTopBonus: 46,
    defaultDesign: [1, 2, 1], pitchScale: 1.02,
    tagline: 'Grand touring elegance tuned for effortless coastal high-speed cruising.'
  },
  {
    name: 'Falco Corsa Evo', brand: 'Verona', year: '2026', type: 'Supercharged V10 · GT-E',
    drivetrain: 'RWD', modelId: 1, pi: 984, cls: 'S2', aeroKit: 'endurance',
    power: 845, weight: 1320, speed: 365, grip: 1.29, edge: 1.04, tint: 1,
    turboPower: 1.55, turboCap: 115, turboDrain: 24, turboRecharge: 1.2, turboTopBonus: 52,
    defaultDesign: [3, 0, 3], pitchScale: 1.15,
    tagline: 'Endurance-spec aero giant built to devour mountain hairpins.'
  },
  {
    name: 'Strale Drift 84', brand: 'Verona', year: '1984', type: 'High-angle Twin-turbo V6',
    drivetrain: 'RWD', modelId: 2, pi: 799, cls: 'A', aeroKit: 'drift',
    power: 485, weight: 1090, speed: 292, grip: 0.94, edge: 0.955, tint: 7,
    turboPower: 1.58, turboCap: 120, turboDrain: 20, turboRecharge: 1.6, turboTopBonus: 48,
    defaultDesign: [2, 1, 1], pitchScale: 0.85,
    tagline: 'Wide-angle drift build that fills the boost tank every corner.'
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
  // 3: Corsa GT3 RS
  { wb: 2.54, radius: 0.352, front: 0.412, height: 0.435, inertia: 1.48, drive: 0,
    nose: 2.24, tail: 2.274, redline: 8600, gears: [78, 122, 172, 221, 268, 308, 355],
    corner: 13.4, aero: 0.000245, delivery: 0.062, spring: 1.24, brakes: 0.625, lock: 0.495, boost: 1.07, shiftTime: 0.088 },
  // 4: Falco Hyper X
  { wb: 2.77, radius: 0.364, front: 0.442, height: 0.392, inertia: 1.56, drive: 0.38,
    nose: 2.305, tail: 2.36, redline: 9200, gears: [94, 146, 200, 254, 306, 352, 405],
    corner: 14.2, aero: 0.00029, delivery: 0.045, spring: 1.28, brakes: 0.635, lock: 0.47, boost: 1.15, shiftTime: 0.068 },
  // 5: Strale Stratos
  { wb: 2.49, radius: 0.334, front: 0.468, height: 0.492, inertia: 1.42, drive: 0.44,
    nose: 2.215, tail: 2.208, redline: 7950, gears: [74, 118, 166, 215, 264, 310],
    corner: 12.6, aero: 0.000148, delivery: 0.09, spring: 1.02, brakes: 0.638, lock: 0.56, boost: 1.08, shiftTime: 0.115 },
  // 6: Corsa Spyder
  { wb: 2.54, radius: 0.352, front: 0.425, height: 0.458, inertia: 1.53, drive: 0.36,
    nose: 2.24, tail: 2.274, redline: 8100, gears: [75, 118, 166, 214, 258, 298, 340],
    corner: 12.0, aero: 0.000168, delivery: 0.082, spring: 1.06, brakes: 0.612, lock: 0.49, boost: 1.03, shiftTime: 0.11 },
  // 7: Falco Corsa Evo
  { wb: 2.77, radius: 0.364, front: 0.435, height: 0.398, inertia: 1.58, drive: 0,
    nose: 2.305, tail: 2.36, redline: 9050, gears: [90, 138, 189, 240, 290, 336, 384],
    corner: 13.9, aero: 0.000278, delivery: 0.055, spring: 1.26, brakes: 0.642, lock: 0.468, boost: 1.12, shiftTime: 0.075 },
  // 8: Strale Drift 84
  { wb: 2.49, radius: 0.334, front: 0.49, height: 0.502, inertia: 1.39, drive: 0,
    nose: 2.215, tail: 2.208, redline: 8000, gears: [78, 126, 178, 232, 286, 316],
    corner: 10.6, aero: 0.000112, delivery: 0.095, spring: 0.96, brakes: 0.652, lock: 0.64, boost: 1.06, shiftTime: 0.12 }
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
