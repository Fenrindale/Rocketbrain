import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A repeatable source-evidence amendment. It does not record paired UI acceptance.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'docs/p0-source-gap-audit-20261202.json');
const audit = JSON.parse(fs.readFileSync(target, 'utf8'));
const screens = new Map(audit.screens.map(screen => [screen.id, screen]));
assert.equal(screens.size, 46);
const row = number => {
  const value = screens.get(`P0-SCREEN-${number}`);
  assert.ok(value, `Missing P0 screen ${number}`);
  return value;
};
const stage = (number, name, pathName, symbol, behavior) => {
  row(number).currentSource[name] = { path: pathName, symbol, behavior };
};
const gate = (number, name, status, finding) => {
  assert.ok(row(number).sourceGateAudit?.[name], `Missing gate ${number}/${name}`);
  row(number).sourceGateAudit[name] = { status, finding };
};

Object.assign(row('001'), {
  largestGap: 'Project/Packages/Project Files/Open Files, Group Tabs, Space preview and bounded header options have source paths. Members creates navigable Java class/field/method nodes; imported External Libraries lists physical JARs; Library Contents expands approved JAR/class-directory entries in Packages. Module creation, full node-specific New/context actions, original off-state geometry and installed clicks remain unpaired or absent.',
  nextTask: 'Pair Group Tabs on/off, Members, Library Contents, External Libraries class open, Space preview and node New/context actions in IDEA and installed Rocketbrain; implement observed Module creation and remaining node paths.'
});
stage('001', 'surface', 'src/project-tree.js', 'getChildren', 'Projects four modes, options, Members and imported-library projections with node-specific actions through registerProjectWindow.');
stage('001', 'result', 'src/java/library-source-vscode.js', 'openProjectClass', 'Opens a guarded selected JAR class; project-tree setViewMode persists view state. Module creation remains absent.');

Object.assign(row('002'), {
  largestGap: 'Application/Spring Boot and bounded JUnit/TestNG/Maven/Gradle templates save and launch from the central dialog and top picker. A Java main declaration now has an editor glyph-margin Run/Debug menu; test and other configuration glyph/field coverage, exact original placement and installed input remain unpaired.',
  nextTask: 'Pair original and installed Java main/test gutter actions, top picker, Run/Debug Configuration fields, Save, Run and Debug; fill only observed missing template and glyph branches.'
});
row('002').currentSource.entry.behavior = 'Opens the central Run Configurations dialog and renders a Java main glyph-margin Run/Debug popup for registered source targets.';

Object.assign(row('004'), {
  largestGap: 'Output/Result/Query Plan and client-qualified rows have source paths. Settings stages Editor, Services and Database Output result locations and moves the live results view; Editor can stack per-statement result grids. Complete client rebinding, duplicate-name presentation, all original output policies and installed switching remain unpaired.',
  nextTask: 'Pair SQL execution, Alt+8, Editor/Services/Database Output placement, client switching, close/reopen, transaction state and plan selection in DataGrip and installed Rocketbrain; implement the observed missing policy and rebinding branches.'
});
stage('004', 'surface', 'src/results.js', 'database-output-tabs', 'Defines Output, Result, Query Plan and client controls; desktop placeQueryResults selects Editor, Services or Database Output location.');
stage('004', 'result', 'src/results.js', 'onResultsLocationChanged', 'Moves current result ownership when the configured result location changes and retains bounded Output entries.');

Object.assign(row('005'), {
  largestGap: 'Central Data Sources stages Single shared, Two sessions (shared and introspection), or Dedicated session control for supported MySQL/MariaDB profiles; Output and Results settings can show internal sessions. Services distinguishes default/admin, introspection, editor, dedicated and table clients and guards per-session actions. Exact reference hierarchy, live transition/error/restart behavior, other providers and installed selection are unpaired.',
  nextTask: 'Pair each session-control setting and reconnect transition, internal-session visibility, selected client jump, disconnect, commit and rollback across original DataGrip and installed Rocketbrain; implement only observed missing hierarchy/actions.'
});
stage('005', 'surface', 'src/db/services-vscode.js', 'registerDatabaseServices', 'Shows owned client hierarchy and guarded actions using session-control policy and Data Sources/Output visibility settings.');

Object.assign(row('010'), {
  largestGap: 'Result toolbar and keys are source-wired; MySQL/MariaDB backend checks confirmed Auto, Manual, Commit and Roll Back. Shift selection can form a rectangular range and same-type cells can receive a reviewed SQL expression; console isolation level can be selected. Exact installed placement, wider multi-cell edit rules, full isolation UI and original same-flow comparison remain unpaired.',
  nextTask: 'Pair original and installed grid toolbar, rectangular selection, expression preview, isolation level, commit and rollback states; implement only observed missing selection and transaction controls.'
});
row('010').currentSource.surface.behavior = 'Defines Preview, Submit, Revert Selected, Auto/Manual, Commit/Roll Back and bounded rectangular same-type cell actions.';
row('010').currentSource.result.behavior = 'Routes direct Submit or Submit and Commit, applies reviewed same-type multi-cell SQL expressions and refreshes transaction state.';

Object.assign(row('011'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Desktop repeated Ctrl+Space retriggers the editor suggestion widget and injects bounded indexed Java candidates; separate Quick Picks remain a fallback outside Desktop. Ctrl+Q can move documentation into a dedicated tool window, and Alt+Enter shows a persistent side preview for edit actions. Exact IDEA popup geometry, broader library candidates, import edits for expanded completions, all action previews and installed results remain unpaired.',
  nextTask: 'Pair first/second/third Ctrl+Space, selection acceptance, documentation repeat, Alt+Enter action focus/preview/cancel and resulting Java edits in IDEA and installed Rocketbrain; fill the observed candidate/import/preview gaps.'
});
stage('011', 'surface', 'src/java/second-basic-completion.js', 'registerSecondBasicCompletion', 'Desktop completion provider contributes bounded indexed Java candidates to the editor suggestion widget; Quick Pick is a fallback.');
stage('011', 'result', 'src/java/code-information-vscode.js', 'registerCodeInformation', 'Ctrl+Q documentation tool window and bounded repeated completion edit; desktop installIntentionPreview supplies edit-action preview.');

Object.assign(row('013'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Saved watches are re-evaluated automatically on breakpoint/step stop and selected-frame changes and persist through workspace state; manual Pause does not evaluate them. Memory heap statistics, native inline values, complete active-stack synchronization and full debugger pane/layout controls remain unavailable or unpaired. Installed debugger input is unverified.',
  nextTask: 'Pair live Java debug pause, frame change, watch evaluation, step controls, inline values and Memory view in the original and installed app; implement the observed missing panes and synchronization.'
});
row('013').currentSource.surface.behavior = 'Shows DAP-backed Frames, Variables, Watches, Console and Threads with a Memory placeholder that does not claim heap counts.';
row('013').currentSource.result.behavior = 'Tracks paused generation, automatically evaluates saved watches on stop/frame selection, and routes stepping/evaluation/source navigation; native inline values remain missing.';

Object.assign(row('014'), {
  largestGap: 'Explorer has source-wired node New/Modify/SQL/navigation groups, direct Column/Index/PK/FK choices that seed an unreviewed table draft, schema counts, All Namespaces and explicit refresh. Separately, Data Sources and Drivers opens its own staged window. Of 51 provider families, 12 have limited central adapters, 21 Basic entries route to user-supplied generic JDBC, MongoDB has a separate bounded route, and 17 Complete families lack a dedicated entry. Object-specific editors/action families, full provider contracts, count-click geometry and installed actions remain unpaired.',
  nextTask: 'Pair source/schema/table/column selections, Alt+Insert and context actions, source-count hit target, Schemas Apply/Cancel and central Data Sources window with DataGrip and installed Rocketbrain. Track each provider Test/Apply/Explorer/SQL result separately.'
});
stage('015', 'result', 'src/db/explain-plan-graphics.js', 'planDiagramHtml', 'Builds an escaped bounded SVG plan diagram with parent edges; flameSegments renders reported server costs only.');

Object.assign(row('020'), {
  largestGap: 'Database settings cover selected categories. Keymap reads active bindings, searches and edits individual custom shortcuts with conflict review and Apply/Cancel. A local profile or settings ZIP can add explicitly selected shortcuts for five mapped actions. Named JetBrains scheme creation, duplication, switching and deletion, inherited mappings, mouse gestures, complete action coverage and installed interaction remain unverified.',
  nextTask: 'Pair original and installed Settings tree, named scheme operations, action search, add/change/reset, conflict choice, custom-keymap import, Apply/Cancel and restart; expand only branches established by paired observations.'
});
row('020').currentSource.surface.behavior = 'Windows-profile Keymap action tree with active binding search, keyboard tree navigation, individual shortcut draft edits, conflict review and bounded five-action custom-keymap import preview.';

Object.assign(row('021'), {
  sourceStatus: 'present-bounded',
  largestGap: 'A managed local Windows Spring Boot session can display unique PID-matched Actuator Beans, Health, Mappings and Environment observations in Services. Other OSes, containers/proxies, ambiguous or multiple Actuator targets, source navigation and original Services layout are not covered; installed behavior is unpaired.',
  nextTask: 'Pair one real launched Spring service Run/Debug PID, Actuator children, navigation, Stop/Rerun and stale-session behavior in IDEA and installed Rocketbrain; extend container/multiple-target handling with verified identity rules.'
});
stage('021', 'surface', 'src/java/run-tools.js', 'registerJavaRunTools', 'Services shows managed sessions and unique PID-linked Spring observations through run-tools-view.js.');
stage('021', 'result', 'src/java/run-tools.js', 'linkRuntime', 'Matches a managed Spring debug-session PID to a unique local Actuator listener before attaching bounded observations.');

Object.assign(row('023'), {
  largestGap: 'Modules > Dependencies displays observed JDT classpath/modulepath entries and details; a limited Spring facet can be inferred from generated source metadata. SDK, language level, libraries and build-managed roots are observed/read-only. Ordinary Java source-root edits are bounded; dependency scope/order/export, SDK/library/facet/artifact editing and persisted build-model synchronization are absent.',
  nextTask: 'Pair Project/Modules/Dependencies/Libraries/Facets/Artifacts controls in the original and installed app, then add reviewed editable operations and model refresh for supported build-tool cases.'
});
row('023').currentSource.surface.behavior = 'Displays Project and Modules tabs, observed SDK/language/source roots, JDT classpath/modulepath Dependencies details, libraries and limited source-derived facet metadata; Artifacts remain unsupported.';

Object.assign(row('026'), {
  largestGap: 'The authorized large Gradle checkout has 17 declared members, 15 present/reviewed module directories and 16 Java roots. A separate source-only real JDT run observed all 16 roots and one same-root method declaration; full Gradle model import and installed Ctrl+click are not established. Clone continuation checks reviewed Java roots and remains pending if any are unobserved. The original wizard sequence, cancellation/error paths and installed navigation are unpaired.',
  nextTask: 'Pair original and installed Open/Existing Sources/Gradle selection, trust, import progress, cancellation/restart, module tree and Ctrl+click on the same Enterprise checkout. Resolve absent declarations and full Gradle model behavior without treating source-only JDT indexing as completed import.'
});
stage('026', 'result', 'src/java/project-import-vscode.js', 'resumePendingImport', 'Compares JDT-observed source roots with statically reviewed roots and keeps review/pending continuation for missing roots; source-only observation is not full Gradle import.');
row('028').currentSource.result.behavior = 'Safe Mode opens a constrained project and records a pending Java model; later trust rechecks the review fingerprint and resumes eligible import. Original trust/upgrade/restart remains unpaired.';

Object.assign(row('029'), {
  largestGap: 'The central Enterprise tab has account-backed repository selection and direct HTTPS/SSH URL input. Account-list SSH preference and Git credential/SSH clone paths are source-wired; one authenticated backend shallow checkout and separate source-shadow JDT check succeeded. Original and installed account, clone, trust, complete Gradle model, failure recovery and Java Ctrl+click paths have not been paired under the same input.',
  nextTask: 'With the unlocked desktop, pair original IDEA and installed Rocketbrain Home/File/Git clone entries, account and direct URL branches, HTTPS/SSH selection, cancellation/error, Trust/Safe Mode, model progress and Ctrl+click on the same Enterprise fixture; record each stage separately.'
});
row('029').currentSource.surface.behavior = 'Shows saved accounts, repository selection and separate direct HTTPS/SSH URL input for Enterprise; Settings offers SSH preference for account-listed GitHub repositories.';
row('029').currentSource.result.behavior = 'Routes selected account or direct Git credentials to clone, handles Windows long paths, and offers reviewed Java Open/Trust/model handoff; source-only navigation does not prove completed Gradle import.';

Object.assign(row('030'), {
  largestGap: 'The 51-family catalog has bounded central adapters for 12 families, MongoDB in a separate flow, generic user-supplied JDBC entry for 21 other Basic families, and no central route for 17 remaining Complete families. Generic JDBC entry does not establish provider-specific connection. Driver acquisition, advanced provider settings, authentication/transport variants, Test/Apply/Cancel/restart parity and all 357 paired provider gates remain open.',
  nextTask: 'Pair DataGrip and installed Rocketbrain provider-by-provider New Data Source, driver, Test, Apply, Cancel, error and restart flows. Implement missing provider contracts and distinguish named adapters from user-supplied generic JDBC.'
});
row('030').currentSource.surface.behavior = 'Renders 12 bounded central adapters, 21 Basic-family generic JDBC entry choices, a separate MongoDB route, and explicit unavailable outcomes for remaining catalog families.';

row('033').currentSource.surface.behavior = 'choosePlacement applies saved Ask/New Window/Current Window policy for subsequent projects; Ask/Attach use a Quick Pick, while New Project uses an OS folder picker and separate name input.';
gate('033', 'restart', 'partial', 'Recent paths, last database mode, default attached folders and saved project-window policy persist in source tests. Project groups and reopen-on-start remain absent; installed restart is unpaired.');

Object.assign(row('035'), {
  sourceStatus: 'present-bounded',
  largestGap: 'A central owned Run Anything popup offers run configurations, build tasks, recent projects, IDE actions, typed terminal commands and a working-directory chooser. Exact original geometry, command grammar, history persistence and installed results remain unpaired.',
  nextTask: 'Pair double-Ctrl, text entry, suggestion completion, context change, terminal command, debug modifier, Escape, history and resulting task/editor in IDEA and installed Rocketbrain; implement observed missing history/grammar/placement branches.'
});
stage('035', 'surface', 'desktop/workbench/rocketbrainTitlebar.ts', 'openRunAnythingDialog', 'Central dialog shows suggestions, context selector, action and recent-project branches.');
stage('035', 'result', 'src/java/run-anything.js', 'executeDesktop', 'Dispatches chosen run configuration, build task or command from the owned popup with bounded validation.');
gate('035', 'enablement', 'bounded', 'Trusted Java workspace offers reviewed run/build targets; central action and recent-project branches have scoped availability.');
gate('035', 'surface', 'bounded', 'Owned central Run Anything popup has suggestions and a working-directory context selector; exact reference geometry remains unpaired.');
gate('035', 'error', 'bounded', 'The bounded target resolver and terminal command route surface unsupported or failed actions without a silent run.');
gate('035', 'success', 'bounded', 'Selected Java run/debug, Maven/Gradle task, IDE action, recent project or typed terminal command dispatches within its supported branch.');
gate('035', 'restart', 'partial', 'Recent projects survive through the project model; arbitrary command-history persistence and installed restart are unpaired.');

Object.assign(row('036'), {
  sourceStatus: 'present-bounded',
  largestGap: 'IDEA mode has an owned Find/Replace in Files modal with bounded local text preview, masks, regex and cancellation, then transfers final Find or Replace to Code OSS Search. Original module scope, preview selection, replacement review, geometry and installed file changes remain unpaired.',
  nextTask: 'Pair original and installed IDEA dialog across workspace/module/scope, masks, invalid regex, preview selection, replacement review, Cancel and file results; add observed missing scope/result behavior.'
});
stage('036', 'entry', 'desktop/keyboard-defaults.cjs', 'rocketbrain.desktop.findInFilesDialog', 'Ctrl+Shift+F/R and Edit > Find/Replace open the IDEA-mode owned dialog.');
stage('036', 'surface', 'desktop/workbench/rocketbrainTitlebar.ts', 'openFindFilesDialog', 'Owned modal offers bounded local preview, file masks, regex and explicit Cancel/Escape.');
stage('036', 'result', 'desktop/workbench/rocketbrainTitlebar.ts', 'openFindFilesDialog', 'Opens a selected match and transfers final Find/Replace query and options to the host Search view for review.');
gate('036', 'entry', 'bounded', 'IDEA-mode Edit > Find/Replace and Ctrl+Shift+F/R open the owned dialog.');
gate('036', 'enablement', 'bounded', 'Owned dialog requires a local workspace and validates masks, regex and preview scope.');
gate('036', 'surface', 'bounded', 'Modal has search and replace fields, masks, regex, bounded preview and visible no-workspace state; exact IDEA placement remains unpaired.');
gate('036', 'inputCancel', 'bounded', 'Escape/Cancel cancels pending preview without replacing files.');
gate('036', 'error', 'bounded', 'Invalid regex, mask and preview failures appear inside the dialog.');
gate('036', 'success', 'partial', 'A preview row opens its file; final Find/Replace transfers to host Search for review, so reference replacement result is unpaired.');
gate('036', 'restart', 'partial', 'Dialog-specific history and original restart behavior remain unpaired.');

Object.assign(row('037'), {
  sourceStatus: 'present-bounded',
  largestGap: 'DataGrip mode now opens an owned Find/Replace in Files dialog for attached local files, with an SQL mask hint, at most 100 preview lines and a reviewable Replace handoff. Database object/row search is separate; exact original scopes, geometry, replacement flow and installed input remain unpaired.',
  nextTask: 'Pair DataGrip Edit > Find, Ctrl+Shift+F/R, SQL file, attached folder and grid focus in original and installed apps; compare preview, replace review, Cancel and resulting files.'
});
stage('037', 'entry', 'desktop/workbench/rocketbrainTitlebar.ts', 'openFindFilesDialog', 'DataGrip Edit > Find/Replace and Ctrl+Shift+F/R open the owned dialog.');
stage('037', 'surface', 'desktop/workbench/rocketbrainTitlebar.ts', 'openFindFilesDialog', 'Attached local file scope has optional SQL mask, bounded preview and visible no-folder state.');
stage('037', 'result', 'desktop/workbench/rocketbrainTitlebar.ts', 'openFindFilesDialog', 'Selected preview match opens its file; Find/Replace transfers to reviewable host Search without editing on dialog open.');
gate('037', 'entry', 'bounded', 'DataGrip Edit > Find/Replace and Ctrl+Shift+F/R now open the owned file-search dialog.');
gate('037', 'enablement', 'bounded', 'Attached local file folders enable bounded text preview; no local folder disables the action visibly. Grid/row search remains a separate route.');
gate('037', 'surface', 'bounded', 'Owned SQL-hinted file-search modal shows at most 100 matching lines; exact DataGrip geometry and scopes remain unpaired.');
gate('037', 'inputCancel', 'bounded', 'Escape/Cancel closes the dialog without editing; Replace transfers to a reviewable Search view.');
gate('037', 'error', 'bounded', 'Invalid masks/regex or preview errors are shown in the owned dialog.');
gate('037', 'success', 'partial', 'Preview row opens a local file at its match; final Find/Replace uses host Search review, and installed file results remain unpaired.');
gate('037', 'restart', 'partial', 'Original DataGrip dialog history/options and installed restart have not been paired.');

Object.assign(row('038'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Bounded Create Test supports imported Maven/Gradle modules with direct JUnit 5 or TestNG dependencies, selectable library, selected public methods, fixtures, preview and no-overwrite creation. Library Fix/acquisition, superclass and inherited/overloaded method selection, original placement and paired installed result remain absent.',
  nextTask: 'Pair Ctrl+Shift+T and class Quick Fix for JUnit 5/TestNG Maven and Gradle; implement observed library Fix and inherited/overloaded handling, then verify generated tests in the installed app.'
});
row('038').currentSource.surface.behavior = 'Owned modal selects an observed JUnit 5 or TestNG dependency, destination, fixtures and methods, and previews the generated file.';
gate('038', 'enablement', 'bounded', 'Saved imported Maven or Gradle class with matching roots and a direct JUnit 5 or TestNG test dependency is required.');
gate('038', 'surface', 'bounded', 'Owned modal selects library, destination, fixtures and public methods with a read-only file preview; reference geometry remains unpaired.');
gate('038', 'error', 'bounded', 'Missing/changed build and unsupported methods fail closed; library acquisition is outside scope.');
gate('038', 'success', 'bounded', 'Selected test file is created in the imported test root without replacing an existing destination.');

Object.assign(row('040'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Repair IDE has bounded refresh/index/re-sync steps; enabled Invalidate and Restart reviews and clears only the current Java project main Rocketbrain index. File-only repair, shared/all-project scopes, optional cache checkboxes, exact original notifications and installed restart remain absent.',
  nextTask: 'Pair original Repair IDE and Invalidate Caches with installed app through each step, Cancel, Just Restart, current-project invalidation and reopen; add safe observed missing scopes.'
});
stage('040', 'result', 'src/java/cache-recovery-vscode.js', 'registerCacheRecovery', 'Just Restart reloads unchanged; guarded Invalidate and Restart stages current-project main Java index invalidation before reload.');
gate('040', 'success', 'bounded', 'Project refresh, reviewed index generation, selected Maven/Gradle/Eclipse re-sync and guarded current-project main index invalidation have source paths.');
gate('040', 'restart', 'partial', 'Just Restart reloads without invalidation; Invalidate and Restart schedules guarded current-project main index invalidation. Installed restart remains unpaired.');

Object.assign(row('042'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Desktop Settings exposes Updates with automatic-check and stable/development/installed-channel choices; updater offers Download Update, View Release and Remind Me Tomorrow. The offer is a Code OSS notification rather than the reference dialog; What\'s New and installed update/restart placement are unpaired.',
  nextTask: 'Pair Settings > Updates, channel changes, automatic checks, Remind Me Tomorrow, download confirmation and restart using an owned test release; implement observed missing dialog/What\'s New flow.'
});
stage('042', 'surface', 'desktop/workbench/rocketbrainTitlebar.ts', 'settingsPages', 'Settings > Updates stages automatic checks and channel; updater notification offers Download/View/Remind Me Tomorrow.');
gate('042', 'enablement', 'bounded', 'Desktop-only Updates settings stage automatic checks and channel with Apply; release offer follows channel policy.');
gate('042', 'surface', 'partial', 'Settings > Updates exists, while offer remains a notification instead of a reference-style dialog.');
gate('042', 'inputCancel', 'bounded', 'Dismissal does not install; Remind Me Tomorrow postpones discovery; View Release opens without applying.');
gate('042', 'restart', 'partial', 'Verified installer launches after explicit confirmation; installed restart and What\'s New flow remain unpaired.');

Object.assign(row('044'), {
  sourceStatus: 'present-bounded',
  largestGap: 'Home search/recent opening, moved local project explicit locator and Ask/New Window/Current Window settings for later Java projects have source paths. Named recent groups, Window switcher, reopen-on-start, exact dialog placement and installed results remain absent.',
  nextTask: 'Pair Home, moved/missing recent path, File/Window menus, policy settings, already-open projects and restart in IDEA and installed Rocketbrain; implement recent groups, Window switcher and reopen policy.'
});
stage('044', 'surface', 'desktop/workbench/rocketbrainTitlebar.ts', 'renderHomeRecents', 'Home filters local recents, repairs missing paths explicitly and exposes saved project-window policy in Settings.');
stage('044', 'result', 'src/java/project-import-vscode.js', 'projectWindowChoice', 'Opens or imports a selected local project using saved Ask/New Window/Current Window choice; only successful relocation replaces a recent row.');
gate('044', 'entry', 'bounded', 'Home recent click and Settings project-window policy exist; Window switcher and grouping remain absent.');
gate('044', 'enablement', 'bounded', 'Missing local recent paths ask for an explicit replacement; successful project open/import governs history changes.');
gate('044', 'surface', 'partial', 'Home filter, locator and policy exist; recent groups, Window switcher and exact reference geometry are missing.');
gate('044', 'inputCancel', 'bounded', 'Cancel or unfinished import leaves recent history unchanged.');
gate('044', 'error', 'bounded', 'Missing path and failed import retain the old recent row for another explicit repair attempt.');
gate('044', 'restart', 'partial', 'Window policy persists; grouping, reopen-on-start and installed restart are absent or unpaired.');

Object.assign(row('046'), {
  largestGap: 'Current source includes a patched Java Ctrl+click gesture, readiness forwarding and bounded JDT library-source handling. The registered 0.59.0 all-file failure is historical evidence, not proof of current candidate behavior. The user\'s installed failure, Enterprise cross-module destination, multiple-target chooser, popup placement and Back/restart sequence remain unpaired.',
  nextTask: 'After the user announces Windows unlock completion, pair the same owned Java calls in IDEA and current isolated Rocketbrain, recording exact executable/PID/HWND, modifier, provider result, target/chooser, Back and restart. Diagnose the all-file failure from those records before claiming navigation works.'
});
gate('046', 'success', 'bounded', 'Managed JDT headless test returned an exact method and JDK source; candidate source forwards a fresh request. No current installed Ctrl+click result has been recorded.');
gate('046', 'restart', 'partial', 'Compiled patch survives candidate packaging; reported user profile and same-project installed restart remain unverified.');

const gateNames = ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart'];
const gateStatuses = new Set(['bounded', 'partial', 'absent', 'host']);
for (const [first, last] of [['001', '015'], ['016', '030']]) {
  const name = `p0-source-gates-${first}-${last}-130.json`;
  const source = JSON.parse(fs.readFileSync(path.join(root, 'docs', name), 'utf8'));
  const evidence = source.screens || source;
  assert.equal(Object.keys(evidence).length, Number(last) - Number(first) + 1);
  for (let index = Number(first); index <= Number(last); index++) {
    const number = String(index).padStart(3, '0');
    const id = `P0-SCREEN-${number}`;
    if (source.pairedAcceptanceByScreen) assert.equal(source.pairedAcceptanceByScreen[id], 0);
    assert.deepEqual(Object.keys(evidence[id] || {}), gateNames, `${id} source-gate keys`);
    for (const [name, decision] of Object.entries(evidence[id])) {
      assert.ok(gateStatuses.has(decision.status), `${id}/${name} invalid source status`);
      assert.ok(typeof decision.finding === 'string' && decision.finding.trim(), `${id}/${name} lacks finding`);
    }
    row(number).sourceGateAudit = evidence[id];
    row(number).pairedInstalled = 'not-observed';
  }
}

audit.asOf = '2026-12-06';
audit.latestSourceAmendment = '0.130 source recheck of all 46 selected screens; paired original and installed acceptance remains zero.';
audit.sourceRecheckEvidence = [
  'docs/p0-source-recheck-001-015-130.md',
  'docs/p0-source-recheck-016-030-130.md',
  'docs/p0-source-recheck-031-046-130.md',
  'docs/p0-source-gates-001-015-130.json',
  'docs/p0-source-gates-016-030-130.json',
  'docs/p0-source-gates-016-030-130.md'
];

const updated = `${JSON.stringify(audit, null, 2)}\n`;
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(target, 'utf8'), updated, 'P0 source amendment is stale');
} else {
  fs.writeFileSync(target, updated);
}
