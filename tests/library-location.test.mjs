import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLibrary, readLocation, saveLocation, switchLibrary} from '../core/library-location.mjs';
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

    copy = switchLibrary(profile, current, destination, true);
    assert.equal(readLocation(profile), destination);
    assert.deepEqual(copy.state, current.state);
    assert.equal(copy.dispatch(note).duplicate, true);
    assert.equal(revision(copy.state, 'wal-edit:n').text, 'Saved in WAL');
    assert.deepEqual(fs.readFileSync(join(destination, 'backups', copy.backups()[0].name)), fs.readFileSync(prior.path));
    assert.ok(fs.existsSync(current.path));
    assert.equal(switchLibrary(profile, copy, destination, true), copy);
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
    assert.throws(() => switchLibrary(profile, current, destination, false), /Could not read a Slate library/);
    assert.equal(fs.readFileSync(invalid, 'utf8'), 'not a Slate database');
    fs.unlinkSync(invalid);

    next = switchLibrary(profile, current, destination, false);
    assert.notEqual(next.state.workspace.active, current.state.workspace.active);
    next.close();
    next = undefined;
    saveLocation(profile, profile);
    assert.throws(() => switchLibrary(profile, current, destination, true), /already contains Slate database/);
    assert.equal(readLocation(profile), null);
    next = switchLibrary(profile, current, destination, false);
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
    assert.throws(() => switchLibrary(profile, current, destination, true));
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
