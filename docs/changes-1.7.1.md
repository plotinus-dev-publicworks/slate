# Slate 1.7.1 page navigation model

Defined before implementation. This changes presentation only; schema 4, note/history ownership, tab commands, persistence, and click-controlled updating keep their 1.7 semantics.

## State and authority

- The persisted theme preference and current system appearance remain the sole appearance authority. Subnote surfaces, borders, text, focus rings, and page accents derive from the resolved theme's existing tokens. No independent subnote palette or color preference is added.
- Active document, root, ancestor path, and sibling order derive from the existing library. They determine which page tab is selected and the direction of navigation; no extra selected-page state is stored.
- Transient rendering state is a previous visible document/root observation and at most one cancellable browser animation on the document body. It does not own content, editor history, focus, selection, scroll position, or navigation. It is intentionally not restored.
- The operating system's reduced-motion setting is an external observation, never a persisted duplicate.

## Transitions, invariants, effects

| Event | Effect and validity | Algebra/reconciliation |
| --- | --- | --- |
| Resolve/change theme | Recompute page styling from current theme tokens immediately, including system appearance changes. | Absolute, idempotent; does not navigate or animate the page. |
| Select another existing body in the same root | Existing OPEN/FOCUS/CLOSE semantics apply first. A small, brief perspective turn introduces the newly selected body when motion is allowed. Direction derives from the current shared parent's open-tab order, or ancestor depth when entering/leaving a nested branch. | Navigation stays ordered. New navigation cancels the previous animation; only the latest body is rendered. No outgoing content copy or completion callback changes library state. |
| First load, switch root, open/leave collection, invalid previous document | Show the current body immediately; reset the previous visible-document observation. | No introduction replay on startup and no animation of unrelated workspaces. |
| Type/undo/redo/rename, change theme, begin composition, focus or use pointer/keyboard in the editor | Cancel an in-progress turn; document changes alone never start a turn. | Input is immediate and never queued behind motion. |
| Reduced motion enabled, including during a turn | Cancel any running turn and show the static selected page. | Latest media observation wins. Reduced motion disables page motion, hover motion, and smooth reveal. |
| Animation finishes or component unmounts | Release animation resources; default untransformed document remains authoritative. | Cancellation/finish has no semantic callback. No animation object or persistent compositing layer is retained. |

Checkable rules: one animation at most, no persistent state/schema change, identical commands and settled content/selection/scroll, no initial-load/root-switch turn, no motion when reduced motion is requested, full theme-derived text contrast, accessible focus/selected state, and no fixed blue child palette. Page tabs remain below the heading with clear borders and a shape distinct from root tabs. Every navigation is visible immediately; animation is decorative and its resource bookkeeping is internal.

## Provably equivalent changes

- Computing identical resolved palette values through CSS variables or another dependency-correct derivation is equivalent when the resulting surface, border, text, and focus colors match.
- Refactoring page-tab markup is equivalent when its observable layout, accessibility, and dispatched commands are unchanged. The initial change from blue pills to themed pages intentionally changes presentation and is not an equivalence under the old visual model.
- Alternative animation bookkeeping is equivalent only when it preserves the same start/cancel/reduced-motion rules and visible transform. Animation completion has no library callback, so it cannot change settled note, history, selection, or scroll state.

## Assumptions requiring concrete scenarios

- Motion can own selection: rapidly click A, B, A and type; only A may receive input, without a delayed callback reopening B.
- Recreating the editor to animate it is harmless: save a cursor/scroll position, switch pages, reopen; positions/history must remain correct. The implementation must not add an extra remount.
- Theme matching means one fixed highlight: inspect Paper, Midnight, Forest and both system appearances; every surface/accent must follow that theme, with readable text and clear selected state.
- Reduced motion is startup-only: enable it during an active turn; motion must stop immediately and later switches must stay static.
