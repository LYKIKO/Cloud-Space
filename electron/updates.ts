import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { NsisUpdater, type UpdateInfo } from 'electron-updater';
import { createHash, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadBootstrapConfig, saveBootstrapConfig } from './config';
import type { UpdateState } from '../shared/updates';
import { versionProvider } from './version-feed';
import { setTimeout as delay } from 'node:timers/promises';

const sixHours = 6 * 60 * 60 * 1000;
const portableFile = process.env.PORTABLE_EXECUTABLE_FILE;

// Only accept the single signed Windows artifact for this channel. The updater
// independently checks the downloaded bytes against this authenticated SHA-512.
function trusted(info: UpdateInfo & { signature?: string }, portable: boolean): boolean {
  const { version, files, signature } = info;
  if (!signature || typeof signature !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)
    || !Array.isArray(files) || files.length !== 1 || 'packages' in info || 'isAdminRightsRequired' in info) return false;
  const file = files[0];
  if (!file || 'sha2' in file || 'isAdminRightsRequired' in file) return false;
  const { url, size, sha512 } = file;
  if (url !== `CloudSpace-${portable ? 'Portable' : 'Setup'}-${version}.exe` ||
    !Number.isSafeInteger(size) || !size || size < 1 || typeof sha512 !== 'string') return false;
  const data = Buffer.from(JSON.stringify([version, url, size, sha512]));
  const key = fs.readFileSync(path.join(app.getAppPath(), 'electron', 'update-public.pem'));
  return verify(null, data, key, Buffer.from(signature, 'base64'));
}

function releaseProblem(info: UpdateInfo, portable: boolean) {
  const kind = portable ? 'portable app' : 'installer';
  const url = info.files[0]?.url;
  const listed = /^CloudSpace-(?:Setup|Portable)-(\d{1,9}\.\d{1,9}\.\d{1,9})\.exe$/.exec(url)?.[1];
  if (listed && listed !== info.version) {
    return `Version ${info.version} lists the ${listed} ${kind}.`;
  }
  if (!url) return `Version ${info.version} has no ${kind} yet.`;
  return `The ${kind} for version ${info.version} could not be verified.`;
}

async function savePortable(download: string, folder: string, expected: string) {
  const target = path.join(folder, path.basename(download));
  try {
    await fs.promises.copyFile(download, target, fs.constants.COPYFILE_EXCL);
  } catch (err: any) {
    if (err.code !== 'EEXIST') throw err;
  }
  // Verify the final file, even when a previous launch already saved a copy.
  if (!(await fs.promises.lstat(target)).isFile()) throw new Error('Invalid portable file');
  const hash = createHash('sha512');
  for await (const chunk of fs.createReadStream(target)) hash.update(chunk);
  if (hash.digest('base64') !== expected) throw new Error('Portable file did not match the release');
  return target;
}

export function registerUpdates(window: () => BrowserWindow | null) {
  const config = loadBootstrapConfig();
  let state: UpdateState = {
    installedVersion: app.getVersion(),
    status: 'idle', portable: !!portableFile, supported: app.isPackaged && process.platform === 'win32',
    automatic: config.autoUpdate, lastChecked: config.lastUpdateCheck,
  };
  let updater: NsisUpdater | undefined;
  let digest = '';
  let portableDownload = '';
  const busy = () => ['checking', 'downloading', 'installing'].includes(state.status);
  function update(changes: Partial<UpdateState>) {
    state = { ...state, ...changes };
    const win = window();
    if (win && !win.isDestroyed()) win.webContents.send('updates:changed', state);
  }

  async function download(startup = false) {
    if (!updater || state.status !== 'available') return;
    update({ status: 'downloading', progress: 0 });
    try {
      updater.autoInstallOnAppQuit = !startup && !state.portable && state.automatic;
      const [file] = await updater.downloadUpdate();
      if (portableFile) {
        portableDownload = await savePortable(file, path.dirname(portableFile), digest);
      }
      update({ status: 'ready', progress: 100 });
    } catch (err: unknown) {
      updater.autoInstallOnAppQuit = false;
      // The download executor reports HTTP failures in the Error message.
      if (err instanceof Error && /\bstatus 404\b/.test(err.message)) {
        update({ status: 'blocked', error: `The download for version ${state.version} is missing.` });
        return;
      }
      update({ status: 'error', error: state.portable
        ? 'Could not verify or save the portable update. Check the connection and folder permissions.'
        : 'Could not download or verify the update. Check the connection and try again.' });
    }
  }

  async function check(startup = false) {
    if (!state.supported || busy() || state.status === 'ready') return;
    update({ status: 'checking', version: undefined, progress: undefined, error: undefined });
    try {
      const client = new NsisUpdater({
        provider: 'custom', updateProvider: versionProvider(state.portable),
      });
      updater = client;
      client.autoDownload = false;
      client.autoInstallOnAppQuit = false;
      client.allowDowngrade = false;
      client.allowPrerelease = false;
      client.disableWebInstaller = true;
      client.disableDifferentialDownload = true;
      client.logger = null;
      client.on('error', () => {
        // Check/download errors are handled by their promises. Installation errors use events.
        if (updater === client && state.status === 'installing') {
          update({ status: 'error', error: 'The installer could not start. Try again.' });
        }
      });
      client.on('download-progress', ({ percent }) => {
        const progress = Math.max(0, Math.min(100, Math.floor(percent)));
        if (client === updater && state.status === 'downloading' && progress !== state.progress) update({ progress });
      });
      const result = await client.checkForUpdates();
      if (!result) throw new Error('No update response');
      const lastChecked = new Date().toISOString();
      saveBootstrapConfig({ lastUpdateCheck: lastChecked });
      // Detect the version independently of whether it is safe to install.
      // Only verified releases enter the downloadable "available" state.
      if (!trusted(result.updateInfo, state.portable)) {
        update({ lastChecked, version: result.updateInfo.version,
          status: result.isUpdateAvailable ? 'blocked' : 'error',
          error: releaseProblem(result.updateInfo, state.portable) });
        return;
      }
      digest = result.updateInfo.files[0].sha512;
      update({ lastChecked, version: result.updateInfo.version, status: result.isUpdateAvailable ? 'available' : 'current' });
      if (result.isUpdateAvailable && (startup || state.automatic)) await download(startup);
    } catch {
      update({ status: 'error', error: 'Could not check for updates. Check your connection and try again.' });
    }
  }

  async function applyStartupUpdate(client: NsisUpdater) {
    update({ status: 'installing' });
    await delay(500);
    const win = window();
    if (!win || win.isDestroyed()) return;
    try {
      if (state.portable) {
        const error = await shell.openPath(portableDownload);
        if (error) throw new Error(error);
        app.quit();
      } else {
        // No storage or database is open yet.
        client.quitAndInstall(true, true);
      }
    } catch {
      update({ status: 'error', error: 'The update could not start. Try again later.' });
    }
  }

  async function startup() {
    if (!state.supported) return true;
    // Keep the compact window visible long enough to read even with a cached reply.
    await Promise.all([check(true), delay(1100)]);
    if (state.status === 'ready' && updater) await applyStartupUpdate(updater);
    if (state.status === 'blocked') await delay(3000);
    if (state.status === 'error') await delay(900);
    return state.status !== 'installing';
  }

  const interval = setInterval(() => { if (state.automatic) void check(); }, sixHours);
  app.once('will-quit', () => clearInterval(interval));

  function handle(channel: string, handler: (...args: any[]) => unknown) {
    ipcMain.handle('updates:' + channel, (event, ...args) => {
      if (event.senderFrame !== window()?.webContents.mainFrame) throw new Error('Invalid update request');
      return handler(...args);
    });
  }
  handle('state', () => state);
  handle('background', (automatic: boolean) => {
    if (busy()) return 'Wait for the current update operation to finish.';
    if (typeof automatic !== 'boolean') return 'Invalid update settings.';
    saveBootstrapConfig({ autoUpdate: automatic });
    if (updater && state.status === 'ready') updater.autoInstallOnAppQuit = automatic && !state.portable;
    update({ automatic });
    return null;
  });
  handle('check', () => check());
  handle('download', () => download());
  let restartRequested = false;
  handle('install', () => {
    if (!updater || state.status !== 'ready') return;
    if (state.portable) return shell.showItemInFolder(portableDownload);
    update({ status: 'installing' });
    updater.autoInstallOnAppQuit = false;
    restartRequested = true;
    window()?.close();
  });
  // Wait for the local server and database to close before restarting.
  function restartForUpdate() {
    if (!restartRequested || !updater || state.portable) return false;
    updater.quitAndInstall(true, true);
    return state.status === 'installing';
  }
  return { startup, restartForUpdate };
}
