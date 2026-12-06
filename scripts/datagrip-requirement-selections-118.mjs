import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const topics = new Map(read('docs/datagrip-official-topic-overlay-20261205.json').topics.map(t => [t.slug, t]));
const slugFromUrl = url => new URL(url).pathname.split('/').at(-1);
const screens = new Map(read('docs/datagrip-ui-reference-screen-candidates-104.json').candidates.map(c => [slugFromUrl(c.officialUrl), c]));
const flows = new Map(read('docs/datagrip-priority-screen-flow-dedupe-20261205.json').rows.map(c => [slugFromUrl(c.url), c]));
const row = (slug, ids, entry, input, result, finding, interactionBranches = [], reviewClass = 'reference', coverageDecision = 'existing-requirement-proposal') => ({
  slug:slug+'.html', ids, entry, input, result, finding, newCandidates:[], interactionBranches, reviewClass, coverageDecision,
  existingScreenCandidateIds:screens.get(slug+'.html') ? [screens.get(slug+'.html').id] : [],
  priorFlowDecision:flows.get(slug+'.html')?.decision ?? null
});
const sc = (slug, entry, input, result, finding, branches = []) => {
  if (!screens.has(slug+'.html')) throw Error('Missing prior screen candidate: '+slug);
  return row(slug, [topics.get(slug+'.html').triageTarget], entry, input, result, finding, branches, 'existing-screen-candidate');
};
const fl = (slug, entry, input, result, finding, branches = []) => {
  if (!flows.has(slug+'.html')) throw Error('Missing prior flow review: '+slug);
  return row(slug, [topics.get(slug+'.html').triageTarget], entry, input, result, finding, branches, 'existing-flow-review');
};

export const selected = [
  sc('add-edit-filter', 'Settings > Editor > TODO > Filters > Add/Edit', 'Name a filter and select TODO patterns by checkbox.', 'The filter includes exactly the chosen patterns.', 'Already covered by the TODO filter screen candidate; this adds a direct requirement URL, not another dialog candidate.', [
    {input:'Select one or several pattern checkboxes',result:'The saved filter includes the chosen pattern set.'}
  ]),
  sc('add-edit-pattern-dialog', 'Settings > Editor > TODO > Patterns > Add/Edit', 'Enter a regex, icon, case flag and optional font/foreground/background/error-stripe/effect choices.', 'Matching comments appear as TODO items with the chosen marker style.', 'The existing TODO pattern editor candidate covers this child dialog and its visual controls.', [
    {input:'Toggle Case sensitive for the same regular expression',result:'The TODO matcher includes or excludes differently cased comments accordingly.'},
    {input:'Choose icon and visual effects',result:'Matching TODO items show the selected marker and style.'}
  ]),
  sc('code-folding-settings', 'Settings > Editor > General > Code Folding', 'Choose always/hover gutter arrows, bottom arrows and fragments folded on first opening.', 'The gutter and initial folding state follow the settings.', 'This direct URL belongs to the prior code-folding settings candidate; no new candidate is needed.'),
  sc('code-style-markdown', 'Settings > Editor > Code Style > Markdown', 'Adjust wrapping, quote/table formatting, indentation, blank lines and spaces while viewing Preview.', 'Formatting and preview reflect the selected Markdown code style.', 'The prior code-style scheme screen covers the settings page; it is distinct from Markdown preview editing.', [
    {input:'Change hard wrap or table style',result:'The Preview pane and subsequent reformatting reflect the chosen rule.'}
  ]),
  fl('configuring-scopes-and-file-colors', 'Settings > Appearance & Behavior > Scopes and File Colors', 'Create local/shared file pattern, then associate a color with the scope.', 'Files, tabs and search results show the configured scope color.', 'Already deduplicated against the two supplemental scope/color screens; do not count a third screen.', [
    {input:'Include folder versus Include Recursively',result:'Only direct files or all nested descendants enter the scope.'},
    {input:'Change order of overlapping color scopes',result:'The last matching color in processing order wins.'},
    {input:'Choose local versus Share through VCS',result:'Scope/color configuration stays local or is stored with project files for sharing.'}
  ]),
  fl('confirm-drop-dialog', 'Database Explorer > Object Actions > Drop or Delete', 'Review/edit generated DROP SQL; choose qualification, IF EXISTS and CASCADE; choose OK or Open query in console.', 'OK executes the previewed SQL; console action copies SQL for separate review.', 'Prior 0.105 flow review already marks this as a distinct destructive popup, not a completed UI gate.', [
    {input:'Open query in console',result:'Generated SQL opens in a console without dropping the object.'},
    {input:'Edit Preview or set IF EXISTS/CASCADE, then OK',result:'The edited SQL executes and may remove dependent objects when CASCADE applies.'}
  ]),
  sc('custom-plugin-repositories', 'Settings > Plugins > plugin settings > Manage Plugin Repositories', 'Add/edit/remove repository URL and use Check Now.', 'The repository list and source filtering update; Check Now attempts a connection.', 'Existing plugin-repository screen candidate covers this dialog.', [
    {input:'Alt+Insert > URL > Check Now',result:'The repository endpoint is probed before keeping it.'},
    {input:'Enter on selected URL or Alt+Delete',result:'The repository entry is edited or removed respectively.'}
  ]),
  fl('customize-actions-menus-and-toolbars', 'Settings > Appearance & Behavior > Menus and Toolbars or toolbar context menu', 'Add/move/remove/restore actions and choose icons or header presentation.', 'The actual menu or toolbar order changes after OK.', 'Already deduplicated with the supplemental Menus and Toolbars screen; the toolbar context entry extends that same flow. The article names a DataGrip Community Edition icon repository despite the FAQ saying no Community edition.', [
    {input:'View > Appearance > Main Menu > merged, hamburger or above toolbar',result:'The menu appears in the selected header arrangement.'},
    {input:'Right-click toolbar > Customize Toolbar',result:'The same action customization controls open from the toolbar.'},
    {input:'Alt+backslash when menu is hidden',result:'The hamburger main menu expands for keyboard use.'}
  ]),
  sc('documentation-tool-window', 'Ctrl+Q twice or Quick Documentation popup > Open in Documentation Tool Window', 'Navigate history, F4 to source, choose popup-first/hover/auto-update and window placement.', 'Documentation follows the selected symbol/cell and chosen presentation settings.', 'The prior Documentation screen candidate is the same popup-to-tool-window flow.', [
    {input:'Ctrl+Q twice',result:'Quick Documentation moves from popup to Documentation tool window.'},
    {input:'F4 in Documentation tool window',result:'The documented symbol source opens.'},
    {input:'Enable Auto-update from Source',result:'Documentation changes as editor focus or mouse position changes under the configured hover rule.'}
  ]),
  row('faq-about-datagrip', ['DG-003','DG-004','DG-GAP-PER-VENDOR-CAPABILITY-001','DG-NEW-PLUGIN-MANAGEMENT'], 'DataGrip FAQ > database and plugin questions', 'Read JDBC-driver and VCS-plugin conditions.', 'The FAQ distinguishes generic JDBC connectivity from vendor-specific deep assistance.', 'The FAQ also says stored-code debugging and NoSQL are future plans, which conflicts with current Oracle debugger and MongoDB pages; treat that sentence as stale, not a 2026.3 capability boundary.'),
  fl('generating-code', 'Code > Generate or Alt+Insert; database object > Tools > Scripted Extensions > Generate POJOs.groovy', 'Select a database entity type or tables/views and a Java output directory.', 'The entity creation action or generated Java files appear.', 'The 0.105 review already recorded a distinct Generate popup/output flow; this direct URL does not assert it was implemented.', [
    {input:'Alt+Insert > database entity > Enter',result:'The selected database entity generation starts in its context.'},
    {input:'Generate POJOs.groovy > choose directory',result:'Java entity class files are written to the selected destination.'}
  ]),
  row('glossary', ['DG-003','DG-047','DG-019'], 'Glossary > data source, session, DDL source and data editor definitions', 'Follow a term and its linked feature page.', 'The glossary clarifies that a session wraps one connection and a data editor can be its client.', 'This is terminology and cross-reference, not an additional UI command or proof of all vendor capabilities.'),
  row('icon-reference', ['DG-095','DG-GAP-ADDITIONAL-UI-001'], 'Icon reference in official help', 'Hover an icon or use its location-specific toolbar, gutter or status context.', 'Tooltips explain icon action/status and tool-window icons open their windows.', 'The index identifies icon placement and affordance; exact JetBrains icon artwork is not an independent Rocketbrain requirement.', [
    {input:'Hover a toolbar or status icon',result:'A tooltip explains the action or status.'},
    {input:'Click a tool-window bar icon',result:'Its corresponding tool window opens.'}
  ]),
  sc('inlay-hints', 'Editor hint context menu or Settings > Editor > Inlay Hints', 'Toggle one hint, a group or all; inspect SQL INSERT/SELECT parameter and JOIN-cardinality hints.', 'Only enabled hint types appear in eligible SQL contexts.', 'The prior inlay-hints screen covers the settings; SQL parameter hints here are explicitly limited to query consoles, not injected SQL.', [
    {input:'Right-click hint or Alt+Enter > disable specific type',result:'That hint type disappears under the chosen scope.'},
    {input:'Search Everywhere > Toggle Inlay Hints Globally',result:'All inlay hints are globally shown or hidden.'},
    {input:'Open INSERT values in query console versus injected SQL',result:'Parameter hints are eligible only in the query console.'}
  ]),
  sc('menus-and-toolbars-appearance-settings', 'Settings > Appearance & Behavior > Menus and Toolbars', 'Select menu/toolbar node and add, remove, move, edit icon or restore action.', 'The action list changes and appears at the selected location after saving.', 'This is the same customization screen linked by the longer guide, so the existing screen candidate is reused.'),
  fl('notifications', 'Settings > Appearance & Behavior > Notifications; View > Tool Windows > Notifications', 'Choose event-group popup type/location/tool-window/sound and manage suggestions or timeline.', 'Notifications appear in the configured place or remain only in the tool window.', 'The 0.105 flow review already marks Notifications settings plus timeline as one distinct screen family, not yet installed-verified.', [
    {input:'Set Balloon, Tool window balloon, Sticky balloon or No popup',result:'The event group uses the selected popup behavior; tool-window balloon requires a corresponding window.'},
    {input:'Hide a suggestion globally or for this project',result:'The suggestion is suppressed at the chosen scope and can be restored in settings.'},
    {input:'Click status-bar message or Notifications icon',result:'The Notifications timeline opens for the event.'}
  ]),
  sc('plugins-settings', 'Settings > Plugins', 'Filter Installed/Bundled/Suggested/Marketplace or custom repository; enable, disable, install, update or configure plugin sources.', 'The plugin list and eligible actions change; some changes require restart.', 'The preexisting plugin-management screen candidate covers the settings page, including bundled versus downloaded restrictions.', [
    {input:'Install Plugin from Disk > ZIP or JAR',result:'The selected plugin archive is offered for installation.'},
    {input:'Disable all downloaded plugins',result:'Only downloaded plugins are deactivated, while bundled plugins remain installed.'}
  ]),
  fl('project-analysis', 'Open/clone project or change plugins/branches > status-bar analysis indicator', 'Open Processes; pause/resume analyzing phase; exclude file/folder from future analysis.', 'Smart features become ready when scanning and analysis finish.', 'The 0.105 review marks progress/Processes as a distinct flow. Scanning cannot be paused or canceled; analysis can be paused but not canceled.', [
    {input:'Click status-bar analysis indicator',result:'Processes shows scanning and analyzing tasks or queue.'},
    {input:'Pause analyzing phase then Resume',result:'Analysis pauses and continues; scanning has no pause control.'},
    {input:'Files > Exclude from Project',result:'The folder remains in project but is omitted from future analysis and smart features.'}
  ]),
  row('reference-keymap-mac-default', ['DG-096'], 'Official predefined macOS keymap reference', 'Read macOS chord mapping or open Settings > Keymap to modify it.', 'The document lists Command/Option/Control variants, including macOS Run Anything double Control.', 'Rocketbrain acceptance is for Windows keymap; macOS chords must not be counted as implemented Windows shortcuts.'),
  fl('reporting-connection-issues', 'Database Explorer > data source > Diagnostics > Show JDBC Log Settings', 'Enable driver logging, choose level/path or support-supplied java.util.logging config, then retry connection.', 'Driver log output is written to the selected applicable location.', 'The 0.105 review already identified this diagnostic dialog; Help > Contact Support is an external service path.', [
    {input:'Enable logging > choose level/path > OK > retry connection',result:'The driver writes diagnostic events when it supports the selected logging path.'}
  ]),
  fl('reporting-database-objects-list-in-the-database-tree-is-not-accurate', 'Database Explorer > data source > Diagnostics > Generate Introspector Diagnostic Files', 'Generate metadata diagnostics and use the notification link.', 'dataSource.txt, introspector.txt and model.xml are created; the file directory opens.', 'The 0.105 flow review already covers this separate diagnostic output; sharing these files is a distinct external action.', [
    {input:'Generate Introspector Diagnostic Files',result:'Three diagnostic files are saved and a location notification appears.'},
    {input:'Click diagnostic notification link',result:'The file browser opens the generated-file directory.'}
  ]),
  sc('run-debug-configuration-xslt', 'Run > Edit Configurations > Add > XSLT', 'Choose stylesheet/XML input, parameters, output mode, before-launch tasks and logs.', 'The saved configuration transforms XML and displays or writes output.', 'The earlier XSLT candidate and screen candidate cover this dialog. Save to File overwrites an existing file without confirmation.', [
    {input:'Choose Show in Default Console versus Extra Console Tab',result:'Transformation output appears in the selected console location.'},
    {input:'Choose Save to File and run',result:'Output is written, overwriting an existing file without an additional prompt.'}
  ]),
  row('schema-objects-are-duplicated', ['DG-019','DG-CAND-HELP-DIAGNOSTICS'], 'Duplicate schema objects in Database Explorer > Registry workaround', 'Disable a JetBrains internal Registry key, restart, then Diagnostics > Force Refresh.', 'Full introspection reloads the tree; the article warns the workaround slows introspection.', 'This is an original implementation workaround, not a Rocketbrain Registry requirement. The page prints the key once with an extra space before .child, so the exact key should not be copied from that step.'),
  sc('settings-accessibility', 'Settings > Appearance & Behavior > Accessibility', 'Change IDE zoom, contrast, screen-reader announcement or sound-signal setting.', 'The relevant UI scaling, reader announcement or event sound follows the setting.', 'The prior Accessibility screen candidate covers these settings; the page has apparently conflicting sound-signal default text, so default state needs installed observation.', [
    {input:'Enable screen readers, then Announce notifications',result:'The selected announcement mode becomes available.'},
    {input:'Change View > Appearance > Zoom IDE',result:'Whole-IDE UI scale changes.'}
  ]),
  sc('settings-code-style-html', 'Settings > Editor > Code Style > HTML', 'Adjust indent, wrap attributes, generated quotes and arrangement rules while viewing Preview.', 'HTML formatting follows the selected scheme and rules.', 'Already covered by the code-style scheme screen candidate; HTML-specific rules remain a separate fixture for acceptance.'),
  sc('settings-code-style-other-file-types', 'Settings > Editor > Code Style > Other File Types', 'Choose Project/IDE scheme, import/export/copy if applicable and adjust tabs/indents.', 'Formatting uses the selected scheme and storage scope.', 'Already covered by the code-style screen candidate; project scheme is shareable while IDE scheme is local.', [
    {input:'Copy Project scheme to IDE or IDE scheme to Project',result:'Code-style values move to the selected storage scope.'}
  ]),
  sc('settings-code-style-xml', 'Settings > Editor > Code Style > XML', 'Adjust indent, wrapping, CDATA whitespace and arrangement, then reformat.', 'XML preview and formatted file follow the selected rules.', 'Already covered by the code-style screen candidate; CDATA is an XML-specific branch.'),
  sc('settings-file-colors', 'Settings > Appearance & Behavior > File Colors', 'Enable colors, choose scope/color, tab/project-view visibility and sharing.', 'Matching files acquire the configured color in selected locations.', 'The existing File Colors screen and 0.105 same-flow review cover this settings page.', [
    {input:'Use in editor tabs versus project view',result:'Color appears in selected tabs or Files/search-results locations.'},
    {input:'Move a scope-color association up or down',result:'Color precedence for overlapping scopes changes.'}
  ]),
  sc('settings-quick-lists', 'Settings > Appearance & Behavior > Quick Lists', 'Create list, add actions/separators, set name/description and reorder entries.', 'A custom action popup uses the saved sequence and assigned shortcut.', 'The prior Quick Lists screen covers it. The official page contradicts itself on whether entries stop at 0–9 or continue with letters; installed observation is required for numbering.', [
    {input:'Alt+Insert on list versus action pane',result:'A new list or an action chooser opens based on focused pane.'},
    {input:'Alt+U or Alt+D on action',result:'The selected action moves within the list.'}
  ]),
  sc('settings-required-plugins', 'Project Settings > Required Plugins', 'Add/edit/remove plugin and minimum/maximum allowed version.', 'The project records a plugin requirement and can notify when an installed version does not meet it.', 'The prior Required Plugins screen candidate covers the settings; project requirement does not itself install the plugin.'),
  sc('settings-scopes', 'Settings > Appearance & Behavior > Scopes', 'Create local/shared named scope with file pattern or tree include/exclude controls.', 'The scope appears for Files, search and applicable inspections.', 'The existing Scopes screen candidate covers this editor; empty/invalid patterns are rejected.', [
    {input:'Enter empty or invalid scope expression',result:'Syntax Error is shown and the pattern cannot be saved.'},
    {input:'Include versus Include Recursively',result:'The current folder only or its descendants become included.'}
  ]),
  sc('settings-smart-keys-html-css', 'Settings > Editor > General > Smart Keys > HTML/CSS', 'Toggle closing tags, mandatory attributes, quotes, paired-tag edit and CSS whole-identifier selection.', 'Typing or double-clicking follows the chosen HTML/XML/CSS behavior.', 'The prior Smart Keys candidate covers this language-specific settings page.'),
  sc('settings-smart-keys-json', 'Settings > Editor > General > Smart Keys > JSON', 'Toggle missing commas, quote/colon handling and paste escaping.', 'JSON typing/paste inserts or adjusts punctuation under the chosen options.', 'The prior Smart Keys candidate covers these JSON-specific inputs.'),
  sc('settings-smart-keys-markdown', 'Settings > Editor > General > Smart Keys > Markdown', 'With Markdown plugin, configure tables, list renumbering, drag/drop links and emphasis style.', 'Markdown typing and formatting follow the selected rules.', 'The prior Smart Keys candidate covers this conditional page; Markdown plugin is separately required.', [
    {input:'Shift+Enter inside table with new-row option',result:'A new table row is inserted.'},
    {input:'Tab or Shift+Tab inside table with navigation option',result:'Caret moves to the next or previous cell.'}
  ]),
  sc('settings-smart-keys', 'Settings > Editor > General > Smart Keys', 'Configure Home/End, paired delimiters, CamelHumps, Enter/Backspace, paste reformat and repeated reformat.', 'Caret movement and inserted/reformatted text follow each selected option.', 'The prior Smart Keys screen covers the general settings; a second immediate Reformat can remove custom line breaks or show a confirmation based on setting.', [
    {input:'Home on indented line with Smart Home enabled, then Home again',result:'Caret alternates between first non-whitespace character and column one.'},
    {input:'Press Reformat twice immediately',result:'Custom line breaks are removed or a confirmation appears according to the selected option.'},
    {input:'Double Ctrl with arrow under multicaret option',result:'Caret or selection state changes according to arrow direction; this is distinct from Run Anything double Ctrl alone.'}
  ]),
  sc('settings-todo', 'Settings > Editor > TODO', 'Toggle multiline continuation; add/edit/remove regex patterns and named filters.', 'TODO recognition and tool-window filtering reflect the saved definitions.', 'This is the parent TODO settings screen for the two child dialogs already linked in this batch.', [
    {input:'Alt+Insert on Patterns versus Filters list',result:'Pattern editor or Filter editor opens according to focused list.'}
  ]),
  sc('settings-updates', 'Settings > Appearance & Behavior > System Settings > Updates', 'Choose automatic check/channel, Check Now or edit ignored versions.', 'Update availability or ignored-version list follows the choice.', 'The existing update-UX candidate covers this settings page; standalone and stable/EAP channel restrictions apply.', [
    {input:'Check Now',result:'A check for a newer version runs immediately.'},
    {input:'Add or remove ignored update',result:'That version stops or resumes being suggested.'}
  ]),
  row('space', ['DG-NEW-PLUGIN-MANAGEMENT'], 'Settings > Plugins > Space', 'Install optional Space plugin if compatible.', 'Space integration becomes available only after plugin installation.', 'The current page gives no 2026.3 collaboration action detail and points to older documentation; plugin availability is the only direct link.'),
  row('switching-boot-jdk', [], 'Help > Find Action > Choose Boot Java Runtime for the IDE', 'Choose bundled/downloaded/custom runtime, restart or restore default.', 'DataGrip restarts on the selected JetBrains/Java runtime.', 'This is specific to DataGrip as a Java application. Rocketbrain is Code OSS based and its Java language engine setting is not the app boot runtime; no applicable Rocketbrain requirement is proposed.', [
    {input:'Use Default Runtime',result:'The IDE reverts to its bundled boot runtime after restart.'},
    {input:'Add Custom Runtime',result:'A detected or manually selected JDK/JRE becomes the boot runtime after restart.'}
  ], 'source-only', 'not-applicable-to-rocketbrain'),
  sc('todo-tool-window', 'View > Tool Windows > TODO', 'Switch Project/Current File/Scope/conditional changelist tabs; filter, navigate and preview TODO entries.', 'The chosen TODO comment opens or previews in source.', 'The existing TODO tool-window candidate covers these tabs and controls; Default Changelist requires VCS integration.', [
    {input:'Ctrl+Alt+Up or Ctrl+Alt+Down',result:'Previous or next TODO item is selected.'},
    {input:'F4 on selected TODO or toggle Navigate with Single Click',result:'Source opens by F4/double-click or by single click when enabled.'}
  ])
];

export const newCandidates = [];
