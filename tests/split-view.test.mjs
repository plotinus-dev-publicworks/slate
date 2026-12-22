import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../core/store.mjs';
import {activeNoteId, assertInvariants, emptyState, migrateState, paneNoteIds, revision, transition} from '../core/model.mjs';

const command = (type, payload) => ({type, payload, id: crypto.randomUUID(), at: '2026-11-14T10:00:00Z'});
function apply(state, type, payload) {
  const next = transition(state, command(type, payload));
  assertInvariants(next);
  return next;
}
const add = (s, noteId, parentId = null) => apply(s, 'NEW', {noteId, parentId, text: noteId});

test('focus follows the selected path without moving either pane', () => {
  let s = add(add(add(emptyState(), 'guide'), 'route', 'guide'), 'packing', 'guide');
  s = apply(s, 'SPLIT', {id: 'route'});
  assert.deepEqual(s.workspace.split, {side: 'right', other: 'packing', ratio: 50});
  assert.deepEqual(s.workspace.tabs, ['guide']);
  s = apply(s, 'OPEN', {id: 'packing'});
  assert.deepEqual(paneNoteIds(s), ['packing', 'route']);
  assert.equal(s.workspace.split.side, 'left');
  assert.equal(apply(s, 'OPEN', {id: 'packing'}), s);
  s = apply(s, 'OPEN', {id: 'guide'});
  assert.deepEqual(paneNoteIds(s), ['guide', 'route']);
  s = apply(s, 'OPEN', {id: 'route'});
  assert.deepEqual(paneNoteIds(s), ['guide', 'route']);
  assert.equal(activeNoteId(s), 'route');
  s = apply(s, 'SPLIT', {id: 'packing'});
  assert.deepEqual(paneNoteIds(s), ['packing', 'route']);
  assert.equal(activeNoteId(s), 'packing');
  const single = apply(s, 'UNSPLIT', {id: 'route'});
  assert.deepEqual(paneNoteIds(single), ['route']);
  assert.equal(apply(single, 'UNSPLIT'), single);
  assert.deepEqual(single.workspace.subtabs.guide.tabs, ['route', 'packing']);
});

test('tab, daily and new note navigation leave the opposite note in place', () => {
  const date = '2026-11-14';
  let s = apply(add(emptyState(), 'guide'), 'DAILY', {date});
  const daily = activeNoteId(s);
  s = apply(s, 'SPLIT', {id: 'guide'});
  s = apply(s, 'DAILY', {date});
  assert.deepEqual(paneNoteIds(s), [daily, 'guide']);
  assert.equal(activeNoteId(s), daily);
  s = add(s, 'work');
  assert.deepEqual(paneNoteIds(s), ['work', 'guide']);
  s = apply(s, 'FOCUS_TAB', {id: 'guide'});
  assert.equal(s.workspace.split.side, 'right');
  s = apply(s, 'FOCUS_TAB', {id: daily});
  assert.deepEqual(paneNoteIds(s), ['work', daily]);
  s = apply(s, 'COLLECTION', {kind: 'archive'});
  assert.deepEqual(paneNoteIds(s), ['work', daily]);
  assert.throws(() => apply(s, 'SPLIT', {id: 'guide'}), /Open a note/);
  s = apply(s, 'STATUS', {id: daily, status: 'trashed'});
  assert.deepEqual(paneNoteIds(s), ['work']);
  assert.equal(s.workspace.collection.kind, 'archive');
});

test('moving, closing or trashing a branch chooses a surviving pane before tab fallback', () => {
  let s = add(add(add(emptyState(), 'guide'), 'route', 'guide'), 'detour', 'route');
  s = add(add(s, 'fallback'), 'packing');
  s = apply(s, 'SPLIT', {id: 'detour'});
  assert.deepEqual(paneNoteIds(apply(s, 'CLOSE', {id: 'guide'})), ['packing']);
  assert.deepEqual(paneNoteIds(apply(s, 'CLOSE', {id: 'route'})), ['packing']);
  assert.deepEqual(paneNoteIds(apply(s, 'CLOSE', {id: 'packing'})), ['detour']);
  assert.deepEqual(paneNoteIds(apply(s, 'STATUS', {id: 'route', status: 'trashed'})), ['packing']);
  s = apply(s, 'REPARENT', {id: 'route', parentId: 'packing'});
  s = apply(s, 'OPEN', {id: 'packing'});
  s = apply(s, 'STATUS', {id: 'packing', status: 'archived'});
  assert.deepEqual(paneNoteIds(s), ['packing', 'detour']);
  assert.equal(activeNoteId(s), 'packing');
  assert.deepEqual(paneNoteIds(apply(s, 'CLOSE', {id: 'packing'})), ['fallback']);
  s = apply(s, 'STATUS', {id: 'packing', status: 'trashed'});
  s = apply(s, 'PURGE', {id: 'packing'});
  assert.deepEqual(paneNoteIds(s), ['fallback']);
});

test('split validation rejects invalid targets and discards only stale layout data on load', () => {
  const empty = emptyState();
  assert.deepEqual(paneNoteIds(empty), []);
  assert.throws(() => apply(empty, 'SPLIT', {create: true}), /Open a note/);
  const single = add(add(empty, 'a'), 'b');
  assert.equal(migrateState(single), single);
  assert.throws(() => apply(single, 'SPLIT', {id: 'b'}), /different note/);
  assert.throws(() => apply(single, 'SPLIT', {id: 'missing'}), /no longer exists/);
  assert.throws(() => apply(single, 'SPLIT', {id: 'a', create: true}), /Choose/);
  assert.throws(() => apply(single, 'RESIZE_SPLIT', {ratio: 45}), /Invalid split/);
  const trashed = apply(single, 'STATUS', {id: 'a', status: 'trashed'});
  assert.throws(() => apply(trashed, 'SPLIT', {id: 'a'}), /Restore/);
  const closed = apply(single, 'CLOSE', {id: 'a'});
  const split = apply(closed, 'SPLIT', {id: 'a'});
  assert.deepEqual(paneNoteIds(split), ['b', 'a']);
  assert.throws(() => apply(split, 'UNSPLIT', {id: 'missing'}), /visible note/);
  assert.throws(() => apply(split, 'RESIZE_SPLIT', {ratio: NaN}), /Invalid split/);
  for (const invalid of [{other: 'b'}, {other: 'a'}, {side: 'center'}, {ratio: 95}, {ratio: 50.5}]) {
    const original = invalid.other === 'a' ? closed : single;
    const stale = structuredClone(original);
    stale.workspace.split = {other: 'a', side: 'left', ratio: 50, ...invalid};
    assert.throws(() => assertInvariants(stale), /Invalid split/);
    assert.deepEqual(migrateState(stale), original);
    assert.ok(stale.workspace.split);
  }
});

test('resizing clamps at both ends, preserves the pair and survives replacing the other pane', () => {
  let s = apply(add(add(add(emptyState(), 'a'), 'b'), 'c'), 'SPLIT', {id: 'a'});
  for (const [ratio, expected] of [[0, 25], [100, 75], [47.6, 48]]) {
    const next = apply(s, 'RESIZE_SPLIT', {ratio});
    assert.notEqual(next.workspace.split, s.workspace.split);
    assert.equal(next.workspace.split.ratio, expected);
    assert.equal(apply(next, 'RESIZE_SPLIT', {ratio}), next);
    s = next;
  }
  s = apply(s, 'SPLIT', {id: 'b'});
  assert.deepEqual(paneNoteIds(s), ['b', 'a']);
  assert.equal(s.workspace.split.ratio, 48);
  assert.deepEqual(s.workspace.tabs, ['a', 'b', 'c']);
});

test('the new draft, per-note views, history and divider persist together across restart and retry', t => {
  const dir = mkdtempSync(join(tmpdir(), 'slate-split-'));
  const file = join(dir, 'library.sqlite');
  let store = new Store(file);
  t.after(() => {store.close(); rmSync(dir, {recursive: true, force: true});});
  store.dispatch(command('NEW', {noteId: 'guide', text: 'Trail guide'}));
  const split = command('SPLIT', {create: true}), draft = split.id + ':n';
  store.dispatch(split);
  assert.deepEqual(paneNoteIds(store.state), ['guide', draft]);
  assert.deepEqual(paneNoteIds(apply(store.state, 'CLOSE', {id: draft})), ['guide']);
  store.dispatch(command('EDIT', {id: draft, base: store.state.notes[draft].head, text: 'Ridge'}));
  store.dispatch(command('OPEN', {id: 'guide'}));
  store.dispatch(command('VIEW', {id: 'guide', view: {head: 4, anchor: 4, mode: 'preview'}}));
  store.dispatch(command('RESIZE_SPLIT', {ratio: 58}));
  const before = structuredClone(store.state);
  store.close();
  store = new Store(file);
  assert.ok(store.dispatch(split).duplicate);
  assert.deepEqual(store.state, before);
  store.dispatch(command('OPEN', {id: draft}));
  store.dispatch(command('UNDO', {id: draft}));
  assert.equal(revision(store.state, draft).text, '');
  assert.equal(revision(store.state, 'guide').text, 'Trail guide');
  assert.deepEqual(store.state.workspace.views.guide, before.workspace.views.guide);
});
