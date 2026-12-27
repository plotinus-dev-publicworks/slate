# Multiple cursors

## State and authority

Each note's saved view owns its directed primary selection, `anchor` and `head`, and an optional `extra` array of directed ranges in document order. A caret is an empty range. A missing array means a single selection, which preserves existing schema 4 libraries. Each revision stores these same values immediately before and after its edit. The primary index, cursor count and highlighted text are derived. CodeMirror draws the ranges and translates input into one transaction. It has no separate undo stack.

## Transitions

Commands apply to the focused editable note. Selection gestures are order-dependent. They change the view without changing note contents, history or recency.

- **Ctrl/Cmd+D** selects the word at a caret, then adds the next matching occurrence of the selected text, wrapping once. A whole word matches a whole word. A selection of part of a word matches that text. Already selected occurrences and hidden image references are skipped. No match is a no-op.
- **Alt+click** adds a range at the click using CodeMirror's selection rules. A normal click replaces the set.
- **Ctrl/Cmd+Shift+L** splits each selected range into its intersections with the lines it touches. Newlines are excluded, interior blank lines get carets, and an end exactly at the following line's start excludes that line. Direction and the primary end are retained. Splitting again is idempotent.
- **Escape** or the single-cursor menu action removes secondary ranges, then collapses any remaining selection on the next invocation. A single caret is unchanged.
- **VIEW** replaces all ranges when given a primary position. A scroll or preview change alone preserves them. Repeating an absolute view is idempotent. Independent notes' view changes commute.
- **EDIT** requires the current base revision. All replacements use positions in the same original text. Typing, cutting, pasting or deleting at several ranges is one edit. Copy collects selected text in document order, or whole lines when all ranges are carets. Text paste distributes matching line counts across ranges, otherwise CodeMirror repeats the clipboard contents. Pasting an image inserts references to the same stored image at each range.
- **Undo and redo** restore the corresponding full selection with its text. Edits and undo are ordered. Repeating a user gesture creates a new operation, while replaying an already committed operation ID is idempotent. Switching notes, panes or sessions restores that note's view.

## Invariants, effects and visibility

All positions are UTF-16 offsets within the corresponding document. Incoming positions clamp to the document and cannot split a surrogate pair. Secondary ranges cannot overlap each other or the primary range. Duplicate carets are removed. Clamping on a shorter version keeps the primary range and drops conflicting secondary ranges. Loading a library edited by an older client also clamps stale extra ranges. An empty secondary list is omitted. Revision snapshots freeze nested arrays and ranges.

The active editor displays all selections. The status bar shows the cursor count for multiple ranges and the position of the primary range. Selection storage and command deduplication are internal. A delayed image read must still target the same editor, document and selection set before committing. A changed selection cancels that paste with a message. The existing queue saves selection changes in order with edits and drains at normal quit.

Serializing the primary range separately is equivalent to storing an ordered list plus its primary index when ordering, identity and direction survive the conversion. The renderer's focus and clipboard event timing require desktop tests. Select the last and first occurrences of a word, type once, restart, undo and verify both ranges. Jumping to one location must discard extra cursors. A paste delayed across a cursor change must never edit the newly selected text.
