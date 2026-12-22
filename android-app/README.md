# VELOCE Android Edition (`android-app/`)

Installable **Android `.apk`** build for **VELOCE v5.0** using **Capacitor 7**, bundling the offline 3D WebGL2 game + the full Forza Suite (`forza-features.js`, Web Audio synthesizer, Liveries, Tuning, Reflection FX, Telemetry Graphs, Photo Mode, Daily Challenges, and Top-10 Leaderboard).

## Automated APK Builds (GitHub Actions)
Push to `main` (touching `android-app/**` or `desktop/**`) or tag `v*`, or trigger manually from **Actions → Build VELOCE Android APK**.
Download `VELOCE-Android-APK` from the run artifacts to get `VELOCE-5.0.0.apk`.

## Local Build
```bash
npm run build
cd android-app
npm install
npm run prepare:app
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```
