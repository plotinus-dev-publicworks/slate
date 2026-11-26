import fs from 'node:fs';
import {dirname, isAbsolute, join, relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Store} from './store.mjs';

const locationName = 'library-location.json';
const databaseName = 'library.sqlite';

function existing(path) {
  try { return fs.lstatSync(path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function atomicWrite(file, data) {
  const temp = `${file}.${randomUUID()}.tmp`;
  let fd;
  try {
    fd = fs.openSync(temp, 'wx');
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temp, file);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch {}
    throw error;
  }
}

export function readLocation(profile) {
  const file = join(profile, locationName);
  if (!existing(file)) return null;
  const {directory} = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (directory !== null && (typeof directory !== 'string' || !isAbsolute(directory))) {
    throw new Error('Slate could not read the saved library folder.');
  }
  return directory;
}

export function saveLocation(profile, directory) {
  const selected = relative(fs.realpathSync(profile), directory) ? directory : null;
  atomicWrite(join(profile, locationName), JSON.stringify({directory: selected}));
}

export function resolveFolder(path) {
  const directory = fs.realpathSync(path);
  if (!fs.statSync(directory).isDirectory()) throw new Error('Choose a library folder.');
  return directory;
}

function checkExistingLibrary(file, info) {
  if (!info.isFile()) throw new Error('Choose a folder with an ordinary Slate library file.');
  let db;
  try {
    db = new DatabaseSync(file, {readOnly: true});
    const row = db.prepare('SELECT payload FROM library WHERE id=1').get();
    const record = JSON.parse(row?.payload);
    if (!Number.isInteger(record.schemaVersion) || typeof record.notes !== 'object' || !record.notes) throw new Error('Invalid library record.');
  } catch (error) {
    throw new Error('Could not read a Slate library in this folder.', {cause: error});
  } finally {
    db?.close();
  }
}

function requireUnusedDatabase(file) {
  if (['', '-wal', '-shm', '-journal'].some(suffix => existing(file + suffix))) {
    throw new Error('This folder already contains Slate database files. Choose a different folder to migrate your library.');
  }
}

export function openLibrary(folder, {create = false, exclusive = false} = {}) {
  if (create) fs.mkdirSync(folder, {recursive: true});
  const directory = resolveFolder(folder);
  const file = join(directory, databaseName);
  const info = existing(file);
  const backups = existing(join(directory, 'backups'));
  if (backups && !backups.isDirectory()) throw new Error('Slate needs an ordinary backups directory in the library folder.');
  if (info && exclusive) throw new Error('This folder already contains a Slate library. Choose the folder again to open it.');
  if (info) checkExistingLibrary(file, info);
  else {
    if (!create) throw new Error(`Slate could not find library.sqlite in ${directory}.`);
    requireUnusedDatabase(file);
    fs.closeSync(fs.openSync(file, 'wx'));
  }
  let store;
  try {
    store = new Store(file);
    if (store.state.seq === 0 && !Object.keys(store.state.notes).length) {
      store.dispatch({id: randomUUID(), at: new Date().toISOString(), type: 'NEW', payload: {}});
    }
    return store;
  } catch (error) {
    store?.close();
    if (!info) try { fs.unlinkSync(file); } catch {}
    throw error;
  }
}

export function switchLibrary(profile, current, folder, migrate) {
  const directory = resolveFolder(folder);
  if (!relative(dirname(current.path), directory)) return current;
  const file = join(directory, databaseName);
  const backups = join(directory, 'backups');
  const create = !existing(file);
  if (migrate) requireUnusedDatabase(file);
  if ((migrate || create) && existing(backups)) {
    throw new Error('This folder already has a backups directory. Choose a folder without an existing library or backups.');
  }
  const createdFiles = [];
  let stage, createdBackups, candidate;
  function copy(source, target) {
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
    createdFiles.push(target);
    const fd = fs.openSync(target, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  try {
    if (migrate) {
      stage = fs.mkdtempSync(join(directory, '.slate-migration-'));
      const snapshot = join(stage, databaseName);
      current.backup(snapshot);
      const retained = current.backups().filter(item => existing(item.path)?.isFile());
      if (retained.length) {
        fs.mkdirSync(backups);
        createdBackups = true;
        for (const item of retained) copy(item.path, join(backups, item.name));
      }
      copy(snapshot, file);
    }
    candidate = openLibrary(directory, {create: create && !migrate, exclusive: create && !migrate});
    if (create && !migrate) createdFiles.push(file);
    saveLocation(profile, directory);
    return candidate;
  } catch (error) {
    candidate?.close();
    for (const name of createdFiles) try { fs.unlinkSync(name); } catch {}
    if (createdBackups) try { fs.rmdirSync(backups); } catch {}
    throw error;
  } finally {
    if (stage) try { fs.rmSync(stage, {recursive: true, force: true}); } catch {}
  }
}
