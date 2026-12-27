import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const browser = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const destinations = JSON.parse(await readFile('data/destinations.json','utf8'));
const expectedCount = destinations.length;
const expectedAsia = destinations.filter(c => c.region === '亞洲').length;
const profile = await mkdtemp(join(tmpdir(), 'roam-atlas-browser-'));
const server = spawn(process.execPath, ['server.mjs'], {env:{...process.env,PORT:'5179'},windowsHide:true,stdio:'ignore'});
const chrome = spawn(browser, ['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=9239', '--user-data-dir='+profile,'http://localhost:5179'], {windowsHide:true,stdio:'ignore'});
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
let ws;
try {
  let target;
  for(let i=0;i<50;i++){
    try { const list = await (await fetch('http://localhost:9239/json/list')).json(); target = list.find(x=>x.type==='page'); if(target) break; } catch {}
    await sleep(200);
  }
  if(!target) throw new Error('Browser did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let seq=0;
  const pending = new Map();
  ws.onmessage = e => {const m=JSON.parse(e.data); if(m.id && pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  for(let i=0;i<50;i++){if(await evaluate("document.querySelectorAll('.country-card').length") === expectedCount)break;await sleep(200);}
  const count=await evaluate("document.querySelectorAll('.country-card').length");
  if(count!==expectedCount)throw new Error('Expected '+expectedCount+' cards, got '+count);
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('scripts/preview.png',Buffer.from(screenshot.data,'base64'));
  await evaluate("document.querySelector('[data-region=亞洲]').click()");
  const asia=await evaluate("document.querySelectorAll('.country-card').length");
  if(asia!==expectedAsia)throw new Error('Expected '+expectedAsia+' Asian destinations, got '+asia);
  await evaluate("location.hash='#/country/austria'");
  await sleep(400);
  await evaluate("document.querySelector('[data-days=\"5\"]').click()");
  const days=await evaluate("document.querySelectorAll('.timeline-day').length");
  if(days!==5)throw new Error('Expected 5 days, got '+days);
  await evaluate("document.querySelector('[data-save-plan]').click()");
  const saved=await evaluate("JSON.parse(localStorage.getItem('roam-plans')).austria");
  if(saved!==5)throw new Error('Plan was not saved');
  console.log('Browser smoke test passed: '+count+' cards, region filter, 5-day itinerary, saved plan.');
} finally {
  ws?.close(); chrome.kill(); server.kill();
}
