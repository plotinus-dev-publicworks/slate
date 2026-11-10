# Slate 1.3 semantic changes

Defined before implementation. The library model remains authoritative; no new note text or history copies are introduced.

## State

- Schema 2 adds `workspace.collection`: null, or `{kind: trash | archive, query: string}`. This is independent of the last active note/tab and the sidebar's normal scope/query. The collection's virtual tab, filtered rows, counts and return target are derived and never stored separately.
- Normal sidebar scopes are recent/all/pinned/group. Trash/archive membership remains derived from each note's lifecycle; a collection does not own notes.
- A note-action target is derived: use an explicit row/context target, otherwise the visible note, otherwise null while a collection is open. Never use the hidden return tab as an implicit edit/lifecycle target. Note-only actions without a visible target show an instruction; input editing still acts on the focused native input. Find focuses the collection search while that view is open.
- New libraries default to paper, monospace, 18px. Editor colors derive from theme: black on paper, light text on dark backgrounds. Font stacks and colors are design constants, not parallel preferences.
- Schema-1 migration changes only fields that equal old defaults (sans→mono, 16→18; the complete legacy dark/sans/16 profile adopts paper). Other appearance choices remain. It maps an old trash/archive sidebar scope into a collection, preserving that collection's search while returning the sidebar to recent. Notes, groups, revision IDs, tabs and saved note views remain intact.
- Automatic update policy is immutable per running app. The coordinator's existing candidate/phase/progress/error remain its only runtime authority. There is no independent sidebar download flag. Cached packages remain owned by electron-updater.

## Transitions and preconditions

| Event/action | Effect and validity | Algebra |
| --- | --- | --- |
| Open Trash/Archive | Set collection kind and clear its search when changing kind. Leave sidebar scope/query and note tabs unchanged. | Same kind is idempotent; switching kinds is order-dependent. |
| Search collection | Change only the open collection's query. Requires an open collection. | Absolute setter is idempotent; commutes with unrelated preferences. |
| Close collection | Clear collection and show the last active note, or the functional empty workspace. | Idempotent. |
| Open/create/daily note | Clear collection and use existing tab rules. | Existing ordering and validity rules still apply. |
| Select a normal sidebar scope | Set its scope/query and close the collection. Collapse/resize setters do not close it. | Absolute setters remain idempotent. |
| Restore/purge from a collection | Use existing lifecycle/purge transitions. Derived rows/counts update; sidebar membership stays consistent. Permanent deletion retains explicit confirmation. | Existing lifecycle semantics; purge still requires Trash. |
| Migrate schema 1→2 | Validate migrated state, back up the old database, atomically save schema-2 snapshot with one sequence increment. Reject unknown schemas or backup/write failure without replacing the old payload. | Idempotent after schema bump; order-dependent with opening the library. |
| Startup or manual update check | Perform one check. A newer stable candidate automatically starts one background download. | Repeated active checks coalesce. |
| Verified download | Enter ready, then automatically request the existing save/backup/install handshake. Only the current client's verified completion can do this. | Consumed once; stale events cannot install. |
| Save/backup/install failure | Retain ready with an error; stop automatic retries. The user can save/retry and request restart explicitly. | No retry loop; repeated stale failures are ignored. |
| Installer handoff | After matching close acknowledgment and backup, install silently and relaunch. | One handoff per accepted intent; no bypass of the existing guards. |

## Invariants, effects and authority

- A collection must be null or a valid tagged record. Its query exists only with its kind. The sidebar never stores trash/archive as a normal scope. Model validation enforces this on load and in tests.
- Migration runs before any renderer commands. A consistent schema-1 backup precedes the transaction. A failed migration closes the database handle and leaves the previous snapshot authoritative.
- Stored user text is never removed because it resembles old welcome copy. New libraries start with a blank note; only application-owned placeholder/marketing UI is removed.
- Background downloading permits normal editing. Preparing installation finalizes composition, freezes new edits, flushes pending commands, and backs up before handing off. A failure restores interaction and exposes a retry. The same close intent IDs and stale-result guards remain authoritative.
- Automatic actions are scheduled after their preceding transition and recheck client identity/phase. A simultaneous manual action cannot start a second download or install. Closing during an unfinished download does not invoke an unverified installer; the next launch checks and validates the cache normally.
- Sidebar update text, progress bar and dialog all mirror the same coordinator snapshot. Update availability is visible above On this device; progress is below that button. Unsupported packages expose the installer link. Errors and paused ready packages remain observable.
- Theme contrast is checked using computed editor foreground/background. Black text is used only on the light theme. No stored color can drift away from its theme.

## Provably equivalent changes

Rearranging collection rows without changing order/actions; deriving the virtual collection tab from its tagged state; presenting the same update snapshot in sidebar or dialog; coalescing identical active checks; replacing theme constants while preserving the specified colors and contrast; migration retry after rollback.

## Assumptions requiring concrete counterexamples

- Old defaults lack provenance: someone who deliberately chose sans/16 cannot be distinguished from someone who never changed it. Those exact legacy values adopt the new defaults once; choosing them again under schema 2 persists normally.
- Reusing sidebar scope for Trash: select a group, open Trash, then close it; the original normal sidebar navigation must still be present.
- Automatic install on an HTTP finish: corrupt the package; no restart may occur before the library's verified event.
- Automatic preflight retry: hold a database lock while a download completes; Slate must stay open and let the user recover, without a restart loop.
- Overwriting existing welcome notes: edit a pre-created welcome note and upgrade; that text and its history must remain unchanged.
