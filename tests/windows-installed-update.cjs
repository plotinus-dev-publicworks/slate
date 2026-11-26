const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require('@playwright/test');
const { version } = require('../package.json');

async function verifyInstalledUpdater() {
  const installer = resolve(`release/Slate-${version}-Setup-x64.exe`);
  const temp = mkdtempSync(join(tmpdir(), 'slate-installer-check-'));
  const installed = join(temp, 'installed');
  const library = join(temp, 'library');
  const setup = spawnSync(installer, ['/S', `/D=${installed}`], { windowsVerbatimArguments: true, timeout: 120000 });
  if (setup.error) throw setup.error;
  assert.equal(setup.status, 0, `Slate ${version} installer failed`);
  assert.ok(existsSync(join(installed, 'resources', 'app-update.yml')), 'The Windows installer must install resources/app-update.yml.');

  const app = spawn(join(installed, 'Slate.exe'), ['--remote-debugging-port=0', '--enable-logging=stderr'], {
    env: { ...process.env, MARGIN_DATA_DIR: library },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let browser;
  try {
    let output = '';
    const endpoint = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`No Slate debugging connection: ${output}`)), 60000);
      function receive(chunk) {
        output = (output + chunk).slice(-2500);
        const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) {
          clearTimeout(timeout);
          resolve(match[1]);
        }
      }
      app.stdout.on('data', receive);
      app.stderr.on('data', receive);
      app.once('error', error => { clearTimeout(timeout); reject(error); });
      app.once('exit', code => { clearTimeout(timeout); reject(new Error(`Slate exited (${code}): ${output}`)); });
    });
    browser = await chromium.connectOverCDP(endpoint, { timeout: 30000 });
    const context = browser.contexts()[0];
    const page = context.pages()[0] || await context.waitForEvent('page', { timeout: 30000 });
    await page.getByTestId('note-editor').waitFor({ timeout: 30000 });
    const outcome = await page.waitForFunction(async () => {
      const update = await window.margin.updates('get');
      return ['current', 'available', 'error', 'unsupported'].includes(update.phase) ? update : null;
    }, null, { timeout: 45000 });
    const update = await outcome.jsonValue();
    assert.equal(update.currentVersion, version);
    assert.equal(update.phase, 'current', JSON.stringify(update));
    console.log(`Slate ${version} checked the live update feed from a fresh Windows installation.`);
  } finally {
    if (browser) await Promise.race([browser.close().catch(() => {}), pause(2000)]);
    if (app.exitCode === null) app.kill();
  }
}

verifyInstalledUpdater().catch(error => { console.error(error); process.exitCode = 1; });
