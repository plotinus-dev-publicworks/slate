const assert = require('node:assert/strict');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {_electron: electron} = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'slate-library-desktop-')));
const original = path.join(temp, 'Profile');
const migrated = path.join(temp, 'Migrated notes');
const separate = path.join(temp, 'Separate library');
const legacyBlank = path.join(temp, 'Empty folder from 1.9.0');
for (const directory of [migrated, separate]) fs.mkdirSync(directory);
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
  await button('Appearance and settings').click();
  return page.getByTestId('current-library-folder').innerText();
}

async function choose(name, folder, reload = true) {
  await app.evaluate(({dialog}, location) => {
    dialog.showOpenDialog = async () => ({canceled: !location, filePaths: location ? [location] : []});
  }, folder);
  if (reload) await clickAndReload(name);
  else await button(name).click();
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
    await choose('Choose folder…', null, false);
    assert.equal((await snapshot()).dataPath, original);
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
    console.log('PASS compact rows, group breadcrumb, cancel, and automatic migration of edits/images/history/backups');

    await settings();
    await choose('Migrate existing notes…', original, false);
    await page.getByText(/already has notes or history/).waitFor();
    assert.equal((await snapshot()).dataPath, migrated);
    await choose('Choose folder…', separate);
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
