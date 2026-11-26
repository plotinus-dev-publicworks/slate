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
for (const directory of [migrated, separate]) fs.mkdirSync(directory);
let app, page;

async function launch() {
  app = await electron.launch({args: ['--no-sandbox', root], env: {...process.env, MARGIN_DATA_DIR: original}});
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
  if (reload) {
    await Promise.all([page.waitForEvent('load'), button(name).click()]);
    await editor().waitFor();
  } else await button(name).click();
}

async function quit() {
  const closed = app.waitForEvent('close');
  await button('Close window').click();
  await closed;
  app = null;
}

(async () => {
  try {
    await launch();
    await editor().fill('Library example\n\nKeep this history.');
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
    await choose('Migrate existing notes…', migrated);
    const copied = await snapshot();
    assert.equal(copied.dataPath, migrated);
    assert.equal(copied.state.workspace.active, originalNote);
    assert.match(await editor().innerText(), /Final edit before migration/);
    await editor().locator('img[data-slate-attachment]').waitFor();
    assert.ok(Object.values(copied.state.revisions).filter(item => item.noteId === originalNote).length > 1);
    assert.ok(fs.existsSync(path.join(migrated, 'backups', oldBackup)));
    assert.ok(fs.existsSync(path.join(original, 'library.sqlite')));
    console.log('PASS group breadcrumb, cancel, migration of edits/images/history/backups, and intact source');

    await settings();
    await choose('Migrate existing notes…', original, false);
    await page.getByText(/already contains Slate database files/).waitFor();
    assert.equal((await snapshot()).dataPath, migrated);
    await choose('Choose folder…', separate);
    const fresh = await snapshot();
    assert.equal(fresh.dataPath, separate);
    assert.equal(fresh.state.notes[originalNote], undefined);
    await editor().fill('Separate note');
    await settings();
    await choose('Choose folder…', migrated);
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
    console.log('PASS collision rejection, separate library, switching back, and persisted folder on app restart');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    if (app) await app.close().catch(() => {});
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
})();
