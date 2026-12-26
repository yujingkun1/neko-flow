# Neko Flow activity-probe plugin

This local Tauri plugin is the mobile bridge for Neko Flow.

- Android reads aggregated foreground time through `UsageStatsManager` after the user grants Usage Access.
- iOS reports native foreground state and exposes the same API shape. Cross-app Screen Time data stays behind an Apple `DeviceActivity` entitlement and is reported as unavailable until that entitlement is configured.
- Desktop returns the capability contract while the main Rust process stores the detailed timeline in SQLite.

The web layer can call `get_capabilities`, `request_usage_permission`, and `get_usage_summary` through the generated guest API or `src/platform/mobile.ts`.
