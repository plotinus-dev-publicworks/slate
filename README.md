# Slate

**A little room to think.**

Slate is a desktop notebook for passing thoughts, unfinished ideas, and the notes you want to find again. It combines text-editor tabs with a library sidebar and quiet groups. Write something, close the app, and pick up where you left off.

Everything stays on your device. No account, subscription, or network connection is required.

![Slate desktop with tabs, groups, and a note open](docs/media/slate-desktop.png)

The Roman tablet beside the name opens once, folds its cover behind, and stays open while four different cursive lines write in a loop. Reduced-motion preferences show a completed still.

![Animated Slate logo in the actual app header](docs/media/slate-header.gif)

## Download

Get the desktop builds from [GitHub Releases](https://github.com/BC-works/slate/releases/latest).

| Platform | Start the app |
| --- | --- |
| Windows x64 | Extract the Windows ZIP, then open `Slate.exe`. |
| Linux x64 | Extract the Linux archive, then run `./slate`. |
| macOS | Run from source or create a native build with `npm run package:mac`. |

Keep the extracted files together. These are unsigned development builds. The Linux desktop build has been tested; the Windows build has been packaged but has not yet been run on Windows. A macOS download is not currently provided.

## What it does

- **Two ways to navigate:** draggable tabs across the top and a persistent library in the sidebar.
- **Quiet organization:** groups between New note and Recent notes, plus pins, archive, and recoverable trash.
- **Automatic saving:** text, open tabs, tab order, cursor, selection, scroll position, appearance, and window geometry return after reopening.
- **History that survives a restart:** undo, redo, and earlier versions, including abandoned edit branches.
- **Tools for writing:** full-text library search, find/replace, Markdown preview, note links, and backlinks.
- **Your workspace:** midnight, paper, forest, and system themes; font, font size, wrapping, line numbers, and distraction-free mode.
- **Portable content:** import text or Markdown, export a note or the library, and open a daily scratchpad.
- **Local backups:** consistent database snapshots at launch and every five minutes when the library changes; the latest ten automatic backups are kept.

Closing a tab keeps the note in your library. Groups are flat, and a note belongs to at most one group. Grouped notes still appear in Recent notes.

## Run from source

Install [Node.js](https://nodejs.org/) **24 or newer**, then:

```sh
git clone https://github.com/BC-works/slate.git
cd slate
npm ci
npm start
```

This repository is private, so cloning requires access through your GitHub account. The first install downloads Electron from its official distribution. `npm start` builds the renderer and opens the desktop app.

For renderer development, run `npm run dev`, then launch Electron in another terminal with `MARGIN_DEV_URL=http://localhost:5173`. Opening the Vite URL alone does not provide the desktop storage bridge.

## Your notes and backups

Slate stores its library separately from the executable. The original internal folder name, **Margin**, is retained so existing notes and settings survive the rename.

| Platform | Default library folder |
| --- | --- |
| Windows | `%APPDATA%\Margin` |
| macOS | `~/Library/Application Support/Margin` |
| Linux | `~/.config/Margin` |

Use **Help → Open library folder** for the actual location. Replacing the application files does not remove your notes. The library is a local SQLite database; Slate does not encrypt it.

**Saved locally** means the database has acknowledged the write. Normal closing waits for pending writes. If storage fails, the app stays open, keeps pending text visible, and offers Retry and export. Forced termination can lose input still marked Saving.

Automatic snapshots live in `backups` inside the library folder. To restore one:

1. Quit Slate and make a copy of the current library folder.
2. Replace `library.sqlite` with the chosen backup.
3. Remove stale `library.sqlite-wal` and `library.sqlite-shm` sidecars from the destination before relaunching.

Permanent deletion removes the live note and its history. Older backups can still contain it until rotation. Imported files become independent notes; exported files are snapshots, without a continuing file association.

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
| Appearance | Ctrl , |
| Markdown preview | Ctrl Shift P |
| Daily scratchpad | Ctrl Shift D |
| Distraction-free mode | Ctrl Shift Enter |

Double-click a document heading to rename it. Right-click a note or group for more actions. Drag a note onto a group, or use **Note → Move to group**.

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

The [semantic contract](docs/semantics.md) defines state, transitions, invariants, effects, authority, and assumptions before implementation changes. Text has one authoritative revision history; the editor does not own a separate undo stack.

```sh
npm test              # Model, invariants, and SQLite durability
npm run build         # Production renderer
npm run test:desktop  # Actual Electron interactions; build first
```

Desktop tests require a graphical display and `ffmpeg` on PATH. On headless Linux, use `xvfb-run -a npm run test:desktop` with Electron's system libraries installed. Tests create disposable `.test-data` libraries and do not touch the normal library. They cover saving/reopening, crash recovery, storage failure and retry, history, tabs, groups, import/export, and the animated logo.

GitHub Actions runs the model/storage tests and renderer build on pushes and pull requests.

## Build desktop packages

Run these on the target operating system with its packaging tools installed:

```sh
npm run package       # Linux tar.gz
npm run package:win   # Windows portable executable
npm run package:mac   # macOS ZIP
```

Output goes to `release/`. Signing and notarization are not configured. Release downloads may also use an archive of an unpacked build; the Windows ZIP contains the complete app folder.

The **Build release** GitHub Actions workflow can build an existing version tag on native Linux and Windows runners. It runs the model tests on both platforms and desktop integration tests on Linux, then publishes the app archives, source, and SHA-256 checksums. Run it manually from Actions and supply a tag matching the package version, such as `v1.1.0`.

For contribution and artwork regeneration instructions, see [CONTRIBUTING.md](CONTRIBUTING.md). Report bugs or suggest improvements through [Issues](https://github.com/BC-works/slate/issues).

## License

[MIT](LICENSE) © 2026 BC-works.
