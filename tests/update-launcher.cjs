// Test entry point only. Install the local feed and launch recorders before loading
// the packaged main process, so even the earliest startup request stays local.
const { app, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');

const resources = path.resolve(__dirname, '../release/win-unpacked/resources');
const archive = path.join(resources, 'app.asar');
const req = createRequire(path.join(archive, 'package.json'));
const { NsisUpdater } = req('electron-updater');
const { FIXTURE_PORT, LAUNCH_RECORD, PREVIOUS_VERSION } = process.env;
const version = req('./package.json').version;
Object.defineProperty(process, 'resourcesPath', { value: resources });
Object.defineProperty(app, 'isPackaged', { value: true });
app.setAppPath(archive);
app.getVersion = () => PREVIOUS_VERSION || version;
NsisUpdater.prototype.doInstall = function(options) {
  fs.writeFileSync(LAUNCH_RECORD, JSON.stringify({ ...options, file: this.installerPath }));
  return true;
};
shell.openPath = async file => {
  fs.writeFileSync(LAUNCH_RECORD, JSON.stringify({ portable: true, file }));
  return '';
};
app.whenReady().then(() => {
  session.fromPartition('electron-updater', { cache: false }).webRequest.onBeforeRequest(
    { urls: ['https://api.github.com/*', 'https://raw.githubusercontent.com/*', 'https://github.com/*'] }, ({ url }, respond) => {
      const target = new URL(url);
      respond({ redirectURL: 'http://127.0.0.1:' + FIXTURE_PORT + target.pathname + target.search });
    });
  req('./dist-electron/electron/main.js');
});
