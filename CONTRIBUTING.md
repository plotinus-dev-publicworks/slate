# Contributing to Slate

Use Node.js 24 or newer. Install with `npm ci`, then run `npm start`.

Before changing behavior, read [the semantic contract](docs/semantics.md). Changes to persistent state or behavior should update that contract and include a concrete scenario that distinguishes the old and new behavior. Keep authoritative text and undo history in the core model; views and caches should remain derived.

Run `npm test` and `npm run build` before submitting a change. For editor, desktop lifecycle, persistence, or menu changes, also run `npm run test:desktop` after building. It requires a graphical display, Electron's system libraries, and `ffmpeg`. Tests use fresh disposable libraries under `.test-data/`.

Include what changed, why it changed, and the relevant validation in a pull request. For a bug, describe the smallest sequence of actions that reproduces it, the expected result, and the operating system/app version. Do not attach a personal library database; use a small synthetic example.

## Artwork

The final Roman tablet is concept 07, Red Thread, refinement 05. Its source atlas is `design/slate-logos/red-thread-v2/layers.png`; the motion builder is `scripts/build-red-thread-foldback-logo.mjs`. The model is in `design/slate-logos/red-thread-v5/motion-model.json`.

```sh
node scripts/build-red-thread-foldback-logo.mjs
node scripts/render-red-thread-foldback-logo.mjs
node scripts/export-app-icons.mjs
```

Rendering requires Chromium and `ffmpeg`. Set `CHROMIUM_PATH` to your Chromium executable and `XDG_CACHE_HOME` to a writable cache folder when the defaults do not fit your system. The renderer defaults to `/usr/bin/chromium`.

The builder writes the final SVG and preview artifacts under `design/slate-logos/red-thread-v5/`. To update the app after regeneration, copy `slate-red-thread-foldback.svg` from that directory to `src/assets/slate-red-thread.svg`, rebuild, and verify it in the actual header. The icon exporter uses `build/icon.svg` for the closed pose. Generated frame directories and distribution archives are intentionally ignored by Git.

Keep the opening finite and frozen after it finishes; only writing repeats. Each pen follows the same curve as its ink reveal. Preserve the reduced-motion still and verify small-size visibility in the header.
