import {EditorSelection} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {simplifySelection} from '@codemirror/commands';
import {SearchCursor} from '@codemirror/search';
import {imageLine} from '../core/attachments.mjs';

export function storedSelection(selection) {
  const main = selection.main.toJSON();
  if (selection.ranges.length > 1) {
    main.extra = selection.ranges.filter((_, i) => i !== selection.mainIndex).map(r => r.toJSON());
  }
  return main;
}

export function editorSelection(view) {
  const main = EditorSelection.range(view.anchor, view.head);
  if (!view.extra) return EditorSelection.create([main]);
  const ranges = view.extra.map(r => EditorSelection.range(r.anchor, r.head));
  const index = ranges.findIndex(r => r.from > main.from || (r.from === main.from && main.empty));
  const primary = index < 0 ? ranges.length : index;
  ranges.splice(primary, 0, main);
  return EditorSelection.create(ranges, primary);
}

function selectNext({state, dispatch}) {
  const {doc, selection} = state;
  const {ranges, main} = selection;
  if (ranges.some(r => r.empty)) {
    const expanded = ranges.map(r => r.empty ? state.wordAt(r.head) || r : r);
    const next = EditorSelection.create(expanded, selection.mainIndex);
    if (!next.eq(selection)) dispatch({selection: next, userEvent: 'select'});
    return true;
  }
  const query = state.sliceDoc(main.from, main.to);
  if (ranges.some(r => state.sliceDoc(r.from, r.to) !== query)) return true;
  const word = state.wordAt(main.from);
  const whole = word?.from === main.from && word.to === main.to;
  for (const [start, end] of [[main.to, doc.length], [0, main.from]]) {
    let index = 0;
    for (const {from, to} of new SearchCursor(doc, query, start, end)) {
      while (index < ranges.length && ranges[index].to <= from) index++;
      if (index < ranges.length && ranges[index].from < to) continue;
      if (whole) {
        const match = state.wordAt(from);
        if (match?.from !== from || match.to !== to) continue;
      }
      // A widget's alt text and attachment ID are not editable occurrences.
      if (doc.lineAt(from).text.match(imageLine) || doc.lineAt(to).text.match(imageLine)) continue;
      dispatch({selection:selection.addRange(EditorSelection.range(from, to)),
        effects:EditorView.scrollIntoView(to), userEvent:'select'});
      return true;
    }
  }
  return true;
}

function splitLines({state, dispatch}) {
  const {selection, doc} = state;
  const parts = [];
  let primary = 0;
  for (const range of selection.ranges) {
    const first = doc.lineAt(range.from), last = doc.lineAt(range.to);
    const end = last.number - (!range.empty && last.from === range.to ? 1 : 0);
    const backwards = range.head < range.anchor;
    if (range === selection.main) primary = parts.length + (backwards ? 0 : end - first.number);
    for (let number = first.number; number <= end; number++) {
      const line = doc.line(number);
      const from = Math.max(line.from, range.from), to = Math.min(line.to, range.to);
      parts.push(backwards ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
    }
  }
  const next = EditorSelection.create(parts, primary);
  if (!selection.eq(next)) dispatch({selection:next, userEvent:'select', scrollIntoView:true});
  return true;
}

export const selectionCommands = {selectNext, splitLines, singleCursor:simplifySelection};
