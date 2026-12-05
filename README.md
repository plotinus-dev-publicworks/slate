# Slate

**A little room to think.**

Slate is a desktop notebook for passing thoughts, unfinished ideas, and the notes you want to find again. It combines text-editor tabs with nested subnotes, a library sidebar, and groups. Write something, close the app, and pick up where you left off.

Your notes stay on your device. Writing works offline without an account or subscription. Automatic update checks contact GitHub for app releases and never upload note contents.

![Slate desktop with root tabs, nested subnotes, and an expanded sidebar](docs/media/slate-desktop.png)

The Roman tablet beside the name opens once, folds its cover behind, and stays open while four different cursive lines write in a loop. Reduced-motion preferences show a completed still.

![Animated Slate logo in the actual app header](docs/media/slate-header.gif)

## Download

Get the desktop builds from [GitHub Releases](https://github.com/plotinus-dev-publicworks/slate-downloads/releases/latest).

| Platform | Start the app |
| --- | --- |
| Windows x64 | Download and run `Slate-<version>-Setup-x64.exe`. |
| Linux x64 | Make `Slate-<version>-x86_64.AppImage` executable and run it from a writable folder. |
| macOS | Run from source or create a native build with `npm run package:mac`. |

These are unsigned development builds. Release CI tests desktop behavior on Linux and checks that a fresh Windows installation can reach the live update feed. A macOS download is not currently provided. The Linux tar archive is available for manual installation.

## Updates inside Slate

Install version 1.6 or newer using the Windows installer or Linux AppImage. Existing notes, groups, tabs, history, and preferences stay in the same library folder.

Slate checks for published stable releases after opening. When a release is available, **Download update** appears above **On this device**. Click it to download in the background, with progress underneath. After verification, the same button becomes **Restart to update**. Slate stays open until you click it; then it flushes pending text, saves the workspace, creates a consistent backup, installs silently, and relaunches.

If Slate 1.8.1 on Windows reports a missing `app-update.yml`, close Slate and run the latest Windows installer over your existing installation. It restores update checks and keeps your library.

Save or backup errors keep Slate open with an explicit retry. Ordinary closing never installs a downloaded update. If you reopen after downloading, a Download update click lets the updater validate and reuse its cache before offering restart. **Help → Check for updates** and About show details and the same download/restart actions; a compact action remains available with the sidebar hidden.

Versions 1.3–1.5 may automatically acquire and install a newer release once using their existing policy. After upgrading to 1.6 or later, future downloads and restarts each wait for your click. From 1.2, use its existing Download update and Restart to install controls once.

Update downloads are public and need no GitHub credentials. The source repository remains private. Development, unpacked, portable, and unsigned macOS packages show a download link instead of trying to replace themselves. Update behavior and its invariants are specified in [docs/updates.md](docs/updates.md).

## What it does

- **Notes and subnotes:** root tabs across the top, a matching subnote bar directly underneath, and an expandable sidebar tree. Each subnote has its own text, history, cursor, and remembered tabs. Nest further when useful.
- **Quiet organization:** groups between New note and Recent notes, plus pins. Archive and Trash open in the workspace while the sidebar keeps its normal navigation.
- **Automatic saving:** text, open tabs, tab order, cursor, selection, scroll position, appearance, and window geometry return after reopening.
- **History that survives a restart:** undo, redo, and earlier versions, including abandoned edit branches.
- **Tools for writing:** a search dialog with matching snippets, highlights, and keyboard selection, find/replace, Markdown preview, note links, and backlinks.
- **Your workspace:** a paper theme with black 18px monospace text by default; midnight, forest, and system themes; font, font size, wrapping, line numbers, and distraction-free mode.
- **Portable content:** import text or Markdown, export a note or the library, and open a daily scratchpad.
- **Clipboard:** right-click the editor for Cut, Copy, Paste, and Select All. Paste screenshots and raster images directly into a note using Ctrl V or Command V. Images appear inline and are included in note history and backups.
- **Local backups:** consistent database snapshots at launch and every five minutes when the library changes; the latest ten automatic backups are kept.

Closing a tab keeps a note with content, a title, or meaningful history in your library. Closing a blank, untitled leaf draft removes it completely from the live library. A parent with children is kept. Quitting the app preserves open blank tabs. Groups are flat; a root and its subnotes share one group. Archiving or trashing a parent includes its branch without overwriting a child's own lifecycle choice. Permanent deletion removes the full selected branch after confirmation. Within the selected sidebar scope, pinned notes appear first in their own section, followed by unpinned Recent notes. The Pinned section is hidden when empty. Use the back/forward button beside the Slate logo to hide or show the sidebar.

Use **New subnote** in the document toolbar or **+** in its page tab row. **Main note** returns to that parent's body. Use the arrow next to a subnote to browse its own subnotes. Sidebar chevrons expand or collapse children without changing the editor. Top tabs remember their selected child when you switch away. Closing a written subtab keeps the note available in the sidebar and search.

Use **Note → Move under note…** to organize an existing note and its children beneath another note, or **Make a top-level note** to promote it. Cycles are rejected. The sidebar defaults to 320px and resizes up to 520px. Search shows ancestor paths; export-all creates ancestor folders.

The page tabs follow Paper, Midnight, Forest, or the current system theme. A brief page turn accompanies switching within a note. It stops as soon as you interact with the editor and is disabled when reduced motion is requested. Switching root tabs and reopening the app remain immediate.

Version 1.7 backs up older libraries before adding hierarchy fields. Existing note text, history, tabs, views, and appearance are preserved.

## Run from source

Install [Node.js](https://nodejs.org/) **24 or newer**, then:

```sh
git clone https://github.com/plotinus-dev-publicworks/slate.git
cd slate
npm ci
npm start
```

This repository is private, so cloning requires access through your GitHub account. The first install downloads Electron from its official distribution. `npm start` builds the renderer and opens the desktop app.

For renderer development, run `npm run dev`, then launch Electron in another terminal with `MARGIN_DEV_URL=http://localhost:5173`. Opening the Vite URL alone does not provide the desktop storage bridge.

## Your notes and backups

Slate stores its library separately from the executable. The original internal folder name, **Margin**, is retained so existing notes and settings survive the rename.

New installations store notes in **Documents → Slate**. Slate finds Documents using the operating system’s settings. Existing installations open their saved library folder. Libraries created at the old default remain available at these paths.

| Platform | Previous default library folder |
| --- | --- |
| Windows | `%APPDATA%\Margin` |
| macOS | `~/Library/Application Support/Margin` |
| Linux | `~/.config/Margin` |

Use **Help → Open library folder** for the actual location. Replacing the application files does not remove your notes. The library is a local SQLite database; Slate does not encrypt it.

Open **File → Settings…** or use the sidebar gear. **General** holds the color theme, **Editor** holds writing preferences, and **Library** holds storage and backups.

In **Settings → Library**, **Choose folder…** asks whether to migrate your notes or start empty when you select a new folder. It asks before opening a different existing library. Use **Open previous library** or **Open default library** to get back to a known library. **Migrate existing notes…** can also reuse a folder initialized with a blank Slate library. Slate keeps that folder’s old database and backups in a `Previous Slate library …` subfolder. Both migration paths leave the source intact. If the selected drive becomes unavailable, Slate offers to retry, open the default folder, or choose another folder.

**Saved locally** means the database has acknowledged the write. Normal closing waits for pending writes. If storage fails, the app stays open, keeps pending text visible, and offers Retry and export. Forced termination can lose input still marked Saving.

Automatic snapshots live in `backups` inside the library folder. To restore one:

1. Quit Slate and make a copy of the current library folder.
2. Replace `library.sqlite` with the chosen backup.
3. Remove stale `library.sqlite-wal` and `library.sqlite-shm` sidecars from the destination before relaunching.

Permanent deletion removes the live note and its history. Older backups can still contain it until rotation. For Markdown exports with pictures, keep the accompanying `slate-images` folder beside the exported file. Imported files become independent notes; exported files are snapshots, without a continuing file association.

## Keyboard shortcuts

Use Command instead of Ctrl on macOS.

| Action | Shortcut |
| --- | --- |
| New note | Ctrl N |
| Close tab | Ctrl W |
| Undo / redo | Ctrl Z / Ctrl Shift Z |
| Find / replace | Ctrl F |
| Search all notes | Ctrl Shift F |
| Import files | Ctrl O |
| Export current note | Ctrl Shift S |
| Flush pending changes | Ctrl S |
| Settings | Ctrl , |
| Markdown preview | Ctrl Shift P |
| Daily scratchpad | Ctrl Shift D |
| Distraction-free mode | Ctrl Shift Enter |

Use **Search notes** or Ctrl Shift F to open global search. Matches include active and archived notes; Trash has its own search. Use arrow keys and Enter, or click a result. The last query returns when search reopens.

![Slate search with matching snippets and keyboard selection](docs/media/slate-search.png)

Note text starts at the left, below a thin divider under the title. Interface labels and controls use larger text. Double-click a document heading to rename it. Right-click a note or group for more actions. Drag a note onto a group, or use **Note → Move to group**.

## Development

Slate uses Electron, React, Vite, CodeMirror, and Node's built-in SQLite module.

| Location | Responsibility |
| --- | --- |
| `core/model.mjs` | Pure transitions, invariants, revision history, and derived views |
| `core/store.mjs` | SQLite transactions, operation deduplication, and backups |
| `electron/` | Desktop lifecycle, native menus, file dialogs, and IPC |
| `src/` | React interface, editor, ordered command queue, and themes |
| `tests/` | Model/storage checks and actual Electron integration tests |
| `design/` and `scripts/` | Logo artwork, motion definitions, previews, and asset tools |

The [semantic contract](docs/semantics.md), [1.5 optimization contract](docs/changes-1.5.md), [1.6 updater policy](docs/changes-1.6.md), [1.7 subnote model](docs/changes-1.7.md), [1.7.1 page presentation](docs/changes-1.7.1.md), [clipboard and note images](docs/changes-1.8.md), and [update contract](docs/updates.md) define state, transitions, invariants, effects, authority, and assumptions before implementation changes. Text has one authoritative revision history; the editor does not own a separate undo stack.

```sh
npm test              # Model, invariants, and SQLite durability
npm run build         # Production renderer
npm run test:desktop  # Actual Electron interactions; build first
npm run test:interface:desktop # Font, collections, and user-controlled updating
npm run test:updates:desktop   # Save/backup failure gates
npm run test:navigation:desktop # Sidebar, search, layout, and blank-draft closing
npm run test:performance:desktop # Long lists, compact edits, and Linux memory observations
npm run test:clipboard:desktop # Context menu, pasted images, restart, and export
npm run test:subnotes:desktop # Nested tabs, tree, moving branches, restart and exports
```

Desktop tests require a graphical display and `ffmpeg` on PATH. On headless Linux, use `xvfb-run -a npm run test:desktop` with Electron's system libraries installed. Tests create disposable `.test-data` libraries and do not touch the normal library. They cover saving/reopening, crash recovery, storage failure and retry, history, tabs, groups, import/export, and the animated logo.

GitHub Actions runs the model/storage tests and renderer build on pushes and pull requests.

## Memory and performance

Slate 1.5 reduces text copying during edits, caps reconstructed-text caches, reuses untouched state, and mounts only a viewport of long note/search lists. Full history, save acknowledgment, backups, and retry guarantees remain intact. Full history is still loaded into memory; on-demand loading is a separate storage change.

A Linux stress test with 1,224 notes measured roughly 26% lower proportional process memory while search was open. This is a large-library observation, not a guarantee for Windows or a nearly empty library. See the [measurement method, raw data, and reproduction commands](docs/performance.md).

## Build desktop packages

Run these on the target operating system with its packaging tools installed:

```sh
npm run package       # Linux AppImage and tar.gz
npm run package:win   # Windows NSIS installer
npm run package:mac   # macOS ZIP
```

Output goes to `release/`. Signing and notarization are not configured. The Windows installer and Linux AppImage support in-app updates; the tar archive supports manual replacement.

The **Build release** GitHub Actions workflow can build an existing version tag on native Linux and Windows runners. It runs model tests on both platforms and desktop/update integration tests on Linux, then stages a private release with installers, update manifests, source, and checksums. Run it manually from Actions and supply a tag matching the package version, such as `v1.8.0`.

For contribution and artwork regeneration instructions, see [CONTRIBUTING.md](CONTRIBUTING.md). Report bugs or suggest improvements through [Issues](https://github.com/plotinus-dev-publicworks/slate/issues).

## License

[MIT](LICENSE) © 2026 BC-works.

Run `npm run publish:downloads -- --check` with the release operator’s GitHub CLI connection to check access to both repositories and confirm the public publishing workflow is active. After the private build has published its assets, run `npm run publish:downloads -- <version-tag>` with the same connection. The script resolves both repositories by their permanent GitHub IDs and transfers only approved binary artifacts and manifests to the public downloads workflow. Temporary download capabilities expire, so a failed transfer can be retried with fresh links. The publisher verifies file hashes and manifest references, publishes both platforms together, and rejects changed files at a version that is already public. The app contains no publishing credential. Public release notes come from `docs/releases/<tag>.md`; the private source archive is never transferred.

Keep the original `BC-works/slate-downloads` address available as a redirect for older installations. **Verify published update** installs the latest release from the original Slate 1.7.1 Linux AppImage, which still contacts that address. New builds use `plotinus-dev-publicworks/slate-downloads` directly.
