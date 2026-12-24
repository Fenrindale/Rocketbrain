'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('the Windows titlebar reserves the native caption hit area outside its DOM controls', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const titlebar = /\.monaco-workbench\.rb-workbench \.part\.titlebar > \.titlebar-container\s*\{([^}]+)\}/u.exec(css)?.[1];
  const reserve = /grid-template-columns:\s*max-content\s+minmax\(0,\s*1fr\)\s+minmax\((\d+)px,\s*max-content\)/u.exec(titlebar || '');
  assert.ok(reserve, 'the native titlebar needs a dedicated right-hand grid track');
  // The installed 1400 px window reported caption controls beginning 122 px before its right edge.
  assert.ok(Number(reserve[1]) >= 122, 'the custom controls must end before the native caption hit area');
  assert.match(css, /\.monaco-workbench\.rb-workbench \.rb-workbench-header\s*\{[^}]*grid-column:\s*2;/us,
    'the custom toolbar must remain in the bounded middle track');
});

test('mode and utility buttons stay before native captions across compact and full titlebars',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
      <main class="monaco-workbench rb-workbench rb-main-menu-merge" style="width:100vw">
        <div class="part titlebar"><div class="titlebar-container" style="width:100%">
          <div class="titlebar-left"><div class="menubar" style="width:606px"></div></div>
          <div class="rb-workbench-header">
            <div class="rb-header-project"><button class="rb-workbench-button" style="width:127px">Project</button></div>
            <div class="rb-header-branch"><button class="rb-workbench-button" style="width:56px">Git</button></div>
            <div class="rb-header-run-configuration"><button class="rb-workbench-button"><span>▶</span><span class="rb-workbench-label">Current File</span></button></div>
            <div class="rb-workbench-actions">
              <button class="rb-workbench-button rb-workbench-primary"><span>▶</span><span class="rb-workbench-label">Run Java</span></button>
              <button class="rb-workbench-button"><span>◇</span><span class="rb-workbench-label">Debug Java</span></button>
              <button class="rb-workbench-button rb-workbench-compact"><span>■</span></button>
              <button class="rb-workbench-button rb-workbench-compact"><span>⋯</span></button>
            </div>
            <div class="rb-workbench-modes">
              <button class="rb-workbench-button" id="java-mode"><span>J</span><span class="rb-workbench-label">Java</span></button>
              <button class="rb-workbench-button" id="database-mode"><span>D</span><span class="rb-workbench-label">Database</span></button>
            </div>
            <div class="rb-workbench-utilities">
              <button class="rb-workbench-button rb-workbench-compact"><span>⌕</span></button>
              <button class="rb-workbench-button rb-workbench-compact"><span>⚙</span></button>
              <button class="rb-workbench-button rb-workbench-compact"><span>↻</span></button>
            </div>
          </div>
          <div class="titlebar-right"></div>
        </div></div>
      </main>
    `);
    await page.addStyleTag({ content: fs.readFileSync(path.join(__dirname,
      '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8') });
    for (const width of [1384, 1400, 1440, 1456, 1600, 1650, 1700, 1701]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const caption = rect('.titlebar-right');
        const mode = rect('#database-mode');
        const utilities = rect('.rb-workbench-utilities');
        return { captionLeft: caption.left, modeRight: mode.right, utilitiesRight: utilities.right };
      });
      assert.ok(layout.modeRight <= layout.captionLeft,
        `Database Mode enters caption controls at ${width}px: ${JSON.stringify(layout)}`);
      assert.ok(layout.utilitiesRight <= layout.captionLeft,
        `utilities enter caption controls at ${width}px: ${JSON.stringify(layout)}`);
    }
    await page.setViewportSize({ width: 1400, height: 900 });
    const nameWidth = () => page.evaluate(() => document.querySelector('.rb-header-project button').getBoundingClientRect().width);
    assert.equal(await nameWidth(), 110);
    const compact = await page.evaluate(() => {
      const root = document.querySelector('main');
      const left = root.querySelector('.titlebar-left');
      const menu = left.querySelector('.menubar');
      const controls = document.createElement('div');
      controls.className = 'rb-home-title-controls';
      controls.innerHTML = '<span class="rb-home-title-brand">R</span><button class="rb-workbench-button">☰</button>';
      left.prepend(controls);
      menu.innerHTML = '<button class="menubar-menu-button">File</button><button class="menubar-menu-button">Edit</button>';
      root.classList.add('rb-home-compact-menu');
      const trigger = controls.querySelector('button');
      const rect = trigger.getBoundingClientRect();
      const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      const clickable = document.elementFromPoint(point.x, point.y) === trigger;
      const measure = menu.getBoundingClientRect().width;
      const result = { clickable, measure, appRegion: getComputedStyle(trigger).webkitAppRegion };
      menu.querySelector('button').focus();
      result.focusRevealed = getComputedStyle(controls).display === 'none' && getComputedStyle(menu).clipPath === 'none';
      menu.querySelector('button').blur();
      root.classList.add('rb-home-menu-expanded');
      const file = menu.querySelector('button').getBoundingClientRect();
      result.fileCoversPointer = file.left <= point.x && file.right >= point.x;
      return result;
    });
    assert.equal(await nameWidth(), 127, 'behind the menu button a project name has its whole width');
    assert.equal(compact.clickable, true);
    assert.equal(compact.appRegion, 'no-drag');
    assert.ok(compact.measure >= 90, 'native menu layout can measure titles while the header is collapsed');
    assert.equal(compact.focusRevealed, true, 'native mnemonic focus reveals the same menu strip');
    assert.equal(compact.fileCoversPointer, true);
  });

test('the Main Menu button leaves the focus in the editor, so a row that ran gives it back',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent('<main><div id="left"><div class="rb-home-title-controls"><button>Main Menu</button></div></div><button id="other">Other</button><textarea></textarea></main>');
    await page.addScriptTag({ content: require('esbuild').buildSync({ stdin: { contents: "export { installCompactMainMenu } from './rocketbrainTitlebarMenu';",
      resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, format: 'iife', globalName: 'made', write: false }).outputFiles[0].text });
    await page.evaluate(() => {
      window.pressed = 0; document.querySelector('button').addEventListener('click', () => { pressed++; });
      window.menu = made.installCompactMainMenu(document.querySelector('main'), document.querySelector('#left'), document.createElement('span'));
    });
    const focus = () => page.evaluate(() => document.activeElement.tagName);
    await page.locator('textarea').focus(); await page.getByRole('button', { name: 'Main Menu' }).click();
    assert.deepEqual([await focus(), await page.evaluate(() => pressed)], ['TEXTAREA', 1]);
    await page.locator('#other').click(); assert.equal(await focus(), 'BUTTON');
    await page.evaluate(() => menu.dispose()); await page.locator('textarea').focus(); await page.getByRole('button', { name: 'Main Menu' }).click(); assert.equal(await focus(), 'BUTTON');
  });

test('a press on a grey row or a line of an open menu leaves the focus on its row, and Escape gives it back to the tree', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<main><style>.rb-tool-window-context-menu { position: fixed; width: 200px; } .rb-tool-window-context-submenu { position: absolute; left: 200px; } [hidden] { display: none; } button { display: block; }</style><div id="tree" tabindex="0">Tree</div><p>Text</p></main>');
  await page.addScriptTag({ content: (await require('esbuild').build({ stdin: { contents: "export { keepMenuFocus } from './rocketbrainTitlebarMenu'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';",
    resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, format: 'iife', globalName: 'made', write: false, plugins: [{ name: 'around', setup(build) {
      // Of the sources of Code OSS nothing is needed for a menu.
      build.onResolve({ filter: /^\.\.\// }, args => ({ path: args.path, namespace: 'loose' })); build.onLoad({ filter: /.*/, namespace: 'loose' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
    } }] })).outputFiles[0].text });
  const focus = () => page.evaluate(() => new Promise(done => setTimeout(() => done(document.activeElement.id || document.activeElement.textContent || document.activeElement.tagName), 20)));
  const show = () => page.evaluate(() => { document.querySelector('#tree').focus(); made.showRecordedMenu(document.querySelector('main'), { x: 40, y: 80 }, 'Tab', [{ title: 'Close Tab', run() {} }, { title: 'Close Other Tabs' }, '-', { title: 'Pin Tab', run() {} }, { title: 'Resize', rows: [{ title: 'Stretch to Top', run() {} }, { title: 'Stretch to Left' }] }, { caption: 'Sort' }]); });
  const press = async (selector, text) => { const { x, y, width, height } = await page.locator(selector).filter(text ? { hasText: text } : {}).first().boundingBox(); await page.mouse.click(x + width / 2, y + height / 2); };
  await page.evaluate(() => { window.keeper = made.keepMenuFocus(document.querySelector('main')); });
  await show(); assert.equal(await focus(), 'Close Tab'); await page.keyboard.press('ArrowDown'); assert.equal(await focus(), 'Pin Tab');
  for (const [selector, text] of [['button', 'Close Other Tabs'], ['hr'], ['.rb-tool-window-context-caption']]) { await press(selector, text); assert.equal(await focus(), 'Pin Tab', text ?? selector); }
  await page.keyboard.press('ArrowUp'); assert.equal(await focus(), 'Close Tab', 'the keys go on');
  // The same in a submenu, and when the submenu goes because the pointer is on another row.
  await page.locator('button', { hasText: 'Resize' }).click(); assert.equal(await focus(), 'Stretch to Top'); await press('button', 'Stretch to Left'); assert.equal(await focus(), 'Stretch to Top');
  await page.locator('button', { hasText: 'Pin Tab' }).hover(); await page.waitForTimeout(50); assert.equal(await focus(), 'Resize');
  await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await page.locator('.rb-tool-window-context-menu').count()], ['tree', 0]);
  // Outside of a menu a press on the page still takes the focus away, and so it does when nothing keeps it.
  await press('p'); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.evaluate(() => keeper.dispose()); await show(); await press('button', 'Close Other Tabs'); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
});
