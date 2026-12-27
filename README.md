# Slate

Slate is a desktop notebook for anyone who keeps a dozen untitled tabs open just in case. It saves each note locally as you type. Close a tab today and find the note next week by searching for a few words you remember.

[Download Slate for Windows or Linux](https://github.com/plotinus-dev-publicworks/slate-downloads/releases/latest)

![Slate in Paper theme with Route ideas and Field observations open side by side under a single Coastal trail guide tab](docs/media/slate-desktop.png)

## One tab for the whole project

Your route ideas, packing list, and field notes might start out in three separate tabs. Use **Note → Move under note…** to make each one a page in **Coastal trail guide**. Now the whole guide takes up one tab, with its own row of pages underneath.

While writing **Route ideas**, right-click **Field observations** and choose **Open side by side** to check your notes. Drag the divider to give the draft more room. The next time you launch Slate, both pages open where you left them.

Say you undo the directions along the beach and write a route over the ridge instead. That clears **Redo**, but **Version history** still has both drafts.

![Four ways to write a trail guide. Slate keeps drafts for each page, Sublime Text edits project files directly, Obsidian links Markdown notes, and OneNote lets you draw on a map.](docs/media/slate-workflow-comparison.svg)

If your website already publishes the guide from `route.md`, Sublime Text or Obsidian may be a better fit. Both edit the file directly. Slate imports a copy into your library, so you’d need to export your changes.

<details>
<summary>Read the comparison as text with sources</summary>

- **Slate** keeps the guide in [one tab with separate pages](docs/changes-1.7.md). Each page has [its own draft history](docs/semantics.md), so you can restore an earlier route without changing the packing list.
- **Sublime Text** lets you [split the editor](https://www.sublimetext.com/) to read field notes beside the route you’re editing in your [project folder](https://www.sublimetext.com/docs/projects.html).
- **Obsidian** lets you [link several routes](https://obsidian.md/help/links) to the same tide table. When the times change, you only need to edit [one Markdown file](https://obsidian.md/help/data-storage).
- **OneNote for Windows** lets you [insert a trail map](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/basic-tasks-in-onenote-on-windows), [draw the route](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/draw-and-sketch-notes-in-onenote), and write directions beside it.

</details>

## Features

- **Organize your library.** Nest subnotes inside other subnotes, browse them in the sidebar, group related notes, and pin the ones you use most.
- **Edit two notes at once.** Choose **View → Split view…** to open another note or start a new one alongside your draft. Each pane scrolls independently and can show a Markdown preview.
- **Resume a session.** Slate restores your open tabs, selected pages, and cursor positions. Undo and redo work across restarts.
- **Find related notes.** Search titles and contents across active and archived notes, with snippets and parent paths in the results. Link related notes, follow backlinks, or set aside finished work in Archive.
- **Write and export.** Paste images inline, preview Markdown, find and replace text, or open a daily scratchpad. Import text and Markdown and export individual notes or the library.
- **Set up the editor.** Use the sun and moon above **Archive** to switch between Paper and Midnight. **Settings** also offers Forest, System, font and size controls, wrapping, and line numbers.

<details>
<summary>Keyboard shortcuts for navigating and editing</summary>

| Shortcut | Action |
| --- | --- |
| Ctrl+P | Open **Go to Anything**. Type part of a note title or path. Use the arrow keys to preview results, Enter to open, or Ctrl+Enter to open beside your draft. |
| Ctrl+P then `#`, `@` or `:` | Browse groups, find a heading in the current note, or jump to a line. Try `#Field guides/Route`, `@Tide` or `:73`. |
| Ctrl+K | Find and run a command by name. You can also type `>` in Go to Anything. |
| Alt+← or Alt+→ | Go back or forward between visits, including jumps within a note. |
| Ctrl+Tab | Return to the previous tab. Hold Ctrl and tap Tab to cycle through open pages. Shift reverses direction and Esc cancels. |
| Ctrl+Shift+T | Reopen the most recently closed tab or subnote. Discarded empty drafts stay deleted. |
| Ctrl+D or Alt+click | Select the next match or place an additional cursor. Type once to edit all selections. |
| Ctrl+Shift+L | Split a selection into one per line. Esc returns to a single selection. |

On macOS, use Command in place of Ctrl except for Ctrl+Tab. **Help → Welcome & shortcuts** lists the shortcuts in the app.

</details>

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

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and local builds. Report issues on [GitHub](https://github.com/plotinus-dev-publicworks/slate/issues).

[MIT License](LICENSE)
