# Red Thread — Final App Mark

Slate 1.1 uses this refinement in the top-left titlebar beside `slate.`, as well as the loading screen, empty workspace, and About dialog. The desktop/taskbar/executable icon uses the closed tablet still.

The four lines deliberately differ:

1. Long, loose loops with tall ascenders and a sweeping ending.
2. Tighter angular strokes, smaller spacing, and a clipped right edge.
3. A broad initial flourish, deeper descenders, and a taller italic rhythm.
4. A short, relaxed closing line with low loops and a light trailing stroke.

Stroke weights and writing speeds also vary. Each stylus uses its ink path as its authoritative motion curve. No readable words are drawn.

The approved behavior remains: the cover folds behind once in 2.4 seconds, leaving one stationary slate. Only handwriting repeats, on a 5.2-second cycle. Reduced motion shows a completed still. The note library and persistence rules are unaffected.

`index.html` is a self-contained interactive preview. `slate-red-thread-writing-only.gif` shows the steady loop, while `slate-red-thread-foldback-once.gif` demonstrates the one-time opening. The production SVG is generated identically into `src/assets/slate-red-thread.svg`.

The current generators are `scripts/build-red-thread-foldback-logo.mjs`, `scripts/render-red-thread-foldback-logo.mjs`, and `scripts/export-app-icons.mjs`. Rendered motion checks are recorded in `preview-checks.json`. Native Electron tests verify that the header image visibly animates and that About uses the same asset.
