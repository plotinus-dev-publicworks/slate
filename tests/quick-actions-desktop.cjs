const {_electron:electron, expect} = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
for (const dir of ['.test-data', 'test-results']) fs.mkdirSync(path.join(root, dir), {recursive:true});
const data = fs.mkdtempSync(path.join(root, '.test-data', 'quick-actions-'));
const errors = [];
let app, page;
const input = () => page.getByRole('combobox', {name:'Go to Anything'});
const press = key => page.keyboard.press(key);
const editor = () => page.locator('.document-pane.focused').getByTestId('note-editor');
const button = name => page.getByRole('button', {name, exact:true});
const heading = name => page.getByRole('heading', {name, exact:true}).waitFor();

async function launch() {
  app = await electron.launch({args:['--no-sandbox', root], env:{...process.env, MARGIN_DATA_DIR:data}});
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await editor().waitFor();
}
async function quit() {
  const closed = app.waitForEvent('close');
  await button('Close window').click();
  await closed;
  app = null;
}
async function workspace() {
  await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
  return page.evaluate(async () => (await window.margin.load()).state.workspace);
}
async function lookup(query, key='Enter') {
  await press('Control+p');
  await input().fill(query);
  await input().press(key);
  await input().waitFor({state:'detached'});
}
async function run(name) {
  await press('Control+k');
  await expect(input()).toHaveValue('>');
  await page.keyboard.insertText(name);
  await expect(page.getByRole('option',{selected:true})).toContainText(name);
  await press('Enter');
  await input().waitFor({state:'detached'});
}
async function screenshot(name) {
  await page.screenshot({path:path.join(root, 'test-results', 'quick-' + name + '.png')});
}

(async () => {
  try {
    const {Store} = await import('../core/store.mjs');
    const store = new Store(path.join(data, 'library.sqlite'));
    const seed = (type, payload) => store.dispatch({id:crypto.randomUUID(), at:new Date().toISOString(), type, payload});
    const lines = Array.from({length:125}, (_, i) => 'Observation ' + (i + 1));
    lines[0] = '# Route ideas';
    lines[1] = 'Take the ridge from the station and meet at the old bridge.';
    lines[72] = '## Tide windows';
    const text = lines.join('\n');
    seed('GROUP_NEW', {id:'work',name:'Field guides'});
    seed('NEW', {noteId:'guide',title:'Coastal trail guide',text:'A weekend on the north coast',groupId:'work'});
    seed('NEW', {noteId:'route',title:'Route ideas',text,parentId:'guide'});
    seed('NEW', {noteId:'field',title:'Field observations',text:'Check the tide tables before choosing a route.',parentId:'guide'});
    seed('NEW', {noteId:'packing',title:'Packing list',text:'Compass\nWater\nWarm socks'});
    seed('NEW', {noteId:'other',title:'Weekend plans',text:'Leave after lunch.'});
    store.close();
    await launch();
    await editor().focus();
    await press('Control+End');
    const initial = await workspace();
    await press('Control+p');
    await expect(input()).toBeFocused();
    await press('ArrowDown');
    await expect(page.locator('.quick-preview')).toContainText('Compass');
    await screenshot('notes');
    await press('Escape');
    await expect(editor()).toBeFocused();
    await press('Control+p');
    await input().fill('>theme');
    await press('Control+p');
    await expect(input()).toHaveValue('');
    await press('Control+k');
    await expect(input()).toHaveValue('>');
    await press('Control+p');
    await expect(input()).toHaveValue('');
    await press('Escape');
    await expect(editor()).toBeFocused();
    assert.deepEqual(await workspace(), initial);
    await lookup('rtids');
    await heading('Route ideas');
    await expect(editor()).toBeFocused();
    await lookup('@tide');
    await expect(page.locator('.status-right')).toContainText('Ln 73, Col 1');
    await expect(page.locator('.cm-line').filter({hasText:'Tide windows'})).toBeInViewport();
    await lookup(':4');
    await expect(page.locator('.status-right')).toContainText('Ln 4, Col 1');
    await press('Alt+ArrowLeft');
    await expect(page.locator('.status-right')).toContainText('Ln 73, Col 1');
    await expect(page.locator('.cm-line').filter({hasText:'Tide windows'})).toBeInViewport();
    await press('Alt+ArrowRight');
    await expect(page.locator('.status-right')).toContainText('Ln 4, Col 1');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].emit('app-command', {}, 'browser-backward'));
    await expect(page.locator('.status-right')).toContainText('Ln 73, Col 1');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].emit('app-command', {}, 'browser-forward'));
    await expect(page.locator('.status-right')).toContainText('Ln 4, Col 1');
    // Go Back in the frame that applied the line jump, before a delayed
    // scroll event can overwrite the heading's restored position.
    await lookup('@tide');
    await expect(page.locator('.cm-line').filter({hasText:'Tide windows'})).toBeInViewport();
    await press('Control+p');
    await input().fill(':4');
    await input().evaluate(element => new Promise(resolve => {
      element.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true}));
      requestAnimationFrame(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', altKey:true, cancelable:true}));
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    }));
    await expect(page.locator('.status-right')).toContainText('Ln 73, Col 1');
    await expect(page.locator('.cm-line').filter({hasText:'Tide windows'})).toBeInViewport();
    await press('Alt+ArrowRight');
    await expect(page.locator('.status-right')).toContainText('Ln 4, Col 1');
    console.log('PASS cancel without workspace mutation, fuzzy open, heading and line jumps with scroll and mouse navigation');

    await press('Control+Tab');
    await heading('Weekend plans');
    await press('Control+Tab');
    await heading('Route ideas');
    const start = await workspace();
    await page.keyboard.down('Control');
    await press('Tab');
    await page.locator('.switch-hint').waitFor();
    await press('Tab');
    await expect(page.locator('.switch-hint')).toContainText('Packing list');
    await press('Shift+Tab');
    await expect(page.locator('.switch-hint')).toContainText('Weekend plans');
    await press('Escape');
    await page.keyboard.up('Control');
    assert.deepEqual(await workspace(), start);
    await page.keyboard.down('Control');
    await press('Tab');
    await press('Tab');
    await page.keyboard.up('Control');
    await heading('Packing list');
    assert.equal((await workspace()).navigation.back.length, start.navigation.back.length + 1);
    await press('Alt+ArrowLeft');
    await heading('Route ideas');
    await press('Control+w');
    await button('Close subnote Route ideas').waitFor({state:'detached'});
    await press('Control+Shift+t');
    await heading('Route ideas');
    assert.deepEqual((await workspace()).subtabs.guide.tabs,['route','field']);
    await button('Close tab Coastal trail guide').click();
    await heading('Packing list');
    await quit();
    await launch();
    await press('Control+Shift+t');
    await heading('Route ideas');
    assert.deepEqual((await workspace()).tabs,['guide','packing','other']);
    await expect(page.locator('.status-right')).toContainText('Ln 4, Col 1');
    console.log('PASS recent switching, cancellation, and subnote and parent reopening across restart');

    await run('Midnight theme');
    await page.locator('.theme-dark').waitFor();
    await expect(editor()).toBeFocused();
    await press('Control+k');
    await input().fill('>note');
    await screenshot('commands');
    await press('Escape');
    await run('Toggle sidebar');
    await page.locator('.sidebar').waitFor({state:'detached'});
    await lookup('#field');
    await expect(page.locator('.sidebar-scope')).toContainText('Field guides');
    await lookup('fldob', 'Control+Enter');
    await expect(page.locator('.document-pane')).toHaveCount(2);
    await expect(editor()).toContainText('Check the tide');
    await run('Exit split view');
    await expect(page.locator('.document-pane')).toHaveCount(1);
    await expect(editor()).toContainText('Check the tide');
    await run('Rename');
    await page.getByRole('dialog', {name:'Rename note'}).waitFor();
    await press('Control+Shift+t');
    await page.getByRole('dialog', {name:'Rename note'}).waitFor();
    await press('Escape');
    await editor().focus();
    await press('Control+End');
    await app.evaluate(async ({clipboard}) => {await clipboard.writeText(' Bring boots.');});
    await run('Paste');
    await expect(editor()).toContainText('Bring boots.');
    await run('Undo');
    await expect(editor()).not.toContainText('Bring boots.');
    await run('Select all');
    await run('Select next occurrence');
    await press('Control+Shift+p');
    await page.locator('.markdown-preview').waitFor();
    await press('Control+Shift+p');
    await editor().waitFor();
    await press('Control+Shift+f');
    await page.getByRole('dialog', {name:'Search notes'}).waitFor();
    await press('Escape');
    await button('View').click();
    await page.getByRole('menuitem', {name:'Go to Anything…'}).click();
    await button('Headings').click();
    await expect(input()).toHaveValue('@');
    await expect(page.locator('.quick-empty')).toContainText('No Markdown headings');
    await press('Escape');
    await button('Help').click();
    await page.getByRole('menuitem', {name:'Welcome & shortcuts'}).click();
    await expect(page.locator('.dialog-help')).toContainText('Reopen closed tab');
    await press('Escape');
    assert.deepEqual(errors, []);
    await quit();
    console.log('PASS command execution, groups, split opening, clipboard and existing keyboard shortcuts');
  } catch (error) {
    console.error(error, errors);
    process.exitCode = 1;
    if (page && !page.isClosed()) await screenshot('failure').catch(() => {});
    if (app) await app.close().catch(() => {});
  }
})();
