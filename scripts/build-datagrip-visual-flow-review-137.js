'use strict';

// Official-document review overlay only. It neither drives an installed app nor
// changes the canonical 216-feature or 46-screen denominator.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, 'docs', name), 'utf8'));
const first = read('datagrip-official-body-addendum-126.json');
const second = read('datagrip-official-body-addendum-127.json');
const topicOverlay = read('datagrip-official-topic-overlay-20261205.json');
const prior = read('official-user-flow-priority-overlay-136.json');
const contracts = read('requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json');
const rows = [...first.rows, ...second.rows];
const topicBySlug = new Map(topicOverlay.topics.map(topic => [topic.slug, topic]));
const contractIds = new Set(contracts.items.map(item => item.id));
const grouped = new Map();
const groupOf = row => row.mapping.existingCanonicalWorkflowGroupId || row.mapping.existingCandidateGroupId;
for (const row of rows) {
  assert.ok(groupOf(row), `Missing canonical workflow group: ${row.slug}`);
  assert.ok(topicBySlug.has(row.slug), `Missing official topic: ${row.slug}`);
  assert.equal(topicBySlug.get(row.slug).url, row.source.url);
  assert.equal(topicBySlug.get(row.slug).priorBodyReview.officialHtmlSha256, row.source.sha256);
  const group = grouped.get(groupOf(row)) || [];
  group.push(row);
  grouped.set(groupOf(row), group);
}
assert.equal(rows.length, 50);
assert.equal(grouped.size, 30);
const priorRows = prior.rows.filter(row => row.product === 'DataGrip');
const priorSlugs = new Set(priorRows.map(row => new URL(row.official.url).pathname.split('/').pop()));
const priorGroups = new Set(priorRows.map(row => {
  const slug = new URL(row.official.url).pathname.split('/').pop();
  const body = rows.find(item => item.slug === slug);
  assert.ok(body, `136 overlay slug missing from body review: ${slug}`);
  return groupOf(body);
}));
assert.equal(priorRows.length, 8);
assert.equal(priorGroups.size, 7);
const priorGroupSupportingArticles = rows.filter(row => priorGroups.has(groupOf(row)) && !priorSlugs.has(row.slug))
  .map(row => ({ existingCanonicalWorkflowGroupId: groupOf(row), url: row.source.url,
    title: row.title, articleBodySha256: row.source.sha256,
    disposition: 'supports-existing-136-flow-not-a-separate-user-flow' }));
assert.equal(priorGroupSupportingArticles.length, 5);

// One row per distinct workflow. The original articles are retained as
// supporting references, not counted as separate implemented screens.
const detail = {
  'DG-NEW-STRUCTURE-WINDOW': {
    primary: 'code-structure.html', priority: 1, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-010'],
    view: 'Structure View Options sort, DDL/DML/SELECT filters, group-by-type and dock state.',
    next: 'In the same SQL console and table editor, press Alt+7 and Ctrl+F12 separately; filter a statement, use View Options, execute its context action, press Escape, and reopen the tool window.'
  },
  'DG-NEW-CUSTOM-INSPECTIONS': {
    primary: 'creating-custom-inspections.html', priority: 2, adjacent: ['P0-SCREEN-020'],
    next: 'Open Settings > Editor > Inspections, add a structural search inspection with a public SQL sample, cancel once, then save a valid rule and inspect highlighting, invalid-template feedback and restart.'
  },
  'DG-NEW-REPAIR-IDE': {
    primary: 'repair-ide.html', priority: 1, adjacent: ['P0-SCREEN-020', 'P0-SCREEN-033'],
    next: 'From Ctrl+Shift+A launch Repair IDE on a disposable project, inspect each notification step and Everything Works Now, then test Files > Repair IDE on File and the separate Invalidate Caches dialog without deleting the user profile.'
  },
  'DG-NEW-LIGHTEDIT': {
    primary: 'lightedit-mode.html', priority: 2, adjacent: ['P0-SCREEN-033'],
    next: 'Open an unassociated public SQL file in LightEdit, edit/save and cancel Access full IDE once; then open it in a chosen project and check tab, file bytes and subsequent reopen.'
  },
  'DG-NEW-PLUGIN-MANAGEMENT': {
    primary: 'managing-plugins.html', priority: 2, adjacent: ['P0-SCREEN-020', 'P0-SCREEN-032'],
    next: 'Open Settings > Plugins, inspect Installed/Marketplace and the management gear, use a harmless local test archive or cancel its picker, then check enable/disable and required-plugin notice after restart.'
  },
  'DG-NEW-MULTICURSOR': {
    primary: 'multicursor.html', priority: 2, adjacent: ['P0-SCREEN-009'],
    next: 'In identical public SQL text, use Alt+Shift+click, Alt+J, Ctrl+Alt+Shift+J and column selection; type, undo, copy/paste, press Escape and compare caret positions and resulting bytes.'
  },
  'DG-NEW-COMPOUND-RUN': {
    primary: 'run-debug-multiple.html', priority: 3, adjacent: ['P0-SCREEN-005'],
    next: 'Open Run > Edit Configurations, add two harmless configurations to a Compound target, cancel then save; compare the Run popup, simultaneous processes, Before Launch order and reopen.'
  },
  'DG-NEW-FILE-SAVE-ACTIONS': {
    primary: 'saving-and-reverting-changes.html', priority: 1, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    next: 'Edit a disposable SQL file, press Ctrl+S, switch focus, then change autosave and Actions on Save settings; inspect dirty marker, disk bytes, Undo/Local History and behavior after restart.'
  },
  'DG-NEW-STRUCTURAL-SEARCH': {
    primary: 'structural-search-and-replace.html', priority: 2, adjacent: ['P0-SCREEN-037'],
    next: 'In a public SQL file open Structural Search, select a template, add a variable constraint, cancel, then find and replace a matching statement; compare invalid-pattern feedback and reopened template.'
  },
  'DG-NEW-QUICK-LISTS': {
    primary: 'settings-quick-lists.html', priority: 2, adjacent: ['P0-SCREEN-020'],
    next: 'Create a Quick List with two safe actions and a separator, reorder it, bind a key in Keymap, invoke from SQL editor, cancel an edit, then restart and inspect order.'
  },
  'DG-CAND-SPELLCHECKING': {
    primary: 'spellchecking.html', priority: 3, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    next: 'Put a typo in public SQL comments, invoke Alt+Enter, accept/suppress and configure a dictionary; run the scoped typo inspection and compare Problems and restart state.'
  },
  'DG-NEW-STICKY-LINES': {
    primary: 'sticky-lines.html', priority: 2, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    view: 'Editor or gutter context toggle, global/per-language setting, maximum parent lines and color.',
    next: 'Scroll a long public SQL file with nested statements, click a sticky line, toggle it from gutter and Settings, change the maximum, then reopen the file and compare placement.'
  },
  'DG-NEW-EDITOR-MACROS': {
    primary: 'using-macros-in-the-editor.html', priority: 3, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    next: 'Record two harmless SQL editor actions, stop, cancel the naming dialog once, name and replay it, bind a key, edit/delete the macro, then restart and inspect availability.'
  },
  'DG-NEW-PRINT-FILES': {
    primary: 'print.html', priority: 3, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-033'],
    next: 'Use File > Print on public SQL file, selected text and Files directory; inspect application and system dialogs, cancel each, then save to a disposable PDF and compare output.'
  },
  'DG-NEW-UPDATE-UX': {
    primary: 'settings-updates.html', priority: 2, adjacent: ['P0-SCREEN-020'],
    next: 'Open Settings > Appearance & Behavior > System Settings > Updates, inspect channel and Check Now, cancel a channel edit, and compare notification and restart without applying an update.'
  },
  'DG-NEW-ACCESSIBILITY': {
    primary: 'accessibility.html', priority: 2, adjacent: ['P0-SCREEN-020', 'P0-SCREEN-032'],
    view: 'View > Appearance > Zoom IDE and Accessibility settings must change actual text/focus/contrast.',
    next: 'In isolated first-run profiles, inspect screen-reader prompt and Accessibility settings, adjust Zoom IDE by menu and keyboard, cancel/reset, then restart and check persisted size and focus.'
  },
  'DG-NEW-TODO': {
    primary: 'todo-tool-window.html', priority: 2, adjacent: ['P0-SCREEN-020', 'P0-SCREEN-033'],
    view: 'TODO tabs, filter dropdown, Group by Project, Preview Source, single-click navigation and dock state.',
    next: 'Add two TODO patterns in a public SQL comment file, open View > Tool Windows > TODO, switch Project/Current File/Scope tabs, edit and cancel a filter, navigate F4 and reopen.'
  },
  'DG-NEW-CODE-FOLDING': {
    primary: 'code-folding-settings.html', priority: 2, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    next: 'Open Settings > Editor > General > Code Folding, change arrows and default folding, cancel then apply, reopen a public SQL file and inspect gutter arrows and collapsed ranges.'
  },
  'DG-NEW-INSPECTION-PROFILES': {
    primary: 'customizing-profiles.html', priority: 2, adjacent: ['P0-SCREEN-020'],
    next: 'In Settings > Editor > Inspections duplicate an IDE profile to project scope, cancel import/export pickers, switch profiles, reopen the project and inspect applied findings.'
  },
  'DG-NEW-DOCUMENTATION-WINDOW': {
    primary: 'documentation-tool-window.html', priority: 1, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    view: 'Documentation popup/tool-window view mode, pin/dock state, font and history.',
    next: 'On a SQL object press Ctrl+Q twice, use popup Open in Documentation Tool Window and View > Tool Windows > Documentation; change view mode, F4 to source, close and reopen.'
  },
  'DG-NEW-INLAY-HINTS': {
    primary: 'inlay-hints.html', priority: 2, adjacent: ['P0-SCREEN-009', 'P0-SCREEN-020'],
    view: 'Hint context menu and Settings > Editor > Inlay Hints category/style toggle must affect inline positions.',
    next: 'Open a public SQL query console with parameter and JOIN hints, right-click a hint, toggle a category in Settings, cancel/apply, and reopen to compare inline placement.'
  },
  'DG-CAND-LANGUAGE-REGION': {
    primary: 'language-and-region.html', priority: 3, adjacent: ['P0-SCREEN-020', 'P0-SCREEN-032'],
    next: 'In isolated first-run profiles inspect region prompt, change Settings > Language and Region, cancel then apply a supported region, restart and inspect visible language/region state.'
  },
  'DG-NEW-SMART-KEYS': {
    primary: 'settings-smart-keys.html', priority: 3, adjacent: ['P0-SCREEN-020'],
    next: 'In Settings > Editor > General > Smart Keys change one applicable SQL/editor option, cancel then apply, type in a public SQL file and compare paired-character behavior after restart.'
  }
};

// Static source routes are deliberately conservative. A path is evidence of an
// entry or bounded behavior, never of paired installed-product acceptance.
const sourceRoutes = {
  'DG-NEW-STRUCTURE-WINDOW': { assessment: 'owned-source-bounded',
    paths: ['src/db/sql-structure-vscode.js', 'desktop/keyboard-defaults.cjs'],
    symbols: ['registerSqlStructure', 'ctrl+f12'],
    note: 'SQL structure and a native Outline route exist; the original popup, statement action and View Options still need paired review.' },
  'DG-NEW-CUSTOM-INSPECTIONS': { assessment: 'partial-source-route',
    paths: ['src/db/sql-inspection-shortcut.js'], symbols: ['registerSqlInspectionShortcut'],
    note: 'A fixed SQL inspection route exists; user-authored inspection profiles and template dialogs were not found in the targeted path.' },
  'DG-NEW-REPAIR-IDE': { assessment: 'partial-source-route',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts', 'src/db/project-analysis-vscode.js'],
    symbols: ['projectAnalysis.invalidateAndRestart'],
    note: 'DataGrip Invalidate Caches is surfaced; the staged Repair IDE flow is currently routed for IntelliJ rather than Database mode.' },
  'DG-NEW-LIGHTEDIT': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip LightEdit window or projectless file-open route was found in package.json, src or desktop.' },
  'DG-NEW-PLUGIN-MANAGEMENT': { assessment: 'owned-source-bounded',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts'], symbols: ['renderPluginPage'],
    note: 'A Plugins settings page exists; marketplace, archive and restart outcomes require installed review.' },
  'DG-NEW-MULTICURSOR': { assessment: 'partial-source-route',
    paths: ['desktop/keyboard-defaults.cjs'], symbols: ['editor.action.toggleColumnSelection'],
    note: 'Pinned native editor selection keys exist; the DataGrip caret menu and full multi-caret results were not reviewed.' },
  'DG-NEW-COMPOUND-RUN': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip Compound run configuration dialog route was found in package.json, src or desktop.' },
  'DG-NEW-FILE-SAVE-ACTIONS': { assessment: 'partial-source-route',
    paths: ['desktop/keyboard-defaults.cjs'], symbols: ['workbench.action.files.saveAll'],
    note: 'Native Save All is pinned; DataGrip-specific autosave, Actions on Save and Local History flow was not established.' },
  'DG-NEW-STRUCTURAL-SEARCH': { assessment: 'partial-source-route',
    paths: ['src/java/source-analysis-vscode.js', 'package.json'], symbols: ['rocketbrain.java.structuralSearch'],
    note: 'Java structural search exists; a SQL Structural Search or Replace template dialog was not found.' },
  'DG-NEW-QUICK-LISTS': { assessment: 'owned-source-bounded',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts'], symbols: ['renderQuickListsPage'],
    note: 'Quick Lists settings and a popup route exist; action placement and configured key behavior still need paired review.' },
  'DG-CAND-SPELLCHECKING': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip spelling intention, dictionary settings or scoped typo inspection route was found in package.json, src or desktop.' },
  'DG-NEW-STICKY-LINES': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip Sticky Lines settings or editor/gutter toggle route was found in package.json, src or desktop.' },
  'DG-NEW-EDITOR-MACROS': { assessment: 'partial-source-route',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts'], symbols: ["'Macros'"],
    note: 'Keymap groups recognize a Macros category; recording, naming, replay and edit routes were not found.' },
  'DG-NEW-PRINT-FILES': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip File > Print dialog route was found in package.json, src or desktop.' },
  'DG-NEW-UPDATE-UX': { assessment: 'owned-source-bounded',
    paths: ['src/desktop-updater-vscode.js', 'desktop/workbench/rocketbrainTitlebar.ts'],
    symbols: ['rocketbrain.desktop.checkForUpdates'],
    note: 'Rocketbrain update check and settings exist; JetBrains channel, ignored versions and popup flow are not established.' },
  'DG-NEW-ACCESSIBILITY': { assessment: 'partial-source-route',
    paths: ['desktop/keyboard-defaults.cjs'], symbols: ['editor.action.accessibilityHelp'],
    note: 'Native accessibility help is allowed; DataGrip first-run prompt and dedicated settings are not established.' },
  'DG-NEW-TODO': { assessment: 'owned-source-bounded',
    paths: ['src/db/todo-vscode.js', 'package.json'], symbols: ['registerDataGripTodo'],
    note: 'A DataGrip TODO view and commands exist; four-tab layout, filter popup and source preview need paired review.' },
  'DG-NEW-CODE-FOLDING': { assessment: 'owned-source-bounded',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts'], symbols: ['editor-code-folding'],
    note: 'Database-mode Code Folding settings are present; actual editor arrows and first-open folding need installed review.' },
  'DG-NEW-INSPECTION-PROFILES': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip inspection-profile copy/import/export route was found in package.json, src or desktop.' },
  'DG-NEW-DOCUMENTATION-WINDOW': { assessment: 'owned-source-bounded',
    paths: ['src/db/sql-documentation-vscode.js', 'package.json'], symbols: ['registerSqlDocumentation'],
    note: 'SQL Documentation view and commands exist; popup-to-tool-window transition, history and docking need paired review.' },
  'DG-NEW-INLAY-HINTS': { assessment: 'owned-source-bounded',
    paths: ['src/db/sql-inlay-hints-vscode.js', 'desktop/workbench/rocketbrainTitlebar.ts'],
    symbols: ['registerSqlInlayHints'],
    note: 'SQL inlay-hint provider and settings exist; query-console eligibility and menu placement need paired review.' },
  'DG-CAND-LANGUAGE-REGION': { assessment: 'no-dedicated-route-found', paths: [],
    note: 'No DataGrip first-run region prompt or Language and Region settings route was found in package.json, src or desktop.' },
  'DG-NEW-SMART-KEYS': { assessment: 'owned-source-bounded',
    paths: ['desktop/workbench/rocketbrainTitlebar.ts'], symbols: ['editor-smart-keys'],
    note: 'Database-mode Smart Keys settings exist with an explicit limitation note; editor effects need paired review.' }
};

assert.equal(Object.keys(detail).length, 23);
const missing = [...grouped.keys()].filter(id => !priorGroups.has(id) && !detail[id]);
assert.deepEqual(missing, []);
for (const id of priorGroups) assert.ok(!detail[id], `Already in 136: ${id}`);

function documented(row, key, alternate) {
  return row.documented[key] ?? (alternate ? row.documented[alternate] : null);
}
const flows = Object.entries(detail).map(([id, spec], index) => {
  const group = grouped.get(id);
  assert.ok(group?.length, `Unknown group ${id}`);
  const primary = group.find(row => row.slug === spec.primary);
  assert.ok(primary, `Primary article absent: ${id}`);
  for (const linked of spec.adjacent) assert.ok(contractIds.has(linked), `Unknown P0 ID: ${linked}`);
  const source = sourceRoutes[id] || { assessment: 'unknown-current-source',
    paths: [], note: 'No bounded source route was established in this review.' };
  assert.ok(['owned-source-bounded', 'host-route-bounded', 'partial-source-route',
    'no-dedicated-route-found', 'unknown-current-source'].includes(source.assessment));
  for (const file of source.paths) assert.ok(fs.existsSync(path.join(root, file)), `Missing path ${file}`);
  for (const symbol of source.symbols || []) {
    assert.ok(source.paths.some(file => fs.readFileSync(path.join(root, file), 'utf8').includes(symbol)),
      `Missing source symbol ${symbol} for ${id}`);
  }
  return {
    id: `DG-FLOW-137-${String(index + 1).padStart(2, '0')}`,
    product: 'DataGrip',
    title: primary.title,
    priority: spec.priority,
    traceability: {
      existingCanonicalWorkflowGroupId: id,
      adjacentSelectedP0ScreenIds: spec.adjacent,
      existingSupplementalScreenCandidateIds: [...new Set(group.flatMap(row => row.mapping.existingScreenCandidateIds || []))],
      canonicalDenominatorDelta: 0,
      dedupe: 'One user flow across the listed official articles; these are existing workflow candidates, not newly accepted screens.'
    },
    official: group.map(row => ({
      url: row.source.url, title: row.title, articleBodySha256: row.source.sha256,
      localBodyReview: row === primary ? 'primary' : 'supporting'
    })),
    referenceFlow: {
      entry: documented(primary, 'entry'),
      action: documented(primary, 'action'),
      popupOrDialog: documented(primary, 'popupOrDialog', 'popupOrSetting'),
      cancel: documented(primary, 'cancel'),
      error: documented(primary, 'error'),
      success: documented(primary, 'success'),
      restartOrPersistence: documented(primary, 'restartOrPersistence'),
      viewCustomization: spec.view || null,
      unknownFieldRule: 'A null field is not documented in the selected primary article and requires paired installed review.'
    },
    currentSource: { ...source, evidenceKind: 'static-source-review-only' },
    installedProof: {
      original: 'not-observed-for-this-flow',
      rocketbrain: 'not-observed-for-this-flow',
      pairedAcceptedGates: 0
    },
    nextPairedInput: spec.next
  };
});
const counts = {
  reviewedOfficialBodyArticles: 50,
  groupedUserFlows: grouped.size,
  alreadyPrioritizedGroups136: priorGroups.size,
  alreadyPrioritizedArticles136: priorRows.length,
  supportingArticlesForPriorGroups: priorGroupSupportingArticles.length,
  thisBatchFlows: flows.length,
  thisBatchOfficialArticles: flows.reduce((n, row) => n + row.official.length, 0),
  sourceAssessment: flows.reduce((acc, row) => {
    acc[row.currentSource.assessment] = (acc[row.currentSource.assessment] || 0) + 1;
    return acc;
  }, {}),
  canonicalDenominatorDelta: 0,
  pairedInstalledAcceptedGates: 0
};
assert.equal(flows.length, 23);
assert.equal(counts.thisBatchOfficialArticles, 37);
assert.deepEqual(counts.sourceAssessment, {
  'owned-source-bounded': 9,
  'partial-source-route': 7,
  'no-dedicated-route-found': 7
});
const output = {
  schemaVersion: 1, asOf: '2026-12-06', product: 'DataGrip 2026.3',
  purpose: 'Dedupe official user-visible UI flows and specify next original-to-Rocketbrain installed inputs.',
  inputs: [
    'docs/datagrip-official-body-addendum-126.json',
    'docs/datagrip-official-body-addendum-127.json',
    'docs/datagrip-official-topic-overlay-20261205.json',
    'docs/official-user-flow-priority-overlay-136.json',
    'docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json'
  ],
  boundary: 'Official article body notes and static Rocketbrain source only. No installed original or Rocketbrain GUI was driven; no JetBrains code/resources were inspected.',
  counts, priorGroupSupportingArticles, flows
};
const json = JSON.stringify(output, null, 2) + '\n';
const table = flows.map(row => {
  const link = `[${row.title}](${row.official.find(article => article.localBodyReview === 'primary').url})`;
  const entry = row.referenceFlow.entry?.replaceAll('|', '\\|') || '원문 미기재';
  const popup = row.referenceFlow.popupOrDialog?.replaceAll('|', '\\|') || '원문 미기재';
  return `| ${row.id} | ${link} | ${entry} | ${popup} | ${row.currentSource.assessment} | ${row.traceability.existingCanonicalWorkflowGroupId} |`;
}).join('\n');
const markdown = `# DataGrip 공식 화면 흐름 후속 대조 — 137

기존 [본문 검토 126](datagrip-official-body-addendum-126.json)·[127](datagrip-official-body-addendum-127.json)의 공식 문서 50개를 사용자 동작 30개로 묶었다. [136 우선 원장](official-user-flow-priority-overlay-136.md)의 7개 그룹·8개 문서를 빼고 **23개 흐름·37개 문서**를 아래에 정리했다. 남은 5개 문서는 이미 선택된 7개 그룹의 보조 자료로 매핑했다. 557개 전체 문서의 완전한 설치본 관찰을 뜻하지 않는다. 정식 화면 분모 증가 **0**, 원본·Rocketbrain 설치본 동일 입력 수락 **0**이다.

각 행의 진입 위치·대화창은 해당 공식 문서의 검토 기록이며, 현재 코드 상태는 정적 소스 판단이다. 취소·오류·재시작이 원문에서 불분명하면 JSON의 해당 필드를 null로 두고 nextPairedInput에 검사를 지정했다. 원본과 설치본을 실제로 같은 상태에서 조작한 뒤에만 7개 관문을 따로 수락한다. View 설정으로 바뀌는 도구창 위치·필터·표시·재시작 결과는 해당 JSON 행의 viewCustomization과 다음 입력에 포함했다.

| ID | 공식 문서 흐름 | 진입 위치 | 팝업·화면 | 현재 소스 | 기존 사용자 흐름 |
| --- | --- | --- | --- | --- | --- |
${table}

다음 동일 입력은 [JSON 원장](datagrip-visual-flow-review-137.json)의 nextPairedInput에 흐름별로 적었다. Windows 잠금 해제 완료 통지 전에는 Craft Anything CLI로 원본·Rocketbrain에 입력하지 않는다. 기업 프로젝트·자격 증명이 보이는 화면은 캡처하지 않는다.
`;
const files = [
  ['datagrip-visual-flow-review-137.json', json],
  ['datagrip-visual-flow-review-137.md', markdown]
];
if (process.argv.includes('--check')) {
  for (const [name, content] of files) {
    assert.equal(fs.readFileSync(path.join(root, 'docs', name), 'utf8'), content, `Review drift: ${name}`);
  }
  console.log(JSON.stringify(counts));
} else {
  for (const [name, content] of files) fs.writeFileSync(path.join(root, 'docs', name), content);
  console.log(JSON.stringify(counts));
}
