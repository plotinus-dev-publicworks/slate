import {EditorView, Decoration, WidgetType} from '@codemirror/view';
import {EditorSelection, StateField} from '@codemirror/state';
import {imageLine, imageMarkdown, imageTypes, isRaster, maxImageBytes} from '../core/attachments.mjs';

// Bytes waiting on SQLite stay outside the library snapshot, including during a retry.
export const pendingImages = new Map();

export function mountNoteImage(container, id, alt) {
  let disposed = false;
  let url;
  const image = document.createElement('img');
  image.alt = alt || 'Image';
  image.dataset.slateAttachment = id;
  image.draggable = false;
  image.addEventListener('error', () => { container.textContent = `${image.alt} unavailable`; }, {once:true});
  container.textContent = 'Loading image…';

  Promise.resolve(pendingImages.get(id) || window.margin.readImage(id)).then(attachment => {
    if (disposed) return;
    if (!attachment) throw new Error('Image unavailable');
    url = URL.createObjectURL(new Blob([attachment.bytes], {type:attachment.mime}));
    image.src = url;
    container.replaceChildren(image);
  }).catch(() => {
    if (!disposed) container.textContent = `${image.alt} unavailable`;
  });

  return () => {
    disposed = true;
    if (url) URL.revokeObjectURL(url);
  };
}

class NoteImage extends WidgetType {
  constructor(id, alt) {
    super();
    this.id = id;
    this.alt = alt;
  }
  eq(other) { return this.id === other.id && this.alt === other.alt; }
  toDOM(view) {
    const block = view.dom.ownerDocument.createElement('div');
    block.className = 'note-image';
    block.disposeImage = mountNoteImage(block, this.id, this.alt);
    return block;
  }
  destroy(block) { block.disposeImage(); }
}

function decorations(doc) {
  const text = doc.toString();
  if (!text.includes('(slate-image:')) return Decoration.none;
  return Decoration.set(Array.from(text.matchAll(imageLine), match =>
    Decoration.replace({block:true, widget:new NoteImage(match[2], match[1])})
      .range(match.index, match.index + match[0].length)));
}

export const noteImages = StateField.define({
  create: state => decorations(state.doc),
  update: (images, transaction) => transaction.docChanged ? decorations(transaction.newDoc) : images,
  provide: field => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
});

export function pasteNoteImages(event, view, canPaste, notify, apply) {
  const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
  if (!files.length) return false;
  event.preventDefault();
  if (!canPaste()) return true;
  if (files.some(file => !Object.hasOwn(imageTypes, file.type))) {
    notify('Paste a PNG, JPEG, GIF, or WebP image.');
    return true;
  }
  if (files.reduce((total, file) => total + file.size, 0) > maxImageBytes) {
    notify('Paste up to 20 MB of images at a time.');
    return true;
  }
  const {doc,selection} = view.state;
  Promise.all(files.map(async file => ({
    id:crypto.randomUUID(), mime:file.type, bytes:new Uint8Array(await file.arrayBuffer()),
  }))).then(attachments => {
    if (attachments.some(({bytes,mime}) => !isRaster(bytes,mime))) {
      notify('The clipboard image could not be read.');
      return;
    }
    if (!canPaste() || view.state.doc !== doc || !view.state.selection.eq(selection)) {
      notify('The insertion point changed. Paste the image again where you want it.');
      return;
    }
    const references = attachments.map(image => imageMarkdown(image.id)).join('\n');
    const transaction = view.state.changeByRange(({from, to}) => {
      const leading = from > doc.lineAt(from).from ? '\n' : '';
      // Keep an editable line after an image pasted at the end of a note.
      const trailing = to < doc.length && doc.sliceString(to,to+1) === '\n' ? '' : '\n';
      const insert = leading + references + trailing;
      const cursor = from + insert.length + (trailing ? 0 : 1);
      return {changes:{from, to, insert}, range:EditorSelection.cursor(cursor)};
    });
    apply(transaction, attachments);
  }).catch(error => notify(error.message || 'The image could not be pasted.'));
  return true;
}
