# Slate

Slate is a local desktop notebook with tabs for your top-level notes and a separate row of tabs for pages inside each note. Organize a project in one place, then reopen Slate with the same notes, pages, and editing positions ready to go.

[Download Slate for Windows or Linux](https://github.com/plotinus-dev-publicworks/slate-downloads/releases/latest)

![Slate in Paper theme with top-level tabs, a project's page tabs, and its expanded sidebar tree](docs/media/slate-desktop.png)

## Why Slate is more than a notepad

Start with a trip plan. As it grows, put the route, packing list, and field notes in their own page tabs under the plan. Each page is an editable note with its own history. Switch projects or close Slate, and when you come back the plan opens to the page you left on.

You can also change your mind without losing an earlier draft. Undo a paragraph, write a different version, then reopen Slate. The first draft is still available in **Version history**.

![Desktop writing workflows compared across Slate, Sublime Text, Obsidian, and OneNote. The comparison covers how each app organizes work and helps you resume or recover it.](docs/media/slate-workflow-comparison.png)

<details>
<summary>Comparison as text and sources</summary>

| App | How you organize | How you resume and recover |
| --- | --- | --- |
| **Slate** | Top-level notes with their own page tabs. | Reopens your workspace and keeps alternate drafts in version history. [Slate behavior](docs/semantics.md) |
| **Sublime Text** | Files in tabs and project workspaces. | Hot Exit preserves unsaved buffers across sessions. [Projects](https://www.sublimetext.com/docs/projects.html) · [Hot Exit](https://www.sublimetext.com/blog/articles/sublime-text-2-build-2126) |
| **Obsidian** | Local Markdown vaults and file tabs. | Restores tab layouts and takes periodic File Recovery snapshots. [Data storage](https://obsidian.md/help/data-storage) · [Tabs](https://obsidian.md/help/tabs) · [File Recovery](https://obsidian.md/help/plugins/file-recovery) |
| **OneNote for Windows** | Notebooks, sections, pages, and subpages. | Opens the last notebook and page. Page Versions lists earlier copies. [Navigation](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/navigate-your-notes-with-onenote) · [Subpages](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/create-a-subpage-in-onenote) · [Page Versions](https://support.microsoft.com/en-us/onenote/resolve-the-0xe0000025-file-too-large-error-in-onenote) |

</details>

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

Use **Restore from backup…** in the Library tab to review a backup and open it as a separate library. **Open previous library** takes you back to the library you were using before the restore.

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
