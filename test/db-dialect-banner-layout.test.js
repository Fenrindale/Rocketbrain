'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const runtime = require('./helpers/browser-runtime').browserRuntime();
const dir = path.join(__dirname, '..', 'desktop', 'workbench');

async function editor(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1320, height: 700 } });
  tab.setDefaultTimeout(4200);
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const js = buildSync({ stdin: { contents: `export * from './rocketbrainSqlConsoleToolbar'; export * from './rocketbrainEditorBanner';`,
    resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(dir, 'rocketbrainWorkbench.css'), 'utf8')}
    .part.editor{display:flex}.editor-group-container{width:620px;overflow:hidden}.title{overflow:hidden}
    .breadcrumbs-below-tabs{height:28px;display:flex;overflow:hidden}.editor-container{height:420px;overflow:hidden}</style>
    <div class="monaco-workbench rb-workbench"><div class="part editor">${[0, 1].map(i => `
    <div class="editor-group-container${i ? '' : ' active'}"><div class="title"><div style="height:36px">tab</div>
    <div class="breadcrumbs-below-tabs"><div class="breadcrumbs-control">crumbs</div></div></div>
    <div class="editor-container"><div class="monaco-editor" style="height:420px">select 1;</div></div></div>`).join('')}</div></div>`);
  await tab.addScriptTag({ content: js });
  await tab.evaluate(() => {
    const root = document.querySelector('.rb-workbench');
    const groups = [...root.querySelectorAll('.editor-group-container')];
    const editors = groups.map(group => {
      const el = group.querySelector('.editor-container'), target = el.querySelector('.monaco-editor');
      return { getContainerDomNode: () => el, getLayoutInfo: () => target.getBoundingClientRect(),
        layout: size => { target.style.height = size.height + 'px'; } };
    });
    const path = i => `/d:/work/${i}.sql`;
    const context = { isWorkspaceTrusted: true, 'rocketbrain.db.sqlFileToolbar': { [path(0)]: 'Generic SQL', [path(1)]: 'Generic SQL' } };
    const host = { root, element(tag, name) { const el = document.createElement(tag); el.className = name; return el; } };
    const notices = [], calls = [];
    const show = (i, kind = 'dialect') => {
      const node = made.createEditorBanner(host, { ...made.sqlDialectBanner, state: kind }, (_, link) => {
        calls.push([i, link]); if (link === 1) hide(i);
      });
      notices[i] = node;
      editors[i].getContainerDomNode().prepend(node);
      made.setEditorInset(editors[i], 'top', made.editorBannerHeight);
    };
    const hide = i => { notices[i].remove(); made.setEditorInset(editors[i], 'top', 0); };
    const bar = made.createSqlConsoleToolbar({ root, window, editorPart: root.querySelector('.part.editor'), mode: () => 'database',
      context: key => context[key], activeResource() { const n = path(groups.findIndex(g => g.classList.contains('active'))); return { scheme: 'file', path: n, toString: () => 'file://' + n }; },
      onEditorChange: () => ({ dispose() {} }), globalExecute: () => undefined,
      execute: async (id, request) => { calls.push([id, request]); }, error: error => { throw error; } });
    const read = i => {
      const group = groups[i], rect = selector => {
        const n = group.querySelector(selector); if (!n) return null;
        const { y, height } = n.getBoundingClientRect(); return [y, height];
      };
      return { banner: rect('.rb-editor-banner'), toolbar: rect('.rb-sql-file-toolbar'), editor: rect('.monaco-editor'),
        bars: group.querySelectorAll('.rb-sql-file-toolbar').length, notices: group.querySelectorAll('.rb-editor-banner').length };
    };
    window.h = { bar, context, groups, calls, read, show, hide, notices };
  });
  return tab;
}

const stacked = { banner: [36, 28], toolbar: [64, 32], editor: [96, 388], bars: 1, notices: 1 };
const plain = { banner: null, toolbar: [36, 28], editor: [64, 420], bars: 1, notices: 0 };
const inactive = { banner: [64, 32], toolbar: null, editor: [96, 388], bars: 0, notices: 1 };

test('a late dialect banner precedes the SQL file toolbar and Cancel returns its space to the editor', { skip: runtime.skip }, async t => {
  const tab = await editor(t);
  assert.deepEqual(await tab.evaluate(() => { h.bar.refresh(); return h.read(0); }), plain);
  await tab.evaluate(() => h.show(0));
  assert.deepEqual(await tab.evaluate(() => h.read(0)), stacked);
  const link = name => tab.getByRole('button', { name, exact: true });
  await link('Change dialect to…').click(); await link('Options').click();
  const dialect = link('Generic SQL'), bounds = await dialect.boundingBox();
  await dialect.click();
  assert.deepEqual(await tab.evaluate(() => h.calls), [[0, 0], [0, -1], ['rocketbrain.db.sqlFileToolbar.dialect',
    { resource: 'file:///d:/work/0.sql', at: { x: Math.round(bounds.x), y: Math.round(bounds.y + bounds.height) } }]]);
  await link('Cancel').click();
  assert.deepEqual(await tab.evaluate(() => h.read(0)), plain);
  assert.deepEqual(await tab.evaluate(() => h.calls.at(-1)), [0, 1]);
});

test('a split editor keeps each notification and the live toolbar in the right group through refresh and disposal', { skip: runtime.skip }, async t => {
  const tab = await editor(t);
  const both = () => tab.evaluate(() => [h.read(0), h.read(1)]);
  await tab.evaluate(() => { h.show(0); h.show(1); h.bar.refresh(); });
  assert.deepEqual(await both(), [stacked, inactive]);
  await tab.evaluate(() => {
    h.groups[0].classList.remove('active'); h.groups[1].classList.add('active');
    for (let i = 0; i < 10; i++) h.bar.refresh();
  });
  assert.deepEqual(await both(), [inactive, stacked]);
  await tab.getByRole('toolbar', { name: 'SQL File' }).getByRole('button', { name: 'Execute Ctrl+Enter' }).click();
  assert.deepEqual(await tab.evaluate(() => h.calls), [['rocketbrain.db.sqlFileToolbar.execute', { resource: 'file:///d:/work/1.sql' }]]);
  await tab.evaluate(() => h.bar.dispose());
  assert.deepEqual(await both(), [inactive, inactive]);
});

test('replacing the title row, changing dialect and replacing the notice do not revive a detached banner', { skip: runtime.skip }, async t => {
  const tab = await editor(t);
  await tab.evaluate(() => { h.show(0); h.bar.refresh(); });
  await tab.evaluate(() => {
    const row = document.createElement('div'); row.className = 'breadcrumbs-below-tabs';
    h.groups[0].querySelector('.breadcrumbs-below-tabs').replaceWith(row);
  });
  assert.deepEqual(await tab.evaluate(() => h.read(0)), stacked);
  await tab.evaluate(() => { h.hide(0); h.context['rocketbrain.db.sqlFileToolbar']['/d:/work/0.sql'] = 'H2'; h.bar.refresh(); });
  assert.deepEqual(await tab.evaluate(() => h.read(0)), plain);
  assert.equal(await tab.getByRole('button', { name: 'H2', exact: true }).count(), 1);
  await tab.evaluate(() => { h.show(0, 'conflict'); h.bar.refresh(); });
  assert.deepEqual(await tab.evaluate(() => h.read(0)), { ...stacked, banner: [64, 32], toolbar: [36, 28] });
  await tab.evaluate(() => { h.hide(0); h.show(0); h.bar.refresh(); h.hide(0); h.show(0); });
  assert.deepEqual(await tab.evaluate(() => h.read(0)), stacked);
  assert.equal(await tab.evaluate(() => h.notices[0] === document.querySelector('.rb-editor-banner')), true);
});

test('a narrow group still takes clicks and a hidden editor cannot supply a stale notice', { skip: runtime.skip }, async t => {
  const tab = await editor(t);
  await tab.evaluate(() => {
    const group = h.groups[0], hidden = document.createElement('div');
    hidden.className = 'rb-editor-inset-top'; hidden.hidden = true;
    hidden.innerHTML = '<div class="rb-editor-banner" data-state="dialect">other tab</div>';
    group.prepend(hidden); group.style.width = '310px';
    h.show(0); h.bar.refresh();
  });
  assert.equal(await tab.evaluate(() => h.notices[0].parentElement.classList.contains('rb-sql-console-host')), true);
  const more = await tab.getByRole('button', { name: 'More', exact: true }).boundingBox();
  await tab.mouse.move(more.x + 8, more.y + 8);
  await tab.locator('.rb-sql-console-overflow').waitFor();
  await tab.keyboard.press('Escape');
  await tab.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.deepEqual(await tab.evaluate(() => h.calls), [[0, 1]]);
  assert.equal(await tab.evaluate(() => h.groups[0].querySelector('.rb-sql-console-host > .rb-sql-file-toolbar') !== null), true);
});

test('the bottom breadcrumb row and a file without a toolbar keep their own places', { skip: runtime.skip }, async t => {
  const tab = await editor(t);
  await tab.evaluate(() => {
    const group = h.groups[0], row = group.querySelector('.breadcrumbs-below-tabs');
    group.append(row); row.classList.add('rb-breadcrumbs-bottom');
    h.show(0); h.bar.refresh();
  });
  assert.equal(await tab.evaluate(() => h.notices[0].parentElement.classList.contains('rb-editor-inset-top')), true);
  assert.equal(await tab.evaluate(() => h.groups[0].querySelector('.rb-breadcrumbs-bottom > .rb-sql-file-toolbar') !== null), true);
  await tab.evaluate(() => { h.context['rocketbrain.db.sqlFileToolbar'] = {}; h.bar.refresh(); });
  assert.equal(await tab.evaluate(() => h.read(0).bars), 0);
  assert.equal(await tab.evaluate(() => h.notices[0].parentElement.classList.contains('rb-editor-inset-top')), true);
});
