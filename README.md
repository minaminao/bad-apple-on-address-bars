# Bad Apple!! on Address Bars

24 Chrome windows, one row per address bar. Together they play Bad Apple!! at 59 × 24 pixels and 15 fps.

[Watch the demo](https://x.com/vinami/status/2134462937595277789) · [Try the 12-window version](https://bad.jerky.dev/) · [How it works (日本語)](https://jerky.dev/2026/12/bad-apple/)

## Play on macOS

1. Open a **Guest** window in Google Chrome.
2. Choose **View → Show Tabs Vertically** and collapse the sidebar. The address bar should sit beside the three window buttons. Leave this window open.
3. Run the command below in Terminal. If macOS asks, allow Terminal to control Chrome.

```sh
curl -fsSL https://bad.jerky.dev/2x/run.sh | sh
```

The [launcher](https://bad.jerky.dev/2x/run.sh) downloads and runs [this AppleScript](https://bad.jerky.dev/2x/windows.applescript) to open and arrange 24 Guest windows. If you already have this repository, `sh run.sh` also uses the hosted player. Neither command requires Node.js.

Playback starts once the windows are in place. If Chrome blocks autoplay, click **PLAY** in the bottom window.

- **Space** pauses or resumes playback. Drag the slider to seek.
- **H** hides or shows the controls.
- **Esc**, **CLOSE ALL**, or **Ctrl+C** in Terminal closes the playback windows.

The stack needs about 1,060 points of usable screen height. If it does not fit, try **More Space** in macOS Display settings.

## Run from a local copy

Use a [supported Node.js LTS release](https://nodejs.org/en/about/previous-releases). No npm packages are needed.

Keep the Guest window open and run this command from the repository root.

```sh
node play.mjs
```

The player runs on the IPv6 loopback address and stops its server when the windows close. It works independently of bad.jerky.dev. The [original YouTube video](https://www.youtube.com/watch?v=i41KoE0iMYU) provides audio and timing. If YouTube is unavailable, choose **PLAY WITHOUT AUDIO**.

## How it works

[grid.bin](grid.bin) stores 3,286 frames at one bit per pixel. The bottom window reads the grid and sends each frame to the other windows over a `BroadcastChannel`. Each window uses `history.replaceState()` to write its row of ⬛ and ⬜ after the `#` in the URL. Rows that stay the same skip the update.

## Development

- `node --test` runs the tests without opening Chrome.
- `node play.mjs --serve` serves the player at `http://[::1]:4180/` without launching it. Press **Ctrl+C** to stop.
- `node play.mjs --build https://example.org/2x/` exports the player to `dist/`. Replace the example URL with your HTTPS directory, including the trailing slash. Serve `.mjs` files as JavaScript and `grid.bin` as binary data.

## Credits

[Bad Apple!! feat. nomico (Shadow Animation Version)](https://www.youtube.com/watch?v=i41KoE0iMYU)

- Original score by ZUN (Team Shanghai Alice)
- Shadow animation by あにら
- Vocals by nomico
- Arrangement by Masayoshi Minoshima (Alstroemeria Records)
- Lyrics by Haruka
