# Clipboard and note images

Defined before implementation. Text and image placement share the existing note revision. An image is an immutable local raster attachment with an opaque ID. A Markdown image reference in the body defines its position. SQLite owns the bytes and media type, outside the renderer's library snapshot. Backups include both. The index of notes with references in any retained revision is derived from revision text and updated in the same transaction. The editor's image elements, temporary object URLs and clipboard contents are not library state.

| Event | Changes and preconditions | Ordering and retries |
| --- | --- | --- |
| Right-click | Open native clipboard actions for editable text, or Copy for a read-only selection. No note mutation until an action runs. | Current selection and focused field determine the action. |
| Copy / Select All | Copy the selected text or select the current editor's text using native commands. | Copy and selection write their respective targets. |
| Cut / Paste text | Native commands change the focused document through the existing ordered edit queue. | Edits are order-dependent. A queue retry reuses the same operation ID. |
| Paste raster image | Read PNG, JPEG, GIF or WebP clipboard files, bounded to 20 MiB per gesture. Capture the editor, document and selection before reading. If the target changes, cancel with feedback. Otherwise insert image references and send bytes with the same edit. | Insertions are ordered. The bytes and resulting revision commit or fail together. Repeating a gesture creates separate IDs. |
| Undo / redo / restore / copy references | Existing text transitions move references. Older revisions retain the same attachments. Copy inside Slate can reuse stored references. | Existing edit history semantics. |
| Delete permanently | Remove the branch's reference index entries together with its notes. Remove an attachment only when no retained history in another note references it. | Atomic and idempotent after success. Backups hold their own copies. |
| Load / export | Read local attachments by validated ID. Export writes referenced images next to the Markdown and rewrites the links. | Missing references render a placeholder. Export captures note content and reads each immutable committed attachment when writing its file. |

No change to schema 4's snapshot is needed because the tables are additive. An EDIT carrying images must introduce a revision that references every submitted attachment. Only supported raster bytes are served. Remote URLs and input HTML cannot load images through Markdown preview. Image previews may use pending bytes while a save is retryable. Editing, closing, and backups retain the existing queue semantics. No decoded-image cache is persisted or added to the library snapshot. Each mounted image releases its object URL on removal.

Equivalent transformations include changing the rendering of the same local reference, transactionally updating the reference index from the same set, and using the same native edit command from a different menu. A separate image write would require a crash between image and note commits to prove correctness. Clearing images on undo would break redo and version restoration. Reusing positions after an asynchronous paste would fail if the user switched notes or moved the caret. Purging without a history-aware reference index would break a photo copied to a different note.

## Image context menu in 1.8.1

The menu holds a transient reference to the clicked image and its viewport position. The displayed image remains the clipboard source. Copy Image delegates to Chromium’s native image copy and changes only the system clipboard. It is valid while the clicked image still occupies that point. In the editor, Paste Below resolves the specific image widget against the current document, moves the caret to the next line, and invokes the existing paste path. If necessary it creates an editable line at the end. Editing and paste remain ordered. Preview permits copy. The menu closes on selection, Escape, or an outside click.

The image ID alone cannot determine a paste target when one attachment occurs twice in a note. Moving the note, scrolling the clicked image away, or removing its widget before selecting an action makes the original target stale. No menu or clipboard data is persisted. The existing save queue remains authoritative for pasted edits.
