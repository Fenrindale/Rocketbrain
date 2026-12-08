import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const official = JSON.parse(readFileSync(path.join(root, 'docs/datagrip-35-acceptance-backlog-158.json'), 'utf8'));
const baseCommit = 'aa219ec682ffc1284042a10ac70aa5f872715fa3';
const e = (file, anchor, role) => ({ file, anchor, role });
const t = (file, anchor) => ({ file, anchor });
const row = (id, status, actualEntry, scope, missing, sourceEvidence = [], testEvidence = [], hostRoute = '') =>
  ({ id, status, actualEntry, scope, missing, sourceEvidence, testEvidence, hostRoute,
    observed: { original: false, installed: false, paired: false } });

// A source/test anchor proves the named code or check exists in this snapshot.
// It does not prove a running installed application, a passed test run, or UI parity.
const rows = [
  row('DG-NEW-GRID-CELL-EXPRESSION', 'partial', 'Data Editor cell context menu > Edit as SQL Expression / Set SQL Expression; selected-cell quick actions',
    'MySQL/MariaDB table and query-result grids', 'Other DBMS and original popup placement need further review. The 0.156.2 MariaDB pair tested ordinary cell edits, not SQL expression mode.',
    [e('src/ui/results.js', 'Edit as SQL Expression', 'menu'), e('src/db/grid.js', 'function sqlExpression', 'implementation'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', 'quick-actions-popup-toolbar', 'settings')],
    [t('test/table-direct-cell-ui.test.js', 'cell context and Value Editor expose SQL expression mode'),
      t('test/data-editor-quick-actions.test.js', 'selected grid cells reveal contextual quick actions')]),
  row('DG-NEW-DROP-OBJECT', 'partial', 'Database Explorer table/view > Object Actions > Drop or Delete > Confirm Drop',
    'Current MySQL/MariaDB table/view; guarded one or multiple selection', 'Other object kinds and DBMS, plus installed dialog placement, need further review.',
    [e('package.json', 'rocketbrain.db.explorer.drop', 'menu'), e('desktop/keyboard-defaults.cjs', "['delete', 'rocketbrain.db.explorer.drop'", 'key-route'),
      e('src/db/database-explorer-actions-vscode.js', 'rocketbrain.desktop.confirmDropDialog', 'command'),
      e('desktop/workbench/rocketbrainTitlebar.ts', 'private confirmDropDialog', 'dialog')],
    [t('test/database-explorer-context.test.js', 'Confirm Drop is reached from Object Actions or Delete'),
      t('test/confirm-drop.test.js', 'batch Confirm Drop keeps one exact statement'),
      t('test/desktop-keyboard-defaults.test.js', "resolves('delete', database), 'rocketbrain.db.explorer.drop'")]),
  row('DG-NEW-PROJECT-ANALYSIS', 'partial', 'Processes dialog/status; Files exclusion menu; Restart Project Analysis',
    'Bounded attached SQL-file analysis in DataGrip mode', 'All original restart triggers, plugin/branch change behavior and exact process UI need further review.',
    [e('src/db/project-analysis-vscode.js', 'registerDataGripProjectAnalysis', 'implementation'),
      e('desktop/workbench/rocketbrainTitlebar.ts', "dialog.setAttribute('aria-label', 'Processes')", 'dialog'),
      e('package.json', 'rocketbrain.db.projectAnalysis.excludeFolder', 'menu')],
    [t('test/datagrip-project-analysis-vscode.test.js', 'DataGrip project analysis indexes real SQL files')]),
  row('DG-NEW-SQL-EXTRACT-REFACTOR', 'partial', 'SQL selection > Refactor > Subquery as CTE; Refactor This',
    'Bounded MySQL/MariaDB derived-table CTE extraction', 'Extract Routine entry/dialog was not found in the scoped source search; provider-specific table-function extraction needs further review.',
    [e('package.json', 'rocketbrain.sql.extractSubqueryAsCte', 'menu'),
      e('src/db/sql-refactoring-vscode.js', "['rocketbrain.sql.extractSubqueryAsCte'", 'command'),
      e('src/db/sql-subquery-cte.js', 'function prepareSubqueryAsCte', 'implementation')],
    [t('test/sql-subquery-cte.test.js', 'extracts one top-level derived SELECT'),
      t('test/integration/sql-subquery-cte-live.test.js', 'owned MySQL or MariaDB returns the same rows')]),
  row('DG-NEW-SMART-KEYS', 'partial', 'Settings > Editor > General > Smart Keys',
    'Three Code OSS editor settings for brackets, quotes and surrounding', 'Other DataGrip Smart Keys options and behavior need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'editor-smart-keys'", 'settings')],
    [t('test/desktop-workbench.test.js', "page: 'editor-smart-keys'")]),
  row('DG-NEW-INLAY-HINTS', 'partial', 'Settings > Editor > Inlay Hints; SQL editor hints',
    'MySQL/MariaDB INSERT VALUES column-name hints', 'Other DataGrip hint families and per-hint context menu need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'editor-inlay-hints'", 'settings'),
      e('src/db/sql-inlay-hints-vscode.js', 'registerInlayHintsProvider', 'implementation')],
    [t('test/sql-inlay-hints.test.js', 'registered DataGrip provider obeys Settings toggles')]),
  row('DG-NEW-CODE-FOLDING', 'partial', 'Settings > Editor > General > Code Folding; editor gutter and folding keys',
    'Code OSS folding arrows, import default and mapped fold actions', 'DataGrip SQL default-fold categories and exact gutter interaction need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'editor-code-folding'", 'settings'),
      e('desktop/keyboard-defaults.cjs', "'editor.foldAll'", 'host-command')],
    [t('test/desktop-workbench.test.js', 'DataGrip Code Folding stages arrow visibility')]),
  row('DG-NEW-MULTICURSOR', 'host-only', 'Editor Alt+Shift+Click; mapped caret and column-selection keys',
    'Code OSS editor actions inherited by Rocketbrain', 'DataGrip selection semantics and installed gesture outcomes need further review.',
    [e('desktop/keyboard-defaults.cjs', "'editor.action.insertCursorAbove'", 'host-command'),
      e('desktop/keyboard-defaults.cjs', "'editor.action.toggleColumnSelection'", 'host-command')],
    [t('test/desktop-native-editor-input.cjs', "editor → Alt+Shift+Click")], 'Code OSS editor multi-cursor actions'),
  row('DG-NEW-STRUCTURAL-SEARCH', 'unconnected', 'No DataGrip SQL structural-search entry found',
    'SQL editor', 'The Java structural-search command is a different mode; an SQL search/replace template route was not found in the scoped source search.'),
  row('DG-NEW-CUSTOM-INSPECTIONS', 'unconnected', 'No Add Custom Inspection entry found',
    'DataGrip SQL inspections', 'Java inspection rules do not create user-authored SQL inspections.'),
  row('DG-NEW-INSPECTION-PROFILES', 'unconnected', 'No DataGrip inspection-profile page found',
    'DataGrip SQL inspections', 'Java inspectionProfiles setting does not supply SQL profile creation, import/export or sharing.'),
  row('DG-NEW-TODO', 'partial', 'View > Tool Windows > TODO; Settings > Editor > TODO',
    'Supported attached project-file comments with pattern/filter settings', 'Other file types and exact original filter/tool-window layout need further review.',
    [e('package.json', 'rocketbrain.todo.open', 'command'), e('src/db/todo-vscode.js', 'registerDataGripTodo', 'implementation'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'todo'", 'settings')],
    [t('test/datagrip-todo-model.test.js', 'TODO searches only comments in supported attached source formats')]),
  row('DG-NEW-STICKY-LINES', 'host-only', 'Code OSS editor.stickyScroll.enabled (expected host setting); no DataGrip Configure Sticky Lines page',
    'Inherited Code OSS editor path, packaged behavior unverified', 'The DataGrip context-menu/settings route was not found in the scoped source search.', [], [], 'Code OSS editor.stickyScroll.enabled'),
  row('DG-CAND-SPELLCHECKING', 'unconnected', 'No SQL spelling inspection or dictionary page found',
    'SQL editor', 'A built-in misspelling Alt+Enter or custom dictionary workflow was not found in the scoped source search.'),
  row('DG-CAND-REGEX-EDITOR-TOOLS', 'unconnected', 'No SQL regex-fragment Alt+Enter route found',
    'SQL editor', 'Java regex fragment language support does not supply the DataGrip SQL regex popup.'),
  row('DG-NEW-FILE-SAVE-ACTIONS', 'host-only', 'Code OSS files.autoSave and editor.formatOnSave settings',
    'Host save behavior only', 'DataGrip System Settings autosave layout and Actions on Save workflow were not found in the scoped source search.',
    [e('src/navigation-index.js', "'files.autoSave'", 'host-setting'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "key: 'editor.formatOnSave'", 'host-setting')], [],
    'Code OSS files.autoSave / editor.formatOnSave'),
  row('DG-CAND-CODE-STYLE-SCHEMES', 'partial', 'Settings > Editor > Code Style; Database > SQL Formatting; first-run JetBrains style import',
    'Basic editor settings, SQL layout/case and one-time imported style values', 'Project/IDE scheme create, switch, export and SQL-dialect pages need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'editor-code-style'", 'settings'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'sql-format'", 'settings'),
      e('src/jetbrains-code-style-import.js', 'createJetBrainsCodeStyleImport', 'implementation')],
    [t('test/jetbrains-code-style-import.test.js', 'createJetBrainsCodeStyleImport')]),
  row('DG-NEW-LIGHTEDIT', 'host-only', 'File > Open File; packaged Rocketbrain.exe',
    'Inherited Code OSS single-file window expected; CLI file argument unverified', 'No dedicated DataGrip LightEdit mode or feature gating was found in the scoped source search.',
    [e('desktop/workbench/rocketbrainTitlebar.ts', "command: 'workbench.action.files.openFile'", 'host-command'),
      e('scripts/package-desktop.ps1', "-NewName 'Rocketbrain.exe'", 'host-package')], [],
    'Code OSS single-file editor'),
  row('DG-NEW-FILE-SCOPES-COLORS', 'partial', 'Settings > Appearance & Behavior > Scopes / File Colors',
    'Local project scopes and tab colors', 'Shared VCS scopes, project-tree coloring and shared associations need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'file-scopes'", 'settings'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'file-colors'", 'settings'),
      e('desktop/workbench/rocketbrainTitlebar.ts', 'renderFileColorsPage', 'implementation')],
    [t('test/project-window.test.js', 'saved Project scopes filter the tree'),
      t('test/desktop-workbench.test.js', "page: 'file-colors'")]),
  row('DG-NEW-COMPOUND-RUN', 'partial', 'Java configuration group command; Run/Debug Configurations Before launch section',
    'Java-mode group launch and before-launch task UI', 'Saved DataGrip compound SQL targets and their run-config route need further review.',
    [e('package.json', 'rocketbrain.java.workbench.startRunGroup', 'command'),
      e('src/java/workbench.js', 'async function startRunGroup', 'implementation'),
      e('desktop/workbench/rocketbrainTitlebar.ts', "beforeHeading.textContent = 'Before launch'", 'dialog')],
    [t('test/java-shared-runs.test.js', 'api.startRunGroup')]),
  row('DG-NEW-FOLDER-DIFF-SYNC', 'partial', 'Project/Files selection > Compare Directories; Synchronize refresh',
    'Two local directories with compare preview and file diff', 'Synchronize currently refreshes the Project tree; bidirectional folder write behavior and CLI diff pair need further review.',
    [e('src/project-window-vscode.js', "isDirectory ? 'Compare Directories'", 'menu'),
      e('src/project-window-vscode.js', "label: 'Synchronize'", 'menu'),
      e('src/project-compare-vscode.js', 'compareDirectories(left.fsPath, right.fsPath)', 'implementation')],
    [t('test/project-window.test.js', 'Project Compare Directories context opens top list')]),
  row('DG-NEW-EDITOR-MACROS', 'unconnected', 'No Start Macro Recording / Playback entry found',
    'Editor and Find Action', 'Macro recorder and playback routes were not found in the scoped source search; shortcut behavior needs further review.'),
  row('DG-NEW-QUICK-LISTS', 'source-connected', 'Settings > Appearance & Behavior > Quick Lists; Keymap > Quick Lists',
    'Named popup of registered actions with dynamic command and shortcut assignment', 'Exact original popup layout and installed behavior need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'quick-lists'", 'settings'),
      e('desktop/workbench/rocketbrainTitlebar.ts', 'syncQuickListCommands()', 'implementation')],
    [t('test/desktop-workbench.test.js', "page: 'quick-lists'")]),
  row('DG-CAND-NOTIFICATIONS', 'partial', 'Notifications tool window/button; Settings > Appearance & Behavior > Notifications',
    'DataGrip-mode notification timeline, clearing, balloon toggle and position', 'Per-event/group routing and exact original history/popup behavior need further review.',
    [e('src/db/notifications-vscode.js', "registerCommand('rocketbrain.db.notifications.open'", 'command'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'notifications'", 'settings')],
    [t('test/datagrip-notifications.test.js', 'DataGrip Notifications view opens the native feed')]),
  row('DG-CAND-LANGUAGE-REGION', 'host-only', 'Code OSS Configure Display Language command (expected host route); no Language and Region page',
    'Host display-language selection expected, packaged behavior unverified', 'A Language and Region settings page was not found in the scoped source search; first-launch prompts need further review.',
    [], [], 'Code OSS Configure Display Language'),
  row('DG-NEW-PLUGIN-MANAGEMENT', 'partial', 'Settings > Plugins; Java/Database Home Plugins button',
    'Gallery search, compatible extension changes, VSIX install and restart state', 'DataGrip plugin repository management and project-required plugin notices need further review.',
    [e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'plugins'", 'settings'),
      e('desktop/workbench/rocketbrainTitlebar.ts', 'extensions.queryGallery', 'implementation')],
    [t('test/desktop-workbench.test.js', 'Plugins stage compatible extension changes')]),
  row('DG-NEW-ACCESSIBILITY', 'host-only', 'Code OSS accessibility help (host command)',
    'Inherited Code OSS editor command; packaged behavior unverified', 'An Accessibility settings page was not found in the scoped source search; first-launch prompts need further review.',
    [e('desktop/keyboard-defaults.cjs', "'editor.action.accessibilityHelp'", 'host-command')], [],
    'Code OSS accessibility help'),
  row('DG-NEW-UPDATE-UX', 'partial', 'Help > Check for Rocketbrain Updates; header button; Settings > System Settings > Updates',
    'GitHub Releases check, channel policy, notification, verified installer staging', 'Original DataGrip update UI/result parity and installed channel outcome need further review.',
    [e('desktop/workbench/rocketbrainTitlebar.ts', "id: 'rocketbrain.desktop.checkForUpdates'", 'menu'),
      e('desktop/workbench/rocketbrainSettingsCatalog.ts', "id: 'updates'", 'settings'),
      e('src/desktop-updater-vscode.js', 'registerDesktopUpdater', 'implementation')],
    [t('test/desktop-updater.test.js', 'Updates settings disable automatic checks')]),
  row('DG-NEW-REPAIR-IDE', 'partial', 'DataGrip File > Invalidate Caches; Java File > Cache Recovery > Repair IDE',
    'DataGrip invalidate/restart dialog; Java staged project repair', 'DataGrip stepwise repair needs further review; the documented staged Repair IDE path is Java-only.',
    [e('desktop/workbench/rocketbrainTitlebar.ts', "id: 'rocketbrain.desktop.invalidateCachesDialog'", 'menu'),
      e('src/java/cache-recovery-vscode.js', "run('rocketbrain.recovery.repairIde'", 'implementation')],
    [t('test/cache-recovery-vscode.test.js', 'database mode cannot start Java recovery')]),
  row('DG-CAND-HELP-DIAGNOSTICS', 'partial', 'Host Help menu; Explorer > Diagnostics > Show JDBC Log Settings / Generate Introspector Diagnostic Files',
    'JDBC logging controls and in-memory summary; MySQL/MariaDB bounded introspector diagnostic files', 'Matching Help > Show SQL Log, Show Log or Debug Log Settings collection routes need further review.',
    [e('package.json', 'rocketbrain.jdbc.showLogSettings', 'menu'),
      e('src/db/jdbc-vscode.js', "command('showLogSettings'", 'implementation'),
      e('package.json', 'rocketbrain.db.explorer.generateIntrospectorDiagnostics', 'menu'),
      e('src/db/database-explorer-actions-vscode.js', 'async function generateIntrospectorDiagnostics', 'implementation')],
    [t('test/custom-jdbc-explorer-route.test.js', 'rocketbrain.jdbc.showLogSettings'),
      t('test/datagrip-introspector-diagnostics.test.js', 'Introspector diagnostics use the selected active source')], 'Code OSS Help menu'),
  row('DG-NEW-PRINT-FILES', 'unconnected', 'No DataGrip File > Print action found',
    'DataGrip File/editor selection', 'A DataGrip print command or printer workflow was not found in the scoped source search.'),
  row('DG-NEW-CLI-DATA-SOURCE', 'unconnected', 'No Rocketbrain dataSources list/manage launcher protocol',
    'Command line', 'The Data Sources GUI does not implement ordered CLI JSON actions.'),
  row('DG-NEW-CLI-INSPECTION', 'unconnected', 'No Rocketbrain inspect launcher command',
    'Command line', 'IDE inspection commands do not accept DataGrip CLI project/profile/output arguments.'),
  row('DG-NEW-CLI-FILE-TOOLS', 'unconnected', 'No verified Rocketbrain diff/merge/format launcher contract',
    'Command line', 'The renamed Code OSS executable is not a validated DataGrip CLI diff/merge/format route.'),
  row('DG-NEW-GENERAL-CLI', 'host-only', 'Packaged Rocketbrain.exe executable',
    'Inherited executable entry only', 'DataGrip launcher and Toolbox shell-script options need further review; argument behavior is untested.',
    [e('scripts/package-desktop.ps1', "-NewName 'Rocketbrain.exe'", 'host-package'),
      e('desktop/windows-setup.iss', 'Rocketbrain.exe', 'host-package')], [], 'Code OSS executable launch')
];

// These are bounded source searches, not proof of global absence. A new matching
// command or setting makes generation fail so the finding has to be reviewed.
const dgScope = ['package.json', 'src/db', 'desktop/workbench/rocketbrainTitlebar.ts',
  'desktop/workbench/rocketbrainSettingsCatalog.ts'];
const settingsScope = ['desktop/workbench/rocketbrainTitlebar.ts',
  'desktop/workbench/rocketbrainSettingsCatalog.ts'];
const launcherScope = ['package.json', 'scripts/package-desktop.ps1', 'desktop/windows-setup.iss'];
const searches = {
  'DG-NEW-SQL-EXTRACT-REFACTOR': { scope: dgScope, patterns: ['Extract Routine', 'extractRoutine'] },
  'DG-NEW-STRUCTURAL-SEARCH': { scope: dgScope, patterns: ['rocketbrain\\.(?:db|sql)\\.structuralSearch', 'SQL Structural Search'] },
  'DG-NEW-CUSTOM-INSPECTIONS': { scope: dgScope, patterns: ['Custom Inspection', 'customInspection'] },
  'DG-NEW-INSPECTION-PROFILES': { scope: dgScope, patterns: ['rocketbrain\\.(?:db|sql)\\.inspectionProfiles', 'SQL Inspection Profiles'] },
  'DG-NEW-STICKY-LINES': { scope: settingsScope, patterns: ['Sticky Lines', 'stickyScroll'] },
  'DG-CAND-SPELLCHECKING': { scope: dgScope, patterns: ['Spellchecking', 'Spell Checking', 'Spelling Inspection', 'Custom Dictionary'] },
  'DG-CAND-REGEX-EDITOR-TOOLS': { scope: dgScope, patterns: ['Edit Regex Fragment', 'Regular Expression Checker', 'Regex Fragment'] },
  'DG-NEW-FILE-SAVE-ACTIONS': { scope: settingsScope, patterns: ['Actions on Save'] },
  'DG-NEW-LIGHTEDIT': { scope: [...dgScope, ...launcherScope], patterns: ['LightEdit'] },
  'DG-NEW-EDITOR-MACROS': { scope: dgScope, patterns: ['Start Macro Recording', 'Record Macro', 'Playback Macro', 'macroRecorder'] },
  'DG-CAND-LANGUAGE-REGION': { scope: settingsScope, patterns: ['Language and Region'] },
  'DG-NEW-ACCESSIBILITY': { scope: settingsScope, patterns: ['Accessibility'] },
  'DG-NEW-PRINT-FILES': { scope: dgScope,
    patterns: ['rocketbrain\\.(?:db|sql)\\.print', 'workbench\\.action\\.print'] },
  'DG-NEW-CLI-DATA-SOURCE': { scope: launcherScope, patterns: ['--data-sources', 'dataSources list', 'dataSources manage'] },
  'DG-NEW-CLI-INSPECTION': { scope: launcherScope, patterns: ['--inspect', '--inspection'] },
  'DG-NEW-CLI-FILE-TOOLS': { scope: launcherScope, patterns: ['--diff', '--merge', '--format'] }
};

function scopedFiles(item) {
  const absolute = path.join(root, item);
  if (!item.endsWith('/db')) return [item];
  const visit = (directory, prefix) => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return visit(path.join(directory, entry.name), relative);
    return entry.isFile() && /\.[cm]?js$|\.ts$/u.test(entry.name) ? [relative] : [];
  });
  return visit(absolute, item);
}

function gapReview(id) {
  const search = searches[id];
  if (!search) return { state: 'not-reviewed', note: 'The remaining requirement was not independently searched; original and installed UI were not observed.' };
  const files = [...new Set(search.scope.flatMap(scopedFiles))];
  for (const pattern of search.patterns) {
    const regex = new RegExp(pattern, 'iu');
    const hits = files.filter(file => regex.test(readFileSync(path.join(root, file), 'utf8')));
    assert.deepEqual(hits, [], `${id}: source search ${pattern} found candidate files requiring review`);
  }
  return { state: 'scoped-source-search', scope: search.scope, patterns: search.patterns, matches: 0,
    note: 'Zero matching labels/commands in these paths only; alternate names or host behavior remain possible.' };
}

function assertEvidence(entry) {
  assert.match(entry.file, /^(?:src|desktop|scripts|test|package\.json)(?:\/[^.][^\0]*)?$/u);
  const source = readFileSync(path.join(root, entry.file), 'utf8');
  assert.ok(source.includes(entry.anchor), `${entry.file} no longer contains ${entry.anchor}`);
}

function expected() {
  assert.equal(official.flows.length, 35);
  const featureLedger = JSON.parse(readFileSync(path.join(root, 'docs/feature-status.json'), 'utf8'));
  assert.equal(featureLedger.total, 216);
  assert.deepEqual(rows.map(item => item.id), official.flows.map(item => item.id));
  assert.equal(new Set(rows.map(item => item.id)).size, 35);
  for (const item of rows) {
    assert.ok(['source-connected', 'partial', 'host-only', 'unconnected'].includes(item.status));
    assert.ok(item.actualEntry && item.scope && item.missing);
    assert.deepEqual(item.observed, { original: false, installed: false, paired: false });
    if (item.status === 'unconnected') assert.equal(item.sourceEvidence.length, 0);
    if (item.status === 'unconnected') assert.equal(gapReview(item.id).state, 'scoped-source-search');
    if (item.status === 'host-only') assert.ok(item.hostRoute);
    if (item.status === 'source-connected') assert.ok(item.sourceEvidence.length && item.testEvidence.length);
    item.sourceEvidence.forEach(assertEvidence);
    item.testEvidence.forEach(assertEvidence);
  }
  const counts = Object.fromEntries(['source-connected', 'partial', 'host-only', 'unconnected'].map(status =>
    [status, rows.filter(item => item.status === status).length]));
  return { schemaVersion: 1, asOf: '2026-12-08', sourceCommit: baseCommit,
    previousSourceAuditCommit: 'e948b91a1f61e6cf05745572a602fca6fe5652b0',
    officialBacklog: 'docs/datagrip-35-acceptance-backlog-158.json',
    meaning: 'These 35 acceptance flows are separate from and may overlap the 216-row feature ledger. Source anchors show code or tests present, not tests passed or installed UI acceptance. Host-only means inherited Code OSS behavior without a DataGrip-specific flow. The audit does not raise original/installed/paired acceptance for any of its 35 flows.',
    featureLedgerSnapshot: { file: 'docs/feature-status.json', total: featureLedger.total,
      summary: featureLedger.summary, referenceProgress: featureLedger.referenceProgress.percent,
      relationship: 'Separate, overlapping acceptance-flow denominator; do not add to 216 rows or promote feature status from source-only links.' },
    counts: { flows: rows.length, ...counts, originalObserved: 0, installedObserved: 0, pairedAccepted: 0 },
    flows: rows.map((item, index) => ({ rank: index + 1, title: official.flows[index].title,
      officialEntry: official.flows[index].entryPoint, ...item, gapReview: gapReview(item.id) })) };
}

function markdown(audit) {
  const link = evidence => {
    const source = readFileSync(path.join(root, evidence.file), 'utf8');
    const line = source.slice(0, source.indexOf(evidence.anchor)).split('\n').length;
    return `[${evidence.file}:${line}](../${evidence.file}#L${line})`;
  };
  const lines = [
    '# DataGrip 35개 흐름: Rocketbrain 소스 연결 감사', '',
    `기준 소스: \`${audit.sourceCommit}\` (2026-12-08 갱신). [기계 검증 원장](datagrip-35-source-audit-153.json)의 앵커를 생성 스크립트가 실제 파일과 대조한다. 소스나 테스트 파일의 존재는 테스트 통과 또는 설치본 동작을 뜻하지 않는다.`, '',
    `이 35개는 [기존 216행 기능표](feature-status.json)와 겹치는 별도의 수락 흐름이다. 현재 기능표의 집계는 구현 ${audit.featureLedgerSnapshot.summary.implemented}·부분 ${audit.featureLedgerSnapshot.summary.partial}·미구현 ${audit.featureLedgerSnapshot.summary['not-implemented']}·호스트 제공 ${audit.featureLedgerSnapshot.summary['host-provided']}이며, 아래 35개 집계를 더하거나 기능표 상태를 올리지 않는다. [0.156.2 MariaDB 일반 셀 편집 비교](datagrip-maria-grid-pair-01562-20261208.md)는 SQL 표현식 모드 수락이 아니다.`, '',
    '| 상태 | 흐름 수 |', '| --- | ---: |',
    ...Object.entries(audit.counts).filter(([key]) => !['flows', 'originalObserved', 'installedObserved', 'pairedAccepted'].includes(key))
      .map(([key, count]) => `| ${key} | ${count} |`), '',
    '이 35개 ID에 대응한 원본 화면 관찰 0건, Rocketbrain 설치본 관찰 0건, 같은 입력의 쌍 검증 0건. `source-connected`는 기능 경로와 소스 테스트가 있는 상태만 뜻한다. `partial`은 일부 경로만 연결됨, `host-only`는 Code OSS 기능 또는 실행 파일만 존재함, `unconnected`는 조사 범위에서 해당 DataGrip 흐름의 경로를 찾지 못함이다.', '',
    '| ID | 상태 | 현재 진입 경로 · 범위 | 소스·테스트 근거 | 남은 범위 · 조사 |',
    '| --- | --- | --- | --- | --- |'
  ];
  for (const flow of audit.flows) {
    const evidence = [...flow.sourceEvidence, ...flow.testEvidence].map(link).join(', ') || '없음';
    const cell = value => value.replaceAll('|', '\\|').replaceAll('\n', ' ');
    const review = flow.gapReview.state === 'scoped-source-search' ?
      `검색 0건: ${flow.gapReview.patterns.map(pattern => `\`${pattern}\``).join(', ')}; ` +
        `범위 ${flow.gapReview.scope.map(scope => `\`${scope}\``).join(', ')}` :
      '남은 범위: 별도 소스 조사 미완료';
    lines.push(`| ${flow.id} | ${flow.status} | ${cell(flow.actualEntry)}<br>${cell(flow.scope)}` +
      `${flow.hostRoute ? '<br>Host: ' + cell(flow.hostRoute) : ''} | ${evidence} | ${cell(flow.missing)}<br>${cell(review)} |`);
  }
  lines.push('', '검증: `node scripts/build-datagrip-35-source-audit-153.mjs`. 원본·설치본 입력과 실제 DB 서버 동작은 이 문서의 검증 범위 밖이다.', '');
  return lines.join('\n');
}

const audit = expected();
const json = JSON.stringify(audit, null, 2) + '\n';
const md = markdown(audit);
const jsonPath = path.join(root, 'docs/datagrip-35-source-audit-153.json');
const mdPath = path.join(root, 'docs/datagrip-35-source-audit-153.md');
if (process.argv.includes('--write')) {
  writeFileSync(jsonPath, json);
  writeFileSync(mdPath, md);
} else {
  assert.equal(readFileSync(jsonPath, 'utf8'), json, 'The source-audit JSON drifted; review before --write.');
  assert.equal(readFileSync(mdPath, 'utf8'), md, 'The source-audit Markdown drifted; review before --write.');
}
console.log('35 DataGrip source routes and evidence anchors reconciled.');
