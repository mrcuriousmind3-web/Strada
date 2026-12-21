// Selectable Veloce Festival Maps built over the continuous 24 km Strada world.
// Each map defines start/end distance, atmosphere, weather, AI grid style,
// medal times, and rewards.

export const MAPS = [
  {
    id: 'passo-sera',
    name: 'Passo Sera',
    subtitle: 'Grand Tour',
    region: 'Lago di Sera → Punta Stella',
    start: 0,
    end: 24000,
    sky: 0,      // Journey
    weather: 0,  // Changing
    difficultyLabel: 'All-round',
    accent: '#ff4d6d',
    badge: '24 KM',
    plate: '/plates/2.webp',
    description: 'The full alpine-to-coast descent: viaducts, waterfalls, villages, mountain observatory, and sunset lighthouse finish.',
    medals: [520, 620, 740], // Gold, Silver, Bronze (seconds)
    xpReward: 4000,
    crReward: 25000
  },
  {
    id: 'lago-sprint',
    name: 'Lago Sprint',
    subtitle: 'Alpine Circuit',
    region: 'Lago di Sera → Bosco Verde',
    start: 0,
    end: 4000,
    sky: 1,      // Afternoon
    weather: 3,  // Dry
    difficultyLabel: 'Fast',
    accent: '#00d2ff',
    badge: '4 KM',
    plate: '/plates/1.webp',
    description: 'Blistering dry sprint along the alpine lake, sweeping viaducts, and past the island fortress.',
    medals: [78, 92, 112],
    xpReward: 1200,
    crReward: 8000
  },
  {
    id: 'bosco-touge',
    name: 'Bosco Touge',
    subtitle: 'Storm Run',
    region: 'Bosco Verde → San Luca',
    start: 4000,
    end: 8000,
    sky: 1,      // Afternoon overcast
    weather: 2,  // Heavy Rain
    difficultyLabel: 'Technical',
    accent: '#34e6a3',
    badge: '4 KM · RAIN',
    plate: '/plates/4.webp',
    description: 'Soaked woodland switchbacks through waterfalls, rock shelters, and spray-filled creeks.',
    medals: [86, 102, 124],
    xpReward: 1600,
    crReward: 11000
  },
  {
    id: 'san-luca',
    name: 'San Luca Blitz',
    subtitle: 'Village Rush',
    region: 'San Luca → Val di Rocca',
    start: 8000,
    end: 12000,
    sky: 2,      // Sunset
    weather: 1,  // After rain
    difficultyLabel: 'Balanced',
    accent: '#ff9f1c',
    badge: '4 KM · DUSK',
    plate: '/plates/5.webp',
    description: 'Tight harbour bridges, narrow stone villages, and wet golden tarmac heading up-valley.',
    medals: [84, 98, 120],
    xpReward: 1400,
    crReward: 9500
  },
  {
    id: 'aquile-peak',
    name: 'Aquile Summit',
    subtitle: 'Mountain Pass',
    region: 'Passo delle Aquile → Costa',
    start: 16000,
    end: 20000,
    sky: 2,      // Sunset
    weather: 0,  // Changing
    difficultyLabel: 'Extreme',
    accent: '#a855f7',
    badge: '4 KM · PEAK',
    plate: '/plates/7.webp',
    description: 'Snow-edged crest under cable cars and the alpine observatory with relentless hairpins.',
    medals: [92, 110, 134],
    xpReward: 2000,
    crReward: 14000
  },
  {
    id: 'costa-midnight',
    name: 'Costa Midnight',
    subtitle: 'Night Run',
    region: 'Costa d’Oro → Punta Stella',
    start: 20000,
    end: 24000,
    sky: 3,      // NEW Night lighting!
    weather: 1,  // Damp reflections
    difficultyLabel: 'Night',
    accent: '#4589ff',
    badge: '4 KM · NIGHT',
    plate: '/plates/9.webp',
    description: 'Moonlit clifftop sprint with headlights blazing, sodium tunnels, and neon exhaust flames to the lighthouse.',
    medals: [82, 98, 118],
    xpReward: 2200,
    crReward: 16000
  },
  {
    id: 'test-site',
    name: 'Tachyon Test Site',
    subtitle: 'Proving Grounds',
    region: 'Ramps · Ice Slide · Off-Road · Bank',
    start: 0,
    end: 4800,
    sky: 1,      // Afternoon clear daylight
    weather: 3,  // Dry crisp surface
    difficultyLabel: 'All Tests',
    accent: '#00f5d4',
    badge: '4.8 KM · LAB',
    plate: '/plates/3.webp',
    noDefaultSpawn: true,
    description: 'Dedicated proving grounds with launch & tabletop ramps, wet skidpad, zero-grip ice sheet, split-μ strip, washboard bumps, dirt moguls, slalom, hill climb & high-banked speed bowl.',
    medals: [68, 84, 106],
    xpReward: 2500,
    crReward: 18000
  }
]

export const mapById = id => MAPS.find(m => m.id === id) ?? MAPS[0]
export const mapIndexById = id => Math.max(0, MAPS.findIndex(m => m.id === id))
export const mapLength = m => (m?.end ?? 24000) - (m?.start ?? 0)