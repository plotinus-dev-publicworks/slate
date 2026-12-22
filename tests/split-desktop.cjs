const {_electron:electron, expect} = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.test-data'), {recursive:true});
fs.mkdirSync(path.join(root, 'test-results'), {recursive:true});
const data = fs.mkdtempSync(path.join(root, '.test-data', 'split-'));
const errors = [];
let app, page;
const button = name => page.getByRole('button', {name, exact:true});
const pane = side => page.locator(`.document-pane[data-side="${side}"]`);
const editor = side => pane(side).getByTestId('note-editor');
const divider = () => page.getByRole('separator', {name:'Resize panes', exact:true});
const picker = () => page.getByRole('dialog', {name:'Open side by side', exact:true});

async function launch() {
  app = await electron.launch({args:['--no-sandbox', root], env:{...process.env, MARGIN_DATA_DIR:data}, timeout:30000});
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.getByTestId('note-editor').first().waitFor();
}

async function quit() {
  const closed = app.waitForEvent('close');
  await button('Close window').click();
  await closed;
  app = null;
}

async function state() {
  await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
  return page.evaluate(async () => (await window.margin.load()).state);
}

async function openBeside(name) {
  await page.locator('.sidebar .note-row-main').filter({hasText:name}).click({button:'right'});
  await page.getByRole('menuitem', {name:'Open side by side', exact:true}).click();
  await expect(page.getByTestId('note-editor')).toHaveCount(2);
}

async function append(side, value) {
  await editor(side).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(value);
  await expect(editor(side)).toContainText(value);
}

async function resize() {
  await divider().press('ArrowRight');
  assert.ok((await state()).workspace.split.ratio > 50);
  await divider().dblclick();
  assert.equal((await state()).workspace.split.ratio, 50);
  const box = await divider().boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await divider().evaluate(el => el.addEventListener('pointerdown', event => {
    window.dragId = event.pointerId;
  }, {once:true}));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, {steps:4});
  await divider().evaluate(el => el.dispatchEvent(new PointerEvent('pointercancel', {
    bubbles:true, pointerId:window.dragId,
  })));
  await page.mouse.up();
  await expect(divider()).toHaveAttribute('aria-valuenow', '50');
  assert.equal((await state()).workspace.split.ratio, 50);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, {steps:4});
  assert.ok((await pane('left').boundingBox()).width > (await pane('right').boundingBox()).width);
  assert.equal((await state()).workspace.split.ratio, 50, 'Drag preview must not commit before release');
  await page.mouse.up();
  assert.ok((await state()).workspace.split.ratio > 50);
}

async function delayedPaste() {
  // Keep the clipboard read in flight while a different pane takes focus.
  await editor('left').click();
  await editor('left').evaluate(el => {
    const png = document.createElement('canvas').toDataURL().split(',')[1];
    const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
    const file = new File([bytes], 'test.png', {type:'image/png'});
    file.arrayBuffer = () => new Promise(resolve => {window.finishPaste = () => resolve(bytes.buffer);});
    const event = new Event('paste', {bubbles:true, cancelable:true});
    Object.defineProperty(event, 'clipboardData', {value:{files:[file]}});
    el.dispatchEvent(event);
  });
  await editor('right').click();
  await page.evaluate(() => window.finishPaste());
  await page.getByText(/insertion point changed/i).waitFor();
  await expect(page.locator('.note-image')).toHaveCount(0);
}

(async () => {
  try {
    const {revision, activeNoteId} = await import('../core/model.mjs');
    const route = 'Route ideas\nTake the ridge', list = 'Packing list\nWater';
    await launch();
    await page.getByTestId('note-editor').fill(route);
    const left = (await state()).workspace.active;
    await button('New note').click();
    await page.getByTestId('note-editor').fill(list);
    const right = (await state()).workspace.active;
    await page.getByRole('tab', {name:/Route ideas/}).click();
    await openBeside('Packing list');
    await expect(pane('right')).toHaveClass(/focused/);
    assert.deepEqual((await state()).workspace.split, {side:'right', other:left, ratio:50});
    await append('left', ' at dawn');
    await append('right', ' and snacks');
    await editor('left').click();
    await page.keyboard.press('Control+z');
    await expect(editor('left')).not.toContainText('at dawn');
    await expect(editor('right')).toContainText('and snacks');
    assert.equal(revision(await state(), left).text, route);
    await page.keyboard.press('Control+Shift+z');
    await expect(editor('left')).toContainText('at dawn');
    await delayedPaste();
    await resize();
    await editor('left').click();
    const before = await state();
    assert.equal(before.workspace.split.side, 'left');
    assert.equal(before.workspace.split.other, right);
    assert.equal(revision(before, left).text, route + ' at dawn');
    assert.equal(revision(before, right).text, list + ' and snacks');
    await quit();
    await launch();
    await expect(pane('left')).toHaveClass(/focused/);
    await expect(editor('left')).toContainText('at dawn');
    await expect(editor('right')).toContainText('and snacks');
    assert.deepEqual((await state()).workspace.split, before.workspace.split);
    assert.ok((await pane('left').boundingBox()).width > (await pane('right').boundingBox()).width);
    await button('Exit split view').click();
    await expect(page.getByTestId('note-editor')).toHaveCount(1);
    const single = await state();
    assert.ok(!single.workspace.split);
    assert.equal(activeNoteId(single), left);
    assert.deepEqual(single.workspace.tabs, before.workspace.tabs);
    console.log('PASS independent edits, undo, delayed paste, resize, persisted split and exit');

    await page.getByTestId('note-editor').click();
    await page.keyboard.press('Control+Shift+Backslash');
    const query = picker().getByRole('combobox', {name:'Search notes'});
    await query.fill('Packing');
    await query.press('Enter');
    await expect(editor('right')).toContainText('and snacks');
    await expect(editor('right')).toBeFocused();
    await button('Preview Markdown').click();
    await expect(pane('right').locator('.markdown-preview')).toContainText('and snacks');
    await expect(editor('left')).toBeVisible();
    await button('Edit note').click();
    assert.equal((await state()).workspace.query, single.workspace.query);
    await button('Close left pane').click();
    await expect(page.getByTestId('note-editor')).toContainText('and snacks');
    assert.deepEqual((await state()).workspace.tabs, before.workspace.tabs);
    await button('Split view').click();
    await picker().getByRole('button', {name:'New note', exact:true}).click();
    await editor('right').fill('Trail guide');
    const parent = activeNoteId(await state());
    await button('Close left pane').click();
    await button('New subnote').click();
    await page.getByTestId('note-editor').fill('Low tide');
    const child = activeNoteId(await state());
    await openBeside('Trail guide');
    await expect(editor('left')).toContainText('Low tide');
    await expect(editor('right')).toContainText('Trail guide');
    await button('Close tab Trail guide').click();
    await expect(page.getByTestId('note-editor')).toHaveCount(1);
    await quit();
    await launch();
    const after = await state();
    assert.ok(!after.workspace.split);
    assert.deepEqual(after.workspace.tabs, before.workspace.tabs);
    assert.equal(after.notes[child].parentId, parent);
    assert.equal(revision(after, child).text, 'Low tide');
    await quit();
    assert.deepEqual(errors, []);
    console.log('PASS note picker, new note, pane close, parent and subnote lifecycle across restart');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    if (page && !page.isClosed()) await page.screenshot({path:path.join(root, 'test-results', 'split-failure.png')}).catch(() => {});
    if (app) await app.close().catch(() => {});
  }
})();
