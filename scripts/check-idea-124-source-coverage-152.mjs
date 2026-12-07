import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const contracts = read('docs/idea-124-acceptance-contracts-152.json').contracts;
const manifest = read('package.json');
const titlebar = fs.readFileSync(path.join(root, 'desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
const output = 'docs/idea-124-source-coverage-152.json';

// The rules below describe bounded Rocketbrain source evidence. A command or a
// test is not evidence that the original or the installed desktop behaves alike.
// [status, command IDs, implementation files, test files, gap]
const evidence = {
  '001':['partial',['rocketbrain.java.createTest'],['src/java/create-test-vscode.js','src/java/create-test.js'],['test/java-create-test.test.js','test/desktop-workbench.test.js'],'The tested generator is restricted to saved, unambiguous Java classes and detected libraries; the official Fix dependency path is absent.'],
  '002':['partial',['rocketbrain.project.compareSelected','rocketbrain.project.compareWith','rocketbrain.project.compareWithClipboard'],['src/project-window-vscode.js','src/project-compare-vscode.js'],['test/project-window.test.js','test/project-compare.test.js'],'Two-target files/directories and clipboard routes exist; three-file and arbitrary-text variants need separate review.'],
  '003':['partial',['rocketbrain.recovery.repairIde','rocketbrain.recovery.repairFile','rocketbrain.recovery.invalidateCaches'],['src/java/cache-recovery-vscode.js'],['test/cache-recovery-vscode.test.js'],'The staged repair route is implemented only for the bounded Java/workspace cache cases in its tests.'],
  '020':['partial',['rocketbrain.dbServices.open'],['src/db/services-vscode.js','src/db/services-model.js','src/java/run-tools.js'],['test/db-services.test.js','test/java-run-tools.test.js','test/desktop-workbench.test.js'],'The source snapshot lacked the base Java Services view declaration. The current base and desktop view contract passes; original and installed tool-window behavior remains unverified.'],
  '059':['partial',['rocketbrain.desktop.checkForUpdates'],['src/desktop-updater-vscode.js','src/desktop-updater.js','desktop/workbench/rocketbrainSettingsCatalog.ts'],['test/desktop-updater.test.js','test/desktop-updater-native.cjs'],'The Settings > Updates route and release check have source tests; installed update application has no paired observation in this audit.'],
  '088':['partial',['rocketbrain.desktop.enableVersionControlIntegration','rocketbrain.idea.vcs.directoryMappings'],['src/vcs/idea-directory-mappings-vscode.js'],['test/idea-directory-mappings-vscode.test.js'],'Git root mapping is represented; the full IDE VCS enablement and provider behavior remain unpaired.'],
  '101':['partial',['rocketbrain.java.workbench.runAnything'],['src/java/run-anything.js','src/java/workbench.js'],['test/java-workbench.test.js'],'Java run selection and some build goals are covered; the complete official command catalog and popup behavior are not.'],
  '119':['partial',['rocketbrain.db.project.recent'],['src/db/datagrip-projects-vscode.js','desktop/workbench/rocketbrainTitlebar.ts'],['test/datagrip-projects-vscode.test.js','test/desktop-workbench.test.js'],'Recent-project and window commands exist, but the IDEA Home and multiwindow lifecycle is not fully evidenced.'],
  '130':['implemented-scope',[],['desktop/workbench/rocketbrainFileConflict.ts','desktop/workbench/rocketbrainTitlebar.ts'],['test/desktop-workbench.test.js'],'Source and DOM tests cover dirty-buffer external-change choices; installed and original parity remain unobserved.'],
  '005':['partial',['rocketbrain.java.encapsulateFields'],['src/java/encapsulate-fields-vscode.js','src/java/encapsulate-fields.js'],['test/java-encapsulate-fields-vscode.test.js','test/java-encapsulate-fields.test.js'],'Encapsulate Fields has a bounded Java path; all official options and preview placement remain unpaired.'],
  '007':['partial',['rocketbrain.java.structuralSearch'],['src/java/structural-search.js'],['test/java-structural-search.test.js'],'Structural search/replace exists; registration of a saved template as a custom inspection is not evidenced.'],
  '079':['partial',['rocketbrain.project.fileTypesSettings'],['src/project-file-types-vscode.js','src/project-file-types.js'],['test/project-file-types.test.js'],'File association settings exist for bounded project cases; full global/per-file override behavior is not established.'],
  '080':['partial',[],['src/project-scopes.js','src/project-window-vscode.js'],['test/project-scopes.test.js'],'Named project scope filtering exists; scope color and all official chooser routes are not evidenced.'],
  '087':['partial',['rocketbrain.vcs.tag.new'],['src/vcs/git-tool-windows-vscode.js'],['test/git-tool-windows.test.js'],'Tag creation route exists; complete list, push and delete contract is not evidenced.'],
  '096':['partial',['rocketbrain.java.showBytecode'],['src/java/bytecode-viewer-vscode.js','src/java/bytecode-viewer-core.js'],['test/java-bytecode-viewer.test.js'],'A bounded classfile bytecode view exists; all original display and navigation cases are unpaired.'],
  '098':['partial',['rocketbrain.java.introduceParameter'],['src/java/introduce-parameter.js'],['test/java-introduce-parameter.test.js'],'Introduce Parameter exists; Functional Parameter and official choices are not evidenced.'],
  '099':['partial',['rocketbrain.java.findJavaDuplicates'],['src/java/inspections-vscode.js'],['test/java-inspections.test.js'],'Duplicate finding exists; per-duplicate replace confirmation is not evidenced.'],
  '102':['partial',['rocketbrain.bookmarks.show','rocketbrain.bookmarks.toggle'],['src/bookmarks-vscode.js'],['test/desktop-bookmarks.test.js'],'Bookmark actions and lists exist; exact original tool-window behavior remains unpaired.'],
  '103':['partial',[],['src/java/javadoc-vscode.js','src/java/javadoc-stub.js'],['test/java-javadoc-actions.test.js'],'Javadoc stub action exists; rendered view and API documentation generator are not evidenced.'],
  '112':['partial',['rocketbrain.java.overrideMethods'],['src/java/implement-override-vscode.js'],['test/java-implement-override.test.js'],'Override/implement source generation exists; the full chooser and Javadoc options are not established.'],
  '113':['partial',[],['src/desktop-surround-selection.js'],['test/desktop-surround-selection.test.js'],'Selected Java/SQL surround options exist; original popup contents and placement remain unpaired.'],
  '127':['partial',[],['desktop/workbench/rocketbrainArtifacts.ts','src/java/project-artifacts.js'],['test/java-project-artifacts.test.js'],'Artifact panel and build model exist; complete official artifact type and output-layout matrix is not evidenced.'],
  '115':['partial',['rocketbrain.docker.compose','rocketbrain.docker.buildImage'],['src/docker/workbench.js','src/docker/vscode.js'],['test/docker-workbench.test.js'],'Docker and Compose routes exist; official Java web Docker target and gutter run/debug path are not evidenced.'],
  '118':['partial',[],['desktop/workbench/rocketbrainTitlebar.ts','desktop/workbench/rocketbrainSettingsCatalog.ts'],['test/desktop-workbench.test.js'],'Add, remove, reorder, restore and icon edits are covered by source tests; the full original action catalog and installed UI placement are unpaired.'],
  '114':['partial',['rocketbrain.kubernetes.connect'],['src/infra/kubernetes-vscode.js'],['test/kubernetes-explorer.test.js'],'Kubernetes explorer exists; Pod remote debugger handoff is not evidenced.'],
};

// A missing classification needs an individual, reproducible negative route
// search. Everything else without a positive rule remains not-reviewed.
const negativeChecks = {
  '019': { terms: 'generate test data|test data generator|data generator', scopes: ['package.json','desktop/workbench/rocketbrainTitlebar.ts','src/java','src/db'],
    gap: 'No dedicated test-data-generator route was found by this scoped search; similarly named SQL generation is a different flow.' },
  '105': { terms: 'full.?line completion|fullLineCompletion|local model completion', scopes: ['package.json','desktop/workbench/rocketbrainTitlebar.ts','src/java','src/ai'],
    gap: 'No explicit Full Line Completion route was found by this scoped search; generic completion remains outside this finding.' },
  '129': { terms: 'copy refactor|copy class|copy package|copy directory|copyClass|copyPackage', scopes: ['package.json','desktop/workbench/rocketbrainTitlebar.ts','src/java','src/project-window-vscode.js'],
    gap: 'No Copy refactoring route for Java classes/packages was found by this scoped search; Copy Path and Copy Reference are separate actions.' }
};

function searchableFiles(scope) {
  const target = path.join(root, scope);
  if (fs.statSync(target).isFile()) return [target];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(scope, entry.name);
    return entry.isDirectory() ? searchableFiles(relative) : /\.(?:js|ts)$/u.test(entry.name) ? [path.join(root, relative)] : [];
  });
}

const commandSet = new Set(manifest.contributes.commands.map(item => item.command));
function entrySurfaces(commands, files) {
  const result = [];
  for (const command of commands) {
    for (const [surface, items] of Object.entries(manifest.contributes.menus)) {
      if (surface === 'commandPalette') continue;
      if (items.some(item => item.command === command || item.submenu === command))
        result.push({ file: 'package.json', surface, command });
    }
    if (titlebar.includes(`'${command}'`))
      result.push({ file: 'desktop/workbench/rocketbrainTitlebar.ts', surface: 'native-menu-or-toolbar', command });
  }
  if (files.includes('desktop/workbench/rocketbrainFileConflict.ts'))
    result.push({ file: 'desktop/workbench/rocketbrainTitlebar.ts', surface: 'native-editor-event', marker: 'RocketbrainFileConflictController' });
  if (files.includes('desktop/workbench/rocketbrainArtifacts.ts'))
    result.push({ file: 'desktop/workbench/rocketbrainTitlebar.ts', surface: 'native-project-structure', marker: 'createArtifactPanel' });
  if (commands.includes('rocketbrain.dbServices.open'))
    result.push({ file: 'package.json', surface: 'view:rocketbrain.dbServices', marker: '"id": "rocketbrain.dbServices"' });
  if (files.includes('src/java/run-tools.js'))
    result.push({ file: 'desktop/workbench/rocketbrainTitlebar.ts', surface: 'native-java-services-button', marker: "this.toolWindow('Services', 'server', 'rocketbrain.java.servicesTool'" });
  if (commands.includes('rocketbrain.java.showBytecode'))
    result.push({ file: 'package.json', surface: 'view:rocketbrain.java.bytecode', marker: '"id": "rocketbrain.java.bytecode"' });
  if (commands.includes('rocketbrain.bookmarks.show'))
    result.push({ file: 'package.json', surface: 'view:rocketbrain.bookmarks.view', marker: '"id": "rocketbrain.bookmarks.view"' });
  return result;
}

const matrix = {
  schemaVersion: 1,
  sourceSnapshot: 'b5eae1f557dcd80ad30227cc67ff160d1528e12b',
  statusScope: 'Rocketbrain source commands, registered desktop or extension entries, implementation files, and meaningful source tests only',
  searchedSurfaces: ['package.json#contributes.commands', 'package.json#contributes.menus', 'desktop/workbench/rocketbrainTitlebar.ts', 'src/', 'test/'],
  originalAppObserved: false,
  rocketbrainInstalledObserved: false,
  pairedAccepted: false,
  firstActionableRoutes: [
    { id: 'IDEA-OFFICIAL-GAP-020', route: 'View > Tool Windows > Services in Java mode',
      missingLink: 'contributes.views has no rocketbrain.java.servicesTool despite a registered provider and native button',
      observedAtSourceSnapshot: 'b5eae1f557dcd80ad30227cc67ff160d1528e12b',
      afterSourceFix: 'base-and-desktop-view-contract-passed', installedCheck: 'pending',
      evidence: ['package.json','src/java/run-tools.js','desktop/workbench/rocketbrainTitlebar.ts'] },
    { id: 'IDEA-OFFICIAL-GAP-001', route: 'Create Test > Fix missing test library',
      missingLink: 'No dependency repair action in the current Create Test dialog or generator',
      evidence: ['src/java/create-test-vscode.js','desktop/workbench/rocketbrainTitlebar.ts'] },
    { id: 'IDEA-OFFICIAL-GAP-002', route: 'Project > Compare three files',
      missingLink: 'Current project comparison route only exposes two-target/clipboard cases',
      evidence: ['src/project-window-vscode.js','src/project-compare-vscode.js'] }
  ],
  flows: contracts.map(contract => {
    const suffix = contract.id.slice(-3);
    const rule = evidence[suffix];
    const negative = negativeChecks[suffix];
    const [status, commands, implementations, tests, gap] = rule ||
      [negative ? 'missing' : 'not-reviewed', [], [], [], negative?.gap ||
        'No individual command, desktop entry, implementation and test route audit has been completed for this flow.'];
    const sourcePages = contract.sourcePages.map(page => ({ url: page.url, markdownBodySha256: page.markdownBodySha256 }));
    const commandRegistrations = commands.map(command => ({ command, file: commandSet.has(command) ? 'package.json' :
      implementations.find(file => fs.readFileSync(path.join(root, file), 'utf8').includes(command)) || null }));
    return {
      id: contract.id, priority: contract.priority, workflow: contract.workflow,
      officialDecision: contract.decision, sourcePages,
      sourceStatus: status, commandIds: commands,
      commandRegistrations,
      entrySurfaces: entrySurfaces(commands, implementations), implementations, tests,
      negativeEvidence: negative ? { terms: negative.terms, scopes: negative.scopes } : null,
      routeProbe: sourcePages.map(page => page.url.split('/').pop().replace(/\.html$/u, '')),
      gap, originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false
    };
  })
};
matrix.counts = Object.fromEntries(['implemented-scope','partial','missing','unknown','not-reviewed'].map(status =>
  [status, matrix.flows.filter(item => item.sourceStatus === status).length]));

if (process.argv.includes('--write')) {
  fs.writeFileSync(path.join(root, output), JSON.stringify(matrix, null, 2) + '\n');
  console.log(`Wrote ${output}`);
} else {
  const actual = read(output);
  assert.deepEqual(actual, matrix, `${output} is stale or its source evidence changed; run --write and review the diff`);
  assert.equal(actual.flows.length, 124);
  assert.equal(new Set(actual.flows.map(item => item.id)).size, 124);
  assert.equal(actual.pairedAccepted, false);
  assert.equal(actual.firstActionableRoutes.length, 3);
  for (const route of actual.firstActionableRoutes) {
    assert.ok(actual.flows.some(flow => flow.id === route.id && flow.priority === 'P0'));
    for (const file of route.evidence) assert.ok(fs.existsSync(path.join(root, file)));
  }
  for (const flow of actual.flows) {
    assert.ok(['implemented-scope','partial','missing','unknown','not-reviewed'].includes(flow.sourceStatus));
    assert.ok(flow.sourcePages.length && flow.sourcePages.every(page => /^https:\/\//u.test(page.url) && /^[0-9a-f]{64}$/u.test(page.markdownBodySha256)));
    assert.equal(flow.pairedAccepted, false);
    assert.equal(flow.originalAppObserved, false);
    assert.equal(flow.rocketbrainInstalledObserved, false);
    assert.ok(flow.gap.length >= 20);
    for (const id of flow.commandIds) assert.ok(commandSet.has(id) ||
      flow.implementations.some(file => fs.readFileSync(path.join(root, file), 'utf8').includes(id)),
    `${flow.id}: missing command ${id}`);
    assert.equal(flow.commandRegistrations.length, flow.commandIds.length);
    for (const registration of flow.commandRegistrations) {
      assert.ok(registration.file, `${flow.id}: unresolved registration ${registration.command}`);
      assert.ok(fs.readFileSync(path.join(root, registration.file), 'utf8').includes(registration.command));
    }
    for (const file of [...flow.implementations, ...flow.tests, ...flow.entrySurfaces.map(entry => entry.file)])
      assert.ok(fs.existsSync(path.join(root, file)), `${flow.id}: missing file ${file}`);
    for (const file of flow.tests) assert.match(fs.readFileSync(path.join(root, file), 'utf8'), /\btest\s*\(|\bdescribe\s*\(/u, `${flow.id}: ${file} lacks a test`);
    for (const entry of flow.entrySurfaces) {
      if (entry.command) assert.ok(fs.readFileSync(path.join(root, entry.file), 'utf8').includes(entry.command));
      if (entry.marker) assert.ok(fs.readFileSync(path.join(root, entry.file), 'utf8').includes(entry.marker));
    }
    if (flow.sourceStatus === 'implemented-scope')
      assert.ok(flow.entrySurfaces.length && flow.implementations.length && flow.tests.length, `${flow.id}: insufficient implemented-scope evidence`);
    if (flow.sourceStatus === 'missing') {
      assert.ok(flow.negativeEvidence?.terms && flow.negativeEvidence.scopes.length, `${flow.id}: missing individual negative search`);
      const pattern = new RegExp(flow.negativeEvidence.terms, 'iu');
      for (const scope of flow.negativeEvidence.scopes)
        for (const file of searchableFiles(scope))
          assert.equal(pattern.test(fs.readFileSync(file, 'utf8')), false, `${flow.id}: route term found in ${path.relative(root, file)}`);
    }
    if (flow.sourceStatus === 'not-reviewed')
      assert.equal(flow.negativeEvidence, null, `${flow.id}: unevaluated flow has a negative classification`);
  }
  console.log(`IDEA source coverage valid: ${actual.flows.length} flows; ${JSON.stringify(actual.counts)}; paired acceptance 0`);
}
