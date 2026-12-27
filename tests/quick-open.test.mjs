import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState, transition} from '../core/model.mjs';
import {quickChoice, quickLookup, quickPreview} from '../core/quick-open.mjs';

const act = (state, type, payload) => transition(state, {id:String(state.seq + 1), type, payload, at:'2026-01-01'});
const note = (state, noteId, text, props) => act(state, 'NEW', {noteId, text, ...props});
const ids = (lookup, query) => lookup.results(query).items.map(item => item.id);
function library() {
  let state = act(emptyState(), 'GROUP_NEW', {id:'g', name:'Weekend projects'});
  state = note(state, 'guide', 'Coastal trail guide', {groupId:'g'});
  state = note(state, 'route', 'Route ideas', {parentId:'guide'});
  state = note(state, 'tide', 'Tide table', {parentId:'route'});
  state = note(state, 'ideas', 'Ideas');
  state = note(state, 'new', 'Ideas for spring\nBody-only words');
  return state;
}

test('fuzzy lookups rank titles first and expose parent and group paths without searching body text', () => {
  const state = library(), lookup = quickLookup(state);
  assert.deepEqual(ids(lookup, ''), ['new', 'ideas', 'tide', 'route', 'guide']);
  assert.deepEqual(ids(lookup, 'ideas').slice(0, 3), ['ideas', 'new', 'route']);
  assert.equal(ids(lookup, 'TDTBL')[0], 'tide');
  assert.deepEqual(ids(lookup, 'coast/TBL'), ['tide']);
  assert.ok(ids(lookup, 'wknd route').includes('route'));
  assert.deepEqual(ids(lookup, 'body-only'), []);
  assert.equal(lookup.results('tide').items[0].detail, 'Weekend projects / Coastal trail guide / Route ideas');
});

test('groups include nested pages, flag inherited Archive and exclude Trash', () => {
  let state = act(library(), 'STATUS', {id:'route', status:'archived'});
  let lookup = quickLookup(state);
  assert.deepEqual(ids(lookup, '#'), ['g']);
  assert.deepEqual(ids(lookup, '#week'), ['g', 'tide', 'route', 'guide']);
  assert.deepEqual(ids(lookup, '#wknd/tide tbl'), ['tide']);
  assert.deepEqual(quickChoice(lookup.results('#W').items[0]), {type:'group', id:'g'});
  assert.equal(lookup.results('tide').items[0].archived, true);
  state = act(state, 'STATUS', {id:'guide', status:'trashed'});
  lookup = quickLookup(state);
  assert.deepEqual(ids(lookup, '#week'), ['g']);
  assert.deepEqual(ids(lookup, 'tide'), []);
});

test('headings use the focused subnote and exact offsets after emoji and fenced code', () => {
  const text = '🚲\n\n# Route\n\n```md\n# Hidden\n```\n\n~~~\n## Hidden\n~~~\n\nTides\n-----\n\n## Route ##\n\n```\n# Also hidden';
  const state = note(library(), 'child', text, {parentId:'route'});
  const lookup = quickLookup(state);
  const rows = lookup.results('@').items;
  assert.deepEqual(rows.map(item => item.label), ['Route', 'Tides', 'Route']);
  assert.deepEqual(rows.map(item => item.position), [text.indexOf('# Route'), text.indexOf('Tides'), text.indexOf('## Route')]);
  assert.equal(rows[0].detail, 'Line 3');
  assert.deepEqual(quickChoice(rows[2]), {type:'jump', id:'child', position:text.indexOf('## Route')});
  assert.equal(lookup.results('@tds').items[0].label, 'Tides');
  assert.equal(lookup.results('@hidden').items.length, 0);
  assert.equal(quickPreview(state, rows[2]).startsWith('## Route ##'), true);
});

test('one-based lines include blank and trailing lines and reject invalid ranges or missing notes', () => {
  const state = note(emptyState(), 'n', 'a🚲\r\n\r\nend\n');
  const lookup = quickLookup(state);
  assert.deepEqual([1,2,3,4].map(n => lookup.results(':' + n).items[0].position), [0,4,5,9]);
  assert.equal(quickPreview(state, lookup.results(':2').items[0]), 'Empty line');
  for (const query of [':', ':0', ':-1', ':5', ':1.5', ':1e2', ':99999999999999']) {
    assert.deepEqual(ids(lookup, query), []);
  }
  for (const query of [':1', '@']) {
    assert.deepEqual(ids(quickLookup(emptyState()), query), []);
    assert.deepEqual(ids(quickLookup(act(state, 'COLLECTION', {kind:'archive'})), query), []);
  }
});

test('commands use the provided list, shortcuts and keywords without executing anything', () => {
  const lookup = quickLookup(emptyState());
  const commands = [
    {id:'settings', label:'Settings', shortcut:'Ctrl+,', keywords:'preferences'},
    {id:'preview', label:'Markdown preview', shortcut:'Ctrl+Shift+P'}
  ];
  const item = lookup.results('>pref', commands).items[0];
  assert.equal(item.shortcut, 'Ctrl+,');
  assert.deepEqual(quickChoice(item), {type:'command', id:'settings'});
  assert.equal(lookup.results('>mdprv', commands).items[0].id, 'preview');
  assert.equal(lookup.results('>', []).items.length, 0);
});

test('previewing is bounded and read-only, and a split needs two different notes', () => {
  const state = note(library(), 'long', '![Image](slate-image:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee)\n' + 'x'.repeat(10000));
  const before = structuredClone(state);
  const lookup = quickLookup(state);
  const [first, other] = lookup.results('').items;
  const preview = quickPreview(state, first);
  assert.ok(preview.length <= 640);
  assert.ok(preview.startsWith('Image\n'));
  assert.deepEqual(quickChoice(first, lookup.focused, true), {type:'note', id:'long', split:false});
  assert.deepEqual(quickChoice(other, lookup.focused, true), {type:'note', id:'new', split:true});
  assert.deepEqual(quickChoice(other, null, true), {type:'note', id:'new', split:false});
  assert.deepEqual(state, before);
});
