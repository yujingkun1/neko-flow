# Mobile capability notes

Neko Flow uses a small local Tauri plugin at `plugins/` so the React UI can keep one capability contract across desktop, Android and iOS.

## Android

The plugin reads aggregated foreground time with `UsageStatsManager`. The first request opens Android's Usage Access settings. The app stores the resulting summary locally and does not upload application names to the social service.

The Android permission is declared as `PACKAGE_USAGE_STATS`. Android still requires the user to grant access manually in system settings.

`request_screen_time_authorization` and `get_device_activity_summary` return an explicit unavailable state on Android. Android's supported native source is Usage Access, and the bridge never reports fabricated DeviceActivity data.

## iOS

iOS exposes the current app foreground state and the online-presence bridge. Cross-application usage data needs an Apple Screen Time / DeviceActivity entitlement and a separate DeviceActivity extension. The current bridge returns a clear unavailable status until that product entitlement is provisioned, so the UI does not imply access that the app does not have.

When the FamilyControls framework is available, `request_screen_time_authorization` calls Apple's `AuthorizationCenter` for individual authorization. A successful authorization still does not enable app rows by itself. A DeviceActivityReport extension, App Group, entitlement and a provisioned profile are required before `canReadDeviceActivity` can be enabled.

The iOS build in CI targets the simulator. App Store signing, push notifications, widgets, Live Activities and the DeviceActivity extension require the Apple Developer team settings and provisioning profile for the production bundle.

## Local build commands

```bash
npm run tauri -- android init
npm run tauri -- android build --debug --apk --target aarch64

npm run tauri -- ios init
npm run tauri -- ios build --debug --target aarch64-sim
```

## Release signing

`.github/workflows/mobile-release.yml` is a manual release workflow. It always builds a release artifact and runs the package smoke checks. It signs Android APKs only when all of these repository secrets are present

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

It prepares an iOS keychain only when `APPLE_CERTIFICATE_BASE64`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_PROVISION_PROFILE_BASE64` and `APPLE_TEAM_ID` are present. Set the workflow `require_signing` input to fail instead of producing an unsigned artifact when credentials are missing. No workflow path claims an unsigned artifact is store-ready.

The package smoke command validates the bundle identifier and manifest of a built package

```bash
node mobile/smoke.mjs android path/to/app-release.apk
node mobile/smoke.mjs ios path/to/Neko\ Flow.app
```

The device smoke command performs an install and launch check against a running
Android emulator or iOS simulator. It fails when the package cannot be installed
or the application process cannot be started.

```bash
ANDROID_SERIAL=emulator-5554 node mobile/device-smoke.mjs android path/to/app-debug.apk
IOS_SIMULATOR_UDID=YOUR_SIMULATOR_UDID node mobile/device-smoke.mjs ios path/to/Neko\ Flow.app
```

The CI mobile workflow runs both metadata checks and these install checks. An
Android workflow boots an API 34 emulator. The iOS workflow boots the first
available iPhone simulator. A physical Android or iPhone test still requires a
connected device and its normal developer trust or signing setup.
