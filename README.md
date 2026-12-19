# VELOCE · Horizon Pass

An upgraded, Forza-inspired edition of [Strada · Passo Sera](https://github.com/Leonxlnx/Strada) by Leon Lin (`@LexnLin`), rebuilt with **Turbo Boost**, **9 playable cars with 3D aero kits**, **6 festival maps (including Midnight Night Run)**, **open up-to-8-player Party Multiplayer**, **dynamic racing line**, **Skill Chains & XP/CR progression**, and **cross-device accessibility**.

MIT licensed — original copyright & notices preserved in [LICENSE](LICENSE), [THREE-LICENSE.txt](THREE-LICENSE.txt), and [QR-LICENSE.txt](QR-LICENSE.txt).

## What’s New in Veloce

- **Turbo / Nitro Boost (`Shift` / Gamepad `B` / Touch `NOS`)** — Surge acceleration, raised top-speed ceiling, 3D glowing twin exhaust flames, blow-off valve audio & turbo spool whine, dynamic FOV warp, and screen-edge vignette. Refills via drifting, near misses, high speed, braking regen, and checkpoints.
- **Expanded Garage (9 Cars · PI Classes `A`–`X`)** — Original *Corsa 6S*, *Falco R*, and *Strale 82* plus 6 tuned builds (*Corsa GT3 RS*, *Falco Hyper X*, *Strale Stratos*, *Corsa Spyder*, *Falco Corsa Evo*, *Strale Drift 84*) with procedural 3D carbon swan-neck GT wings, front splitters, rally roof scoops, light pods, and Forza-style stat bars.
- **6 Festival Maps** — *Passo Sera* (24 km Grand Tour), *Lago Sprint* (4 km Dry), *Bosco Touge* (4 km Heavy Rain), *San Luca Blitz* (4 km Dusk), *Aquile Summit* (4 km Peak), and *Costa Midnight* (4 km **Night Run** with headlamps & moonlight).
- **Open Multiplayer & Party Lobbies (Up to 8 Players)** — Zero account / zero host pass required. Create a party with a 6-character code, shareable `?party=CODE` link, and QR code; browse public lobbies; pick map/mode/weather/lighting; ready up; start synchronized 3-2-1-GO runs; regroup; send quick chat emotes; and see floating 3D driver nametags + boost flames. Powered by WebRTC (PeerJS + public STUN) + `BroadcastChannel` local sync + Vercel `/api/party` directory.
- **Modern Forza-Style HUD & Progression** — Curved arc tachometer, glowing Nitro bar, dynamic 3D braking/racing line ribbon (`L` to toggle), Finish Festival Gantry arch, live Skill Chain multiplier (`Drift`, `Speed`, `Near Miss`, `Nitro Surge`, `Crest Air`), Driver Level, and Credits (`CR`).
- **Accessibility for All Devices** — Dedicated **Access** settings tab with High Contrast mode, Colorblind palettes (Deuteranopia / Tritanopia), Text Scaling (`Standard` / `Large` / `XL`), Reduced Motion toggle, optional Auto-Brake & Steering Assist, Touch Slider/Buttons, Left-Handed Pedals, Control Size, Haptic Vibration, safe-area insets, and full keyboard/gamepad navigation.

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Accelerate / Brake | `W`/`S` or `↑`/`↓` | `RT` / `LT` | Right / Wide Pedals |
| Steer | `A`/`D` or `←`/`→` | Left Stick | Slider or Arrow Buttons |
| **Turbo Boost (NOS)** | **`Shift`** | **`B`** | **`NOS` Button** |
| Handbrake | `Space` | `A` | Handbrake Button |
| **Racing Line Toggle** | **`L`** | — | Settings → Driving |
| Shift Down / Up | `Z` / `X` | `LB` / `RB` | `−` / `+` Paddles |
| Camera / Look | `C` / `Q` `E` `B` | `Y` / Right Stick | Camera / Rear Buttons |
| Recover & Repair | `R` | `X` | Tap Warning Banner |
| Photo Mode / HUD | `P` / `H` | View / — | Pause Menu |
| Audio / Next Track | `M` / `N` | — | Top-Right Sound |
| Pause / Party / Maps | `Esc` | Menu | Top-Right Pause |

## Local Development

```sh
npm ci
npm run dev
npm run build
npm test
```

## Deploy to Vercel

This project includes `vercel.json`, `.vercelignore`, and `api/party.js` (serverless public lobby registry). Import the GitHub repository into Vercel with Framework Preset **Vite** and Output Directory `dist` — zero environment variables required!

## Credits

Built on top of **[Strada · Passo Sera](https://github.com/Leonxlnx/Strada)** by Leon Lin (`@LexnLin`), distributed under the MIT License. Original editable Blender scenes (`art/`), physics solvers, procedural textures, shaders, and audio engine remain intact with full attribution.
