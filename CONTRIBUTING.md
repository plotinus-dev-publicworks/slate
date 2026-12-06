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

## Update checks

Read [docs/updates.md](docs/updates.md) before changing the updater or close handshake. `npm run test:updates:desktop` exercises a deterministic unpackaged fixture, including deliberate save and backup failures. That fixture cannot be enabled in a packaged app.

For an opt-in check against a published public release, set `SLATE_OLD_APPIMAGE` to an older updater-enabled AppImage. Save the public release API response to `test-results/expected-public-update.json`, then run `node tests/released-update.cjs` on a Linux desktop. It copies the old image into a disposable directory, downloads through the real updater, installs, and verifies the new binary digest plus note, tab, preference, and backup preservation. It never uses the normal library.

## Build and publish

Build on the target operating system with `npm run package` for Linux, `npm run package:win` for Windows, or `npm run package:mac` for macOS. Outputs go to `release/`.

For a release, create `docs/releases/<tag>.md`, match the package version to the tag, and run **Build release** from GitHub Actions. After the Windows and Linux builds pass, check access with `npm run publish:downloads -- --check` and publish with `npm run publish:downloads -- <tag>`. The publisher works with either source repository visibility and transfers the approved packages and updater metadata to `slate-downloads`. Run **Verify published update** after publication. Older installers still depend on the redirect from `BC-works/slate-downloads`.

### Sign Windows production releases

1. Have an organization owner complete identity validation in Azure Artifact Signing and create a **Public Trust** certificate profile. Record the certificate's publisher name. Use the same publisher across updates, since installed signed versions check it. [Azure Artifact Signing setup](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
2. In GitHub, create the `windows-release` environment. Restrict it to deployments from the `main` branch before granting it access to the signer. In Microsoft Entra, set up a GitHub OIDC credential for this environment and grant that identity the **Artifact Signing Certificate Profile Signer** role on the profile. [GitHub-to-Azure OIDC setup](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect)
3. Set the environment variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `SLATE_SIGNING_ENDPOINT`, `SLATE_SIGNING_ACCOUNT`, `SLATE_SIGNING_PROFILE`, and `SLATE_SIGNING_PUBLISHER` in the GitHub environment. The endpoint is the regional HTTPS URL for the Artifact Signing account. The publisher value is the certificate's common name.
4. Dispatch **Build release** from `main` for a version tag on `main` and enable **Sign Windows binaries with the configured publisher**. The build signs before generating updater metadata, and checks the installer and app signatures and their timestamps before upload. After the first signed release passes, set the repository variable `SLATE_REQUIRE_WINDOWS_SIGNATURE` to `true` to require signing on future dispatches.

For local development, `npm run package:win` defaults to unsigned. Local Azure signing uses the same `SLATE_SIGNING_*` values and `SLATE_SIGN_WINDOWS=true` after authenticating with `az login`.
