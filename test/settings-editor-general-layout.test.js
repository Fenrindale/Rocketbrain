'use strict';

// Editor > General > Auto Import, Code Completion > Popup and Inline, Breadcrumbs, Code Folding and Sticky Lines, place their rows where the originals do. The page is rendered by the Settings dialog in the
// test workbench, written out as HTML and laid out in Chromium with the workbench styles. Installed 0.251.0 (s100) had captions
// 3.5 px too tall, explanations in 17 px lines without the originals' 2 px and 10 px around them, and the Inline groups up to
// 36 px off.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { registerLiveTemplates } = require('../src/live-templates');

const runtime = browserRuntime();
const css = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
// The test DOM keeps classes added through classList apart from className; every class the styles name is looked up.
const styled = [...new Set(css.match(/rb-[a-z0-9-]+/g))];
const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kebab = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
const html = element => {
  const classes = new Set(element.className.split(/\s+/).filter(Boolean));
  for (const name of styled) if (element.classList.contains(name)) classes.add(name);
  const attributes = [...element.attributes].map(([name, value]) => `${name}="${escape(value)}"`);
  if (classes.size) attributes.push(`class="${[...classes].join(' ')}"`);
  for (const [name, value] of Object.entries(element.dataset)) attributes.push(`data-${kebab(name)}="${escape(value)}"`);
  const style = Object.entries(element.style).filter(([, value]) => typeof value === 'string' && value)
    .map(([name, value]) => `${kebab(name)}: ${value}`).join('; ');
  if (style) attributes.push(`style="${escape(style)}"`);
  for (const name of ['hidden', 'checked', 'disabled']) if (element[name]) attributes.push(name);
  if (element.type && element.tag !== 'button') attributes.push(`type="${escape(element.type)}"`);
  if (element.tag === 'input' && element.value) attributes.push(`value="${escape(element.value)}"`);
  if (!element.tag) return '';
  // Text set before children were added stays in front of them, as in a page title that ends with the project mark (the first
  // installed 0.263.0 drew Tools > Terminal 20 px lower than this test did while the title was empty here).
  const inner = escape(element.textContent ?? '') + element.children.map(html).join('');
  return `<${element.tag} ${attributes.join(' ')}>${inner}</${element.tag}>`;
};

const render = async (mode, page, prepare) => {
  // The editor settings behind the rows that have Rocketbrain behavior, with their Code OSS defaults.
  const defaults = new Map([...[require('../package.json').contributes.configuration].flat().flatMap(section => Object.entries(section.properties ?? {}))
      .filter(([key]) => key.startsWith('rocketbrain.')).map(([key, item]) => [key, item.default]),
    ['editor.quickSuggestions', { other: 'on', comments: 'off', strings: 'off' }],
    ['editor.acceptSuggestionOnCommitCharacter', false], ['editor.parameterHints.enabled', true],
    ['javascript.suggest.includeAutomaticOptionalChainCompletions', true], ['javascript.suggest.classMemberSnippets.enabled', true],
    ['editor.stickyScroll.enabled', true], ['editor.stickyScroll.maxLineCount', 5], ['breadcrumbs.enabled', true],
    ['rocketbrain.editor.breadcrumbsPlacement', 'bottom'], ['rocketbrain.editor.breadcrumbs', false],
    ['editor.showFoldingControls', 'mouseover'], ['editor.foldingImportsByDefault', true],
    ['javascript.suggest.autoImports', true], ['typescript.suggest.autoImports', true], ['rocketbrain.java.autoImport.tooltipClasses', true],
    // The shipped static members, more than the list shows at once (the first installed 0.255.0 grew the list to fit them).
    ['rocketbrain.java.staticImport.favorites', [require('../package.json').contributes.configuration].flat()
      .find(section => section.properties?.['rocketbrain.java.staticImport.favorites']).properties['rocketbrain.java.staticImport.favorites'].default],
    // The lists of Console hold more than they show at once, too.
    ...['consoleFoldLines', 'consoleFoldExceptions', 'outputConsoleFoldLines', 'outputConsoleFoldExceptions'].map(key => [`rocketbrain.editor.${key}`, Array.from({ length: 40 }, (_, index) => `at shop.garden${index}.`)]),
    ['rocketbrain.editor.consoleFoldStackTraces', true], ['rocketbrain.editor.consoleStackTraceLines', 8], ['rocketbrain.editor.consoleHistorySize', 300],
    ['rocketbrain.editor.consoleOverrideBuffer', false], ['rocketbrain.editor.consoleBufferSize', 1024], ['rocketbrain.editor.consoleEncoding', 'system'],
    ['rocketbrain.editor.consoleSoftWraps', false], ['rocketbrain.editor.gutterIcons', true], ['rocketbrain.editor.gutterRunLineMarker', true],
    ['rocketbrain.java.postfixCompletion', true], ['rocketbrain.java.postfixDisabled', []],
    ['rocketbrain.database.console.defaultFileName', 'console'], ['rocketbrain.database.console.tabTemplate', '$NAME$ [$DATASOURCE$]'],
    ['rocketbrain.database.console.tabTemplateForQueryFiles', true], ['rocketbrain.liveTemplates', {}],
    ['files.exclude', { '**/.git': true, '**/.svn': true, '**/.hg': true, '**/.DS_Store': true, '**/Thumbs.db': true }],
    ['terminal.integrated.cwd', undefined], ['terminal.integrated.fontFamily', ''], ['accessibility.signals.terminalBell', { sound: 'on', announcement: 'auto' }],
    ['terminal.integrated.fontSize', 14], ['terminal.integrated.lineHeight', 1],
    ['terminal.integrated.defaultProfile.windows', null], ['rocketbrain.terminal.defaultTabName', 'Local'], ['terminal.integrated.minimumContrastRatio', 4.5],
    ['terminal.integrated.copyOnSelection', false], ['terminal.integrated.middleClickBehavior', 'default'],
    ['terminal.integrated.sendKeybindingsToShell', false], ['terminal.integrated.shellIntegration.enabled', true], ['terminal.integrated.cursorStyle', 'block'],
    ['http.proxySupport', 'override'], ['http.proxy', ''], ['http.noProxy', []], ['scm.diffDecorations', 'all'], ['rocketbrain.vcs.confirm.created', 'ask'],
    ['rocketbrain.vcs.shelf.removeApplied', false], ['workbench.colorCustomizations', {}],
    ['git.inputValidation', false], ['git.inputValidationLength', 72], ['git.inputValidationSubjectLength', null],
    ['rocketbrain.vcs.issueNavigation', []], ['rocketbrain.database.dataEditor.customFont', false],
    ['rocketbrain.database.dataEditor.fontFamily', ''], ['rocketbrain.database.dataEditor.fontSize', 13], ['rocketbrain.database.dataEditor.lineHeight', 1.2],
    ['rocketbrain.database.dataEditor.alternateRowColors', false], ['rocketbrain.database.dataEditor.booleanDisplay', 'text'],
    ['emmet.triggerExpansionOnTab', true], ['emmet.excludeLanguages', ['markdown']], ['emmet.preferences', {}], ['emmet.syntaxProfiles', {}],
    ['rocketbrain.database.todoMultiline', true],
    // The rows of Code Folding the extension reads when a Java file opens.
    ...Object.entries(require('../src/java/default-folds').DEFAULT_FOLDS).filter(([kind]) => kind !== 'imports').map(([kind, value]) => [`rocketbrain.editor.folding.${kind}`, value])]);
  const configurationService = { keys: () => ({ default: [...defaults.keys()] }), inspect: key => ({ defaultValue: defaults.get(key) }), getValue: key => defaults.get(key),
    async updateValue() {} };
  // Editor > File Types asks the extension which ways of opening files it has.
  const liveTemplates = registerLiveTemplates(fakeVscode(fakeDocument('')).vscode);
  const externalCommands = { 'rocketbrain.project.fileTypesState': () => ({ entries: [], languages: ['java', 'plaintext', 'sql'] }),
    'rocketbrain.liveTemplates.describe': request => liveTemplates.commands.describe(request) };
  // Appearance & Behavior > Trusted Locations lists the folders workspace trust trusts; two, as the recordings have two.
  const trustService = { getTrustedUris: () => ['D:\\Projects\\shop', 'D:\\Projects\\billing'].map(fsPath => ({ scheme: 'file', fsPath })),
    async setTrustedUris() {}, async setUrisTrust() {}, async getUriTrustInfo(uri) { return { uri, trusted: false }; } };
  // Editor > TextMate Bundles lists the built-in extensions that bring grammars; a few, enough to fill the first rows.
  const extensions = ['bat', 'cpp', 'css', 'go', 'java', 'python', 'sql', 'yaml'].map(folder => ({ identifier: { value: `vscode.${folder}` }, isBuiltin: true,
    extensionLocation: { path: `/app/extensions/${folder}` }, contributes: { grammars: [{}] } }));
  // Editor > Language Injections lists the grammars that inject one language into another.
  extensions.push({ identifier: { value: 'vscode.markdown-math' }, isBuiltin: true, extensionLocation: { path: '/app/extensions/markdown-math' },
    contributes: { grammars: [{ scopeName: 'markdown.math.block', injectTo: ['text.html.markdown'], embeddedLanguages: { 'meta.embedded.math.markdown': 'latex' } }] } },
  { identifier: { value: 'vscode.markdown-basics' }, isBuiltin: true, extensionLocation: { path: '/app/extensions/markdown-basics' },
    contributes: { grammars: [{ scopeName: 'text.html.markdown', language: 'markdown' }] } });
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, externalCommands, trustService, extensions });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setImmediate(resolve));
  await prepare?.(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  return html(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
};

// Centers from the top of the page area: check boxes and radio buttons by their box, the rest by their text line.
const measure = page => page.evaluate(() => {
  const content = document.querySelector('.rb-settings-content');
  const top = content.getBoundingClientRect().top;
  const middle = element => { const box = element.getBoundingClientRect(); return Math.round((box.top + box.height / 2 - top) * 10) / 10; };
  const text = element => { if (!element) return NaN; const range = document.createRange(); range.selectNodeContents(element); return middle(range); };
  const rows = {};
  rows.note = text(content.querySelector('.rb-settings-note'));
  for (const element of content.querySelectorAll('.rb-settings-section-heading')) rows[`## ${element.textContent}`] = text(element);
  for (const row of content.querySelectorAll('.rb-settings-field')) {
    const name = row.querySelector(':scope > .rb-settings-field-name')?.textContent || row.querySelector(':scope > .rb-settings-link')?.textContent;
    if (row.dataset.kind === 'checkbox') {
      const box = row.querySelector(':scope > input');
      rows[name] = middle(box);
      rows[`x ${name}`] = Math.round((box.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    }
    else if (row.dataset.kind === 'radio') row.querySelectorAll('.rb-settings-radio').forEach(radio => { rows[radio.textContent] = middle(radio.querySelector('input')); });
    else if (name) rows[name] = text(row.querySelector(':scope > :is(.rb-settings-field-name, .rb-settings-link)'));
  }
  // Check lists (Gutter Icons): group titles as '# title', rows by their name, with the box and the name's left edge.
  for (const element of content.querySelectorAll('.rb-settings-check-group')) rows[`# ${element.textContent}`] = middle(element);
  for (const element of content.querySelectorAll('.rb-settings-check-row')) {
    const name = element.querySelector('.rb-settings-check-name'), left = content.getBoundingClientRect().left;
    rows[name.textContent] = middle(element);
    rows[`x ${name.textContent}`] = Math.round((element.querySelector('input').getBoundingClientRect().left - left) * 10) / 10;
    rows[`name x ${name.textContent}`] = Math.round((name.getBoundingClientRect().left - left) * 10) / 10;
  }
  // Query Files and Consoles: text fields by their middle and edges, the Reset links, the variable buttons and the preview.
  for (const input of content.querySelectorAll('.rb-settings-reset-field > input')) {
    const name = input.parentElement.querySelector(':scope > .rb-settings-field-name').textContent;
    const left = content.getBoundingClientRect().left;
    rows[`field ${name}`] = middle(input);
    rows[`x field ${name}`] = Math.round((input.getBoundingClientRect().left - left) * 10) / 10;
    rows[`x name ${name}`] = Math.round((input.parentElement.querySelector(':scope > .rb-settings-field-name').getBoundingClientRect().left - left) * 10) / 10;
    rows[`reset ${name}`] = middle(input.parentElement.querySelector('.rb-settings-reset'));
  }
  const variable = content.querySelector('.rb-settings-variable');
  if (variable) {
    rows.variables = middle(variable);
    rows['x variables'] = Math.round((variable.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
  }
  const preview = content.querySelector('.rb-settings-preview');
  if (preview) {
    rows['preview chip'] = middle(preview);
    rows['x preview chip'] = Math.round((preview.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
  }
  // Postfix Completion: the tree and the code beside it, by their edges, and the names over the code.
  const postfix = content.querySelector('.rb-postfix');
  if (postfix) {
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const left = content.getBoundingClientRect().left, x = element => Math.round((element.getBoundingClientRect().left - left) * 10) / 10;
    const tree = postfix.querySelector('.rb-postfix-templates'), details = postfix.querySelector('.rb-postfix-details');
    Object.assign(rows, { 'templates top': edge(postfix, 'top'), 'templates bottom': edge(postfix, 'bottom'), 'x templates': x(tree),
      gap: Math.round((details.getBoundingClientRect().left - tree.getBoundingClientRect().right) * 10) / 10,
      'first group': middle(postfix.querySelector('.rb-postfix-group')),
      'x first box': x(postfix.querySelector('.rb-postfix-group input')) - x(tree),
      'x first template box': x(postfix.querySelector('.rb-postfix-template input')) - x(tree),
      'description top': edge(postfix.querySelector('.rb-postfix-description'), 'top') });
    for (const pane of postfix.querySelectorAll('.rb-postfix-example')) {
      const name = pane.querySelector('.rb-postfix-example-name'), code = pane.querySelector('.rb-postfix-code');
      rows[name.textContent] = middle(name);
      rows[`${name.textContent} top`] = edge(code, 'top'); rows[`${name.textContent} bottom`] = edge(code, 'bottom');
    }
  }
  // Live Templates: the list and the part under the divider by their edges, the selected template's names, fields and options.
  const live = content.querySelector('.rb-live-templates');
  if (live) {
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const list = live.querySelector('.rb-live-templates-list'), box = list.getBoundingClientRect();
    const x = element => Math.round((element.getBoundingClientRect().left - box.left) * 10) / 10;
    const right = element => Math.round((box.right - element.getBoundingClientRect().left) * 10) / 10;
    const select = content.querySelector('.rb-settings-field[data-kind="select"]');
    Object.assign(rows, { 'combo By default expand with': middle(select.querySelector('select')),
      'x By default expand with': x(select.querySelector('.rb-settings-field-name')),
      'list top': edge(list, 'top'), 'list bottom': edge(list, 'bottom'), 'list right': Math.round((box.right - box.left) * 10) / 10,
      'first group': middle(live.querySelector('.rb-live-templates-group')) });
    const empty = live.querySelector('.rb-live-templates-empty');
    if (empty) rows.empty = text(empty);
    for (const label of live.querySelectorAll('.rb-live-templates-names > label')) {
      rows[label.textContent] = text(label); rows[`x ${label.textContent}`] = x(label);
      const input = label.nextElementSibling;
      rows[`field ${label.textContent}`] = middle(input); rows[`x field ${label.textContent}`] = x(input);
    }
    const editor = live.querySelector('.rb-live-templates-text');
    if (editor) {
      const name = live.querySelector('.rb-live-templates-text-name'), variables = live.querySelector('.rb-live-templates-variables');
      Object.assign(rows, { 'Template text:': text(name), 'x Template text:': x(name), 'text top': edge(editor, 'top'),
        'text bottom': edge(editor, 'bottom'), 'text right': right(editor) - 0, 'Edit Variables…': middle(variables),
        'right Edit Variables…': right(variables), Options: text(live.querySelector('.rb-live-templates-options-title > span')),
        'right Options': right(live.querySelector('.rb-live-templates-options')),
        'Expand with': middle(live.querySelector('.rb-live-templates-expand-with')),
        'right Expand with': right(live.querySelector('.rb-live-templates-expand-with')),
        'right name Expand with': right(live.querySelector('.rb-live-templates-expand > label')),
        Applicable: text(live.querySelector('.rb-live-templates-applies')), Change: text(live.querySelector('.rb-live-templates-change')) });
      for (const option of live.querySelectorAll('.rb-live-templates-option')) rows[option.textContent] = middle(option.querySelector('input'));
    }
  }
  // File Types: the tabs by their text, each list by its edges and first row, the captions, the button and the comment.
  const types = content.querySelector('.rb-file-types-page');
  if (types) {
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const { left, right } = types.getBoundingClientRect();
    const x = (element, side = 'left') => Math.round((element.getBoundingClientRect()[side] - left) * 10) / 10;
    for (const tab of types.querySelectorAll('.rb-file-types-tab')) { rows[tab.textContent] = text(tab); rows[`x ${tab.textContent}`] = x(tab) + 9; }
    for (const list of types.querySelectorAll('.rb-file-types-list')) {
      const name = list.getAttribute('aria-label'), tools = list.previousElementSibling;
      Object.assign(rows, { [`${name} tools`]: edge(tools, 'top'), [`${name} top`]: edge(list, 'top'), [`${name} bottom`]: edge(list, 'bottom'),
        [`${name} x`]: x(list), [`${name} right`]: x(list, 'right'), [`${name} inset`]: Math.round((right - list.getBoundingClientRect().right) * 10) / 10 });
      const first = list.querySelector('.rb-file-types-row');
      if (first) rows[`${name} first`] = middle(first);
    }
    for (const caption of types.querySelectorAll('.rb-file-types-caption')) rows[caption.textContent] = text(caption);
    const associate = types.querySelector('.rb-file-types-associate > button');
    if (associate) Object.assign(rows, { Associate: middle(associate), 'x Associate': x(associate) });
    const comment = types.querySelector('.rb-file-types-comment');
    if (comment) Object.assign(rows, { comment: text(comment), 'x comment': x(comment) });
  }
  // Commit: boxes by the box, captions, headings, links and the comment by their text, the inspection list by its edges and its
  // rows by their middle and text, the option controls by their middle; all with their left edge from the content edge.
  const commit = content.querySelector('.rb-commit-page');
  if (commit) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const textLeft = element => { const range = document.createRange(); range.selectNodeContents(element); return left(range); };
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    let previous = '';
    for (const item of [...commit.children, ...commit.querySelector('.rb-commit-options').children]) {
      if (item.matches('.rb-commit-check')) {
        const box = item.querySelector('input'); previous = item.textContent;
        rows[previous] = middle(box); rows[`x ${previous}`] = left(box);
      } else if (item.matches('.rb-commit-link')) {
        rows[`${previous} › ${item.textContent}`] = text(item); rows[`x ${previous} › ${item.textContent}`] = textLeft(item);
      } else if (item.matches('.rb-commit-heading')) {
        const name = item.firstElementChild; rows[`## ${name.textContent}`] = text(name); rows[`x ## ${name.textContent}`] = textLeft(name);
      } else if (item.matches('.rb-commit-list')) {
        Object.assign(rows, { 'list top': edge(item, 'top'), 'list bottom': edge(item, 'bottom'), 'x list': left(item),
          'width list': item.getBoundingClientRect().width });
        for (const row of item.querySelectorAll('.rb-commit-row')) {
          const name = row.querySelector('.rb-commit-row-name'); rows[name.textContent] = middle(row); rows[`x ${name.textContent}`] = textLeft(name);
          const box = row.querySelector('input'); rows[`box ${name.textContent}`] = left(box);
        }
      } else if (item.matches('.rb-commit-severity')) {
        Object.assign(rows, { Warning: middle(item), 'x Warning': left(item), 'width Warning': item.getBoundingClientRect().width });
      } else if (item.matches('input')) {
        Object.assign(rows, { 'field Right margin:': middle(item), 'x field Right margin:': left(item), 'width field Right margin:': item.getBoundingClientRect().width });
      } else if (item.matches('.rb-commit-line')) rows['commit line'] = edge(item, 'top');
      else if (!item.matches('.rb-commit-options')) { rows[item.textContent] = text(item); rows[`x ${item.textContent}`] = textLeft(item); }
    }
  }
  // Issue Navigation: the line above the frame by its text, the frame and the table by their edges, the tool buttons and the
  // column headers by their left edge, the header by its middle and the empty table's text by its line.
  const issues = content.querySelector('.rb-issue-page');
  if (issues) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const intro = issues.querySelector('.rb-issue-intro'), frame = issues.querySelector('.rb-issue-frame');
    const table = issues.querySelector('.rb-issue-table');
    Object.assign(rows, { intro: text(intro), 'x intro': left(intro), 'frame top': edge(frame, 'top'), 'frame bottom': edge(frame, 'bottom'),
      'x frame': left(frame), 'width frame': frame.getBoundingClientRect().width, header: middle(issues.querySelector('.rb-issue-header')),
      'table top': edge(table, 'top'), 'table bottom': edge(table, 'bottom'), empty: text(issues.querySelector('.rb-issue-empty')) });
    for (const tool of issues.querySelectorAll('.rb-issue-tool')) rows[`x ${tool.getAttribute('aria-label')}`] = left(tool);
    for (const column of issues.querySelectorAll('.rb-issue-column')) rows[`x ${column.textContent}`] = left(column);
  }
  // Database Explorer and Other: headings, comments and names by their text, boxes by the box, combos, fields and the rule table
  // by their middle or edges; all with their left edge from the content edge.
  const misc = content.querySelector('.rb-dbmisc-page');
  if (misc) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    let frames = 0;
    for (const element of misc.children) {
      const name = element.textContent;
      if (element.classList.contains('rb-dbmisc-heading')) { const label = element.firstElementChild; rows[`## ${label.textContent}`] = text(label); rows[`x ## ${label.textContent}`] = left(element); }
      else if (element.classList.contains('rb-dbmisc-box')) {
        const box = element.querySelector('input'), label = element.querySelector('.rb-dbmisc-label');
        // The x is the row's left, where the originals place the check box; the box itself is drawn 4 px inside, as they draw it.
        rows[label.textContent] = middle(box); rows[`x ${label.textContent}`] = left(element);
        if (Math.round(left(box) - left(element)) !== 4) rows[`inset ${label.textContent}`] = left(box) - left(element);
      } else if (element.classList.contains('rb-dbmisc-wrap')) { rows[name] = middle(element); rows[`x ${name}`] = left(element); }
      else if (element.classList.contains('rb-dbmisc-note')) {
        rows[name] = middle(element); rows[`x ${name}`] = left(element);
        // A note set to the right end (Language Injections' count) gives where its text ends; the installed 0.280.0 left it at the left.
        if (element.classList.contains('rb-dbmisc-end')) {
          const range = document.createRange(); range.selectNodeContents(element);
          rows[`end ${name}`] = Math.round((range.getBoundingClientRect().right - content.getBoundingClientRect().left) * 10) / 10;
        }
      }
      else if (element.classList.contains('rb-dbmisc-icon-button')) { const label = element.getAttribute('aria-label'); rows[`tool ${label}`] = middle(element); rows[`x tool ${label}`] = left(element); }
      else if (element.classList.contains('rb-dbmisc-field-icon')) { const icon = [...element.classList].find(item => item.startsWith('codicon-')); rows[icon] = middle(element); rows[`x ${icon}`] = left(element); }
      else if (element.classList.contains('rb-dbmisc-comment') || element.classList.contains('rb-dbmisc-name') || element.classList.contains('rb-dbmisc-empty') ||
        element.classList.contains('rb-dbmisc-text')) { rows[name] = text(element); rows[`x ${name}`] = left(element); }
      else if (element.matches('select, input')) {
        const label = element.getAttribute('aria-label'), kind = element.tagName === 'SELECT' ? 'combo' : 'field';
        rows[`${kind} ${label}`] = middle(element); rows[`x ${kind} ${label}`] = left(element); rows[`width ${kind} ${label}`] = element.getBoundingClientRect().width;
      } else if (element.classList.contains('rb-dbmisc-tabs')) {
        rows['tabs bottom'] = edge(element, 'bottom');
        for (const tab of element.children) { rows[`tab ${tab.textContent}`] = middle(tab); rows[`x tab ${tab.textContent}`] = left(tab); }
      } else if (element.classList.contains('rb-dbmisc-code')) {
        Object.assign(rows, { 'code top': edge(element, 'top'), 'code bottom': edge(element, 'bottom'), 'x code': left(element), 'width code': element.getBoundingClientRect().width });
      } else if (element.classList.contains('rb-dbmisc-grid')) {
        // A preview grid by its top, its left, the middle of its column names and first row, and where its first column starts.
        Object.assign(rows, { 'grid top': edge(element, 'top'), 'x grid': left(element), 'grid head': middle(element.querySelector('.rb-dbmisc-grid-head')),
          'first grid row': middle(element.querySelector('.rb-dbmisc-grid-row')), 'x first column': left(element.querySelector('.rb-dbmisc-grid-column')),
          'grid row height': element.querySelector('.rb-dbmisc-grid-row').getBoundingClientRect().height });
      } else if (element.classList.contains('rb-dbmisc-frame')) {
        // A second list on the page (Spelling) gets its own names: frame top 2 and so on.
        const n = frames++ ? ` ${frames}` : '';
        Object.assign(rows, { [`frame top${n}`]: edge(element, 'top'), [`frame bottom${n}`]: edge(element, 'bottom'), [`x frame${n}`]: left(element),
          [`width frame${n}`]: element.getBoundingClientRect().width, ...(element.querySelector(".rb-dbmisc-tools") ? { [`tools${n}`]: middle(element.querySelector(".rb-dbmisc-tools")) } : {}) });
        if (element.querySelector('.rb-dbmisc-row .rb-dbmisc-check')) rows['x first check'] = left(element.querySelector('.rb-dbmisc-row .rb-dbmisc-check'));
        if (element.querySelector('.rb-dbmisc-header')) rows[`header${n}`] = middle(element.querySelector('.rb-dbmisc-header'));
        if (element.querySelector('.rb-dbmisc-row')) rows[`first row${n}`] = middle(element.querySelector('.rb-dbmisc-row'));
        for (const tool of element.querySelectorAll('.rb-dbmisc-tool')) rows[`x ${tool.getAttribute('aria-label')}`] = left(tool);
        for (const column of element.querySelectorAll('.rb-dbmisc-column')) rows[`x ${column.textContent}`] = left(column);
      }
    }
  }
  // CSV Formats: both framed lists by their edges, band label, first row and tool buttons; the choices, names, link and boxes inside the
  // scrolling settings; the preview text and grid by their edges.
  const csv = content.querySelector('.rb-csv-page');
  if (csv) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const edges = (element, name) => Object.assign(rows, { [`${name} top`]: edge(element, 'top'), [`${name} bottom`]: edge(element, 'bottom'),
      [`x ${name}`]: left(element), [`width ${name}`]: element.getBoundingClientRect().width });
    for (const frame of csv.querySelectorAll('.rb-csv-frame')) {
      const label = frame.querySelector('.rb-csv-band-label').textContent;
      edges(frame, `frame ${label}`);
      rows[label] = middle(frame.querySelector('.rb-csv-band-label')); rows[`first ${label}`] = middle(frame.querySelector('.rb-csv-list-row'));
      for (const tool of frame.querySelectorAll('.rb-csv-tool')) rows[`x ${label} ${tool.getAttribute('aria-label')}`] = left(tool);
    }
    for (const select of csv.querySelectorAll('.rb-csv-combo')) {
      const name = (select.querySelector('input') ?? select).getAttribute('aria-label');
      Object.assign(rows, { [`combo ${name}`]: middle(select), [`x combo ${name}`]: left(select), [`width combo ${name}`]: select.getBoundingClientRect().width });
    }
    for (const name of csv.querySelectorAll('.rb-csv-name')) { rows[name.textContent] = text(name); rows[`x ${name.textContent}`] = left(name); }
    const link = csv.querySelector('.rb-csv-link'); rows[link.textContent] = middle(link); rows[`x ${link.textContent}`] = left(link);
    for (const box of csv.querySelectorAll('.rb-csv-box')) { const name = box.textContent; rows[name] = middle(box.querySelector('input')); rows[`x ${name}`] = left(box.querySelector('input')); }
    edges(csv.querySelector('.rb-csv-settings'), 'settings');
    edges(csv.querySelector('.rb-csv-preview-text'), 'preview'); rows['first line'] = middle(csv.querySelector('.rb-csv-line'));
    edges(csv.querySelector('.rb-csv-preview-grid'), 'grid'); rows['grid head'] = middle(csv.querySelector('.rb-csv-grid-head'));
  }
  // Required Plugins, Trusted Locations and Path Variables: the framed list by its edges and tool buttons, the lines above it, the
  // empty text, the table's columns, the first two rows and the field under the table.
  const appearance = content.querySelector('.rb-appearance-page');
  if (appearance) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const frame = appearance.querySelector('.rb-appearance-frame');
    Object.assign(rows, { 'frame top': edge(frame, 'top'), 'frame bottom': edge(frame, 'bottom'), 'x frame': left(frame),
      'width frame': frame.getBoundingClientRect().width, 'width page': appearance.getBoundingClientRect().width });
    for (const tool of frame.querySelectorAll('.rb-appearance-tool')) rows[`x ${tool.getAttribute('aria-label')}`] = left(tool);
    for (const line of appearance.querySelectorAll('.rb-appearance-intro, .rb-appearance-empty, .rb-appearance-name, .rb-appearance-comment')) {
      rows[line.textContent] = text(line); rows[`x ${line.textContent}`] = left(line);
    }
    for (const column of appearance.querySelectorAll('.rb-appearance-column')) { rows[column.textContent] = middle(column); rows[`x ${column.textContent}`] = left(column); }
    const field = appearance.querySelector('.rb-appearance-field');
    if (field) Object.assign(rows, { field: middle(field), 'x field': left(field), 'width field': field.getBoundingClientRect().width });
    appearance.querySelectorAll('.rb-trust-row').forEach((row, index) => { rows[`row ${index + 1}`] = text(row); rows[`x row ${index + 1}`] = left(row); });
  }
  // File Status Colors: the list by its edges, each status by its middle and its name's left edge, the box, the color and Restore
  // Default by their middle and left edge, and the note under the list by its text.
  const statuses = content.querySelector('.rb-fsc-page');
  if (statuses) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    const edge = (element, side) => Math.round((element.getBoundingClientRect()[side] - top) * 10) / 10;
    const list = statuses.querySelector('.rb-fsc-list');
    Object.assign(rows, { 'list top': edge(list, 'top'), 'list bottom': edge(list, 'bottom'), 'x list': left(list),
      'width list': list.getBoundingClientRect().width });
    for (const row of list.querySelectorAll('.rb-fsc-row')) {
      const name = row.querySelector('.rb-fsc-name'); rows[name.textContent] = middle(row); rows[`x ${name.textContent}`] = left(name);
    }
    const box = statuses.querySelector('.rb-fsc-check > input'), swatch = statuses.querySelector('.rb-fsc-swatch');
    const restore = statuses.querySelector('.rb-fsc-restore'), note = statuses.querySelector('.rb-fsc-note');
    Object.assign(rows, { 'File Status Color:': middle(box), 'x File Status Color:': left(box), color: middle(swatch), 'x color': left(swatch),
      'width color': swatch.getBoundingClientRect().width, 'Restore Default': middle(restore), 'x Restore Default': left(restore),
      'width Restore Default': restore.getBoundingClientRect().width, note: text(note), 'x note': left(note) });
  }
  // HTTP Proxy: choices and boxes by the box, names and comments by their text, fields and buttons by their middle, all with
  // their left edge; fields and buttons with their width.
  const proxy = content.querySelector('.rb-proxy-page');
  if (proxy) {
    const left = element => Math.round((element.getBoundingClientRect().left - content.getBoundingClientRect().left) * 10) / 10;
    for (const item of proxy.children) {
      if (item.matches('.rb-proxy-choice, .rb-proxy-check')) {
        const box = item.querySelector('input'); rows[item.textContent] = middle(box); rows[`x ${item.textContent}`] = left(box);
      } else if (item.matches('input')) {
        const name = `field ${item.getAttribute('aria-label')}`;
        Object.assign(rows, { [name]: middle(item), [`x ${name}`]: left(item), [`width ${name}`]: item.getBoundingClientRect().width });
      } else if (item.matches('button')) {
        Object.assign(rows, { [item.textContent]: item.matches('.rb-settings-link') ? text(item) : middle(item), [`x ${item.textContent}`]: left(item),
          [`width ${item.textContent}`]: item.getBoundingClientRect().width });
      } else { rows[item.textContent] = text(item); rows[`x ${item.textContent}`] = left(item); }
    }
  }
  const line = content.querySelector('.rb-settings-separator');
  if (line) rows.line = Math.round((line.getBoundingClientRect().top - top) * 10) / 10;
  content.querySelectorAll('.rb-settings-list-box, .rb-alias-frame').forEach((table, index) => {
    const box = table.getBoundingClientRect(), name = index ? `table ${index + 1}` : 'table';
    rows[`${name} top`] = Math.round((box.top - top) * 10) / 10; rows[`${name} bottom`] = Math.round((box.bottom - top) * 10) / 10;
  });
  // Buttons of their own row by their middle, and where they end against the list above them (Changelists: Clear).
  const tables = [...content.querySelectorAll('.rb-settings-list-box')];
  for (const button of content.querySelectorAll('.rb-settings-field[data-kind="button"] > button')) {
    rows[button.textContent] = middle(button);
    if (tables.length) rows[`right ${button.textContent}`] = Math.round((button.getBoundingClientRect().right - tables.at(-1).getBoundingClientRect().right) * 10) / 10;
  }
  return rows;
});

const check = async (t, mode, id, original, prepare) => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif; height: 860px">
    <div class="rb-settings-backdrop">${await render(mode, id, prepare)}</div></div>`);
  await page.addStyleTag({ content: css });
  // Long pages scroll; the rows are measured on the whole page.
  await page.addStyleTag({ content: '.rb-settings-dialog { height: auto !important; } .rb-settings-content { overflow: visible !important; }' });
  const ours = await measure(page);
  if (process.env.RB_LAYOUT_DUMP) console.log(JSON.stringify(ours));
  if (process.env.RB_LAYOUT_SHOT) await page.screenshot({ path: `${process.env.RB_LAYOUT_SHOT}-${id}-${mode}.png`, fullPage: true });
  for (const [name, at] of Object.entries(original)) if (typeof at === 'string') {
    const [, base, plus] = at.match(/^(.*)\+(\d+)$/); original[name] = ours[base] + Number(plus);
  }
  const off = Object.fromEntries(Object.entries(original).map(([name, at]) =>
    [name, Math.abs((ours[name] ?? NaN) - at) <= 1.5 ? 'ok' : `${ours[name]} for ${at}`]));
  assert.deepEqual(off, Object.fromEntries(Object.keys(original).map(name => [name, 'ok'])));
};

test('Inline places its note, groups, radio buttons and explained rows where the original IntelliJ IDEA page does', { skip: runtime.skip }, async t => {
  // orig-idea/settings-code-completion-inline-0250.json, centers from the title band at 40.
  await check(t, 'intellij', 'code-completion-inline', {
    note: 53.5, 'Enable inline completion using language models:': 82.5, Local: 111.5, 'Cloud and local': 140.5, Cloud: 169.5,
    'Configure a custom model in': 197.5, '## Next Edit Suggestions': 225.5, 'Enable next edit suggestions': 254.5,
    'Preview instantly': 306.5, 'Chain suggestions': 358.5, '## Display Suggestions For': 430.5, Kotlin: 459.5, Java: 488.5,
    'CSS-like': 517.5, HTML: 546.5, 'JavaScript / TypeScript': 575.5, '## Behavior': 624.5, 'Enable multi-line suggestions': 653.5,
    'Synchronize inline and popup completion': 705.5, 'Download models:': 778.5,
  });
});

test('Inline in DataGrip has the supported-languages comment in two lines where the original has its language boxes', { skip: runtime.skip }, async t => {
  // orig-dg/settings-code-completion-inline-0250.json.
  await check(t, 'datagrip', 'code-completion-inline', {
    note: 53.5, 'Enable inline completion using language models:': 82.5, Local: 111.5, Cloud: 169.5, 'Configure a custom model in': 197.5,
    '## Next Edit Suggestions': 225.5, 'Chain suggestions': 358.5, '## Display Suggestions For': 430.5,
    'Local inline completion covers only Python, JavaScript and TypeScript, and each of them needs a plugin that this edition does not include.': 466,
    '## Behavior': 521.5, 'Enable multi-line suggestions': 550.5, 'Synchronize inline and popup completion': 602.5,
  });
});

test('Popup places its captions, groups and explained rows where the original IntelliJ IDEA page does', { skip: runtime.skip }, async t => {
  // orig-idea/settings-code-completion-popup-0250.json.
  await check(t, 'intellij', 'code-completion-popup', {
    note: 53.5, 'Match case:': 90.5, 'Automatically insert single suggestions for:': 159.5 - 40, 'Basic Completion': 144.5,
    'Type-Matching Completion': 173.5, 'Sort suggestions alphabetically': 202.5, 'Show suggestions as you type': 231.5,
    'Insert selected suggestion by pressing space, dot, or other context-dependent keys': 260.5, 'Show the documentation popup in': 294.5,
    'Insert parentheses automatically when applicable': 329.5, 'Configure classes excluded from completion': 358.5,
    '## Command Completion': 407.5, 'Enable command completion': 436.5, '## HTML': 543.5, '## JavaScript': 621.5,
    'Only type-based completion': 650.5, 'Suggest items with optional chaining for nullable types': 717.5,
    'Expand method bodies in completion for overrides': 746.5, 'Suggest variable and parameter names': 800.5,
    'Add type annotations for suggested parameter names': 858.5, '## Parameter Info': 907.5, 'Show the parameter info popup in': 970.5,
    'Show full method signatures': 1005.5,
  });
});

test('Popup places its machine-learning group, SQL lists and alias table where the original DataGrip page does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-code-completion-popup-0250.json down to Parameter Info. The SQL group from -567-0250.png and -1020-0250.png,
  // scrolled 567 px and 1020 px: radio buttons and check boxes by their boxes, the line and the table by their edges.
  await check(t, 'datagrip', 'code-completion-popup', {
    note: 53.5, 'Match case:': 90.5, 'Insert parentheses automatically when applicable': 246.5, '## Sort Suggestions with ML': 275.5,
    'Sort completion suggestions based on machine learning': 304.5, SQL: 333.5, 'Mark position changes in the completion popup': 370.5,
    'Mark the most relevant item in the completion popup': 399.5, '## HTML': 448.5, '## Parameter Info': 526.5,
    'Show full method signatures': 595.5, '## SQL': 645.5, 'The current search path only': 697.5, 'The current scope': 726.5,
    'All available schemas': 755.5, 'Use aliases in completion for JOIN': 1252.5,
    'Invert order of operands in auto-generated ON clause': 1281.5, 'Suggest non-strict foreign keys based on the name matching': 1311,
    'Automatically add aliases when completing table names': 1365, 'Suggest alias names in completion after table names': 1394,
    line: 1207, 'table top': 1415, 'table bottom': 1564, 'Additional characters to accept completion:': 1591,
  });
});

test('Sticky Lines places its rows and language columns where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-sticky-lines-0251.json and orig-dg/settings-sticky-lines-0251.json: the language boxes 29 px apart under
  // Languages:, filled column by column, each column 56 px after the widest box of the one before (122 px and 141 px apart in
  // IntelliJ IDEA, 141 px in DataGrip), and Manage colors 37 px under the last row. DataGrip puts YAML only 39 px after XHTML;
  // that column is not checked.
  await check(t, 'intellij', 'editor-sticky-lines', {
    'Show sticky lines while scrolling': 53.5, 'Maximum number of lines:': 87.5, 'Languages:': 122.5, CSS: 151.5, HTML: 209.5,
    Java: 238.5, JavaScript: 151.5, Kotlin: 209.5, XML: 209.5, YAML: 238.5, 'Manage colors': 275.5,
    'x JavaScript': 'x CSS+122', 'x XML': 'x CSS+263',
  });
  await check(t, 'datagrip', 'editor-sticky-lines', {
    'Show sticky lines while scrolling': 53.5, 'Languages:': 122.5, HTML: 151.5, SQL: 151.5, XML: 209.5, YAML: 151.5,
    'Manage colors': 246.5, 'x SQL': 'x HTML+141',
  });
});

test('Breadcrumbs places its placement choice, language columns and link where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-breadcrumbs-0251.json and orig-dg/settings-breadcrumbs-b-0252.json: Placement: and its radio buttons on one
  // line 29 px under the first box, Languages: 29 px lower, the language boxes in the Sticky Lines columns from 29 px under it,
  // and Manage colors 37 px under the last row.
  await check(t, 'intellij', 'editor-breadcrumbs', {
    'Show breadcrumbs': 53.5, Top: 82.5, Bottom: 82.5, 'Languages:': 111.5, CSS: 140.5, HTML: 198.5, Java: 227.5, JavaScript: 140.5,
    YAML: 227.5, 'Manage colors': 264.5, 'x JavaScript': 'x CSS+122', 'x XML': 'x CSS+263',
  });
  await check(t, 'datagrip', 'editor-breadcrumbs', {
    'Show breadcrumbs': 53.5, Top: 82.5, 'Languages:': 111.5, HTML: 140.5, SQL: 140.5, XML: 198.5, YAML: 140.5,
    'Manage colors': 235.5, 'x SQL': 'x HTML+141',
  });
});

test('Code Folding places its arrows line, Fold by default: and the language groups where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-code-folding-0252.json and orig-dg/settings-code-folding-0253.json: the arrows box on the line of its 34 px
  // list, Show bottom arrows 34 px lower and 24 px in, Fold by default: 49 px lower, each group heading 24 px in and its rows
  // 48 px in, 29 px apart, a group 49 px under the last row of the one before, the JSON explanation in two lines, and the YAML
  // row on the line of its 34 px value box.
  await check(t, 'intellij', 'editor-code-folding', {
    'Show code folding arrows': 59.5, 'Show bottom arrows': 93.5, 'Fold by default:': 142.5, '## General': 171.5, 'File header': 200.5,
    Imports: 229.5, 'Custom folding regions': 316.5, '## Java': 365.5, 'One-line methods': 394.5, 'Multiline comments': 713.5,
    '## JavaScript': 762.5, 'One-line functions in JavaScript and TypeScript': 791.5, 'XML literals': 878.5, '## JSON': 927.5,
    'Show key count in folded JSON': 956.5, 'Show the first key in folded JSON': 985.5, '## Markdown': 1072.5,
    'Collapse front matter': 1101.5, 'Collapse table of contents': 1217.5, '## XML': 1266.5, 'XML tags': 1295.5, 'Data URIs': 1382.5,
    '## YAML': 1431.5, 'Limit folded keys and values to': 1465.5,
    'x Show bottom arrows': 'x Show code folding arrows+24', 'x File header': 'x Show code folding arrows+48',
  });
  await check(t, 'datagrip', 'editor-code-folding', {
    'Show code folding arrows': 59.5, 'Fold by default:': 142.5, '## General': 171.5, 'Custom folding regions': 316.5, '## JSON': 365.5,
    'Show the first key in folded JSON': 423.5, '## Markdown': 510.5, 'Collapse table of contents': 655.5, '## SQL': 704.5,
    'Put underscores inside numeric literals (6-digit or longer)': 733.5, '## XML': 782.5, 'Data URIs': 898.5, '## YAML': 947.5,
    'Limit folded keys and values to': 981.5,
  });
});

test('Auto Import places its groups, the Java line of boxes, the two lists and their comments where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-auto-import-0252.json and -t-0254.json (the lists 571 px wide with a 24 px tool row over a 90 px table),
  // orig-dg/settings-auto-import-0252.json. Rows that share a name are measured at the last one (TypeScript, Kotlin).
  await check(t, 'intellij', 'editor-auto-import', {
    '## XML': 53.5, 'Show auto-import tooltip': 82.5, '## TypeScript / JavaScript': 131.5, 'Add JavaScript imports automatically': 160.5,
    'Add TypeScript imports automatically': 270.5, 'On code completion': 322.5,
    'With auto-import tooltip': 351.5, 'Unambiguous imports on the fly': 380.5, '## Java': 429.5, 'Show auto-import tooltip for:': 458.5,
    Classes: 458.5, 'Static methods and fields': 458.5, 'Insert imports on paste:': 493.5,
    'Include auto-import of static members in completion:': 585.5, 'table top': 601, 'table bottom': 716,
    'A class name offers all its static members, and a member name only that one, for example java.util.Objects or java.util.Objects.requireNonNull. A name after a minus sign is left out.': 738,
    'Exclude from auto-import and completion:': 775.5, 'End a class or package name with * to leave out everything in it': 920.5,
    '## Kotlin': 970.5, 'Add unambiguous imports on the fly': 999.5, 'Optimize imports on the fly': 1028.5, '## Ktor': 1077.5,
    'Add imports for Ktor modules automatically': 1106.5,
  });
  await check(t, 'datagrip', 'editor-auto-import', { '## XML': 53.5, 'Show auto-import tooltip': 82.5 });
});

test('Console and Output Console place their rows, the two lists and Java Stack Trace where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-console-t-0255.json and orig-dg/settings-output-console-0252.json: the box and the two value rows 34 to 40 px
  // apart, each list a bordered box under a 20 px title, IntelliJ IDEA's Exceptions box 12 px shorter, then Java Stack Trace.
  await check(t, 'intellij', 'editor-console', {
    'Use soft wraps in console': 53.5, 'Console commands history size:': 87.5, 'Override console cycle buffer size (1024 KB)': 127.5,
    'Default Encoding:': 168.5, 'Fold console lines that contain:': 203, 'table top': 214, 'table bottom': 453, 'Exceptions:': 474,
    'table 2 top': 485, 'table 2 bottom': 712, '## Java Stack Trace': 752.5, 'Fold stack trace longer than': 786.5,
    'x Fold stack trace longer than': 'x Use soft wraps in console+24',
  });
  await check(t, 'datagrip', 'editor-output-console', {
    'Use soft wraps in console': 53.5, 'Console commands history size:': 87.5, 'Override console cycle buffer size (1024 KB)': 127.5,
    'Default Encoding:': 168.5, 'Fold console lines that contain:': 203, 'table top': 214, 'table bottom': 453, 'Exceptions:': 474,
    'table 2 top': 485, 'table 2 bottom': 724,
  });
});

test('Gutter Icons places its box, the list, its group titles and rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-dg/settings-gutter-icons-0252.json and .png, orig-idea/settings-gutter-icons-t-0256.json: the box, then a 511 px list from
  // 74 with 19 px group titles and 24 px rows, the box of each row 30 px right of the box above and its name 54 px. Rows that share a name
  // are measured at the last one.
  await check(t, 'datagrip', 'editor-gutter-icons', {
    'Show gutter icons': 53.5, 'table top': 74, 'table bottom': 585, '# Air': 85, 'Code Notes in Diffs': 106.5, '# Common': 151.5,
    'Run line marker': 245.5, '# Database Tools and SQL': 266.5, 'Recursive call': 288.5, '# Git': 309.5,
    'Version control ignored directories': 331.5, '# Markdown': 352.5, 'Install PlantUML': 470.5, '# Natural Languages': 491.5,
    'AI agent specifications analysis': 513.5,
    'x Run line marker': 'x Show gutter icons+30', 'name x Run line marker': 'x Show gutter icons+54',
  });
  await check(t, 'intellij', 'editor-gutter-icons', {
    'Show gutter icons': 53.5, 'table top': 74, 'table bottom': 585, '# Air': 85, '# Common': 151.5, 'Run line marker': 245.5,
    '# Compose Multiplatform': 266.5, '# Docker': 309.5, '# EditorConfig': 352.5, '# HTTP Client': 395.5,
  });
});

test('Postfix Completion places its boxes, the template tree and the code beside it where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-postfix-0257.json and orig-dg/settings-postfix-0257.json, centers from the title band at 40: the boxes from
  // 59.5, the tree and the code from under Expand templates with down to 585, 4 px right of the first box, in two halves 20 px apart.
  await check(t, 'intellij', 'editor-postfix-completion', {
    'Enable postfix completion': 59.5, 'Show postfix completions as command completions': 88.5,
    'x Show postfix completions as command completions': 'x Enable postfix completion+24', 'Expand templates with': 123.5,
    'templates top': 143, 'templates bottom': 585, 'x templates': 'x Enable postfix completion+4', gap: 20, 'first group': 185,
    'x first box': 36, 'x first template box': 55, 'description top': 149,
    'Before:': 284.5, 'Before: top': 293, 'Before: bottom': 421, 'After:': 447.5, 'After: top': 456, 'After: bottom': 584,
  });
  await check(t, 'datagrip', 'editor-postfix-completion', {
    'Enable postfix completion': 59.5, 'Expand templates with': 94.5, 'templates top': 114, 'templates bottom': 585,
    'x templates': 'x Enable postfix completion+4', gap: 20, 'first group': 156, 'description top': 120,
    'Before:': 259.5, 'Before: top': 268, 'Before: bottom': 409, 'After:': 435.5, 'After: top': 444, 'After: bottom': 585,
  });
});

// Live Templates: opens a group and selects a row of the template tree in the test DOM before the page is laid out.
const liveTemplate = (group, name) => root => {
  const all = element => element.children.flatMap(child => [child, ...all(child)]);
  const tree = all(root).find(element => element.attributes.get('aria-label') === 'Live templates');
  const row = (label, level) => tree.children.find(item => item.attributes.get('aria-label') === label && item.attributes.get('aria-level') === level);
  row(group, '1').listeners.get('mousedown')();
  tree.listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {} });
  if (name) row(name, '2').listeners.get('mousedown')();
};

test('Live Templates places the list, the divider and the selected template where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-live-templates-0261.json with nothing selected, -sout-0261.json and -groovy-0261.json; centers from the title
  // band at 40, x from the list's left edge and from its right edge for the column of Edit Variables and the Options.
  await check(t, 'intellij', 'editor-live-templates', {
    'By default expand with': 65.5, 'combo By default expand with': 65, 'x By default expand with': 0, 'list top': 85, 'list bottom': 339,
    'first group': 127, empty: 470.5,
  });
  await check(t, 'intellij', 'editor-live-templates', {
    'list top': 85, 'list bottom': 314, 'Abbreviation:': 352, 'field Abbreviation:': 352, 'x Abbreviation:': 4, 'x field Abbreviation:': 83,
    'Description:': 352, 'field Description:': 352, 'x Description:': 226, 'x field Description:': 298, 'Template text:': 385.5,
    'x Template text:': 4, 'text top': 398, 'text bottom': 535, 'Edit Variables…': 394, 'right Edit Variables…': 227, Options: 435.5,
    'right Options': 227, 'Expand with': 469, 'right Expand with': 137, 'right name Expand with': 207, 'Reformat according to style': 498.5,
    'Use static import if possible': 523.5, 'Shorten FQ names': 548.5, Applicable: 551.5, Change: 572.5,
  }, liveTemplate('Java', 'sout'));
  await check(t, 'intellij', 'editor-live-templates', {
    'list bottom': 339, 'Abbreviation:': 377, 'Template text:': 410.5, 'text top': 423, 'text bottom': 535, 'Edit Variables…': 419,
    Options: 460.5, 'Expand with': 494, 'Reformat according to style': 523.5, 'Shorten FQ names': 548.5, Change: 572.5,
  }, liveTemplate('Groovy', 'fori'));
  // orig-dg/settings-live-templates-0261.json and -col-0261.json.
  await check(t, 'datagrip', 'editor-live-templates', {
    'By default expand with': 65.5, 'list top': 85, 'list bottom': 364, 'first group': 127, empty: 483,
  });
  await check(t, 'datagrip', 'editor-live-templates', {
    'list bottom': 364, 'Abbreviation:': 402, 'x Abbreviation:': 4, 'x field Abbreviation:': 83, 'x Description:': 228,
    'x field Description:': 300, 'Template text:': 435.5, 'text top': 448, 'text bottom': 535, 'Edit Variables…': 444,
    'right Edit Variables…': 227, Options: 485.5, 'Expand with': 519, 'Reformat according to style': 548.5, Change: 572.5,
  }, liveTemplate('SQL', 'col'));
});

test('File Types places its tabs, the file types, both pattern lists, the button and the ignored list where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-file-types-0262.json and -ignored.json, orig-dg/settings-file-types-0262.json; centers from the title band
  // at 40, x from the left edge of the tab pane and the inset of the lists from its right edge.
  await check(t, 'intellij', 'file-types', {
    'Recognized File Types': 63.5, 'x Recognized File Types': 12, 'Recognized file types tools': 90, 'Recognized file types top': 116,
    'Recognized file types bottom': 532, 'Recognized file types x': 8, 'Recognized file types right': 184, 'Recognized file types first': 129,
    'File name patterns:': 107, 'File name patterns tools': 118, 'File name patterns top': 144, 'File name patterns bottom': 273,
    'File name patterns x': 191, 'File name patterns inset': 8, 'HashBang patterns:': 290, 'HashBang patterns tools': 301,
    'HashBang patterns top': 327, 'HashBang patterns bottom': 532, Associate: 560, 'x Associate': 5,
  });
  await check(t, 'intellij', 'file-types', {
    'Ignored files and folders tools': 90, 'Ignored files and folders top': 116, 'Ignored files and folders bottom': 552,
    'Ignored files and folders x': 8, 'Ignored files and folders inset': 8, 'Ignored files and folders first': 133, comment: 566.5, 'x comment': 8,
  }, root => {
    const all = element => element.children.flatMap(child => [child, ...all(child)]);
    all(root).find(element => element.attributes.get('role') === 'tab' && element.textContent === 'Ignored Files and Folders').listeners.get('click')();
  });
  await check(t, 'datagrip', 'file-types', {
    'Recognized File Types': 63.5, 'x Recognized File Types': 12, 'Recognized file types top': 116, 'Recognized file types bottom': 532,
    'Recognized file types right': 186, 'File name patterns x': 193, 'File name patterns:': 107, 'HashBang patterns:': 290, Associate: 560,
  });
});

test('the line an ignored name is written on has the colours of a field of the theme', { skip: runtime.skip }, async t => {
  // Without them the installed 0.494.0 wrote the light text of the dark theme on the white of the browser.
  const settings = await render('intellij', 'file-types', root => {
    const all = element => element.children.flatMap(child => [child, ...all(child)]), find = test => all(root).find(test);
    find(element => element.attributes.get('role') === 'tab' && element.textContent === 'Ignored Files and Folders').listeners.get('click')();
    find(element => element.className === 'rb-file-types-list' && element.attributes.get('aria-label') === 'Ignored files and folders').parentElement.children
      .find(item => item.attributes.get('role') === 'toolbar').children.find(button => button.attributes.get('aria-label') === 'Add').click();
  });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="--vscode-input-background:#191a1b;--vscode-input-foreground:#bfbfbf;--vscode-focusBorder:#3574f0;color:#ddd;height:860px">
    <div class="rb-settings-backdrop">${settings}</div></div>`);
  await page.addStyleTag({ content: css });
  const line = page.locator('.rb-file-types-line-editor'); assert.equal(await line.count(), 1);
  assert.deepEqual(await line.evaluate(input => { const look = getComputedStyle(input); return [look.color, look.backgroundColor, look.border, input.offsetHeight]; }),
    ['rgb(191, 191, 191)', 'rgb(25, 26, 27)', '1px solid rgb(53, 116, 240)', 30]);
});

test('Add Wildcard is as small as the original dialog, with its field and its buttons on one line each', { skip: runtime.skip }, async t => {
  // orig-idea/file-types-add-wildcard-0262.json: 397 x 132 inside the window's shadow, the title band 40 px, the 34 px field from 48
  // and the buttons from 90. The first installed 0.262.0 drew it 650 px high, the size of the larger dialogs.
  let child;
  const settings = await render('intellij', 'file-types', dialog => {
    const all = element => element.children.flatMap(item => [item, ...all(item)]);
    const list = label => all(dialog).find(element => element.attributes.get('aria-label') === label && element.className === 'rb-file-types-list');
    list('Recognized file types').children.find(row => row.textContent === 'Text').listeners.get('mousedown')();
    list('File name patterns').parentElement.children.find(item => item.attributes.get('role') === 'toolbar').children
      .find(button => button.attributes.get('aria-label') === 'Add').click();
    child = html(dialog.parentElement.parentElement.children.find(item => item.className.includes('rb-file-types-child-backdrop')));
  });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif; height: 860px">
    <div class="rb-settings-backdrop">${settings}</div>${child}</div>`);
  await page.addStyleTag({ content: css });
  const box = await page.evaluate(() => {
    const dialog = document.querySelector('.rb-file-types-wildcard'), top = dialog.getBoundingClientRect().top;
    const middle = element => { const r = element.getBoundingClientRect(); return Math.round((r.top + r.height / 2 - top) * 10) / 10; };
    const ok = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'OK');
    const input = dialog.querySelector('input').getBoundingClientRect(), left = dialog.getBoundingClientRect().left;
    return { width: dialog.getBoundingClientRect().width, height: dialog.getBoundingClientRect().height, field: middle(dialog.querySelector('input')),
      'field x': Math.round(input.left - left), 'field width': input.width,
      ok: middle(ok) };
  });
  const off = Object.fromEntries(Object.entries({ width: 397, height: 132, field: 65, 'field x': 235, 'field width': 150, ok: 107 }).map(([name, at]) =>
    [name, Math.abs(box[name] - at) <= 1.5 ? 'ok' : `${box[name]} for ${at}`]));
  assert.deepEqual(off, { width: 'ok', height: 'ok', field: 'ok', 'field x': 'ok', 'field width': 'ok', ok: 'ok' });
});

test('Version Control > Changelists places its boxes, groups, ignored list and Clear where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-changelists-0267.json and orig-dg/settings-vcs-changelists-0267.json; centers from the title band at 40.
  const original = {
    'Create changelists automatically': 55.5, 'Allow putting changes within one file into different changelists': 84.5,
    '## Inactive Changelist': 133.5, 'Highlight files from inactive changelists': 162.5,
    'Show dialog on attempt to edit file from inactive changelist': 191.5, 'When an empty changelist becomes inactive:': 226.5,
    '## Conflicts': 280.5, 'Highlight files with changelist conflicts': 309.5, 'Files with ignored conflicts:': 346.5,
    'table top': 361, 'table bottom': 545, Clear: 571, 'right Clear': 3,
  };
  await check(t, 'intellij', 'vcs-changelists', original);
  await check(t, 'datagrip', 'vcs-changelists', original);
});

test('Version Control > Commit places the inspection list, its options and the check groups where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-commit-0266.json (page at 265) and orig-dg/settings-vcs-commit-0266.json (page at 259) with Blank line
  // between subject and body selected; centers from the title band at 40, x from the dialog's content edge, 22 px left of the page.
  const shared = {
    'Clear initial commit message': 55.5, 'x Clear initial commit message': 22, 'Commit message inspections:': 104.5,
    'x Commit message inspections:': 22, 'list top': 119, 'list bottom': 239, 'x list': 22,
    'Blank line between subject and body': 133, 'x Blank line between subject and body': 45, 'Limit body line': 157,
    'Limit subject line': 181, 'x Limit subject line': 45, 'Severity:': 135.5, Warning: 136, 'width Warning': 99,
    '## Commit Checks': 273.5, 'x ## Commit Checks': 22, 'Reformat code': 302.5, 'x Reformat code': 46,
  };
  await check(t, 'intellij', 'vcs-commit', { ...shared, 'width list': 295, 'box Limit body line': 298, 'x Severity:': 324, 'x Warning': 373,
    'Rearrange code': 331.5, 'Optimize imports': 360.5, Cleanup: 389.5, 'Cleanup › Choose profile': 389.5, 'x Cleanup › Choose profile': 126,
    'Check malicious dependencies': 418.5, 'Update copyright': 447.5, 'x Update copyright': 46, '## Advanced Commit Checks': 496.5,
    'Analyze code': 525.5, 'Analyze code › Choose profile': 525.5, 'x Analyze code › Choose profile': 154, 'Check TODO': 554.5,
    'x Check TODO › Configure': 152, 'Run Configuration': 583.5, 'x Run Configuration › Choose configuration': 181,
    'Run advanced checks after a commit is done': 625.5, 'x Run advanced checks after a commit is done': 46,
    'A check that fails here does not stop the commit': 647.5, 'x A check that fails here does not stop the commit': 70 });
  await check(t, 'datagrip', 'vcs-commit', { ...shared, 'width list': 305, 'box Limit body line': 308, 'x Severity:': 334, 'x Warning': 383,
    Cleanup: 331.5, 'Cleanup › Choose profile': 331.5, 'x Cleanup › Choose profile': 126, '## Advanced Commit Checks': 380.5,
    'Analyze code': 409.5, 'x Analyze code › Choose profile': 154, 'Check TODO': 438.5, 'Check TODO › Configure': 438.5,
    'x Check TODO › Configure': 152, 'Run Configuration': 467.5, 'x Run Configuration › Choose configuration': 181,
    'Run advanced checks after a commit is done': 509.5, 'A check that fails here does not stop the commit': 531.5,
    'x A check that fails here does not stop the commit': 70 });
});

test('Version Control > Commit shows the options of Limit body line and Limit subject line where DataGrip does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-vcs-commit-body-0266.json and -subject-0266.json: the options at the right of the list for the selected row.
  const select = name => dialog => {
    const all = element => element.children.flatMap(item => [item, ...all(item)]);
    const row = all(dialog).find(element => element.className === 'rb-commit-row' && element.children[0].textContent === name);
    row.listeners.get('mousedown')({ target: row });
  };
  await check(t, 'datagrip', 'vcs-commit', { 'Severity:': 135.5, 'x Severity:': 338, Warning: 136, 'x Warning': 415, 'Right margin:': 172.5,
    'x Right margin:': 338, 'field Right margin:': 173, 'x field Right margin:': 414, 'width field Right margin:': 99,
    'Show right margin': 207.5, 'x Show right margin': 338, 'Wrap when typing reaches right margin': 236.5,
    'x Wrap when typing reaches right margin': 338 }, select('Limit body line'));
  await check(t, 'datagrip', 'vcs-commit', { 'Severity:': 135.5, 'x Severity:': 334, Warning: 136, 'x Warning': 411, 'Right margin:': 172.5,
    'x Right margin:': 334, 'field Right margin:': 173, 'x field Right margin:': 410 }, select('Limit subject line'));
});

test('Version Control > Issue Navigation places its line, the tool buttons and the Issue | Link table where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-issue-navigation-0268.json (page area at 237) and orig-dg the same page (at 208); centers and edges from the
  // title band at 40, x from the dialog's content edge, 22 px left of the page area. The empty text is read off the IntelliJ IDEA picture.
  const shared = {
    intro: 55.5, 'x intro': 22, 'frame top': 76, 'frame bottom': 585, 'x frame': 22, header: 114.5, 'table top': 127, 'table bottom': 584,
    'x Add…': 23, 'x Edit': 49, 'x Remove': 75, 'x Issue': 23, empty: 283,
  };
  await check(t, 'intellij', 'vcs-issue-navigation', { ...shared, 'width frame': 639, 'x Link': 342 });
  await check(t, 'datagrip', 'vcs-issue-navigation', { ...shared, 'width frame': 668, 'x Link': 356 });
});

test('Database > Database Explorer and Database > Other place their rows where DataGrip does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-db-explorer-0258.json (page at 259) and orig-dg/settings-other-0271.json (page at 251, the rows below the fold
  // read from the same file); centers from the title band at 40, x from the dialog's content edge, 22 px left of the page.
  await check(t, 'datagrip', 'database-explorer', {
    '## Filter': 55.5, 'x ## Filter': 22, 'Remember whether the filter is ON': 84.5, 'x Remember whether the filter is ON': 42,
    '## Colors': 133.5, 'Show database colors': 162.5, 'x Show database colors': 42,
    'Where the colors of data sources and their objects appear': 184.5, 'x Where the colors of data sources and their objects appear': 70,
    'Database Explorer': 214.5, 'x Database Explorer': 66, 'Editor tab headers': 243.5, 'Editor backgrounds': 272.5, 'Editor toolbars': 301.5,
    'x Editor toolbars': 66,
  });
  await check(t, 'datagrip', 'database-other', {
    '## Modify Object': 53.5, 'x ## Modify Object': 22, 'Confirm cancellation for dialogs that modify schema': 82.5,
    'x Confirm cancellation for dialogs that modify schema': 42, 'Open Modify, DDL, and Data in a single editor tab': 111.5,
    '## Refactoring': 160.5, 'Show preview of valid script when updating source text': 189.5, '## DDL Mappings': 238.5,
    'Suggest dumping DDL for new mappings': 267.5, '## Code Generation': 316.5, 'Generate context templates:': 351.5,
    'x Generate context templates:': 46, 'combo Generate context templates:': 351, 'x combo Generate context templates:': 199,
    'width combo Generate context templates:': 199, '## Virtual Foreign Keys': 405.5, 'frame top': 434, 'frame bottom': 584,
    'x frame': 46, 'width frame': 587, header: 472.5, 'x Add rule': 47, 'x Remove rule': 73, 'x Check...': 99, 'x Column pattern': 47,
    'x Target column pattern': 339.5, '## SQL Resolution': 632.5, 'Default resolve mode for consoles:': 667.5,
    'combo Default resolve mode for consoles:': 667, 'x combo Default resolve mode for consoles:': 236,
    'width combo Default resolve mode for consoles:': 113, '## Editor': 721.5, 'Statement delimiter:': 755.5, 'x Statement delimiter:': 46,
    'field Statement delimiter:': 756, 'x field Statement delimiter:': 158, 'width field Statement delimiter:': 204,
  });
});

test('Database > AI Tools, SQL Dialects and SQL Resolution Scopes place their rows where DataGrip does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-{ai-tools,sql-dialects,sql-resolution-scopes}-0271.json, each page at 251; centers from the title band at 40, x from the
  // dialog's content edge, 22 px left of the page. The empty table lines and the column lines are read off the pictures.
  const ask = (name, y, note) => ({ [name]: y + 0.5, [`x ${name}`]: 46, [`combo ${name}`]: y, [`x combo ${name}`]: 264, [`width combo ${name}`]: 131,
    [note]: undefined });
  const ai = { '## Permissions': 53.5, 'x ## Permissions': 22,
    'Whether AI tools have to ask before they read or change schemas and data in any database': 81.5,
    'x Whether AI tools have to ask before they read or change schemas and data in any database': 46,
    ...ask('Read database schemas', 115), 'Generated queries get more context, which also uses more of the quota': 150,
    'x Generated queries get more context, which also uses more of the quota': 267,
    ...ask('Introspect unselected database schemas', 191), 'Metadata of schemas outside the data source\'s selection can be loaded too': 218.5,
    ...ask('Modify database schemas', 252), 'Covers CREATE, ALTER and DROP statements': 279.5,
    ...ask('Read database data', 313), 'Covers SELECT queries': 340.5,
    ...ask('Modify database data', 374), 'Covers INSERT, UPDATE and DELETE statements and calls to routines': 409 };
  for (const key of Object.keys(ai)) if (ai[key] === undefined) delete ai[key];
  await check(t, 'datagrip', 'database-ai-tools', ai);
  const table = { 'frame bottom': 532, 'x frame': 22, 'width frame': 625, 'x Add': 23, 'x Remove': 49, 'x Edit': 75, 'x Path': 23,
    'Pick the SQL dialect for a file, a folder or the whole project, adding its path first if it is not listed. Generic SQL gets less help in the editor than a named dialect.': 560.5 };
  await check(t, 'datagrip', 'database-sql-dialects', { ...table, 'Global SQL Dialect:': 55.5, 'x Global SQL Dialect:': 22, 'combo Global SQL Dialect:': 55,
    'x combo Global SQL Dialect:': 138, 'width combo Global SQL Dialect:': 80, 'Project SQL Dialect:': 84.5, 'combo Project SQL Dialect:': 84,
    'frame top': 105, header: 143.5, 'x SQL Dialect': 309, 'New Mapping Alt+Insert': 286, 'x New Mapping Alt+Insert': 22 });
  const scopes = { ...table, 'Project mapping:': 55.5, 'x Project mapping:': 22, 'combo Project mapping:': 55, 'x combo Project mapping:': 123,
    'width combo Project mapping:': 89, 'frame top': 76, header: 114.5, 'x Resolution Scope': 279, 'New Mapping Alt+Insert': 266 };
  delete scopes['Pick the SQL dialect for a file, a folder or the whole project, adding its path first if it is not listed. Generic SQL gets less help in the editor than a named dialect.'];
  scopes['Choose the data sources, databases and schemas that unqualified names in SQL resolve to for a file, a folder or the whole project, adding its path first if it is not listed.'] = 560.5;
  await check(t, 'datagrip', 'database-sql-resolution-scopes', scopes);
});

test('Database > CSV Formats places its lists, settings and preview where DataGrip does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-csv-formats-0271.json (page at 251); centers and edges from the title band at 40, x from the dialog's content edge,
  // 22 px left of the page.
  const combo = (name, y) => ({ [`combo ${name}`]: y, [`x combo ${name}`]: 118, [`width combo ${name}`]: 157, [name]: y - 0.5, [`x ${name}`]: 22 });
  await check(t, 'datagrip', 'database-csv-formats', {
    'frame Formats: top': 45, 'frame Formats: bottom': 177, 'x frame Formats:': 22, 'width frame Formats:': 280, 'Formats:': 58, 'first Formats:': 81.5,
    'x Formats: Add Format': 171, 'x Formats: Remove Format': 197, 'x Formats: Copy Format': 223, 'x Formats: Up': 249, 'x Formats: Down': 275,
    'settings top': 190, 'settings bottom': 585, 'x settings': 22, 'width settings': 297,
    ...combo('Value separator:', 207), ...combo('Row separator:', 246), ...combo('Null value text:', 285),
    'Add row prefix/suffix': 317.5, 'x Add row prefix/suffix': 22,
    'frame Quotation: top': 337, 'frame Quotation: bottom': 469, 'x frame Quotation:': 22, 'width frame Quotation:': 253, 'Quotation:': 350,
    'first Quotation:': 373.5, 'x Quotation: Add': 170, 'x Quotation: Remove': 196, 'x Quotation: Up': 222, 'x Quotation: Down': 248,
    ...combo('Quote values:', 491),
    'Trim whitespaces': 529.5, 'x Trim whitespaces': 22, 'First row is header': 559.5, 'First column is header': 589.5,
    'preview top': 45, 'preview bottom': 311, 'x preview': 319, 'width preview': 328, 'first line': 57,
    'grid top': 319, 'grid bottom': 585, 'x grid': 319, 'width grid': 328, 'grid head': 332.5,
  });
});

test('Version Control > File Status Colors places the status list, the color and Restore Default where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-file-status-colors-added-0268.json and orig-dg/settings-vcs-file-status-colors-added-0268.json with Added
  // selected; centers from the title band at 40, x from the dialog's content edge, 22 px left of the page area (237 in IntelliJ IDEA, 208 in DataGrip).
  const original = {
    'list top': 45, 'list bottom': 558, 'x list': 22, 'width list': 252, Added: 58, 'x Added': 49, Merged: 256, 'x Merged': 49,
    'Up to date': 476, 'x Up to date': 49, 'File Status Color:': 58.5, 'x File Status Color:': 290, color: 59, 'x color': 418,
    'width color': 69, 'Restore Default': 99, 'x Restore Default': 287, 'width Restore Default': 116, note: 577.5, 'x note': 22,
  };
  await check(t, 'intellij', 'vcs-file-status-colors', original);
  await check(t, 'datagrip', 'vcs-file-status-colors', original);
});

test('Version Control > Shelf places its two boxes and the location button where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-shelf-0267.json and orig-dg/settings-vcs-shelf-0267.json; centers from the title band at 40.
  const original = {
    'Remove successfully applied files from the shelf': 55.5, 'Shelve base revisions of files under distributed version control systems': 84.5,
    'Change Shelves Location…': 142, "Shelves are kept with this project's workspace state": 143.5,
  };
  await check(t, 'intellij', 'vcs-shelf', original);
  await check(t, 'datagrip', 'vcs-shelf', original);
});

test('Version Control > Confirmation places its groups and rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-vcs-confirmation-0266.json and orig-dg/settings-vcs-confirmation-0266.json; centers from the title band at 40.
  const shared = {
    '## Confirmation': 55.5, 'When files are created:': 90.5, 'When files are deleted:': 130.5, 'Show options before:': 164.5, Update: 164.5,
    'Ask for confirmation to drop commits': 193.5, '## Changes': 265.5, 'Check for conflicts with the server every': 299.5,
    'Highlight files changed in the last': 339.5, 'Such files are shown in another color in stack traces that come from outside the IDE and while debugging.': 375,
    'Highlight directories that contain modified files in the Project tree': 412.5, 'When patch is created:': 467.5,
    'Restore workspace when switching branches': 501.5, 'Limit history to': 573.5, '## Gutter': 628.5,
    'Highlight modified lines in the gutter': 657.5, 'Highlight modified lines in error stripe on the scrollbar': 686.5,
    'Highlight lines with whitespace-only modifications with a different color': 715.5,
  };
  await check(t, 'intellij', 'vcs-confirmation-java', { ...shared, 'Apply to files created outside Rocketbrain': 90.5 });
  await check(t, 'datagrip', 'vcs-confirmation-datagrip', { ...shared, 'Apply to files created outside Rocketbrain': 90.5 });
});

test('HTTP Proxy places its three choices and the rows under them where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-http-proxy-0265.json and orig-dg/settings-http-proxy-0265.json; centers from the title band at 40, x from the
  // left edge of the page area (the originals' 243 in IntelliJ IDEA, 237 in DataGrip, where the page starts 6 px further left).
  const shared = {
    'No proxy': 59.5, 'x No proxy': 22, 'Auto-detect proxy settings': 88.5, 'x Auto-detect proxy settings': 22,
    'System proxy settings…': 88.5, 'Automatic proxy configuration URL:': 122.5, 'x Automatic proxy configuration URL:': 46,
    'field Proxy configuration file address': 123, 'x field Proxy configuration file address': 277,
    'Like https://example.com/wpad.pac': 150.5, 'x Like https://example.com/wpad.pac': 280,
    'Clear Passwords': 186, 'x Clear Passwords': 43, 'width Clear Passwords': 120,
    'Manual proxy configuration': 220.5, 'x Manual proxy configuration': 22, HTTP: 249.5, 'x HTTP': 46, SOCKS: 249.5, 'x SOCKS': 114,
    'Host name:': 283.5, 'x Host name:': 46, 'field Host name': 284, 'x field Host name': 121,
    'Port number:': 323.5, 'x Port number:': 46, 'field Port number': 324, 'x field Port number': 121, 'width field Port number': 99,
    'No proxy for:': 363.5, 'x No proxy for:': 46, 'field No proxy for': 364, 'x field No proxy for': 121,
    'Like *.example.com, 192.168.*': 391.5, 'x Like *.example.com, 192.168.*': 124,
    'Proxy authentication': 419.5, 'x Proxy authentication': 46, 'Login:': 453.5, 'x Login:': 70, 'field Login': 454, 'x field Login': 126,
    'Password:': 493.5, 'x Password:': 70, 'field Password': 494, 'x field Password': 126, Remember: 528.5, 'x Remember': 129,
    'Check Connection': 563, 'x Check Connection': 19, 'width Check Connection': 133,
  };
  await check(t, 'intellij', 'http-proxy', { ...shared, 'x System proxy settings…': 473, 'width field Proxy configuration file address': 345,
    'width field Host name': 501, 'width field No proxy for': 501, 'width field Login': 496, 'width field Password': 496 });
  await check(t, 'datagrip', 'http-proxy', { ...shared, 'x System proxy settings…': 479, 'width field Proxy configuration file address': 351,
    'width field Host name': 507, 'width field No proxy for': 507, 'width field Login': 502, 'width field Password': 502 });
});

test('Terminal places the engine, its four groups and their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-terminal-0263.json with the rows under the dialog's height in -lower-0263.json, orig-dg/settings-terminal-0263.json;
  // centers from the title band at 40. Both groups of radio buttons have an Always: the later one is measured.
  const shared = {
    'Terminal engine:': 61.5, '## Command Completion': 115.5, 'Show a completion popup as you type:': 144.5, 'Only for parameters': 202.5,
    'Show completion popup with:': 237.5, 'Insert suggestion with:': 277.5, '## Project Settings': 331.5, 'Start directory:': 365.5,
    'Environment variables:': 405.5, '## Font Settings': 460.5, 'Font:': 495.5, 'Size:': 534.5, 'Configure colors…': 569.5,
    '## Application Settings': 618.5, 'Shell path:': 652.5, 'Default tab name:': 692.5, 'Use application title as tab name:': 727.5,
    'When command is running': 756.5, Always: 785.5, 'Enforce minimum contrast ratio:': 819.5, 'Show separators between executed commands': 854.5,
    'Audible bell': 883.5, 'Close session when it ends': 912.5, 'Mouse reporting': 941.5, 'Move focus to the Editor with:': 976.5,
    'Copy to clipboard on selection': 1010.5, 'Paste on middle mouse button click': 1039.5, 'Override IDE shortcuts': 1068.5,
    'Shell integration': 1097.5, 'Highlight hyperlinks': 1126.5,
  };
  await check(t, 'intellij', 'tools-terminal', { ...shared, 'Add project JDK to PATH': 1155.5,
    "Add 'node_modules/.bin' from the project root to %PATH%": 1184.5, 'Cursor shape:': 1219.5 });
  await check(t, 'datagrip', 'tools-terminal', { ...shared, 'Cursor shape:': 1161.5 });
});

test('Query Files and Consoles places its groups, fields, Reset links, variables and preview where DataGrip does', { skip: runtime.skip }, async t => {
  // orig-dg/settings-query-files-0258.json, centers from the title band at 40; the names under a group in line with the boxes, the
  // template's variables and the preview 3 px right of its field.
  await check(t, 'datagrip', 'database-query-files', {
    '## Query Files Presentation': 53.5, 'Show data source name in file tree': 82.5, 'Use attached search path color in file tree': 111.5,
    'Use attached data source icon for query files': 140.5, '## Query Consoles': 189.5, 'Default file name:': 223.5,
    'field Default file name:': 224, 'reset Default file name:': 223.5, '## Editor Tab Display Names': 278.5,
    'Choose what the editor tab of a query console shows': 307.5, 'Template:': 341.5, 'field Template:': 342,
    'reset Template:': 341.5, variables: 375.5, 'x variables': 'x field Template:+3', 'Preview:': 412.5, 'preview chip': 412.5,
    'Use this template for query files': 449.5,
    'x name Default file name:': 'x Show data source name in file tree+0', 'x name Template:': 'x Show data source name in file tree+0',
    'x preview chip': 'x field Template:+3',
  });
});

test('Appearance & Behavior > Required Plugins, Trusted Locations and Path Variables place their lists where the originals do', { skip: runtime.skip }, async t => {
  // orig-dg/settings-{required-plugins,trusted-locations,path-variables}-0274.json (page at 251, 625 wide) and orig-idea the same (page
  // at 265, 611 wide); centers from the title band at 40, x from the dialog's content edge, 22 px left of the page.
  for (const [mode, width] of [['datagrip', 625], ['intellij', 611]]) {
    const frame = (top, bottom) => ({ 'frame top': top, 'frame bottom': bottom, 'x frame': 22, 'width frame': width });
    await check(t, mode, 'required-plugins', { ...frame(90, 585), 'x Add': 23, 'x Remove': 49, 'x Edit': 75,
      'List the plugins this project relies on.': 55.5, 'x List the plugins this project relies on.': 22,
      'Rocketbrain lets you know when one of them is missing or out of date.': 72.5, 'Nothing to show': 275.5 });
    await check(t, mode, 'trusted-locations', { ...frame(74, 585), 'x Add': 23, 'x Remove': 49, 'x Up': 75, 'x Down': 101,
      'Rocketbrain trusts every project and file inside the folders below': 53.5, 'row 1': 116.5, 'row 2': 140.5, 'x row 1': 23 });
    await check(t, mode, 'path-variables', { ...frame(47, 524), 'x Add': 23, 'x Remove': 49, 'x Edit': 75,
      Name: 85.5, 'x Name': 23, Value: 85.5, 'x Value': 335, 'Ignored Variables:': 549.5, 'x Ignored Variables:': 22,
      field: 550, 'x field': 121, 'width field': width - 96, 'Separate the names with ;': 577.5, 'x Separate the names with ;': 124 });
  }
});

test('Appearance & Behavior > Presentation Assistant places its rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-dg/settings-presentation-assistant-0274.json (page at 251) and orig-idea the same (page at 265); check boxes by their box,
  // names by their text, choices and fields by their middle.
  const original = {
    'Show action names and shortcuts in popup': 53.5, 'x Show action names and shortcuts in popup': 18,
    'Popup size:': 88.5, 'x Popup size:': 46, 'combo Popup size:': 88, 'x combo Popup size:': 111, 'width combo Popup size:': 97,
    'Display for:': 127.5, 'x Display for:': 46, 'field Display for:': 128, 'x field Display for:': 111, 'width field Display for:': 72,
    seconds: 127.5, 'x seconds': 186,
    'Position:': 168.5, 'combo Position:': 168, 'x combo Position:': 111, 'width combo Position:': 131,
    '## Keymaps': 222.5, 'x ## Keymaps': 46,
    'Main:': 257.5, 'x Main:': 70, 'combo Main:': 257, 'x combo Main:': 103, 'width combo Main:': 122,
    'field Main keymap label': 258, 'x field Main keymap label': 272, 'width field Main keymap label': 204,
    'Additional:': 298.5, 'x Additional:': 66, 'combo Additional keymap': 298, 'x combo Additional keymap': 155,
    'Label:': 298.5, 'x Label:': 290, 'field Additional keymap label': 299, 'x field Additional keymap label': 324,
  };
  await check(t, 'datagrip', 'presentation-assistant', { ...original });
  await check(t, 'intellij', 'presentation-assistant', { ...original });
});

test('Appearance & Behavior > System Settings pages place their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-dg/settings-*-0275.json (page at 259 and 617 wide) and orig-idea/settings-*-0275.json (page at 265 and 611 wide); boxes and
  // radio buttons by their box, names and comments by their text, controls and paragraphs by their middle.
  for (const [mode, width] of [['datagrip', 617], ['intellij', 611]]) {
    await check(t, mode, 'passwords', {
      'Save passwords:': 53.5, 'x Save passwords:': 22, 'In KeePass': 78.5, 'x In KeePass': 42, 'Database:': 112.5, 'x Database:': 70,
      'field Database:': 113, 'x field Database:': 125, 'width field Database:': width - 128, 'codicon-folder': 113, 'x codicon-folder': width - 32,
      'tool Master Password': 113, 'x tool Master Password': width,
      'Protect master password using PGP key (No keys configured)': 153.5, 'x Protect master password using PGP key (No keys configured)': 66,
      'combo PGP key': 153, 'x combo PGP key': 427, 'width combo PGP key': width - 402,
      'Do not save, forget passwords after restart': 187.5, 'x Do not save, forget passwords after restart': 42 });
    await check(t, mode, 'data-sharing', {
      'Choose what this installation may send about how it runs. Rocketbrain has no service to receive it, so all of it stays on this computer.': 67,
      '## Applied to All Rocketbrain Installations': 123.5, 'x ## Applied to All Rocketbrain Installations': 22,
      'Send error reports automatically': 152.5, 'x Send error reports automatically': 42,
      'Rocketbrain writes errors to the log files on this computer and sends no reports.': 212,
      'Send anonymous usage statistics': 279.5, 'Rocketbrain collects no usage statistics.': 339, 'x Rocketbrain collects no usage statistics.': 70 });
    await check(t, mode, 'date-formats', {
      'Override system date and time format': 53.5, 'x Override system date and time format': 18, 'Date format:': 87.5, 'x Date format:': 46,
      'field Date format:': 88, 'x field Date format:': 117, 'width field Date format:': 182, 'Use 24-hour time': 122.5, 'x Use 24-hour time': 42,
      'Use pretty formatting': 186.5, 'x Use pretty formatting': 18,
      'Show recent dates as Today, Yesterday or minutes ago': 208.5, 'x Show recent dates as Today, Yesterday or minutes ago': 46 });
    await check(t, mode, 'language-region', {
      'Language:': 59.5, 'x Language:': 22, 'combo Language:': 59, 'x combo Language:': 80, 'width combo Language:': 212,
      'Requires restart': 60.5, 'x Requires restart': 301, 'Region:': 99.5, 'combo Region:': 99, 'x combo Region:': 80,
      'The region decides which regional services and links are used. Rocketbrain has none that depend on it, so it stays Not specified.': 142.5 });
    await check(t, mode, 'server-certificates', {
      'Accept non-trusted certificates automatically': 53.5, 'x Accept non-trusted certificates automatically': 18,
      'Accepted certificates:': 82.5, 'x Accepted certificates:': 22, 'frame top': 97, 'frame bottom': 217, 'x frame': 22, 'width frame': width,
      'x Add': 23, 'x Remove': 49, 'No certificates': 157.5, 'No certificate selected': 410.5 });
  }
  await check(t, 'datagrip', 'kerberos', {
    'Krb5 config:': 58.5, 'x Krb5 config:': 22, 'field Krb5 config:': 59, 'x field Krb5 config:': 91, 'width field Krb5 config:': 519,
    'x codicon-edit': 558, 'x codicon-folder': 581, 'tool Help': 59, 'x tool Help': 623,
    'Restart Rocketbrain after changing this setting or the file': 93.5, 'x Restart Rocketbrain after changing this setting or the file': 22,
    'Kerberos debug logging': 142.5, 'x Kerberos debug logging': 18, 'JGSS debug logging': 171.5 });
  await check(t, 'intellij', 'process-elevation', {
    'Keep UAC authorization for': 207.5, 'x Keep UAC authorization for': 18, 'combo UAC authorization time': 207, 'x combo UAC authorization time': 197,
    'width combo UAC authorization time': 92, 'Extend the time limit when starting a new process': 241.5,
    'x Extend the time limit when starting a new process': 42, 'Each elevated process started in that time starts the time limit over.': 271 });
});

test('Editor > Natural Languages > Grammar and Style and Editor > Language Injections place their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-{idea,dg}/settings-grammar-style-0278 (Scope), settings-grammar-style-{rules,exceptions}-0279 and settings-language-injections-0278;
  // the page is at 265 in IntelliJ IDEA and at 259 in DataGrip, with the same rows inside.
  for (const mode of ['intellij', 'datagrip']) {
    const java = mode === 'intellij', width = java ? 611 : 617;
    // The other tabs are chosen with a click, as in the originals.
    const choose = name => async dialog => {
      const all = element => element.children.flatMap(child => [child, ...all(child)]);
      all(dialog).find(element => element.attributes.get('role') === 'tab' && element.textContent === name).click();
    };
    const tabs = { 'tabs bottom': 85, 'tab Scope': 64, 'x tab Scope': 26, 'tab Rules': 64, 'x tab Rules': 85, 'tab Exceptions': 64, 'x tab Exceptions': 139 };
    await check(t, mode, 'grammar-style', { ...tabs, 'File types:': 103, 'x File types:': 22, 'frame top': 113, 'frame bottom': 343, 'x frame': 22,
      'width frame': 180, 'first row': 132, 'x first check': 28, 'Check in:': 103, 'x Check in:': 252,
      'String literals': 126.5, 'x String literals': 272, Comments: 158.5, Documentation: 190.5, 'Commit messages': 222.5 });
    await check(t, mode, 'grammar-style', { ...tabs, 'Pick the kind of text and its language; each kind of text keeps rules of its own.': 106.5,
      'x Pick the kind of text and its language; each kind of text keeps rules of its own.': 25,
      'Domain:': 140.5, 'x Domain:': 25, 'combo Domain:': 140, 'x combo Domain:': 84, 'width combo Domain:': 179,
      'Language:': 140.5, 'x Language:': 276, 'combo Language:': 140, 'x combo Language:': 344, 'width combo Language:': 125,
      'field Search rules': 185, 'x field Search rules': 27, 'width field Search rules': width - 10,
      'frame top': 216, 'frame bottom': 579, 'x frame': 25, 'width frame': width - 6, 'first row': 234, 'x first check': 62,
      "A group's box turns all of its rules on or off. Select a rule to read what it checks.": 264,
      "x A group's box turns all of its rules on or off. Select a rule to read what it checks.": java ? 315 : 318 }, choose('Rules'));
    await check(t, mode, 'grammar-style', { ...tabs, 'frame top': 93, 'frame bottom': 343, 'x frame': 22, 'width frame': width, tools: 106, 'x Remove': 23,
      'No exceptions yet.\nAn exception comes from the quick fixes of a grammar warning.': 200.5 }, choose('Exceptions'));
    await check(t, mode, 'language-injections', { 'frame top': 47, 'frame bottom': 568, 'x frame': 22, 'width frame': width, tools: 60,
      'x Add': 23, 'x Remove': 49, 'x Edit': 75, 'x Duplicate': 101, 'x Enable Selected Injections': 127, 'x Disable Selected Injections': 153,
      'x Move to Project Scope': 179, 'x Import': 205, 'x Export': 231, header: 85.5, 'x Name': 52, 'x Language': 127, 'x Scope': 341, 'first row': 112,
      '1 injection, all built in': 576.5, 'end 1 injection, all built in': java ? 632 : 638 });
  }
});

test('Editor > Emmet, Copyright, Copyright > Formatting and Duplicates place their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-{emmet,copyright,copyright-formatting}-0278.json (page at 265) and orig-dg/settings-duplicates-0278.json (page at 259).
  await check(t, 'intellij', 'emmet', { 'Expand abbreviation with': 65.5, 'x Expand abbreviation with': 22,
    // The choice starts 9 px later than the original's 161: the name is that much wider in Rocketbrain's font.
    'combo Expand abbreviation with': 65, 'x combo Expand abbreviation with': 170, 'width combo Expand abbreviation with': 103 });
  await check(t, 'intellij', 'copyright', { 'Default project copyright:': 64, 'x Default project copyright:': 22,
    'combo Default project copyright:': 64, 'x combo Default project copyright:': 170, 'width combo Default project copyright:': 463,
    'frame top': 91, 'frame bottom': 558, 'x frame': 22, 'width frame': 611, tools: 104, 'x Add': 23, 'x Remove': 49, 'x Up': 75, 'x Down': 101,
    header: 129.5, 'x Scope': 23, 'x Copyright': 328, 'Nothing to show': 284,
    'Select Scopes to add new scopes or modify existing ones': 576.5, 'x Select Scopes to add new scopes or modify existing ones': 22 });
  await check(t, 'intellij', 'copyright-formatting', { '## Comment Type': 55.5, 'x ## Comment Type': 22,
    'Use block comment': 84.5, 'x Use block comment': 42, 'Prefix each line': 113.5, 'x Prefix each line': 66, 'Use line comment': 142.5,
    '## Relative Location': 191.5, 'Before other comments': 220.5, 'x Before other comments': 42, 'After other comments': 249.5,
    '## Borders': 55.5, 'x ## Borders': 312, 'Separator before': 89.5, 'x Separator before': 332,
    'field Separator before length': 90, 'x field Separator before length': 508, 'width field Separator before length': 72,
    'Separator after': 129.5, 'field Separator after length': 130, 'Separator:': 169.5, 'x Separator:': 331,
    'field Separator:': 170, 'x field Separator:': 393, 'width field Separator:': 50,
    Box: 204.5, 'x Box': 332, 'Add blank line before': 233.5, 'Add blank line after': 262.5,
    'code top': 281, 'code bottom': 587, 'x code': 20, 'width code': 615 });
  await check(t, 'datagrip', 'duplicates', { 'frame top': 45, 'frame bottom': 585, 'x frame': 22, 'width frame': 129, 'first row': 61,
    'Detect duplicates with different:': 61.5, 'x Detect duplicates with different:': 159,
    'Tag or attribute names': 86.5, 'x Tag or attribute names': 179, 'Attribute values': 115.5, Texts: 144.5 });
});

test('Editor > Emmet > HTML, CSS and JSX place their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-emmet-{html,css,jsx}-0280.json (page at 265, 611 wide). The BEM fields start 10 px later than the original's 232:
  // their names are that much wider in Rocketbrain's font.
  await check(t, 'intellij', 'emmet-html', { 'Enable XML/HTML Emmet': 53.5, 'x Enable XML/HTML Emmet': 18, 'Enable abbreviation preview': 82.5,
    'Enable automatic URL recognition while wrapping text with <a> tag': 111.5, 'Add edit point at the end of template': 140.5,
    'x Add edit point at the end of template': 18, '## BEM': 189.5, 'x ## BEM': 22,
    'Element separator in class names:': 223.5, 'x Element separator in class names:': 46, 'field Element separator in class names:': 224,
    'x field Element separator in class names:': 242, 'width field Element separator in class names:': 72,
    'Modifier separator in class names:': 263.5, 'field Modifier separator in class names:': 264, 'x field Modifier separator in class names:': 242,
    'Short element prefix:': 303.5, 'x Short element prefix:': 46, 'field Short element prefix:': 304, 'x field Short element prefix:': 242,
    '## Filters enabled by default': 358.5, 'x ## Filters enabled by default': 22, 'XSL tuning': 387.5, 'x XSL tuning': 42, 'Comment tags': 416.5,
    Escape: 445.5, 'Single line': 474.5, BEM: 503.5, 'x BEM': 42, 'Trim line markers': 532.5 });
  await check(t, 'intellij', 'emmet-css', { 'Enable CSS Emmet': 53.5, 'x Enable CSS Emmet': 18, 'Enable fuzzy search among CSS abbreviations': 82.5,
    "Enable expansion of unknown properties ('unknown' to 'unknown: ;')": 111.5, 'Auto insert css vendor prefixes': 140.5,
    'frame top': 161, 'frame bottom': 585, 'x frame': 22, 'width frame': 611, tools: 174, 'x Add': 23, 'x Remove': 49, header: 199.5,
    'x Property': 23, 'x -webkit': 122, 'x -moz': 221, 'x -ms': 320, 'x -o': 419, 'x -khtml': 519 });
  await check(t, 'intellij', 'emmet-jsx', { 'Enable JSX Emmet': 53.5, 'x Enable JSX Emmet': 18 });
});

test('Editor > TODO places its box and both tables where the originals do in both modes', { skip: runtime.skip }, async t => {
  // orig-idea/settings-todo-0281.json (page at 265, 611 wide) and orig-dg/settings-todo-0281.json (page at 259, 617 wide), the same inside.
  for (const mode of ['intellij', 'datagrip']) {
    const width = mode === 'intellij' ? 611 : 617;
    await check(t, mode, 'todo', { 'Treat indented text on the following lines as part of the same TODO': 53.5,
      'x Treat indented text on the following lines as part of the same TODO': 18, 'Patterns:': 82.5, 'x Patterns:': 22,
      'frame top': 97, 'frame bottom': 334, 'x frame': 22, 'width frame': width, tools: 110, 'x Add': 23, 'x Remove': 49, 'x Edit': 75,
      header: 135.5, 'x Icon': 23, 'x Case Sensitive': 60, 'x Pattern': 156, 'first row': 162, 'x first check': 100,
      'Filters:': 354.5, 'x Filters:': 22, 'frame top 2': 369, 'frame bottom 2': 585, 'width frame 2': width, 'tools 2': 382,
      'header 2': 407.5, 'x Name': 23, 'x Patterns': 156, 'No filters yet': 478 });
  }
});

test('Editor > Reader Mode, TextMate Bundles, Natural Languages and Spelling place their rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-*-0278.json (page at 265, 611 wide) and orig-dg/settings-*-0278.json (page at 259, 617 wide).
  for (const mode of ['intellij', 'datagrip']) {
    const java = mode === 'intellij', shift = java ? 0 : -29, width = java ? 611 : 617;
    await check(t, mode, 'reader-mode', {
      'Enable Reader mode': 55.5, 'x Enable Reader mode': 18,
      'For library code and files you cannot edit: shows the code in an easier-to-read form, as the options below set it.': 85,
      'x For library code and files you cannot edit: shows the code in an easier-to-read form, as the options below set it.': 46,
      'Show in Reader mode:': 122.5, 'x Show in Reader mode:': 46, 'Rendered documentation comments': 147.5, 'x Rendered documentation comments': 66,
      'Error and warning highlighting, inspection widget': 176.5, 'Font ligatures': 205.5, 'Increased line height': 234.5, 'x Increased line height': 66,
      'Increased by 1.2': 235.5, 'x Increased by 1.2': 217,
      ...(java ? { 'Code vision hints for usages, inheritors, and related problems': 263.5 } : {}),
      'Format code according to preferred style': 292.5 + shift, 'x Format code according to preferred style': 42,
      'Use active scheme: Default': 321.5 + shift, 'x Use active scheme: Default': 66, 'Choose scheme:': 356.5 + shift, 'x Choose scheme:': 66,
      'combo Choose scheme:': 356 + shift, 'x combo Choose scheme:': 185, 'width combo Choose scheme:': 132 });
    await check(t, mode, 'textmate-bundles', {
      'Add TextMate bundles here for languages that Rocketbrain has no built-in support for.': 53.5,
      'x Add TextMate bundles here for languages that Rocketbrain has no built-in support for.': 22,
      'frame top': 74, 'frame bottom': 585, 'x frame': 22, 'width frame': width, tools: 86.5, 'x Add': 23, 'x Remove': 49,
      'first row': 118, 'x first check': 28 });
    await check(t, mode, 'natural-languages', {
      'Languages:': 53.5, 'x Languages:': 22, 'frame top': 68, 'frame bottom': 218, 'x frame': 22, 'width frame': 350, tools: 205,
      'x Add': 23, 'x Remove': 49, 'first row': 87,
      "Configure 'Proofreading' inspections…": 238.5, "x Configure 'Proofreading' inspections…": 22,
      'Download language updates automatically': 300.5, 'x Download language updates automatically': 42,
      'Automatically fix simple issues as you type (e.g., convert hyphens to dashes)': 329.5, 'Use Oxford Spelling for British English': 358.5,
      'Enable AI agent specification analysis': 400.5, 'x Enable AI agent specification analysis': 42,
      'Looks for conflicting, unclear or missing points in a specification. Each check may use AI credits.': 430,
      'x Looks for conflicting, unclear or missing points in a specification. Each check may use AI credits.': 70 });
    await check(t, mode, 'spelling', {
      'Use single dictionary for saving words:': 61.5, 'x Use single dictionary for saving words:': 18,
      'combo Dictionary for saving words': 61, 'x combo Dictionary for saving words': 256, 'width combo Dictionary for saving words': 137,
      'Custom dictionaries (plain text word lists, hunspell):': 95.5, 'x Custom dictionaries (plain text word lists, hunspell):': 22,
      'frame top': 110, 'frame bottom': 221, 'x frame': 22, 'width frame': width, tools: 122.5,
      'x Add Custom Dictionaries': 23, 'x Remove custom dictionaries': 49, 'x Edit Custom Dictionary': 75,
      'Accepted words:': 241.5, 'x Accepted words:': 22, 'frame top 2': 256, 'frame bottom 2': 495, 'width frame 2': width, 'tools 2': 268.5,
      "Configure 'Spelling' inspection…": 515.5, "x Configure 'Spelling' inspection…": 22 });
  }
});

test('Appearance & Behavior > Data Editor and Viewer places its rows and preview grid where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-ab-data-editor-0277.json (page at 265) and orig-dg/settings-ab-data-editor-0277.json (page at 238), the same inside.
  for (const mode of ['intellij', 'datagrip']) {
    await check(t, mode, 'data-editor-appearance', {
      'Use custom font:': 53.5, 'x Use custom font:': 18, 'combo Font:': 88, 'x combo Font:': 43, 'width combo Font:': 272,
      'Size:': 88.5, 'x Size:': 328, 'field Size:': 89, 'x field Size:': 356, 'width field Size:': 50,
      'Line height:': 88.5, 'x Line height:': 419, 'field Line height:': 89, 'x field Line height:': 485, 'width field Line height:': 50,
      'Alternate row colors': 131.5, 'x Alternate row colors': 18, 'Show boolean values as:': 166.5, 'x Show boolean values as:': 22,
      'combo Show boolean values as:': 166, 'x combo Show boolean values as:': 157, 'width combo Show boolean values as:': 116,
      'grid top': 213, 'x grid': 23, 'grid head': 226.5, 'first grid row': 253.5, 'x first column': 56, 'grid row height': 27 });
  }
});

test('Appearance & Behavior > Accessibility places its rows where the originals do', { skip: runtime.skip }, async t => {
  // orig-idea/settings-accessibility-0274.json (page at 265) and orig-dg/settings-accessibility-0274.json (page at 251); DataGrip has no
  // Build finished, so its rows under Breakpoint hit sit 29 px higher.
  for (const [mode, shift] of [['intellij', 0], ['datagrip', 29]]) {
    await check(t, mode, 'accessibility', {
      '## Vision': 53.5, 'x ## Vision': 22, 'Zoom:': 87.5, 'x Zoom:': 46, 'combo Zoom:': 88, 'x combo Zoom:': 84, 'width combo Zoom:': 92,
      'Alt+Shift+= and Alt+Shift+Minus zoom in and out; Alt+Shift+0 goes back to 100%': 88.5,
      'x Alt+Shift+= and Alt+Shift+Minus zoom in and out; Alt+Shift+0 goes back to 100%': 185,
      'Use contrast scrollbars': 122.5, 'x Use contrast scrollbars': 42, 'Adjust colors for red-green vision deficiency': 151.5,
      'How it works': 151.5, 'x How it works': 324,
      'Needs a restart. Meant for protanopia and deuteranopia.': 173.5, 'x Needs a restart. Meant for protanopia and deuteranopia.': 70,
      '## Screen Reader Mode': 223.5, 'Support screen readers': 252.5, 'x Support screen readers': 42,
      'Applies at once': 253.5, 'x Applies at once': 205,
      'Sets the editor up for screen readers and lets the sounds below play.': 274.5,
      'Announce notifications with screen reader': 304.5, 'x Announce notifications with screen reader': 66,
      'Announcement mode:': 339.5, 'x Announcement mode:': 94,
      'combo Announcement mode:': 339, 'x combo Announcement mode:': 218, 'width combo Announcement mode:': 225,
      '## Sound Signals': 393.5, Events: 422.5, 'x Events': 42, 'Breakpoint hit': 451.5, 'x Breakpoint hit': 66,
      'tool Preview Sound: Breakpoint hit': 451, 'x tool Preview Sound: Breakpoint hit': 256,
      'Test results': 509.5 - shift, 'Status bar progress': 546.5 - shift, 'x Status bar progress': 42,
      'Code highlighting': 583.5 - shift, 'Warning under caret': 699.5 - shift, 'tool Preview Sound: Warning under caret': 699 - shift,
      'Diff view': 736.5 - shift, Conflict: 852.5 - shift, 'Editor gutter': 889.5 - shift, 'Breakpoint on current line': 918.5 - shift,
      'Editor code folding': 1042.5 - shift, 'Folded code under caret': 1100.5 - shift, 'x Folded code under caret': 66,
      'tool Preview Sound: Folded code under caret': 1100 - shift,
      ...(shift ? {} : { 'Build finished': 480.5 }) });
  }
});
