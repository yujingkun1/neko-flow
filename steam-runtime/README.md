# Steam runtime files

This directory is intentionally kept free of proprietary Steamworks binaries.
The Steam distribution must stage the redistributable that matches the target
platform beside the application executable.

Run `npm run steam:runtime:check` after `cargo fetch` to validate the
`steamworks-sys` redistributable available in the local Cargo registry. To use
an official SDK checkout instead, set `STEAMWORKS_SDK_ROOT` to the SDK root.

For local App ID testing, set `NEKO_FLOW_STEAM_APP_ID` and run
`npm run steam:runtime:stage`. This writes `steam_appid.txt` and copies one of
the following files into this directory.

- Windows `steam_api64.dll`
- macOS `libsteam_api.dylib`
- Linux `libsteam_api.so`

The staging script also writes `steam_runtime_manifest.json` so a SteamPipe
depot can verify the expected filename and placement.

Do not commit generated binaries or `steam_appid.txt`. Launching a release
through Steam supplies the App ID and Steam client context. A local build can
use `steam_appid.txt`, but the account must own the configured App ID.
