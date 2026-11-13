# Slate 1.7 subnote model

Defined before implementation. [The 1.7.1 extension](changes-1.7.1.md) supersedes the initial blue styling with theme-derived page presentation; the hierarchy and persistence model below stays authoritative. Notes form a forest, with independent text/history per node. Existing saving, compact edits, bounded caches, and click-controlled updates remain intact.

## Independent state and derived values

- Schema 4 adds `note.parentId` (null or an existing note ID). Parent links are the sole hierarchy authority. They must form an acyclic forest. Child lists, ancestor paths, depths, roots, child counts, and sidebar rows are derived; no duplicate membership lists are stored.
- Root notes own group membership and pinning. Children store groupId null and pinned false; their group is derived from the root. Pin/move-to-group actions on a child address its root and are labeled as parent actions.
- Each node retains its own lifecycle. Effective lifecycle is the strongest restriction on its ancestor path: Trash, then Archive, then active. Archiving/trashing a parent hides its branch without overwriting children's independent lifecycle choices. Restoring a node also restores its ancestor path as needed. Purging a visibly trashed node deletes its entire subtree after explicit confirmation.
- `workspace.tabs` and `workspace.active` remain the ordered open root tabs and selected root ID. `workspace.subtabs[parentId]` contains ordered open immediate-child tab IDs plus `active` (a child ID or null for the parent's main note). An empty record is omitted. The edited note is derived by following selected child tabs from the active root. Each parent's remembered selection persists while another root is selected.
- `workspace.expandedNotes` is a canonical sorted set of expanded sidebar node IDs. Closing a tab does not delete a nonempty note or collapse its library branch.
- Family recency is the maximum edit sequence of nontrashed descendants, derived from notes. Child tab/sidebar sibling order starts in creation order; open child tabs can be reordered independently. No duplicate root edit timestamp is stored.
- New sidebar width defaults to 320px and can be resized from 240–520px. Legacy default 248px becomes 320px once; other deliberate widths remain within the supported range. Blue bordered child tabs below the header use separate theme constants from the neutral top tabs.

## Transitions and validity

| Action/event | Effect and preconditions | Algebra |
| --- | --- | --- |
| NEW root | Existing new-note behavior, with parentId null. | New IDs make repeated gestures distinct; ordered. |
| NEW subnote | Require an active parent path. Add an independent blank child, open root/ancestor/child tabs, select its exact body, and expand ancestors. | Ordered, not idempotent as a gesture. |
| OPEN note | Require nontrashed effective lifecycle. Open root and all path tabs, select the exact note's main body, expand ancestors, clear collection view. | Same target is idempotent; targets are order-dependent. |
| FOCUS_TAB root | Require an open root. Restore its remembered selected subnote path and reveal that path. | Idempotent for unchanged state. |
| Select main/child subtab | OPEN the exact corresponding node. Its deeper tabs remain open but its own main body becomes selected. | Same ordering as OPEN. |
| CLOSE root/child tab | Finalize the active editor if the closing tab contains it. Remove only the open tab reference; select the right/left sibling or parent main body. Empty active leaf drafts can be removed under existing history protection; a note with any child is protected from empty-draft disposal. | Idempotent after closure. Disjoint branches commute; ancestor/descendant closures can be order-dependent because removing the last empty child can change parent draft eligibility. |
| REORDER | Move an open root or sibling-child tab within its own tab list. Cannot reparent. | Absolute position is idempotent; different reorder operations can conflict. |
| TREE_EXPAND | Set expansion for an existing node; do not change the active document. | Absolute setter is idempotent; independent node setters commute. |
| REPARENT | Require active source/destination, reject self/descendant targets. Move a branch under another node or promote it to a root. The branch follows its new root's group; promotion retains its former effective group and starts unpinned. Repair open tab ownership and preserve the active document where possible. | Same-parent is a no-op; conflicting moves are ordered. |
| PIN/MOVE group | Address the root of the target; metadata is not duplicated into children. | Existing absolute-setter semantics. |
| STATUS | Change the target's own lifecycle. Nontrash restoration unblocks ancestors as needed. Trashing closes every affected tab and repairs selection. Descendants' own lifecycle values remain unchanged. | Absolute target status is idempotent once the path is unblocked; parent/child lifecycle operations are order-dependent. |
| PURGE | Require effective Trash. Remove target and all descendants, revisions, views, expansion IDs, and open-tab references atomically. | Missing target is a no-op; related deletions are ordered. |
| Search/link/daily open | Resolve the immutable target ID, then use OPEN, including its ancestor path. Search includes active/archived subnotes with a path label. | Existing matching semantics; no asynchronous index. |
| Export all | Snapshot and flush as before. Use derived group/lifecycle and ancestor folders to preserve hierarchy in exported paths. | Export is an independent snapshot, not a note authority. |
| Migration 1/2/3→4 | Back up original database, preserve all note/history IDs and content, add null parents and empty subtab/expansion state, retain legacy appearance/view migrations, widen only the legacy default sidebar. Commit atomically with one sequence increment. | Idempotent after schema bump. Failure leaves original payload authoritative. |

## Checkable invariants

1. Every parent exists, no node is its own ancestor, and every node reaches one root. Child group/pin fields have their canonical unused values.
2. Root tabs are unique nontrashed roots; active is an open root or null iff none. Every subtab ID exists, belongs directly to that parent, and is not effectively trashed. A selected child must be in that parent's open list.
3. The derived active document exists, belongs to the selected root, and is not effectively trashed. No independently stored active-child copy exists.
4. Purge removes a complete subtree; no dangling parents, selections, tabs, views, or expansion IDs survive. Empty-draft cleanup never removes a parent with children.
5. Root/sidebar children and nested tab rows derive from the same parent links and open-tab records. Counts, paths, inherited group, and effective lifecycle are never separate mutable facts.
6. Text, history, selections, lifecycle, and hierarchy changes use the existing pure reducer and ordered SQLite transaction/deduplication. Cache invalidation follows each copy-on-write note mutation; a working map cannot retain a stale hierarchy index.

## Effects, reconciliation, and visibility

There is no network hierarchy effect or background index. Geometry/virtual-list updates affect only mounted rows. Opening a child expands its ancestors; a later explicit collapse may hide its sidebar row while leaving its editor open. Every parent/child operation and recovery error reaches the UI. Revision source identity, derived hierarchy caches, and command IDs are intentionally internal. Export paths expose hierarchy without introducing a filesystem binding. App close/update flushes persistent root/subtab order, selections, expansion, and views without treating them as tab-close gestures.

## Provably equivalent changes

- Deriving child lists/paths from parent links or caching those derivations by complete immutable notes-map identity.
- Rendering the same flattened visible tree through virtual rows, preserving order, actions, counts, and selection.
- Styling child tabs independently while dispatching the same OPEN/CLOSE/REORDER commands.
- Sharing unchanged revision maps and retaining byte-bounded text caches.
- Projecting root-only states back to the 1.4 model, excluding the new default width and schema fields, for existing behavioral observations.

## “Trust me” assumptions requiring breaking scenarios

- Treating active root as edited note: select a child and type, undo, export, or close; only that child's body/history may change.
- Storing both a child list and parentId: move a branch, restart, and verify there is exactly one owner.
- Ignoring cycles: move A beneath A's grandchild; reject atomically.
- Empty parent cleanup: close a blank parent containing a written child; every child must survive.
- Overwriting descendant lifecycle: archive a child, trash/restore its parent; the child must remain archived.
- Ignoring inherited Trash: search/open a child whose parent is trashed; it must be recoverable through Trash, not silently editable.
- Reordering changes parentage: drag a subtab across parents; ignore it unless an explicit reparent action is used.
- Assuming old width has provenance: a deliberate 248px width cannot be distinguished from the former default. Only that exact value is widened once.
