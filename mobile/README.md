# Mobile capability notes

Neko Flow uses a small local Tauri plugin at `plugins/` so the React UI can keep one capability contract across desktop, Android and iOS.

## Android

The plugin reads aggregated foreground time with `UsageStatsManager`. The first request opens Android's Usage Access settings. The app stores the resulting summary locally and does not upload application names to the social service.

The Android permission is declared as `PACKAGE_USAGE_STATS`. Android still requires the user to grant access manually in system settings.

## iOS

iOS exposes the current app foreground state and the online-presence bridge. Cross-application usage data needs an Apple Screen Time / DeviceActivity entitlement and a separate DeviceActivity extension. The current bridge returns a clear unavailable status until that product entitlement is provisioned, so the UI does not imply access that the app does not have.

The iOS build in CI targets the simulator. App Store signing, push notifications, widgets, Live Activities and the DeviceActivity extension require the Apple Developer team settings and provisioning profile for the production bundle.

## Local build commands

```bash
npm run tauri -- android init
npm run tauri -- android build --debug --apk --target aarch64

npm run tauri -- ios init
npm run tauri -- ios build --debug --target aarch64-sim
```
