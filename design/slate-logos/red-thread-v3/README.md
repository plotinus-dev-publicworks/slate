# Red Thread — Fold Back, Stay Open

**Archived refinement.** The current version is `../red-thread-v4/`, with cursive scribbles replacing the readable words.

Current logo refinement, following the user's correction: the front cover folds completely behind the tablet, leaving one visible writing surface. Opening happens once. Only writing repeats afterward.

Open `index.html` for the continuous interactive preview. Its Replay opening button explicitly restarts the introduction; ordinary writing-loop restarts never do.

## Timing

- Introduction: 2.4 seconds, played once and frozen. The ribbon loosens, the cover folds 360 degrees around the binding to the rear, and the view settles on one slate.
- Writing: a 5.2-second cycle, beginning after the introduction. A stylus writes three lines, holds, and clears the text.
- After the introduction, the cover, binding, ribbon tab, body, and framing stay fixed.
- Reduced motion shows the completed open tablet as a still.

The motion contract is `motion-model.json`. Only elapsed time, pause state, and preview background are independent. All poses and glyph visibility derive from that clock. Note data and workspace persistence are unaffected.

## Files

- `slate-red-thread-foldback.svg`: production animation; one opening followed by indefinite writing. The same file is generated into `src/assets/slate-red-thread.svg` for the app.
- `slate-red-thread-writing-loop.svg`: begins already open and only loops writing.
- `slate-red-thread-open-still.svg`: completed single-slate pose.
- `slate-red-thread-foldback-once.gif`: one-shot demonstration of opening and two writing passes. GIF cannot express an infinite suffix after a one-time introduction, so this demonstration intentionally plays once.
- `slate-red-thread-writing-only.gif`: infinite GIF of the open-tablet writing cycle.
- `preview-checks.json`: validation results for the once-only intro, single surface, fixed geometry, writing restarts, controls, and reduced motion.

The existing closed desktop icon remains appropriate. The app's in-window logo uses the new animation. Earlier distribution archives have not been rebuilt during this refinement.

Regenerate from the project root:

```sh
node scripts/render-red-thread-foldback-logo.mjs
npm run build
```

Artwork is reused from `red-thread-v2/layers.png`; this revision changes motion and composition, preserving the selected pixel-art style.
