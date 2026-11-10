# Slate 1.5 optimization contract

Defined before implementation. This is a bounded optimization of the existing Electron architecture. Database schema, note/history semantics, save acknowledgment, operation deduplication, and the update handshake are unchanged. Full history remains loaded; asynchronous on-demand history is a separate storage design change.

## State and authority

- Existing logical state is unchanged. SQLite remains authoritative; renderer state is the ordered optimistic mirror. No new persistent preference, flag, index, or parallel note body is introduced.
- An EDIT command may carry either legacy full text or an ordered array of nonoverlapping replacements `{from,to,insert}` against its exact base revision. Compact replacements are transport data, not a second text authority. Both forms produce the same canonical revision, text, selection, recency, and sequence.
- The reconstructed-text cache is disposable, process local, keyed by revision ID plus frozen source identity. It is bounded by both 32 entries and 8 MiB of accounted UTF-16 text bytes. Entries larger than the byte budget are not retained. Eviction cannot remove stored history.
- Derived metadata caches are weakly keyed by current immutable note or notes-map identity. Cached excerpts and link IDs are detached from the full source string; oversized derived values are not retained. They are never independently mutable or persisted.
- Virtual-list scroll/range is transient presentation state. At most a viewport plus overscan is mounted for long lists. The complete ordered result IDs remain derived from the current library/query. Selection is by note ID, never by rendered position. Short lists retain their existing layout.

## Transitions

| Event | Changes and preconditions | Algebra |
| --- | --- | --- |
| Compact EDIT | Require the exact current base, valid integer UTF-16 ranges in ascending nonoverlapping order, and string inserts. Apply all replacements atomically and normalize inserted line endings. Reject ambiguous full-text-plus-replacements payloads. | Order-dependent with edits/history; existing operation-ID retry is idempotent at storage. |
| Metadata/cursor/preferences change | Apply the same transition while sharing untouched maps. A logical no-op returns the original state and sequence. | Same algebra as 1.4; sharing is physically observable only in benchmarks. |
| Cache read/miss/evict | Resolve exactly the same immutable text/metadata; update or evict disposable entries within budget. | No logical mutation; hit/miss/eviction are equivalent for returned values. |
| Scroll/resize list | Derive visible range and mount that range plus overscan. | Latest geometry wins; no library mutation. |
| Search keyboard selection | Update selected ID, scroll its row into the viewport, reconcile range before presentation. Query changes reconcile missing selection to the first result. | Existing selection/open semantics; not limited to currently mounted rows. |
| Save failure/retry/close/update | Same ordered commands and acknowledgment rules. Compact queued edits retain replacement data and their original base/ID. | No debounce, coalescing of history, or weakened flush guarantee. |

## Invariants and effects

1. A compact edit and equivalent legacy edit yield identical logical state and revision encoding. Invalid ranges or stale bases produce no partial changes.
2. Shared maps are never mutated: clone on first write. Old states and frozen revision records remain intact. No-op sequence behavior matches the previous implementation.
3. Cached bytes never exceed the declared budget; entry count is bounded. Stats are diagnostic observations, intentionally internal. Cache eviction preserves every historical version in SQLite/model state.
4. Memoization is based on immutable source identity and all relevant inputs. It cannot return stale titles, membership, links, counts, previews, or search results.
5. Long-list virtualization preserves order, actions, drag/drop, counts, and accessible selected IDs. An offscreen keyboard-selected search result becomes mounted and visible. There is no arbitrary result cap.
6. Performance evidence distinguishes compact command bytes, JS heap, whole-process memory, allocation/time, and mounted DOM rows. Synthetic/Linux measurements are not claimed as Windows savings.

Renderer callbacks, IPC, SQLite retries, and layout observers retain their existing ordering. Derived work has no asynchronous search index; geometry notifications may change only mounted presentation. Benchmark libraries are disposable and never open the user's normal library.

## Provably equivalent changes

- Full-text and compact EDIT inputs with identical base/result/selection.
- Sharing untouched maps; cloning only a modified map; preserving no-op identity and sequence.
- Evicting/recomputing pure caches, or memoizing a derivation by complete immutable inputs.
- Mounting only visible rows while preserving access to the complete list through scrolling and keyboard selection.

## Assumptions requiring breaking scenarios

- Dropping base checks: queue two edits and replay a stale edit; it must reject rather than overwrite newer text.
- Reordering replacements: replace two disjoint regions including emoji; output and selection must match the full-text edit.
- Sharing a mutable map: edit/purge/rename, then inspect the prior state; it must remain unchanged.
- Counting cache entries alone: visit many large notes; accounted retained text must remain within the byte budget.
- Caching small string slices without detachment: a short title can retain a large reconstructed body; caches must avoid retaining that backing allocation.
- Virtualizing only currently visible results: navigate beyond the first viewport and press Enter; the intended immutable note ID must open.
- Claiming less whole-app RAM from smaller IPC messages: benchmark process memory separately; Electron's baseline remains.
