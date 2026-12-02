'use strict';

// Open the packaged Windows executable with a disposable workspace and user data directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');
const { startFixture } = require('../scripts/integration-db');
const { startMysqlFixture } = require('../scripts/integration-mysql');
const { resolveDebugBundle } = require('../src/java/debug-runtime');
const mysql = require('mysql2/promise');

const [executable, outputParent, engine = 'mariadb'] = process.argv.slice(2);
const databaseOnly = process.env.RB_DESKTOP_SMOKE_DB_ONLY === '1';
const uiDatabaseConnect = databaseOnly && process.env.RB_DESKTOP_SMOKE_UI_DB_CONNECT === '1';
const rowSearch027 = databaseOnly && process.env.RB_DESKTOP_SMOKE_ROW_SEARCH_027 === '1';
const observeModeLayout = databaseOnly && process.env.RB_DESKTOP_SMOKE_MODE_LAYOUT === '1';
const javaOnly = process.env.RB_DESKTOP_SMOKE_JAVA_ONLY === '1';
const primaryDbFlow = process.env.RB_DESKTOP_SMOKE_PRIMARY_DB_FLOW === '1';
assert.ok(!(databaseOnly && javaOnly), 'Choose one installed smoke scope.');
assert.ok(!primaryDbFlow || databaseOnly, 'The primary Database Explorer flow needs database-only mode.');
const currentKeys = process.env.RB_DESKTOP_SMOKE_KEYMAP_090 === '1';
const nextKeys = process.env.RB_DESKTOP_SMOKE_KEYMAP_0100 === '1';
const nextDbOnly = nextKeys && databaseOnly && process.env.RB_DESKTOP_SMOKE_DB_NEXT_ONLY === '1';
const nextJavaNavigationOnly = nextKeys && javaOnly && process.env.RB_DESKTOP_SMOKE_JAVA_NAVIGATION_NEXT_ONLY === '1';
const nextJavaDebugOnly = nextKeys && javaOnly && process.env.RB_DESKTOP_SMOKE_JAVA_DEBUG_NEXT_ONLY === '1';
const nextJavaNavigationKeys = nextKeys && !databaseOnly ? require('./desktop-native-java-navigation-next.cjs') : undefined;
const nextJavaBreakpointKeys = nextKeys && !databaseOnly ? require('./desktop-native-java-breakpoint-shortcuts.cjs') : undefined;
const nextDatabaseKeys = nextKeys && !javaOnly ? require('./desktop-native-db-workbench-keys-next.cjs') : undefined;
const sqlRefactorings = process.env.RB_DESKTOP_SMOKE_SQL_REFACTORINGS === '1' && !javaOnly ? require('./desktop-native-sql-refactoring.cjs') : undefined;
const workbenchOnly = currentKeys && process.env.RB_DESKTOP_SMOKE_WORKBENCH_ONLY === '1';
const separateWorkbench = currentKeys && process.env.RB_DESKTOP_SMOKE_SEPARATE_WORKBENCH === '1';
const statementsOnly = currentKeys && !databaseOnly && process.env.RB_DESKTOP_SMOKE_STATEMENTS_ONLY === '1';
const separateStatements = currentKeys && process.env.RB_DESKTOP_SMOKE_SEPARATE_STATEMENTS === '1';
const pointerOnly = currentKeys && !databaseOnly && process.env.RB_DESKTOP_SMOKE_POINTER_ONLY === '1';
const mariaFunctionOnly = currentKeys && engine === 'mariadb' && process.env.RB_DESKTOP_SMOKE_MARIA_FUNCTION_ONLY === '1';
const databaseRunConfigurations = process.env.RB_DESKTOP_SMOKE_DB_RUN_CONFIGURATION === '1' && !javaOnly ?
  require('./desktop-native-db-run-configurations.cjs') : undefined;
const keyScope011 = process.env.RB_DESKTOP_SMOKE_TARGET_011;
const keyScope012 = process.env.RB_DESKTOP_SMOKE_TARGET_012;
const keyScope013 = process.env.RB_DESKTOP_SMOKE_TARGET_013;
const keyScope014 = process.env.RB_DESKTOP_SMOKE_TARGET_014;
const keyScope015 = process.env.RB_DESKTOP_SMOKE_TARGET_015;
const keyScope016 = process.env.RB_DESKTOP_SMOKE_TARGET_016;
const keyScope017 = process.env.RB_DESKTOP_SMOKE_TARGET_017;
const keyScope018 = process.env.RB_DESKTOP_SMOKE_TARGET_018;
const keyScope019 = process.env.RB_DESKTOP_SMOKE_TARGET_019;
const keyScope = keyScope019 || keyScope018 || keyScope017 || keyScope016 || keyScope015 || keyScope014 || keyScope013 || keyScope012 || keyScope011;
const externalRecent019 = keyScope019 === 'recent-external' ? require('./desktop-native-recent-external-019.cjs') : undefined;
const javaAttach019 = keyScope019 === 'java-attach' ? require('./desktop-native-java-attach-019.cjs') : undefined;
const editRefactor019 = keyScope019 === 'edit-refactor' ? require('./desktop-native-edit-refactor-019.cjs') : undefined;
const namedJavaInspections019 = keyScope019 === 'java-numeric-inspections' && !databaseOnly
  ? require('./desktop-native-java-inspection-masks.cjs') : undefined;
const crossFileInline022 = keyScope019 === 'java-cross-file-inline' && !databaseOnly
  ? require('./desktop-native-java-evaluated-inline.cjs') : undefined;
const evaluatedInline019 = keyScope019 === 'java-evaluated-inline' && !databaseOnly
  ? require('./desktop-native-java-evaluated-inline.cjs') : undefined;
const instanceParameter021 = keyScope019 === 'java-instance-parameter' && !databaseOnly
  ? require('./desktop-native-java-parameter.cjs') : undefined;
const copyReferences021 = keyScope019 === 'hosted-copy-reference'
  ? require('./desktop-native-copy-reference-020.cjs') : undefined;
const constructorInline019 = keyScope019 === 'java-constructor-inline' && !databaseOnly
  ? require('./desktop-native-java-evaluated-inline.cjs') : undefined;
const declarationInline023 = keyScope019 === 'java-declaration-inline' && !databaseOnly
  ? require('./desktop-native-java-inline-declaration.cjs') : undefined;
const finalClassParameter022 = ['java-final-parameter','java-open-parameter'].includes(keyScope019) && !databaseOnly
  ? require('./desktop-native-java-parameter.cjs') : undefined;
const sqlWorkspaceSignature019 = keyScope019 === 'workspace-signature' && databaseOnly
  ? require('./desktop-native-sql-workspace-signature-020.cjs') : undefined;
const sqlInsertSelect019 = keyScope019 === 'insert-select-completion' && databaseOnly
  ? require('./desktop-native-sql-insert-select-completion-020.cjs') : undefined;
const pairedSql020 = keyScope019 === 'paired-sql-movement' && databaseOnly
  ? require('./desktop-native-sql-paired-projection-move-020.cjs') : undefined;
const extractSql020 = keyScope019 === 'sql-routine-extraction' && databaseOnly
  ? require('./desktop-native-sql-routine-extraction-020.cjs') : undefined;
const namedSql020 = keyScope019 === 'sql-named-mask' && databaseOnly
  ? require('./desktop-native-sql-named-mask-021.cjs') : undefined;
const sqlUnion021 = keyScope019 === 'sql-insert-union' && databaseOnly
  ? require('./desktop-native-sql-insert-union-type-021.cjs') : undefined;
const sqlRoutineTypes021 = keyScope019 === 'sql-routine-types' && databaseOnly
  ? require('./desktop-native-sql-routine-type-021.cjs') : undefined;
const sqlNestedProof022 = keyScope019 === 'sql-nested-variable' && databaseOnly
  ? require('./desktop-native-sql-nested-variable-022.cjs') : undefined;
const sqlLoopProof022 = keyScope019 === 'sql-loop-variable' && databaseOnly
  ? require('./desktop-native-sql-loop-variable-022.cjs') : undefined;
const sqlRepeatCase023 = keyScope019 === 'sql-repeat-case-variable' && databaseOnly
  ? require('./desktop-native-sql-repeat-case-variable-023.cjs') : undefined;
const sqlNullPredicate023 = keyScope019 === 'sql-null-predicate-variable' && databaseOnly
  ? require('./desktop-native-sql-repeat-case-variable-023.cjs') : undefined;
const sqlScalarProof022 = keyScope019 === 'sql-scalar-parameter' && databaseOnly
  ? require('./desktop-native-sql-scalar-parameter-022.cjs') : undefined;
const sqlDependentProof022 = keyScope019 === 'sql-dependent-parameter' && databaseOnly
  ? require('./desktop-native-sql-dependent-parameter-022.cjs') : undefined;
const sqlSignatureAtCall022 = keyScope019 === 'sql-signature-at-call' && databaseOnly
  ? require('./desktop-native-sql-signature-at-call-022.cjs') : undefined;
const sqlFormalRename022 = keyScope019 === 'sql-formal-rename' && databaseOnly
  ? require('./desktop-native-sql-formal-rename-022.cjs') : undefined;
const sqlProfileType024 = keyScope019 === 'sql-profile-type' && databaseOnly
  ? require('./desktop-native-sql-profile-type-023.cjs') : undefined;
const sqlFunctionSignature021 = keyScope019 === 'sql-function-signature' && databaseOnly
  ? require('./desktop-native-sql-function-signature-021.cjs') : undefined;
const expandedJavaCompletion019 = keyScope019 === 'java-expanded-completion' && !databaseOnly
  ? require('./desktop-native-java-second-completion.cjs') : undefined;
const binaryJavaCompletion019 = keyScope019 === 'java-binary-completion' && !databaseOnly
  ? require('./desktop-native-java-second-completion.cjs') : undefined;
const statementHeaders019 = ['java-statement-headers','java-wrap-argument'].includes(keyScope019) && !databaseOnly
  ? require('./desktop-native-java-statement-headers.cjs') : undefined;
const clipboard018 = keyScope018 === 'clipboard-history' ? require('./desktop-native-clipboard-history-018.cjs') : undefined;
const sqlSurround018 = keyScope018 === 'sql-surround' ? require('./desktop-native-sql-surround-018.cjs') : undefined;
const inspections018 = keyScope018 === 'inspections' ? require('./desktop-native-inspections-018.cjs') : undefined;
const javaLaunch018 = keyScope018 === 'java-launch-debug' ? require('./desktop-native-java-launch-debug-018.cjs') : undefined;
const symbols018 = keyScope018 === 'symbols-and-diagnostics' ? require('./desktop-native-symbol-proofs-018.cjs') : undefined;
const statements018 = keyScope018 === 'java-statements-extended' ? require('./desktop-native-java-statements-advanced.cjs') : undefined;
const build018 = keyScope018 === 'java-build' ? require('./desktop-native-java-build-018.cjs') : undefined;
const generate017 = keyScope017 === 'database-generate' ? require('./desktop-native-database-generate-017.cjs') : undefined;
const recent017 = keyScope017 === 'recent-changes' ? require('./desktop-native-recent-changes-017.cjs') : undefined;
const navigation017 = keyScope017 === 'workspace-navigation' ? require('./desktop-native-workspace-nav-017.cjs') : undefined;
const background017 = keyScope017 === 'background-tasks' ? require('./desktop-native-background-017.cjs') : undefined;
let backgroundProbe017;
const sqlCopyReference016 = keyScope016 === 'sql-reference' ? require('./desktop-native-sql-copy-reference-015.cjs') : undefined;
const sqlTypedRefactor016 = keyScope016 === 'sql-typed-refactor' ? require('./desktop-native-sql-typed-refactor-016.cjs') : undefined;
const sqlElementMove016 = keyScope016 === 'sql-element-move' ? require('./desktop-native-sql-element-move-016.cjs') : undefined;
const sharedInteraction016 = keyScope016 === 'shared-interaction' ? require('./desktop-native-shared-interaction-016.cjs') : undefined;
const scm016 = keyScope016 === 'scm' ? require('./desktop-native-scm-016.cjs') : undefined;
const agentSessions015 = keyScope015 === 'agent-sessions' ? require('./desktop-native-agent-sessions-015.cjs') : undefined;
const oracleBreakpoints015 = keyScope015 === 'oracle-breakpoints' ? require('./desktop-native-oracle-breakpoints-015.cjs') : undefined;
const viewportFolding015 = keyScope015 === 'viewport-folding' ? require('./desktop-native-viewport-folding-015.cjs') : undefined;
const sqlSecond014 = keyScope014 === 'sql-second-completion' ? require('./desktop-native-sql-second-completion.cjs') : undefined;
const sqlRoutine014 = keyScope014 === 'sql-routine-shortcuts' ? require('./desktop-native-sql-routine-shortcuts.cjs') : undefined;
const javaExpected014 = keyScope014 === 'java-expected-contexts' ? require('./desktop-native-java-expected-contexts.cjs') : undefined;
const javaOneShot014 = keyScope014 === 'java-one-shot' ? require('./desktop-native-java-breakpoint-shortcuts.cjs') : undefined;
const oracleKeys014 = keyScope014 === 'oracle-debug' ? require('./desktop-native-oracle-probe.cjs') : undefined;
const oracleFixture014 = oracleKeys014?.oracleFixture();
const clipboard014 = keyScope014 === 'clipboard-paths' ? require('./desktop-native-clipboard-paths-014.cjs') : undefined;
const sharedEditor014 = keyScope014 === 'shared-editor' ? require('./desktop-native-shared-editor-015.cjs') : undefined;
const searchKeys013 = keyScope013 === 'search-navigation' ? require('./desktop-native-search-navigation-013.cjs') : undefined;
const contextKeys013 = keyScope013 === 'java-context' ? require('./desktop-native-java-context-launch.cjs') : undefined;
const copyReferenceKeys = keyScope013 === 'java-reference' ? require('./desktop-native-java-copy-reference.cjs') : undefined;
const javaIntentionKeys = keyScope013 === 'java-intention' ? require('./desktop-native-java-intention.cjs') : undefined;
const expectedProposalsKeys = keyScope013 === 'expected-proposals' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedCollectionsKeys = keyScope013 === 'expected-collections' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedStaticArgumentsKeys = keyScope013 === 'expected-static-arguments' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedVisibleMembers022 = keyScope013 === 'expected-instance-members' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedWildcardBounds022 = keyScope013 === 'expected-wildcard-bounds' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedTypedCall023 = keyScope013 === 'expected-typed-call' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const expectedNestedKeys = keyScope013 === 'expected-nested' ? require('./desktop-native-java-expected-proposals.cjs') : undefined;
const variableInlineKeys = keyScope013 === 'inline-advanced' ? require('./desktop-native-java-variable-inline.cjs') : undefined;
const moveKeys013 = keyScope013 === 'sql-file-move' ? require('./desktop-native-sql-file-move-013.cjs') : undefined;
const symbolKeys013 = keyScope013 === 'sql-symbol' ? require('./desktop-native-sql-symbol-013.cjs') : undefined;
const commonKeys012 = keyScope012 === 'common' ? require('./desktop-native-common-editor-012.cjs') : undefined;
const javaEditorKeys012 = keyScope012 === 'java-editor' ? require('./desktop-native-java-editor-proofs.cjs') : undefined;
const sqlTypeKeys012 = keyScope012 === 'sql-type' ? require('./desktop-native-sql-type-completion.cjs') : undefined;
const javaTools012 = keyScope012 === 'java-tools' ? require('./desktop-native-java-run-tools-012.cjs') : undefined;
const forceKeys012 = keyScope012 === 'java-force' ? require('./desktop-native-java-force-execution.cjs') : undefined;
const blocks011 = keyScope011 === 'blocks' ? require('./desktop-native-block-navigation-011.cjs') : undefined;
const parameters011 = keyScope011 === 'parameter' ? require('./desktop-native-java-parameter.cjs') : undefined;
const dependentParameters011 = keyScope011 === 'parameter-dependencies' ? require('./desktop-native-java-parameter.cjs') : undefined;
const completion011 = keyScope011 === 'completion' ? require('./desktop-native-java-second-completion.cjs') : undefined;
const surround011 = keyScope011 === 'surround' ? require('./desktop-native-surround-011.cjs') : undefined;
const pointerKeys = currentKeys ? require('./desktop-native-editor-input.cjs') : undefined;
const javaStatements = currentKeys && !databaseOnly ? require('./desktop-native-java-statements.cjs') : undefined;
const sqlStatements = currentKeys && !javaOnly ? require('./desktop-native-sql-keymap-090.cjs') : undefined;
const workbenchKeys = currentKeys ? require('./desktop-native-workbench-keymap-090.cjs') : undefined;
const essentialKeys = currentKeys || nextKeys || process.env.RB_DESKTOP_SMOKE_KEYMAP_080 === '1' ? require('./desktop-native-essential-keymap.cjs') : undefined;
const newKeymap = Boolean(essentialKeys) || process.env.RB_DESKTOP_SMOKE_KEYMAP_070 === '1';
const contextKeys = newKeymap || process.env.RB_DESKTOP_SMOKE_KEYMAP_060 === '1';
const reviewKeys = contextKeys || process.env.RB_DESKTOP_SMOKE_KEYMAP_050 === '1';
const toolKeys = reviewKeys || process.env.RB_DESKTOP_SMOKE_KEYMAP_040 === '1';
const minorKeys = toolKeys || process.env.RB_DESKTOP_SMOKE_KEYMAP_030 === '1';
const expandedKeys = minorKeys || process.env.RB_DESKTOP_SMOKE_KEYMAP_V4 === '1';
const ideKeys = expandedKeys || process.env.RB_DESKTOP_SMOKE_IDE_KEYS === '1';
const javaKeys = expandedKeys && !databaseOnly ? require('./desktop-native-java-keymap.cjs') : undefined;
const declarationKeys = newKeymap ? require('./desktop-native-declaration-usage.cjs') : undefined;
const databaseFocusKeys = newKeymap ? require('./desktop-native-db-focus.cjs') : undefined;
const localInlineKeys = essentialKeys && !databaseOnly ? require('./desktop-native-java-local-inline.cjs') : undefined;
const ideSource = 'Desktop keyboard fixture';
const siblingSource = 'Sibling keyboard fixture';
const databaseToolName = reviewKeys ? 'Database Output' : 'Query Results';
assert.ok(executable && outputParent && ['mariadb', 'mysql'].includes(engine),
  'Usage: node test/desktop-native-host.cjs <installed Rocketbrain.exe> <output directory> [mariadb|mysql]');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(outputParent, { recursive: true });
const output = fs.mkdtempSync(path.join(fs.realpathSync(outputParent), 'installed-'));
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const executableSha256 = sha256(exe);
const steps = [];
let verifiedInstalledBuild;
const modernDesktop = version => /^0\.(\d+)\.\d+$/.test(version || '') && Number(version.split('.')[1]) >= 27;
const step = (action, result) => {
  steps.push({ action, result });
  fs.writeFileSync(path.join(output, 'completed-steps.json'), JSON.stringify(steps, null, 2));
};

async function waitFor(action, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  for (;;) {
    const result = await action();
    if (result) return result;
    if (Date.now() >= deadline) throw Error(message);
    await delay(100);
  }
}

function createInstalledRun(db) {
  const { chromium } = browserRuntime();
  assert.ok(chromium, 'A local Playwright/Chromium runtime is required.');
  const app = path.join(path.dirname(exe), 'resources', 'app');
  const builtIns = path.join(app, 'extensions');
  const bundled = fs.readdirSync(builtIns).flatMap(name => {
    const file = path.join(builtIns, name, 'package.json');
    return fs.existsSync(file) ? [{ name, manifest: JSON.parse(fs.readFileSync(file, 'utf8')) }] : [];
  }).find(({ manifest }) => manifest.publisher + '.' + manifest.name === 'rocketbrain-local.rocketbrain');
  assert.ok(bundled, 'No built-in Rocketbrain extension manifest was found.');
  const product = JSON.parse(fs.readFileSync(path.join(app, 'product.json'), 'utf8'));
  assert.equal(product.nameShort, 'Rocketbrain');
  assert.equal(product.rocketbrainDesktop.extensionVersion, bundled.manifest.version);
  const hashes = {
    installedWorkbenchSha256: sha256(path.join(app, 'out/vs/workbench/workbench.desktop.main.js')),
    installedExtensionSha256: sha256(path.join(builtIns, bundled.name, 'dist/extension.js'))
  };

  const profile = path.join(output, 'profile');
  const user = path.join(profile, 'User');
  const extensions = path.join(output, 'extensions');
  const driver = path.join(output, 'driver');
  const project = path.join(output, 'maven');
  for (const folder of [user, extensions, driver]) fs.mkdirSync(folder, { recursive: true });
  const isolatedGit = scm016 || externalRecent019;
  fs.cpSync(path.join(root, 'test/fixtures/java/maven'), project,
    { recursive: true, filter: file => path.basename(file) !== 'target' && (!isolatedGit || path.basename(file) !== '.git') });
  javaKeys?.seedJavaKeymapFixture(project);
  if (minorKeys && javaKeys) javaKeys.seedJavaSmartStepFixture(project);
  if (contextKeys && javaKeys) javaKeys.seedExtractionShortcutFixture(project);
  if (newKeymap && javaKeys) javaKeys.seedRefactoringShortcutFixture(project);
  declarationKeys?.seedDeclarationUsageFixture(project);
  if (!isolatedGit) essentialKeys?.seedEssentialKeys(project);
  if (essentialKeys) declarationKeys.seedRoutineUsageFixture(project);
  localInlineKeys?.seedLocalInlineFixture(project);
  pointerKeys?.seedEditorInput(project);
  javaStatements?.seedJavaStatementsFixture(project);
  sqlStatements?.seedSqlKeymap090(project);
  workbenchKeys?.seedNativeWorkbench090(project);
  nextJavaNavigationKeys?.seedJavaNavigationFixture(project);
  nextDatabaseKeys?.seedDbWorkbenchKeys(project);
  databaseRunConfigurations?.seedDatabaseRunConfigurations(project);
  blocks011?.seedBlockNavigation(project);
  parameters011?.seedIntroduceParameterShortcut(project);
  dependentParameters011?.seedDependentParameterShortcut(project);
  completion011?.seedSecondCompletionShortcut(project);
  surround011?.seedSurroundFixture(project);
  commonKeys012?.seedCommonEditorKeys(project);
  javaEditorKeys012?.seedJavaEditorKeyProofs(project);
  sqlTypeKeys012?.seedSqlTypeShortcut(project);
  forceKeys012?.seedNativeForceExecution(project);
  searchKeys013?.seedSearchNavigation(project);
  contextKeys013?.seedJavaContextLaunch(project);
  copyReferenceKeys?.seedJavaCopyReference(project);
  javaIntentionKeys?.seedJavaIntention(project);
  expectedProposalsKeys?.seedExpectedProposals(project);
  expectedCollectionsKeys?.seedExpectedProposals(project);
  expectedNestedKeys?.seedExpectedProposals(project);
  expectedStaticArgumentsKeys?.seedExpectedProposals(project);
  expectedVisibleMembers022?.seedExpectedProposals(project);
  expectedWildcardBounds022?.seedExpectedProposals(project);
  expectedTypedCall023?.seedExpectedProposals(project);
  variableInlineKeys?.seedVariableInline(project);
  moveKeys013?.seedSqlFileMove(project);
  symbolKeys013?.seedSqlSymbol(project);
  sqlSecond014?.seedSqlSecondCompletionFixture(project);
  sqlRoutine014?.seedSqlRoutineShortcutFixture(project);
  javaExpected014?.seedJavaExpectedContexts(project);
  oracleKeys014?.seedOracleProbe(project, oracleFixture014);
  clipboard014?.seedClipboardPaths(project);
  sharedEditor014?.seedSharedEditorKeys(project);
  oracleBreakpoints015?.seedOracleBreakpointFixture(project);
  viewportFolding015?.seedViewportFolding(project);
  sqlCopyReference016?.seedSqlCopyReferenceFixture(project);
  sqlTypedRefactor016?.seedTypedRoutineRefactor(project);
  sqlElementMove016?.seedSqlElementMove(project);
  sharedInteraction016?.seedSharedInteraction(project);
  generate017?.seedDatabaseGenerate(project);
  recent017?.seedRecentChanges(project);
  navigation017?.seedWorkspaceNavigation(project);
  clipboard018?.seedClipboardHistory(project);
  sqlSurround018?.seedSqlSurround018(project);
  if (!databaseOnly) statements018?.seedAdvancedStatements(project);
  if (inspections018) {
    if (databaseOnly) inspections018.seedSqlWorkspaceInspection(project);
    else inspections018.seedJavaWorkspaceInspection(project);
  }
  namedJavaInspections019?.seedNamedInspectionMasks(project);
  evaluatedInline019?.seedEvaluatedInline(project);
  crossFileInline022?.seedCrossFileInline(project);
  instanceParameter021?.seedInstanceParameterShortcut(project);
  copyReferences021?.seedOwnedClipboardProofs(project);
  constructorInline019?.seedConstructorInline(project);
  declarationInline023?.seedDeclarationInline(project);
  if (keyScope019 === 'java-open-parameter') finalClassParameter022?.seedOpenClassParameterShortcut(project);
  else finalClassParameter022?.seedFinalClassParameterShortcut(project);
  if (symbols018) {
    if (databaseOnly) symbols018.seedNativeSqlSymbolProofs(project);
    else symbols018.seedNativeJavaSymbolProofs(project);
  }
  const buildSettings018 = build018?.seedMavenBuild(project, process.env.RB_DESKTOP_MAVEN_HOME, process.env.RB_DESKTOP_MAVEN_CACHE);
  const externalRecentSettings019 = externalRecent019?.seedNativeExternalRecentChanges(project);
  javaAttach019?.seedJavaAttach(project);
  editRefactor019?.seedNativeEditRefactorProofs(project);
  sqlWorkspaceSignature019?.seedWorkspaceSignature(project);
  sqlInsertSelect019?.seedSqlInsertSelectCompletion(project);
  pairedSql020?.seedPairedSqlProjectionMove(project);
  extractSql020?.seedSqlRoutineExtraction020(project);
  namedSql020?.seedSqlNamedMaskInspection(project);
  sqlUnion021?.seedSqlInsertUnionCompletion(project);
  sqlRoutineTypes021?.seedSqlRoutineArgumentCompletion(project);
  sqlFunctionSignature021?.seedWorkspaceFunctionSignature(project);
  sqlSignatureAtCall022?.seedSqlSignatureAtCall(project);
  sqlFormalRename022?.seedSqlFormalRename(project);
  sqlNestedProof022?.seedSqlNestedVariable(project);
  sqlLoopProof022?.seedSqlLoopVariable(project);
  sqlRepeatCase023?.seedSqlRepeatCaseVariable(project);
  sqlNullPredicate023?.seedSqlNullPredicateVariable(project);
  sqlScalarProof022?.seedSqlScalarParameter(project);
  sqlDependentProof022?.seedSqlDependentParameter(project);
  expandedJavaCompletion019?.seedInheritedSecondCompletionShortcut(project);
  statementHeaders019?.seedStatementHeaderShortcuts(project);
  if (background017) {
    backgroundProbe017 = databaseOnly ? background017.seedNativeBackgroundImportProject(project, db.nativeBackgroundImport) :
      background017.seedSpringBackgroundProbe(project, { springProject: process.env.RB_DESKTOP_SPRING_PROJECT,
        runtimePath: process.env.RB_DESKTOP_BACKGROUND_JAVA_RUNTIME });
  }
  const agentSettings = agentSessions015?.seedAgentSessionsFixture(project);
  const scmSettings = scm016?.seedNativeScmFixture(project);
  sqlRefactorings?.seedSqlRefactorings(project);
  const settings = {
    'rocketbrain.java.enabled': !databaseOnly,
    'editor.multiCursorModifier': 'alt',
    ...((currentKeys || nextKeys || keyScope) && { 'window.customMenuBarAltFocus': false }),
    ...(keyScope && { 'editor.inlayHints.enabled': 'off' }),
    'workbench.startupEditor': 'none',
    'window.dialogStyle': 'custom',
    ...(moveKeys013 && { 'files.simpleDialog.enable': true }),
    ...(sharedEditor014 && { 'files.autoSave': 'off', 'editor.formatOnSave': false }),
    ...agentSettings,
    ...scmSettings,
    ...backgroundProbe017?.settings,
    ...buildSettings018,
    ...externalRecentSettings019,
    ...editRefactor019?.nativeEditRefactorProofSettings,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoCheckUpdates': false,
    'extensions.ignoreRecommendations': true,
    'git.autofetch': false,
    'security.workspace.trust.enabled': false,
    'http.proxy': 'http://127.0.0.1:9',
    'http.proxySupport': 'override'
  };
  if (!databaseOnly) {
    const javaHome = fs.realpathSync(process.env.RB_DESKTOP_JAVA_HOME ||
      path.join(root, 'research/implementation/runtimes/temurin25/extracted/jdk-25.0.5+8'));
    binaryJavaCompletion019?.seedBinarySecondCompletionShortcut(project, javaHome);
    const serverPath = fs.realpathSync(process.env.RB_DESKTOP_JDTLS ||
      path.join(root, 'test-output/java-runtime/jdtls-1.63.0'));
    const debugBundle = resolveDebugBundle(process.env.RB_DESKTOP_JAVA_DEBUG_BUNDLE, serverPath);
    assert.ok(debugBundle, 'The pinned Java debug bundle must be available for the launch test.');
    Object.assign(settings, {
      'rocketbrain.java.javaHome': javaHome,
      'rocketbrain.java.serverPath': serverPath,
      'rocketbrain.java.debugBundlePath': debugBundle.path,
    });
    if (toolKeys) settings['rocketbrain.java.stepFilters'] = { skipClasses: ['dev.rocketbrain.ForceStepCalls'] };
  }
  if (oracleFixture014) {
    settings['rocketbrain.java.javaHome'] = fs.realpathSync(process.env.RB_DESKTOP_JAVA_HOME);
    settings['rocketbrain.oracle.probeProfiles'] = [oracleFixture014.profile];
  }
  fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify(settings));
  fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
    publisher: 'rocketbrain-smoke', name: 'desktop-native-driver', version: '1.0.0',
    engines: { vscode: '^1.100.0' }, main: './driver.cjs',
    activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
  }));
  fs.copyFileSync(path.join(__dirname, 'desktop-native-driver.cjs'), path.join(driver, 'driver.cjs'));
  const configPath = path.join(output, 'db-connection.json');
  fs.writeFileSync(configPath, JSON.stringify(db.config), { flag: 'wx', mode: 0o600 });

  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !key.startsWith('ROCKETBRAIN_') && key !== 'ELECTRON_RUN_AS_NODE' &&
    !/^GIT_CONFIG_(COUNT|(?:KEY|VALUE)_\d+)$/i.test(key)));
  for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY']) env[key] = 'http://127.0.0.1:9';
  env.NO_PROXY = 'localhost,127.0.0.1';
  env.RB_DESKTOP_SMOKE_ROOT = output;
  env.RB_DESKTOP_SMOKE_SQL_PROFILE_SCHEMA = sqlProfileType024?.profileSchema || '';
  env.RB_DESKTOP_SMOKE_IDE_SOURCE = ideKeys || primaryDbFlow ? ideSource : '';
  env.RB_DESKTOP_SMOKE_SIBLING_SOURCE = toolKeys ? siblingSource : '';
  const owned = ['shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir', 'agent-plugins-dir',
    'extensions-download-dir'].map(name => '--' + name + '=' + path.join(output, name));
  const child = spawn(exe, [project, '--new-window', '--user-data-dir=' + profile, '--extensions-dir=' + extensions,
    ...owned, '--extensionDevelopmentPath=' + driver, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-updates', '--disable-telemetry', '--disable-gpu',
    '--proxy-server=http://127.0.0.1:9', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: true, env: isolatedGit ? require('./desktop-native-scm-016.cjs').nativeScmEnv(env) : env });
  return { child, chromium, configPath, extensions, manifest: bundled.manifest, product, hashes };
}

const titlebar = page => page.locator('[id="workbench.parts.titlebar"] .rb-workbench-header');
const sidebar = page => page.locator('[id="workbench.parts.sidebar"]');
const secondarySidebar = page => page.locator('[id="workbench.parts.auxiliarybar"]');
const toolRail = page => page.locator('.rb-workbench-tool-rail:visible');
const panel = page => page.locator('[id="workbench.parts.panel"]');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const header = (page, name) => sidebar(page).locator('.pane-header').getByText(
  name === 'Database' && modernDesktop(verifiedInstalledBuild?.build) ? /^DATABASE EXPLORER$/i : name,
  { exact: true });
const action = (element, name) => element.locator('[aria-label]').filter({ visible: true })
  .and(element.locator(`[aria-label="${name}" i], [aria-label^="${name} (" i]`)).first();
const quickPicker = page => page.locator('.quick-input-widget:visible').first();
const activeEditor = (page, name) => editor(page).getByRole('tab', { name, selected: true });
async function closeActiveTab(page, name) {
  const tab = activeEditor(page, name);
  await tab.waitFor({ timeout: 15000 });
  await tab.hover();
  await tab.locator('.tab-actions .action-label[aria-label*="Close"]').first().click({ timeout: 10000 });
  await tab.waitFor({ state: 'hidden', timeout: 10000 });
}
const treeRow = label => label.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " monaco-list-row ")][1]');
const treeRowFocused = async row => await row.isVisible() && /\bfocused\b/.test(await row.getAttribute('class') || '');
const focusTree = pane => pane.locator('.monaco-list[tabindex="0"]').first().focus({ timeout: 10000 });
const readyFile = name => path.join(output, name + '.json');
const recorded = async name => waitFor(() => {
  if (fs.existsSync(readyFile('driver-error'))) throw Error(JSON.parse(fs.readFileSync(readyFile('driver-error'), 'utf8')).message);
  if (fs.existsSync(readyFile(name))) return JSON.parse(fs.readFileSync(readyFile(name), 'utf8'));
}, 22000, `Did not observe ${name} from the installed app.`);

async function assertResultsBelowEditor(page) {
  await panel(page).getByText(modernDesktop(verifiedInstalledBuild?.build) ? 'Database Output' : databaseToolName,
    { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  const [panelBounds, editorBounds] = await Promise.all([panel(page).boundingBox(), editor(page).boundingBox()]);
  assert.ok(panelBounds && editorBounds && panelBounds.y >= editorBounds.y + editorBounds.height - 3,
    'Query Results is not in the bottom workbench panel.');
}

async function assertSideLayout(page, secondaryName) {
  await secondarySidebar(page).getByText(secondaryName, { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  const [primary, center, secondary] = await Promise.all([sidebar(page).boundingBox(), editor(page).boundingBox(), secondarySidebar(page).boundingBox()]);
  assert.ok(primary && center && secondary && primary.x + primary.width <= center.x + 3 && center.x + center.width <= secondary.x + 3,
    'The Rocketbrain tools are not positioned around the editor in left and right docks.');
}

async function exerciseToolWindows(page, mode, { left, right, bottom }) {
  const tools = [sidebar(page), secondarySidebar(page), panel(page)];
  const selected = [header(page, left),
    tools[1].getByText(right, { exact: true }).first(),
    tools[2].getByText(bottom, { exact: true }).first()];
  const editorTab = editor(page).getByRole('tab', { selected: true }).first();
  const originalTab = await editorTab.getAttribute('aria-label');
  for (const target of selected) await target.waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+F12');
  for (const target of tools) await target.waitFor({ state: 'hidden', timeout: 10000 });
  assert.equal(await editorTab.getAttribute('aria-label'), originalTab);
  assert.equal(await toolRail(page).isVisible(), true);
  await page.keyboard.press('Control+Shift+F12');
  for (const target of selected) await target.waitFor({ timeout: 10000 });
  assert.equal(await editorTab.getAttribute('aria-label'), originalTab);
  step(`${mode} → Ctrl+Shift+F12 twice`, `Hid and restored ${left}, ${right}, and ${bottom} without changing the active editor`);
}

async function selectRunConfiguration(page) {
  const picker = page.locator('.quick-input-widget');
  await picker.getByText('Desktop smoke · Java App', { exact: true }).first().click({ timeout: 10000 });
}

async function chooseRunAnything(page, debug = false) {
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control');
  await page.keyboard.press('Control');
  const picker = quickPicker(page);
  await picker.locator('input').waitFor({ timeout: 10000 });
  await picker.getByText('Run Anything', { exact: true }).first().waitFor({ timeout: 10000 });
  await picker.locator('input').fill('Desktop smoke');
  await picker.getByText('Desktop smoke · Java App', { exact: true }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press(debug ? 'Shift+Enter' : 'Enter');
}

async function invocationPoint(page) {
  return lines(page).filter({ hasText: 'greeter.greet' }).evaluate(line => {
    let offset = line.textContent.indexOf('greeter.greet') + 'greeter.gr'.length;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (offset < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const rectangle = range.getBoundingClientRect();
        return { x: rectangle.x + rectangle.width / 2, y: rectangle.y + rectangle.height / 2 };
      }
      offset -= node.textContent.length;
    }
    throw Error('Java invocation was not rendered in the active editor.');
  });
}

async function exerciseJavaIdeKeys(page) {
  const picker = quickPicker(page);
  const expectTitle = title => picker.getByText(title, { exact: true }).first().waitFor({ timeout: 15000 });
  const cancel = async () => {
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden', timeout: 10000 });
  };
  // Give the real editor text focus before sending context-sensitive key presses.
  await lines(page).filter({ hasText: /class\s+App/ }).click({ timeout: 10000 });
  await page.keyboard.press('Control+F12');
  await expectTitle('File Structure');
  await page.keyboard.insertText('All declarations');
  await picker.getByText('All declarations', { exact: true }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Enter');
  await picker.getByText(/^main\b/).first().waitFor({ timeout: 40000 });
  await cancel();
  step('Java editor → Ctrl+F12', 'File Structure displayed the JDT declaration for App.main');

  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText('Greeter.java');
  await picker.locator('.monaco-list-row.focused').getByText('Greeter.java', { exact: true }).first().waitFor({ timeout: 15000 });
  await page.keyboard.press('Enter');
  await activeEditor(page, /Greeter\.java/).waitFor({ timeout: 10000 });
  step('Java editor → Ctrl+Shift+N', 'File search found and opened Greeter.java');

  await page.keyboard.press('Control+n');
  await expectTitle('Go to Class');
  await page.keyboard.insertText('App');
  await picker.getByText('App', { exact: true }).first().waitFor({ timeout: 30000 });
  await page.keyboard.press('Enter');
  await activeEditor(page, /App\.java/).waitFor({ timeout: 10000 });
  step('Java workspace → Ctrl+N', 'Go to Class found and opened the JDT App class');

  await page.keyboard.press('Control+Shift+a');
  await expectTitle('Find Action');
  await page.keyboard.insertText('Java Setup');
  await picker.getByText(/Java Setup/).first().waitFor({ timeout: 10000 });
  await cancel();
  step('Java workspace → Ctrl+Shift+A', 'Find Action displayed the Java Setup action');

  await page.keyboard.press('Shift');
  await page.keyboard.press('Shift');
  await picker.getByText(/Search Everywhere$/).first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText('Greeter.java');
  await picker.getByText('Greeter.java', { exact: true }).first().waitFor({ timeout: 10000 });
  await cancel();
  step('Java workspace → Double Shift', 'Search Everywhere found the workspace file in a separate picker');
}

async function exerciseJava(page, manifest) {
  const top = titlebar(page);
  await action(top, 'Java Mode').click({ timeout: 12000 });
  await header(page, 'Java Projects').waitFor({ state: 'visible', timeout: 10000 });
  await secondarySidebar(page).waitFor({ state: 'hidden', timeout: 10000 });
  step('Window toolbar → Java Mode', 'Java Projects docked left and Structure stays closed');
  await action(toolRail(page), 'Structure').click({ timeout: 10000 });
  await assertSideLayout(page, 'Outline');
  step('Left tool rail → Structure', 'Structure opened right when selected');
  const point = await invocationPoint(page);
  await page.keyboard.down('Control');
  try {
    await page.mouse.move(point.x, point.y);
    await delay(650);
    await page.mouse.click(point.x, point.y);
  } finally {
    await page.keyboard.up('Control');
  }
  await page.locator('.tabs-container .tab.active').filter({ hasText: /^Greeter\.java$/ })
    .waitFor({ state: 'visible', timeout: 10000 });
  step('Java editor → Ctrl+Click', 'Greeter.java declaration opened from App.java');
  await page.screenshot({ path: path.join(output, 'desktop-java-structure.png') });
  await page.getByRole('tab', { name: /App\.java/ }).click({ timeout: 8000 });
  if (ideKeys) await exerciseJavaIdeKeys(page);
  await declarationKeys?.exerciseJavaDeclarationUsages(page, step);
  if (javaKeys) {
    await javaKeys.exerciseTestNavigation(page, step);
    await javaKeys.exerciseJavaExistingKeys(page, step);
  }
  if (contextKeys) {
    await javaKeys.exerciseJavaMethodNavigation(page, step);
    await javaKeys.exerciseExtractionShortcut(page, step, path.join(output, 'maven'));
  }
  if (newKeymap) await javaKeys.exerciseRefactoringShortcuts(page, step, path.join(output, 'maven'));
  if (reviewKeys) await chooseRunAnything(page);
  else {
    await action(top, 'Run Java').click({ timeout: 10000 });
    await selectRunConfiguration(page);
  }
  assert.equal((await recorded('run-output')).greeting, true);
  assert.equal((await recorded('run-ended')).terminated, true);
  const hasRunTools = Boolean(manifest.contributes.views?.['rocketbrain-java-run']);
  if (hasRunTools) await require('./desktop-native-java-run-tools-012.cjs').exerciseJavaRunToolKeys(page, step);
  const runPanel = hasRunTools ? 'Run' : 'Debug Console';
  await panel(page).getByText(runPanel, { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  if (reviewKeys) step('Java workspace → Ctrl twice', 'Run Anything found the saved Java configuration and ran the real Maven fixture JVM to completion');
  else step('Window toolbar → Run Java', 'Fixture JVM printed its greeting and exited with console docked below the editor');
  if (toolKeys) await exerciseToolWindows(page, 'Java workspace', { left: 'Java Projects', right: 'Outline', bottom: runPanel });

  if (reviewKeys) await chooseRunAnything(page, true);
  else {
    await action(top, 'Debug Java').click({ timeout: 10000 });
    await selectRunConfiguration(page);
  }
  assert.equal((await recorded('debug-stopped')).reason, 'breakpoint');
  if (reviewKeys) step('Run Anything → Shift+Enter', 'Started the selected Java configuration under the debugger and reached its source breakpoint');
  await panel(page).getByText('Run and Debug', { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.debug-toolbar').getByRole('button', { name: /^Continue\b/ }).waitFor({ timeout: 10000 });
  await nextJavaBreakpointKeys?.exerciseEditBreakpoint(page, step);
  if (essentialKeys) await javaKeys.exerciseJavaQuickDebug(page, step);
  if (javaKeys) await javaKeys.exerciseJavaEvaluate(page, step);
  if (minorKeys) await javaKeys.exerciseJavaSmartStep(page, step);
  if (toolKeys) await javaKeys.exerciseJavaForceStep(page, step);
  await nextJavaBreakpointKeys?.exerciseTemporaryBreakpoint(page, step);
  await page.keyboard.press('F9');
  assert.equal((await recorded('debug-ended')).terminated, true);
  step('Window toolbar → Debug Java', 'Owned Java debug session stopped at breakpoint, resumed and exited');
  if (nextJavaDebugOnly) return;
  await localInlineKeys?.exerciseLocalInlineShortcut(page, step, path.join(output, 'maven'));
  await essentialKeys?.exerciseJavaEssentialKeys(page, step);
  await pointerKeys?.exerciseEditorInput(page, 'Java', step);
  if (!separateStatements) await javaStatements?.exerciseJavaStatements(page, step);
  await nextJavaNavigationKeys?.exerciseJavaNavigationNext(page, step, path.join(output, 'maven'));
}

async function gridFor(page, contents) {
  return waitFor(async () => {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const grid = frame.locator('#grid');
      if (await grid.isVisible().catch(() => false) && (await grid.textContent().catch(() => '') || '').includes(contents)) return frame;
    }
  }, 16000, `Query Results did not display the owned marker ${contents}.`);
}

async function firstResultRowVisible(frame) {
  const row = frame.locator('#grid tbody tr').first();
  await row.waitFor({ state: 'visible', timeout: 10000 });
  const [rowBounds, footerBounds] = await Promise.all([row.boundingBox(), frame.locator('#status').boundingBox()]);
  return Boolean(rowBounds && footerBounds && rowBounds.y >= 0 &&
    rowBounds.y + rowBounds.height <= footerBounds.y);
}

async function exercisePrimaryDatabaseFlow(page) {
  await action(titlebar(page), 'Database Mode').click({ timeout: 12000 });
  const explorer = sidebar(page);
  const group = explorer.getByText('Connections', { exact: true }).first();
  await group.waitFor({ state: 'visible', timeout: 15000 });
  const list = explorer.locator('.monaco-list[tabindex="0"]').first();
  await list.focus({ timeout: 10000 });
  await page.keyboard.press('Home');
  const groupRow = treeRow(group);
  for (let index = 0; index < 24 && !await treeRowFocused(groupRow); index++) {
    await page.keyboard.press('ArrowDown');
  }
  await waitFor(() => treeRowFocused(groupRow), 7000, 'The primary Database Explorer did not focus Connections.');
  if (await groupRow.getAttribute('aria-expanded') === 'false') await page.keyboard.press('ArrowRight');
  const source = explorer.getByText(ideSource, { exact: true }).first();
  await source.waitFor({ state: 'visible', timeout: 10000 });
  const sourceRow = treeRow(source);
  await page.keyboard.press('ArrowDown');
  await waitFor(() => treeRowFocused(sourceRow), 7000, 'The primary Database Explorer did not select the saved data source.');
  step('Primary Database Explorer selection',
    `Selected the visible Connections > ${ideSource} saved source row by its label before invoking F4.`);
  await delay(250);
  await list.focus({ timeout: 10000 });
  await page.keyboard.press('F4');
  await lines(page).filter({ hasText: 'Dedicated profile: ' + ideSource }).first()
    .waitFor({ state: 'visible', timeout: 15000 });
  step('Primary Database Explorer → F4', 'Focused the saved MySQL/MariaDB profile and opened its dedicated SQL console from the primary tree.');
  await lines(page).filter({ hasText: 'Dedicated profile: ' + ideSource }).first().click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('SELECT value_text FROM transaction_probe WHERE id = 1;');
  await page.keyboard.press('Control+Enter');
  const frame = await gridFor(page, 'original');
  await frame.locator('#grid tbody [data-result-cell]').filter({ hasText: /^original$/ }).first()
    .waitFor({ state: 'visible', timeout: 10000 });
  const [panelBounds, editorBounds] = await Promise.all([panel(page).boundingBox(), editor(page).boundingBox()]);
  assert.ok(panelBounds && editorBounds && panelBounds.y >= editorBounds.y + editorBounds.height - 3,
    'The live SQL result grid did not open below the editor.');
  await page.screenshot({ path: path.join(output, 'primary-database-flow.png') });
  step('Profile SQL console → Ctrl+Enter → result grid',
    'Ran SELECT against the owned live server and saw the fixture value original in the bottom result grid.');
}

async function databaseOutputFrame(page) {
  return waitFor(async () => {
    for (const candidate of page.frames()) {
      if (candidate.url().startsWith('vscode-webview://') &&
          await candidate.locator('#database-output').isVisible().catch(() => false)) return candidate;
    }
  }, 10000, 'Alt+8 did not display the Database Output log.');
}

async function databaseOutputByKey(page) {
  await lines(page).filter({ hasText: 'desktop_native_probe' }).first().click({ timeout: 10000 });
  await editor(page).locator('.monaco-editor.focused:visible').first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Alt+8');
  await assertResultsBelowEditor(page);
  const frame = await databaseOutputFrame(page);
  const log = frame.locator('#database-output-log');
  await log.getByText(/desktop_native_probe/).first().waitFor({ timeout: 10000 });
  assert.match(await log.textContent(), /1 row/i);
  await frame.locator('#database-output-show-results').click();
  await gridFor(page, '31807');

  await lines(page).filter({ hasText: 'desktop_native_probe' }).first().click({ timeout: 10000 });
  await page.keyboard.press('End');
  await page.keyboard.insertText('\nSELECT rocketbrain_missing_output_column;');
  await page.keyboard.press('Control+Enter');
  const missingColumn = /A column used by the query could not be found/i;
  await frame.locator('#message').filter({ hasText: missingColumn }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Alt+8');
  const errorOutput = (await databaseOutputFrame(page)).locator('#database-output-log [data-status="error"]');
  const errorEntry = errorOutput.filter({ hasText: 'SELECT rocketbrain_missing_output_column' });
  await errorEntry.waitFor({ timeout: 10000 });
  assert.match(await errorEntry.textContent(), missingColumn);
  await frame.locator('#database-output-show-results').click();
  step('Database workspace → Alt+8', 'Opened SQL output with the successful statement, its row count, and a separate real server error. Restored the result grid by its Results tab');
}

async function searchRowsByKey(page) {
  await lines(page).filter({ hasText: 'desktop_native_probe' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+Shift+F');
  const picker = quickPicker(page);
  await picker.getByText('Full-Text Search', { exact: true }).waitFor({ timeout: 10000 });
  await picker.getByText('Entire Current Database', { exact: true }).click({ timeout: 10000 });
  await picker.getByText('Search Database Rows', { exact: true }).waitFor({ timeout: 10000 });
  await picker.locator('input').fill('needle%_rocketbrain_050');
  await page.keyboard.press('Enter');
  const frame = await gridFor(page, 'needle%_rocketbrain_050');
  const found = await frame.locator('#grid tbody').textContent();
  assert.match(found, /transaction_probe/);
  assert.match(found, /search_keymap_probe/);
  assert.doesNotMatch(found, /needleXYZrocketbrain_050/);
  step('Database workspace → Ctrl+Alt+Shift+F', 'Found a literal percent and underscore in rows across two tables on the live server');
}

async function exerciseSqlCompletionRouting(page) {
  const frame = await gridFor(page, 'needle%_rocketbrain_050');
  const resultTabs = frame.locator('#tabs [role="tab"]');
  const before = await resultTabs.count();
  await lines(page).filter({ hasText: 'desktop_native_probe' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('\nSELECT 601318 AS completion_routing_probe FROM transaction_probe WHERE id = 1;');
  const suffix = 'probe WHERE id = 1;';
  for (const _ of suffix) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+Space');
  const completion = editor(page).locator('.suggest-widget.visible').first();
  await completion.waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Enter');
  await delay(450);
  assert.equal(await resultTabs.count(), before, 'Ctrl+Enter ran SQL while the completion list had focus.');
  await page.keyboard.press('Escape');
  await completion.waitFor({ state: 'hidden', timeout: 10000 });
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Enter');
  await gridFor(page, '601318');
  step('SQL completion → Ctrl+Enter', 'Left the result tabs untouched during completion and executed the same SQL after closing the completion list');
}

async function exerciseDatabaseRefreshRouting(page, frame, tree, config) {
  const newTable = 'aaa_keymap_catalog_refresh';
  const newRowValue = 'grid-refresh-witness';
  const witness = tree.getByText(newTable, { exact: true });
  const connection = await mysql.createConnection(config);
  try {
    await connection.query('CREATE TABLE aaa_keymap_catalog_refresh (id INT PRIMARY KEY) ENGINE=InnoDB');
    await connection.execute('UPDATE transaction_probe SET keymap_search_probe = ? WHERE id = 1', [newRowValue]);
    await focusExpandedTreeRoot(page, tree, tree.getByText(/^rocketbrain_fixture @/).first());
    assert.equal(await witness.count(), 0);
    await frame.locator('#grid [data-result-cell]').filter({ hasText: /^original$/ }).focus();
    await page.keyboard.press('Control+F5');
    await gridFor(page, newRowValue);
    assert.equal(await witness.count(), 0, 'Refreshing the grid unexpectedly refreshed the separate DB catalog.');
    step('Result grid → Ctrl+F5', 'Reloaded a live row without refreshing the explorer catalog');
    await focusExpandedTreeRoot(page, tree, tree.getByText(/^rocketbrain_fixture @/).first());
    await page.keyboard.press('Control+F5');
    await witness.waitFor({ timeout: 15000 });
    step('Database Explorer → Ctrl+F5', 'Refreshed the live catalog and found an externally created table');
  } finally {
    await connection.end();
  }
}

const readValue = async config => {
  const connection = await mysql.createConnection(config);
  try {
    const [rows] = await connection.query('SELECT id, value_text FROM transaction_probe ORDER BY id');
    assert.deepEqual(rows.map(row => row.id), [1, 2]);
    assert.equal(rows[1].value_text, 'second');
    return rows[0].value_text;
  } finally {
    await connection.end();
  }
};

async function focusExpandedTreeRoot(page, pane, label) {
  const row = treeRow(label);
  await focusTree(pane);
  await page.keyboard.press('Home');
  await waitFor(() => treeRowFocused(row), 6000, 'The root of the exact database tree was not focused.');
  if (await row.getAttribute('aria-expanded') === 'false') await page.keyboard.press('ArrowRight');
}

async function focusSavedDataSource(page, name = ideSource) {
  const connections = header(page, 'Database Connections');
  await connections.waitFor({ timeout: 10000 });
  const pane = connections.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " pane ")][1]');
  const group = pane.getByText('Connections', { exact: true }).first();
  const paneHeader = pane.locator('.pane-header').first();
  await waitFor(async () => {
    if (await group.isVisible()) return true;
    if (await paneHeader.getAttribute('aria-expanded') === 'false') {
      await paneHeader.click({ position: { x: 10, y: 10 }, timeout: 4000 });
    }
    return false;
  }, 10000, 'The Database Connections pane did not open and render its root.');
  await focusExpandedTreeRoot(page, pane, group);
  const source = pane.getByText(name, { exact: true }).first();
  await source.waitFor({ timeout: 10000 });
  // Move focus from the group to the source without invoking its click command.
  await delay(600); // Wait for the mode transition to finish moving focus between panels.
  await focusTree(pane);
  const row = treeRow(source);
  for (let index = 0; index < 12 && !await treeRowFocused(row); index++) {
    await page.keyboard.press('ArrowDown');
  }
  await waitFor(() => treeRowFocused(row), 6000, 'The exact saved data source was not focused.');
  await delay(200); // Allow the extension host's active-item context to reach the keybinding resolver.
  await focusTree(pane);
  return row;
}

async function openSourceConsole(page, name) {
  await focusSavedDataSource(page, name);
  await page.keyboard.press('F4');
  await lines(page).filter({ hasText: 'Dedicated profile: ' + name }).first().waitFor({ timeout: 15000 });
}

async function openSelectedDataSource(page) {
  await openSourceConsole(page, ideSource);
  step('Database Connections → F4', 'Opened a dedicated SQL console for the selected fixture data source');
  if (!expandedKeys) return;
  await focusSavedDataSource(page);
  await page.keyboard.press('Control+Shift+F10');
  const picker = quickPicker(page);
  await picker.getByText('Query Consoles', { exact: true }).waitFor({ timeout: 15000 });
  await picker.getByText(/^SQL console /).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  step('DB data source → Ctrl+Shift+F10', 'Opened the focused source’s own console list');
  await focusSavedDataSource(page);
  await page.keyboard.press('Control+Alt+Shift+s');
  await closeActiveTab(page, /Edit Desktop keyboard fixture/);
  step('DB data source → Ctrl+Alt+Shift+S', 'Opened properties for the focused saved source');
  await focusSavedDataSource(page);
  const editorTabs = page.getByRole('tab').filter({ hasText: /Desktop keyboard fixture/i });
  const consolesBefore = await editorTabs.count();
  await page.keyboard.press('Control+Shift+q');
  await waitFor(async () => await editorTabs.count() > consolesBefore, 15000, 'No additional console opened for the focused data source.');
  await lines(page).filter({ hasText: 'Dedicated profile: ' + ideSource }).first().waitFor({ timeout: 15000 });
  step('DB data source → Ctrl+Shift+Q', 'Created an additional console for the focused source');
}

async function readConsoleConnectionId(page, marker) {
  await lines(page).filter({ hasText: /SELECT/i }).last().click({ timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(`SELECT CONNECTION_ID() AS ${marker};`);
  await page.keyboard.press('Control+Enter');
  const frame = await gridFor(page, marker);
  const value = Number(await frame.locator('#grid tbody [data-result-cell]').first().textContent());
  assert.ok(Number.isSafeInteger(value) && value > 0, 'The console returned its native SQL connection ID.');
  return value;
}

async function disconnectDataSourceByKey(page, config) {
  const selected = await readConsoleConnectionId(page, 'selected_source_thread');
  await openSourceConsole(page, siblingSource);
  const sibling = await readConsoleConnectionId(page, 'sibling_source_thread');
  assert.notEqual(selected, sibling);
  const external = await mysql.createConnection(config);
  const open = async connectionId => {
    const [rows] = await external.query('SELECT ID FROM information_schema.PROCESSLIST WHERE ID = ?', [connectionId]);
    return rows.length === 1;
  };
  try {
    assert.equal(await open(selected), true);
    assert.equal(await open(sibling), true);
    const row = await focusSavedDataSource(page);
    await page.keyboard.press('Control+F2');
    await waitFor(async () => !await open(selected), 10000, 'Ctrl+F2 did not disconnect the selected data source from the server.');
    assert.equal(await row.isVisible(), true);
    assert.equal(await open(sibling), true);
    step('DB data source → Ctrl+F2', 'Deactivated the focused profile and kept another profile on the same server connected, verified by connection ID');
  } finally {
    await external.end();
  }
}

async function focusDatabaseTable(page, tree, config, label) {
  const root = tree.getByText(`${config.database} @ ${config.host}`, { exact: true }).first();
  const row = treeRow(label);
  await focusExpandedTreeRoot(page, tree, root);
  // Every child of the active schema is collapsed, so ArrowDown traverses sibling objects.
  for (let index = 0; index < 16; index++) {
    if (await treeRowFocused(row)) break;
    await page.keyboard.press('ArrowDown');
  }
  await waitFor(() => treeRowFocused(row), 6000, 'The exact live table was not focused.');
  await delay(200);
  await focusTree(tree);
}

async function openSelectedDatabaseTable(page, tree, config, label) {
  const sql = lines(page).filter({ hasText: /SELECT\s+\*\s+FROM.*transaction_probe/ });
  await focusDatabaseTable(page, tree, config, label);
  if (expandedKeys) {
    await page.keyboard.press('Control+b');
    const definition = lines(page).filter({ hasText: /CREATE\s+TABLE.*transaction_probe/ }).first();
    await definition.waitFor({ timeout: 15000 });
    await page.keyboard.press('Control+F4');
    await definition.waitFor({ state: 'hidden' });
    step('DB table → Ctrl+B', 'Opened the focused table’s live CREATE TABLE definition');

    await focusDatabaseTable(page, tree, config, label);
    await page.keyboard.press('Control+F6');
    await closeActiveTab(page, /Modify transaction_probe/);
    step('DB table → Ctrl+F6', 'Opened the editor for the focused table');

    await focusDatabaseTable(page, tree, config, label);
    await page.keyboard.press('Control+Alt+g');
    await activeEditor(page, /schema\.sql/).waitFor({ timeout: 15000 });
    await lines(page).filter({ hasText: /CREATE\s+TABLE.*transaction_probe/ }).first().waitFor({ timeout: 15000 });
    await page.keyboard.press('Control+F4');
    step('DB table → Ctrl+Alt+G', 'Opened the reviewed DDL script for the focused table');
    await focusDatabaseTable(page, tree, config, label);
  }
  assert.equal(await sql.count(), 0);
  await page.keyboard.press('F4');
  await sql.first().waitFor({ timeout: 15000 });
  step('Database Explorer table → F4', 'Opened the selected transaction_probe table SQL and its live rows');
}

async function readQueryHistoryByKey(page) {
  const picker = quickPicker(page);
  await lines(page).filter({ hasText: 'desktop_native_probe' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+e');
  await picker.getByText('SQL Query History', { exact: true }).first().waitFor({ timeout: 12000 });
  await picker.getByText(/SELECT 31807 AS desktop_native_probe/).first().waitFor({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('SQL console → Ctrl+Alt+E', 'Query History showed the actual successful fixture query after the opt-in');
}

async function openReferencedTable(page, config, expected) {
  const result = await gridFor(page, expected);
  const tabs = result.locator('#tabs [role="tab"]');
  const previous = new Set(await tabs.evaluateAll(elements => elements.map(element => element.id)));
  await action(titlebar(page), 'Open SQL Console').click({ timeout: 10000 });
  await lines(page).filter({ hasText: 'This editor owns an independent read-only session.' }).first().waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: /SELECT/i }).last().click({ timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('SELECT value_text FROM `' + config.database + '`.`transaction_probe`;');
  await page.keyboard.press('End');
  for (let offset = 0; offset < 8; offset++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('F4');
  await lines(page).filter({ hasText: /SELECT\s+\*\s+FROM.*transaction_probe/ }).first().waitFor({ timeout: 15000 });
  const id = await waitFor(async () => (await tabs.evaluateAll(elements => elements.map(element => element.id)))
    .find(value => !previous.has(value)), 10000, 'F4 did not create a new table result.');
  await result.locator('#' + id).click({ timeout: 10000 });
  await result.locator('#grid').getByText(expected, { exact: true }).waitFor({ timeout: 10000 });
  step('SQL table reference → F4', 'Opened data for the exact qualified table reference in the active live catalog');
}

async function cancelQueryByKey(page, config, fromGrid = false, backgroundPicker = false) {
  const marker = backgroundPicker ? 'desktop_background_task_cancel' : fromGrid ? 'desktop_grid_keymap_cancel' : 'desktop_keymap_cancel';
  const external = await mysql.createConnection(config);
  const running = async () => {
    const [rows] = await external.query('SELECT INFO FROM information_schema.PROCESSLIST WHERE ID <> CONNECTION_ID() AND INFO LIKE ?', ['%'+marker+'%']);
    return rows.some(row => String(row.INFO).startsWith('SELECT SLEEP('));
  };
  try {
    await action(titlebar(page), 'Open SQL Console').click({ timeout: 10000 });
    await lines(page).filter({ hasText: 'This editor owns an independent read-only session.' }).first().waitFor({ timeout: 15000 });
    await lines(page).filter({ hasText: /SELECT/i }).last().click({ timeout: 10000 });
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('SELECT SLEEP(25) AS ' + marker + ';');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Enter');
    const deferred = page.getByText(/Finish the schema operation or pending import transaction before using a console/i).first();
    let retried = false;
    await waitFor(async () => {
      if (await running()) return true;
      if (!retried && await deferred.isVisible()) {
        // The catalog refresh can still be saving its snapshot after the table grid appears.
        retried = true;
        await delay(700);
        await page.keyboard.press('Control+Enter');
      }
      return false;
    }, 10000, 'The fixture query did not begin on the server.');
    if (fromGrid) {
      const frame = await waitFor(async () => {
        for (const candidate of page.frames()) {
          if (!candidate.url().startsWith('vscode-webview://')) continue;
          const cancel = candidate.locator('#cancel-result-query');
          if (await cancel.isVisible().catch(() => false)) return candidate;
          const tab = candidate.locator('#tabs [role="tab"][title*="' + marker + '"]');
          if (await tab.isVisible().catch(() => false)) await tab.click({ timeout: 1000 });
        }
      }, 9000, 'The running result did not show the grid cancellation control.');
      await frame.locator('#result-content').focus();
    }
    if (backgroundPicker) {
      await page.keyboard.press('Control+Shift+F2');
      const picker = quickPicker(page);
      await picker.getByText('Stop Background Processes', { exact: true }).waitFor({ timeout: 5000 });
      await picker.getByText('Running SQL query', { exact: true }).first().click({ timeout: 5000 });
    } else await page.keyboard.press('Control+F2');
    await waitFor(async () => !await running(), 8000, 'The keyboard cancellation did not stop the server query.');
    step(backgroundPicker ? 'SQL console → Ctrl+Shift+F2' : fromGrid ? 'Running result grid → Ctrl+F2' : 'SQL console → Ctrl+F2',
      'Stopped a running statement, verified from a separate database connection');
  } finally {
    await external.end();
  }
}

async function exerciseDatabase(page, config) {
  const top = titlebar(page);
  await action(top, 'Database Mode').click({ timeout: 12000 });
  if (!uiDatabaseConnect) await header(page, 'Database').waitFor({ state: 'visible', timeout: 10000 });
  if (uiDatabaseConnect) {
    await sidebar(page).getByRole('button', { name: engine === 'mysql' ? 'MySQL' : 'MariaDB', exact: true })
      .click({ timeout: 10000 });
    const connection = page.getByRole('dialog', { name: engine === 'mysql' ? 'MySQL Data Source' : 'MariaDB Data Source' });
    await connection.waitFor({ state: 'visible', timeout: 10000 });
    const field = name => connection.getByText(name, { exact: true }).locator('..').locator('input');
    await field('Name').fill('Owned ' + (engine === 'mysql' ? 'MySQL' : 'MariaDB') + ' fixture');
    await field('Host').fill(config.host);
    await field('Port').fill(String(config.port));
    await field('User').fill(config.user);
    await field('Database / Schema').fill(config.database);
    await field('Password').fill(config.password);
    await connection.getByRole('button', { name: 'Test Connection' }).click();
    await connection.getByText(/Verified rocketbrain_fixture/i).waitFor({ timeout: 15000 });
    const verified = await connection.locator('.rb-dialog-description').textContent();
    await connection.getByRole('button', { name: 'Save and Connect' }).click();
    await connection.waitFor({ state: 'hidden', timeout: 15000 });
    await header(page, 'Database').waitFor({ state: 'visible', timeout: 15000 });
    const source = sidebar(page).getByText('Owned ' + (engine === 'mysql' ? 'MySQL' : 'MariaDB') + ' fixture',
      { exact: true }).first();
    await treeRow(source).locator('.monaco-tl-twistie').click({ timeout: 10000 });
    await sidebar(page).getByText('transaction_probe', { exact: true }).first().waitFor({ timeout: 15000 });
    step('Data Source dialog → Test Connection → Save and Connect',
      `${engine} connected through installed UI; ${verified}`);
  }
  if (modernDesktop(verifiedInstalledBuild?.build)) {
    await action(top, 'Files').click({ timeout: 10000 });
  }
  await assertSideLayout(page, modernDesktop(verifiedInstalledBuild?.build) ? 'Files' : 'Explorer');
  if (!modernDesktop(verifiedInstalledBuild?.build)) await assertResultsBelowEditor(page);
  step('Window toolbar → Database Mode', `Database Explorer left, Files right, and ${modernDesktop(verifiedInstalledBuild?.build) ? 'Database Output' : databaseToolName} below the editor`);

  if (ideKeys) await openSelectedDataSource(page);
  if (toolKeys) await disconnectDataSourceByKey(page, config);
  // Shared workspace history deliberately omits queries from dedicated profile consoles.
  if (modernDesktop(verifiedInstalledBuild?.build)) {
    await action(top, 'More Database Actions').click({ timeout: 10000 });
    await quickPicker(page).getByText('Open SQL Console', { exact: true }).first().click({ timeout: 10000 });
  } else await action(top, 'Open SQL Console').click({ timeout: 10000 });
  await lines(page).filter({ hasText: 'This editor owns an independent read-only session.' }).first().waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: /SELECT/i }).last().click({ timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('SELECT 31807 AS desktop_native_probe;');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Enter');
  const sqlGrid = await gridFor(page, '31807');
  await assertResultsBelowEditor(page);
  if (modernDesktop(verifiedInstalledBuild?.build) && verifiedInstalledBuild.build !== '0.27.0') {
    assert.equal(await firstResultRowVisible(sqlGrid), true,
      'SQL result: the first row is clipped by the Database Output footer at the default panel size.');
    await page.screenshot({ path: path.join(output, 'desktop-db-default-sql-grid.png') });
    step('Database Output → first SQL result row', 'The row is visible above the footer at the default panel size.');
  }
  step('SQL console → Ctrl+Enter', 'Observed marker 31807 in the bottom panel after the statement terminator');
  if (toolKeys) await exerciseToolWindows(page, 'Database workspace', { left: 'Database', right: 'Explorer', bottom: databaseToolName });
  if (ideKeys) await readQueryHistoryByKey(page);
  if (reviewKeys) {
    await databaseOutputByKey(page);
    await searchRowsByKey(page);
  }
  if (contextKeys) await exerciseSqlCompletionRouting(page);
  if (newKeymap) {
    await waitFor(() => action(top, 'Run SQL').isEnabled(), 12000, 'The SQL editor still has a statement in progress.');
  }
  await declarationKeys?.exerciseSqlDeclarationUsages(page, step);
  await databaseFocusKeys?.exerciseSqlExplorerReveal(page, step);
  if (essentialKeys) {
    await databaseFocusKeys.exerciseSqlStructureAndBookmarks(page, step);
    await declarationKeys.exerciseSqlRoutineUsages(page, step, { functionOnly: mariaFunctionOnly });
    await essentialKeys.exerciseSqlEssentialKeys(page, step);
  }
  await pointerKeys?.exerciseEditorInput(page, 'Database', step);
  await sqlStatements?.exerciseSqlKeymap090(page, step);
  await nextDatabaseKeys?.exerciseDbWorkbenchKeys(page, step);
  await databaseRunConfigurations?.exerciseDatabaseRunConfigurations(page, step);
  await sqlRefactorings?.exerciseSqlRefactorings(page, step);

  const selectedDatabase = action(toolRail(page), 'Database Explorer');
  if (!await header(page, 'Database').isVisible()) await selectedDatabase.click({ timeout: 10000 });
  const tree = header(page, 'Database').locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " pane ")][1]');
  const preview = tree.getByText('transaction_probe', { exact: true }).first();
  if (ideKeys) await openSelectedDatabaseTable(page, tree, config, preview);
  else {
    if (!await preview.count()) {
      await tree.locator('.monaco-list-rows').first().hover();
      await page.mouse.wheel(0, 260);
    }
    await preview.hover({ timeout: 10000 });
    await action(treeRow(preview), 'Preview Table').click({ timeout: 10000 });
  }
  const frame = await gridFor(page, 'original');
  let needsPanelMaximize = verifiedInstalledBuild?.build === '0.27.0';
  if (modernDesktop(verifiedInstalledBuild?.build) && verifiedInstalledBuild.build !== '0.27.0') {
    await page.screenshot({ path: path.join(output, 'desktop-db-default-table-grid.png') });
    if (await firstResultRowVisible(frame)) {
      step('Database Output → first table row', 'The editable preview row is visible above the footer at the default panel size.');
    } else {
      step('Database Output → first table row', 'Placement gap: the first preview row is below the default panel fold.');
      needsPanelMaximize = true;
      await frame.locator('#result-content').hover();
      await page.mouse.wheel(0, 300);
      await waitFor(() => firstResultRowVisible(frame), 5000,
        'Scrolling the Database Output panel did not expose the first preview row.');
    }
  }
  if (needsPanelMaximize) {
    const maximize = panel(page).locator('[aria-label*="Maximize"], [title*="Maximize"]').filter({ visible: true }).first();
    if (await maximize.count()) {
      await maximize.click({ timeout: 10000 });
      step('Database Output → Maximize Panel', 'Opened the result grid in a usable panel height.');
    }
  }
  if (contextKeys) await exerciseDatabaseRefreshRouting(page, frame, tree, config);
  await frame.getByRole('button', { name: 'Enable Editing', exact: true }).click();
  await frame.locator('#edit-status').filter({ hasText: /Editing enabled/ }).waitFor({ timeout: 12000 });
  await databaseFocusKeys?.exerciseGridKeys(page, frame, config, step);
  if (essentialKeys) await databaseFocusKeys.exerciseGridDefinitionKey(page, frame, step);
  const cell = frame.locator('#grid').getByRole('button', { name: /Edit row .* column value_text/i }).filter({ hasText: /^original$/ });
  await cell.click({ timeout: 10000 });
  if (expandedKeys) {
    await page.keyboard.press('Shift+Space');
    await frame.locator('#grid tr.result-row-selected').filter({ hasText: 'original' }).waitFor();
    step('Result grid → Shift+Space', 'Selected the row containing the focused value');
    await page.keyboard.press('Control+F12');
    const chooser = frame.locator('#result-column-picker[open]');
    await chooser.getByText('value_text', { exact: true }).waitFor();
    if (contextKeys) {
      await page.keyboard.press('Control+Enter');
      await page.keyboard.press('Control+Alt+Shift+Enter');
      assert.equal(await chooser.isVisible(), true);
      await page.keyboard.press('Enter');
      await chooser.waitFor({ state: 'hidden', timeout: 10000 });
      step('Grid column picker → Enter only', 'Modified Enter left the picker open, while plain Enter accepted the selected column');
    } else await page.keyboard.press('Escape');
    step('Result grid → Ctrl+F12', 'Opened the column list for the current result');
    await cell.focus();
    await page.keyboard.press('Control+f');
    await frame.locator('#result-find-input').fill('second');
    await frame.locator('#result-find-status').filter({ hasText: /1\b/ }).waitFor();
    if (contextKeys) {
      const status = frame.locator('#result-find-status');
      await frame.locator('#result-find-input').fill('o');
      await status.filter({ hasText: /1 of 2|1\s*\/\s*2/ }).waitFor({ timeout: 10000 });
      await page.keyboard.press('Control+Enter');
      await page.keyboard.press('Control+Alt+Shift+Enter');
      assert.match(await status.textContent(), /1 of 2|1\s*\/\s*2/);
      await page.keyboard.press('Enter');
      await status.filter({ hasText: /2 of 2|2\s*\/\s*2/ }).waitFor({ timeout: 10000 });
      step('Grid search → Enter only', 'Modified Enter left the current search match in place, while plain Enter moved to the next match');
    }
    await page.keyboard.press('Escape');
    step('Result grid → Ctrl+F', 'Found the second row on the loaded page');
    await cell.focus();
    if (contextKeys) {
      const menu = frame.locator('#result-cell-menu');
      await page.keyboard.press('Control+Shift+F10');
      assert.equal(await menu.isVisible(), false);
      assert.equal(await quickPicker(page).isVisible(), false);
      await page.keyboard.press('Shift+F10');
      await menu.waitFor({ timeout: 10000 });
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden', timeout: 10000 });
      step('Grid cell → Shift+F10', 'Opened the cell menu. Ctrl+Shift+F10 opened neither the menu nor the saved data-source console picker');
    }
    await page.keyboard.press('Shift+Enter');
    const dialog = frame.locator('#cell-value-dialog[open]');
    await dialog.waitFor();
    await dialog.locator('#cell-value').fill('draft-to-revert');
    if (contextKeys) {
      await page.keyboard.press('Alt+8');
      await page.keyboard.press('Shift+Escape');
      assert.equal(await dialog.isVisible(), true);
      assert.equal(await dialog.locator('#cell-value').inputValue(), 'draft-to-revert');
      step('Grid value editor → Alt+8 and Shift+Esc', 'Kept the active value editor and its unsubmitted value open');
    }
    await page.keyboard.press('Control+Enter');
    const staged = frame.locator('#grid [data-result-cell]').filter({ hasText: /^draft-to-revert$/ });
    await staged.focus();
    step('Result grid → Shift+Enter', 'Opened the separate value editor and staged a value');
    await page.keyboard.press('Control+Alt+z');
    await cell.waitFor();
    assert.equal(await readValue(config), 'original');
    step('Result grid → Ctrl+Alt+Z', 'Reverted a staged value without a database write');
    await cell.focus();
    await page.keyboard.press('Shift+Enter');
  } else await frame.getByRole('button', { name: 'Edit Cell', exact: true }).click();
  const newValue = 'desktop-installed-commit';
  await frame.locator('#cell-value').fill(newValue);
  await frame.getByRole('button', { name: 'Stage Cell', exact: true }).click();
  assert.equal(await readValue(config), 'original');
  if (expandedKeys) {
    await frame.locator('#grid [data-result-cell]').filter({ hasText: newValue }).focus();
    await page.keyboard.press('Control+Enter');
  } else await frame.getByRole('button', { name: 'Review SQL', exact: true }).click();
  await frame.locator('#review-sql').filter({ hasText: /UPDATE .*transaction_probe/ }).waitFor({ timeout: 10000 });
  assert.match(await frame.locator('#review-sql').textContent(), new RegExp(newValue));
  if (expandedKeys) {
    await frame.locator('#review-panel').focus();
    await page.keyboard.press('Control+Enter');
    step('Result grid → Ctrl+Enter', 'Reviewed the SQL and applied it by key without auto-commit');
  } else await frame.getByRole('button', { name: 'Apply Reviewed Changes', exact: true }).click();
  await frame.locator('#edit-status').filter({ hasText: /Changes applied in this session/ }).waitFor({ timeout: 10000 });
  assert.equal(await readValue(config), 'original');
  await frame.getByRole('button', { name: 'Commit', exact: true }).click();
  await frame.locator('#edit-status').filter({ hasText: /Transaction committed/ }).waitFor({ timeout: 10000 });
  await gridFor(page, newValue);
  assert.equal(await readValue(config), newValue);
  step('Database Explorer → bottom result grid edit', 'Staged cell, reviewed UPDATE, applied, committed and read back by separate SQL client');
  const finalValue = reviewKeys ? await submitCommitByKey(page, frame, config, newValue) : newValue;
  if (minorKeys) await openReferencedTable(page, config, finalValue);
  if (expandedKeys) await cancelQueryByKey(page, config);
  if (minorKeys) await cancelQueryByKey(page, config, true);
}

async function exerciseRowSearchDialog(page) {
  if (['0.27.0', '0.28.0'].includes(verifiedInstalledBuild?.build)) {
    const restore = panel(page).locator('[aria-label*="Restore"], [title*="Restore"]').filter({ visible: true }).first();
    if (await restore.count()) await restore.click({ timeout: 10000 });
  }
  await action(titlebar(page), 'Database Mode').focus();
  await page.keyboard.press('Control+Alt+Shift+f');
  const dialog = await waitFor(async () => {
    for (const frame of page.frames()) {
      if (frame.url().startsWith('vscode-webview://') && await frame.locator('#term').isVisible().catch(() => false)) return frame;
    }
  }, 12000, 'Ctrl+Alt+Shift+F did not open the Full-Text Search dialog.');
  await dialog.locator('#term').fill('desktop-installed-commit');
  await dialog.locator('input[name="scope"][value="all"]').check();
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  const result = await waitFor(async () => {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const active = frame.locator('#tabs [role="tab"].active');
      if (await active.isVisible().catch(() => false) && /Database Search Results/.test(await active.textContent() || '')) return frame;
    }
  }, 20000, 'Database Search Results did not open after submitting the dialog.');
  await result.locator('#grid').getByText('desktop-installed-commit', { exact: true }).first()
    .waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(output, 'desktop-db-row-search.png') });
  step('Database workspace → Ctrl+Alt+Shift+F',
    'Opened Full-Text Search, searched the current MySQL/MariaDB database, and saw the committed row in Database Search Results.');
}

async function exerciseWorkbenchKeys(page, mode) {
  if (!workbenchKeys) return;
  await workbenchKeys.exerciseSwitcher(page, mode, step);
  await workbenchKeys.exerciseToolDocks(page, mode, step);
  await workbenchKeys.exerciseRecentChanges(page, mode, step, path.join(output, 'maven'));
  await workbenchKeys.openFocusedGitDiff(page, mode, step);
  await workbenchKeys.exerciseCompareOptionsAndLeft(page, mode, step);
  if (mode === 'Database') await workbenchKeys.exerciseCompareRight(page, step);
}

async function submitCommitByKey(page, frame, config, priorValue) {
  const value = 'desktop-keyboard-submit-commit';
  const cell = frame.locator('#grid [data-result-cell]').filter({ hasText: priorValue }).first();
  await cell.focus();
  await page.keyboard.press('Shift+Enter');
  await frame.locator('#cell-value').fill(value);
  await frame.getByRole('button', { name: 'Stage Cell', exact: true }).click();
  await frame.locator('#grid [data-result-cell]').filter({ hasText: value }).focus();
  await page.keyboard.press('Control+Alt+Shift+Enter');
  await frame.locator('#review-sql').filter({ hasText: value }).waitFor({ timeout: 10000 });
  assert.equal(await readValue(config), priorValue);
  await waitFor(() => frame.locator('#review-panel').evaluate(section => section === document.activeElement),
    6000, 'The staged SQL review did not receive keyboard focus.');
  await page.keyboard.press('Control+Alt+Shift+Enter');
  await frame.locator('#edit-status').filter({ hasText: 'Changes committed.' }).waitFor({ timeout: 10000 });
  assert.equal(await readValue(config), value);
  step('Result grid → Ctrl+Alt+Shift+Enter', 'Reviewed the exact UPDATE without writing, then submitted and committed by key. A separate SQL session saw the new value');
  return value;
}

async function run(db) {
  const { child, chromium, configPath, extensions, manifest, product, hashes } = createInstalledRun(db);
  let endpoint, browser, page, stopped, failure, tail = '';
  const capture = data => {
    tail = (tail + data.toString()).slice(-16000);
    endpoint ||= tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { stopped = { error }; });
  child.on('exit', code => { stopped = { code }; });
  try {
    await waitFor(() => endpoint || stopped, 25000, 'The isolated desktop did not start a local DevTools connection.');
    if (stopped) throw Error('The installed desktop aborted startup.', { cause: stopped.error });
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await titlebar(candidate).count()) return candidate;
      }
    }, 16000, 'The desktop Workbench window did not render.');
    if (expandedKeys) await page.bringToFront();
    const ready = await waitFor(() => {
      if (fs.existsSync(readyFile('driver-error'))) throw Error(JSON.parse(fs.readFileSync(readyFile('driver-error'), 'utf8')).message);
      if (fs.existsSync(readyFile('ready'))) return JSON.parse(fs.readFileSync(readyFile('ready'), 'utf8'));
    }, 100000, 'The bundled extension did not activate on the owned fixture.');
    assert.equal(ready.bundled, true);
    assert.equal(ready.extension, manifest.version);
    assert.deepEqual(fs.readdirSync(extensions).filter(name => name.startsWith('rocketbrain-local.rocketbrain')), []);
    if (modernDesktop(product.rocketbrainDesktop.version)) {
      const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
      await importSettings.waitFor({ state: 'visible', timeout: 10000 });
      await importSettings.getByRole('button', { name: 'Skip Import' }).click({ timeout: 10000 });
      await importSettings.waitFor({ state: 'hidden', timeout: 10000 });
      step('First run → Skip Import', 'Continued to the installed workbench in the disposable profile.');
    }
    verifiedInstalledBuild = {
      executableSha256, ...hashes, product: product.nameShort, core: ready.vscode,
      build: product.rocketbrainDesktop.version, codeOssCommit: product.rocketbrainDesktop.codeOssCommit,
      extension: ready.extension, bundledVsixSha256: product.rocketbrainDesktop.extensionVsixSha256,
      builtInExtension: ready.bundled, database: db.server.version,
      scope: primaryDbFlow ? 'primary-database-flow' : keyScope ? keyScope + (databaseOnly ? '-database' : '-java') :
        nextDbOnly ? 'database-next' : nextJavaNavigationOnly ? 'java-navigation-next' : nextJavaDebugOnly ? 'java-debug-next' :
        statementsOnly ? 'statements-java' : pointerOnly ? 'pointer-java' :
        workbenchOnly ? (databaseOnly ? 'workbench-database' : 'workbench-java') :
        javaOnly ? 'java' : databaseOnly ? 'database' : 'java-and-database'
    };
    if (primaryDbFlow) {
      await exercisePrimaryDatabaseFlow(page);
    } else if (keyScope019) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (externalRecent019) await externalRecent019.exerciseNativeExternalRecentChanges(page, mode, step, project);
      else if (javaAttach019 && !databaseOnly) await javaAttach019.exerciseJavaAttach(page, step, project);
      else if (editRefactor019) await editRefactor019.exerciseNativeEditRefactorProofs(page, mode, step, project,
        process.env.RB_DESKTOP_EDIT_REFACTOR_IDS?.split(','));
      else if (sqlWorkspaceSignature019) await sqlWorkspaceSignature019.exerciseWorkspaceSignature(page, step);
      else if (sqlInsertSelect019) await sqlInsertSelect019.exerciseSqlInsertSelectCompletion(page, step);
      else if (pairedSql020) await pairedSql020.exercisePairedSqlProjectionMove(page, step);
      else if (extractSql020) await extractSql020.exerciseSqlRoutineExtraction020(page, step);
      else if (namedSql020) await namedSql020.exerciseSqlNamedMaskInspection(page, step, project);
      else if (sqlUnion021) await sqlUnion021.exerciseSqlInsertUnionCompletion(page, step);
      else if (sqlRoutineTypes021) await sqlRoutineTypes021.exerciseSqlRoutineArgumentCompletion(page, step);
      else if (sqlFunctionSignature021) await sqlFunctionSignature021.exerciseWorkspaceFunctionSignature(page, step);
      else if (sqlProfileType024) await sqlProfileType024.exerciseSqlProfileTypeCompletion(page, step, {
        openSavedConsole: openSourceConsole, profileName: siblingSource
      });
      else if (sqlSignatureAtCall022) await sqlSignatureAtCall022.exerciseSqlSignatureAtCall(page, step);
      else if (sqlFormalRename022) await sqlFormalRename022.exerciseSqlFormalRename(page, step);
      else if (sqlNestedProof022) await sqlNestedProof022.exerciseSqlNestedVariable(page, step, project);
      else if (sqlLoopProof022) await sqlLoopProof022.exerciseSqlLoopVariable(page, step, project);
      else if (sqlRepeatCase023) await sqlRepeatCase023.exerciseSqlRepeatCaseVariable(page, step, project);
      else if (sqlNullPredicate023) await sqlNullPredicate023.exerciseSqlNullPredicateVariable(page, step, project);
      else if (sqlScalarProof022) await sqlScalarProof022.exerciseSqlScalarParameter(page, step);
      else if (sqlDependentProof022) await sqlDependentProof022.exerciseSqlDependentParameter(page, step);
      else if (expandedJavaCompletion019) await expandedJavaCompletion019.exerciseInheritedSecondCompletionShortcut(page, step);
      else if (binaryJavaCompletion019) await binaryJavaCompletion019.exerciseBinarySecondCompletionShortcut(page, step);
      else if (statementHeaders019) {
        if (keyScope019 === 'java-wrap-argument') await statementHeaders019.exerciseWrappedCall(page, step);
        else await statementHeaders019.exerciseStatementHeaderShortcuts(page, step);
      }
      else if (namedJavaInspections019) await namedJavaInspections019.exerciseNamedInspectionMasks(page, step);
      else if (evaluatedInline019) await evaluatedInline019.exerciseEvaluatedInline(page, step, project);
      else if (crossFileInline022) await crossFileInline022.exerciseCrossFileInline(page, step, project);
      else if (instanceParameter021) await instanceParameter021.exerciseInstanceParameterShortcut(page, step);
      else if (copyReferences021) await copyReferences021.exerciseOwnedClipboardProofs(page, mode, step, project, {
        async verifyClipboardIsolation() {
          assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
          assert.equal(process.env.GITHUB_ACTIONS,'true');
          assert.equal(process.env.RB_DESKTOP_HOSTED_CLIPBOARD_PROVED,'1');
          return { isolated:true, systemPaste:true };
        },
        selection:databaseOnly?['D023']:['I026'],
        schema: db.config.database,
        async verifySystemValue(value) {
          const execFile = require('node:util').promisify(require('node:child_process').execFile);
          await waitFor(async () => {
            const {stdout} = await execFile('powershell.exe',['-NoProfile','-STA','-NonInteractive','-Command',
              '[Console]::Write((Get-Clipboard -Raw) -ceq $env:RB_EXPECTED_REFERENCE)'],
            {windowsHide:true,timeout:4000,env:{...process.env,RB_EXPECTED_REFERENCE:value}});
            return stdout.trim()==='True';
          },8000,'The isolated system clipboard did not contain the expected reference.');
        },
        async openBoundConsole(page) {
          await openSourceConsole(page, ideSource);
          await lines(page).filter({ hasText: 'Dedicated profile: ' + ideSource }).first().click({ timeout: 15000 });
        }
      });
      else if (constructorInline019) await constructorInline019.exerciseConstructorInline(page, step, project);
      else if (declarationInline023) await declarationInline023.exerciseDeclarationInline(page, step, project);
      else if (finalClassParameter022) {
        if (keyScope019 === 'java-open-parameter') await finalClassParameter022.exerciseOpenClassParameterShortcut(page,step);
        else await finalClassParameter022.exerciseFinalClassParameterShortcut(page,step);
      }
      else throw Error('Choose a supported 0.19 keymap verification scope.');
    } else if (keyScope018) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (clipboard018) await clipboard018.exerciseClipboardHistory(page, mode, step);
      else if (sqlSurround018 && databaseOnly) await sqlSurround018.exerciseSqlSurround018(page, step);
      else if (inspections018 && databaseOnly) await inspections018.exerciseSqlWorkspaceInspection(page, step, project);
      else if (inspections018) await inspections018.exerciseJavaWorkspaceInspection(page, step, project);
      else if (javaLaunch018 && !databaseOnly) await javaLaunch018.exerciseLaunchDebug(page, step, recorded);
      else if (symbols018) await symbols018.exerciseNativeSymbolProofs(page, mode, step);
      else if (statements018 && !databaseOnly) await statements018.exerciseAdvancedStatements(page, step);
      else if (build018 && !databaseOnly) await build018.exerciseMavenBuild(page, step, project, {
        witnessRoot: output, selection: process.env.RB_DESKTOP_MAVEN_BUILD_CASE
      });
      else throw Error('Choose a supported 0.18 keymap verification scope.');
    } else if (keyScope017) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (generate017 && databaseOnly) await generate017.exerciseDatabaseGenerate(page, step, project, db.config.database);
      else if (recent017) await recent017.exerciseRecentChanges(page, mode, step, project);
      else if (navigation017) await navigation017.exerciseWorkspaceNavigation(page, mode, step);
      else if (background017 && databaseOnly) await background017.exerciseNativeImportBackgroundPicker(page, step, backgroundProbe017);
      else if (background017) await background017.exerciseNativeSpringBackgroundPicker(page, step, backgroundProbe017);
      else throw Error('Choose a supported 0.17 keymap verification scope.');
    } else if (keyScope016) {
      const mode = databaseOnly ? 'Database' : 'Java';
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (sqlCopyReference016 && databaseOnly) await sqlCopyReference016.exerciseSqlCopyReference(page, step, db.config.database);
      else if (sqlTypedRefactor016 && databaseOnly) await sqlTypedRefactor016.exerciseTypedRoutineRefactor(page, step);
      else if (sqlElementMove016 && databaseOnly) await sqlElementMove016.exerciseSqlElementMove(page, step);
      else if (sharedInteraction016) await sharedInteraction016.exerciseSharedInteraction(page, mode, step);
      else if (scm016) {
        await scm016.exerciseNativeScm(page, mode, step, path.join(output, 'maven'), process.env.RB_DESKTOP_SMOKE_SCM_CASE?.split(','));
      }
      else throw Error('Choose a supported 0.16 keymap verification scope.');
    } else if (keyScope015) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (agentSessions015 && databaseOnly) await agentSessions015.exerciseAgentSessions(page, step, project);
      else if (oracleBreakpoints015 && databaseOnly) await oracleBreakpoints015.exerciseOraclePrelaunchBreakpoints(page, step);
      else if (viewportFolding015) await viewportFolding015.exerciseViewportFolding(page, mode, step);
      else throw Error('Choose a supported 0.15 keymap verification scope.');
    } else if (keyScope014) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (databaseOnly) await assertSideLayout(page, 'Explorer');
      if (sqlSecond014 && databaseOnly) await sqlSecond014.exerciseSqlSecondCompletion(page, step);
      else if (sqlRoutine014 && databaseOnly) await sqlRoutine014.exerciseSqlRoutineShortcuts(page, step);
      else if (javaExpected014 && !databaseOnly) await javaExpected014.exerciseJavaExpectedContexts(page, step);
      else if (javaOneShot014 && !databaseOnly) await javaOneShot014.exerciseReservedTemporaryBreakpoint(page, step);
      else if (oracleKeys014 && databaseOnly) await oracleKeys014.exerciseOracleProbe(page, step, project, oracleFixture014);
      else if (clipboard014) await clipboard014.exerciseClipboardPaths(page, mode, step, project);
      else if (sharedEditor014) await sharedEditor014.exerciseSharedEditorKeys(page, mode, step, project);
      else throw Error('Choose a supported 0.14 keymap verification scope.');
    } else if (keyScope013) {
      const mode = databaseOnly ? 'Database' : 'Java';
      const project = path.join(output, 'maven');
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (databaseOnly) await assertSideLayout(page, 'Explorer');
      if (searchKeys013) await searchKeys013.exerciseSearchNavigation(page, mode, step);
      else if (contextKeys013 && !databaseOnly) await contextKeys013.exerciseJavaContextLaunch(page, step);
      else if (copyReferenceKeys && !databaseOnly) await copyReferenceKeys.exerciseJavaCopyReference(page, step, project);
      else if (javaIntentionKeys && !databaseOnly) await javaIntentionKeys.exerciseJavaIntention(page, step, project);
      else if (expectedProposalsKeys && !databaseOnly) await expectedProposalsKeys.exerciseExpectedProposals(page, step);
      else if (expectedCollectionsKeys && !databaseOnly) await expectedCollectionsKeys.exerciseExpectedCollections(page, step);
      else if (expectedStaticArgumentsKeys && !databaseOnly) await expectedStaticArgumentsKeys.exerciseExpectedStaticArguments(page, step);
      else if (expectedVisibleMembers022 && !databaseOnly) await expectedVisibleMembers022.exerciseExpectedVisibleMembers(page, step);
      else if (expectedWildcardBounds022 && !databaseOnly) await expectedWildcardBounds022.exerciseExpectedWildcardBounds(page, step);
      else if (expectedTypedCall023 && !databaseOnly) await expectedTypedCall023.exerciseExpectedTypedCall(page, step);
      else if (expectedNestedKeys && !databaseOnly) await expectedNestedKeys.exerciseExpectedNested(page, step);
      else if (variableInlineKeys && !databaseOnly) await variableInlineKeys.exerciseVariableInline(page, step, project);
      else if (moveKeys013 && databaseOnly) await moveKeys013.exerciseSqlFileMove(page, step, project);
      else if (symbolKeys013 && databaseOnly) await symbolKeys013.exerciseSqlSymbol(page, step, db.config.database);
      else throw Error('Choose a supported 0.13 keymap verification scope.');
    } else if (keyScope012) {
      const mode = databaseOnly ? 'Database' : 'Java';
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (databaseOnly) await assertSideLayout(page, 'Explorer');
      if (commonKeys012) await commonKeys012.exerciseCommonEditorKeys(page, mode, step);
      else if (javaEditorKeys012 && !databaseOnly) await javaEditorKeys012.exerciseJavaEditorKeyProofs(page, step, path.join(output, 'maven'));
      else if (keyScope012 === 'sql-refactor' && sqlRefactorings) await sqlRefactorings.exerciseSqlRefactorings(page, step);
      else if (sqlTypeKeys012 && databaseOnly) await sqlTypeKeys012.exerciseSqlTypeShortcut(page, step);
      else if (javaTools012 && !databaseOnly) {
        await chooseRunAnything(page);
        assert.equal((await recorded('run-output')).greeting, true);
        assert.equal((await recorded('run-ended')).terminated, true);
        await javaTools012.exerciseJavaRunToolKeys(page, step);
      } else if (forceKeys012 && !databaseOnly) await forceKeys012.exerciseNativeForceExecution(page, step, recorded);
      else throw Error('Choose a supported 0.12 keymap verification scope.');
    } else if (keyScope011) {
      const mode = databaseOnly ? 'Database' : 'Java';
      await action(titlebar(page), mode + ' Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (databaseOnly) await assertSideLayout(page, 'Explorer');
      if (blocks011) await blocks011.exerciseBlockNavigation(page, mode, step);
      else if (parameters011) await parameters011.exerciseIntroduceParameterShortcut(page, step);
      else if (dependentParameters011 && !databaseOnly) await dependentParameters011.exerciseDependentParameterShortcut(page, step);
      else if (completion011) {
        await completion011.exerciseSecondCompletionShortcut(page, step);
        await completion011.exercisePrivateSecondCompletionShortcut(page, step);
      } else if (surround011) await surround011.exerciseDesktopSurround(page, mode, step);
      else if (keyScope011 === 'db-configurations' && databaseRunConfigurations) {
        await databaseRunConfigurations.exerciseDatabaseRunConfigurations(page, step);
      } else if (keyScope011 === 'background' && databaseOnly) await cancelQueryByKey(page, db.config, false, true);
      else if (keyScope011 === 'routines' && databaseOnly && declarationKeys) {
        await declarationKeys.exerciseSqlDeclarationUsages(page, step);
        await declarationKeys.exerciseSqlRoutineUsages(page, step);
      } else throw Error('Choose a supported 0.11 keymap verification scope.');
    } else if (nextJavaDebugOnly) {
      await action(titlebar(page), 'Java Mode').click({ timeout: 12000 });
      await header(page, 'Java Projects').waitFor({ timeout: 10000 });
      await chooseRunAnything(page, true);
      assert.equal((await recorded('debug-stopped')).reason, 'breakpoint');
      await page.locator('.debug-toolbar').getByRole('button', { name: /^Continue\b/ }).waitFor({ timeout: 10000 });
      await nextJavaBreakpointKeys.exerciseEditBreakpoint(page, step);
      await nextJavaBreakpointKeys.exerciseTemporaryBreakpoint(page, step);
      await page.keyboard.press('F9');
      assert.equal((await recorded('debug-ended')).terminated, true);
    } else if (nextDbOnly) {
      await action(titlebar(page), 'Database Mode').click({ timeout: 12000 });
      await header(page, 'Database').waitFor({ timeout: 10000 });
      await assertSideLayout(page, 'Explorer');
      await nextDatabaseKeys.exerciseDbWorkbenchKeys(page, step);
    } else if (nextJavaNavigationOnly) {
      await action(titlebar(page), 'Java Mode').click({ timeout: 12000 });
      await header(page, 'Project').waitFor({ timeout: 10000 });
      await nextJavaNavigationKeys.exerciseJavaNavigationNext(page, step, path.join(output, 'maven'));
    } else if (statementsOnly || pointerOnly) {
      await action(titlebar(page), 'Java Mode').click({ timeout: 12000 });
      await header(page, 'Java Projects').waitFor({ timeout: 10000 });
      if (statementsOnly) {
        await page.locator('[id="workbench.parts.statusbar"]').getByText(/Rocketbrain Java[^\n]*Ready/i).first()
          .waitFor({ timeout: 60000 });
        await javaStatements.exerciseJavaStatements(page, step);
      }
      if (pointerOnly) await pointerKeys.exerciseEditorInput(page, 'Java', step);
    } else if (workbenchOnly) {
      await action(titlebar(page), databaseOnly ? 'Database Mode' : 'Java Mode').click({ timeout: 12000 });
      await header(page, databaseOnly ? 'Database' : 'Project').waitFor({ timeout: 10000 });
      if (databaseOnly) await assertSideLayout(page, 'Explorer');
      await exerciseWorkbenchKeys(page, databaseOnly ? 'Database' : 'Java');
    } else if (!databaseOnly) {
      await exerciseJava(page, manifest);
      if (!separateWorkbench) await exerciseWorkbenchKeys(page, 'Java');
    }
    if (!primaryDbFlow && !keyScope && !workbenchOnly && !statementsOnly && !pointerOnly && !javaOnly && !nextDbOnly) {
      await exerciseDatabase(page, db.config);
      if (!separateWorkbench) await exerciseWorkbenchKeys(page, 'Database');
      await page.screenshot({ path: path.join(output, 'desktop-db-after-commit.png') });
      if (rowSearch027) await exerciseRowSearchDialog(page);
      if (observeModeLayout) {
        const dbOutline = await secondarySidebar(page).getByText(/^OUTLINE$/i).first().isVisible().catch(() => false);
        await page.screenshot({ path: path.join(output, 'desktop-db-right-dock.png') });
        step('Database mode → right dock', dbOutline ? 'OUTLINE tab is visible beside Files.' : 'OUTLINE tab is not visible beside Files.');
        await action(titlebar(page), 'Java Mode').click({ timeout: 12000 });
        const structure = action(toolRail(page), 'Structure');
        if (await structure.count()) await structure.click({ timeout: 10000 });
        await page.screenshot({ path: path.join(output, 'desktop-java-structure-after-db.png') });
        const rightOutline = await secondarySidebar(page).getByText(/^OUTLINE$/i).first().isVisible().catch(() => false);
        const rightStructure = await secondarySidebar(page).getByText(/^STRUCTURE$/i).first().isVisible().catch(() => false);
        step('Java mode → Structure', `Right dock OUTLINE=${rightOutline}; STRUCTURE=${rightStructure}; Structure tool button=${await structure.count() > 0}.`);
      }
      if (!(databaseOnly && modernDesktop(verifiedInstalledBuild?.build))) {
        await action(titlebar(page), 'Java Mode').click({ timeout: 12000 });
        await header(page, 'Java Projects').waitFor({ state: 'visible', timeout: 10000 });
        if (databaseOnly) {
          await secondarySidebar(page).waitFor({ state: 'hidden', timeout: 10000 });
        } else {
          await assertSideLayout(page, 'Outline');
        }
        await panel(page).waitFor({ state: 'hidden', timeout: 10000 });
        step('Window toolbar → return to Java Mode', databaseOnly
          ? `Files and ${databaseToolName} closed with Structure staying closed`
          : 'Selected Structure restored and database results dock closed');
      }
    }
    return { ...verifiedInstalledBuild, steps };
  } catch (error) {
    failure = error;
    if (page) {
      await page.screenshot({ path: path.join(output, 'failed.png') }).catch(() => {});
      fs.writeFileSync(path.join(output, 'failed.json'), JSON.stringify({ message: error.message, steps }));
    }
    throw error;
  } finally {
    fs.unlinkSync(configPath);
    fs.writeFileSync(path.join(output, 'quit'), '');
    try {
      if (!failure) {
        await waitFor(() => stopped, 12000, 'The installed desktop did not quit cleanly.');
        assert.equal(stopped.code, 0);
      }
    } finally {
      if (!stopped) child.kill();
      await browser?.close().catch(() => {});
    }
  }
}

async function main() {
  console.log('Owned desktop smoke output: ' + output);
  const db = await (engine === 'mysql' ? startMysqlFixture() : startFixture());
  let result, failure;
  try {
    if (background017 && databaseOnly) db.nativeBackgroundImport = await background017.seedNativeBackgroundImportDatabase(db.configPath);
    if (sqlRoutineTypes021) await sqlRoutineTypes021.seedSqlRoutineArgumentDatabase(db.configPath);
    if (sqlProfileType024) {
      assert.ok(db.crossConfigPath, 'The owned SQL profile fixture needs its separate schema.');
      const connection=await mysql.createConnection(db.config);
      try { await sqlProfileType024.seedSqlProfileTypeDatabase(connection); }
      finally { await connection.end(); }
    }
    if (sqlSecond014) {
      const connection = await mysql.createConnection(db.config);
      try { await sqlSecond014.seedSqlSecondCompletionDatabase(connection); }
      finally { await connection.end(); }
    }
    if (sqlCopyReference016) {
      const connection = await mysql.createConnection(db.config);
      try { await sqlCopyReference016.seedSqlCopyReferenceDatabase(connection); }
      finally { await connection.end(); }
    }
    if (copyReferences021 && databaseOnly) {
      const connection = await mysql.createConnection(db.config);
      try { await copyReferences021.seedOwnedClipboardReferenceDatabase(connection); }
      finally { await connection.end(); }
    }
    if (reviewKeys) {
      const connection = await mysql.createConnection(db.config);
      try {
        await connection.query('ALTER TABLE transaction_probe ADD COLUMN keymap_search_probe VARCHAR(80)');
        await connection.query('UPDATE transaction_probe SET keymap_search_probe=? WHERE id=1', ['needle%_rocketbrain_050']);
        if (newKeymap) await connection.query('UPDATE transaction_probe SET version=7 WHERE id=1');
        await connection.query('CREATE TABLE search_keymap_probe (id INT PRIMARY KEY, value_text VARCHAR(80)) ENGINE=InnoDB');
        await connection.query('INSERT INTO search_keymap_probe VALUES (1, ?), (2, ?)', ['needle%_rocketbrain_050', 'needleXYZrocketbrain_050']);
        if (essentialKeys) await declarationKeys.seedRoutineDatabase(connection);
      } finally { await connection.end(); }
    }
    result = await run(db);
  } catch (error) {
    failure = error;
  } finally { await db.stop(); }
  if (failure) {
    if ((keyScope || statementsOnly) && verifiedInstalledBuild && steps.length) {
      const evidence = path.join(output, 'desktop-native-partial-receipt.json');
      fs.writeFileSync(evidence, JSON.stringify({ ...verifiedInstalledBuild, steps, status: 'partial', ownedFixtureStopped: true }, null, 2), { flag: 'wx' });
      console.log('Completed key observations: ' + evidence);
    }
    throw failure;
  }
  const evidence = path.join(output, 'desktop-native-receipt.json');
  fs.writeFileSync(evidence, JSON.stringify({ ...result, ownedFixtureStopped: true }, null, 2), { flag: 'wx' });
  console.log('PASS ' + evidence);
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
