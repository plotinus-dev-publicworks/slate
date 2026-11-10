# Red Thread — Open & Write

**Archived revision.** The current animation is in `../red-thread-v3/`: the cover folds behind once and only writing repeats.

Refinement of the user's selected logo, concept 07.

Open `index.html` for the interactive preview. The GIF is an eight-second loop: ribbon loosens, the hinged cover opens, a stylus writes across both inside panels, the cover closes, and the ribbon returns.

The preview includes the same mark at actual header size, pause/play, replay, a seek bar, named pose shortcuts, and dark/paper backgrounds.

## Assets

- `slate-red-thread-open-write.gif`: 704 × 548 comparison preview, 96 frames at 12 fps.
- `slate-red-thread-open-write.svg`: self-contained animated logo on a transparent background.
- `slate-red-thread-open-still.svg`: completed open pose.
- `slate-red-thread-closed-still.svg`: closed pose.
- `slate-icon.png`: 512 × 512 transparent desktop icon, rendered from the closed pose.
- `layers.png`: the original generated cover, inner panels, and separate ribbon artwork; preserved without bitmap edits.
- `motion-model.json`: independent state, derived values, timeline, transitions, and invariants.
- `preview-checks.json`: motion and browser-rendering validation results.

The source app's `Logo` component now uses this animation. The generation script writes the same SVG into `src/assets/slate-red-thread.svg` and the closed icon into `build/icon.svg`; the renderer produces `build/icon.png`. This keeps the source and preview artwork synchronized. Distribution archives from the earlier Margin build have not been rebuilt during this visual refinement.

The animation uses SVG transforms and opacity on a single eight-second timeline. It needs no JavaScript frame timer inside the app. When reduced motion is requested, it displays the completed open pose. No note data, history, recency, settings, or persistence rules change.

Rebuild and render from the project root:

```sh
node scripts/render-red-thread-logo.mjs
npm run build
```

The renderer checks synchronized faces, ribbon release before opening, progressive text, a seamless endpoint, reduced motion, and pause/seek controls before exporting the GIF.
