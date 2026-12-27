# Navigation history

## State and authority

The selected root and its selected child path remain the focused note. The workspace's optional `navigation` object adds four ordered lists to schema 4. A missing object means four empty lists.

- `back` and `forward` each hold at most 50 departures, newest last. A departure captures a note ID and its immutable view at the time of departure. It has no text or revision pointer. A visit restores the saved selection, scroll anchor and mode against the current text.
- `closed` holds up to 20 explicitly closed tabs, newest last. Each entry identifies the note, its parent when closed and its sibling index. The tab tree already remembers each root or subnote's selected child path. The current view remains in the per-note view map.
- `recent` records previously focused open IDs, newest first, excluding the current note. The switcher's order is derived by prepending the focused note and appending remaining reachable open tabs in display order. A closed parent hides its descendants. Neither edit recency nor visual tab order changes on a focus switch.

Keyboard cycling can hold a temporary list of candidate IDs in the renderer. The stored state changes only on an accepted command. Only note navigation enters history. Opening a collection, typing, scrolling, cursor movements, editing metadata and resizing panes create no departures.

## Transitions

- Opening another note, selecting another tab, switching panes, creating or reopening a note and visiting a daily note save the departure and clear forward history on focus change. Selecting the same note is idempotent. A new note gesture creates a distinct note. A split preserves its current layout when navigating. Selecting its opposite note transfers focus in place.
- `SWITCH_TAB {id}` requires an open root or subnote with a complete open path. It activates that exact document. `JUMP {id, position}` requires a non-trashed note and an integer text offset. It opens that document in editing mode with one caret and scroll anchor at the clamped offset, using the existing Unicode boundary rule. A changed location in the same note also records a departure. Repeating the same destination and view has no effect.
- `BACK` and `FORWARD` consume the newest distinct destination, save the current location on the opposite stack and restore the destination's view on its current path. A missing destination is a no-op. These actions are ordered, including with edits that change the document's length. They never restore text.
- `CLOSE` remembers each surviving tab's position, accounting for earlier siblings in the same close request. The automatic fallback updates recency without adding a departure. `REOPEN` restores the newest eligible closed tab and its remembered active child, reopening ancestors as needed. Each restored tab returns to its old index, clamped to the current row. A tab whose parent changed opens at the end of its new row. A manually reopened tab leaves the closed list. Empty drafts deleted at close never return. Repeated reopen gestures consume distinct entries until the list is empty.
- Moves follow stable note IDs. Trash, purge and discarded drafts remove unreachable destinations and closed tabs. Archived notes remain eligible. A close removes hidden branches from the switcher. A missing tab cannot be opened by a stale switcher selection.

## Invariants, effects and verification

The command queue and SQLite snapshot commit tab, view and history changes together. Duplicate operation IDs have no second effect. Navigation commands are order dependent. Independent view changes commute with navigation only when neither source nor destination changes. No clocks, network requests or independent history file participate.

Check stack bounds and location shapes, unique eligible closed tabs, and distinct open recent IDs. Historical offsets may outlive a text edit. Clamp them on restoration. A stale navigation record left by an older client may be discarded on load while preserving documents. Back, forward, the tab switcher and reopened tabs expose the state. The renderer is responsible for actually scrolling to the committed view, which requires an integration check.

Restore a navigation destination during layout, before the browser can report an older scroll. A scroll event can change only the scroll anchor and offset. Test by jumping to a heading on line 73, jumping to line 4, and going Back in the same frame as the line 4 scroll. Both the cursor and the visible text must return to line 73.

Sharing immutable views across snapshots and omitting empty history on first load are equivalent. Deriving recency from edit time fails when switching between two unedited notes. Saving only a root ID fails when jumping between headings in a nested page. Closing a shared parent and reopening after moving its child tests the assumption that an old tab path still exists.
