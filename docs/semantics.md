# Slate semantic contract

Branding note: the display name is Slate; the existing application ID and `Margin` data directory are retained for library compatibility. The final asset is concept 07, Red Thread, refinement 05. A shared Logo component places it in the titlebar beside the app name, loading screen, empty workspace, and About view. It folds behind once in a 2.4-second introduction, then freezes while four distinct handwriting paths repeat on a 5.2-second clock. Each stylus follows the same authoritative curve as its ink reveal. Stroke weight and timing are fixed per-line design inputs; no random state or readable text is introduced. All animation positions derive from renderer time, never persistent state. Preview controls are temporary. Note contents, undo history, recency, and persistence are unaffected. Reduced motion shows a completed still; desktop icons use the static closed pose. The current contract is `design/slate-logos/red-thread-v5/motion-model.json`. Package version is authoritative in `package.json` and injected into About by Vite.

This document describes the implemented library model. [The 1.3 extension](changes-1.3.md) defines collection views, the default appearance, and automatic updates. [The 1.4 extension](changes-1.4.md) defines independent global search, sidebar sections, and blank-draft closing. [The 1.5 optimization contract](changes-1.5.md) preserves that logical model while reducing allocations and mounted rows. [The 1.6 update policy](changes-1.6.md) retains automatic checks but requires separate user actions to download and restart. [The 1.7 subnote model](changes-1.7.md) adds parent links, per-parent child tabs, sidebar expansion, inherited lifecycle/group behavior, and branch moves. [The 1.7.1 presentation contract](changes-1.7.1.md) derives page tabs from the current theme and defines cancellable, reduced-motion-aware page turns without adding persistent state. `transition(state, command)` is pure: it reads no clock, generates no IDs, and performs no I/O. A command carries its unique operation ID, timestamp, type, and payload. EDIT accepts full text or validated ordered replacements against the exact base revision; both forms yield the same canonical revision. Invalid commands throw before changing authoritative state.

In-app update and close-handoff semantics extend this contract in [updates.md](updates.md). Update progress and package availability remain runtime observations, outside the persistent library.

The [split view contract](split-view.md) adds a second visible note, pane focus and divider position to the existing tab model.

[Keyboard navigation and commands](quick-actions.md) defines how [Go to Anything](quick-open.md), [navigation history](navigation-history.md) and [multiple cursors](multiple-cursors.md) interact with the current pane, selections and saved workspace.

## Independent logical state

`emptyState()` in `core/model.mjs` is the complete persistent schema. It contains notes, immutable revisions, groups, workspace, preferences, find/replace inputs, window geometry, and a monotonically increasing change sequence.

A note holds an ID, parent-or-null, root-owned group-or-null and pin flag, independent lifecycle, revision head, redo path, edit sequence/time, and optional daily-date key. Text and optional custom title are owned by revisions. Selection and scroll anchors are owned by the workspace's per-note view map. Top tabs are an ordered set of root IDs with one selected root. Per-parent ordered child tabs and a selected child-or-main choice determine the edited note by following that path; no second active-document field exists. Sidebar expansion is a sorted set of note IDs. The optional collection view owns only its kind and search query. The sidebar scope is recent or a group; its Pinned and Recent sections are disjoint derived sequences. The global-search query is independent of sidebar scope and collection query.

Children, ancestor paths, roots, depth, effective lifecycle/group, family recency, creation time, display titles, current text, group contents, Recent order, pinned lists, counts, links/backlinks, Markdown, and search matches are derived. No separate mutable text field, duplicate note-membership list, or editor undo stack exists. Weak caches and virtual list ranges are disposable derivations, never persistent authorities.

Transient focus, dialogs, menus, text composition, active drag, notifications, and in-flight effects are runtime state. They are intentionally not restored. System theme, display geometry, clipboard, files, timestamps and daily dates enter as external observations.

## Transition algebra

All user mutations enter one ordered command queue. One accepted command is one semantic transition. All changes within it are atomic. Storage deduplicates the exact operation ID, including retries after a lost acknowledgment. Repeating a user gesture generates a new operation ID.

- `NEW`: create a root revision/note, open/focus its tab, choose its sidebar scope. The independent global-search query is preserved. Order-dependent and not idempotent as a repeated gesture. Group must exist.
- `DAILY`: find/create the unique note for the supplied local date and open it. Idempotent for a fixed date. A trashed daily note must be restored first.
- `OPEN`: open the root/child path and select the exact target body, expanding ancestors. Idempotent for one target; order-dependent across targets. Target must exist and not be effectively trashed.
- `FOCUS_TAB`: select an open root and restore its remembered selected child path.
- `TREE_EXPAND`: absolute sidebar expansion setter for an existing note, independent of editor selection.
- `REPARENT`: move an active branch beneath another active note or promote it to a root. Reject self/descendant targets, repair tab ownership, retain the edited body, and derive group from the new root. Same-parent is a no-op; conflicting moves are ordered.
- `CLOSE`: remove currently open specified tab IDs and delete active drafts whose entire text/title history is blank, including their revisions and saved views. Other closed notes stay in the library. Repeating a close is idempotent. Separate closures are ordered because Reopen restores the most recently closed surviving tab first. Deleting the last blank child can also change parent eligibility. Parents with any children are protected. If active survives, preserve it; otherwise choose the first surviving tab to its right, then nearest left, then none.
- `REORDER`: move an open tab to an absolute index. Idempotent for an unchanged target/index; generally order-dependent with other workspace operations.
- `EDIT`: require the supplied base revision to equal the current head, normalize line endings to LF, create a revision, clear redo, update recency and selection. Order-dependent, not idempotent. Identical content is a no-op.
- `RENAME`: equivalent to editing the custom-title part of the current revision. Empty title re-enables automatic title derivation. Shares undo history with text.
- `UNDO`/`REDO`: move through the revision graph/redo path, restore transaction selection, update recency. Order-dependent, not idempotent when movement is available. A new edit clears redo without deleting abandoned revisions.
- `RESTORE_VERSION`: copy an existing same-note revision into a new revision. Previous history remains. Order-dependent.
- `VIEW`: set selection, text scroll anchor/offset, or editor/preview mode. Absolute setters are idempotent. Positions clamp to the current document and never split UTF-16 surrogate pairs.
- `PIN`/`MOVE`: address the target root; children do not duplicate group/pin metadata. Absolute setters. Idempotent and commute across independent targets. A move requires an existing group or null; metadata does not change editing recency.
- `STATUS`: set the target own active/archive/trash. Effective lifecycle is the strongest restriction on its path (Trash > Archive > active). Trash closes every affected root/child tab; archive retains tabs. Restoring a node unblocks ancestors but preserves independent descendant statuses. Absolute setters are idempotent after path reconciliation; related ancestor/child changes are ordered. Group, pin, and history survive.
- `PURGE`: requires an effectively trashed target. Deletes the whole subtree, revisions, views, expansion IDs, and tab references atomically. Absence is a no-op. Links in other notes remain visible as missing targets. Existing backups are independent snapshots.
- `GROUP_NEW`/`GROUP_RENAME`: require nonempty unique normalized names. Rename is idempotent for an unchanged value. Conflicting names reject; disjoint nonconflicting renames commute.
- `GROUP_DELETE`: reassign all members, including archived/trashed notes, to ungrouped; remove group; repair its sidebar scope. Idempotent. Does not delete notes.
- `SIDEBAR`, `PREF`, `FIND`, `WINDOW`: validated absolute setters, idempotent for unchanged values; independent field setters commute.
- The sidebar theme buttons set the existing `PREF.theme` to Paper or Midnight. Their pressed state comes from the saved preference, so neither is pressed in Forest or System. They use the same ordered save path as Settings. Repeating one choice adds no change, and alternating choices leaves the last one selected. Switching themes changes presentation while preserving note and workspace state.
- `COLLECTION`: open/switch/close a Trash or Archive workspace view, or change its search query. Opening a note or selecting a normal sidebar scope closes it. These navigation actions are order-dependent; collapse and resize do not affect the collection. Membership is derived from note lifecycle.

Menus, buttons and shortcuts dispatch these same transitions. App shortcuts have one routing function in `core/shortcuts.mjs`. Native Electron input is intercepted before menu/editor handling. The fallback DOM handler respects `defaultPrevented`. CodeMirror has no independent document-history extension.

## Invariants

`assertInvariants` checks schema version, normal sidebar scope, collection shape, an acyclic forest with existing parents, canonical child group/pin fields, unique valid root and immediate-child tabs, a valid derived active document, valid expansion IDs, current-revision ownership, revision ancestry with strictly increasing creation sequence, valid redo paths, group references/name uniqueness, daily-key uniqueness, valid lifecycle states, and clamped view positions.

Transitions preserve those rules through guards and atomic changes. The invariant checker runs on database load and throughout model tests, including seeded mixed action sequences. Single-process ownership is enforced by Electron's OS-backed instance lock. Merely hiding UI controls is not an enforcement mechanism.

## Authority and durability

One SQLite store is authoritative. Immutable revisions have their own rows. Root text is stored once; subsequent text is encoded as lossless prefix/suffix deltas. A disposable cache materializes text for views, bounded by 32 entries and 8 MiB of accounted UTF-16 text bytes per process. Immutable source identities guard cache validity. Untouched maps are shared; a map is cloned before its first write. Revisions and their nested data are frozen, including on load. Every historical version remains reconstructible. The remaining snapshot is a physical encoding of semantic state, not a second text authority. Revision insertion/deletion, snapshot replacement, and operation deduplication commit in the same SQLite transaction. WAL journaling and `synchronous=FULL` are enabled.

The renderer optimistically applies the same reducer and queues commands in order. It removes each queue head only on acknowledgment. A failed head blocks later commits while retaining their ordered optimistic changes. Retry resubmits the same operation IDs. Saved means the queue is drained, not simply that text appears on screen.

Normal quit finalizes composition, records window bounds, drains commands, then exits. Failed saving keeps the window open. Forced process termination restores the last durable state, potentially excluding still-pending input.

## Effects, reconciliation, and visibility

- Search and backlinks are computed synchronously from current state. No asynchronous index can race the query.
- Markdown is derived from current text, sanitized, and rendered without remote images or scripts.
- Import reads a batch in selected order and then creates independent notes. Read failure aborts the batch.
- Individual export captures the current text/title at invocation, including pending text if storage is failing. Export-all flushes first and captures a committed library snapshot. Exports never become note authorities.
- Backups use SQLite's consistent `VACUUM INTO` snapshots. Startup and five-minute checks create backups; ten automatic backups are retained. Manual backup flushes first.
- Recency uses command sequence, so wall-clock rollback cannot change edit ordering. Timestamps describe edits. Daily identity uses local date sampled when invoked.
- System appearance is derived from its latest observation; saved window bounds are validated against current displays.
- Unsupported/corrupt libraries produce a recovery message rather than an empty replacement library. The version-guarded schema-1/2/3→4 migration creates a consistent backup before an atomic snapshot change. It normalizes obsolete sidebar scopes and retains global search independently. It adds null parents and empty child-tab/expansion state, and widens the legacy default sidebar once. A failed backup or write leaves the prior payload authoritative. Reopening schema 4 is a no-op.
- Successful edits, metadata changes, navigation, and preferences affect their respective views. Save state, operation failures, and import/export/backup outcomes are visible. Checksums, transaction IDs, and request bookkeeping are intentionally internal.

## Equivalent implementation changes

Lossless revision deltas; alternative atomic storage layouts; disposable indexes with identical matching/order; dependency-correct caches; menu/button/shortcut adapters dispatching the same command; retrying an operation ID; reordering independent absolute metadata setters. These preserve settled semantic state, visible history, and effect contracts, not identical rendering latency.

## Assumptions that need counterexamples

1. Debounced commits: type and immediately close; all accepted input must return after successful normal quit.
2. Tabs own nonempty notes: close the only tab, reopen from the library; text must remain. Only drafts with no meaningful text/title history are discarded on tab close.
3. Clock sorting: edit A, move time backward, edit B; B must sort first.
4. History pruning: A → AB → undo → AC; AB must remain in version history.
5. Hierarchy duplication: reparent A beneath B and restart; A must have exactly one parent. Moving B under A must be rejected atomically. Groups themselves remain flat.
6. Recent excludes groups: moving into a group currently leaves the note in Recent.
7. Native editor history is sufficient: edit, restart, undo; history must survive.
8. Multiple writers are harmless: a second launch must focus the existing process.
9. Import creates a file binding: changing the original file currently leaves the imported note unchanged.
10. Deletion erases backups: an older snapshot intentionally retains its contents until rotation.
