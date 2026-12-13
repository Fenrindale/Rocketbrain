'use strict';

// The Settings page title row stays at the very top of the page area, before and after scrolling, and the Advanced
// Settings search row sits right under it. 0.239.0 left the title 18px low over the top of the page.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('the Settings page title row sticks at the top of the page area', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-body" style="height: 600px">
    <div class="rb-settings-content-pane"><div class="rb-settings-content">
      <h3 class="rb-settings-heading">Advanced Settings</h3>
      <div class="rb-advanced-settings-bar"><div class="rb-advanced-settings-search"><input class="rb-settings-input"></div></div>
      <div id="first" style="height: 2000px">first row</div>
    </div><div class="rb-settings-page-tools"><button class="rb-settings-page-tool">B</button></div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const measure = () => page.evaluate(() => {
    const top = selector => document.querySelector(selector).getBoundingClientRect().top;
    const heading = document.querySelector('.rb-settings-heading').getBoundingClientRect();
    return { content: top('.rb-settings-content'), heading: heading.top, headingBottom: heading.bottom,
      bar: top('.rb-advanced-settings-bar'), tools: top('.rb-settings-page-tools'), first: top('#first') };
  });
  const start = await measure();
  assert.equal(start.heading, start.content, 'the title row starts at the top of the page area');
  assert.ok(start.bar >= start.headingBottom - 0.5, 'nothing is covered by the title row');
  assert.ok(start.tools > start.heading && start.tools < start.headingBottom, 'the buttons sit in the title row');
  await page.evaluate(() => { document.querySelector('.rb-settings-content').scrollTop = 400; });
  const scrolled = await measure();
  assert.equal(scrolled.heading, scrolled.content, 'the title row stays at the top while the page scrolls');
  assert.ok(Math.abs(scrolled.bar - scrolled.headingBottom) <= 0.5, 'the search row stays right under the title row');
});

// orig-dg/settings-tree-group-expanded-0241.png: 25px rows across the tree, the arrow at 20px and the name at 34px from the
// tree's left edge for top rows, and 16px more for each level.
test('the Settings tree rows have the size and indents of the original tree', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const row = (label, depth, children) => `<button class="rb-settings-page${depth === 1 ? ' rb-settings-page-top' : ''}"
    style="padding-left: ${12 + (depth - 1) * 16}px"><span class="rb-settings-twisty${children ? ' codicon codicon-chevron-right' : ''}">${
    children ? '›' : ''}</span>${label}</button>`;
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-sidebar" style="width: 200px">
    <div class="rb-settings-tree">${row('Database', 1, true)}${row('Query Execution', 2, true)}${row('Keymap', 1, false)}</div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const rows = await page.evaluate(() => {
    const left = document.querySelector('.rb-settings-tree').getBoundingClientRect().left;
    return [...document.querySelectorAll('.rb-settings-page')].map(element => {
      const box = element.getBoundingClientRect(), twisty = element.firstElementChild.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(element.lastChild);
      return { height: box.height, rowLeft: box.left - left, width: box.width, twisty: twisty.left + twisty.width / 2 - left,
        text: range.getBoundingClientRect().left - left, weight: getComputedStyle(element).fontWeight };
    });
  });
  assert.deepEqual(rows.map(item => item.height), [25, 25, 25]);
  assert.deepEqual(rows.map(item => item.rowLeft), [0, 0, 0], 'the selection spans the whole tree');
  assert.deepEqual(rows.map(item => Math.round(item.twisty)), [20, 36, 20]);
  assert.deepEqual(rows.map(item => Math.round(item.text)), [34, 50, 34]);
  assert.deepEqual(rows.map(item => item.weight), ['600', '400', '600']);
});

// orig-dg/settings-sql-general-case-0242.png: under the tabs, the option table (276 of 584px) and the preview reach both edges of
// the page and fill it down to the buttons; option rows are 24px, names start 41px and values 161px from the table's edge.
test('Code Style > SQL > General lays out its table and preview like the original page', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-body" style="display: flex; height: 600px">
    <div class="rb-settings-content-pane" style="display: flex; width: 800px"><div class="rb-settings-content">
      <h3 class="rb-settings-heading">Editor › Code Style › SQL › General</h3>
      <div class="rb-sql-code-style">
        <div class="rb-sql-scheme-row"><span class="rb-sql-scheme-label">Scheme:</span><button class="rb-sql-scheme">Default</button></div>
        <div class="rb-sql-tab-row"><div class="rb-sql-tabs"><button class="rb-sql-tab rb-sql-tab-selected">Case</button>
          <button class="rb-sql-tab">Queries</button></div><button class="rb-sql-hidden-tabs"></button></div>
        <div class="rb-sql-tab-body"><div class="rb-sql-options">
          <div class="rb-sql-option-row rb-sql-option-group"><span class="rb-sql-option-twisty"></span><span class="rb-sql-option-name">Word Case</span></div>
          <div class="rb-sql-option-row"><span class="rb-sql-option-name">Keywords</span><select class="rb-sql-option-select"><option>Do not change</option></select></div>
          <div class="rb-sql-option-row"><span class="rb-sql-option-name">Identifiers</span><span class="rb-sql-option-value">Do not change</span></div>
        </div><div class="rb-sql-preview"><div>select 1;</div></div></div>
      </div>
    </div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const box = await page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const content = rect('.rb-settings-content'), body = rect('.rb-sql-tab-body'), table = rect('.rb-sql-options'),
      preview = rect('.rb-sql-preview');
    const rows = [...document.querySelectorAll('.rb-sql-option-row')].map(row => row.getBoundingClientRect().height);
    const second = document.querySelectorAll('.rb-sql-option-row')[2];
    const range = document.createRange(); range.selectNodeContents(second.firstElementChild);
    return { content: [content.left, content.right, content.bottom], body: [body.left, body.right, body.bottom],
      table: table.width / body.width, previewLeft: preview.left - table.right, rows,
      name: range.getBoundingClientRect().left - table.left, value: second.lastElementChild.getBoundingClientRect().left - table.left };
  });
  assert.deepEqual(box.body, box.content, 'the table and preview reach the edges and the bottom of the page');
  assert.ok(Math.abs(box.table - 0.47) < 0.01, `the table takes 47% of the width (${box.table})`);
  assert.ok(Math.abs(box.previewLeft) <= 0.5, 'the preview starts where the table ends');
  assert.deepEqual(box.rows, [24, 24, 24]);
  assert.equal(Math.round(box.name), 41);
  assert.equal(Math.round(box.value), 161);
});

test('Editor > Code Style and Other File Types place their rows where the original pages do', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const css = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  const header = `<div class="rb-sql-scheme-row"><span class="rb-sql-scheme-label">Scheme:</span><button class="rb-sql-scheme">Default</button></div>
    <div class="rb-sql-indents-warning"><span class="codicon codicon-warning"></span><span>Indents found in the file can take the place of these</span></div>`;
  // Offsets from the Scheme label and from the middle of the Scheme row, in orig-idea/settings-code-style-general-0243.json and
  // orig-dg/settings-code-style-other-0243.json.
  const measure = async body => {
    await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif"><div class="rb-settings-content">
      <h3 class="rb-settings-heading">Editor › Code Style</h3><div class="rb-code-style">${header}${body}</div></div></div>`);
    await page.addStyleTag({ content: css });
    return page.evaluate(() => {
      const base = document.querySelector('.rb-sql-scheme-label').getBoundingClientRect();
      const scheme = document.querySelector('.rb-sql-scheme').getBoundingClientRect();
      return Object.fromEntries([...document.querySelectorAll('[data-m]')].map(element => {
        const box = element.getBoundingClientRect();
        return [element.dataset.m, [Math.round(box.left - base.left), Math.round(box.top + box.height / 2 - scheme.top - scheme.height / 2)]];
      }));
    });
  };
  const general = await measure(`<div class="rb-code-style-tabs"><button class="rb-sql-tab rb-sql-tab-selected">General</button></div>
    <div class="rb-code-style-body rb-code-style-general">
      <div class="rb-code-style-row"><label class="rb-code-style-label">Line separator:</label><select class="rb-code-style-select" data-m="separator"></select></div>
      <div class="rb-code-style-hint" data-m="hint">Applied to new files</div>
      <div class="rb-code-style-row"><label class="rb-code-style-label">Hard wrap at:</label><input class="rb-settings-input rb-code-style-number" data-m="wrap">
        <span class="rb-code-style-unit" data-m="columns">columns</span></div>
      <div class="rb-code-style-row"><label class="rb-code-style-label">Visual guides:</label><input class="rb-settings-input rb-code-style-number" data-m="guides"></div>
      <div class="rb-code-style-hint">One column (80) or several, separated by commas (80, 120)</div>
      <label class="rb-code-style-check rb-code-style-section" data-m="detect"><input type="checkbox"><span>Detect</span></label></div>`);
  assert.deepEqual(general, { separator: [88, 134], hint: [88, 161], wrap: [88, 195], columns: [292, 195], guides: [88, 235],
    detect: [0, 298] });
  // Installed 0.243.0: "Line separator:" is 84.4px wide in Segoe UI and wrapped in its 84px column. The originals keep it on one line.
  const separatorLines = await page.evaluate(() => {
    const range = document.createRange(); range.selectNodeContents(document.querySelector('.rb-code-style-label'));
    return new Set([...range.getClientRects()].map(box => Math.round(box.top))).size;
  });
  assert.equal(separatorLines, 1);
  const other = await measure(`<div class="rb-code-style-other"><div class="rb-code-style-caption" data-m="caption">Text files and unsupported file types:</div>
    <label class="rb-code-style-check" data-m="tabs"><input type="checkbox"><span>Use tab character</span></label>
    <label class="rb-code-style-check rb-code-style-indent" data-m="smart"><input type="checkbox"><span>Smart tabs</span></label>
    <div class="rb-code-style-row"><label class="rb-code-style-label rb-code-style-short">Tab size:</label><input class="rb-settings-input rb-code-style-small" data-m="size"></div>
    <div class="rb-code-style-row"><label class="rb-code-style-label rb-code-style-short">Indent:</label><input class="rb-settings-input rb-code-style-small" data-m="indent"></div></div>`);
  assert.deepEqual(other, { caption: [14, 78], tabs: [14, 105], smart: [34, 134], size: [80, 167], indent: [80, 205] });
});

test('Tools > Actions on Save draws its table like the original', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  // orig-dg/settings-actions-on-save-hover-0244.png: table border at 258, header 88-111, row 113-142, check box at 267,
  // name at 295, links end at 713, the column line at 720 and Activated On at 728; the autosave link 5px under the table.
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif; --vscode-widget-border: #26282c">
    <div class="rb-settings-content" style="display: flex; flex-direction: column; width: 661px; height: 560px">
      <h3 class="rb-settings-heading">Tools › Actions on Save</h3><div class="rb-actions-on-save"><div class="rb-aos-table">
        <div class="rb-aos-header"><span class="rb-aos-column">Action</span><span class="rb-aos-column" data-m="column">Activated On</span></div>
        <div class="rb-aos-row" data-m="row"><div class="rb-aos-action"><div class="rb-aos-line">
          <label class="rb-aos-check" data-m="check"><input type="checkbox"><span class="rb-aos-name" data-m="name">Reformat code</span></label>
          <span class="rb-aos-links" data-m="links"><button class="rb-settings-link rb-aos-link rb-aos-list">All file types</button></span></div></div>
          <div class="rb-aos-activated" data-m="activated">Any save</div></div></div>
      <button class="rb-settings-link rb-aos-autosave" data-m="autosave">Configure autosave options…</button></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const box = await page.evaluate(() => {
    const table = document.querySelector('.rb-aos-table').getBoundingClientRect();
    const at = name => document.querySelector(`[data-m="${name}"]`).getBoundingClientRect();
    const header = document.querySelector('.rb-aos-header').getBoundingClientRect();
    return { header: Math.round(header.height), row: Math.round(at('row').height), check: Math.round(at('check').left - table.left),
      name: Math.round(at('name').left - table.left), links: Math.round(at('column').left - at('links').right),
      activated: Math.round(at('activated').left - at('column').left), autosave: Math.round(at('autosave').top - table.bottom),
      autosaveLeft: Math.round(at('autosave').left - table.left), column: Math.round(table.right - at('column').left) };
  });
  assert.deepEqual(box, { header: 25, row: 30, check: 9, name: 37, links: 7, activated: 0, autosave: 5, autosaveLeft: 1, column: 156 });
});

test('Editor > Font places its rows like the original', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  // orig-dg/settings-editor-font-typography-0245.png from the Font label at 253: list at 286, Line height label at 346 and its
  // box at 415; row centres 40 (Size), 82.5 (ligatures), 118.5 (note), 194.5 (Typography Settings), 230 (Main weight),
  // 270 (Bold weight), 297.5 (its note), 339 (Fallback font), 374 (its note), 409.5 (Character variants), 434.5 and 463.5.
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif">
    <div class="rb-settings-content" style="width: 794px; height: 640px"><h3 class="rb-settings-heading">Editor › Font</h3>
    <div class="rb-font"><div class="rb-font-form">
      <div class="rb-font-row rb-font-first"><label class="rb-font-label" data-m="font">Font:</label><select class="rb-clone-select rb-font-family" data-m="list"></select></div>
      <div class="rb-font-row"><label class="rb-font-label">Size:</label><input class="rb-settings-input rb-font-number" data-m="size">
        <label class="rb-font-label rb-font-height" data-m="heightLabel">Line height:</label><input class="rb-settings-input rb-font-number" data-m="height"></div>
      <label class="rb-code-style-check rb-font-ligatures" data-m="ligatures"><input type="checkbox"><span>Enable ligatures</span></label>
      <div class="rb-font-hint" data-m="note"><span>Also used by </span><button class="rb-settings-link">Reader mode</button></div>
      <button class="rb-font-typography" data-m="typography"><span class="codicon"></span><span>Typography Settings</span><span class="rb-font-typography-line"></span></button>
      <div class="rb-font-typography-body">
        <div class="rb-font-row"><label class="rb-font-label" data-m="mainLabel">Main weight:</label><select class="rb-clone-select rb-font-weight" data-m="main"></select></div>
        <div class="rb-font-row"><label class="rb-font-label">Bold weight:</label><select class="rb-clone-select rb-font-weight" data-m="bold"></select></div>
        <div class="rb-font-typography-hint" data-m="boldNote">The weight for bold text in color schemes</div>
        <div class="rb-font-row"><label class="rb-font-label">Fallback font:</label><select class="rb-clone-select rb-font-family" data-m="fallback"></select></div>
        <div class="rb-font-typography-hint rb-font-fallback-hint" data-m="fallbackNote">Used for symbols not supported by the main font</div>
        <div class="rb-font-variants"><div class="rb-font-variants-caption" data-m="variants">Character variants:</div>
          <label class="rb-code-style-check rb-font-variant" data-m="first"><input type="checkbox"><span>Stylistic Set 1</span></label>
          <label class="rb-code-style-check rb-font-variant" data-m="second"><input type="checkbox"><span>Stylistic Set 2</span></label></div>
      </div></div>
      <div class="rb-font-preview" data-m="preview"><div class="rb-font-sample"></div><div class="rb-font-preview-note">Type here to try the font</div></div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const box = await page.evaluate(() => {
    const at = name => document.querySelector(`[data-m="${name}"]`).getBoundingClientRect();
    const base = at('font'), list = at('list'), centre = name => { const b = at(name); return b.top + b.height / 2 - list.top - list.height / 2; };
    const left = name => Math.round(at(name).left - base.left);
    return { list: left('list'), heightLabel: left('heightLabel'), height: left('height'), ligatures: left('ligatures'),
      typography: left('typography'), mainLabel: left('mainLabel'), main: left('main'), boldNote: left('boldNote'),
      first: left('first'), rows: ['size', 'ligatures', 'note', 'typography', 'main', 'bold', 'boldNote', 'fallback', 'fallbackNote',
        'variants', 'first', 'second'].map(name => Math.round(centre(name))),
      previewTop: Math.round(at('preview').top - list.top), previewLeft: Math.round(at('preview').left - list.right) };
  });
  assert.deepEqual(box, { list: 33, heightLabel: 93, height: 162, ligatures: -4, typography: -3, mainLabel: 24, main: 102,
    boldNote: 102, first: 44, rows: [40, 83, 119, 195, 230, 270, 298, 339, 374, 410, 435, 464], previewTop: -8, previewLeft: 29 });
});

test('the Font form and preview, the SQL preview and the Settings tree and page have thin scroll bars without arrows', { skip: runtime.skip }, async t => {
  // Installed 0.245.0 showed a thick light bar beside the Font form and arrows on the preview bar; the originals draw thin dim
  // bars (orig-dg/settings-editor-font-typography-0245.png).
  // Playwright hides scroll bars in headless mode unless asked not to.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true,
    ignoreDefaultArgs: ['--hide-scrollbars'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const tall = '<div style="width: 900px; height: 900px"></div>';
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="--vscode-scrollbarSlider-background: rgba(121, 121, 121, .4)">
    <div class="rb-font-form" data-m="form" style="width: 200px; height: 200px">${tall}</div>
    <div class="rb-font-sample" data-m="sample" style="width: 200px; height: 200px">${tall}</div>
    <pre class="rb-sql-preview" data-m="sql" style="width: 200px; height: 200px; overflow: auto">${tall}</pre>
    <div class="rb-settings-dialog"><div class="rb-settings-tree" data-m="tree" style="width: 200px; height: 200px; overflow: scroll">${tall}</div>
      <div class="rb-settings-content" data-m="page" style="width: 200px; height: 200px; overflow: scroll">${tall}</div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const bars = await page.evaluate(() => ['form', 'sample', 'sql', 'tree', 'page'].map(name => {
    const element = document.querySelector(`[data-m="${name}"]`);
    return [element.offsetWidth - element.clientWidth - parseFloat(getComputedStyle(element).borderLeftWidth) -
      parseFloat(getComputedStyle(element).borderRightWidth), element.offsetHeight - element.clientHeight -
      parseFloat(getComputedStyle(element).borderTopWidth) - parseFloat(getComputedStyle(element).borderBottomWidth)];
  }));
  // Installed 0.248.0: the Settings tree and page bars were the thick light Chromium bars with arrows.
  assert.deepEqual(bars, [[8, 8], [8, 8], [8, 8], [8, 8], [8, 8]]);
});

test('Editor > General lines up its values and shows the chosen disabled radio button like the original', { skip: runtime.skip }, async t => {
  // Installed 0.246.0 (s94): the pattern box sat on the line under its check box, the Scroll Offset boxes and Caret Movement lists
  // stood after their own names, and both disabled radio buttons were the same grey circle. Original: orig-dg/settings-editor-general-0245.json.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const hidden = '<small class="rb-settings-field-description" hidden></small>';
  const number = (label, value) => `<label class="rb-settings-field rb-settings-punctuated" data-kind="number"><span class="rb-settings-field-name">${label}</span>` +
    `<input class="rb-settings-input" type="number" value="${value}" aria-label="${label}" style="width: 72px; min-width: 0" disabled>${hidden}</label>`;
  const select = (label, text) => `<label class="rb-settings-field rb-settings-punctuated" data-kind="select"><span class="rb-settings-field-name">${label}</span>` +
    `<select class="rb-clone-select" aria-label="${label}" style="width: 374px; min-width: 0" disabled><option>${text}</option></select>${hidden}</label>`;
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif; --vscode-disabledForeground: #8b8b8b">
    <div class="rb-settings-content" style="width: 735px">
      <h4 class="rb-settings-section-heading">Mouse Control</h4>
      <div class="rb-settings-field rb-settings-nested-field rb-settings-indented-field rb-settings-horizontal-radio" data-kind="radio">
        <span class="rb-settings-field-name rb-settings-bare-name">Change the font size in</span><select hidden disabled></select>${hidden}
        <div class="rb-settings-radio-group" role="radiogroup">
          <label class="rb-settings-radio"><input class="rb-settings-radio-input" type="radio" name="zoom" aria-label="Active editor" disabled><span>Active editor</span></label>
          <label class="rb-settings-radio"><input class="rb-settings-radio-input" type="radio" name="zoom" aria-label="All editors" checked disabled><span>All editors</span></label>
        </div></div>
      <h4 class="rb-settings-section-heading">Soft Wraps</h4>
      <div class="rb-settings-line">
        <label class="rb-settings-field rb-settings-punctuated" data-kind="checkbox"><span class="rb-settings-field-name">Soft-wrap these files:</span>
          <input class="rb-settings-input" type="checkbox" aria-label="Soft-wrap these files:" checked disabled>${hidden}</label>
        <label class="rb-settings-field" data-kind="text" style="margin-left: -10px"><span class="rb-settings-field-name rb-settings-bare-name">Soft-wrap file patterns</span>
          <input class="rb-settings-input" type="text" value="*.md; *.txt; *.rst; *.adoc" aria-label="Soft-wrap file patterns" style="width: 402px; min-width: 0" disabled>
          <small class="rb-settings-field-description" data-m="note">* and ? match any text and one character; put ; between patterns</small></label></div>
      <h4 class="rb-settings-section-heading">Scroll Offset</h4>
      <div class="rb-settings-aligned">${number('Vertical scroll offset:', 1)}${number('Vertical scroll jump:', 0)}${number('Horizontal scroll offset:', 3)}${number('Horizontal scroll jump:', 0)}</div>
      <h4 class="rb-settings-section-heading">Caret Movement</h4>
      <div class="rb-settings-aligned">${select('When moving by words:', 'Jump to the current word boundaries (DataGrip default)')}${select('Upon line break:', 'Jump to the next/previous line boundaries (DataGrip default)')}</div>
    </div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const layout = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const control = label => box(`[aria-label="${label}"]`);
    const wrap = document.querySelector('[aria-label="Soft-wrap these files:"]').closest('.rb-settings-field');
    const name = wrap.querySelector('.rb-settings-field-name').getBoundingClientRect(), patterns = control('Soft-wrap file patterns');
    const range = document.createRange(); range.selectNodeContents(document.querySelector('[data-m="note"]'));
    const note = range.getClientRects()[0];
    const column = labels => labels.map(label => [Math.round(control(label).left), Math.round(control(label).width)]);
    const radio = label => getComputedStyle(document.querySelector(`[aria-label="${label}"]`)).backgroundImage.startsWith('radial-gradient');
    return {
      // The box starts 6 px after the check box name, on its line, and the name sits at the height of the text in the box.
      patterns: [Math.round(patterns.left - name.right), Math.round(patterns.width), Math.abs(name.top + name.height / 2 - (patterns.top + patterns.height / 2)) <= 4],
      note: [Math.round(note.left - patterns.left), note.top >= patterns.bottom],
      scroll: new Set(column(['Vertical scroll offset:', 'Vertical scroll jump:', 'Horizontal scroll offset:', 'Horizontal scroll jump:']).map(String)).size,
      scrollWidth: Math.round(control('Horizontal scroll jump:').width),
      scrollGap: Math.round(control('Horizontal scroll offset:').left - [...document.querySelectorAll('.rb-settings-aligned .rb-settings-field-name')]
        .find(element => element.textContent === 'Horizontal scroll offset:').getBoundingClientRect().right),
      caret: new Set(column(['When moving by words:', 'Upon line break:']).map(String)).size,
      caretWidth: Math.round(control('Upon line break:').width),
      radios: [radio('Active editor'), radio('All editors')],
    };
  });
  assert.deepEqual(layout, { patterns: [6, 402, true], note: [3, true], scroll: 1, scrollWidth: 72, scrollGap: 6, caret: 1, caretWidth: 374,
    radios: [false, true] });
});

test('the project mark sits at the right end of its tree row and after the page title', { skip: runtime.skip }, async t => {
  // orig-dg/settings-tree-fresh-0-0248.png: the mark ends about 9 px before the tree's right edge; orig-dg/settings-file-encodings-0248.png:
  // it starts about 14 px after the title.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif; display: flex">
    <div class="rb-settings-tree" style="width: 280px; box-sizing: border-box">
      <button class="rb-settings-page" style="padding-left: 28px"><span class="rb-settings-twisty"></span>Inlay Hints<span class="rb-settings-project-mark codicon codicon-window" data-m="row"></span></button>
      <button class="rb-settings-page" style="padding-left: 28px"><span class="rb-settings-twisty"></span>Font</button></div>
    <div class="rb-settings-content-pane"><div class="rb-settings-content"><h3 class="rb-settings-heading"><span data-m="title">Version Control</span><span class="rb-settings-project-mark codicon codicon-window" data-m="heading"></span></h3></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const layout = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const row = document.querySelector('.rb-settings-page').getBoundingClientRect(), mark = box('[data-m="row"]');
    return { rowEnd: Math.round(row.right - mark.right), sameRow: mark.top >= row.top && mark.bottom <= row.bottom,
      afterTitle: Math.round(box('[data-m="heading"]').left - box('[data-m="title"]').right) };
  });
  assert.deepEqual(layout, { rowEnd: 8, sameRow: true, afterTitle: 14 });
});

test('number fields show three digits in 50 px like the original text fields, and lists have the combo box arrow', { skip: runtime.skip }, async t => {
  // Installed 0.247.0: Autoreparse delay showed "30(" in its 50 px field, and lists had no arrow
  // (orig-dg/settings-code-editing-0247.png). Levels to highlight is a spinner in the original and keeps its buttons.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif"><div class="rb-settings-dialog">
    <label class="rb-settings-field" data-kind="number"><span>Autoreparse delay:</span><input class="rb-settings-input" type="number" value="300" disabled style="width: 50px; min-width: 0"><span class="rb-settings-suffix">milliseconds</span></label>
    <label class="rb-settings-field" data-kind="number"><span>Tooltip delay:</span><input class="rb-settings-input" type="number" value="500" style="width: 50px; min-width: 0"></label>
    <label class="rb-settings-field" data-kind="number"><span>Levels to highlight</span><input class="rb-settings-input rb-settings-spinner" type="number" value="300" style="width: 50px; min-width: 0"></label>
    <label class="rb-settings-field" data-kind="select"><span>The 'Next Error' action goes through:</span><select class="rb-settings-input" disabled style="width: 258px; min-width: 0"><option>The problems with the highest priority</option></select></label>
  </div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const layout = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll('input')];
    const select = getComputedStyle(document.querySelector('select'));
    // A spinner of the same width keeps room for its buttons, so 300 does not fit there.
    return { fits: inputs.map(input => input.scrollWidth <= input.clientWidth),
      arrow: [select.backgroundImage.startsWith('url("data:image/svg+xml'), select.paddingRight, select.backgroundPositionX] };
  });
  assert.deepEqual(layout.fits, [true, true, false]);
  assert.deepEqual(layout.arrow, [true, '28px', 'calc(100% - 8px)']);
});

test('check box rows and radio buttons follow each other 29 px apart like the original rows', { skip: runtime.skip }, async t => {
  // orig-dg/settings-code-editing-0247.json: Matched brace, Current scope and Usages of element at caret 29 px apart, and the two
  // refactoring choices 29 px apart; the 0.247.0 rows were 37 px and 22 px apart.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const box = name => `<label class="rb-settings-field" data-kind="checkbox"><span class="rb-settings-field-name">${name}</span><input class="rb-settings-input" type="checkbox"><small class="rb-settings-field-description" hidden></small></label>`;
  const radio = name => `<label class="rb-settings-radio"><input class="rb-settings-radio-input" type="radio" name="r"><span>${name}</span></label><div class="rb-settings-radio-slot"></div>`;
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px 'Segoe UI', sans-serif"><div class="rb-settings-dialog"><div class="rb-settings-content">
    <h4 class="rb-settings-section-heading">Highlight on Caret Movement</h4>${box('Matched brace')}${box('Current scope')}${box('Usages of element at caret')}
    <h4 class="rb-settings-section-heading">Refactorings</h4>
    <label class="rb-settings-field" data-kind="radio"><span class="rb-settings-field-name">Specify refactoring options:</span><select class="rb-settings-input" hidden></select>
      <div class="rb-settings-radio-group" role="radiogroup">${radio('In the editor')}${radio('In modal dialogs')}</div></label></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const layout = await page.evaluate(() => {
    const tops = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect().top);
    const apart = values => values.slice(1).map((value, index) => Math.round(value - values[index]));
    return { boxes: apart(tops('.rb-settings-field[data-kind="checkbox"]')), radios: apart(tops('.rb-settings-radio')) };
  });
  assert.deepEqual(layout, { boxes: [29, 29], radios: [29] });
});

test('a Settings page puts its title, groups and rows where the original Editor > Code Editing page does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-code-editing-0247.json, measured from the top of the page area (y 40 there): the title and the buttons in
  // a 34 px band, the first group 11 px under it, check boxes and radio buttons 29 px apart, value rows 40 px apart, 28 px before
  // each next group, and 12 px after the radio buttons. Centers for rows, tops for groups.
  const original = { title: 17, tools: 18, groups: [45, 181, 259, 457], boxes: [82.5, 111.5, 140.5, 218.5, 387.5, 416.5],
    radios: [321.5, 350.5], fields: [500, 540, 580] };
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const box = name => `<label class="rb-settings-field" data-kind="checkbox"><span class="rb-settings-field-name">${name}</span><input class="rb-settings-input" type="checkbox"><small class="rb-settings-field-description" hidden></small></label>`;
  const field = (name, kind, control) => `<label class="rb-settings-field" data-kind="${kind}"><span class="rb-settings-field-name">${name}</span>${control}<small class="rb-settings-field-description" hidden></small></label>`;
  const number = value => `<input class="rb-settings-input" type="number" value="${value}" style="width: 50px; min-width: 0">`;
  const radio = name => `<label class="rb-settings-radio"><input class="rb-settings-radio-input" type="radio" name="r"><span>${name}</span></label><div class="rb-settings-radio-slot"></div>`;
  const group = name => `<h4 class="rb-settings-section-heading">${name}</h4>`;
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif; display: flex; height: 860px">
    <div class="rb-settings-content-pane"><div class="rb-settings-content"><h3 class="rb-settings-heading">Editor › Code Editing</h3>
      ${group('Highlight on Caret Movement')}${box('Matched brace')}${box('Current scope')}${box('Usages of element at caret')}
      ${group('Quick Documentation')}${box('Show quick documentation on hover')}
      ${group('Refactorings')}<label class="rb-settings-field" data-kind="radio"><span class="rb-settings-field-name">Specify refactoring options:</span>
        <select class="rb-settings-input" hidden></select><div class="rb-settings-radio-group" role="radiogroup">${radio('In the editor')}${radio('In modal dialogs')}</div>
        <small class="rb-settings-field-description" hidden></small></label>
      ${box('Preselect current symbol name for Rename refactoring')}${box('Show inline dialog for local variables')}
      ${group('Error Highlighting')}${field('Error stripe mark min height:', 'number', number(2))}${field('Autoreparse delay:', 'number', number(300))}
      ${field("The 'Next Error' action goes through:", 'select', '<select class="rb-clone-select" style="width: 258px; min-width: 0"><option>All problems</option></select>')}
    </div><div class="rb-settings-page-tools"><button class="rb-settings-page-tool codicon codicon-arrow-left" style="width: 26px; height: 24px"></button></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const ours = await page.evaluate(() => {
    const top = document.querySelector('.rb-settings-content-pane').getBoundingClientRect().top;
    const middle = element => { const box = element.getBoundingClientRect(); return box.top + box.height / 2 - top; };
    const range = document.createRange(); range.selectNodeContents(document.querySelector('.rb-settings-heading'));
    const all = selector => [...document.querySelectorAll(selector)];
    return { title: middle(range), tools: middle(document.querySelector('.rb-settings-page-tools')),
      groups: all('.rb-settings-section-heading').map(element => element.getBoundingClientRect().top - top),
      boxes: all('.rb-settings-field[data-kind="checkbox"] > input').map(middle), radios: all('.rb-settings-radio-input').map(middle),
      fields: all('.rb-settings-field:is([data-kind="number"], [data-kind="select"]) > :is(.rb-settings-input, .rb-clone-select):not([hidden])').map(middle) };
  });
  const off = Object.fromEntries(Object.entries(original).map(([key, value]) => [key, [value].flat().map((at, index) =>
    Math.abs([ours[key]].flat()[index] - at) <= 2.5 ? 'ok' : `${[ours[key]].flat()[index]?.toFixed(1)} for ${at}`)]));
  assert.deepEqual(off, Object.fromEntries(Object.entries(original).map(([key, value]) => [key, [value].flat().map(() => 'ok')])));
});
