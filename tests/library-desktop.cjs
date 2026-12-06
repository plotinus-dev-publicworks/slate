const assert = require('node:assert/strict');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {_electron: electron, expect} = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'slate-library-desktop-')));
const original = path.join(temp, 'Profile');
const migrated = path.join(temp, 'Migrated notes');
const separate = path.join(temp, 'Separate library');
const empty = path.join(temp, 'Start empty');
const legacyBlank = path.join(temp, 'Empty folder from 1.9.0');
for (const directory of [migrated, separate, empty]) fs.mkdirSync(directory);
let app, page;

async function launch(entry = root, customProfile = true) {
  const env = {...process.env};
  if (customProfile) env.MARGIN_DATA_DIR = original;
  else delete env.MARGIN_DATA_DIR;
  app = await electron.launch({args: ['--no-sandbox', entry], env});
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  await editor().waitFor();
}
const editor = () => page.getByTestId('note-editor');
const snapshot = () => page.evaluate(() => window.margin.load());
const button = name => page.getByRole('button', {name, exact: true});

async function settings() {
  await button('Settings').click();
  await page.getByRole('tab', {name: 'Library', exact: true}).click();
  return page.getByTestId('current-library-folder').innerText();
}

async function choose(name, folder, {reload = true, response = 0} = {}) {
  await app.evaluate(({dialog}, {location, response}) => {
    globalThis.slateLibraryWarning = null;
    dialog.showOpenDialog = async () => ({canceled: !location, filePaths: location ? [location] : []});
    dialog.showMessageBox = async (owner, options) => {
      globalThis.slateLibraryWarning = options;
      return {response};
    };
  }, {location: folder, response});
  if (reload) await clickAndReload(name);
  else {
    await button(name).click();
    await expect(button(name)).toBeEnabled();
  }
  return app.evaluate(() => globalThis.slateLibraryWarning);
}

async function clickAndReload(name) {
  await Promise.all([page.waitForEvent('load'), button(name).click()]);
  await editor().waitFor();
}

async function quit() {
  const closed = app.waitForEvent('close');
  await button('Close window').click();
  await closed;
  app = null;
}

(async () => {
  try {
    const {openLibrary} = await import('../core/library-location.mjs');
    const other = openLibrary(separate, {create: true});
    other.dispatch({type: 'NEW', id: 'separate', at: new Date().toISOString(), payload: {text: 'Separate note'}});
    other.close();
    const blank = openLibrary(legacyBlank, {create: true});
    blank.backup();
    blank.close();
    await launch();
    await page.getByRole('navigation', {name: 'Application menu'}).getByRole('button', {name: 'File', exact: true}).click();
    await page.getByRole('menuitem', {name: 'Settings…', exact: true}).click();
    const general = page.getByRole('tab', {name: 'General', exact: true});
    const editorTab = page.getByRole('tab', {name: 'Editor', exact: true});
    const libraryTab = page.getByRole('tab', {name: 'Library', exact: true});
    await expect(general).toBeFocused();
    await expect(button('Paper')).toBeVisible();
    await general.press('ArrowRight');
    await expect(editorTab).toBeFocused();
    await expect(page.getByLabel('Writing font')).toBeVisible();
    await expect(button('Paper')).toBeHidden();
    await editorTab.press('End');
    await expect(libraryTab).toBeFocused();
    await expect(button('Choose folder…')).toBeVisible();
    await libraryTab.press('Home');
    await expect(general).toBeFocused();
    await button('Close dialog').click();
    console.log('PASS one Settings menu with keyboard navigation across General, Editor and Library');
    await editor().fill('Library example\n\nKeep this history.');
    const row = page.locator('.compact-note-list .tree-note').filter({hasText: 'Library example'});
    await row.waitFor();
    assert.ok((await row.boundingBox()).height <= 34);
    assert.equal(await row.locator('.note-row-summary').count(), 0);
    assert.equal(await page.locator('.breadcrumb').count(), 0);
    await button('New group').click();
    await page.getByRole('textbox', {name: 'Group name'}).fill('Projects');
    await button('Create group').click();
    await page.getByRole('navigation', {name: 'Application menu'}).getByRole('button', {name: 'Note', exact: true}).click();
    await page.getByRole('menuitem', {name: 'Move to group…', exact: true}).click();
    await page.getByRole('dialog', {name: 'Move to group'}).getByRole('button', {name: 'Projects', exact: true}).click();
    await page.locator('.breadcrumb').getByRole('button', {name: 'Projects', exact: true}).waitFor();

    await editor().press('Control+End');
    await app.evaluate(({clipboard, nativeImage}) => {
      clipboard.writeImage(nativeImage.createFromBitmap(Buffer.from([0, 0, 255, 255]), {width: 1, height: 1}));
    });
    await editor().press('Control+v');
    await editor().locator('img[data-slate-attachment]').waitFor();
    const originalNote = (await snapshot()).state.workspace.active;

    assert.equal(await settings(), original);
    const oldBackup = (await page.evaluate(() => window.margin.backups()))[0].name;
    assert.equal(await choose('Choose folder…', null, {reload: false}), null);
    assert.equal((await snapshot()).dataPath, original);
    const warning = await choose('Choose folder…', migrated, {reload: false, response: 2});
    assert.equal(warning.type, 'warning');
    assert.deepEqual(warning.buttons, ['Migrate notes', 'Start empty', 'Cancel']);
    assert.equal(warning.defaultId, 0);
    assert.equal(warning.cancelId, 2);
    assert.ok(warning.detail.includes(original) && warning.detail.includes(migrated));
    assert.equal((await snapshot()).dataPath, original);
    assert.deepEqual(fs.readdirSync(migrated), []);
    await button('Close dialog').click();
    await editor().press('Control+End');
    await page.keyboard.insertText('\nFinal edit before migration.');
    await settings();
    await choose('Choose folder…', migrated);
    const copied = await snapshot();
    assert.equal(copied.dataPath, migrated);
    assert.equal(copied.state.workspace.active, originalNote);
    assert.match(await editor().innerText(), /Final edit before migration/);
    await editor().locator('img[data-slate-attachment]').waitFor();
    assert.ok(Object.values(copied.state.revisions).filter(item => item.noteId === originalNote).length > 1);
    assert.ok(fs.existsSync(path.join(migrated, 'backups', oldBackup)));
    assert.ok(fs.existsSync(path.join(original, 'library.sqlite')));
    console.log('PASS compact rows, group breadcrumb, both cancellations, and confirmed migration of edits/images/history/backups');

    await settings();
    await choose('Choose folder…', empty, {response: 1});
    const startedEmpty = await snapshot();
    assert.equal(startedEmpty.dataPath, empty);
    assert.equal(startedEmpty.state.notes[originalNote], undefined);
    assert.ok(fs.existsSync(path.join(migrated, 'library.sqlite')));
    await settings();
    await clickAndReload('Open previous library');
    assert.equal((await snapshot()).state.workspace.active, originalNote);

    await settings();
    await choose('Migrate existing notes…', original, {reload: false});
    await page.getByText(/already has notes or history/).waitFor();
    assert.equal((await snapshot()).dataPath, migrated);
    const openWarning = await choose('Choose folder…', separate);
    assert.deepEqual(openWarning.buttons, ['Open library', 'Cancel']);
    const fresh = await snapshot();
    assert.equal(fresh.dataPath, separate);
    assert.equal(fresh.state.notes[originalNote], undefined);
    assert.match(await editor().innerText(), /Separate note/);
    await settings();
    await clickAndReload('Open previous library');
    assert.equal((await snapshot()).state.workspace.active, originalNote);
    await quit();
    await launch();
    assert.equal((await snapshot()).dataPath, migrated);
    assert.match(await editor().innerText(), /Final edit before migration/);
    await settings();
    await choose('Choose folder…', original);
    assert.equal((await snapshot()).dataPath, original);
    assert.equal((await snapshot()).state.workspace.active, originalNote);

    const captured = await page.evaluate(() => window.margin.backup());
    const oldRevisions = Object.keys((await snapshot()).state.revisions).length;
    await editor().press('Control+End');
    await page.keyboard.insertText('\nNewer edits stay in the previous library.');
    await settings();
    const preview = await choose('Restore from backup…', captured.path, {reload: false, response: 1});
    assert.deepEqual(preview.buttons, ['Restore copy', 'Cancel']);
    assert.ok(preview.detail.includes(path.basename(captured.path)));
    assert.equal((await snapshot()).dataPath, original);
    const invalid = path.join(temp, 'invalid.sqlite');
    fs.writeFileSync(invalid, 'not a backup');
    await choose('Restore from backup…', invalid, {reload: false});
    await page.getByRole('alert').filter({hasText:'Could not read a Slate'}).waitFor();
    await choose('Restore from backup…', captured.path);
    const restored = await snapshot();
    assert.equal(path.dirname(restored.dataPath), original);
    assert.equal(Object.keys(restored.state.revisions).length, oldRevisions);
    assert.doesNotMatch(await editor().innerText(), /Newer edits/);
    await editor().locator('img[data-slate-attachment]').waitFor();
    await page.getByRole('status').filter({hasText:'Backup restored.'}).waitFor();
    await settings();
    await clickAndReload('Open previous library');
    assert.match(await editor().innerText(), /Newer edits stay in the previous library/);
    console.log('PASS guided backup preview, cancellation, invalid backup, image and history restore, and reopening newer edits');
    await quit();

    // Reproduce the old blank-folder selection with no previous-folder field.
    fs.writeFileSync(path.join(original, 'library-location.json'), JSON.stringify({directory: legacyBlank}));
    await launch();
    assert.equal((await snapshot()).dataPath, legacyBlank);
    assert.equal((await snapshot()).state.notes[originalNote], undefined);
    await settings();
    await clickAndReload('Open default library');
    assert.equal((await snapshot()).state.workspace.active, originalNote);
    await settings();
    await choose('Migrate existing notes…', legacyBlank);
    assert.equal((await snapshot()).dataPath, legacyBlank);
    assert.match(await editor().innerText(), /Final edit before migration/);
    assert.ok(fs.readdirSync(legacyBlank).some(name => name.startsWith('Previous Slate library ')));
    await quit();
    console.log('PASS collision protection, restart, and recovery from a 1.9.0 blank folder followed by migration into it');

    const appData = path.join(temp, 'Fresh app data');
    const documents = path.join(temp, 'Documents');
    fs.mkdirSync(appData);
    fs.mkdirSync(documents);
    const bootstrap = path.join(temp, 'first-launch.cjs');
    fs.writeFileSync(bootstrap, `const {app}=require('electron');\napp.setPath('appData',${JSON.stringify(appData)});\napp.setPath('documents',${JSON.stringify(documents)});\nrequire(${JSON.stringify(path.join(root, 'electron', 'main.cjs'))});\n`);
    await launch(bootstrap, false);
    assert.equal((await snapshot()).dataPath, path.join(documents, 'Slate'));
    assert.ok(fs.existsSync(path.join(documents, 'Slate', 'library.sqlite')));
    assert.ok(!fs.existsSync(path.join(appData, 'Margin', 'library.sqlite')));
    await quit();
    console.log('PASS first launch uses the operating system Documents/Slate directory');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    if (app) await app.close().catch(() => {});
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
})();
