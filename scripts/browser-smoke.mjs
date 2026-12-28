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
let chrome;
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
let ws;
try {
  let ready = false;
  for (let i=0;i<50;i++) {
    try { if ((await fetch('http://localhost:5179')).ok) { ready=true; break; } } catch {}
    await sleep(200);
  }
  if (!ready) throw new Error('Local server did not start');
  chrome = spawn(browser, ['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=9239', '--user-data-dir='+profile,'http://localhost:5179'], {windowsHide:true,stdio:'ignore'});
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
  await send('Page.navigate',{url:'http://localhost:5179/'});
  for(let i=0;i<50;i++){if(await evaluate("document.querySelectorAll('.country-card').length") === expectedCount)break;await sleep(200);}
  const count=await evaluate("document.querySelectorAll('.country-card').length");
  if(count!==expectedCount) {
    const diagnostic=await evaluate("(async()=>({url:location.href,body:document.body.innerText.slice(0,500),module:await import('/src/main.js').then(()=> 'ok').catch(e=>String(e))}))()");
    throw new Error('Expected '+expectedCount+' cards, got '+count+' '+JSON.stringify(diagnostic));
  }
  const brokenImages=await evaluate("Promise.all(Array.from(document.querySelectorAll('.card-art img')).map(async img=>{try { img.loading='eager'; await img.decode(); return img.naturalWidth ? 0 : 1; } catch { return 1; }})).then(a=>a.reduce((x,y)=>x+y,0))");
  if(brokenImages) throw new Error('Broken destination images: '+brokenImages);
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('scripts/preview.png',Buffer.from(screenshot.data,'base64'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  const overflow=await evaluate("document.documentElement.scrollWidth > window.innerWidth");
  if(overflow) throw new Error('Mobile page overflows horizontally');
  const mobileShot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('scripts/preview-mobile.png',Buffer.from(mobileShot.data,'base64'));
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('[data-region=亞洲]').click()");
  const asia=await evaluate("document.querySelectorAll('.country-card').length");
  if(asia!==expectedAsia)throw new Error('Expected '+expectedAsia+' Asian destinations, got '+asia);
  await evaluate("location.hash='#/country/austria'");
  await sleep(400);
  await evaluate("document.querySelector('[data-days=\"5\"]').click()");
  const days=await evaluate("document.querySelectorAll('.timeline-day').length");
  if(days!==5)throw new Error('Expected 5 days, got '+days);
  await evaluate("(()=>{const s=document.querySelector('#route-direction');s.value='reverse';s.dispatchEvent(new Event('change',{bubbles:true}))})()");
  const firstStop=await evaluate("document.querySelector('.route-stops strong').textContent");
  if(firstStop!=='薩爾茲堡')throw new Error('Reverse route did not update');
  await evaluate("document.querySelector('[data-save-plan]').click()");
  const saved=await evaluate("JSON.parse(localStorage.getItem('roam-plans')).austria");
  if(saved?.days!==5 || saved?.direction!=='reverse')throw new Error('Plan was not saved');
  await evaluate("localStorage.setItem('roam-favorites','[\"korea\"]'); location.reload()");
  for(let i=0;i<50;i++){await sleep(200);if(await evaluate("!!document.querySelector('.secondary-button')"))break;}
  const migrated=await evaluate("JSON.parse(localStorage.getItem('roam-travel-journal-v1')).map(r=>r.country).join()+localStorage.getItem('roam-favorites')");
  if(migrated!=='韓國null')throw new Error('Favorites were not merged: '+migrated);
  await evaluate("document.querySelector('.secondary-button').click()");
  if(await evaluate("JSON.parse(localStorage.getItem('roam-travel-journal-v1')).length")!==2)throw new Error('Wish button did not add');
  await evaluate("document.querySelector('.secondary-button').click(); localStorage.removeItem('roam-travel-journal-v1'); location.reload()");
  for(let i=0;i<50;i++){await sleep(200);if(await evaluate("!!document.querySelector('.secondary-button')"))break;}
  await evaluate("location.hash='#/journal'");
  await sleep(200);
  await evaluate("document.querySelector('[data-journal=tab][data-id=wishlist]').click(); document.querySelector('[data-journal=add]').click()");
  await evaluate("(()=>{const f=document.querySelector('#record-form'); f.elements.country.value='日本'; f.elements.city.value='京都'; f.elements.places.value='清水寺'; f.elements.start.value='2027-04-01'; f.elements.travelStyle.value='group'; f.elements.budget.value='40000'; f.elements.priority.value='high'; f.elements.plannedMonth.value='2027-04'; f.requestSubmit()})()");
  const wishlist=await evaluate("JSON.parse(localStorage.getItem('roam-travel-journal-v1'))");
  if(wishlist?.[0]?.status!=='wishlist' || wishlist[0].city!=='京都' || wishlist[0].travelStyle!=='group' || wishlist[0].budget!=='40000' || wishlist[0].priority!=='high' || wishlist[0].plannedMonth!=='2027-04')throw new Error('Wishlist record was not saved');
  await evaluate("document.querySelector('[data-journal=visit]').click(); document.querySelector('#record-form').requestSubmit()");
  const visited=await evaluate("JSON.parse(localStorage.getItem('roam-travel-journal-v1'))[0].status");
  if(visited!=='visited')throw new Error('Wishlist conversion failed');
  console.log('Browser smoke test passed: '+count+' cards, region filter, 5-day itinerary, saved plan.');
} finally {
  ws?.close(); chrome?.kill(); server.kill();
}
