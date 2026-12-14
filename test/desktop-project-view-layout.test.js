'use strict';

// The Project view's empty note and Show Hidden Tabs as Code OSS lays them out with the Rocketbrain stylesheet.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const stylesheet = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
const welcome = require('../package.json').contributes.viewsWelcome.find(entry => entry.view === 'rocketbrain.project');
// Code OSS 1.143.1's own welcome view rules (workbench.desktop.main.css), which the Rocketbrain rules sit on.
const codeOssWelcome = `
.monaco-workbench .pane > .pane-body > .welcome-view { width: 100%; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
.monaco-workbench .pane > .pane-body .welcome-view-content { display: flex; flex-direction: column; padding: 0 20px 1em 20px; box-sizing: border-box; align-items: center; }
.monaco-workbench .pane > .pane-body .welcome-view-content > p { width: 100%; }
.monaco-workbench .pane > .pane-body .welcome-view-content > * { margin-block-start: 1em; margin-block-end: 0; margin-inline-start: 0; margin-inline-end: 0; }
.monaco-link { color: rgb(55, 148, 255); }`;

test('an empty Project view centers its note with the text link on the next line', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  // The note and link stay on one line so that Code OSS draws a text link rather than a button.
  const line = /^(.+?) \[(Show all project files)\]\((command:[^)]+)\)$/u.exec(welcome.contents);
  assert.ok(line, 'one line: the note, then the link');
  await page.setContent(`<style>body { margin: 0; font: 13px sans-serif; } ${codeOssWelcome}</style>
    <main class="monaco-workbench"><div class="pane" style="position: absolute; left: 49px; top: 75px; width: 437px; height: 415px">
      <div class="pane-body welcome" style="width: 100%; height: 100%"><div class="welcome-view">
        <div class="monaco-scrollable-element" style="position: relative; height: 100%; overflow: hidden">
          <div class="welcome-view-content"><p>${line[1]} <a class="monaco-link" tabindex="0" href="${line[3]}">${line[2]}</a></p></div>
        </div></div></div></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const boxes = await page.evaluate(() => {
    const p = document.querySelector('.welcome-view-content > p'), a = p.querySelector('a');
    const range = document.createRange(); range.selectNodeContents(p.firstChild);
    const box = element => { const b = element.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, width: b.width }; };
    return { note: box(range), link: box(a), linkDisplay: getComputedStyle(a).display };
  });
  const middle = { x: 49 + 437 / 2, y: 75 + 415 / 2 };
  assert.ok(Math.abs(boxes.note.x - middle.x) < 2, `note centered across: ${boxes.note.x}`);
  assert.ok(Math.abs(boxes.link.x - middle.x) < 2, `link centered across: ${boxes.link.x}`);
  assert.equal(boxes.linkDisplay, 'block');
  // The original puts the link 23 px under the note (163 and 186).
  assert.ok(Math.abs(boxes.link.y - boxes.note.y - 23) < 1.5, `link ${boxes.link.y - boxes.note.y} px under the note`);
  assert.ok(Math.abs((boxes.note.y + boxes.link.y) / 2 - middle.y) < 3, 'the two lines sit in the middle of the view');
});

test('Show Hidden Tabs sits at the end of the view tabs, before the header buttons', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  await page.setContent(`<style>body { margin: 0; font: 13px sans-serif; }
    .title { position: absolute; left: 49px; top: 43px; width: 450px; height: 41px; display: flex; align-items: center; }
    .actions { flex: none; width: 183px; height: 24px; }</style>
    <main class="monaco-workbench rb-workbench"><div class="pane-composite-part">
      <div class="composite title rb-project-view-header"><div class="actions"></div>
        <div class="rb-project-view-switcher"><button class="rb-project-view-selector" hidden>Project</button>
          <div class="rb-project-view-tabs"><button class="rb-project-view-tab">Project</button><button class="rb-project-view-tab">Packages</button>
            <button class="rb-project-view-tab">Project Files</button></div>
          <button class="rb-project-view-more" aria-label="Show Hidden Tabs"></button></div></div></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const box = await page.evaluate(() => {
    const more = document.querySelector('.rb-project-view-more').getBoundingClientRect();
    const actions = document.querySelector('.actions').getBoundingClientRect();
    return { more: [more.left, more.right, more.width, more.height], actions: actions.left };
  });
  assert.deepEqual(box.more.slice(2), [26, 24], 'a 26 by 24 button, as in the original');
  assert.ok(Math.abs(box.more[1] - box.actions) < 1, `right against the header buttons: ${box.more[1]} and ${box.actions}`);
});

test('the chosen Project tab is a rounded box with 8 px beside its name and 8 px to the next one', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 300 } });
  await page.setContent(`<style>body { margin: 0; font: 13px sans-serif; }</style><main class="monaco-workbench rb-workbench" style="--vscode-focusBorder: rgb(0, 0, 255)">
    <div class="rb-project-view-tabs"><button class="rb-project-view-tab" aria-selected="true">Project</button><button class="rb-project-view-tab" aria-selected="false">Packages</button></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.rb-project-view-tab')].map(tab => {
    const range = document.createRange(); range.selectNodeContents(tab);
    const box = tab.getBoundingClientRect(), text = range.getBoundingClientRect(), style = getComputedStyle(tab);
    return { left: box.left, right: box.right, height: box.height, before: text.left - box.left, after: box.right - text.right, clip: style.backgroundClip,
      painted: style.backgroundColor !== 'rgba(0, 0, 0, 0)', weight: style.fontWeight, line: style.boxShadow !== 'none' };
  }));
  // orig-idea/project-group-tabs-off-0285.png: the tab is 61 px wide for a 37 px name: 8 px inside the box and 4 px around it.
  for (const tab of tabs) { assert.ok(Math.abs(tab.before - 12) < 0.6 && Math.abs(tab.after - 12) < 0.6, JSON.stringify(tab)); assert.equal(tab.height, 28); assert.equal(tab.clip, 'padding-box'); }
  assert.deepEqual(tabs.map(tab => [tab.painted, tab.line, tab.weight]), [[true, true, '400'], [false, false, '400']]);
  assert.equal(tabs[1].left, tabs[0].right);
});
