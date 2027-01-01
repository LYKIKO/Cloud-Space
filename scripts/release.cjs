const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../app.config.json');
const { version } = config;

const root = path.resolve(__dirname, '..');
const publicPath = path.join(root, 'electron', 'update-public.pem');
const privatePath = path.join(root, '.update-keys', 'update-private.pem');

function syncVersion() {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Set a stable version such as 1.2.0 in app.config.json.');
  }
  if (typeof config.autoUpdate !== 'boolean') {
    throw new Error('Check autoUpdate in app.config.json.');
  }
  for (const name of ['package.json', 'package-lock.json']) {
    const file = path.join(root, name);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const lock = name === 'package-lock.json';
    if (data.version === version && (!lock || data.packages[''].version === version)) continue;
    data.version = version;
    if (lock) data.packages[''].version = version;
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  }
}

function prepare() {
  syncVersion();
  if (fs.existsSync(publicPath)) return;
  if (!fs.existsSync(privatePath)) {
    fs.mkdirSync(path.dirname(privatePath), { recursive: true, mode: 0o700 });
    const { privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
    console.log('Back up .update-keys/update-private.pem privately. Future releases need this same key.');
  }
  const pub = crypto.createPublicKey(fs.readFileSync(privatePath));
  fs.writeFileSync(publicPath, pub.export({ type: 'spki', format: 'pem' }), { flag: 'wx' });
}

function releaseKey() {
  if (!fs.existsSync(privatePath)) throw new Error('Restore .update-keys/update-private.pem from your private backup before building a release.');
  const key = crypto.createPrivateKey(fs.readFileSync(privatePath));
  if (!crypto.createPublicKey(key).equals(crypto.createPublicKey(fs.readFileSync(publicPath)))) {
    throw new Error('This signing key does not match electron/update-public.pem.');
  }
  return key;
}

async function signRelease() {
  const key = releaseKey();
  const manifest = { version };
  for (const [channel, kind] of [['latest', 'Setup'], ['portable', 'Portable']]) {
    const url = `CloudSpace-${kind}-${version}.exe`;
    const file = path.join(root, 'release', url);
    const size = fs.statSync(file).size;
    const hash = crypto.createHash('sha512');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    const sha512 = hash.digest('base64');
    const payload = Buffer.from(JSON.stringify([version, url, size, sha512]));
    const signature = crypto.sign(null, payload, key).toString('base64');
    manifest[kind === 'Setup' ? 'installer' : 'portable'] = { url, size, sha512, signature };
    const info = { version, files: [{ url, size, sha512 }], path: url, sha512, signature };
    // JSON is valid YAML and avoids ambiguous scalar types in update metadata.
    fs.writeFileSync(path.join(root, 'release', channel + '.yml'), JSON.stringify(info, null, 2) + '\n');
    console.log(`Signed ${channel}.yml for ${url}`);
  }
  const json = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(root, 'release', 'version.json'), json);
  fs.writeFileSync(path.join(root, 'version.json'), json);
  console.log(`Created version.json for CloudSpace ${version}`);
}

switch (process.argv[2]) {
  case 'prepare': prepare(); break;
  case 'npm-version':
    config.version = require('../package.json').version;
    fs.writeFileSync(path.join(root, 'app.config.json'), JSON.stringify(config, null, 2) + '\n');
    break;
  case 'verify-key': releaseKey(); break;
  case 'sign': signRelease().catch(error => { console.error(error); process.exitCode = 1; }); break;
  default: throw new Error('Expected prepare, verify-key or sign');
}
