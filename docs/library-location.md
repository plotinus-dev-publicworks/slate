# Library folder selection

## State and authority

- The fixed Slate profile owns the selected folder and the last folder it left. A profile with an existing legacy database opens it. A fresh profile defaults to the operating system's Documents folder under `Slate`. The app lock and Chromium profile follow the fixed profile location. An older profile without a last folder can reopen its legacy default library when that database is available.
- The selected `library.sqlite` owns notes, images, revisions, operations, tabs, and preferences. The `backups` directory next to it holds retained snapshots. The path shown in Settings and Help is derived from the open database.
- The native picker and the existing close coordinator own the transient folder selection and switch intent. A folder swap and its error are runtime state. The group breadcrumb is derived from the selected note's effective group and its ancestors.

## Transitions

| Event | Change and preconditions | Replay and ordering |
| --- | --- | --- |
| First launch | Use the existing legacy database if present, otherwise open or create `Documents/Slate` and save the folder once it opens. | A saved choice takes priority on every later launch. An unavailable saved library enters recovery. |
| Open Settings or library folder | Read the current store path. | Read-only and repeatable. |
| Pick or cancel a folder | Require an idle picker and close coordinator. Cancel, or select the current folder, to leave the store and pointer unchanged. | Cancel and same-folder choices are idempotent. Concurrent pickers coalesce by rejecting a second request. |
| Choose folder | After picking a different folder, confirm a concrete action. For an unused folder, offer migration, an empty library, or cancel. For an existing library, confirm opening it. Flush pending edits with the exact matching close acknowledgment before opening, creating, or copying the database. Update the selected and previous paths together and reload the editor. | Order-dependent with edits, quit, and install. Cancellation at either prompt and reselecting the active folder are no-ops. The empty choice still requires an unused destination at commit time. |
| Reopen previous or default library | Require a distinct known folder with an existing database. Flush the current library and open that folder directly. | Switching back changes the last-folder pointer. A missing folder leaves the current view intact. |
| Migrate library | Flush the source, snapshot SQLite, copy retained backups, open the copy, and replace the pointer. A destination initialized with at most one blank draft may be reused after its database and backups move intact into a dated sibling folder. | Ordered after edits. Repeating against the now active folder is a no-op. A destination with content, history, attachments, groups, archive, or Trash entries rejects migration. |
| Restore from backup | Select a closed SQLite snapshot. Preview its file and note count read-only, then confirm restoring a separate library. Flush the current workspace, copy and validate the same snapshot in a fresh folder, and open the copy. | Cancel leaves the active library alone. A changed, corrupt, or unsupported snapshot fails. The previous library remains available even if the app quits during restore. |
| Error, crash, or retry | Report save, copy, and destination failures. Keep the previous pointer until the destination opens successfully. On startup, an unavailable selected folder offers retry, default folder, or quit. | An interrupted copy can leave files in the destination. Slate retains the source and requires an explicit selection to open any copy. |

## Invariants and effects

- A migration uses SQLite's consistent backup, including committed WAL-backed edits. It keeps the source library and preserves the original files of an eligible blank destination before installing the copy. A failed switch attempts to put archived files back in place. If an interruption prevents that, their archive is retained. The pointer changes only after a candidate library opens successfully.
- The folder choice survives restart independently of the library it points to. SQLite owns validation and durability for each library. One Slate process per profile is enforced by the fixed app lock. External programs concurrently modifying another profile's library or replacing its files are outside that lock.
- File pickers, storage availability, pending writes, and app close or update requests can arrive in different orders. One close intent holds the operation until the renderer has flushed. A completed switch reloads the renderer from the destination. Failure leaves the editor on the source and exposes the error. Staging files and intent IDs are internal.
- Restore writes only into a newly created folder under the current library. The backup and current database are preserved. The pointer changes only after the restored copy has passed validation and opened. The new location and **Open previous library** make the resulting switch visible and reversible.

## Equivalence checks

- **Equivalent:** Restyle the picker controls, derive the displayed folder from the open store, or change the snapshot staging filename while preserving the same selection, errors, and commit order.
- **Requires a breaking scenario:** Copying the live database file must be tested with a committed edit still in WAL. Publishing the pointer early must be tested with a failed copy. Eligibility for reuse must be tested with a visually empty library that has history or notes in Trash. Reusing the current editor after a switch must be tested with different note IDs and a pending edit. Falling back automatically must be tested with a temporarily disconnected drive.
- **Restore counterexamples:** A backup can change while confirmation is open, or the profile can fail to save its updated location. Both failures leave the current library active. Restoring after an edit leaves that edit in the previous library, even when the selected snapshot predates it.
