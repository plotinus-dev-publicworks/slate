import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../core/store.mjs';
import {
  activeNoteId, assertInvariants, emptyState, migrateState, paneNoteIds, recentTabIds,
  revision, transition
} from '../core/model.mjs';

const command = (type, payload) => ({id: crypto.randomUUID(), type, payload, at: '2026-12-27T12:00:00Z'});
function apply(state, type, payload) {
  const next = transition(state, command(type, payload));
  assertInvariants(next);
  return next;
}
const add = (state, noteId, parentId = null, text = noteId) => apply(state, 'NEW', {noteId, parentId, text});

test('a jump restores its departure, including preview, extra selections and scroll, without undoing text', () => {
  let s = add(emptyState(), 'page', null, 'abc😀\nline two');
  const view = {anchor: 11, head: 8, extra: [{anchor: 1, head: 2}], scroll: 6, scrollOffset: 3, mode: 'preview'};
  s = apply(s, 'VIEW', {id: 'page', view});
  const before = s;
  s = apply(s, 'JUMP', {id: 'page', position: 4});
  assert.deepEqual(s.workspace.views.page, {anchor: 3, head: 3, scroll: 3, scrollOffset: 0, mode: 'edit'});
  assert.equal(apply(s, 'JUMP', {id: 'page', position: 4}), s);
  const jumped = s;
  s = apply(s, 'BACK');
  assert.deepEqual(s.workspace.views.page, view);
  assert.equal(s.notes, before.notes);
  s = apply(s, 'FORWARD');
  assert.deepEqual(s.workspace.views.page, jumped.workspace.views.page);
  const history = s.workspace.navigation;
  s = apply(s, 'EDIT', {id: 'page', base: s.notes.page.head, text: 'x'});
  assert.equal(s.workspace.navigation, history, 'editing must share the stacks');
  s = apply(s, 'BACK');
  assert.equal(s.workspace.views.page.head, 1);
  assert.equal(s.workspace.views.page.scroll, 1);
  assert.equal(revision(s, 'page').text, 'x');
  assert.throws(() => apply(s, 'JUMP', {id: 'page', position: 1.5}), /jump position/);
});

test('history traverses focused pages in place and a new branch invalidates forward', () => {
  let s = add(add(emptyState(), 'guide'), 'route', 'guide');
  s = apply(s, 'SPLIT', {id: 'guide'});
  s = apply(s, 'BACK');
  assert.deepEqual(paneNoteIds(s), ['route', 'guide']);
  assert.equal(activeNoteId(s), 'route');
  s = apply(s, 'FORWARD');
  assert.equal(activeNoteId(s), 'guide');
  assert.deepEqual(paneNoteIds(s), ['route', 'guide']);
  s = apply(s, 'BACK');
  s = apply(s, 'JUMP', {id: 'route', position: 2});
  assert.equal(apply(s, 'FORWARD'), s);
  s = apply(s, 'BACK');
  s = add(s, 'other');
  assert.equal(apply(s, 'FORWARD'), s);
  assert.deepEqual(paneNoteIds(s), ['other', 'guide']);
});

test('MRU includes each reachable tab once and ignores edit recency, reorder and hidden descendants', () => {
  let s = add(add(add(emptyState(), 'root'), 'child', 'root'), 'deep', 'child');
  s = add(s, 'other');
  assert.deepEqual(recentTabIds(s), ['other', 'deep', 'child', 'root']);
  const notes = s.notes;
  s = apply(s, 'SWITCH_TAB', {id: 'root'});
  assert.equal(activeNoteId(s), 'root');
  assert.equal(s.notes, notes);
  s = apply(s, 'EDIT', {id: 'child', base: s.notes.child.head, text: 'newest'});
  s = apply(s, 'REORDER', {id: 'other', index: 0});
  assert.deepEqual(recentTabIds(s), ['root', 'other', 'deep', 'child']);
  s = apply(s, 'CLOSE', {id: 'child'});
  assert.deepEqual(recentTabIds(s), ['root', 'other']);
  assert.throws(() => apply(s, 'SWITCH_TAB', {id: 'deep'}), /Tab not open/);
  const legacy = structuredClone(s);
  delete legacy.workspace.navigation;
  assert.deepEqual(recentTabIds(migrateState(legacy)), ['root', 'other']);
  legacy.workspace.navigation = {back: [], forward: [], recent: ['root'], closed: []};
  assert.throws(() => assertInvariants(legacy), /navigation history/);
  assert.equal(migrateState(legacy).workspace.navigation, undefined);
});

test('closing an inactive child or archiving another note never switches away from the main page', () => {
  let s = add(add(add(add(emptyState(), 'guide'), 'route', 'guide'), 'packing', 'guide'), 'other');
  s = apply(s, 'OPEN', {id: 'guide'});
  assert.equal(apply(s, 'STATUS', {id: 'other', status: 'active'}), s);
  s = apply(s, 'CLOSE', {id: 'route'});
  assert.equal(activeNoteId(s), 'guide');
  s = apply(s, 'STATUS', {id: 'other', status: 'archived'});
  assert.equal(activeNoteId(s), 'guide');
  assert.equal(activeNoteId(apply(s, 'REOPEN')), 'route');
});

test('reopen restores nested tab positions, remembered paths and multi-close order', () => {
  let s = add(add(add(emptyState(), 'a'), 'project'), 'c');
  s = add(add(add(s, 'one', 'project'), 'two', 'project'), 'inside', 'two');
  s = add(s, 'three', 'project');
  s = apply(s, 'OPEN', {id: 'inside'});
  s = apply(s, 'CLOSE', {id: 'project'});
  s = apply(s, 'REOPEN');
  assert.deepEqual(s.workspace.tabs, ['a', 'project', 'c']);
  assert.equal(activeNoteId(s), 'inside');
  s = apply(s, 'CLOSE', {ids: ['one', 'two']});
  s = apply(s, 'REOPEN');
  assert.equal(activeNoteId(s), 'inside');
  s = apply(s, 'REOPEN');
  assert.equal(activeNoteId(s), 'one');
  assert.deepEqual(s.workspace.subtabs.project.tabs, ['one', 'two', 'three']);
  assert.equal(apply(s, 'REOPEN'), s);
  s = apply(s, 'CLOSE', {id: 'project'});
  s = apply(s, 'OPEN', {id: 'inside'});
  assert.equal(apply(s, 'REOPEN'), s, 'manually reopened ancestors must leave the closed stack');
});

test('reopening follows moves, skips discarded drafts and never revives a trashed branch', () => {
  let s = add(add(add(emptyState(), 'guide'), 'route', 'guide'), 'other');
  s = apply(s, 'CLOSE', {id: 'route'});
  s = apply(s, 'REPARENT', {id: 'route', parentId: 'other'});
  s = add(s, 'blank', null, '');
  s = apply(s, 'CLOSE', {id: 'blank'});
  s = apply(s, 'REOPEN');
  assert.equal(activeNoteId(s), 'route');
  assert.equal(s.workspace.active, 'other');
  s = apply(s, 'CLOSE', {id: 'route'});
  s = apply(s, 'STATUS', {id: 'other', status: 'trashed'});
  s = apply(s, 'PURGE', {id: 'other'});
  assert.deepEqual(recentTabIds(s), ['guide']);
  assert.equal(apply(s, 'REOPEN'), s);
  assert.equal(apply(s, 'BACK'), s);
});

test('bounded stacks retain the newest locations and closed tabs', () => {
  let s = emptyState();
  for (let i = 0; i < 60; i++) s = add(s, String(i));
  assert.equal(s.workspace.navigation.back.length, 50);
  assert.equal(s.workspace.navigation.back[0].id, '9');
  s = apply(s, 'CLOSE', {ids: [...s.workspace.tabs]});
  assert.deepEqual(recentTabIds(s), []);
  assert.equal(s.workspace.navigation.closed.length, 20);
  assert.equal(activeNoteId(apply(s, 'REOPEN')), '59');
});

test('SQLite restarts and retried commands preserve navigation without replaying it', t => {
  const dir = mkdtempSync(join(tmpdir(), 'slate-navigation-')), file = join(dir, 'library.sqlite');
  let store = new Store(file);
  t.after(() => {store.close(); rmSync(dir, {recursive: true, force: true});});
  for (const noteId of ['a', 'b', 'c']) store.dispatch(command('NEW', {noteId, text: noteId}));
  const back = command('BACK');
  store.dispatch(back);
  store.dispatch(command('CLOSE', {id: 'a'}));
  const before = structuredClone(store.state);
  store.close();
  store = new Store(file);
  assert.ok(store.dispatch(back).duplicate);
  assert.deepEqual(store.state, before);
  store.dispatch(command('FORWARD'));
  assert.equal(activeNoteId(store.state), 'c');
  store.dispatch(command('REOPEN'));
  assert.deepEqual(recentTabIds(store.state), ['a', 'c', 'b']);
});
