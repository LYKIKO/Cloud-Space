import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { _electron as electron } from 'playwright-core';

const release = path.resolve('release');
const temp = fs.mkdtempSync(path.join(release, 'update-test-'));
const profile = path.join(temp, 'profile');
const store = path.join(temp, 'storage');
const record = path.join(temp, 'launch.json');
const version = JSON.parse(fs.readFileSync('app.config.json', 'utf8')).version;
const manifest = JSON.parse(fs.readFileSync('version.json', 'utf8'));
const previousVersion = process.argv.includes('--preflight') ? '1.0.0' : '1.1.2';
if (!process.argv.includes('--preflight')) {
  assert.deepEqual(manifest, JSON.parse(fs.readFileSync(path.join(release, 'version.json'), 'utf8')));
  assert.equal(manifest.version, version);
}
const requests = [];
let app;
let mode = 'valid';

// Only the network response and the final Windows launch are simulated.
// Signatures, payloads, version comparison and the Electron window are real.
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const route = url.pathname;
  const file = path.posix.basename(route);
  requests.push(route);
  if (mode === 'timeout') return;
  if (mode === 'missing') { res.writeHead(404).end(); return; }
  if (file === 'version.json') {
    if (route === feedPath) {
      assert.equal(url.searchParams.get('ref'), 'main');
      assert.match(req.headers.accept, /application\/vnd\.github\.raw\+json/);
      if (mode === 'rate-limit') { res.writeHead(403).end(); return; }
    }
    if (mode === 'malformed') { res.end('{'); return; }
    const info = structuredClone(manifest);
    if (mode === 'invalid') info.installer.signature = 'invalid';
    if (mode === 'mismatch') {
      info.version = '1.1.5';
      info.installer.url = 'CloudSpace-Setup-1.1.1.exe';
      info.portable.url = 'CloudSpace-Portable-1.1.1.exe';
    }
    if (mode === 'no-file') delete info.installer;
    setTimeout(() => res.end(JSON.stringify(info)), 350);
    return;
  }
  if (mode === 'missing-asset' || ![manifest.installer.url, manifest.portable.url].includes(file)) {
    res.writeHead(404).end();
    return;
  }
  if (mode === 'corrupt') {
    res.writeHead(200, { 'Content-Length': '5' }).end('wrong');
    return;
  }
  const artifact = path.join(release, file);
  res.writeHead(200, { 'Content-Length': fs.statSync(artifact).size });
  fs.createReadStream(artifact).pipe(res);
});

async function launch({ portable = false, previous = '' } = {}) {
  requests.length = 0;
  app = await electron.launch({
    args: [path.resolve('tests/update-launcher.cjs'), `--user-data-dir=${profile}`],
    env: { ...process.env, LOCALAPPDATA: temp, APPDATA: temp,
      FIXTURE_PORT: String(server.address().port), LAUNCH_RECORD: record,
      PREVIOUS_VERSION: previous,
      PORTABLE_EXECUTABLE_FILE: portable ? path.join(temp, 'old-portable.exe') : '' },
    timeout: 35000,
  });
  const page = await app.firstWindow({timeout: 15000});
  page.setDefaultTimeout(16000);
  await page.getByText('CHECKING UPDATE', { exact: true }).waitFor({ timeout: 4500 });
  assert.deepEqual(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize()), [392, 216]);
  assert.equal(await page.locator('aside').count(), 0);
  if (!previous && mode === 'valid' && process.argv.includes('--screenshot')) {
    await page.screenshot({ path: path.join(release, 'startup-preview.png') });
  }
  return page;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const state = page => page.evaluate(() => window.cloudspace.getUpdateState());
const feedPath = '/repos/LYKIKO/version_cloudespace/contents/version.json';
const rawPath = '/LYKIKO/version_cloudespace/refs/heads/main/version.json';
const assetPath = '/LYKIKO/version_cloudespace/releases/latest/download/';
const settings = async page => {
  await page.locator('aside').getByText('Settings', { exact: true }).click();
  await button(page, 'Check for updates').waitFor();
};
const close = async () => { await app.close(); app = null; };

try {
  fs.mkdirSync(profile);
  const config = path.join(profile, 'cloudspace-bootstrap.json');
  fs.writeFileSync(config, JSON.stringify({ updateSource: 'https://obsolete.invalid/', autoUpdate: false }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const page = await launch();
  await page.getByText('Welcome to CloudSpace').waitFor();
  assert.deepEqual(requests, [feedPath]);
  assert.equal((await state(page)).status, 'current');
  assert.equal((await state(page)).automatic, false);
  assert.equal(await page.evaluate(() => 'configureUpdates' in window.cloudspace), false);
  assert.equal('source' in await state(page), false);
  assert.equal('updateSource' in JSON.parse(fs.readFileSync(config, 'utf8')), false);
  const info = await page.evaluate(() => window.cloudspace.getBootstrapInfo());
  assert.equal(info.config.version, version);
  assert.equal('updateSource' in info.config, false);
  await page.evaluate(dir => window.cloudspace.install(dir), store);
  await page.reload();
  await settings(page);
  assert.equal(await page.locator('#update-source').count(), 0);
  assert.doesNotMatch(await page.locator('body').innerText(), /github(?:usercontent)?\.com|version\.json|update source/i);
  assert.deepEqual(requests, [feedPath], 'Reload should not run a second startup check');
  console.log('PASS small startup window, fixed feed, no source controls or stored source, automatic transition');

  mode = 'rate-limit';
  requests.length = 0;
  await page.evaluate(() => window.cloudspace.checkForUpdates());
  assert.deepEqual(requests, [feedPath, rawPath]);
  assert.equal((await state(page)).status, 'current');
  console.log('PASS raw fallback when the GitHub API is rate limited');

  for (const scenario of ['missing', 'malformed', 'invalid']) {
    mode = scenario;
    requests.length = 0;
    await page.evaluate(() => window.cloudspace.checkForUpdates());
    assert.equal((await state(page)).status, 'error');
    assert.deepEqual(requests, scenario === 'missing' ? [feedPath, rawPath] : [feedPath]);
  }
  await page.getByText(/could not be verified/).waitFor();
  await app.evaluate(({ app }) => { app.getVersion = () => '1.0.0'; });
  mode = 'no-file';
  await page.evaluate(() => window.cloudspace.checkForUpdates());
  assert.equal((await state(page)).status, 'blocked');
  await page.getByText(/has no installer yet/).waitFor();
  mode = 'missing-asset';
  await button(page, 'Check for updates').click();
  await button(page, 'Download update').click();
  await page.getByText(/download for version .* is missing/).waitFor();
  assert.equal((await state(page)).status, 'blocked');
  mode = 'corrupt';
  await button(page, 'Check for updates').click();
  await button(page, 'Download update').click();
  await page.getByText(/Could not download or verify/).waitFor();
  assert.equal(requests.at(-1), assetPath + manifest.installer.url);
  await close();
  assert.ok(!fs.existsSync(record));
  console.log('PASS missing feed, invalid JSON, bad signature and corrupted EXE rejection');

  mode = 'timeout';
  const offline = await launch();
  await offline.locator('aside').waitFor();
  assert.equal((await state(offline)).status, 'error');
  assert.deepEqual(requests, [feedPath, rawPath]);
  await close();
  console.log('PASS stalled update server times out and opens the local app');

  mode = 'mismatch';
  for (const portable of [false, true]) {
    const splash = await launch({ portable, previous: '1.1.2' });
    await splash.getByText('UPDATE DETECTED', { exact: true }).waitFor();
    const message = 'Version 1.1.5 lists the 1.1.1 ' + (portable ? 'portable app' : 'installer');
    await splash.getByText(message).waitFor();
    assert.equal((await state(splash)).version, '1.1.5');
    assert.equal((await state(splash)).status, 'blocked');
    if (!portable && process.argv.includes('--screenshot')) {
      await splash.screenshot({ path: path.join(release, 'update-detected.png') });
    }
    await settings(splash);
    await splash.getByText(message).waitFor();
    assert.equal(await button(splash, 'Download update').count(), 0);
    await splash.evaluate(() => window.cloudspace.downloadUpdate());
    await splash.evaluate(() => window.cloudspace.installUpdate());
    assert.deepEqual(requests, [feedPath]);
    assert.ok(!fs.existsSync(record));
    await close();
  }
  console.log('PASS 1.1.2 detects 1.1.5, reports mismatched 1.1.1 files and never downloads them');

  mode = 'valid';
  for (const portable of [false, true]) {
    const splash = await launch({ portable, previous: previousVersion });
    const ended = app.waitForEvent('close', { timeout: 90000 });
    await splash.getByText('DOWNLOADING UPDATE', { exact: true }).waitFor().catch(async err => {
      console.error('Update simulation', { requests, portable, status: await state(splash).catch(() => 'closed') });
      throw err;
    });
    await ended;
    app = null;
    const asset = portable ? manifest.portable : manifest.installer;
    assert.deepEqual(requests, [feedPath, assetPath + asset.url]);
    const launched = JSON.parse(fs.readFileSync(record, 'utf8'));
    assert.equal(path.basename(launched.file), asset.url);
    assert.equal(fs.statSync(launched.file).size, asset.size);
    if (portable) {
      assert.equal(launched.portable, true);
      assert.equal(path.dirname(launched.file), temp);
    } else {
      assert.equal(launched.isSilent, true);
      assert.equal(launched.isForceRunAfter, true);
    }
    fs.unlinkSync(record);
    console.log('PASS verified automatic startup update and relaunch request (intercepted)', asset.url);
  }
} finally {
  if (app) await app.close().catch(() => {});
  server.closeAllConnections();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
