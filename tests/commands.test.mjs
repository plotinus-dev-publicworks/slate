import test from 'node:test';
import assert from 'node:assert/strict';
import {commands, paletteCommands, shortcutLabel} from '../core/commands.mjs';
import {shortcutAction} from '../core/shortcuts.mjs';
import {emptyState} from '../core/model.mjs';

test('menu shortcuts, command hints and Electron agree without intercepting editor chords', () => {
  const ids = commands.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  const local = new Set(['cut', 'copy', 'paste', 'selectAll', 'selectNext', 'splitLines']);
  for (const {id, shortcut} of commands) {
    if (!shortcut?.startsWith('Mod+')) continue;
    const key = shortcut.split('+').at(-1);
    assert.equal(shortcutAction(key, shortcut.includes('Shift')), local.has(id) ? null : id);
    assert.ok(shortcutLabel(shortcut, true).startsWith('⌘ '));
  }
  assert.equal(shortcutAction('P'), 'quick');
  assert.equal(shortcutAction('p', true), 'preview');
  assert.equal(shortcutAction('K'), 'palette');
  assert.equal(shortcutAction('d', true), 'daily');
  assert.equal(shortcutAction('|', true), 'split');
  assert.equal(shortcutAction('t', true), 'reopen');
  assert.equal(shortcutAction('+', true), 'larger');
  assert.equal(shortcutAction('Tab'), null);
});

test('commands reflect current targets and never edit the note behind a collection', () => {
  const {workspace} = emptyState();
  const ids = (id, archived=false) => paletteCommands(workspace, id, archived, false).map(c => c.id);
  assert.ok(ids(null).includes('new'));
  assert.ok(!ids(null).includes('rename'));
  assert.ok(!ids('a').includes('reopen'));
  assert.ok(ids('a').includes('selectNext'));
  assert.ok(!ids('a', true).includes('newSubnote'));
  workspace.views.a = {mode:'preview'};
  assert.ok(!ids('a').includes('splitLines'));
  workspace.navigation = {back:[{}], closed:[{}]};
  assert.ok(ids('a').includes('back'));
  assert.ok(ids('a').includes('reopen'));
  workspace.collection = {kind:'archive'};
  const hidden = ids('a');
  for (const id of ['undo','paste','selectNext','back','pin','split','trash','rename','export']) {
    assert.ok(!hidden.includes(id), id);
  }
});
