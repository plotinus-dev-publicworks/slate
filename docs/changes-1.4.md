# Slate 1.4 semantic model

Defined before implementation; extends the library and update contracts.

## Independent state and derivation

- Schema 3 retains the existing persistent values. `workspace.scope` is now `recent` or `group:<id>`. `workspace.query` is the last global-search query, independent of sidebar navigation and the collection's own query. No persistent dialog-open flag is added.
- Existing `prefs.sidebar` and `prefs.focus` determine actual sidebar visibility (`sidebar && !focus`). The back/forward icon and accessible expanded state derive from that visibility. UI sizes, left insets, and the title divider are design constants; editor font preferences remain authoritative.
- Pinned and Recent are derived disjoint sequences of active notes within the selected sidebar scope: pinned notes first, then unpinned notes, each in existing edit-sequence order. A Pinned section exists iff its sequence is nonempty. There are no independently stored lists, counts, or section visibility flags.
- Search dialog visibility and the user's selected result ID are transient. Results derive synchronously from the current library and persisted query, include active and archived notes, and exclude Trash. The effective selection is the selected ID if still present, otherwise the first result or null. Snippets, highlights, result counts, and labels are derived, never saved separately.
- An empty disposable draft is derived: it is active, has no non-whitespace body or title in any of its revisions, and is being closed as an open note tab. Meaningful history protects a currently blank note. Group, pin, and daily metadata do not supply textual content. Existing blank closed notes are not swept on startup.

## Transitions

| Action/event | Changes and validity | Algebra |
| --- | --- | --- |
| Toggle sidebar | If visible, set sidebar false; otherwise set sidebar true and focus false. | Toggle is order-dependent, not idempotent; absolute preference setters remain idempotent. |
| Select group / Recent | Set normal scope. Clear collection as before, preserve global search query. Group must exist. | Setter is idempotent; order-dependent with opening another view. |
| Pin/unpin, edit, archive, trash, restore, move | Existing model transitions; derived sections/results update immediately. | Existing command algebra; no parallel membership mutation. |
| Open global search | Open one transient dialog without changing scope, sidebar visibility, active tab, or collection. Restore last search query. | Idempotent while open. |
| Type search query | Set workspace query only, through the existing ordered command queue. Recompute results and effective selection synchronously. | Absolute setter is idempotent, order-dependent with other query setters; commutes with unrelated metadata setters. |
| Arrow Up/Down | Move transient selection within current results, wrapping at ends. | Order-dependent; empty results are a no-op. |
| Click/Enter on result | Require a current result, open its note using existing OPEN rules, close dialog. Archived results remain archived. | Repeated open of same note is idempotent; different targets are order-dependent. |
| Escape, close button, outside click | Close dialog only, preserving query and library/navigation. Restore focus to a connected trigger; selection after successful open goes to editor. | Idempotent; commutes with persisted query acknowledgment. |
| Close note tab (X, middle click, menu, shortcut) | Finalize active editor composition before queuing CLOSE. At application time, close only currently open target IDs; delete qualifying empty drafts, their revisions, and saved views in that same transition. Repair active tab using existing fallback. Nonempty/named/history-bearing/archived notes stay in the library. | Idempotent after closure. Disjoint closures commute in resulting state under existing fallback. Order-dependent with edits; predicate uses current ordered state, never a stale UI empty flag. |
| Close app / update restart | Existing save-and-backup handshake; no implicit tab-close cleanup. Open blank drafts persist when the app closes. | Existing close-intent ordering and deduplication. |
| Migrate schema 1/2 to 3 | Preserve text, history, groups, tabs, views, query, and existing schema-2 appearance. Apply legacy schema-1 appearance/collection conversion, normalize obsolete all/pinned sidebar scopes to recent, increment sequence once. Back up original DB, then atomically save. | Idempotent after migration; failure leaves original payload authoritative. |

## Checkable invariants

- Pinned and Recent IDs have empty intersection; their union is all active notes in the current scope. Hidden Pinned means its computed list is empty.
- Global search never mutates sidebar scope/collection and never searches Trash; choosing a result uses its immutable ID, not result index or display title.
- Effective search selection is null or a member of the current result set. Library changes cannot activate a stale search result.
- CLOSE can delete only an open, active draft for which every historical body/title is blank. Ordinary permanent PURGE still requires Trash. Missing/closed IDs cannot delete an unrelated library note.
- Empty-draft deletion, revision deletion, tab fallback, view cleanup, and command deduplication commit in one SQLite transaction. Failed storage retains the ordered optimistic operation and retry uses its exact ID.
- No startup sweep, dialog dismissal, app quit, or update effect deletes empty drafts. Old backups may retain copies, as with existing permanent deletion.

## Effects, nondeterminism, and authority

SQLite remains authoritative; the renderer uses the same reducer and ordered optimistic queue. Search has no asynchronous index, debounce, or network response that could supersede a newer query. Selection is reconciled by ID on every render. Pending editor input must be finalized before CLOSE enters the queue; edits already queued precede draft classification. Storage failure/retry preserves order and never substitutes a stale emptiness result. Migration is version guarded, backed up, and atomic. The updater contract is unchanged.

Dialog opening/closing restores focus only to connected elements, so choosing a result cannot refocus an unmounted editor or trigger. All visible navigation, query changes, list membership, search results, draft removal, and errors reach the interface. Command IDs, migration sequence, derived predicates, and integrity bookkeeping are intentionally internal; no unused persistent state is added.

## Provably equivalent changes

- Changing layout/font constants while retaining specified readable sizes, left alignment, divider, and available actions.
- Rendering pinned/recent from filtered projections or equivalent indexes with identical membership and order.
- Caching search/snippets by immutable library state and query; recomputing effective selection by ID.
- Replacing modal input adapters while preserving query, keyboard selection, focus, and OPEN behavior.
- Retrying the same atomic CLOSE operation ID after a lost acknowledgment.

## “Trust me” changes requiring a breaking scenario

- Defining empty using only current text: write a paragraph, erase it, close; its history must remain recoverable.
- Deleting by rendered emptiness: compose final text and close immediately; accepted input must survive.
- Running cleanup on app quit: leave a blank draft open, quit/reopen; the tab must return.
- Deleting closed IDs: close a blank draft, recreate that ID externally, retry the original operation; deduplication must prevent deletion of replacement data.
- Keeping selected result by index: select the second match, edit or remove the first; Enter must still open the selected note, or reconcile to the first remaining result if that note disappears.
- Reusing global query to filter sidebar: search inside a group, dismiss search; the same group and both sidebar sections must remain.
- Excluding pinned notes from the model's general Recent search: this would change group/search behavior elsewhere. Only the sidebar projection separates them.
