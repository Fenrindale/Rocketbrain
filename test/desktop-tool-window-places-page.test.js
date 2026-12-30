'use strict';

// How the six places of the tool windows look (docs/desktop-05550-tool-window-places.md): the groups of buttons on the bars, the places that a
// dragged button shows, and the header of a window that shares the lower area. In a real browser, with the styles of the workbench.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');

const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8'), runtime = browserRuntime(), skip = runtime.skip || false;
const button = (label, isHidden) => `<button class="rb-workbench-button" aria-label="${label}"${isHidden ? ' hidden' : ''}><span class="codicon"></span></button>`;
const group = (name, className, ...labels) => `<div class="rb-workbench-tool-group ${className}" data-group="${name}">${labels.map(label => button(label.replace('-', ''), label.startsWith('-'))).join('')}</div>`;

async function open(t, body) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<style>body{margin:0;font:13px sans-serif}${css}</style><div id="root" class="monaco-workbench rb-workbench vs-dark" style="position:relative;width:1200px;height:800px">${body}</div>`);
  return page;
}
const shot = async (page, name) => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `places-${name}.png`) }); };

test('a line stands between the two upper groups only while both have a button, and the lower groups are at the bottom', { skip }, async t => {
  const page = await open(t, `<div class="part activitybar" style="position:absolute;left:0;top:42px;width:42px;height:736px"><div class="rb-workbench-tool-rail" id="left">${group('Left Top', '', 'Commit', '-Changes', 'Project')}${group('Left Bottom', 'rb-tool-second', 'Structure', '-Bookmarks')}${group('Bottom Left', 'rb-java-bottom-tools', 'Services', 'Terminal')}</div></div>
    <div class="rb-workbench-tool-rail rb-workbench-right-tools" id="right">${button('Notifications')}${button('Endpoints', true)}${group('Right Bottom', 'rb-tool-second', '-Coverage')}${group('Bottom Right', 'rb-tool-lower', 'Problems')}</div>`);
  const line = name => page.locator(`[data-group="${name}"]`).evaluate(element => { const style = getComputedStyle(element, '::before'); return style.content === 'none' || style.display === 'none' ? 0 : parseFloat(style.height); });
  const box = label => page.locator(`[aria-label="${label}"]`).boundingBox(), hide = (label, isHidden) => page.locator(`[aria-label="${label}"]`).evaluate((element, isHidden) => { element.hidden = isHidden; }, isHidden);
  await shot(page, 'bars');
  assert.deepEqual([await line('Left Bottom'), await line('Right Bottom')], [1, 0]);
  const [project, structure, terminal, problems] = [await box('Project'), await box('Structure'), await box('Terminal'), await box('Problems')];
  assert.ok(structure.y >= project.y + project.height + 8, 'the line has room'); assert.equal(structure.x, project.x);
  assert.ok(terminal.y + terminal.height > 760, `Bottom Left ends at ${terminal.y + terminal.height}`); assert.ok(problems.y + problems.height > 760 && problems.x > 1150, 'Bottom Right is at the end of the right bar');
  // The only button of the right bar stands in the second group: no line, and it is the first.
  await hide('Coverage', false); assert.equal(await line('Right Bottom'), 1);
  await hide('Notifications', true); assert.equal(await line('Right Bottom'), 0); assert.ok((await box('Coverage')).y < 60);
  // Nothing in the first group of the left bar.
  await hide('Commit', true); await hide('Project', true); assert.equal(await line('Left Bottom'), 0);
});

test('the six places that a dragged button shows do not cover each other', { skip }, async t => {
  const names = ['left-top', 'left-bottom', 'bottom-left', 'bottom-right', 'right-bottom', 'right-top'];
  const page = await open(t, `<div class="rb-tool-drop-overlay">${names.map(name => `<div class="rb-tool-drop-target rb-tool-drop-${name}">${name}</div>`).join('')}</div>`);
  for (const [width, height] of [[1200, 800], [800, 560], [1920, 1040]]) {
    await page.setViewportSize({ width, height });
    const at = {}; for (const name of names) at[name] = await page.locator(`.rb-tool-drop-${name}`).boundingBox();
    if (width === 1200) await shot(page, 'drop');
    for (const name of names) { const { x, y, width: w, height: h } = at[name]; assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height && w >= 100 && h >= 50, `${name} at ${width} x ${height}: ${JSON.stringify(at[name])}`); }
    for (const [index, one] of names.entries()) for (const other of names.slice(index + 1)) {
      const a = at[one], b = at[other]; assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${one} over ${other} at ${width} x ${height}`);
    }
    assert.ok(at['left-top'].y < at['left-bottom'].y && at['right-top'].y < at['right-bottom'].y && at['bottom-left'].x < at['bottom-right'].x && at['left-top'].x < at['right-top'].x);
  }
});

test('the header of a window that shares the lower area has its name, its tabs and its buttons in one line', { skip }, async t => {
  const pane = (left, kind, title, tabs) => `<div class="pane ${kind}" style="position:absolute;left:${left}px;top:0;width:598px;height:260px"><div class="pane-header rb-left-bottom-header expanded" style="display:flex;height:22px;line-height:22px;overflow:hidden;align-items:center">
    <div class="twisty-container codicon"></div><h3 class="title">${title}</h3><div class="actions"></div>${tabs}<button class="rb-left-bottom-options codicon codicon-ellipsis"></button><button class="rb-left-bottom-hide codicon codicon-remove"></button></div></div>`;
  const page = await open(t, `<div class="part panel" style="position:absolute;left:0;top:500px;width:1200px;height:260px"><div class="content"><div class="monaco-pane-view">${pane(0, '', 'Services', '')}
    ${pane(602, 'rb-terminal-header', 'Terminal', '<div class="rb-terminal-tabs rb-gitw-tabs rb-dbg-run-tabs"><div class="rb-terminal-tab rb-gitw-tab" role="tab" aria-selected="true">Local</div></div>')}</div></div></div>`);
  await shot(page, 'lower');
  for (const [index, right] of [[0, 598], [1, 1200]]) {
    const header = page.locator('.pane-header').nth(index), all = await header.evaluate(element => [...element.children].filter(child => getComputedStyle(child).display !== 'none').map(child => { const box = child.getBoundingClientRect(); return { name: child.className.split(' ')[0], left: box.left, right: box.right, top: box.top, bottom: box.bottom }; }));
    assert.deepEqual(all.map(one => one.name), index ? ['title', 'rb-terminal-tabs', 'rb-left-bottom-options', 'rb-left-bottom-hide'] : ['title', 'actions', 'rb-left-bottom-options', 'rb-left-bottom-hide']);
    for (const one of all) assert.ok(one.top >= 499 && one.bottom <= 523, JSON.stringify(one));
    for (const [at, one] of all.slice(1).entries()) assert.ok(one.left >= all[at].right - 1, `${one.name} after ${all[at].name}`);
    assert.ok(all.at(-1).right <= right && all.at(-1).right > right - 12, `Hide is at the right end: ${all.at(-1).right} of ${right}`);
  }
});
