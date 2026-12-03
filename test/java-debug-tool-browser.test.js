'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {debugToolHtml} = require('../src/java/debug-tool-view');

function runtime() {
  const modules = [process.env.ROCKETBRAIN_PLAYWRIGHT_PATH,'playwright',
    process.env.USERPROFILE && path.join(process.env.USERPROFILE,
      '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean);
  let chromium;
  for (const source of modules) try {chromium=require(source).chromium;break;} catch {}
  if (!chromium) return {skip:'Playwright is unavailable.'};
  const programs = [process.env.ROCKETBRAIN_BROWSER_PATH,chromium.executablePath(),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'],
      'Microsoft/Edge/Application/msedge.exe')].filter(Boolean);
  const executablePath=programs.find(value=>fs.existsSync(value));
  return executablePath ? {chromium,executablePath} : {skip:'A local Chromium browser is unavailable.'};
}

const browserRuntime=runtime();
test('Debug view renders live panes and keeps adapter text literal',{
  skip:browserRuntime.skip,timeout:30000
},async()=>{
  const browser=await browserRuntime.chromium.launch({executablePath:browserRuntime.executablePath,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1100,height:760}});
    const errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
    await page.evaluate(()=>{window.sent=[];window.acquireVsCodeApi=()=>({postMessage:value=>window.sent.push(value)});});
    await page.setContent(debugToolHtml('testnonce'));
    await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{data:{
      type:'java-debug-tool-state',selectedId:'s',nativeSessionMatches:true,sessions:[{
        id:'s',label:'<img src=x onerror=alert(1)>',state:'paused',generation:3,revision:2,
        threadId:5,frameId:8,reason:'breakpoint',failure:'',
        threads:[{id:5,name:'main'}],frames:[{id:8,name:'Demo.work',line:12}],
        variables:[{name:'value',value:'<script>bad</script>',type:'String'}],
        watches:[{id:'watch-1',expression:'value',result:null}],output:'line one\n'
      }]
    }})));
    assert.equal(await page.locator('img,script[src]').count(),0);
    assert.match(await page.locator('#debug-status').textContent(),/paused/);
    assert.match(await page.locator('#debug-variables').textContent(),/<script>bad<\/script>/);
    await page.getByRole('tab',{name:'Threads'}).click();
    assert.equal(await page.locator('#debug-pane-threads').isVisible(),true);
    await page.getByRole('button',{name:'Evaluate',exact:true}).last().click();
    const messages=await page.evaluate(()=>window.sent);
    assert.ok(messages.some(value=>value.action==='ready'));
    assert.ok(messages.some(value=>value.action==='evaluateWatch'&&value.id==='s'&&value.watchId==='watch-1'));
    await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{data:{
      type:'java-debug-tool-state',selectedId:'s',nativeSessionMatches:true,sessions:[{
        id:'s',label:'Application',state:'paused',generation:4,revision:2,
        threadId:5,frameId:8,reason:'pause',failure:'',threads:[],frames:[],variables:[],
        watches:[{id:'watch-1',expression:'value',result:{error:'Unavailable after manual Pause.'}}],output:''
      }]
    }})));
    assert.match(await page.locator('.watch-error').textContent(),/manual Pause/);
    assert.equal(await page.locator('.watch-row button').first().isDisabled(),true);
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    await page.close();
  } finally {await browser.close();}
});
