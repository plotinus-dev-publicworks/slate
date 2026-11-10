# Red Thread — Cursive Scribbles

**Archived refinement.** The final app mark is `../red-thread-v5/`, with more varied stroke shapes, spacing, weights, and endings.

Current refinement of concept 07: four loose, connected cursive scribbles replace the readable words. Each line writes itself, pauses, clears, and repeats. The pen follows the same curve as the revealed ink.

The approved motion remains: the cover folds behind once, leaving one slate. After the 2.4-second introduction, the tablet stays fixed and only handwriting repeats on a 5.2-second cycle.

- `index.html`: self-contained interactive preview with actual header size, pause/play, replay, seeking, and backgrounds.
- `slate-red-thread-writing-only.gif`: infinite preview of the open tablet and cursive loop.
- `slate-red-thread-foldback-once.gif`: one-shot demonstration including the opening.
- `slate-red-thread-foldback.svg`: source app asset, with opening once and handwriting indefinitely.
- `slate-red-thread-writing-loop.svg`: already-open handwriting animation.
- `slate-red-thread-open-still.svg`: completed still for reduced motion.
- `motion-model.json` and `preview-checks.json`: motion contract and validation.

Ink reveal and stylus movement share four authoritative curve paths. Curve geometry, stroke visibility, and pen position derive from the animation clock. There are no letter glyphs, words, or text layout on the writing surface. The existing note library, history, and persistence semantics are unaffected.

The generator writes the same production SVG into `src/assets/slate-red-thread.svg`. Earlier installer archives have not been rebuilt during this visual refinement.

```sh
node scripts/render-red-thread-foldback-logo.mjs
npm run build
```
