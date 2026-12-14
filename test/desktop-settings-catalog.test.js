'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const test = require('node:test');

const load = name => {
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench', name.replace(/^\.\//, '').replace(/\.js$/, '.ts')), 'utf8');
  const moduleScope = { module: { exports: {} }, require: load };
  moduleScope.exports = moduleScope.module.exports;
  vm.runInNewContext(transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' }).code, moduleScope);
  return moduleScope.module.exports;
};
const catalog = load('./rocketbrainSettingsCatalog.js');

test('Settings catalog retains the actual tree paths and caller-owned layout keys', () => {
  const pages = catalog.createSettingsPages({
    mainMenuPlacementStorageKey: 'layout.mainMenu',
    keepPopupsOpenForToggleItemsStorageKey: 'layout.popupToggles',
    hideToolWindowsOnEditorTabDoubleClickStorageKey: 'layout.doubleClick',
  });
  const byId = id => pages.find(page => page.id === id);
  assert.deepEqual(Array.from(byId('file-types').path), ['Editor', 'File Types']);
  assert.deepEqual(Array.from(byId('menus-toolbars').path), ['Appearance & Behavior', 'Menus and Toolbars']);
  assert.deepEqual(Array.from(byId('file-colors').path), ['Appearance & Behavior', 'File Colors']);
  assert.equal(byId('appearance').fields.find(field => field.label === 'Main menu').key, 'layout.mainMenu');
  assert.equal(byId('appearance').fields.find(field => field.label === 'Keep popups open for toggle items').key,
    'layout.popupToggles');
  assert.equal(byId('advanced-settings').fields.find(field => field.label.includes('Hide All Tool Windows')).key,
    'layout.doubleClick');
});

test('Quick Lists and File Colors keep normalization and reject ambiguous stored state', () => {
  const quick = catalog.readQuickLists([{ id: 'ql-test-1234', name: '  Review  ', description: '  Tools  ', items: [
    { command: 'workbench.action.files.save' },
    { command: `${catalog.quickListCommandPrefix}ql-test-1234` },
    { separator: true },
  ] }]);
  assert.equal(quick.length, 1);
  assert.equal(quick[0].name, 'Review');
  assert.deepEqual(Array.from(quick[0].items, item => item.command || 'separator'),
    ['workbench.action.files.save', 'separator']);
  const stored = { enabled: true, editorTabs: true,
    associations: [{ scopeId: 'scope:api', color: '#AABBCC' }] };
  const colors = catalog.readFileColors(JSON.stringify(stored));
  assert.equal(colors.associations[0].color, '#aabbcc');
  assert.equal(colors.projectView, true, 'a state saved before 0.287.0 colors the Project view');
  // The originals list every scope under Add again, so a scope can have more than one row.
  stored.associations.push({ scopeId: 'scope:api', color: 'rose' }, { scopeId: 'files', color: 'blue' });
  assert.deepEqual(Array.from(catalog.readFileColors(JSON.stringify(stored)).associations, item => item.scopeId + ' ' + item.color),
    ['scope:api #aabbcc', 'scope:api rose', 'project-files blue'], 'the former Files scope is Project Files');
  // A state that cannot be read starts over with the rows of the original.
  stored.associations.push({ scopeId: 'elsewhere', color: 'blue' });
  const rows = mode => Array.from(catalog.readFileColors(JSON.stringify(stored), mode).associations, item => item.scopeId + ' ' + item.color);
  assert.deepEqual(rows('java'), ['non-project yellow', 'tests green']);
  assert.deepEqual(rows('database'), ['non-project yellow']);
});

test('Settings pages follow the recorded IntelliJ IDEA and DataGrip tree order', () => {
  const pages = catalog.createSettingsPages({ mainMenuPlacementStorageKey: 'a', keepPopupsOpenForToggleItemsStorageKey: 'b',
    hideToolWindowsOnEditorTabDoubleClickStorageKey: 'c' });
  const ordered = mode => Array.from(catalog.orderSettingsPages(pages.filter(page => (!page.mode || page.mode === mode) &&
    !page.newProjectOnly), mode), page => page.id);
  const colors = mode => ['color-scheme:', ...load('./rocketbrainColorSchemeData.js').colorSchemePageOrder[mode].map(name => `color-scheme:${name}`)];
  const styles = (...names) => names.map(name => `code-style:${name}`);
  const recorded = (group, ...names) => names.map(name => `recorded:${group} > ${name}`);
  // orig-idea/settings-tree-0226.json: Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Build, Execution,
  // Deployment, Languages & Frameworks, ..., Advanced Settings. The Database pages the original does not list come last.
  assert.deepEqual(ordered('java'), ['appearance', 'accessibility', 'menus-toolbars', 'system-settings-java', 'data-sharing', 'date-formats', 'http-proxy',
    'language-region', 'passwords', 'process-elevation', 'server-certificates', 'updates', 'file-colors', 'file-scopes', 'notifications', 'data-editor-appearance', 'quick-lists', 'required-plugins', 'trusted-locations',
    'path-variables', 'presentation-assistant', 'keymap',
    'editor-general', 'editor-auto-import', 'editor-appearance', 'editor-breadcrumbs', 'code-completion', 'code-completion-popup', 'code-completion-inline', 'editor-code-folding', 'editor-console', 'editor-tabs', 'editor-gutter-icons', 'editor-postfix-completion', 'editor-smart-keys',
    ...recorded('Editor > General > Smart Keys', 'YAML', 'JSON', 'Markdown', 'HTML/CSS', 'JavaScript'), 'editor-sticky-lines', 'editor-code-editing', 'editor-font', ...colors('java'), 'editor-code-style',
    ...styles('Java', 'Kotlin', 'EditorConfig', 'Gradle Declarative Configuration', 'Groovy', 'HTML', 'HTTP Request', 'JavaScript', 'JSON', 'Markdown', 'Mermaid', 'Properties',
      'Shell Script', 'Style Sheets > CSS', 'TOML', 'TypeScript', 'XML', 'YAML'), 'code-style-other', 'editor-inspections', 'file-templates', 'file-encodings', 'editor-live-templates', 'file-types', 'copyright', 'recorded:Editor > Copyright > Copyright Profiles', 'copyright-formatting',
    ...recorded('Editor > Copyright > Formatting', 'CSS', 'DTD', 'Groovy', 'HTML', 'Java', 'JavaScript', 'Kotlin', 'Properties', 'Shell Script', 'SPI', 'SVG', 'TypeScript', 'XHTML', 'XML'),
    'editor-inlay-hints-java', 'emmet', 'emmet-css', 'emmet-html', 'emmet-jsx', 'editor-intentions-java', 'language-injections', 'recorded:Editor > Language Injections > Advanced', 'natural-languages', 'grammar-style', 'spelling', 'reader-mode', 'textmate-bundles', 'todo', 'plugins', 'vcs-changelists', 'vcs-commit', 'vcs-confirmation-java', 'version-control', 'vcs-file-status-colors', 'vcs-issue-navigation', 'vcs-shelf', 'git',
    'github-accounts', 'recorded:Version Control > GitLab', 'recorded:Build, Execution, Deployment > Build Tools', 'build-tools-maven',
    'recorded:Build, Execution, Deployment > Build Tools > Maven > Archetype Catalogs', 'recorded:Build, Execution, Deployment > Build Tools > Maven > Ignored Files',
    'build-tools-maven-importing', 'recorded:Build, Execution, Deployment > Build Tools > Maven > Repositories',
    'build-tools-maven-runner', 'recorded:Build, Execution, Deployment > Build Tools > Maven > Running Tests', 'build-tools-gradle',
    'recorded:Build, Execution, Deployment > Build Tools > Gant', 'recorded:Build, Execution, Deployment > Compiler',
    'recorded:Build, Execution, Deployment > Compiler > Annotation Processors', 'recorded:Build, Execution, Deployment > Compiler > Excludes',
    'recorded:Build, Execution, Deployment > Compiler > Groovy Compiler', 'recorded:Build, Execution, Deployment > Compiler > Java Compiler',
    'recorded:Build, Execution, Deployment > Compiler > Kotlin Compiler', 'recorded:Build, Execution, Deployment > Compiler > RMI Compiler',
    'recorded:Build, Execution, Deployment > Compiler > Validation', 'recorded:Build, Execution, Deployment > Coverage', 'recorded:Build, Execution, Deployment > Debugger',
    'recorded:Build, Execution, Deployment > Debugger > Async Stack Traces', 'recorded:Build, Execution, Deployment > Debugger > Data Views',
    'recorded:Build, Execution, Deployment > Debugger > Data Views > Java', 'recorded:Build, Execution, Deployment > Debugger > Data Views > Java Type Renderers',
    'recorded:Build, Execution, Deployment > Debugger > Data Views > JavaScript', 'recorded:Build, Execution, Deployment > Debugger > HotSwap',
    'recorded:Build, Execution, Deployment > Debugger > Stepping', 'recorded:Build, Execution, Deployment > Docker',
    'recorded:Build, Execution, Deployment > Docker > Console', 'recorded:Build, Execution, Deployment > Docker > Docker Compose',
    'recorded:Build, Execution, Deployment > Docker > Docker Registry', 'recorded:Build, Execution, Deployment > Remote Jar Repositories',
    ...recorded('Languages & Frameworks', 'JavaFX', 'JavaScript', 'JavaScript > Code Quality Tools', 'JavaScript > Code Quality Tools > ESLint', 'JavaScript > Code Quality Tools > JSHint',
      'JavaScript > Libraries', 'JavaScript > Prettier', 'JavaScript > Storybook', 'JavaScript > Vite', 'JavaScript > Webpack', 'JavaScript Runtime', 'JVM Logging', 'Kotlin',
      'Kotlin > Kotlin Scripting', 'Ktor', 'Language Servers', 'Lombok', 'Markdown', 'Mermaid', 'OpenAPI Specifications', 'Schemas and DTDs', 'Schemas and DTDs > Default XML Schemas',
      'Schemas and DTDs > JSON Schema Mappings', 'Schemas and DTDs > Remote JSON Schemas', 'Schemas and DTDs > XML Catalog', 'Style Sheets', 'Style Sheets > Stylelint',
      'Template Data Languages', 'TypeScript', 'TypeScript > TSLint', 'XSLT', 'XSLT File Associations'), 'java',
    ...recorded('AI', 'Air', 'Air > Accounts', 'Air > Sessions', 'Air > Agent UI', 'Air > Chat', 'Air > MCP Servers', 'Air > Code Notes', 'Air > Commit Message',
      'Air > Worktree', 'MCP Server', 'MCP Server > Exposed Tools', 'Skills'),
    'actions-on-save-java', 'recorded:Tools > Compose Resources', 'csv-formats-java', 'recorded:Tools > Diagrams', 'recorded:Tools > Diff & Merge',
    'recorded:Tools > Diff & Merge > External Diff Tools', 'recorded:Tools > External Tools', 'recorded:Tools > Features Suggester', 'recorded:Tools > Features Trainer',
    'recorded:Tools > HTTP Client', 'recorded:Tools > Qodana', 'recorded:Tools > Shared Indexes', 'recorded:Tools > Startup Tasks', 'tools-terminal',
    'recorded:Tools > Web Browsers and Preview', 'recorded:Tools > XPath Viewer', 'recorded:Backup and Sync', 'advanced-settings', 'database-query-execute',
    'data-editor-viewer']);
  // orig-dg/settings-tree-0226.json: Database first, then Appearance & Behavior, Keymap, Editor, Plugins, Version Control,
  // Advanced Settings. DataGrip has no Java or Build Tools pages.
  assert.deepEqual(ordered('database'), ['database-query-execute', 'database-output-results', 'database-user-parameters',
    'data-editor-viewer', 'database-explorer', 'database-csv-formats', 'database-ai-tools', 'database-query-files', 'database-sql-dialects',
    'database-sql-resolution-scopes', 'database-other', 'appearance', 'accessibility', 'menus-toolbars',
    'system-settings-datagrip', 'data-sharing', 'date-formats', 'http-proxy', 'kerberos', 'language-region', 'passwords',
    'server-certificates', 'updates', 'file-colors', 'file-scopes', 'notifications',
    'data-editor-appearance', 'quick-lists', 'required-plugins', 'trusted-locations', 'path-variables', 'presentation-assistant', 'keymap', 'editor-general', 'editor-auto-import', 'editor-appearance', 'editor-breadcrumbs', 'code-completion', 'code-completion-popup', 'code-completion-inline', 'editor-code-folding', 'editor-tabs', 'editor-gutter-icons', 'editor-output-console', 'editor-postfix-completion', 'editor-smart-keys',
    ...recorded('Editor > General > Smart Keys', 'YAML', 'JSON', 'Markdown', 'HTML/CSS'), 'recorded:database:Editor > General > Smart Keys > SQL', 'editor-sticky-lines', 'editor-code-editing',
    'editor-font', ...colors('database'), 'editor-code-style', 'sql-code-style',
    ...styles('SQL > SQL:2016, Generic', 'SQL > Apache Derby', 'SQL > Db2', 'SQL > H2', 'SQL > HSQLDB', 'SQL > MS SQL Server, MS Azure', 'SQL > MySQL, MariaDB', 'SQL > Oracle',
      'SQL > PostgreSQL, Greenplum, Redshift', 'SQL > SQLite', 'SQL > Sybase ASE', 'HTML', 'JSON', 'Markdown', 'Mermaid', 'XML', 'YAML'), 'code-style-other', 'editor-inspections', 'file-templates', 'file-encodings', 'editor-live-templates', 'file-types', 'editor-inlay-hints-database', 'duplicates', 'editor-intentions-database', 'language-injections', 'natural-languages', 'grammar-style', 'spelling', 'reader-mode', 'textmate-bundles', 'todo', 'plugins', 'vcs-changelists', 'vcs-commit', 'vcs-confirmation-datagrip', 'version-control', 'vcs-file-status-colors', 'vcs-issue-navigation', 'vcs-shelf', 'git',
    ...recorded('database:Languages', 'Markdown', 'Mermaid', 'Schemas and DTDs', 'Schemas and DTDs > Default XML Schemas', 'Schemas and DTDs > JSON Schema Mappings',
      'Schemas and DTDs > Remote JSON Schemas', 'Schemas and DTDs > XML Catalog', 'XSLT', 'XSLT File Associations'),
    // The pages DataGrip shows as IntelliJ IDEA does are one page for both.
    ...recorded('AI', 'Air', 'Air > Accounts', 'Air > Sessions', 'Air > Agent UI', 'Air > Chat', 'Air > MCP Servers', 'Air > Code Notes', 'Air > Commit Message', 'Air > Worktree', 'MCP Server',
      'MCP Server > Exposed Tools', 'Skills').map(id => /Agent UI|Commit|Worktree|MCP Server( >|$)/.test(id) ? id : id.replace('recorded:', 'recorded:database:')),
    'recorded:database:Tools > Build Tools', 'actions-on-save-datagrip', 'recorded:database:Tools > Coverage', 'recorded:database:Tools > Debugger',
    'recorded:database:Tools > Debugger > Data Views', 'recorded:database:Tools > Debugger > Stepping', 'recorded:database:Tools > Diagrams', 'recorded:Tools > Diff & Merge',
    'recorded:Tools > Diff & Merge > External Diff Tools', 'recorded:Tools > External Tools', 'recorded:Tools > Features Suggester',
    'recorded:database:Tools > Features Trainer', 'recorded:database:Tools > Rsync', 'recorded:database:Tools > SSH Configurations', 'tools-terminal',
    'recorded:Tools > Web Browsers and Preview', 'recorded:Tools > XPath Viewer', 'recorded:Backup and Sync', 'advanced-settings']);
  // A page the original does not have goes after the rows of its nearest recorded group.
  assert.deepEqual(Array.from(catalog.orderSettingsPages([{ path: ['Editor', 'Extra'] }, { path: ['Keymap'] },
    { path: ['Editor', 'General'] }, { path: ['Elsewhere'] }], 'java'), page => page.path.join(' > ')),
  ['Keymap', 'Editor > General', 'Editor > Extra', 'Elsewhere']);
});
