import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLibrary, previewBackup, readLocation, recoveryFolder, restoreBackup, saveLocation, startupLocation, switchLibrary} from '../core/library-location.mjs';
import {revision} from '../core/model.mjs';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'slate-library-')));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const profile = join(root, 'profile');
  const current = openLibrary(profile, {create: true});
  const destination = join(root, 'Other notes');
  fs.mkdirSync(destination);
  return {profile, current, destination};
}

test('migration captures committed WAL edits, retained backups and operation IDs', t => {
  const {profile, current, destination} = fixture(t);
  let copy;
  try {
    assert.equal(readLocation(profile), null);
    const prior = current.backup();
    const note = {type: 'NEW', id: 'wal-edit', at: new Date().toISOString(), payload: {text: 'Saved in WAL'}};
    current.dispatch(note);
    assert.ok(fs.statSync(`${current.path}-wal`).size > 0);

    copy = switchLibrary(profile, current, destination, 'migrate');
    assert.equal(readLocation(profile), destination);
    assert.deepEqual(copy.state, current.state);
    assert.equal(copy.dispatch(note).duplicate, true);
    assert.equal(revision(copy.state, 'wal-edit:n').text, 'Saved in WAL');
    assert.deepEqual(fs.readFileSync(join(destination, 'backups', copy.backups()[0].name)), fs.readFileSync(prior.path));
    assert.ok(fs.existsSync(current.path));
    assert.equal(switchLibrary(profile, copy, destination, 'migrate'), copy);
  } finally {
    copy?.close();
    current.close();
  }
});

test('changing to an existing library opens its data while migration and invalid files leave it alone', t => {
  const {profile, current, destination} = fixture(t);
  let next;
  try {
    const invalid = join(destination, 'library.sqlite');
    fs.writeFileSync(invalid, 'not a Slate database');
    assert.throws(() => switchLibrary(profile, current, destination, 'open'), /Could not read a Slate library/);
    assert.equal(fs.readFileSync(invalid, 'utf8'), 'not a Slate database');
    fs.unlinkSync(invalid);

    const separate = openLibrary(destination, {create: true});
    separate.dispatch({type: 'NEW', id: 'separate', at: new Date().toISOString(), payload: {text: 'Separate library'}});
    separate.close();
    next = switchLibrary(profile, current, destination, 'open');
    assert.equal(revision(next.state, 'separate:n').text, 'Separate library');
    next.close();
    next = undefined;
    saveLocation(profile, profile);
    assert.throws(() => switchLibrary(profile, current, destination, 'migrate'), /already has notes or history/);
    assert.equal(readLocation(profile), null);
    next = switchLibrary(profile, current, destination, 'open');
    assert.equal(readLocation(profile), destination);
  } finally {
    next?.close();
    current.close();
  }
});

test('a failed pointer write cleans the copy and keeps the source library usable', t => {
  const {profile, current, destination} = fixture(t);
  try {
    const blocked = join(profile, 'library-location.json');
    fs.mkdirSync(blocked);
    current.backup();
    assert.throws(() => switchLibrary(profile, current, destination, 'migrate'));
    assert.deepEqual(fs.readdirSync(destination), []);
    assert.ok(fs.existsSync(current.path));
    assert.ok(fs.statSync(blocked).isDirectory());
    current.dispatch({type: 'NEW', id: 'after-error', at: new Date().toISOString(), payload: {text: 'Still editable'}});
    assert.equal(revision(current.state, 'after-error:n').text, 'Still editable');
  } finally {
    current.close();
  }
});

test('a saved custom folder missing its database is not initialized silently', t => {
  const {profile, current, destination} = fixture(t);
  try {
    saveLocation(profile, destination);
    assert.throws(() => openLibrary(readLocation(profile)), /could not find library.sqlite/);
    assert.deepEqual(fs.readdirSync(destination), []);
  } finally {
    current.close();
  }
});

test('a fresh profile starts in Documents/Slate while a legacy profile keeps its library', t => {
  const {profile, current, destination} = fixture(t);
  const freshProfile = join(destination, 'profile');
  const documents = join(destination, 'Documents', 'Slate');
  try {
    assert.deepEqual(startupLocation(profile, documents), {directory: profile, create: false, save: true});
    assert.deepEqual(startupLocation(freshProfile, documents), {directory: documents, create: true, save: true});
    fs.mkdirSync(freshProfile);
    const opened = openLibrary(documents, {create: true});
    opened.close();
    saveLocation(freshProfile, documents);
    assert.deepEqual(startupLocation(freshProfile, documents), {directory: documents, create: false, save: false});
  } finally {
    current.close();
  }
});

test('an old blank destination can be migrated into with its database and backups retained', t => {
  const {profile, current, destination} = fixture(t);
  const blank = openLibrary(destination, {create: true});
  const blankBackup = blank.backup();
  const blankPath = blank.path;
  blank.close();
  const before = fs.readFileSync(blankPath);
  fs.writeFileSync(join(profile, 'library-location.json'), JSON.stringify({directory: destination}));
  assert.deepEqual(recoveryFolder(profile, destination), {kind: 'default', directory: profile});

  let next;
  try {
    current.dispatch({type: 'NEW', id: 'restored-note', at: new Date().toISOString(), payload: {text: 'Recovered notes'}});
    next = switchLibrary(profile, current, destination, 'migrate');
    assert.equal(revision(next.state, 'restored-note:n').text, 'Recovered notes');
    const previous = fs.readdirSync(destination).find(name => name.startsWith('Previous Slate library '));
    assert.ok(previous);
    assert.deepEqual(fs.readFileSync(join(destination, previous, 'library.sqlite')), before);
    assert.ok(fs.existsSync(join(destination, previous, 'backups', basename(blankBackup.path))));
    assert.deepEqual(recoveryFolder(profile, destination), {kind: 'previous', directory: profile});
  } finally {
    next?.close();
    current.close();
  }
});

test('a visually blank destination with recoverable history is protected', t => {
  const {profile, current, destination} = fixture(t);
  const target = openLibrary(destination, {create: true});
  const id = target.state.workspace.active;
  const stamp = new Date().toISOString();
  target.dispatch({type: 'EDIT', id: 'write', at: stamp, payload: {id, base: target.state.notes[id].head, text: 'History'}});
  target.dispatch({type: 'UNDO', id: 'hide', at: stamp, payload: {id}});
  assert.equal(revision(target.state, id).text, '');
  target.close();
  try {
    assert.throws(() => switchLibrary(profile, current, destination, 'migrate'), /already has notes or history/);
    assert.deepEqual(fs.readdirSync(destination), ['library.sqlite']);
  } finally {
    current.close();
  }
});

test('a failed switch restores the original files of a reused blank destination', t => {
  const {profile, current, destination} = fixture(t);
  try {
    const blank = openLibrary(destination, {create: true});
    const backup = blank.backup();
    blank.close();
    const previous = fs.readFileSync(blank.path);
    fs.mkdirSync(join(profile, 'library-location.json'));
    assert.throws(() => switchLibrary(profile, current, destination, 'migrate'));
    assert.deepEqual(fs.readFileSync(blank.path), previous);
    assert.ok(fs.existsSync(backup.path));
    assert.deepEqual(fs.readdirSync(destination).sort(), ['backups', 'library.sqlite']);
  } finally {
    current.close();
  }
});

test('starting empty is explicit and cannot replace or open an existing library', t => {
  const {profile, current, destination} = fixture(t);
  current.dispatch({type: 'NEW', id: 'original', at: new Date().toISOString(), payload: {text: 'Preserved original'}});
  let fresh;
  try {
    fresh = switchLibrary(profile, current, destination, 'empty');
    assert.equal(readLocation(profile), destination);
    assert.equal(fresh.state.notes['original:n'], undefined);
    assert.equal(revision(current.state, 'original:n').text, 'Preserved original');
    const blankId = fresh.state.workspace.active;
    fresh.close();
    fresh = null;
    saveLocation(profile, profile);

    assert.throws(() => switchLibrary(profile, current, destination, 'empty'), /already.*library|library appeared/);
    assert.equal(readLocation(profile), null);
    fresh = openLibrary(destination);
    assert.equal(fresh.state.workspace.active, blankId);
  } finally {
    fresh?.close();
    current.close();
  }
});

test('restore opens a copy of the approved snapshot and keeps newer edits in the previous library', t => {
  const {profile, current, destination} = fixture(t);
  let restored;
  try {
    const at = new Date().toISOString();
    current.dispatch({type: 'NEW', id: 'in-backup', at, payload: {text: 'Earlier note'}});
    current.dispatch({type: 'PREF', id: 'backup-theme', at, payload: {theme: 'dark'}});
    const source = current.backup(join(destination, 'Saved #1%.sqlite')).path;
    const originalBytes = fs.readFileSync(source);
    const preview = previewBackup(source, current);
    assert.equal(preview.noteCount, 2);
    assert.deepEqual(fs.readdirSync(destination), [basename(source)]);
    current.dispatch({type: 'NEW', id: 'newer', at, payload: {text: 'Keep newer edits'}});
    restored = restoreBackup(profile, current, preview);
    const restoredFolder = dirname(restored.path);
    assert.equal(readLocation(profile), restoredFolder);
    assert.equal(revision(restored.state, 'in-backup:n').text, 'Earlier note');
    assert.equal(restored.state.prefs.theme, 'dark');
    assert.equal(restored.state.notes['newer:n'], undefined);
    assert.equal(revision(current.state, 'newer:n').text, 'Keep newer edits');
    assert.deepEqual(recoveryFolder(profile, restoredFolder), {kind: 'previous', directory: profile});
    assert.deepEqual(fs.readFileSync(source), originalBytes);
  } finally {
    restored?.close();
    current.close();
  }
});

test('restore rejects invalid or changed snapshots and rolls back a failed pointer write', t => {
  const {profile, current, destination} = fixture(t);
  try {
    const invalid = join(destination, 'invalid.sqlite');
    fs.writeFileSync(invalid, 'not a backup');
    assert.throws(() => previewBackup(invalid, current), /Could not read a Slate/);
    assert.throws(() => previewBackup(current.path, current), /Choose a .*backup/);

    const source = current.backup(join(destination, 'backup.sqlite')).path;
    const preview = previewBackup(source, current);
    fs.appendFileSync(source, 'changed');
    assert.throws(() => restoreBackup(profile, current, preview), /backup changed/);
    assert.equal(readLocation(profile), null);

    const another = current.backup(join(destination, 'another.sqlite')).path;
    fs.mkdirSync(join(profile, 'library-location.json'));
    const expected = fs.readdirSync(profile);
    assert.throws(() => restoreBackup(profile, current, previewBackup(another, current)));
    assert.deepEqual(fs.readdirSync(profile), expected);
    assert.ok(fs.existsSync(another));
  } finally {
    current.close();
  }
});
