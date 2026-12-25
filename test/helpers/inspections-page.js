'use strict';

// The Inspections page (desktop/workbench/rocketbrainInspectionsPage.ts) in a real browser, with the real extension module behind it.

const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { COMMANDS } = require('../../src/inspections/inspections-vscode');

const workbenchDir = path.join(__dirname, '..', '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainInspectionsPage'; export { inspectionOptionRows } from './rocketbrainInspectionOptions'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' },
  bundle: true, write: false, ...options }).outputFiles[0].text;

async function openInspectionsPage(page, host, { css = '', width = 595, height = 640 } = {}) {
  const failures = [], colors = '--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-textLink-foreground:#6b9bfa;--vscode-editor-background:#1e1f22;--vscode-editor-foreground:#bcbec4;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-input-background:#1e1f22;--vscode-dropdown-background:#2b2d30;--vscode-dropdown-foreground:#dfe1e5;--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#dfe1e5;--vscode-descriptionForeground:#868a91;--vscode-disabledForeground:#6f737a;--vscode-focusBorder:#3574f0';
  page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${colors}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${css}${styles}</style>
    <div class="monaco-workbench rb-workbench" style="height:${height + 40}px"><div class="rb-clone-backdrop rb-settings-backdrop" style="display:block;padding:0"><div class="rb-settings-dialog" style="display:flex;width:${width}px;height:${height}px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.exposeFunction('runCommand', async (command, args) => {
    const name = Object.entries(COMMANDS).find(([, id]) => id === command)[0];
    try { return { value: await host.run(name, ...args) }; } catch (error) { return { error: error.message }; }
  });
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(() => {
    window.opened = []; window.updates = 0;
    const root = document.querySelector('.monaco-workbench');
    window.inspections = made.createInspectionsPage({ element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } }, { content: document.querySelector('.rb-settings-content'), layer: () => root,
      run: async (command, ...args) => { const answer = await runCommand(command, JSON.parse(JSON.stringify(args))); if (answer.error) throw Error(answer.error); return answer.value; },
      menu: (point, label, entries) => { window.closeMenu?.(); window.closeMenu = made.showRecordedMenu(root, point, label, entries); }, open: name => opened.push(name), update: () => updates++ });
    inspections.render();
  });
  await page.locator('.rb-insp-tree').waitFor();
  const exact = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  const row = (name, level) => page.locator(`.rb-insp-row${level ? `[aria-level="${level}"]` : ''}`).filter({ has: page.locator('.rb-insp-name-text', { hasText: exact(name) }) }).first();
  const byId = id => page.locator(`.rb-insp-row[data-id$="\\a ${id}"]`);
  return { failures, row, byId, box: (name, level) => row(name, level).locator('input'), side: page.locator('.rb-insp-side'),
    rows: () => page.locator('.rb-insp-name-text').allTextContents(),
    search: text => page.getByLabel('Search inspections').fill(text),
    menuRows: () => page.locator('[role=menu] button').allTextContents(), choose: text => page.locator('[role=menu] button', { hasText: exact(text) }).first().click(),
    changed: () => page.evaluate(() => inspections.changed()), apply: () => page.evaluate(() => inspections.apply().then(() => { inspections.render(); return ''; }, error => error.message)) };
}

module.exports = { openInspectionsPage };
