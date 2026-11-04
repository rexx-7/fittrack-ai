# Step counter — setup

Steps are read from **Apple Health** on iPhone (this includes an Apple Watch,
and any watch whose app writes to Apple Health) and from **Health Connect** on
Android (Samsung / Galaxy Watch, Fitbit / Pixel Watch, Garmin and others, once
their app is set to sync into Health Connect).

On web (your Vercel site) and in Expo Go there is no health access, so the card
falls back to **manual entry** automatically. The app never crashes if the
native modules are missing.

> **Needs a development build.** Neither library runs in Expo Go. Rebuild with
> EAS (or `npx expo run:android` / `run:ios`) after the steps below.

## 1. Install

    npx expo install @kingstinct/react-native-healthkit react-native-nitro-modules
    npx expo install react-native-health-connect expo-build-properties

(`npx expo install` picks the versions that match your Expo SDK. If your project
installs an `expo-health-connect` helper per the Health Connect README, add it
too.)

## 2. app.json

    {
      "expo": {
        "ios": {
          "infoPlist": {
            "NSHealthShareUsageDescription": "FitTrack AI reads your daily step count from Apple Health, including steps recorded by your Apple Watch, to show your progress."
          },
          "entitlements": { "com.apple.developer.healthkit": true }
        },
        "android": {
          "permissions": ["android.permission.health.READ_STEPS"]
        },
        "plugins": [
          ["@kingstinct/react-native-healthkit", {
            "NSHealthShareUsageDescription": "FitTrack AI reads your daily step count from Apple Health, including steps recorded by your Apple Watch, to show your progress.",
            "NSHealthUpdateUsageDescription": false
          }],
          "react-native-health-connect",
          ["expo-build-properties", {
            "android": { "compileSdkVersion": 35, "targetSdkVersion": 35, "minSdkVersion": 26 }
          }]
        ]
      }
    }

**Check each library's README for your installed version.** Plugin names and
options change between releases, and I could not install them to verify. What
each one must end up doing:

| Platform | Must be in the build |
|---|---|
| iOS | HealthKit entitlement + `NSHealthShareUsageDescription` (an Apple Developer account is needed to build with the entitlement) |
| Android | `READ_STEPS` health permission, Health Connect package query, the permission-rationale activity, minSdk 26, and the `HealthConnectPermissionDelegate` hook in `MainActivity` (the Health Connect plugin adds the last two) |

## 3. Rebuild

    eas build --profile development --platform android
    eas build --profile development --platform ios

## 4. Watch setup (the user's side)

* **Apple Watch** — nothing to do. Steps appear in Apple Health after the watch
  syncs with the phone.
* **Android** — Health Connect must be installed (built in on Android 14+; a
  Play Store install on older versions). Then turn on sync in the watch's app:
  * Samsung Health: Settings → Connected services → Health Connect
  * Fitbit / Pixel Watch: Fitbit app → Health Connect
  * Garmin Connect: Settings → Connected apps → Health Connect
* If steps look too high or low on Android, open **Health Connect → Data and
  access → App priority** and put the watch's app above the phone's. Health
  Connect uses that order to avoid counting the same walk twice.

## How it behaves

* Totals come from the platform's own statistics query (HealthKit
  `cumulativeSum`, Health Connect `aggregateRecord`). Both de-duplicate phone +
  watch, so the app never adds samples up itself.
* iOS never tells an app whether *read* access was granted. After you tap
  Connect, an empty result can mean "no steps" or "access denied" — this is an
  Apple privacy rule, not a bug. The card then says to check
  Settings → Health → Data Access.
* Refreshes when the Home screen is shown, every minute while it's open, and
  when the app returns to the foreground. Health Connect only allows reading in
  the foreground.
* Distance (0.762 m/step) and calories (0.04 kcal/step) are rough estimates and
  are labelled as such.

## Play Store / App Store

* A sideloaded APK works as-is. Publishing to the Play Store requires the
  Health Connect data-use declaration and a privacy policy.
* The App Store requires a clear health-data purpose string and privacy policy.

## Files

    services/steps/types.ts          interface every source implements
    services/steps/health.ios.ts     Apple Health  (only file touching HealthKit)
    services/steps/health.android.ts Health Connect (only file touching it)
    services/steps/health.ts         web: no health source -> manual entry
    services/steps/manual.ts         manual log (web / Expo Go / fallback)
    services/steps/service.ts        source selection, 7-day read, estimates
    hooks/use-steps.ts               state, connect flow, auto-refresh
    components/ui/StepsCard.tsx      the card on Home
