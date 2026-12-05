# Slate

Slate is a local desktop notebook with tabs for your top-level notes and a separate row of tabs for pages inside each note. Organize a project in one place, then reopen Slate with the same notes, pages, and editing positions ready to go.

[Download Slate for Windows or Linux](https://github.com/plotinus-dev-publicworks/slate-downloads/releases/latest)

![Slate in Paper theme with top-level tabs, a project's page tabs, and its expanded sidebar tree](docs/media/slate-desktop.png)

## Features

- **Give any note its own pages.** Keep a project overview and its drafts, research, or checklists under one top-level tab. Each subnote has its own text and history, can contain further subnotes, and has a place in the sidebar tree.
- **Pick up where you left off.** Slate saves as you write and restores open tabs, selected subnotes, and editor positions. Groups, pins, and recent notes keep your library easy to browse.
- **Keep earlier drafts.** Undo and redo work after restarting. If you undo an edit and take the note in a different direction, you can still recover the earlier draft from **Version history**.
- **Find and organize notes.** Search titles and contents across active and archived notes, with snippets and parent paths in the results. Link related notes, follow backlinks, or set aside finished work in Archive.
- **Write and export.** Paste images inline, preview Markdown, find and replace text, or open a daily scratchpad. Import text and Markdown and export individual notes or the library.
- **Set up the editor.** Use the sun and moon above **Archive** to switch between Paper and Midnight. **Settings** also offers Forest, System, font and size controls, wrapping, and line numbers.

![Slate in Midnight theme showing search result snippets and parent note paths](docs/media/slate-search.png)

## Install and update

| Platform | Package |
| --- | --- |
| Windows x64 | Run the `Slate-<version>-Setup-x64.exe` installer. |
| Linux x64 | Make the `Slate-<version>-x86_64.AppImage` executable and run it from a folder you can write to. A tar archive is also available for manual installation. |
| macOS | Run from source or build a ZIP with `npm run package:mac`. |

The Windows installer and Linux AppImage check for updates at launch. When an update appears, choose **Download update**, then **Restart to update** when it is ready. Current packages are unsigned.

## Your notes and backups

Slate works offline without an account. The library is a local, unencrypted SQLite database. Update checks contact GitHub for release information. They send no note contents.

New installations store notes in **Documents → Slate**. Use **Settings → Library** to see the active folder, make a backup, or move to another folder. Slate asks whether to copy your notes and history or start with an empty library, and keeps the original library available. Markdown exports with images include a companion image folder. See the [library storage guide](docs/library-location.md).

## Develop

With [Node.js 24 or newer](https://nodejs.org/) installed:

```sh
git clone https://github.com/plotinus-dev-publicworks/slate.git
cd slate
npm ci
npm start
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests, builds, and releases. Report issues on [GitHub](https://github.com/plotinus-dev-publicworks/slate/issues).

[MIT License](LICENSE)
