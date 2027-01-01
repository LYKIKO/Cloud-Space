import { _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.resolve('release/media-test-'));
const apps = [];
const ff = path.resolve('release/win-unpacked/resources/video/ffmpeg.exe');
const source = path.join(root, 'sample.mp4');
const received = path.join(root, 'received.mp4');
const button = (p, name) => p.getByRole('button',{name,exact:true});
async function launch(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir);
  const dev = process.argv.includes('--local');
  const app = await electron.launch({
    executablePath: dev ? undefined : path.resolve('release/win-unpacked/CloudSpace.exe'),
    args: [...(dev ? [path.resolve('tests/local-launcher.cjs')] : []),'--user-data-dir='+path.join(dir,'profile'),'--host-resolver-rules=MAP raw.githubusercontent.com ~NOTFOUND'],
    env: {...process.env, APPDATA:dir, LOCALAPPDATA:dir}, timeout:60000
  });
  apps.push(app);
  const page = await app.firstWindow({timeout:45000});
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>console.error(e.message));
  await button(page, 'Get Started').waitFor();
  const store = path.join(dir, 'store');
  await page.evaluate(folder=>window.cloudspace.install(folder),store);
  if (name === 'one') {
    fs.copyFileSync(source,path.join(store, 'Files', 'sample.mp4'));
    execFileSync(ff,['-loglevel','error','-i',source,'-c:v','mpeg4',path.join(store,'Files','sample.avi')],{windowsHide:true});
  }
  await page.reload();
  await page.locator('aside').waitFor();
  return page;
}
try {
  execFileSync(ff, ['-loglevel','error','-f','lavfi','-i','testsrc2=duration=5:size=320x240:rate=15','-c:v','libx264',source],{windowsHide:true});
  const a=await launch('one');
  await button(a,'Videos').click();
  for (const file of process.argv.includes('--share-only') ? [] : ['sample.mp4','sample.avi']) {
    await a.locator('main').getByText(file,{exact:true}).dblclick();
    await a.locator('video').waitFor();
    await a.waitForFunction(()=> {
      const v=document.querySelector('video');
      return v?.videoWidth > 0 && v.currentTime>0.1;
    });
    console.log('PASS decoded video frames',file,await a.locator('video').evaluate(v=>new URL(v.src).pathname));
    if (file==='sample.mp4') {
      await a.locator('video').evaluate(v => { v.currentTime=3; });
      await a.waitForFunction(()=>document.querySelector('video').currentTime>=3 && !document.querySelector('video').seeking);
      await a.screenshot({path:'release/video-preview.png'});
      await button(a,'Playback issues? Use compatibility mode').click();
      await a.waitForFunction(()=> {
        const v=document.querySelector('video');
        return v?.src.includes('/api/video?') && v.currentTime>0.1 && v.videoWidth>0;
      });
      console.log('PASS seek and compatibility mode');
    }
    await button(a,'Close preview').click();
  }
  const b=await launch('two');
  await button(a,'Share').click();
  await button(b,'Share').click();
  const id=await b.evaluate(async()=> (await window.cloudspace.share('status')).id);
  await b.waitForFunction(async()=>!!(await window.cloudspace.share('status')).id);
  const target = id || await b.evaluate(async()=> (await window.cloudspace.share('status')).id);
  await a.waitForFunction(async id => (await window.cloudspace.share('status')).peers.some(p=>p.id===id),target);
  const send=a.getByText(new RegExp('Device code '+target.slice(0,8)+'$')).locator('../..').getByRole('button',{name:'Send file'});
  await apps[0].evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},source);
  await apps[1].evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file})},received);
  const sender = await a.evaluate(async()=> (await window.cloudspace.share('status')).id);
  await send.click();
  await button(b,'Accept and save').waitFor();
  assert.equal(await b.evaluate(async()=> (await window.cloudspace.share('status')).transfer.peer.id),sender);
  await b.screenshot({path:'release/share-preview.png'});
  await button(b,'Accept and save').click();
  await a.getByText('File sent',{exact:true}).waitFor();
  assert.deepEqual(fs.readFileSync(source),fs.readFileSync(received));
  console.log('PASS two packaged apps, discovery, send, accept and byte comparison');
  await b.getByRole('switch',{name:'Discoverable'}).click();
  await b.getByText('Discovery off',{exact:true}).waitFor();
  console.log('PASS disable discovery');
} finally {
  for (const app of apps) await app.close().catch(()=>{});
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
}
