# Changelog

## 0.5.0 · SQLite and Neko Social

- Added a Rust-side SQLite activity store with WAL mode, 90-day retention, app summaries, idle totals, and merged timeline blocks.
- Added native idle detection for macOS, Linux, and Windows with a two-minute pause threshold.
- Added the Neko Social service with anonymous device accounts, friend requests, presence, SSE events, and lightweight interactions.
- Added a Friends view, VPS Docker Compose deployment, Caddy HTTPS reverse proxy, and server smoke coverage.
- Added the `activity-probe` Tauri plugin with Android UsageStats access, iOS foreground-state bridge, and a shared mobile capability contract.
- Added Android debug APK and iOS simulator build workflows.

## 0.4.6 · Companion consistency

- Companion-window sessions now use the same focus reward pipeline as the dashboard.
- Completing from the companion updates pet experience, coins, session history, and daily totals together.

## 0.4.5 · Pet progression

- Fixed long focus sessions so experience can advance through multiple levels in one reward.
- Added regression coverage for multi-level growth.

## 0.4.4 · Desktop sampling

- Kept desktop activity sampling alive when the dashboard is behind another application.
- Kept browser previews protected by visibility and focus checks.

## 0.4.3 · Release metadata

- Aligned package, Tauri manifest, and app bundle versions for the current public release.

## 0.4.2 · Native window probes

- Improved Windows foreground app detection with the user32 foreground window API.
- Added Linux xdotool and xprop fallbacks for active app and window title discovery.

## 0.4.0 · Private Activity

- Added a pauseable activity recorder with 15-second local sampling.
- Added a private app blacklist that excludes matching apps from usage totals and the timeline.
- Added real activity timeline blocks with adjacent samples merged by app.
- Added v1 to v2 local state migration tests.

## 0.3.2 · Desktop foundation

- Pinned the Tauri toolchain to a Rust 1.91-compatible dependency graph.
- Added a pixel cat application icon for desktop bundles.
- Added local JSON export from Settings.

## 0.3.1 · Companion Window

- Added a standalone companion view with its own focus controls.
- Added a Tauri window launcher and a browser popup fallback.
- Added the `⌘ / Ctrl + Enter` shortcut for starting or pausing focus.

## 0.3.0 · Companion Window

- Added the first floating companion window implementation.

## 0.2.0 · Activity Timeline

- Persist 15-second active application samples locally.
- Added cross-platform runtime probing fallbacks for macOS, Windows, and Linux desktop shells.
- Added domain coverage for activity merging and usage ranking.
- Updated the Tauri and npm package version to 0.2.0.

## 0.1.0 · Focus Garden

- First public iteration with focus timer, pet progression, local persistence, timeline preview, and responsive UI.
