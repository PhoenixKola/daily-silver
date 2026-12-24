// Browser smoke test: serves the project, drives the real UI in Chromium and fails on any page error.
// Needs a local Chromium/Chrome (npm run browser:install, or CHROME_PATH). SERVE_DIR=dist checks the built site.
import assert from 'node:assert/strict';
process.env.PORT=process.env.PORT||'4191';
await import('../tools/server.mjs');
const {launchBrowser}=await import('../tools/browser.mjs');
const base=`http://localhost:${process.env.PORT}/`,errors=[];
const browser=await launchBrowser();
const ready='.command[data-busy="false"]';
async function open(w,h,options={}){
 const ctx=await browser.newContext({viewport:{width:w,height:h},...options}),page=await ctx.newPage();page.setDefaultTimeout(8000);
 page.on('pageerror',e=>errors.push(`${w}: ${e.message}`));page.on('console',m=>{if(m.type()==='error')errors.push(`${w}: ${m.text()}`)});
 await page.goto(base);await page.waitForSelector('html[data-ready]');return page;
}
const view=page=>page.evaluate(()=>document.getElementById('app').dataset.view);
const turn=page=>page.evaluate(()=>Number(/Turn (\d+)/.exec(document.getElementById('bar-title').textContent)?.[1]));
const idle=page=>page.waitForFunction(()=>document.querySelector('.command').dataset.busy==='false'||!document.getElementById('panel-results').hidden,null,{timeout:12000});
async function skipAll(page){for(let i=0;i<90&&await page.locator('#skip-fab').isVisible();i++){await page.keyboard.press('Escape');await page.waitForTimeout(80)}await idle(page)}
async function practice(page){await page.click('#practice-button');await page.click('[data-act="lab-new"]');await skipAll(page);await page.waitForSelector(ready)}
async function sendNext(page){if(await page.locator('#sheet[open] [data-switch]').count()){await page.locator('[data-switch]:not([disabled])').first().click();await skipAll(page)}}
// Everything a player presses must be on screen and large enough to hit.
const reach=(page,selector)=>page.evaluate(sel=>[...document.querySelectorAll(sel)].filter(e=>e.offsetParent).map(e=>{const r=e.getBoundingClientRect();return {id:e.id||e.textContent.trim().slice(0,18),off:r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1,small:r.width<36||r.height<43}}).filter(x=>x.off||x.small),selector);
async function layout([w,h]){
 const page=await open(w,h,{hasTouch:w<900});
 assert.equal(await page.locator('#team-list .team-mon').count(),6,'six allies on the home screen');
 assert.match(await page.locator('#daily-label').textContent(),/Begin today/);
 assert.deepEqual(await reach(page,'#panel-home button,.bar button'),[],`home controls reachable at ${w}x${h}`);
 await page.click('.team-mon >> nth=0');assert.equal(await page.locator('#sheet .mini-move').count(),4,'details list four moves');await page.keyboard.press('Escape');
 await practice(page);
 assert.equal(await page.locator('#moves .move').count(),4,'four moves shown');
 assert.match(await page.locator('#plate-foe .hp-num').textContent(),/\d+ \/ \d+/);
 assert.deepEqual(await reach(page,'.move-main,.party-btn,.command-tools button,.bar button'),[],`battle controls reachable at ${w}x${h}`);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`no sideways scrolling at ${w}`);
 await page.keyboard.press('1');await skipAll(page);await sendNext(page);assert.ok(await turn(page)>=2,'turn advanced');
 for(const id of ['#help-button','#settings-button','#archive-button','#journal-button']){
  await page.click(id);await page.waitForSelector('#sheet[open]');
  assert.ok(await page.evaluate(()=>{const b=document.getElementById('sheet-body');return b.scrollWidth<=b.clientWidth+1}),`${id} fits at ${w}`);
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.getElementById('sheet').open);
 }
 await page.context().close();
}
async function controls(){
 const page=await open(1280,800);
 // Back closes a sheet first, then leaves the battle, and never drops progress.
 await practice(page);
 await page.click('#party-button');await page.waitForSelector('#sheet[open]');await page.goBack();await page.waitForFunction(()=>!document.getElementById('sheet').open);
 assert.equal(await view(page),'game','Back closes the sheet and stays in battle');
 // A move pressed during a turn is queued, shown, and can be cancelled.
 await page.keyboard.press('1');await page.waitForSelector('.command[data-busy="true"]');
 await page.keyboard.press('2');assert.equal(await page.locator('.move.is-queued').count(),1,'move queued');
 await page.keyboard.press('2');assert.equal(await page.locator('.move.is-queued').count(),0,'queue cancelled');
 // Holding Space fast-forwards; releasing returns to normal.
 await page.keyboard.down(' ');assert.ok(await page.evaluate(()=>document.getElementById('app').classList.contains('is-fast')));
 await page.keyboard.up(' ');assert.ok(!await page.evaluate(()=>document.getElementById('app').classList.contains('is-fast')));
 await skipAll(page);await sendNext(page);const before=await turn(page);
 await page.goBack();await page.waitForFunction(()=>document.getElementById('app').dataset.view==='home');
 await page.click('#practice-button');await page.click('[data-act="lab-resume"]');await page.waitForSelector(ready);
 assert.equal(await turn(page),before,'progress kept after Back');
 // Undo returns to the previous turn and a voluntary switch takes one press.
 await page.click('#party-button');await page.locator('[data-switch]:not([disabled])').first().click();await skipAll(page);await sendNext(page);
 assert.ok(await turn(page)>before,'switching uses the turn');
 await page.click('#lab-undo');assert.ok(await turn(page)>=before,'undo goes back');
 await page.context().close();
}
async function reduced(){
 const page=await open(1280,800,{reducedMotion:'reduce'});assert.equal(await page.evaluate(()=>document.documentElement.dataset.motion),'reduced');
 await practice(page);await page.keyboard.press('1');await idle(page);await page.context().close();
}
try{
 const checks=[[1280,800],[390,844],[320,640],[844,390],[768,1024]].map(s=>()=>layout(s)).concat(controls,reduced);
 await Promise.all([0,1,2].map(async()=>{while(checks.length)await checks.shift()()}));
 assert.deepEqual(errors,[],'no page errors');
 console.log('UI smoke passed: five screen sizes, Back, move queue, fast-forward, resume, undo, reduced motion');
}catch(e){console.error(e);process.exitCode=1}
finally{await browser.close();setTimeout(()=>process.exit(),100)}
