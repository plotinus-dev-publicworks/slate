# Slate update semantics

This contract was defined before updater implementation and extended by [the 1.3 model](changes-1.3.md) and superseded for download/install policy by [the 1.6 model](changes-1.6.md). It extends the existing library contract without adding fields to the note database. Stable public downloads live in `plotinus-dev-publicworks/slate-downloads`. The source repository, `plotinus-dev-publicworks/slate`, builds and stages the assets independently of its visibility.

## State and derivation

- The installed application version and supported package type are immutable observations of the running binary. Windows NSIS installs and Linux AppImages support installation; development, unpacked, portable, and unsigned macOS builds expose an explanation and the download link.
- Checks run automatically at startup. Download and installation each require an explicit user action; there is no separate automatic-policy flag. One main-process coordinator owns a runtime snapshot: monotonically increasing revision, phase (`idle`, `checking`, `current`, `available`, `downloading`, `ready`, `preparing`, `installing`, `error`, `unsupported`), candidate release information or null, transferred/total bytes during a download, and an error or null.
- Candidate information is version, plain release notes and release date. `available`, `downloading`, `ready`, `preparing`, and `installing` require a newer stable candidate. Only the library's verified download event permits `ready`.
- The updater library owns its download cache and pending package. The UI must never persist a separate downloaded flag. On relaunch, the coordinator checks the feed again. An explicit Download update request lets the library validate and reuse any cached package; a separate restart click installs it.
- The main process owns at most one close intent `{id, kind: quit | update}`. IDs are freshly generated. The renderer owns its existing pending note commands and temporary closing overlay.
- Button eligibility, percentage, banner text and the current/latest version comparison are derived. Never persist them independently. Candidate data, errors and progress are not part of the note database.
- Public release authority is a stable published GitHub release and its matching update manifests/artifacts. Build IDs, temporary artifact URLs and publishing progress are internal deployment state.

## Transitions

| Action/event | Change and preconditions | Algebra |
| --- | --- | --- |
| Startup | Construct coordinator, subscribe renderer, then check once after library load on a supported package. | A second startup check while busy coalesces. |
| Check (Help, About, or startup) | From idle/current/available/error, clear stale candidate/error and begin one check. Unsupported builds retain their explanation. Ready/install preparation is not interrupted. | Repeated in-flight checks coalesce; order-dependent with download. |
| No newer release | Checking → current, clear candidate. Only accept the active operation's response. | Duplicate result is a no-op. |
| Newer stable release | Checking → available and capture candidate. Reject malformed, equal, older or prerelease candidates. Remain available until the user chooses Download update. | Duplicate result is a no-op. |
| Download | Available → downloading. Begin one library download for that candidate, only after the user chooses Download update. A repeated request does not start another transfer. | Idempotent while downloading; order-dependent with check. |
| Progress | Update transferred/total for the active downloading operation; clamp nonsensical values. | Latest active observation wins; irrelevant late progress is ignored. |
| Verified download | Downloading → ready. The updater has checked the package against feed integrity metadata. Remain ready until the user chooses Restart to update. | Duplicate terminal event is ignored. |
| Network/check/download error | Active operation → error, expose a concise message, discard the candidate and require a fresh check before another download. | Duplicate failure is ignored; Retry starts a new generation. |
| Click Restart to update | Ready → preparing; request a new update close intent. No installation yet. | Repeated click coalesces; invalid phases reject. |
| Normal close | Create a quit intent and ask renderer to finalize composition and flush. The first accepted intent wins; another normal close joins an update close rather than replacing it. | Duplicate close coalesces; competing intent kinds are order-dependent. |
| Renderer flush acknowledgment | Require the exact pending intent ID. After composition, window state and all accepted edits have been acknowledged by SQLite, accept one finish acknowledgment. | Duplicate/stale IDs are no-ops. |
| Update preflight | Require preparing and the matching acknowledged update intent. Create a consistent database backup. Only then enter installing and invoke silent quit/install/relaunch. | Consumed once; never commute with pending edits. |
| Flush or backup failure | Consume/cancel the matching intent, restore interaction, retain verified package as ready with a visible error. No installer invocation or automatic retry loop. | Repeated stale cancel is a no-op; retry is explicit. |
| Installer launch failure | If the app remains alive, restore ready with an error and normal close behavior. | One terminal outcome per attempt. |
| Renderer reload/crash | Invalidate pending close IDs. Keep durable notes; a live prepared update returns to ready. | Old acknowledgments cannot complete a newer intent. |
| User closes update dialog | Only dialog visibility changes. A download continues and a ready banner stays visible. | Idempotent; commutes with download progress. |
| Publication | Build/test an immutable version tag, stage its complete artifacts and metadata in a draft, then publish. | Same tag+same digests is idempotent; different bytes at an already published version reject. |

## Checkable invariants

1. There is at most one check/download operation and one close intent. Coordinator guards and close IDs enforce this, rather than UI disabling alone.
2. Only a supported installed package can invoke installation. There are no renderer-supplied feed URLs, executable paths or credentials.
3. A ready package belongs to the current newer stable candidate. Progress never makes a package ready.
4. Installation requires an acknowledged note flush and a successful backup. Neither a timeout nor an offline check may bypass those requirements.
5. Checks never start downloads. Verified downloads never start installation. Explicit Download update and Restart to update actions cross those boundaries. Ordinary quit never installs a ready package, and failed preparation requires another explicit restart request.
6. Equal/older/prerelease versions are not installed by the stable channel. Windows code-signing behavior remains the updater's default; current development packages are unsigned and rely on the HTTPS feed and package integrity checks.
7. Download/update failure does not mutate the library, clear pending text, or remove the working app.
8. The downloads repository receives only public distribution artifacts, update metadata, checksums, release descriptions and its own small publishing workflow. Source archives and Git history belong to the source repository.
9. One published version is immutable. Both platform manifests and their exact referenced binaries are staged before publication. SHA-512 update metadata and SHA-256 download checksums are generated from the same files.

## Effects, nondeterminism and reconciliation

- Checks, downloads and OS installer launches are asynchronous and can fail. Serialize library operations; use operation generations to ignore stale completion after failure/retry. Do not infer success merely from a resolved start call.
- Renderer subscription precedes its snapshot read; snapshot revision prevents an older read response replacing a newer event. The renderer holds a read-only mirror of main-process state.
- Offline startup produces a visible update error accessible from Help without blocking writing. No note content is included in update requests. A verified already-downloaded package can be installed offline after normal flush/backup.
- Closing finalizes text composition before flushing. A save failure cancels the exact close intent, allowing the existing save Retry and export controls to work. Concurrent further editing is disabled once the renderer enters its closing overlay.
- SHA/checksum failure is a download failure. The OS can still reject an installer or lose power after handoff; application-managed atomic replacement is delegated to NSIS/AppImage rather than claimed as an in-process guarantee. Backups provide recovery, not a promise of automatic rollback.
- GitHub API authorization for source and public publishing is separate. The release operator passes short-lived download capabilities for approved binary assets into the downloads workflow. Private source assets use the authenticated release-asset API. Public source assets use their unauthenticated download redirect. No persistent cross-repository token is embedded in the app or downloads repository. Expired capabilities fail the draft publication. Rerunning the operator obtains fresh URLs. Already published versions with different bytes reject.
- A new draft may have no Git tag reference until publication. A 404 from the tag endpoint alone does not prove the release is absent; draft reconciliation lists releases and matches the declared tag before deciding to create another draft.
- Only published stable versions are offered. Builds, source commits and drafts never trigger an app update. Publishing is a deliberate release step after checks.

## Single source of truth and visibility

The main-process snapshot is authoritative for update UI. The updater library is authoritative for the verified package cache. SQLite acknowledgment is authoritative for saving; backups are consistent snapshots. The package's installed version and builder-generated feed configuration are authoritative. Update manifests must refer to the exact published assets. The same public repository constant/configuration is shared by package publishing, the update UI and deployment validation.

Help → Check for updates, About, and a sidebar status above On this device expose every user-relevant update phase, progress, error and available action. The sidebar shows Download update above On this device. A click starts progress below that button; completion changes it to Restart to update and leaves Slate open. A failed preparation remains visible for explicit retry. The compact status button exposes the same phase-derived action when the sidebar is hidden, and About/Help retains update details. Duplicate pointer clicks are ignored so a fast cached download does not turn the second click of a double-click into restart. In-flight operation IDs, snapshot revisions, integrity calculations and release transfer capabilities are intentionally internal. No work is computed without an observer or a declared internal purpose.

## Provably equivalent changes

- Rearranging update UI while preserving enabled actions and all phase/error/progress observations.
- Caching read-only snapshots by revision; coalescing identical requests during the same in-flight operation.
- Replacing the download transport with one that preserves candidate selection, integrity, terminal events and failure semantics.
- Changing archive layout while keeping installer identity, stable version, metadata references and library path unchanged.
- Retrying publication with fresh capability URLs when all immutable version/file digests are unchanged.

## Assumptions requiring concrete counterexamples

- Bypassing the close handshake: type a final character and immediately restart; it must survive.
- Treating a queued command as saved: hold a SQLite write lock, edit, then restart; Slate must stay open until saving succeeds.
- Treating a finished HTTP stream as ready: truncate or corrupt an update; installation must remain disabled.
- Dropping operation identity: fail check A, start check B, then deliver A's late result; B must retain authority.
- Accepting stale close acknowledgments: cancel close A, begin B, deliver A's acknowledgment; B must not close.
- Installing on normal quit: download, choose Later, then quit; the update must not silently run.
- Reusing a short-lived release URL: delay the public publishing job beyond its expiry; it must fail safely and obtain a fresh capability on retry.
- Overwriting a published version: publish v1.2.0 with different binary bytes; the publisher must reject and require a new version.
- Calling the ZIP build an installed updater: run an extracted portable folder; show the installer download route instead of attempting replacement.

- Draft lookup by tag: create a draft with a new tag but do not publish; tag lookup can return 404 while the draft and uploaded assets already exist. The publisher must discover and resume that draft.
