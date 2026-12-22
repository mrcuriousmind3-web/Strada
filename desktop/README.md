# VELOCE Windows Edition (`veloce-desktop`)

Real installable Windows desktop app for **VELOCE**, separate from the **Vercel web trial** (`https://veloce-khaki.vercel.app`).

- **Web Trial (Vercel)**: stays lightweight and unchanged as a free browser demo.
- **Windows App (`desktop/`)**: receives full Forza-grade features, offline 3D assets, native hardware-accelerated WebGL2, persistent career saves (`%APPDATA%\VELOCE\profile.json`), and automatic updates via GitHub Releases (`electron-updater`).

## Desktop Features Included
- **Driver Career & Progression (`F2`)**: Driver Level, XP bar, Credits (`CR`), total distance, and peak speed saved locally on Windows.
- **Achievements System**: 8 Forza-style milestones with XP/CR rewards and live toast popups.
- **Live Telemetry Overlay (`T`)**: Real-time Speed, Session Peak, FPS, Trip Distance, Time, and Gear.
- **Borderless Fullscreen (`F11` / `Alt+Enter`)**: Instant native fullscreen toggle.
- **Auto-Updates (GitHub Releases)**: Installed builds automatically check `mrcuriousmind3-web/Strada` releases and let customers restart in one click to install.
- **Profile Backup**: Native Windows Save dialog to export career progress as JSON.
- **Controller Hot-Plug**: Instant detection notification for Xbox / PlayStation controllers.

## Building Locally on Windows
```powershell
# From repo root
npm run build

# Build & run desktop app
cd desktop
npm install
npm start

# Package Windows installers (.exe) into desktop/release/
npm run dist:win
```

## Shipping Real Updates to Customers
1. Bump `"version"` in `desktop/package.json` (for example `2.1.0` → `2.1.1`).
2. Push a matching Git tag (for example `v2.1.1`).
3. GitHub Actions (`.github/workflows/build-windows.yml`) automatically builds:
   - `VELOCE-<version>-x64-nsis.exe` (Setup Installer)
   - `VELOCE-<version>-x64-portable.exe` (Portable EXE)
4. It publishes both to **GitHub Releases**, and every installed customer receives the update automatically via `electron-updater`.
