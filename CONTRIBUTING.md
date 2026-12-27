# Contributing to Slate

Use Node.js 24 or newer. Install with `npm ci`, then run `npm start`.

Before changing behavior, read [the semantic contract](docs/semantics.md). Changes to persistent state or behavior should update that contract and include a concrete scenario that distinguishes the old and new behavior. Keep authoritative text and undo history in the core model; views and caches should remain derived.

Run `npm test` and `npm run build` before submitting a change. For editor, desktop lifecycle, persistence, or menu changes, also run `npm run test:desktop` after building. It requires a graphical display, Electron's system libraries, and `ffmpeg`. Tests use fresh disposable libraries under `.test-data/`.

For changes to keyboard handling or editor focus, run `npm run test:quick-actions:desktop` and `npm run test:multiple-cursors:desktop`. These cover opening and cancelling the picker, switching and reopening tabs, and editing across several selections.

Include what changed, why it changed, and the relevant validation in a pull request. For a bug, describe the smallest sequence of actions that reproduces it, the expected result, and the operating system/app version. Do not attach a personal library database; use a small synthetic example.

## Update checks

Read [docs/updates.md](docs/updates.md) before changing the updater or close handshake. `npm run test:updates:desktop` exercises a deterministic unpackaged fixture, including deliberate save and backup failures. That fixture cannot be enabled in a packaged app.

For an opt-in check against a published public release, set `SLATE_OLD_APPIMAGE` to an older updater-enabled AppImage. Save the public release API response to `test-results/expected-public-update.json`, then run `node tests/released-update.cjs` on a Linux desktop. It copies the old image into a disposable directory, downloads through the real updater, installs, and verifies the new binary digest plus note, tab, preference, and backup preservation. It never uses the normal library.

## Build packages

Build on the target operating system with `npm run package` for Linux, `npm run package:win` for Windows, or `npm run package:mac` for macOS. Outputs go to `release/`.
