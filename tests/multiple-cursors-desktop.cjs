const {_electron:electron, expect} = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.test-data'), {recursive:true});
fs.mkdirSync(path.join(root, 'test-results'), {recursive:true});
const data = fs.mkdtempSync(path.join(root, '.test-data', 'multiple-cursors-'));
const errors = [];
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
let app, page;
const editor = () => page.getByTestId('note-editor');
const press = key => editor().press(key);
const shortcut = key => press(mod + '+' + key);

async function launch() {
  app = await electron.launch({args:['--no-sandbox', root], env:{...process.env, MARGIN_DATA_DIR:data}, timeout:30000});
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await editor().waitFor();
}

async function quit() {
  const closed = app.waitForEvent('close');
  await page.getByRole('button', {name:'Close window', exact:true}).click();
  await closed;
  app = null;
}

async function state() {
  await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
  return page.evaluate(async () => (await window.margin.load()).state);
}

async function editMenu(label) {
  await page.getByRole('navigation', {name:'Application menu'}).getByRole('button', {name:'Edit', exact:true}).click();
  await page.getByRole('menuitem', {name:label, exact:true}).click();
}

(async () => {
  try {
    const {revision} = await import('../core/model.mjs');
    await launch();
    await editor().fill('red redder red\nred');
    const id = (await state()).workspace.active;
    const view = async () => (await state()).workspace.views[id];
    const text = async () => revision(await state(), id).text;
    await shortcut(process.platform === 'darwin' ? 'ArrowUp' : 'Home');
    await shortcut('d');
    await shortcut('d');
    await expect.poll(async () => (await view()).extra?.length).toBe(1);
    await expect(page.locator('.cursor-count')).toHaveText('2 cursors');
    await shortcut('c');
    await expect.poll(() => app.evaluate(({clipboard}) => clipboard.readText().replace(/\r\n/g, '\n'))).toBe('red\nred');
    const selected = await view();
    await app.evaluate(({clipboard}) => clipboard.writeText('blue\ngold'));
    await shortcut('v');
    await expect.poll(text).toBe('blue redder gold\nred');
    const pasted = await view();
    await quit();
    await launch();
    assert.deepEqual((await view()).extra, pasted.extra);
    await shortcut('z');
    await expect.poll(text).toBe('red redder red\nred');
    assert.deepEqual((await view()).extra, selected.extra);
    await shortcut('Shift+z');
    await expect.poll(text).toBe('blue redder gold\nred');
    await page.keyboard.type('!');
    await expect.poll(text).toBe('blue! redder gold!\nred');
    await press('Escape');
    await expect.poll(async () => (await view()).extra).toBeUndefined();
    console.log('PASS next whole occurrence, clipboard distribution, restart, undo and redo');

    await editor().fill('one\ntwo\nthree');
    await shortcut('a');
    await shortcut('Shift+l');
    await expect.poll(async () => (await view()).extra?.length).toBe(2);
    await page.keyboard.type('X');
    await expect.poll(text).toBe('X\nX\nX');
    await shortcut('z');
    await expect.poll(text).toBe('one\ntwo\nthree');
    await editMenu('Keep primary selection');
    await expect.poll(async () => (await view()).extra).toBeUndefined();
    const lines = editor().locator('.cm-line');
    await lines.first().click({position:{x:1, y:6}});
    await lines.last().click({position:{x:1, y:6}, modifiers:['Alt']});
    await expect.poll(async () => (await view()).extra?.length).toBe(1);
    await page.keyboard.type('>');
    await expect.poll(text).toBe('>one\ntwo\n>three');
    console.log('PASS split selection into lines, primary selection menu and Alt+click');

    await app.evaluate(({clipboard,nativeImage}) => {
      clipboard.writeImage(nativeImage.createFromBitmap(Buffer.from([0,0,255,255]), {width:1,height:1}));
    });
    await shortcut('v');
    const images = editor().locator('img[data-slate-attachment]');
    await expect(images).toHaveCount(2);
    const references = await images.evaluateAll(nodes => nodes.map(n => n.dataset.slateAttachment));
    assert.equal(references[0], references[1]);
    await shortcut('z');
    await expect.poll(text).toBe('>one\ntwo\n>three');
    await expect(images).toHaveCount(0);
    await quit();
    assert.deepEqual(errors, []);
    console.log('PASS shared image paste at both carets and one-step undo');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    if (page && !page.isClosed()) await page.screenshot({path:path.join(root, 'test-results', 'multiple-cursors-failure.png')}).catch(() => {});
    if (app) await app.close().catch(() => {});
  }
})();
