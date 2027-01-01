import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { getDiskSpace } from '../server/storage';
import { loadBootstrapConfig, saveBootstrapConfig } from './config';
import { startLocalServer, stopLocalServer } from '../server/index';
import { registerUpdates } from './updates';
import { LocalShare } from './share';
import type { ShareAction } from '../shared/share';

const sharing = new LocalShare();
app.on('before-quit', () => sharing.stop());

let mainWindow: BrowserWindow | null = null;
let apiPort = 0;
const apiToken = crypto.randomBytes(32).toString('hex');
const storageDirs = ['Files', 'Trash', 'Thumbnails', 'Database', 'Temp', 'Config'];
const updates = registerUpdates(() => mainWindow);
let openedApp = false;
let startup: Promise<boolean> | undefined;

async function ensureServer(storagePath: string) {
  await stopLocalServer();
  apiPort = 0;
  apiPort = await startLocalServer({ storagePath, token: apiToken });
}

function verifyStorageAccessible(storagePath: string): boolean {
  if (!storagePath) return false;
  try {
    fs.accessSync(storagePath, fs.constants.R_OK | fs.constants.W_OK);
    return fs.existsSync(path.join(storagePath, 'Files')) &&
           fs.existsSync(path.join(storagePath, 'Database'));
  } catch {
    return false;
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 392,
    height: 216,
    center: true,
    show: false,
    resizable: false,
    maximizable: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#FFFFFF',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('close', () => {
    if (!mainWindow || !openedApp) return;
    saveBootstrapConfig({ windowBounds: mainWindow.getBounds() });
  });
  mainWindow.webContents.on('will-navigate', event => event.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (!app.isPackaged) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    await mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
}

app.whenReady().then(createWindow);

async function startApp(win: BrowserWindow): Promise<boolean> {
  if (!await updates.startup() || win.isDestroyed()) return false;
  const cfg = loadBootstrapConfig();
  if (cfg.installed && verifyStorageAccessible(cfg.storagePath)) {
    try {
      await ensureServer(cfg.storagePath);
    } catch (error) {
      // Leave the API offline so the renderer shows the storage recovery screen.
      console.error('Could not open CloudSpace storage', error);
    }
  }
  if (win.isDestroyed()) return false;
  const { width, height, x, y } = cfg.windowBounds;
  win.setResizable(true);
  win.setMaximizable(true);
  win.setMinimumSize(960, 640);
  win.setSize(width || 1284, height || 866);
  if (x !== undefined && y !== undefined) win.setPosition(x, y);
  else win.center();
  openedApp = true;
  if (cfg.installed && cfg.discoverable !== false) void sharing.start();
  return true;
}

ipcMain.handle('app:start', event => {
  if (!mainWindow || event.senderFrame !== mainWindow.webContents.mainFrame) return false;
  // React development mode and page reloads must not trigger a second install.
  return startup ??= startApp(mainWindow);
});

app.on('window-all-closed', async () => {
  await stopLocalServer();
  if (updates.restartForUpdate()) return;
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('share', async (event, action: ShareAction, id?: string) => {
  if (!mainWindow || !openedApp || event.senderFrame !== mainWindow.webContents.mainFrame) throw Error('Invalid request');
  const win = mainWindow;
  const transfer = sharing.snapshot().transfer;
  if (action === 'enable' || action === 'disable') {
    saveBootstrapConfig({ discoverable: action === 'enable' });
    if (action === 'enable') void sharing.start();
    else sharing.stop();
  } else if (action === 'send' && id) {
    const choice = await dialog.showOpenDialog(win, { title: 'Choose a file to send',
      defaultPath: path.join(loadBootstrapConfig().storagePath, 'Files'), properties: ['openFile'] });
    if (!choice.canceled && choice.filePaths[0]) sharing.send(id, choice.filePaths[0]);
  } else if (transfer?.incoming && transfer.status === 'waiting' && action === 'accept') {
    const choice = await dialog.showSaveDialog(win, { title: 'Save received file under a new name',
      defaultPath: path.join(app.getPath('downloads'), transfer.file) });
    if (!choice.canceled && choice.filePath) sharing.answer(transfer, choice.filePath);
  } else if (action === 'decline' && transfer) sharing.answer(transfer);
  else if (action === 'cancel') sharing.cancel();
  else if (action === 'dismiss') sharing.dismiss();
  return sharing.snapshot();
});

ipcMain.on('window:control', (_e, action) => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  }
  if (action === 'close') mainWindow.close();
});

ipcMain.handle('app:get-bootstrap-info', () => {
  const cfg = loadBootstrapConfig();
  const storageOk = cfg.installed && verifyStorageAccessible(cfg.storagePath);
  return {
    config: cfg,
    storageOk,
    apiUrl: apiPort ? `http://127.0.0.1:${apiPort}` : null,
    apiToken: apiPort ? apiToken : null,
    version: app.getVersion(),
  };
});

ipcMain.handle('dialog:select-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Select CloudSpace Storage Directory',
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('fs:check-folder', async (_e, dirPath: string) => {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const testFile = path.join(dirPath, `.cloudspace-write-test-${Date.now()}`);
    fs.writeFileSync(testFile, 'ok');
    fs.unlinkSync(testFile);
    const space = await getDiskSpace(dirPath);
    return { ok: true, freeBytes: space.free, totalBytes: space.size };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Permission denied' };
  }
});

ipcMain.handle('app:install', async (_e, storagePath: string) => {
  const root = path.resolve(storagePath);
  for (const d of storageDirs) {
    fs.mkdirSync(path.join(root, d), { recursive: true });
  }
  const settingsFile = path.join(root, 'Config', 'settings.json');
  if (!fs.existsSync(settingsFile)) {
    fs.writeFileSync(settingsFile, JSON.stringify({ createdAt: new Date().toISOString(), version: app.getVersion() }, null, 2));
  }
  await ensureServer(root);
  const updated = saveBootstrapConfig({ installed: true, storagePath: root });
  if (updated.discoverable !== false) void sharing.start();
  return {
    ok: true,
    config: updated,
    apiUrl: `http://127.0.0.1:${apiPort}`,
    apiToken,
  };
});

ipcMain.handle('app:save-preferences', (_e, prefs) => {
  // The update endpoint is never writable by the renderer.
  delete prefs.updateSource;
  delete prefs.autoUpdate;
  delete prefs.lastUpdateCheck;
  if (typeof prefs.launchOnStartup === 'boolean') {
    app.setLoginItemSettings({ openAtLogin: prefs.launchOnStartup });
  }
  return saveBootstrapConfig(prefs);
});

ipcMain.handle('shell:open-path', (_e, filePath: string) => shell.openPath(filePath));
ipcMain.handle('shell:show-in-folder', (_e, filePath: string) => shell.showItemInFolder(filePath));
ipcMain.handle('storage:migrate', async (_e, newPath: string) => {
  const cfg = loadBootstrapConfig();
  const oldPath = cfg.storagePath;
  const target = path.resolve(newPath);
  const relative = path.relative(oldPath, target);
  if (!oldPath || !relative || (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..')) {
    return { ok: false, error: 'Choose a location outside the current storage folder.' };
  }
  if (storageDirs.some((dir) => fs.existsSync(path.join(target, dir)))) {
    return { ok: false, error: 'The destination already contains storage folders. Choose an empty folder.' };
  }
  await stopLocalServer();
  try {
    for (const dir of storageDirs) {
      fs.cpSync(path.join(oldPath, dir), path.join(target, dir), {
        recursive: true, preserveTimestamps: true, force: false, errorOnExist: true,
      });
    }
    await ensureServer(target);
    saveBootstrapConfig({ storagePath: target });
  } catch (err: any) {
    await ensureServer(oldPath);
    return { ok: false, error: err.message, apiUrl: `http://127.0.0.1:${apiPort}`, apiToken };
  }
  return { ok: true, apiUrl: `http://127.0.0.1:${apiPort}`, apiToken };
});
