# Slate 1.6 updater model

Defined before implementation. This replaces the automatic-download/install policy from 1.3–1.5. Startup still checks for releases; downloading and restarting each require an explicit user action. Library state, schema, note/history semantics, save acknowledgment, and backup requirements are unchanged.

## State and derivation

The main coordinator retains its existing revision, phase, candidate, progress, and error snapshot. The immutable `automatic` policy flag is removed: there is one supported policy, automatic checks with user-initiated download and installation. No preference or persisted downloaded flag is added. The updater library owns its verified cache; SQLite remains the note/workspace authority.

Sidebar and compact status buttons derive their label/action from phase: available → Download update/download, downloading → disabled Downloading update, ready → Restart to update/install, preparing/installing → disabled progress, error → Retry update check/check. Percentage and ready eligibility remain derived. The sidebar and About/Help controls mirror the same main-process snapshot.

## Transitions

| Event/action | Change and preconditions | Algebra |
| --- | --- | --- |
| Startup or Help/About check | Perform one supported-package check, coalescing in-flight work. | Existing idempotence/generation guards. |
| New stable release | checking → available. Display its version and Download update. No download or restart is scheduled. | Duplicate terminal events are ignored. |
| Click Download update | Require available and its active updater client; begin one transfer. Editing remains available. | Repeated requests coalesce; order-dependent with checks. |
| Progress / verified completion | Accept only the current client's transfer. Verified completion enters ready and displays Restart to update; no close intent is created. | Stale/duplicate events are ignored. |
| Click Restart to update | Require ready; enter preparing and request the existing flush/backup close handshake. | Repeated requests coalesce; invalid phases are no-ops. |
| Flush + backup succeed | Install silently and relaunch after the exact close acknowledgment. | Existing single-use close-intent IDs; consumed once. |
| Flush/backup/installer error | Stay open, retain the ready package with a visible error, restore editing, require another explicit restart click. | No automatic retries. |
| Check/download error | Show the error and Retry update check. A successful fresh check offers Download update again. | New generation; late old results cannot advance it. |
| Close About/update dialog | Change dialog visibility only. User-started downloads continue; completion remains ready. | Idempotent; commutes with progress. |
| Ordinary app quit | Flush notes and quit. Never install a downloaded package. | Existing quit/close ordering. |
| Relaunch after downloading | Check releases again; an explicit Download update request lets the library validate/reuse its cache, then another explicit restart installs it. | No separate ready flag is persisted; cached bytes remain subject to verification. |

## Invariants, effects, and visibility

- A check result cannot call download, and a verified download cannot request installation. There are no automatic microtasks bridging those phases.
- The library's autoDownload and autoInstallOnAppQuit remain false. Progress alone cannot make an update ready.
- Download and restart actions use the same coordinator guards from sidebar, compact status, and update dialog; UI disabling is not the enforcement mechanism.
- Repeated pointer clicks with a browser click count greater than one are ignored by shared action buttons, preventing the second click of Download from becoming a restart if a cached transfer completes instantly. Single pointer clicks and keyboard activation remain valid; no timer or extra confirmation flag is introduced.
- Availability, progress, completion, failures, and recovery remain visible above On this device, or in the compact status control with the sidebar hidden. The ready state stays visible until the user acts or closes the app.
- Installation still requires the exact acknowledged flush and a fresh successful backup. A failure never bypasses these checks or loses pending text.
- Checks/downloads retain their existing network nondeterminism and generation reconciliation. Waiting in available/ready has no timer, retry, or deferred install effect. Internal cache validation and IDs are intentionally unexposed bookkeeping.
- Existing installed versions 1.3–1.5 retain their old policy while acquiring 1.6. The new policy applies after 1.6 is installed; changing the feed cannot retroactively change old running code.

## Provably equivalent changes

- Presenting the same phase-derived action in sidebar, status bar, or About.
- Rearranging status text/progress while preserving all observations and click boundaries.
- Coalescing duplicate download/restart requests in the same phase.
- Reusing verified cache bytes after an explicit download request.

## “Trust me” changes needing a breaking scenario

- Calling download from a check callback: leave Update available untouched; no transfer may start.
- Calling restart from verified completion: download, keep typing, and wait; Slate must stay open with Restart to update.
- Letting the library install on quit: download, quit normally, reopen; no installer marker/handoff may have occurred.
- Sharing a generic click handler without phase checks: double-click Download and deliver late events; it must create only one transfer and no restart.
- Bypassing preflight for the ready button: hold a SQLite write lock or block the backup path; the app must stay open and allow recovery.
