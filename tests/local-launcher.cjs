const {app} = require('electron');
const path = require('node:path');
app.setAppPath(path.resolve(__dirname,'..'));
Object.defineProperty(app, 'isPackaged', {value: true});
app.getVersion = () => require('../package.json').version;
require('../dist-electron/electron/main.js');
