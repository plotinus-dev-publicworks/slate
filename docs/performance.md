# Slate 1.5 performance measurements

The 1.5 model is defined in [changes-1.5.md](changes-1.5.md). The database schema, complete version history, save acknowledgment, retry/deduplication, and update preflight are unchanged. This pass reduces copying, bounds reconstructed text, shares untouched maps, memoizes derived work, and mounts only a viewport of long lists. Full history is still loaded; cold-history paging is a separate storage change.

## Desktop workload

Measured against the production renderer and desktop code from the immutable 1.4.0 tag, in the same Linux cloud desktop with the same Electron runtime and debugger configuration. These are unpackaged builds with real SQLite storage. Startup update installation is disabled automatically for development builds.

The disposable fixture has 1,224 notes: 1,200 ordinary notes and 24 notes with approximately 256 KiB of text and 16 edit revisions each. Both versions open the same active note, append 20 characters as separate editor transactions, and search for a term matching every note. Measurements follow explicit JavaScript garbage collection; they describe settled memory, not peak allocation or Windows Resource Monitor values. The sampled four Electron-reported processes were all readable. PSS apportions shared pages rather than counting each shared mapping in full.

| Metric | Slate 1.4.0 | Slate 1.5.0 |
| --- | --- | --- |
| Idle proportional process memory | 306–311 MiB | 270 MiB |
| After typing, proportional process memory | 341–342 MiB | 289 MiB |
| Search open, proportional process memory | 416–420 MiB | 309 MiB |
| Search open, renderer JavaScript heap | 34.6 MiB | 18.4 MiB |
| Mounted sidebar note rows | 1,224 | 20 |
| Mounted search results | 1,224 | 13 |

The search workload used approximately **26% less proportional process memory** than the mean of the two baseline runs. The complete result list remains accessible: the regression test navigates beyond the first 100 matches, verifies the selected accessible row exists, and opens it by immutable note ID. Cursor/edit input, normal close, storage failure/retry, backups, history, and updater checks are also exercised.

The baseline range comprises two runs. The final optimized numbers are one release-candidate run; an earlier implementation repeat showed the same direction of improvement. This is a synthetic large-library workload, not a promise of a particular percentage on another machine. Electron's fixed runtime footprint remains, and gains for a nearly empty library may be modest. See the separate Windows workload below.

Raw observations: [baseline 1](performance/1.5-before-1.json), [baseline 2](performance/1.5-before-2.json), [release candidate](performance/1.5-after.json).

## Model and command measurements

A separate Node microbenchmark performs 1,000 cursor-position transitions with 1,001 notes and 4,001 revisions. The previous reducer took 2,124 ms; the optimized reducer took 5.54 ms and shared its unchanged revision map. These are model-only timings, not end-to-end typing latency. [Before](performance/1.5-model-before.json) and [after](performance/1.5-model-after.json) record the exact workload.

For a fixed command fixture that appends one character to a 256 KiB note, serialized full-text transport was 262,294 bytes, compared with 192 bytes for the equivalent replacement command. Actual desktop edit commands in the stress test are also checked to contain replacements and stay below 600 bytes. Saved revision encoding and all recorded 1.4 state observations match. Smaller messages primarily reduce temporary allocations, IPC copying, and pending-command memory; they do not by themselves prove an equivalent reduction in whole-app RAM.

Reconstructed text is bounded by **8 MiB of accounted UTF-16 bytes and 32 entries per process**. This conservative accounting is not a measurement of V8's physical string representation. Active CodeMirror documents, database-loaded roots/history, and normal UI objects are separate allocations. Cached excerpts and link IDs are detached so short slices do not retain a large reconstructed backing string.

## Reproduction

Use Node 24+, Linux, a graphical display (or Xvfb), and installed Electron dependencies. Keep a built checkout of 1.4.0 at a separate path. The benchmark creates its own disposable library and does not use normal user data.

```sh
SLATE_BENCH_APP_ROOT=/path/to/slate-1.4 SLATE_BENCH_BASELINE=1 SLATE_BENCH_NAME=before npm run test:performance:desktop
SLATE_BENCH_NAME=after npm run test:performance:desktop
node scripts/benchmark-model.mjs /path/to/slate-1.4
node scripts/benchmark-model.mjs
```

Results appear in `test-results/memory-<name>.json`. CI runs the optimized functional workload and preserves its measurements; it does not enforce a fragile timing or whole-process RAM threshold. Semantic equivalence, cache budgets, compact commands, bounded DOM rows, and offscreen selection are asserted.

## Windows startup and memory

Enable **Measure startup and memory on the packaged Windows build** when dispatching **Build release**. The workflow records results in its summary and uploads the raw measurements as the `windows-performance` artifact.

For a local measurement on Windows, build or install Slate and run:

```powershell
node tests/windows-performance.cjs
# Or use an installed build
node tests/windows-performance.cjs 'C:/path/to/Slate.exe'
```

The benchmark alternates five new processes per scenario. One scenario has a new library and the other has 1,224 notes, including 24 large notes with edit history. Each launch uses a fresh disposable profile. Startup means launch to the visible editor as observed through Playwright. Memory is sampled four seconds later from Electron's Windows process metrics, without forced JavaScript garbage collection. The working set can count shared pages more than once. Private committed memory is a separate measure. The JSON and Markdown reports are written under `test-results/`.

### Slate 1.11.0 baseline

GitHub's Windows Server 2025 runner used Electron 42.11.18 and an Intel Xeon 6973P-C with four logical processors. Values are the median followed by the observed range. [Windows benchmark run](https://github.com/plotinus-dev-publicworks/slate/actions/runs/47585944047/job/145880857796)

| Library | Startup (ms) | Private committed memory (MiB) | Summed working set (MiB) |
| --- | ---: | ---: | ---: |
| Fresh library | 644 (589–789) | 135.6 (133.5–136.9) | 343.8 (341.5–348.5) |
| Large library | 1083 (1043–1138) | 219.8 (216.5–241.8) | 409.2 (404.8–423.9) |

The large fixture added 439 ms and 84.2 MiB of private committed memory at the median in this run. Windows file caches remained in their normal operating state.
