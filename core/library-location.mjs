import fs from 'node:fs';
import {dirname, isAbsolute, join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Store} from './store.mjs';
import {SCHEMA} from './model.mjs';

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

function locations(profile) {
  const file = join(profile, locationName);
  if (!existing(file)) return {directory: null, previous: null, configured: false};
  const {directory, previous} = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (directory !== null && (typeof directory !== 'string' || !isAbsolute(directory))) {
    throw new Error('Slate could not read the saved library folder.');
  }
  return {directory, previous: typeof previous === 'string' && isAbsolute(previous) ? previous : null, configured: true};
}

export function readLocation(profile) { return locations(profile).directory; }

export function saveLocation(profile, directory, previous = null) {
  const selected = relative(fs.realpathSync(profile), directory) ? directory : null;
  atomicWrite(join(profile, locationName), JSON.stringify({directory: selected, previous}));
}

export function defaultLibrary(profile, documents) {
  return existing(join(profile, databaseName)) ? profile : documents;
}

export function startupLocation(profile, documents) {
  const {directory, configured} = locations(profile);
  if (configured) return {directory: directory ?? profile, create: false, save: false};
  const initial = defaultLibrary(profile, documents);
  return {directory: initial, create: !existing(join(initial, databaseName)), save: true};
}

export function recoveryFolder(profile, current, documents = profile) {
  function available(folder) {
    if (!folder) return null;
    try {
      const directory = resolveFolder(folder);
      return relative(current, directory) && existing(join(directory, databaseName))?.isFile() ? directory : null;
    } catch { return null; }
  }
  let saved;
  try { saved = locations(profile).previous; } catch {}
  const previous = available(saved);
  if (previous) return {directory: previous, kind: 'previous'};
  const fallback = available(profile) || available(documents);
  if (fallback) return {directory: fallback, kind: 'default'};
  return null;
}

export function resolveFolder(path) {
  const directory = fs.realpathSync(path);
  if (!fs.statSync(directory).isDirectory()) throw new Error('Choose a library folder.');
  return directory;
}

function checkExistingLibrary(file, info, inspect, databasePath = file) {
  if (!info?.isFile()) throw new Error('Choose a folder with an ordinary Slate library file.');
  let db;
  try {
    db = new DatabaseSync(databasePath, {readOnly: true});
    const row = db.prepare('SELECT payload FROM library WHERE id=1').get();
    const record = JSON.parse(row?.payload);
    if (!Number.isInteger(record.schemaVersion) || typeof record.notes !== 'object' || !record.notes) throw new Error('Invalid library record.');
    return inspect?.(record, db);
  } catch (error) {
    throw new Error('Could not read a Slate library in this folder.', {cause: error});
  } finally {
    db?.close();
  }
}

const sidecars = ['-wal', '-shm', '-journal'];
const sameFileVersion = (a, b) => Boolean(a && b && ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'].every(key => a[key] === b[key]));
function requireUnusedDatabase(file) {
  if (['', ...sidecars].some(suffix => existing(file + suffix))) {
    throw new Error('This folder already contains Slate database files. Choose a different folder to migrate your library.');
  }
}

function requireClosedDatabase(file) {
  if (sidecars.some(suffix => existing(file + suffix))) throw new Error('The destination library has pending database files. Close it before migrating.');
}

function requireBlankLibrary(file) {
  const blank = checkExistingLibrary(file, existing(file), (state, db) => {
    if (state.schemaVersion !== SCHEMA || Object.keys(state.groups).length) return false;
    const notes = Object.values(state.notes);
    if (notes.length > 1 || notes.some(note => note.parentId !== null || note.status !== 'active' || note.dailyKey || note.pinned)) return false;
    const revisions = db.prepare('SELECT payload FROM revisions LIMIT 2').all();
    return revisions.length === notes.length && revisions.every(({payload}) => {
      const revision = JSON.parse(payload);
      return revision.text === '' && !revision.title;
    }) && !db.prepare('SELECT 1 FROM images LIMIT 1').get();
  });
  if (!blank) throw new Error('This destination already has notes or history. Choose a new folder or one containing only an empty Slate library.');
}

export function hasLibraryDatabase(folder) { return Boolean(existing(join(folder, databaseName))); }

export function openLibrary(folder, {create = false, exclusive = false} = {}) {
  if (create) fs.mkdirSync(folder, {recursive: true});
  const directory = resolveFolder(folder);
  const file = join(directory, databaseName);
  const info = existing(file);
  const backups = existing(join(directory, 'backups'));
  if (backups && !backups.isDirectory()) throw new Error('Slate needs an ordinary backups directory in the library folder.');
  if (info && exclusive) throw new Error('A Slate library appeared in this folder. Choose a different folder to start empty.');
  if (info) checkExistingLibrary(file, info);
  else {
    if (!create) throw new Error(`Slate could not find library.sqlite in ${directory}.`);
    if (backups) throw new Error('Choose a folder without an existing backups directory.');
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

function backupFileInfo(file) {
  const info = existing(file);
  if (!info?.isFile()) throw new Error('Choose a Slate backup file ending in .sqlite.');
  if (sidecars.some(suffix => existing(file + suffix))) throw new Error('Choose a closed Slate backup with no pending database files.');
  return info;
}

export function previewBackup(file, current) {
  backupFileInfo(file);
  const source = fs.realpathSync(file);
  const info = backupFileInfo(source);
  if (!relative(current.path, source) || sameFileVersion(info, existing(current.path))) {
    throw new Error('Choose a backup of the current library.');
  }
  const uri = pathToFileURL(source);
  uri.searchParams.set('immutable', '1');
  const databasePath = uri.href.replace(/^file:\/\/([^/]+)\//, 'file:////$1/');
  const noteCount = checkExistingLibrary(source, info, record => {
    if (record.schemaVersion < 1 || record.schemaVersion > SCHEMA) throw new Error('Unsupported backup version.');
    return Object.keys(record.notes).length;
  }, databasePath);
  return {source, info, noteCount};
}

export function restoreBackup(profile, current, {source, info}) {
  const previous = dirname(current.path);
  const prefix = `Restored Slate library ${new Date().toISOString().slice(0, 10)} `;
  let directory, candidate;
  try {
    if (!sameFileVersion(info, backupFileInfo(source))) throw new Error('The backup changed. Choose it again to review it.');
    directory = fs.mkdtempSync(join(previous, prefix));
    const file = join(directory, databaseName);
    fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
    if (!sameFileVersion(info, backupFileInfo(source))) throw new Error('The backup changed. Choose it again to review it.');
    const fd = fs.openSync(file, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    checkExistingLibrary(file, existing(file), (_record, db) => {
      if (db.prepare('PRAGMA quick_check(1)').get().quick_check !== 'ok') throw new Error('Backup integrity check failed.');
    });
    candidate = openLibrary(directory);
    saveLocation(profile, directory, previous);
    return candidate;
  } catch (error) {
    candidate?.close();
    if (directory) try { fs.rmSync(directory, {recursive: true, force: true}); } catch {}
    throw error;
  }
}

export function switchLibrary(profile, current, folder, mode) {
  if (!['open', 'empty', 'migrate'].includes(mode)) throw new Error('Unknown library folder action.');
  const directory = resolveFolder(folder);
  const previous = dirname(current.path);
  if (!relative(previous, directory)) return current;
  const file = join(directory, databaseName);
  const backups = join(directory, 'backups');
  const database = existing(file);
  const migrate = mode === 'migrate';
  const empty = mode === 'empty';
  const existingBackups = existing(backups);
  if (migrate) {
    if (database) {
      if (!database.isFile()) throw new Error('Choose a folder with an ordinary Slate library file.');
      requireClosedDatabase(file);
    } else requireUnusedDatabase(file);
    if (existingBackups && (!database || !existingBackups.isDirectory())) {
      throw new Error('Choose a folder without an existing backups directory, or a folder with an empty Slate library.');
    }
  }
  const createdFiles = [];
  const movedFiles = [];
  let stage, archive, createdBackups, candidate;
  function copy(source, target) {
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
    createdFiles.push(target);
    const fd = fs.openSync(target, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  function archiveFile(source, name) {
    const target = join(archive, name);
    fs.renameSync(source, target);
    movedFiles.push({source, target});
  }
  try {
    if (migrate) {
      stage = fs.mkdtempSync(join(directory, '.slate-migration-'));
      if (database) {
        // SQLite can create sidecars even for a read-only inspection of a WAL database.
        const inspected = join(stage, 'previous.sqlite');
        fs.copyFileSync(file, inspected, fs.constants.COPYFILE_EXCL);
        requireBlankLibrary(inspected);
      }
      const snapshot = join(stage, databaseName);
      current.backup(snapshot);
      const retained = current.backups().filter(item => existing(item.path)?.isFile());
      if (database) {
        requireClosedDatabase(file);
        const actual = existing(file);
        if (!sameFileVersion(actual, database)) {
          throw new Error('The destination library changed during migration. Try again.');
        }
        archive = fs.mkdtempSync(join(directory, `Previous Slate library ${new Date().toISOString().slice(0, 10)} `));
        archiveFile(file, databaseName);
        if (existingBackups) archiveFile(backups, 'backups');
      }
      if (retained.length) {
        fs.mkdirSync(backups);
        createdBackups = true;
        for (const item of retained) copy(item.path, join(backups, item.name));
      }
      copy(snapshot, file);
    }
    candidate = openLibrary(directory, {create: empty, exclusive: empty});
    if (empty) createdFiles.push(file);
    saveLocation(profile, directory, previous);
    return candidate;
  } catch (error) {
    candidate?.close();
    for (const name of createdFiles) try { fs.unlinkSync(name); } catch {}
    if (createdBackups) try { fs.rmdirSync(backups); } catch {}
    if (archive) {
      try {
        for (const {source, target} of movedFiles.reverse()) {
          if (existing(source)) throw new Error('The original destination name is occupied.');
          fs.renameSync(target, source);
        }
        fs.rmdirSync(archive);
      } catch {
        throw new Error(`Migration could not finish. The previous destination files are preserved in ${archive}.`, {cause: error});
      }
    }
    throw error;
  } finally {
    if (stage) try { fs.rmSync(stage, {recursive: true, force: true}); } catch {}
  }
}
