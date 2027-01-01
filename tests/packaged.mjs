import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import sharp from 'sharp';
import { checkShortcuts } from './shortcuts.mjs';

// Exercise the packaged ASAR, preload and native modules with a disposable profile.
const executablePath = path.resolve('release/win-unpacked/CloudSpace.exe');
const temp = fs.mkdtempSync(path.resolve('release/smoke-'));
const profile = path.join(temp, 'profile');
const storage = path.join(temp, 'storage');
const destination = path.join(temp, 'new storage');
const errors = [];
let app;

async function launch() {
  app = await electron.launch({
    executablePath,
    // File-browser tests use the offline path. Update behavior has its own fixture.
    args: [`--user-data-dir=${profile}`, '--host-resolver-rules=MAP api.github.com ~NOTFOUND, MAP raw.githubusercontent.com ~NOTFOUND'],
    env: { ...process.env, APPDATA: temp, LOCALAPPDATA: temp },
    timeout: 30000,
  });
  const page = await app.firstWindow({ timeout: 20000 });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (err) => errors.push(err.message));
  const userData = await app.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(path.resolve(userData), profile, 'Test profile must be isolated');
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
  return page;
}

async function selectDirectory(folder) {
  fs.mkdirSync(folder);
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
  }, folder);
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const file = (page, name) => page.locator('main').getByText(name, { exact: true });

try {
  const page = await launch();
  await button(page, 'Get Started').click();
  assert.equal(await page.locator('header').evaluate(el => getComputedStyle(el).display), 'flex');
  await selectDirectory(storage);
  await button(page, 'Browse').click();
  await page.getByText('Read/Write OK').waitFor();
  await button(page, 'Install CloudSpace').click();
  await button(page, 'Open CloudSpace').click();
  await page.getByText('No files here yet').waitFor();
  assert.ok(fs.existsSync(path.join(storage, 'Database', 'cloudspace.db')));
  console.log('PASS first run, styles, folder check and SQLite initialization');

  await button(page, 'New folder').click();
  await page.getByRole('dialog').getByRole('textbox').fill('Sample folder');
  await button(page, 'Create').click();
  await file(page, 'Sample folder').click({ button: 'right' });
  await button(page, 'Rename').click();
  await page.getByRole('dialog').getByRole('textbox').fill('Renamed');
  await button(page, 'Rename').click();
  await file(page, 'Renamed').waitFor();
  assert.ok(fs.statSync(path.join(storage, 'Files', 'Renamed')).isDirectory());
  console.log('PASS folder creation and rename');

  await checkShortcuts(page, path.join(storage, 'Files'));

  const buffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer });
  await page.getByAltText('sample.png').evaluate(img => img.decode());
  const savedFile = path.join(storage, 'Files', 'sample.png');
  assert.deepEqual(fs.readFileSync(savedFile), buffer);
  await file(page, 'sample.png').click({ button: 'right' });
  await button(page, 'Add to favorites').click();
  await button(page, 'Favorites').click();
  await file(page, 'Renamed').waitFor({ state: 'hidden' });
  await file(page, 'sample.png').click({ button: 'right' });
  await button(page, 'Move to Trash').click();
  await file(page, 'sample.png').waitFor({ state: 'hidden' });
  assert.ok(!fs.existsSync(savedFile));
  await button(page, 'Trash').click();
  await page.locator('main').getByText(/__sample\.png$/).click({ button: 'right' });
  await button(page, 'Restore').click();
  await page.getByText('Restored', { exact: true }).waitFor();
  assert.deepEqual(fs.readFileSync(savedFile), buffer);
  console.log('PASS upload, thumbnail, favorites, trash and restore');

  await page.locator('aside').getByText('Settings', { exact: true }).click();
  await selectDirectory(destination);
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Migrate').click();
  await page.getByText(destination, { exact: true }).waitFor();
  await button(page, 'Favorites').click();
  await file(page, 'sample.png').waitFor();
  assert.deepEqual(fs.readFileSync(path.join(destination, 'Files', 'sample.png')), buffer);
  await app.close();
  app = null;
  const restarted = await launch();
  await file(restarted, 'Renamed').waitFor();
  await button(restarted, 'Favorites').click();
  await file(restarted, 'Renamed').waitFor({ state: 'hidden' });
  await file(restarted, 'sample.png').waitFor();
  assert.equal(await restarted.evaluate(async () => (await window.cloudspace.getBootstrapInfo()).config.storagePath), destination);
  assert.deepEqual(errors, []);
  console.log('PASS storage migration, restart and persistent favorites');
} finally {
  if (app) await app.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
