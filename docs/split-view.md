# Split view

## State and authority

The selected tab path still identifies the focused note. The optional schema 4 workspace field `split` contains only the opposite note ID (`other`), the focused `side` (left or right), and the preferred percentage on the left (`ratio`, an integer from 25 through 75). Older libraries omit it and open in single view. No second tab list, note copy, editor history, or pane-specific cursor is stored. The two displayed IDs, active toolbar, actual widths and markers follow from this state and the available width. A collection temporarily covers both panes.

The picker query, pointer capture and live drag position are transient. The regular search query remains independent. Each mounted editor renders its own revision and view. The focused note supplies menu, find, status bar, keyboard and clipboard targets. Each page still owns its own selection, scroll, preview and undo history.

## Transitions

- **SPLIT** requires a focused note outside a collection and a different, non-trashed target. A request to create a new note instead uses the command ID for the draft. Open the target using normal tab navigation, focus it on the opposite side (right initially), keep the original in place and retain the ratio or start at 50. If already split, replace only the opposite pane. A displaced note remains in the library and its tab stays open. This is ordered. A repeated creation gesture produces a fresh note.
- **OPEN**, **FOCUS_TAB**, **NEW** and **DAILY** select a note in the focused pane. Choosing the visible opposite note transfers focus without swapping their physical positions. Selecting a visible pane uses OPEN on that exact page, including siblings and parents. Opening the same target is idempotent. Different destinations are ordered.
- **RESIZE_SPLIT** requires a split and a finite percentage. Clamp and round to the supported range. Dragging previews the width, release commits it, cancellation discards the preview. Arrow keys adjust it and double click restores equal widths. Absolute setters are idempotent, ordered with each other, and commute with text edits.
- **UNSPLIT** keeps the specified visible note or the focused one and removes only the layout. Closing a pane keeps the opposite note. Repeating the exit in single view has no effect. This is ordered with navigation.
- **CLOSE**, trash and purge remove tab paths as usual. If one visible path disappears, return to single view on the survivor. If neither survives, normal tab fallback applies. Moving a branch preserves the split when both paths remain open. Archiving leaves the panes open. These follow the existing ordered lifecycle rules.
- Edits, undo, restore, preview and find operations address the specific editor or focused note. Independent notes have separate histories, though edit recency is ordered. Pane focus alone creates no revision. A normal quit flushes both editors through the same durable queue.

## Invariants, effects and counterexamples

Check that both IDs are distinct, non-trashed and reachable through open root and child tabs, with a valid side and ratio. The two selected paths can share a root, so only the focused path owns the active subtab markers. Reconcile the pair within the transition that changes reachability. A stale layout from an older app can be discarded on load without dropping note data.

The existing operation ID deduplicates retries. Image reads still require a live, focused editor with an unchanged selection and document. Restoring focus and DOM selection on time relies on renderer event ordering and needs desktop tests. Pane activation must never transfer a queued edit or paste to the other note. A divider preview, active highlight, per-note heading and restored layout expose each visual change. Internal refs and the command queue have no separate user representation.

Deriving the pane order from side and focus, or rendering those IDs through separate keyed components, is equivalent when focus, selection and scroll are preserved. Assuming two roots fails for sibling pages. Assuming a single editor ref is stable fails when clicking the left editor and immediately undoing. Test a nested note beside its parent, close their root, restart, and verify that neither pane reappears. Test a delayed image paste across a focus change and a resize cancelled before release.
