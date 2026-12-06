const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {setTimeout: pause} = require('node:timers/promises');
const {_electron: electron} = require('@playwright/test');

const runs = 5;
const settleMs = 4000;

async function measure(executablePath, profile) {
  const start = performance.now();
  const app = await electron.launch({executablePath, env: {...process.env, MARGIN_DATA_DIR: profile}, timeout: 45000});
  try {
    const page = await app.firstWindow({timeout: 30000});
    await page.getByTestId('note-editor').waitFor({timeout: 30000});
    const startupMs = Math.round(performance.now() - start);
    await pause(settleMs);
    const result = await app.evaluate(({app}) => ({
      packaged: app.isPackaged,
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron,
      processes: app.getAppMetrics().map(({type, memory}) => ({type, ...memory}))
    }));
    assert.ok(result.packaged, 'Run the benchmark against a packaged Slate executable.');
    assert.ok(result.processes.some(process => process.type === 'Browser'));
    assert.ok(result.processes.some(process => process.type === 'Tab'));
    for (const process of result.processes) {
      assert.ok(Number.isFinite(process.workingSetSize) && Number.isFinite(process.privateBytes), 'Windows memory counters are required.');
    }
    return {
      ...result,
      startupMs,
      workingSetKiB: result.processes.reduce((total, process) => total + process.workingSetSize, 0),
      privateKiB: result.processes.reduce((total, process) => total + process.privateBytes, 0)
    };
  } finally {
    await app.close();
  }
}

function statistics(samples, key, divisor = 1) {
  const values = samples.map(sample => sample[key] / divisor).sort((a, b) => a - b);
  const format = value => value.toFixed(divisor === 1 ? 0 : 1);
  return `${format(values[Math.floor(values.length / 2)])} (${format(values[0])}–${format(values.at(-1))})`;
}

async function benchmark() {
  assert.equal(process.platform, 'win32', 'Run this benchmark on Windows.');
  const executablePath = path.resolve(process.argv[2] || 'release/win-unpacked/Slate.exe');
  assert.ok(fs.existsSync(executablePath), 'Build a Windows package or pass the path to an installed Slate.exe.');
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'slate-windows-bench-'));
  const {seedBenchmark} = await import('./benchmark-fixture.mjs');
  const seed = path.join(scratch, 'seed.sqlite');
  const {count} = seedBenchmark(seed);
  const fresh = {label: 'Fresh library', samples: []};
  const large = {label: `Large library (${count.toLocaleString('en-US')} notes)`, samples: []};

  try {
    for (let run = 0; run < runs; run++) {
      const scenarios = run % 2 === 0 ? [fresh, large] : [large, fresh];
      for (const scenario of scenarios) {
        const profile = fs.mkdtempSync(path.join(scratch, 'profile-'));
        if (scenario === large) fs.copyFileSync(seed, path.join(profile, 'library.sqlite'));
        const sample = await measure(executablePath, profile);
        scenario.samples.push(sample);
        console.log(`${scenario.label}, run ${run + 1}: ${sample.startupMs} ms, ${(sample.privateKiB / 1024).toFixed(1)} MiB private commit`);
      }
    }

    const machine = {os: os.version(), cpu: os.cpus()[0]?.model, logicalProcessors: os.cpus().length, totalRamBytes: os.totalmem()};
    const app = fresh.samples[0];
    const table = [
      '## Slate Windows benchmark',
      '',
      `Slate ${app.appVersion}, Electron ${app.electronVersion}. ${machine.os}, ${machine.cpu}, ${machine.logicalProcessors} logical processors.`,
      '',
      `Median and range over ${runs} new processes per library. Startup runs from launch to a visible editor through Playwright. Memory is sampled ${settleMs / 1000} seconds later.`,
      '',
      '| Library | Startup (ms) | Private committed memory (MiB) | Summed working set (MiB) |',
      '| --- | ---: | ---: | ---: |',
      ...[fresh, large].map(({label, samples}) => `| ${label} | ${statistics(samples, 'startupMs')} | ${statistics(samples, 'privateKiB', 1024)} | ${statistics(samples, 'workingSetKiB', 1024)} |`),
      '',
      'Private committed memory and working set are different counters. Summed working sets can count shared pages more than once. Windows file caches were kept in their normal operating state.',
      ''
    ].join('\n');

    fs.mkdirSync('test-results', {recursive: true});
    fs.writeFileSync('test-results/windows-performance.json', JSON.stringify({machine, runs, settleMs, fixtures: [fresh, large]}, null, 2));
    fs.writeFileSync('test-results/windows-performance.md', table);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
    console.log(table);
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

benchmark().catch(error => { console.error(error); process.exitCode = 1; });
