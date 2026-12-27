# Go to Anything

## State and authority

The popup owns a transient query and an optional highlighted result key. Its caller supplies the current library, available commands and initial query. The previous focus target and DOM scroll position live only as long as the popup. The mode, eligible notes, order, first-result fallback, preview, shortcut hints and jump offsets are derived. The note revision, group tree and focused pane remain authoritative. Nothing here writes a search preference, opens a tab, changes the selection in the editor or records a visit until a result is accepted.

## Actions and ordering

- Open with an empty query for notes or `>` for commands. Only one popup can be open. Typing or choosing a mode sets an absolute query and clears the highlight. This is idempotent and ordered with navigation.
- Plain text matches note and subnote titles and their group and parent paths. Empty input follows edit recency. Include archived notes with a marker. Exclude every effectively trashed note. `#` lists groups. A group name also reveals matching groups’ notes, and `#group/note` filters within them.
- `@` lists Markdown headings in source order from the focused note using the editor’s Markdown grammar. Text in fenced code is excluded. `:N` targets the start of line N, counting from one and including a final empty line. Both require a focused note outside a collection. Positions are UTF-16 offsets in the current normalized revision.
- `>` searches only commands supplied by the caller. A nonempty query favors close title or label matches before weaker matches in a path or command keywords. Ties preserve source order. Filters are case-insensitive.
- Up and Down advance the highlight cyclically when results exist. Steps are ordered and non-idempotent. The selected item alone supplies a bounded, read-only text excerpt for notes and jumps. Query changes and highlighting commute with unrelated preferences.
- Enter or clicking a current result accepts it once. Ctrl+Enter (Command+Enter on Mac) requests a split only for a different note beside a focused note. Otherwise it behaves like Enter. Invalid jumps and empty lists have no selectable target. Escape, closing or clicking the backdrop dismisses the popup and restores focus if the original control still exists. Repeated dismissal is harmless. Dismissal and acceptance are mutually exclusive and ordered.

## Effects and checks

All results are synchronous. There are no timers, requests, retries or independent indexes to reconcile. A library or command change re-derives results, falling back to the first if the highlighted key disappeared. The caller executes accepted actions through existing handlers. Keyboard navigation scrolls the highlighted row into view. The combobox exposes its active option, result count or empty reason. Scores and disposable parsing caches are internal.

Recomputing the same ordered list, bounding its rendered rows or dropping a derived cache preserves results if visible text, keyboard reachability and targets stay identical. Verify focus and event delivery in the desktop renderer. Examples that expose a broken assumption include pressing Escape after previewing a sibling in split view, pressing Enter to confirm IME composition, and accepting a heading after an emoji or an identical heading inside a code fence.
