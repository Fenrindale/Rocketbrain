#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'docs/p0-source-gap-audit-20261202.json');
const names = ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart'];
const evidence = (file, symbol, behavior) => ({ path: file, symbol, behavior });
const gates = (...items) => Object.fromEntries(names.map((name, index) => {
  const [status, finding] = items[index];
  return [name, { status, finding }];
}));
const screen = (number, sourceStatus, priority, currentSource, largestGap, nextTask, sourceGateAudit, hostEvidence = []) => ({
  id: `P0-SCREEN-${number}`, sourceStatus, priority, currentSource, largestGap, nextTask,
  sourceGateAudit, hostEvidence, pairedInstalled: 'not-observed'
});

// Status is about a bounded code route only. The installed original and
// Rocketbrain have not been compared at any of these seven gates.
const decisions = [
  screen('031', 'partial', 1, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'installFirstRun', 'Shows an IntelliJ-mode Import Settings overlay on a fresh profile.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'renderFirstRun', 'Offers JetBrains, VS Code, Other Options and Skip branches.'),
    result: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'completeFirstRun', 'Persists completion and reveals Home.')
  }, 'A user-selected exported EditorConfig can apply a few global code-style preferences; prior-IDE discovery, full item selection and keymap/settings import remain absent.',
  'Observe fresh IDEA profiles and implement the selected JetBrains import and Home transitions before claiming this screen.', gates(
    ['bounded', 'A fresh profile opens the shared Import Settings overlay.'],
    ['partial', 'An IntelliJ-mode completion key gates the overlay; prior JetBrains versions and selected source conditions are not modeled.'],
    ['partial', 'The JetBrains choice previews only supported global values from a user-selected exported EditorConfig; prior IDE settings are not discovered.'],
    ['bounded', 'Back, Escape, Skip Import and Continue without Import have source handlers.'],
    ['partial', 'VS Code and exported EditorConfig import errors appear; full JetBrains settings import errors have no route.'],
    ['partial', 'Skip reveals Home, and selected VS Code or exported global code-style settings can apply; full JetBrains settings cannot.'],
    ['bounded', 'The IntelliJ-mode completion key suppresses the overlay after restart; a completed legacy profile remains ready.']
  )),
  screen('032', 'partial', 1, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'installFirstRun', 'Uses a DataGrip-mode completion key and opens Import Settings even after a fresh Java-mode choice.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'renderFirstRun', 'Offers shared source choices instead of a DataGrip-specific import flow.'),
    result: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'completeFirstRun', 'Shows a default header and Welcome to DataGrip surface after the DataGrip-mode choice; Files has a separate durable attachment list.')
  }, 'Per-mode first-run state, a default Files attachment record and project-scoped data source metadata now exist; prior DataGrip settings import and full default project lifecycle remain absent.',
  'Observe fresh DataGrip profiles, then compare selected settings import, default Files/attachment behavior and the Welcome transition in both installed apps.', gates(
    ['bounded', 'A fresh database mode opens Import Settings even after Java first-run completion.'],
    ['partial', 'Prior DataGrip versions are not detected; default Files attachments and central data source metadata have separate project-scoped records.'],
    ['partial', 'The post-skip Welcome surface identifies default; its Files tree and attached folders have a durable local record, but this is not a full DataGrip project.'],
    ['bounded', 'Back, Escape and Skip Import close or navigate the shared overlay.'],
    ['partial', 'VS Code and exported EditorConfig errors are shown; full DataGrip settings import failures have no route.'],
    ['partial', 'Skip reveals Welcome to DataGrip with a default header; source metadata is scoped on activation, but selected prior DataGrip settings are not imported.'],
    ['partial', 'The database-mode choice, Files attachments and central source metadata survive source-level restart; other project assets and installed behavior remain unpaired.']
  )),
  screen('033', 'partial', 2, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'openProjectMenu', 'Project widget offers New, Open, Recent and Attach.'),
    surface: evidence('src/db/datagrip-projects-vscode.js', 'choosePlacement', 'Uses Quick Picks for Attach, New Window and This Window.'),
    result: evidence('src/db/datagrip-projects-vscode.js', 'openProjectUri', 'Opens a folder, adds a workspace folder or records an attachment in the default Files tree.')
  }, 'Project placement and recent selection use Quick Pick/OS dialogs. Blank default attachments and central source metadata are project-scoped, but the reference dialog, other assets and installed result remain unverified.',
  'Compare DataGrip project/widget placement and source ownership in installed apps; build the missing dialog and remaining project asset model.', gates(
    ['bounded', 'The database Project widget exposes New, Open, Recent and Attach commands.'],
    ['bounded', 'New validates names and existing folders; Attach accepts an opened project or the file-backed default attachment list.'],
    ['partial', 'Placement is a Quick Pick, not the reference project/attach dialog.'],
    ['bounded', 'Closing the picker returns without creating or opening; new-folder creation occurs after choices.'],
    ['partial', 'Invalid names, duplicate folders and failed attach have errors; reference dialog recovery remains unverified.'],
    ['partial', 'Open uses vscode.openFolder; Attach uses updateWorkspaceFolders for opened projects or saves a default Files attachment. The installed result is unpaired.'],
    ['partial', 'Recent paths, last database mode and default attached folders persist in source tests; opened-project grouping and reopen policy remain unmodeled.']
  )),
  screen('034', 'partial', 1, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'openCloneRepository', 'Git/VCS and File > New open Clone in DataGrip mode; the observed Database Home has no Clone main button.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'openCloneRepository', 'Clone Yes creates a DataGrip project; No/Don\'t Open keeps the current project, with later Files Attach and Settings Directory Mappings.'),
    result: evidence('src/db/datagrip-projects-vscode.js', 'mapGitDirectory', 'Explicit Files Attach and Git API mapping are separate from clone; no Java importer is called in DataGrip mode.')
  }, 'Mode-specific new project, explicit Files Attach and Git root Add are source wired, but the Directory Mappings table lacks Edit/Remove/Ignore transactions and installed parity is unpaired.',
  'Observe installed DataGrip and Rocketbrain with the same owned repository; complete mapping transactions, restart behavior, error recovery and SQL file context.', gates(
    ['bounded', 'Git/VCS and File > New Clone entries exist; actual DataGrip Home observation shows no central Clone button.'],
    ['partial', 'Account and URL branches and current project context exist; plugin disablement and Enterprise edge cases are not paired.'],
    ['partial', 'Shared Clone, trust and placement dialogs route to DataGrip project open; Files Attach and Directory Mappings have separate surfaces with limited controls.'],
    ['bounded', 'Clone cancel, No/Don\'t Open, Attach cancel, mapping Add cancel and window selection preserve the current project in source tests.'],
    ['partial', 'Git/auth, attach and mapping failures have bounded messages; original error recovery remains unpaired.'],
    ['partial', 'DataGrip open avoids Java import; explicit Files Attach and Git API Add return states, without installed same-condition acceptance.'],
    ['partial', 'Recent project mode persists; attached folder and Git mapping restart behavior is not installed-verified.']
  )),
  screen('035', 'partial', 3, {
    entry: evidence('desktop/keyboard-defaults.cjs', 'rocketbrain.java.workbench.runAnything', 'Binds double Ctrl in a trusted Java workspace.'),
    surface: evidence('src/java/run-anything.js', 'createQuickPick', 'Lists Java configurations and Maven/Gradle tasks in a Quick Pick.'),
    result: evidence('src/java/run-anything.js', 'runTask', 'Runs a chosen configuration or discovered build task.')
  }, 'Run Anything is a Code OSS Quick Pick with a bounded target set, without the reference popup placement, arbitrary command/history and context controls.',
  'Compare original double-Ctrl popup, selection and history; expand the target model and surface.', gates(
    ['bounded', 'Double Ctrl invokes the Java Run Anything command in a workspace.'],
    ['partial', 'Trusted Java workspace is required, and only known run configurations/build tasks are listed.'],
    ['partial', 'Quick Pick is used rather than the reference Run Anything popup and context selector.'],
    ['bounded', 'Escape/hide closes the picker without starting a task.'],
    ['partial', 'A disappeared build task throws an error; broader command-resolution errors are not modeled.'],
    ['bounded', 'Selected Java run/debug configuration or Maven/Gradle task dispatches.'],
    ['absent', 'The picker has no saved recent-command or project-context history.']
  )),
  screen('036', 'partial', 2, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'workbench.action.findInFiles', 'Edit > Find routes to Code OSS workspace search.'),
    surface: evidence('desktop/keyboard-defaults.cjs', 'workbench.action.replaceInFiles', 'Ctrl+Shift+F/R dispatches inherited search commands.')
  }, 'The inherited Code OSS Search panel is not the reference Find/Replace in Files dialog and preview layout; Java-specific scope and replacement gates are unpaired.',
  'Observe the original dialog and implement its scope/filter/preview surface before installed file replacement comparison.', gates(
    ['bounded', 'Edit > Find and Ctrl+Shift+F/R route to Code OSS search commands.'],
    ['host', 'Selection and workspace scope are controlled by the inherited search contribution.'],
    ['host', 'The host opens a Search panel, not a Rocketbrain Find/Replace in Files dialog.'],
    ['host', 'The host owns Escape and replace confirmation; Rocketbrain has no matching preview transaction.'],
    ['host', 'Invalid regex and read-only file errors are host behavior, not a verified IDEA dialog result.'],
    ['host', 'Host search/replace can change files; Java multi-module scope and preview result are unpaired.'],
    ['host', 'Host search state may restore; IDEA dialog history/options have no Rocketbrain contract.']
  ), ['src/vs/workbench/contrib/search/browser/searchActionsBase.ts']),
  screen('037', 'partial', 2, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'workbench.action.replaceInFiles', 'Edit > Find routes SQL files to Code OSS search.'),
    surface: evidence('desktop/keyboard-defaults.cjs', 'workbench.action.findInFiles', 'Ctrl+Shift+F/R dispatches inherited search commands.')
  }, 'The SQL-file Find/Replace dialog and Files/attached-folder scope are not reproduced; inherited Search panel and grid search remain separate paths.',
  'Compare SQL file, attached folder and grid focus, then implement DataGrip dialog scope/preview behavior.', gates(
    ['bounded', 'Edit > Find and Ctrl+Shift+F/R exist in database mode.'],
    ['partial', 'Host workspace scope exists, but DataGrip Files/attached folder and grid focus conditions are not mapped to dialog choices.'],
    ['host', 'The host Search panel is used; no DataGrip SQL-file Find/Replace dialog exists.'],
    ['host', 'Host cancel and replace apply, while DataGrip preview/undo sequence is not modeled.'],
    ['host', 'Host search errors are inherited; grid and SQL-file errors have no shared DataGrip result surface.'],
    ['host', 'Host can replace files; DataGrip SQL-file scope versus grid search is not paired.'],
    ['host', 'Host search history may persist; DataGrip dialog options are not tracked.']
  ), ['src/vs/workbench/contrib/search/browser/searchActionsBase.ts']),
  screen('038', 'partial', 1, {
    entry: evidence('src/java/navigation-vscode.js', 'createTestNavigation', 'Ctrl+Shift+T navigates to an existing test or offers Create New Test; Alt+Enter exposes a Java class Quick Fix backed by the bounded Create Test command.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'createTestDialog', 'A modal displays the fixed JUnit 5 choice, destination, fixtures, selected methods and file preview.'),
    result: evidence('src/java/create-test.js', 'publishTest', 'A new selected-method test file is published without replacing an existing destination.')
  }, 'A bounded JUnit 5 Create Test source route now exists, but library Fix, superclass/inherited methods, Gradle/TestNG, native dialog parity and paired installed verification remain absent.',
  'Observe both installed entry points, then add the omitted library, superclass, inherited-method and build-model branches without widening generated-file claims.', gates(
    ['bounded', 'Ctrl+Shift+T offers Create New Test when no counterpart exists; class-token Alt+Enter offers Create Test.'],
    ['bounded', 'Saved imported Maven class, matching main/test roots and a direct JUnit 5 test dependency are required.'],
    ['partial', 'A desktop modal previews class, package, fixtures and selected methods. Library is fixed to installed JUnit 5; Fix, superclass and inherited methods are absent.'],
    ['bounded', 'Preview is read-only; Cancel and Escape discard the session before any file creation.'],
    ['bounded', 'Missing dependency/root and stale source are rejected; atomic no-overwrite file creation reports duplicate destinations. Library acquisition is outside scope.'],
    ['bounded', 'Selected public methods generate a JUnit 5 test class in the imported Maven test root; no POM changes are made.'],
    ['partial', 'The generated file persists, but installed restart and native Ctrl+Shift+T parity are unverified.']
  )),
  screen('039', 'partial', 2, {
    entry: evidence('desktop/keyboard-defaults.cjs', 'compareSelected', 'Ctrl+D compares selected Explorer files.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'compareOptions', 'Diff editor has bounded view controls.'),
    result: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'acceptRightDiff', 'Can apply selected right-side diff hunks.')
  }, 'Two-file Code OSS diff exists, but Project Compare With, folder upper/lower layout, three-way comparison and clipboard menu placement are missing or inherited without parity.',
  'Add Project file/folder/clipboard compare entries and the required Diff layouts after original screen observation.', gates(
    ['partial', 'Explorer multi-selection Ctrl+D exists; all reference Project compare entries are not in Rocketbrain menus.'],
    ['partial', 'The binding requires Explorer multi-selection, unlike Compare With one-file/folder paths.'],
    ['host', 'Code OSS Diff editor and Rocketbrain view options exist; folder/three-way reference layout is absent.'],
    ['host', 'Host Diff closes without applying; guarded per-file merge/cancel flow is not matched.'],
    ['host', 'Host unavailable/binary file errors are not compared to the original viewer.'],
    ['partial', 'Selected two-file Diff and Accept Right can act; folder/clipboard/three-way results are missing.'],
    ['host', 'Host editor restoration exists; reference Diff state persistence is untested.']
  ), ['src/vs/workbench/contrib/files/browser/fileActions.ts']),
  screen('040', 'partial', 1, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'cacheRecoveryMenu', 'File > Cache Recovery > Repair IDE and File > Invalidate Caches are registered in Java mode.'),
    surface: evidence('src/java/cache-recovery-vscode.js', 'showNext', 'Notifications advance through project refresh, reviewed Java index rebuild and selected build-model re-sync.'),
    result: evidence('src/java/cache-recovery-vscode.js', 'java.workspaceIndex.apply', 'The reviewed current-workspace Java index can be rebuilt without deleting its previous generation.')
  },
  'A bounded Java project recovery path exists, but file-specific repair, shared-index removal, all-project cache purge and the reference full Invalidate Caches action are unavailable. Native notification placement and installed behavior are unpaired.',
  'Observe the original IDEA recovery sequence with Craft CLI, then implement the missing safe cache scopes and compare installed step, cancellation and restart results.', gates(
    ['bounded', 'Java File menu, Find Action command and Project file context offer Repair IDE; the file action explicitly redirects to project repair.'],
    ['partial', 'Trusted Java workspace is required; cache-health detection and true file-only repair are absent.'],
    ['partial', 'Step notifications and a central Invalidate Caches dialog exist, but global deletion and three optional cache checkboxes are disabled.'],
    ['bounded', 'Everything Works Now, dismissed notification, review cancellation and dialog Cancel stop before the next mutation.'],
    ['bounded', 'Step failures display a message with Retry or Close; index review rejects stale input through the existing index service.'],
    ['partial', 'Project view refresh, reviewed Java index generation and selected Maven/Gradle/Eclipse re-sync run; shared/all-project index steps do not.'],
    ['partial', 'Just Restart reloads without cache changes. Rebuild Java Index and Restart changes only the current workspace index; full Invalidate and Restart is disabled.']
  )),
  screen('041', 'partial', 2, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'rocketbrain.java.servicesTool', 'Java and database rail buttons open separate Services views.'),
    surface: evidence('src/java/run-tools.js', 'servicesViewId', 'Java Services webview lists run configurations and sessions.'),
    result: evidence('src/db/services-vscode.js', 'servicesSnapshot', 'Database Services tree lists sources, sessions and clients.')
  }, 'Java and database Services are separate views; the reference Add Service, common grouping/tree, movable tabs and cross-mode service layout are missing.',
  'Compare Java run and DB sessions in the original Services window, then build a common tree and Add Service flow.', gates(
    ['partial', 'Java Alt+8 and side rail open Java Services; database mode Alt+8 opens Database Output, with Services on its rail.'],
    ['bounded', 'Java view requires trusted mode; DB tree observes trusted sources and sessions.'],
    ['partial', 'Java Webview and DB TreeView are separate, without reference Add Service/grouping layout.'],
    ['partial', 'Session actions can close/stop, but no common Add Service dialog cancel path exists.'],
    ['partial', 'Stale DB session/client errors exist; common Services error surface does not.'],
    ['partial', 'Java runs and DB sessions update separately; there is no unified selected service result.'],
    ['partial', 'View state can restore via host, but combined service grouping persistence is missing.']
  )),
  screen('042', 'partial', 2, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'rocketbrain.desktop.checkForUpdates', 'Top button and Help menu run a desktop update check.'),
    surface: evidence('src/desktop-updater-vscode.js', 'showInformationMessage(details', 'Uses notification buttons for available release and download.'),
    result: evidence('src/desktop-updater-vscode.js', 'startInstaller', 'Stages a verified update and launches its installer after confirmation.')
  }, 'Release check/download exists, but Settings > Updates, full dialog/channel/defer controls and reference restart-flow placement are missing.',
  'Observe original update screens without applying vendor updates; add Rocketbrain Settings/channel/defer UI and verify owned test release.', gates(
    ['bounded', 'A top Check for Updates button and Help entry invoke the updater.'],
    ['partial', 'Installed desktop and release channel are checked internally, but no Settings > Updates controls are exposed.'],
    ['partial', 'A Code OSS information notification replaces the reference update dialog and controls.'],
    ['bounded', 'Dismiss or View Release leaves the installer unapplied.'],
    ['bounded', 'Fetch/stage/signature failures produce an error message and keep the current version.'],
    ['partial', 'Verified candidate can launch an installer; the installed UI result is not paired.'],
    ['partial', 'The installer may restart/reopen, but defer/channel/What-is-New state is not shown in the expected flow.']
  )),
  screen('043', 'partial', 1, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'openVcsOperationsPopup', 'Alt+` opens a Java-mode VCS Operations popup before a Git repository exists; VCS/Git menus also reach activation.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'renderIdeaDirectoryMappingsPage', 'Shows Java-mode Add/Edit/Remove and unregistered/ignored root controls with staged Apply/Cancel.'),
    result: evidence('src/vcs/idea-directory-mappings-vscode.js', 'enableVersionControlIntegration', 'Initializes Git only after explicit confirmation, persists mappings and refreshes Git tool windows.')
  }, 'A Java-mode Git mapping path and Alt+` popup now exist, separate from DataGrip. Other VCS plugins, the project-settings sharing prompt and proactive unregistered-root notification are missing; popup placement and installed parity are unpaired.',
  'Observe IDEA popup placement and activation with Craft CLI, add the missing sharing/notification branches, then compare installed Git/Commit results and restart.', gates(
    ['bounded', 'Java Settings, VCS/Git menu and Alt+` popup open the Git-only activation and mapping paths; Add roots notification entry is missing.'],
    ['partial', 'Trusted local roots and Git API are checked, but other VCS plugins and all nested-root conditions are not covered.'],
    ['partial', 'Git-only Enable dialog and Settings table provide mapping controls; reference layout and project-settings sharing prompt are missing.'],
    ['partial', 'Settings stages Add/Edit/Remove, None, Ignore/Unignore and Apply/Cancel; Enable initializes only after OK, but sharing settings is absent.'],
    ['partial', 'Missing Git, duplicate, outside, moved and junction paths have source checks; original error wording and recovery remain unpaired.'],
    ['partial', 'Git initialization and explicit mappings filter Rocketbrain Git/Commit windows; separate host SCM behavior and installed results remain unpaired.'],
    ['partial', 'Mappings persist in workspace state and re-registration is tested; installed project reopen has not been observed.']
  )),
  screen('044', 'partial', 3, {
    entry: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'renderHomeRecents', 'Home lists and filters recently opened projects.'),
    surface: evidence('desktop/workbench/rocketbrainTitlebar.ts', 'openProjectMenu', 'Project widget offers Recent Projects via host picker.'),
    result: evidence('src/java/project-import-vscode.js', 'openProject(argument)', 'Opens a selected Java project folder and model.')
  }, 'Home search and recent opening exist; project groups, missing-path repair, Window project switcher and reference Ask/New/Current controls are not exposed by Rocketbrain.',
  'Observe original Home, File/Window menus and project window policies; implement grouped recent/window switching.', gates(
    ['partial', 'Home recent list and Project widget are present; File/Window project switcher entries are incomplete.'],
    ['partial', 'A recently opened item is selectable, but group, missing-path and already-open conditions are not modeled.'],
    ['partial', 'Home filter exists; recent groups and active-window chooser are missing.'],
    ['partial', 'Host recent picker can cancel; no group move/current-new Ask transaction exists.'],
    ['partial', 'Project import can report errors, but Home missing-path recovery is absent.'],
    ['bounded', 'Selecting a local recent item routes to Java project open.'],
    ['partial', 'Host recent list persists; Rocketbrain grouping and reference reopen-on-start controls are not matched.']
  )),
  screen('045', 'partial', 1, {},
  'Pinned Code OSS catches modified-since save conflicts with Overwrite/Revert actions; Rocketbrain has no File Cache Conflict decision popup or side-by-side Diff result.',
  'Observe an owned dirty-file external modification in both apps and implement the reference choice/Diff surface without silent overwrite.', gates(
    ['host', 'An external dirty-file save can reach Code OSS modified-since conflict handling.'],
    ['host', 'Host dirty/error state gates the conflict warning.'],
    ['partial', 'Code OSS uses a save-error prompt, not the reference File Cache Conflict dialog/Diff.'],
    ['host', 'Overwrite and Revert host actions exist; no Rocketbrain Compare choice exists.'],
    ['host', 'Host reports modified-since, but no Rocketbrain conflict recovery state is recorded.'],
    ['partial', 'Host actions can save or revert; original memory/file/Diff choice result is unpaired.'],
    ['host', 'Host working-copy backup may persist; reference conflict decision after restart is unverified.']
  ), ['src/vs/workbench/services/workingCopy/common/storedFileWorkingCopy.ts']),
  screen('046', 'partial', 1, {
    entry: evidence('desktop/patch-workbench.cjs', 'patchJavaDefinitionGesture', 'Keeps the Java Ctrl+click definition gesture on Windows in the patched workbench.'),
    surface: evidence('desktop/patch-workbench.cjs', 'patchJavaDefinitionPreview', 'Preserves a definition link while avoiding a duplicate generic hover preview when Java hover exists.'),
    result: evidence('src/java/startup.js', 'registerJavaDefinitionStartup', 'Forwards a fresh definition request to the ready Java provider after startup and source checks.')
  }, 'The registered user installation 0.59.0 lacks the Java gesture patch and its all-file failure is not reproduced. The isolated source path has not been compared with the original for multiple targets, library sources, popup placement or restart.',
  'After Windows unlock, compare the same Java calls in original IntelliJ, the registered installation and a fresh isolated candidate; record the modifier, provider result, popup, destination and Back action.', gates(
    ['bounded', 'A patched Java workbench keeps Ctrl+click and a Java/SQL-aware Ctrl+B binding; the registered 0.59 installation does not contain the gesture patch.'],
    ['partial', 'Trust, model and JDT readiness have source guards, but all project and library conditions are not paired in installed apps.'],
    ['partial', 'Java hover and definition link are source wired; the reference multiple-target chooser and exact preview geometry are not observed.'],
    ['partial', 'The Code OSS definition action handles click and Back, but Ctrl release, multiple-choice cancellation and original tab behavior remain unpaired.'],
    ['partial', 'Java no-result input shows a message and startup has failure status; reference recovery and the reported all-file failure remain unresolved.'],
    ['bounded', 'Managed JDT returned an exact Java method and JDK source in a headless test; candidate source forwards a fresh definition request.'],
    ['partial', 'The compiled patch survives candidate packaging, but the reported user profile and same-project restart behavior are unverified.']
  ))
];

assert.equal(decisions.length, 16);
const audit = JSON.parse(fs.readFileSync(target, 'utf8'));
audit.asOf = '2026-12-04';
audit.productScopeCorrection = 'P0-SCREEN-043 is an IntelliJ IDEA contract. Its Java-mode Git path is audited separately from the DataGrip-only mapping implementation.';
audit.round9SourceRevision = '0c535fd59d0334659327f6f2d4a7a1c27316734e';
audit.round9InstalledPairedGates = 0;
audit.sourceGateStatusMeaning = {
  bounded: 'A limited Rocketbrain source route addresses this gate; no installed result is inferred.',
  partial: 'A related route exists but a required screen or result is missing.',
  absent: 'No route for the required gate was found in Rocketbrain source.',
  host: 'The pinned Code OSS host owns a generic behavior; JetBrains screen parity is unverified.'
};
const byId = new Map(audit.screens.map(row => [row.id, row]));
for (const decision of decisions) {
  // Screens 031-045 have later audited amendments in the tracked ledger.
  // Replaying their older round-9 decisions would erase those findings.
  if (decision.id !== 'P0-SCREEN-046') continue;
  const row = byId.get(decision.id);
  if (!row && decision.id === 'P0-SCREEN-046') {
    audit.screens.push({ ...decision, referenceRequired: {
      entry: 'Java editor Ctrl+hover/click, Ctrl+B and Navigate > Declaration or Usages',
      surface: 'Definition link and preview, single target editor and multiple target chooser when applicable',
      result: 'Exact declaration destination and Back navigation without changing the source text'
    } });
  } else {
    assert.ok(row, `Missing selected screen ${decision.id}`);
    Object.assign(row, decision);
  }
}
const output = JSON.stringify(audit, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(target, 'utf8'), output, 'P0 round-9 source audit is stale');
  console.log('P0 source audit valid: 16 recent screens classified; installed paired gates unchanged.');
} else {
  fs.writeFileSync(target, output);
  console.log('Updated P0 source audit for screens 031-046.');
}
