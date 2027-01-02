'use strict';

// The Terminal tool window header as IntelliJ IDEA draws it: the title, a tab for each session, New Tab and New Predefined
// Session, then Options and Hide (orig-idea/terminal-0219.png).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('Terminal sessions are header tabs with New Tab and New Predefined Session before Options and Hide',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
    const workbench = path.resolve(__dirname, '../desktop/workbench');
    await page.setContent(`<style>.part { position: absolute; left: 49px; right: 49px; top: 633px; }
      .part > .title { display: flex; align-items: center; height: 41px; }</style>
      <main class="monaco-workbench rb-workbench"><section class="part panel pane-composite-part">
        <header class="composite title"><div class="title-label"><h2>Terminal</h2></div>
          <div class="title-actions"><button>powershell</button><button>Split Terminal</button></div>
          <button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button>
        </header></section></main>`);
    await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
    const bundle = esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesHeader.ts')],
      bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => {
      const emitter = () => { const listeners = new Set(); const event = listener => { listeners.add(listener);
        return { dispose: () => listeners.delete(listener) }; }; event.fire = () => listeners.forEach(listener => listener()); return event; };
      const instance = (title, staticTitle) => ({ title, staticTitle, shellLaunchConfig: {} });
      window.called = [];
      const groups = {
        groups: [{ terminalInstances: [instance('powershell')] }, { terminalInstances: [instance('Build', 'Build')] },
          { terminalInstances: [instance('powershell'), instance('powershell')] }],
        activeGroupIndex: 0, get activeInstance() { return this.groups[this.activeGroupIndex]?.terminalInstances[0]; },
        setActiveGroupByIndex(index) { this.activeGroupIndex = index; window.called.push('activate ' + index); this.onDidChangeActiveGroup.fire(); },
        onDidChangeGroups: emitter(), onDidChangeActiveGroup: emitter(), onDidChangeInstances: emitter(),
      };
      window.groups = groups;
      window.view = { _terminalGroupService: groups,
        _terminalService: { onAnyInstanceTitleChange: emitter(), safeDisposeTerminal: async item => {
          window.called.push('dispose ' + groups.groups.findIndex(group => group.terminalInstances.includes(item))); } },
        _terminalProfileService: { availableProfiles: [{ profileName: 'PowerShell' }, { profileName: 'Command Prompt' }] } };
      window.actions = {
        run: async (id, args) => {
          window.called.push(args ? `${id} ${JSON.stringify(args)}` : id);
          if (id.endsWith('newWithProfile')) { groups.groups.push({ terminalInstances: [instance('cmd')] }); groups.activeGroupIndex = 3; }
        },
        menu: (anchor, items) => { window.menuItems = items; window.called.push('menu ' + anchor.getAttribute('aria-label')); },
        error: error => { throw error; } };
      window.options = document.querySelector('.rb-tool-header-options');
      window.rb.updateTerminalHeader(window.options, window.view, window.actions);
    });
    const header = () => page.evaluate(() => [...document.querySelector('.composite.title').children]
      .filter(element => getComputedStyle(element).display !== 'none').flatMap(element => element.classList.contains('rb-terminal-tabs')
        ? [...element.children].map(child => child.getAttribute('role') === 'tab'
          ? `${child.getAttribute('aria-selected') === 'true' ? '*' : ''}${child.textContent}` : child.getAttribute('aria-label'))
        : [element.getAttribute('aria-label') ?? element.textContent]));
    assert.deepEqual(await header(), ['Terminal', '*Local', 'Build', 'Local (2)', 'New Tab', 'New Predefined Session', 'Options', 'Hide'],
      'a renamed session keeps its name; the Code OSS terminal buttons give way');
    // The tabs follow the title; Options and Hide stay at the right end (1291 and 1317 in the original's 1302 px header).
    assert.deepEqual(await page.evaluate(() => ['.rb-terminal-tabs', '.rb-tool-header-options', '.rb-tool-header-hide']
      .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().right))).then(([tabs, options, hide]) =>
      [tabs < 600, options > 1300, hide > 1330]), [true, true, true]);
    const tab = name => page.getByRole('tab', { name, exact: true });
    const closeShown = name => tab(name).locator('.rb-terminal-tab-close').evaluate(element => getComputedStyle(element).visibility);
    assert.equal(await closeShown('Local'), 'visible', 'the selected tab shows its close button');
    assert.equal(await closeShown('Build'), 'hidden');
    await tab('Build').click({ position: { x: 10, y: 10 } });
    assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['activate 1', 'workbench.action.terminal.focus']);
    assert.deepEqual(await header(), ['Terminal', 'Local', '*Build', 'Local (2)', 'New Tab', 'New Predefined Session', 'Options', 'Hide']);
    await tab('Local (2)').hover();
    await tab('Local (2)').locator('.rb-terminal-tab-close').click();
    assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['dispose 2', 'dispose 2'], 'a split closes with its tab');
    await page.getByRole('button', { name: 'New Tab' }).click();
    await page.getByRole('button', { name: 'New Predefined Session' }).click();
    assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['workbench.action.terminal.new', 'menu New Predefined Session']);
    assert.deepEqual(await page.evaluate(() => window.menuItems.map(item => item.label)), ['PowerShell', 'Command Prompt', '-', 'Settings']);
    await page.evaluate(() => window.menuItems[1].run());
    assert.deepEqual(await page.evaluate(() => window.called.splice(0)),
      ['workbench.action.terminal.newWithProfile {"profileName":"Command Prompt","location":"view"}']);
    assert.deepEqual(await header(), ['Terminal', 'Local', 'Build', 'Local (2)', '*Command Prompt', 'New Tab', 'New Predefined Session',
      'Options', 'Hide'], 'a session from the list is named after its shell');
    await page.evaluate(() => window.menuItems.at(-1).run());
    assert.deepEqual(await page.evaluate(() => window.called.splice(0)), ['rocketbrain.desktop.settingsDialog {"page":"tools-terminal"}']);
    await page.evaluate(() => { window.groups.groups.splice(1, 1); window.groups.activeGroupIndex = 0; window.groups.onDidChangeGroups.fire(); });
    assert.deepEqual((await header()).slice(0, 4), ['Terminal', '*Local', 'Local (2)', 'Command Prompt']);
    await page.evaluate(() => window.rb.updateTerminalHeader(window.options, undefined, window.actions));
    assert.deepEqual(await header(), ['Terminal', 'powershellSplit Terminal', 'Options', 'Hide'], 'another tool window keeps its own buttons');
    assert.equal(await page.evaluate(() => document.querySelector('.part').classList.contains('rb-terminal-header')), false);
  });
