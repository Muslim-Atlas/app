<h1 align="center">
  <img src="assets/app_logo.png" width="100" alt="Muslim Atlas Logo" /><br/>
  Muslim Atlas
</h1>

<p align="center">
  <strong>Find mosques, halal food, and prayer times — all in one place.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Android-green?style=flat-square&logo=android" />
  <img src="https://img.shields.io/badge/version-1.1.0-blue?style=flat-square" />
  <img src="https://img.shields.io/badge/built%20with-Expo%20%2F%20React%20Native-blueviolet?style=flat-square&logo=expo" />
  <img src="https://img.shields.io/badge/license-Private-lightgrey?style=flat-square" />
</p>

---

## Overview

Muslim Atlas is a mobile application built for the Muslim community in the UK and beyond. It brings together mosque finding, halal food discovery, and accurate Islamic prayer times into a single, clean, and fast experience.

The app is designed to be genuinely useful day-to-day — whether you need to find the nearest mosque on the go, check when Asr is today, or locate a halal restaurant nearby. It runs without ads and without subscriptions.

---

## Vision

The Muslim community deserves tools built specifically for them, not adapted from generic apps. Muslim Atlas aims to become the go-to companion app for Muslims navigating their daily lives — starting with the UK and expanding globally.

Future ambitions include:

- iOS release
- Community-contributed mosque data and reviews
- Qibla compass and Islamic calendar integration
- Event listings (Jumu'ah times, Ramadan programmes)
- Masjid profiles with live opening hours and facilities info
- Monetisation through non-intrusive, community-relevant advertising

---

## Features

### Mosque Finder
- Interactive Mapbox-powered map showing nearby mosques
- Tap any pin to view mosque details, opening hours, prayer times, and facilities
- List view with distance sorting for quick scanning
- Smart camera clustering that zooms into dense pin groups automatically
- "Search this area" prompt when panning the map manually
- Turn-by-turn navigation to any mosque via integrated Mapbox Navigation

### Halal Food
- Dual-query search for halal restaurants and takeaways near your location
- Distance-prioritised results (closest first)
- Deduplicated results across query types
- Tap pins or list items to view place details and get directions

### Prayer Times
- Accurate Islamic prayer time calculation using the `adhan` library
- Support for multiple calculation methods: London Unified (UK), Muslim World League, Egyptian, Umm Al-Qura, ISNA, Karachi, Turkey, Dubai, Singapore, Tehran, and Moonsighting Committee
- High latitude adjustment rules: Auto, Twilight Angle, Seventh of the Night, Middle of the Night
- Timezone-aware calculations using each location's local timezone
- Hanafi/Standard Asr method toggle
- Prayer times shown on the home screen, mosque detail sheets, and the Android home screen widget

### Android Home Screen Widget
- Displays all 5 daily prayer times plus Sunrise at a glance
- Shows current prayer, next prayer, location name, Gregorian and Hijri date
- Premium gradient background (sky blue to slate dark)
- Updates automatically every 30 minutes

### User Accounts
- Optional Firebase authentication (email/password and Google Sign-In)
- Saves preferences and settings per account

### Settings
- Light and dark theme support
- Calculation method and high latitude rule selection
- Hanafi Asr toggle
- Support link to Buy Me a Coffee

---

## Screenshots

> Coming soon.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native (Expo SDK 54) |
| Maps | Mapbox Maps SDK (`@rnmapbox/maps`) |
| Navigation | Mapbox Navigation (`@youssefhenna/expo-mapbox-navigation`) |
| Prayer Times | Adhan JS (`adhan`) |
| Backend / Auth | Firebase (Firestore + Auth) |
| Places Search | Google Places API (New) |
| Widget | `react-native-android-widget` |
| State Management | React Context API |
| Storage | AsyncStorage |
| Animations | Reanimated + Gesture Handler |

---

## Development Setup

> [!IMPORTANT]
> **Expo Go is NOT supported.** Muslim Atlas uses native modules (`@rnmapbox/maps`, `@youssefhenna/expo-mapbox-navigation`, `react-native-android-widget`) that require an **Expo Development Build (Dev Client)** via `npx expo run:android` or a prebuilt EAS Dev Client APK.

### 1. Prerequisites

| Tool | Required Version | Notes |
| :--- | :--- | :--- |
| **Node.js** | 22 LTS | Matches CI (`node-version: 22`) |
| **Java (JDK)** | JDK 17 LTS *(or JDK 21)* | Required by Android Gradle Plugin; set `JAVA_HOME` |
| **Android Studio** | Latest stable | Needed for Android SDK, AVD emulator, and local native builds |
| **Git & GitHub CLI** | Latest | `gh auth login` handles Git auth & PR creation |

### 2. Android Studio, SDK & Environment Variables

1. Install [Android Studio](https://developer.android.com/studio).
2. Open **Settings → Languages & Frameworks → Android SDK**:
   - **SDK Platforms:** Install **Android 15.0 (API 35)** (and keep API 24+ minSdk compatibility).
   - **SDK Tools:** Install **Android SDK Build-Tools**, **Android SDK Command-line Tools (latest)**, **Android Emulator**, and **Android SDK Platform-Tools** (`adb`).
3. Configure `ANDROID_HOME`, `JAVA_HOME`, and `PATH`:

**Windows (PowerShell — System Environment Variables):**
```powershell
# Default Android Studio SDK path on Windows:
# ANDROID_HOME = %LOCALAPPDATA%\Android\Sdk
# Add to PATH:
#   %ANDROID_HOME%\platform-tools
#   %ANDROID_HOME%\emulator
#   %ANDROID_HOME%\cmdline-tools\latest\bin

# Verify setup in a fresh terminal:
node -v        # v22.x
java -version  # 17.x or 21.x
adb --version  # Android Debug Bridge
```

**macOS / Linux (`~/.zshrc` or `~/.bashrc`):**
```bash
export ANDROID_HOME="$HOME/Library/Android/sdk" # Linux: "$HOME/Android/Sdk"
export PATH="$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin"
```

### 3. Emulator (AVD) or Physical Android Device

#### Option A: Android Emulator (Recommended for testing & E2E)
1. In Android Studio open **Device Manager → Create Virtual Device** (e.g. Pixel 8).
2. Select a system image **with Google Play Services** (Play Store icon) on API 35 — required for Fused Location (`expo-location`) and Google Sign-In.
3. Launch the emulator and set a **Mock GPS Location** via **Extended Controls (`...`) → Location** (e.g. London `51.5074, -0.1278`) so prayer times and nearby mosque search resolve cleanly.

#### Option B: Physical Android Device (USB Debugging)
1. Enable **Developer Options** (tap *Build Number* 7 times in Android Settings → About Phone) and enable **USB Debugging**.
2. Connect via USB and accept the RSA prompt on your phone.
3. Confirm the device is visible:
   ```bash
   adb devices
   ```

### 4. Environment Variables

Copy the template file and fill in your credentials (request team keys from the Lead Engineer):

```bash
cp .env.example .env
```

> **Note:** `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` must be a Mapbox secret token (`sk.*`) with `Downloads:Read` scope — Gradle requires it during native builds to download Mapbox SDK binaries.

### 5. Install & Run in Development

```bash
npm ci --legacy-peer-deps

# First run (or whenever native dependencies / app.config.js plugins change):
# Compiles and installs the Expo Dev Client onto your running emulator or USB device
npx expo run:android

# Subsequent JS/UI development (when the Dev Client is already installed):
npx expo start --dev-client
```

> **Tip:** Once the Dev Client APK is installed on your phone or emulator, you do **not** need to re-run Gradle for JS/UI changes — just run `npx expo start --dev-client` for instant Fast Refresh.

### 6. Linting, Unit Tests & E2E

```bash
npm run lint           # ESLint flat config (must exit 0)
npm test               # Jest unit & component test suite
npm run test:coverage  # Jest with coverage report
npm run test:e2e       # Maestro E2E flows (.maestro/) — requires running emulator/device
```

### 7. Building a Release APK

```bash
# Windows PowerShell helper script:
npm run build:apk

# Or manually via Expo prebuild + Gradle:
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease
```

The signed APK is output to:
```
android/app/build/outputs/apk/release/app-release.apk
```

---

## Download

Pre-built release APKs are available on the [Releases](https://github.com/Muslim-Atlas/app/releases) page.

> Google Play Store listing coming soon.

---

## Support

If Muslim Atlas has been useful to you, you can support its development at:

**[buymeacoffee.com/muslimatlas](https://buymeacoffee.com/muslimatlas)**

Every contribution helps cover API and server costs. JazakAllah khayran.

---

## License

This project is private. All rights reserved. Not licensed for redistribution or commercial use.
