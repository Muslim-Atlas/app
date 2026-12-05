# EAS Mobile PR Previews (Vercel-Style OTA Previews)

Muslim Atlas uses **Expo Dev Client + EAS Update + Fingerprint Runtime Versioning** so reviewers can preview any PR on their phone or emulator in **5 seconds without downloading a new APK**.

## How It Works

1. **Install the Dev Client APK once** on your phone or Android emulator (either built locally via `npx expo run:android` or built on-demand via EAS `development` profile).
2. **Every PR push publishes an OTA JS bundle** via `.github/workflows/pr-preview.yml` (`eas update --branch pr-<number>`):
   - Uses **0 EAS cloud builds** (EAS Update publishes are unlimited on Expo's Free tier, metered only by unique active devices — up to 1,000 MAUs).
   - Upserts a single **QR code + Expo link** comment on the PR.
3. **Previewing a PR:**
   - Open your installed **Muslim Atlas Dev Client** app.
   - Scan the QR code from the PR comment (or choose `pr-<number>` under the Dev Client's **Extensions → Branches** menu).
   - Switch between PRs and `main` on the same device with zero reinstalls.

## Native Fingerprint Safety (`runtimeVersion.policy = "fingerprint"`)

`app.config.js` uses `runtimeVersion: { policy: 'fingerprint' }`. Expo hashes all native dependencies and config plugins automatically:
- **JS/UI-only PRs (95% of tickets):** The fingerprint matches your installed Dev Client → OTA preview loads immediately with **0 cloud builds consumed**.
- **Native-change PRs (e.g. adding Google Sign-In or changing `app.config.js` plugins):** The PR comment flags that native code changed. Cloud APK builds are **never** triggered automatically on PR pushes to protect the Free tier's 15 Android cloud builds/month quota — instead, trigger an intentional build via **GitHub Actions → EAS PR Preview → Run workflow → `build_preview_apk: true`**, or build locally for free with `npx expo run:android`.

## One-Time Repository Setup

1. Create an **Expo Access Token** at `https://expo.dev` → **Account Settings → Access Tokens**.
2. Add it as an encrypted GitHub Actions secret named **`EXPO_TOKEN`** in `Muslim-Atlas/app` → **Settings → Secrets and variables → Actions** (or at the `Muslim-Atlas` organization level).
3. Add the runtime `EXPO_PUBLIC_*` secrets/variables in GitHub Actions so the bundled OTA JS preview has Firebase, Google Places, and Mapbox public keys. *(Never commit real keys to Git.)*
4. Build and install one baseline Dev Client APK:
   ```bash
   # Local (unlimited, free):
   npx expo run:android
   # Or cloud (1 of 15 monthly free Android builds):
   npx eas-cli build --platform android --profile development
   ```
