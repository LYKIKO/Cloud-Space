const { LocalShare } = require('../dist-electron/electron/share');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const a = new LocalShare(), b = new LocalShare();
const dir = fs.mkdtempSync(path.resolve('release/test-share-'));
const source = path.join(dir, 'hello world.mp4');
const dest = path.join(dir, 'received.mp4');
async function until(condition) {
  for (let i = 0; i < 180; i++) {
    if (condition()) return;
    await delay(100);
  }
  throw Error('Timed out ' + JSON.stringify([a.snapshot().error,b.snapshot().error,a.snapshot().transfer,b.snapshot().transfer]));
}
async function test() {
  fs.writeFileSync(source,require('crypto').randomBytes(512000));
  await Promise.all([a.start(),b.start()]);
  const sees = (x,y) => x.snapshot().peers.some(p => p.id === y.snapshot().id);
  await until(() => sees(a,b) && sees(b,a));
  console.log('PASS mutual discovery');
  async function send() {
    a.send(b.snapshot().id,source);
    await until(() => b.snapshot().transfer?.status === 'waiting');
    return b.snapshot().transfer;
  }
  b.answer(await send());
  await until(() => a.snapshot().transfer.status === 'declined');
  assert(!fs.existsSync(dest));
  console.log('PASS decline');
  b.answer(await send(),dest);
  await until(() => a.snapshot().transfer.status === 'complete');
  assert.deepEqual(fs.readFileSync(dest),fs.readFileSync(source));
  console.log('PASS encrypted transfer, byte comparison');
  fs.writeFileSync(dest,'preserve');
  b.answer(await send(),dest);
  await until(() => a.snapshot().transfer.status === 'failed');
  assert.equal(fs.readFileSync(dest,'utf8'),'preserve');
  console.log('PASS existing file preserved');
}
test().finally(() => {
  a.stop(); b.stop();
  fs.rmSync(dir, {recursive:true,force:true,maxRetries:4});
}).catch(e=>{console.error(e);process.exitCode=1});
