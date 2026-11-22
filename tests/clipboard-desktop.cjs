const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {_electron:electron,expect} = require('@playwright/test');

const root = path.resolve(__dirname,'..');
fs.mkdirSync(path.join(root,'.test-data'), {recursive:true});
const data = fs.mkdtempSync(path.join(root,'.test-data','clipboard-'));
let app,page;

async function launch() {
  app = await electron.launch({args:['--no-sandbox',root], env:{...process.env,MARGIN_DATA_DIR:data}});
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await page.getByTestId('note-editor').waitFor();
  await app.evaluate(({Menu}) => {
    Menu.prototype.popup = function() { globalThis.slateTestMenu = this; };
  });
}

async function menuPick(target, role) {
  await app.evaluate(() => { globalThis.slateTestMenu = null; });
  await target.click({button:'right'});
  await app.evaluate(({BrowserWindow},role) => {
    const item = globalThis.slateTestMenu?.items.find(item => item.role.toLowerCase() === role);
    if (!item?.enabled) throw new Error(`Expected an enabled ${role} item in the right-click menu.`);
    const window = BrowserWindow.getFocusedWindow();
    item.click({},window,window.webContents);
  },role);
}

async function expectClipboardImage() {
  await expect.poll(()=>app.evaluate(({clipboard})=>clipboard.readImage().getSize())).toEqual({width:2,height:1});
}

async function saved() {
  await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
}

async function quit() {
  const closed = app.waitForEvent('close');
  await page.getByRole('button',{name:'Close window',exact:true}).click();
  await closed;
  app = null;
}

(async()=>{
  try {
    const {revision} = await import('../core/model.mjs');
    await launch();
    const editor = page.getByTestId('note-editor');
    await editor.fill('Clipboard sample');
    await editor.press('Control+a');
    // Right-click inside the actual selection to leave Chromium's selection intact.
    await menuPick(editor.locator('.cm-line'), 'copy');
    assert.equal(await app.evaluate(({clipboard})=>clipboard.readText()), 'Clipboard sample');
    await menuPick(editor.locator('.cm-line'), 'cut');
    await page.waitForFunction(()=>document.querySelector('.cm-line')?.textContent==='');
    await menuPick(editor.locator('.cm-line'), 'paste');
    await editor.getByText('Clipboard sample').waitFor();
    await editor.press('Control+End');

    await app.evaluate(({clipboard,nativeImage})=>{
      const image = nativeImage.createFromBitmap(Buffer.from([0,0,255,255,0,255,0,255]),{width:2,height:1});
      clipboard.writeImage(image);
    });
    await menuPick(editor.locator('.cm-line'), 'paste');
    const image = page.locator('.cm-editor .note-image img');
    await image.waitFor();
    await page.waitForFunction(()=>document.querySelector('.cm-editor .note-image img')?.naturalWidth===2);
    await saved();
    let state = (await page.evaluate(()=>window.margin.load())).state;
    const noteId = state.workspace.active;
    const pasted = revision(state,noteId).text;
    assert.match(pasted, /^Clipboard sample\n!\[Image\]\(slate-image:[0-9a-f-]+\)\n$/);
    await editor.press('Control+z');
    await image.waitFor({state:'detached'});
    await editor.press('Control+Shift+z');
    await image.waitFor();
    await app.evaluate(({clipboard})=>clipboard.clear());
    await image.click({button:'right'});
    await page.getByRole('menuitem',{name:'Copy image',exact:true}).click();
    await expectClipboardImage();
    await image.click({button:'right'});
    await page.getByRole('menuitem',{name:'Paste below',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.cm-editor .note-image img').length===2);
    await editor.press('Control+z');
    await page.waitForFunction(()=>document.querySelectorAll('.cm-editor .note-image img').length===1);
    await editor.press('Control+v');
    await page.waitForFunction(()=>document.querySelectorAll('.cm-editor .note-image img').length===2);
    await editor.press('Control+z');
    await page.waitForFunction(()=>document.querySelectorAll('.cm-editor .note-image img').length===1);
    await quit();
    await launch();
    await page.waitForFunction(()=>document.querySelector('.cm-editor .note-image img')?.naturalWidth===2);
    await page.getByRole('button',{name:'Preview Markdown',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.markdown-preview .note-image img')?.naturalWidth===2);
    await app.evaluate(({clipboard})=>clipboard.clear());
    await page.locator('.markdown-preview .note-image img').click({button:'right'});
    assert.equal(await page.getByRole('menuitem',{name:'Paste below',exact:true}).count(),0);
    await page.getByRole('menuitem',{name:'Copy image',exact:true}).click();
    await expectClipboardImage();
    const folder = path.join(data,'export');
    fs.mkdirSync(folder);
    await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},path.join(folder,'note.md'));
    await page.keyboard.press('Control+Shift+s');
    await page.getByText('Note exported.',{exact:true}).waitFor();
    const markdown = fs.readFileSync(path.join(folder,'note.md'),'utf8');
    const asset = markdown.match(/\]\((slate-images\/[^)]+)\)/)[1];
    assert.ok(fs.statSync(path.join(folder,asset)).size > 8);
    await quit();
    console.log('PASS text clipboard actions, image Copy and Paste Below, undo/redo, restart, preview, and export');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    if (app) await app.close().catch(()=>{});
  }
})();
