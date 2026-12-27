import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {assertInvariants, emptyState, migrateState, revision, transition} from '../core/model.mjs';
import {selection, validSelection} from '../core/selection.mjs';
import {editorSelection, selectionCommands, storedSelection} from '../src/selection.mjs';

const range = (anchor, head = anchor) => ({anchor, head});
const apply = (state, type, payload) => {
  const next = transition(state, {type, payload, id:crypto.randomUUID(), at:'2026-12-23T00:00:00Z'});
  assertInvariants(next);
  return next;
};

function editor(doc, view) {
  let state = EditorState.create({doc, selection:editorSelection(view), extensions:EditorState.allowMultipleSelections.of(true)});
  return name => {
    selectionCommands[name]({state, dispatch:spec => { state = state.update(spec).state; }});
    return storedSelection(state.selection);
  };
}

test('occurrence selection wraps, skips image references and never reselects an existing occurrence', () => {
  const text = 'Image\n![Image](slate-image:11111111-2222-3333-4444-555555555555)\nImage Images';
  const last = text.lastIndexOf('\n') + 1;
  const command = editor(text, range(last + 1));
  assert.deepEqual(command('selectNext'), range(last, last + 5));
  const both = {...range(0, 5), extra:[range(last, last + 5)]};
  assert.deepEqual(command('selectNext'), both);
  assert.deepEqual(command('selectNext'), both);
  assert.deepEqual(command('singleCursor'), range(0, 5));
  assert.deepEqual(command('singleCursor'), range(5));
  assert.deepEqual(editor('red redder', range(1, 3))('selectNext'), {...range(5, 7), extra:[range(1, 3)]});
});

test('split lines preserves direction, handles blank lines, and excludes a final unselected line', () => {
  const command = editor('abc\n\ndef\nlast', range(9, 1));
  const result = {...range(3, 1), extra:[range(4), range(8, 5)]};
  assert.deepEqual(command('splitLines'), result);
  assert.deepEqual(command('splitLines'), result);
  assert.deepEqual(storedSelection(editorSelection(result)), result);
  assert.deepEqual(editor('a\nb\nc', range(0, 5))('splitLines'), {...range(4, 5), extra:[range(0, 1), range(2, 3)]});
});

test('clamping preserves the primary range and removes duplicates, overlaps and split surrogate positions', () => {
  const text = 'A😀B';
  const normalized = selection(text, {...range(4, 3), extra:[range(50), range(-1), range(0), range(2), range(2, 4)]});
  assert.deepEqual(normalized, {...range(4, 3), extra:[range(0), range(1)]});
  assert.ok(validSelection(normalized, text.length));
  for (const extra of [[], [range(-1)], [range(1),range(1)], [range(3, 4)], [range(2),range(1)]]) {
    assert.ok(!validSelection({...range(4, 3), extra}, text.length));
  }
  assert.throws(() => selection(text, {extra:[{anchor:1}]}), /Invalid secondary/);
});

test('stale secondary cursors left by an older app cannot block a library from reopening', () => {
  const state = apply(emptyState(), 'NEW', {noteId:'n', text:'a'});
  const saved = state.workspace.views.n;
  saved.extra = [range(5), range(8)];
  const repaired = migrateState(state);
  assert.deepEqual(repaired.workspace.views.n.extra, [range(1)]);
  assert.equal(saved.extra.length, 2);
  assert.equal(repaired.notes, state.notes);
  assert.equal(repaired.revisions, state.revisions);
  assert.equal(migrateState(repaired), repaired);
  assertInvariants(repaired);
});

test('multi-range edits are atomic, immutable and independent of scroll, jump and history', () => {
  const id = 'note', before = {...range(5, 3), extra:[range(0, 2)]}, after = {...range(3), extra:[range(1)]};
  let s = apply(emptyState(), 'NEW', {noteId:id, text:'ab cd'});
  s = apply(s, 'VIEW', {id, view:before});
  assert.equal(apply(s, 'VIEW', {id, view:before}), s);
  s = apply(s, 'VIEW', {id, view:{scroll:3, mode:'preview'}});
  assert.deepEqual(s.workspace.views[id].extra, before.extra);
  s = apply(s, 'VIEW', {id, view:{mode:'edit'}});
  s = apply(s, 'EDIT', {id, base:s.notes[id].head, before, after,
    changes:[{from:0, to:2, insert:'X'}, {from:3, to:5, insert:'Y'}]});
  const edited = revision(s, id);
  assert.equal(edited.text, 'X Y');
  assert.ok(Object.isFrozen(edited.before.extra[0]) && Object.isFrozen(edited.after.extra));
  assert.notEqual(edited.before.extra, before.extra);
  s = apply(s, 'UNDO', {id});
  assert.equal(revision(s, id).text, 'ab cd');
  assert.deepEqual(s.workspace.views[id].extra, before.extra);
  s = apply(s, 'REDO', {id});
  assert.deepEqual(s.workspace.views[id].extra, after.extra);
  s = apply(s, 'JUMP', {id, position:1});
  assert.equal(s.workspace.views[id].extra, undefined);
  s = apply(s, 'BACK');
  assert.deepEqual(s.workspace.views[id].extra, after.extra);
  s = apply(s, 'VIEW', {id, view:range(2)});
  assert.ok(!Object.hasOwn(s.workspace.views[id], 'extra'));
});
