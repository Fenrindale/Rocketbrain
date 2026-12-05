import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = 'docs/idea-p1-traceability-gaps-131.json';
const outputPath = 'docs/idea-priority-control-acceptance-132.json';
const source = JSON.parse(readFileSync(join(root, sourcePath), 'utf8'));
const pageById = new Map(source.settingsControlPages.map(page => [page.id, page]));
const gateNames = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'];

// Each row is a distinct observed-result question. A documented option is not a passed installed check.
const specs = [
  {
    id: 'IDEA-UI-755:L51', priority: 'P1-import', fixture: 'A public Gradle Java project with a build task and runnable main class.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Build Tools. Gradle; also open the project build and run actions.',
      enabledConditions: 'The Gradle project is imported and has both a build task and a Java run target.',
      dialogOrPopup: 'Locate Run using Gradle in the Build Tools. Gradle section and record its checked state and scope.',
      inputAndCancel: 'Toggle it, Cancel and reopen; then Apply the alternate state and choose Build and Run separately.',
      errorOutcome: 'Record the visible failure and selected runner if the Gradle task fails; confirm the checkbox does not silently switch.',
      successOutcome: 'Distinguish Gradle build execution from the documented IDE run path when cleared, then compare the checked path.',
      restartOrPersistence: 'Restart, reopen the option and rerun the same build and run targets to test whether the choice persists.',
    },
  },
  {
    id: 'IDEA-UI-755:L52', priority: 'P1-import', fixture: 'A public Gradle Java project with a dependency whose source artifact is available.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Build Tools. Gradle before initial Gradle import.',
      enabledConditions: 'Use a clean import profile so the dependency source JAR has not already been attached.',
      dialogOrPopup: 'Locate Download sources and note its initial state in the Gradle section.',
      inputAndCancel: 'Enable then Cancel; repeat with Apply and import a clean copy of the project.',
      errorOutcome: 'If the source artifact cannot be downloaded, record the import notice and the library node without inventing a source file.',
      successOutcome: 'With the option applied, initial import attaches the available dependency source and navigation opens that source.',
      restartOrPersistence: 'Restart, reopen Settings and a fresh project copy; check both saved state and initial-import behavior.',
    },
  },
  {
    id: 'IDEA-UI-755:L53', priority: 'P1-import', fixture: 'A public Gradle project with a buildscript dependency and available plugin source JAR.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Build Tools. Gradle and then the Gradle build script editor.',
      enabledConditions: 'The buildscript dependency is distinct from application compile/runtime dependencies.',
      dialogOrPopup: 'Locate Attach scripts dependencies sources and record whether a sync is requested after Apply.',
      inputAndCancel: 'Toggle and Cancel; then Apply, synchronize Gradle, and navigate from a buildscript dependency symbol.',
      errorOutcome: 'If plugin source resolution fails, keep the buildscript source unattached and record the sync error separately.',
      successOutcome: 'After sync, navigation from the build script opens the plugin or tooling source JAR, not an application dependency.',
      restartOrPersistence: 'Reopen the project and Settings, synchronize again, and check the source attachment remains available.',
    },
  },
  {
    id: 'IDEA-UI-755:L61', priority: 'P1-java-edit', fixture: 'A public Java source file with an incomplete method call and known completion candidates.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Code Completion, then type in the Java editor.',
      enabledConditions: 'Java indexing and completion providers are ready; the caret is at an incomplete expression.',
      dialogOrPopup: 'Locate Enable automatic completion on typing and inspect the suggestion popup when text is entered.',
      inputAndCancel: 'Disable and Cancel, then disable and Apply; type without a shortcut and invoke the documented manual completion key.',
      errorOutcome: 'If providers are still indexing, record the indexing state instead of counting an absent popup as the setting result.',
      successOutcome: 'When disabled, typing alone does not open suggestions, while manual completion does; compare enabled behavior.',
      restartOrPersistence: 'Restart the same project and confirm the saved state controls the first completion attempt after readiness.',
    },
  },
  {
    id: 'IDEA-UI-755:L193', priority: 'P1-view', fixture: 'A Java editor tab with Project and one bottom tool window visible.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Editor Tabs, then return to the active Java editor tab.',
      enabledConditions: 'Two tool windows are visible, and the pointer is over the file tab label rather than its close button.',
      dialogOrPopup: 'Locate the double-click Hide All Tool Windows / Restore Windows checkbox; no child dialog is documented.',
      inputAndCancel: 'Enable and Cancel to confirm rollback; Apply, double-click the tab label twice, then click the close button separately.',
      errorOutcome: 'A double-click on the close control or a tool-window tab must not masquerade as an editor-tab layout toggle.',
      successOutcome: 'The first editor-tab double-click hides visible tool windows; the next restores their previous positions.',
      restartOrPersistence: 'Reopen Settings and the project and repeat the two-click restore sequence with the saved option.',
    },
  },
  {
    id: 'IDEA-UI-755:L196', priority: 'P1-view', fixture: 'Three Java tabs, one pinned and two unpinned, in one editor group.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Editor Tabs, then pin a middle file tab.',
      enabledConditions: 'The editor group contains both pinned and ordinary tabs and allows tab reordering.',
      dialogOrPopup: 'Locate Keep pinned tabs on the left and inspect the tab strip after pinning.',
      inputAndCancel: 'Toggle then Cancel; Apply the option, drag an unpinned tab across the pinned tab and unpin it.',
      errorOutcome: 'Record whether a drag is refused or reordered when crossing the pinned boundary; do not infer it from the checkbox.',
      successOutcome: 'With the option enabled, the pinned tab stays on the left while ordinary tabs are reordered.',
      restartOrPersistence: 'Close and reopen the project and check both the saved option and pinned-tab ordering.',
    },
  },
  {
    id: 'IDEA-UI-755:L207', priority: 'P1-java-search', fixture: 'Public Java files with at least 21 distinct text matches and 21 usages of one symbol.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Find / Replace, Find in Files, and Show Usages.',
      enabledConditions: 'The local files are indexed and the search and usage targets produce more than the chosen preview limit.',
      dialogOrPopup: 'Locate the numeric maximum and inspect both preview popups and their full-results routes.',
      inputAndCancel: 'Enter 20 and Cancel, reopen, then enter 20 and Apply before repeating both searches.',
      errorOutcome: 'Record how zero or fractional input is rejected and how a search failure is shown without claiming a complete count.',
      successOutcome: 'Both previews cap visible results at 20, and the full results view retains access to matches beyond that cap.',
      restartOrPersistence: 'Restart, verify 20 in Settings, then restore the documented default of 100 and repeat the previews.',
    },
  },
  {
    id: 'IDEA-UI-755:L224', priority: 'P1-spring-run', fixture: 'A public Spring Boot Gradle project with one application run configuration.',
    gates: {
      entryPoint: 'Open Settings > Advanced Settings > Frameworks. Spring Boot, then run the same application.',
      enabledConditions: 'The Spring Boot application has an imported Gradle model and a runnable configuration.',
      dialogOrPopup: 'Locate the Spring Boot-specific Run using Gradle option, separate from the Build Tools. Gradle option.',
      inputAndCancel: 'Toggle and Cancel; Apply the alternate state, run the application and inspect the selected runner.',
      errorOutcome: 'If Gradle execution fails, record its task/console error while keeping the selected run mode explicit.',
      successOutcome: 'Compare the documented default IDE run path with the selected Gradle run path for the same Spring Boot target.',
      restartOrPersistence: 'Restart the project, reopen the Spring Boot section and rerun the saved configuration.',
    },
  },
  {
    id: 'IDEA-UI-757:L34', priority: 'P1-view', fixture: 'The same public Java project at a fixed 1366 by 768 viewport and UI scale.',
    gates: {
      entryPoint: 'Open Settings > Appearance & Behavior > Appearance > UI Options and locate Compact mode.',
      enabledConditions: 'Keep the theme, display scale, and open Project and bottom tool windows fixed for both states.',
      dialogOrPopup: 'Inspect the Compact mode checkbox within UI Options, not an unrelated theme or editor font control.',
      inputAndCancel: 'Toggle and Cancel, reopen, then Apply and compare the same main toolbar and tool-window headers.',
      errorOutcome: 'At the fixed narrow viewport record any clipped toolbar or inaccessible tool-window button rather than accepting density alone.',
      successOutcome: 'Toolbar/header height, spacing, and icon/button size become denser as documented without losing an action.',
      restartOrPersistence: 'Restart and confirm the compact state and exact visible controls; switch off and check restoration.',
    },
  },
  {
    id: 'IDEA-UI-757:L42', priority: 'P1-view', fixture: 'A Windows IDE window with File, Edit, View and Run menu commands visible.',
    gates: {
      entryPoint: 'Open Settings > Appearance & Behavior > Appearance > UI Options > Main menu.',
      enabledConditions: 'Run on Windows with a fixed window width and the main toolbar enabled.',
      dialogOrPopup: 'Record the three choices: Hide under Hamburger Button, Merge with Main Toolbar, Show above Main Toolbar.',
      inputAndCancel: 'Choose each placement, use Cancel for one change, Apply the others, and open File and View each time.',
      errorOutcome: 'After a placement change, record any duplicate, unreachable, or off-screen menu instead of counting its label alone.',
      successOutcome: 'The main menu moves to the selected header location while the same File/Edit/View actions remain usable.',
      restartOrPersistence: 'Restart in each applied placement, reopen Settings, then restore the initial placement.',
    },
  },
  {
    id: 'IDEA-UI-757:L61', priority: 'P1-view', fixture: 'Project and Run tool windows available with both left and bottom bars initially visible.',
    gates: {
      entryPoint: 'Open Settings > Appearance & Behavior > Appearance > Tool Windows and View > Appearance.',
      enabledConditions: 'Keep at least one tool window on a vertical bar and one on a horizontal bar.',
      dialogOrPopup: 'Locate Show tool window bars and record the corresponding View action and edge bars.',
      inputAndCancel: 'Clear and Cancel, then Apply; recover the option from View after the bars disappear.',
      errorOutcome: 'When bars are hidden, verify the tool windows are not destroyed and the recovery action remains reachable.',
      successOutcome: 'Bars around the window hide and return; Project and Run retain their openable tool-window entries.',
      restartOrPersistence: 'Restart with bars hidden, use View to restore them, and confirm the saved checkbox state follows.',
    },
  },
  {
    id: 'IDEA-UI-757:L63', priority: 'P1-view', fixture: 'A wide Windows viewport with Project on the left, Run below, and a right-side tool window.',
    gates: {
      entryPoint: 'Open Settings > Appearance & Behavior > Appearance > Tool Windows and locate Widescreen tool window layout.',
      enabledConditions: 'Use the same wide viewport and attached tool windows so the vertical/horizontal size relationship is visible.',
      dialogOrPopup: 'Inspect the checkbox beside related side-by-side layout settings and record current tool-window dimensions.',
      inputAndCancel: 'Toggle and Cancel; Apply the other state, then open and close the same left, right, and bottom tools.',
      errorOutcome: 'If a detached or floating window is present, record whether it is excluded rather than treating it as an attached layout failure.',
      successOutcome: 'Vertical tool windows gain height while the horizontal tool window is width-limited as the official option describes.',
      restartOrPersistence: 'Restart, reopen the same three tools, compare geometry, and restore the prior layout setting.',
    },
  },
  {
    id: 'IDEA-UI-758:L37', priority: 'P1-java-edit', fixture: 'A 30-line public Java file with caret movement through the first, middle and last lines.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Appearance > Code Structure and a Java editor.',
      enabledConditions: 'Line-number gutter is visible and the active file has enough lines to distinguish all three numbering styles.',
      dialogOrPopup: 'Locate Show line numbers and its Absolute, Relative, and Hybrid choices.',
      inputAndCancel: 'Disable and Cancel; Apply each numbering choice and move the caret among lines 1, 15 and 30.',
      errorOutcome: 'Record any missing or repeated gutter number at the first or last line when switching style or editor splits.',
      successOutcome: 'The gutter hides/shows numbers and each selected style changes labels relative to the caret as chosen.',
      restartOrPersistence: 'Reopen the same Java file after restart and compare the saved gutter style and labels.',
    },
  },
  {
    id: 'IDEA-UI-758:L38', priority: 'P1-java-edit', fixture: 'A public Java class with two methods, a field, and a nested declaration.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Appearance > Code Structure and the Java fixture editor.',
      enabledConditions: 'The file has separable declarations and remains unchanged between setting states.',
      dialogOrPopup: 'Locate Show method separators and inspect the line between method/declaration regions.',
      inputAndCancel: 'Toggle and Cancel, then Apply; scroll across both methods and the nested declaration.',
      errorOutcome: 'Check that comments, blank lines, and the class closing brace do not become false method separators.',
      successOutcome: 'Thin horizontal separators appear between the supported declaration regions and disappear when cleared.',
      restartOrPersistence: 'Reopen the file after restart to confirm the selected state and separator positions.',
    },
  },
  {
    id: 'IDEA-UI-758:L47', priority: 'P1-java-edit', fixture: 'A public Java file with repeated field name and a second file containing the same text.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Appearance > Presentation, then select an identifier in the Java editor.',
      enabledConditions: 'The repeated identifier is visible several times in one file and a second file is open in another tab.',
      dialogOrPopup: 'Locate Highlight occurrences of selected text; inspect same-file highlighting without invoking Find.',
      inputAndCancel: 'Clear and Cancel, then Apply; select and deselect the identifier in each state.',
      errorOutcome: 'After deselection or tab switch, record any stale same-file highlight or accidental highlight in the other file.',
      successOutcome: 'Selection highlights matching occurrences in the current file when enabled and removes them when cleared.',
      restartOrPersistence: 'Restart and repeat the same selection to verify the saved appearance state.',
    },
  },
  {
    id: 'IDEA-UI-758:L48', priority: 'P1-java-edit', fixture: 'A public Java file containing leading indentation, inner spaces, trailing spaces and one selected range.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Appearance > Presentation and inspect whitespace in the Java editor.',
      enabledConditions: 'The fixture preserves actual tabs and spaces so each location type can be distinguished.',
      dialogOrPopup: 'Locate Show whitespaces and its Leading, Inner, Trailing, and Selection suboptions.',
      inputAndCancel: 'Change one suboption and Cancel; Apply each location separately and select a code fragment.',
      errorOutcome: 'Compare source bytes before/after to detect any unintended whitespace edit caused by a display-only option.',
      successOutcome: 'Only chosen whitespace locations show markers, including Selection only inside the selected range.',
      restartOrPersistence: 'Restart and confirm the chosen marker locations without altering the fixture contents.',
    },
  },
  {
    id: 'IDEA-UI-758:L49', priority: 'P1-java-edit', fixture: 'A public Java class with a formatted Javadoc comment and a link to another type.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Appearance > Presentation, then the Javadoc source file.',
      enabledConditions: 'The Javadoc text includes paragraph formatting and a resolvable link in an indexed Java project.',
      dialogOrPopup: 'Locate Render documentation comments and inspect in-editor comment rendering, not Quick Documentation.',
      inputAndCancel: 'Toggle and Cancel; Apply, inspect the same comment, then clear and inspect raw tags again.',
      errorOutcome: 'With a malformed link, record the visible fallback and confirm no source comment was rewritten.',
      successOutcome: 'Formatted paragraphs and links render inside the editor when enabled; raw comment tags show when disabled.',
      restartOrPersistence: 'Restart and reopen the same file to compare the saved rendering state and unchanged source hash.',
    },
  },
  {
    id: 'IDEA-UI-835:L24', priority: 'P1-view', fixture: 'Three Java files open in one editor group and a Project tool window visible.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Appearance and locate Tab placement.',
      enabledConditions: 'Use one editor group and a fixed viewport so movement is not confused with split-editor layout.',
      dialogOrPopup: 'Record the location list choices, especially None, and the live tab strip location.',
      inputAndCancel: 'Select None and Cancel; Apply None, open another file, then choose and apply a visible placement.',
      errorOutcome: 'When tabs are hidden, record any loss of the active file or inaccessible file-switching path.',
      successOutcome: 'None hides the strip and new files open in the current editor; a visible placement restores the strip at that location.',
      restartOrPersistence: 'Restart with each applied placement and confirm the chosen tab-strip location remains.',
    },
  },
  {
    id: 'IDEA-UI-835:L25', priority: 'P1-view', fixture: 'More uniquely named Java files open than fit on a one-row tab strip.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Appearance > Show tabs in.',
      enabledConditions: 'Use the same editor width and number of files for scrolling, squeezing, and multiple rows.',
      dialogOrPopup: 'Record One row with Scroll/Squeeze choices and Multiple rows in the control.',
      inputAndCancel: 'Change to Multiple rows and Cancel; Apply each choice, scroll the tab strip and use hidden-tab navigation.',
      errorOutcome: 'Record any file tab that becomes unreachable when the strip overflows or rows wrap.',
      successOutcome: 'One-row Scroll exposes overflow navigation, Squeeze reduces tab widths, and Multiple rows wraps tabs.',
      restartOrPersistence: 'Restart with the files reopened and confirm the saved row strategy and navigation route.',
    },
  },
  {
    id: 'IDEA-UI-835:L26', priority: 'P1-view', fixture: 'Two pinned Java tabs and three unpinned tabs in one editor group.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Appearance and pin two file tabs.',
      enabledConditions: 'The tab strip has both pinned and unpinned files with enough width for two rows.',
      dialogOrPopup: 'Locate Show pinned tabs in a separate row and compare pin icons and row arrangement.',
      inputAndCancel: 'Toggle and Cancel; Apply, pin one more file, unpin one file, and compare the two rows.',
      errorOutcome: 'Record whether the separate-row option conflicts with hidden tabs or a one-row Show tabs in choice.',
      successOutcome: 'Pinned tabs automatically occupy their own row while unpinned tabs occupy another row.',
      restartOrPersistence: 'Restart with the project and reopen files to test whether the option and pinned-row arrangement return.',
    },
  },
  {
    id: 'IDEA-UI-835:L32', priority: 'P1-view', fixture: 'Two Java file tabs with one modified and one unmodified buffer.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Appearance > Close button position.',
      enabledConditions: 'Both editor tabs are visible and have independent close controls.',
      dialogOrPopup: 'Record the offered close-button positions and each tab hit target.',
      inputAndCancel: 'Change position and Cancel; Apply each available position, hover and close the unmodified tab.',
      errorOutcome: 'Check that the close control never closes the neighboring tab or discards the modified buffer silently.',
      successOutcome: 'The close button appears in the chosen position and closes only its own tab.',
      restartOrPersistence: 'Restart, reopen the files and confirm the saved close-button location.',
    },
  },
  {
    id: 'IDEA-UI-835:L49', priority: 'P1-view', fixture: 'Project tree containing three public Java files not already open in permanent tabs.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Opening Policy > Enable preview tab.',
      enabledConditions: 'The Project tree can select files without another editing action converting them to permanent tabs.',
      dialogOrPopup: 'Locate Enable preview tab and identify its visual marker in the editor tab strip.',
      inputAndCancel: 'Toggle and Cancel; Apply, single-select three files in sequence, then open one permanently.',
      errorOutcome: 'If a preview buffer is modified, record whether it is retained rather than overwritten by the next selection.',
      successOutcome: 'Successive file selections reuse one preview tab; a deliberate permanent open gets its own tab.',
      restartOrPersistence: 'Restart and repeat Project selection to verify the saved preview-tab policy.',
    },
  },
  {
    id: 'IDEA-UI-835:L57', priority: 'P1-view', fixture: 'At least five Java files with distinct names and no unsaved changes.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Closing Policy > Tab limit.',
      enabledConditions: 'Use one editor group and a limit lower than the number of available fixture files.',
      dialogOrPopup: 'Locate numeric Tab limit alongside the policy for tabs exceeding the limit.',
      inputAndCancel: 'Enter 3 and Cancel; Apply 3, then open files four and five in a fixed order.',
      errorOutcome: 'Record rejection of zero, negative or nonnumeric input and whether unsaved tabs are protected from silent loss.',
      successOutcome: 'The visible editor-tab count obeys the chosen limit while the selected closing policy decides which tab leaves.',
      restartOrPersistence: 'Restart and open five files again to confirm the saved limit and same closure threshold.',
    },
  },
  {
    id: 'IDEA-UI-835:L58', priority: 'P1-view', fixture: 'Five Java tabs with controlled edit history and one modified buffer, under a tab limit of three.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Closing Policy > When tabs exceed the limit.',
      enabledConditions: 'The fixture has distinguishable unchanged and less-used tabs so the two policies can choose differently.',
      dialogOrPopup: 'Locate Close unchanged and Close unused and inspect which tab each policy marks for closure.',
      inputAndCancel: 'Select one policy and Cancel; Apply each policy and open a fourth tab after resetting the tab set.',
      errorOutcome: 'Record any save prompt for the modified buffer and reject silent deletion of its edits.',
      successOutcome: 'Close unchanged removes the first unchanged tab in open order; Close unused follows less frequent content modification.',
      restartOrPersistence: 'Restart and repeat the same open/edit sequence to verify the saved closure policy.',
    },
  },
  {
    id: 'IDEA-UI-835:L59', priority: 'P1-view', fixture: 'Three Java tabs opened in a known order and active on the middle tab.',
    gates: {
      entryPoint: 'Open Settings > Editor > General > Editor Tabs > Closing Policy > When the current tab is closed, activate.',
      enabledConditions: 'At least three tabs are open so the chosen activation policy has multiple candidates.',
      dialogOrPopup: 'Record every offered successor-tab choice and current selection before closing a tab.',
      inputAndCancel: 'Change the policy and Cancel; Apply each offered choice, activate the middle tab and close it.',
      errorOutcome: 'If no remaining tab satisfies a policy, record the fallback instead of treating focus loss as success.',
      successOutcome: 'After closing the active tab, focus moves to the tab chosen by the selected activation policy.',
      restartOrPersistence: 'Restart, reopen the three tabs in the same order and confirm the saved successor policy.',
    },
  },
];

const ids = new Set();
const rows = specs.map((spec, index) => {
  assert.ok(!ids.has(spec.id), `Duplicate ${spec.id}`); ids.add(spec.id);
  const [pageId] = spec.id.split(':');
  const page = pageById.get(pageId);
  assert.ok(page, `Missing page ${pageId}`);
  const row = page.rows.find(item => item.id === spec.id);
  assert.ok(row && row.association === 'page-context-only', `Missing uncontracted row ${spec.id}`);
  assert.deepEqual(Object.keys(spec.gates).sort(), [...gateNames].sort(), `Seven gates for ${spec.id}`);
  assert.ok(spec.fixture.length > 20 && Object.values(spec.gates).every(value =>
    typeof value === 'string' && value.length > 45), `Concrete fixture and gates for ${spec.id}`);
  return {
    id: spec.id, order: index + 1, priority: spec.priority,
    reference: {
      label: row.label, section: row.section, sourceMarkdownLine: row.sourceMarkdownLine,
      officialUrl: page.officialUrl.replace(/\.html\.md$/u, '.html'),
      recordedBodySha256: page.bodySha256,
      localRecord: page.localRecord,
    },
    fixture: spec.fixture, gates: spec.gates,
    sourceRouteAssessment: 'not-assessed-by-this-contract',
    installedOriginalObservation: 'not-observed-for-this-row',
    installedRocketbrainObservation: 'not-observed-for-this-row',
    acceptedGateIds: [],
  };
});
assert.equal(rows.length, 25);
const report = {
  schemaVersion: 1,
  asOf: '2026-12-06',
  purpose: 'Prioritized, row-specific acceptance questions for IDEA settings controls, separate from source routes and installed parity.',
  source: sourcePath,
  evidenceBoundary: 'Official 2026.3 page text and the local reviewed-body index define expected behavior. No original or Rocketbrain installed input was sent for these rows.',
  gateNames,
  counts: {
    selectedRows: rows.length,
    totalIdeaSettingsRows: source.counts.settingsRows,
    notYetContractedRows: source.counts.settingsRows - rows.length,
    originalInstalledObservedRows: 0,
    rocketbrainInstalledObservedRows: 0,
    pairedAcceptedRows: 0,
    byPage: Object.fromEntries(source.settingsControlPages.map(page =>
      [page.id, rows.filter(row => row.id.startsWith(page.id + ':')).length])),
  },
  rows,
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(join(root, outputPath), 'utf8'), serialized, 'Priority IDEA control contracts are stale');
  console.log(`Checked ${rows.length} IDEA settings contracts; paired accepted 0.`);
} else {
  writeFileSync(join(root, outputPath), serialized);
  console.log(`Wrote ${rows.length} IDEA settings contracts; paired accepted 0.`);
}
