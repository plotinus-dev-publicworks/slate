# Slate: ten animated logo studies

Open `index.html` in a browser. It is self-contained and works offline. Click any design to preview it in the app header at 28 px. The gallery also shows a 22 px version, offers three backgrounds, and supports pause/play.

`slate-ten-animated-logos.gif` is the animated comparison: 48 frames, 10 fps, a 4.8-second repeating loop. `assets/` contains the ten self-contained animated SVGs with transparent artwork. They can run inside Electron without JavaScript animation timers. The original generated artwork is preserved in `atlas.png` and `concept-board.png`.

| Number | Name | Motion |
| --- | --- | --- |
| 01 | Wax Scribe | Bronze stylus writes into honey-colored wax. |
| 02 | Stone Script | Pale chalk appears across a chipped slate. |
| 03 | The Diptych | Writing travels across two hinged tablets. |
| 04 | Laurel & Stone | Olive lettering and little laurel glints. |
| 05 | Mosaic | Cream lettering inside terracotta tesserae. |
| 06 | The Forum | A tiny Roman archive writes a fresh inscription. |
| 07 | Red Thread | Writing appears above and below a crimson ribbon. |
| 08 | The Archivist | Silver writing follows an isometric slate surface. |
| 09 | Night Notes | Blue-white lettering and a twinkling gold star. |
| 10 | The Seal | A warm trace lights the carved S. |

The user selected concept **07, Red Thread**. The final app refinement is in `red-thread-v5/`: the cover folds behind once, and four visibly different handwriting lines repeat on the stationary slate. Slate 1.1 uses it beside the app name in the top-left header, as well as the loading, empty-workspace, and About views. The closed pose supplies the desktop icon. Earlier revisions and the original ten-concept gallery remain available for reference.

The app source has been renamed Slate. Its internal application ID, bridge identifiers, backup naming, and original `Margin` database folder stay compatible with existing installations. The gallery's selected card is a temporary preview.

After selection, use the chosen SVG for the animated in-app mark and a rendered still for the operating-system icon. The OS dock/taskbar icon is static; the app header can animate. The SVGs display a finished still when the system requests reduced motion.

To regenerate the assets, run `node scripts/build-logo-previews.mjs` from the project root. To validate and render the comparison, run `node scripts/render-logo-previews.mjs` with Chromium and ffmpeg installed. The validation report is `preview-checks.json`.
