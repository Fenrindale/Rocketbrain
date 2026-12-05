import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = ['106', '107', '108'].map(version => read(`docs/datagrip-requirement-link-proposals-${version}.json`));
const screenCandidates = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const extraScreenFlows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');

const s = (slug, ids, entry, input, result, finding, newCandidates = []) => ({slug, ids, entry, input, result, finding, newCandidates});
const selections = [
  s('database-changes-tool-window.html', ['DG-081', 'DG-083', 'DG-GAP-ADDITIONAL-UI-001'],
    'Edit source of a stored database object > Database Changes tool window',
    'Review changed objects by type, Show Diff, Submit with Ctrl+K, or Roll back in manual transaction mode.',
    'The window lists pending object-source changes and sends or discards the selected changes.',
    'The existing additional-UI gap explicitly includes Database Changes; DG-081/DG-083 cover source deployment and migration preview.'),
  s('database-output-tool-window.html', ['DG-047', 'DG-048', 'DG-052', 'DG-054', 'DG-055', 'DG-059', 'DG-GAP-2026-3-RESULT-UI-001'],
    'Execute a query or plan > bottom Database Output tool window',
    'Switch Output, Result and Query Plan tabs; choose a session client, change transaction mode or page through results.',
    'Output follows the active editor by default, and selected clients expose their log, result and plan without changing the editor tab.',
    'The existing 2026.3 result-UI gap covers active-editor following and session/client switching; cited baseline rows cover the displayed content and controls.'),
  s('databases.html', ['DG-017', 'DG-019', 'DG-086'],
    'Database Explorer > data source or database context > New > Database',
    'Enter a database name, inspect editable generated SQL and confirm; optionally select matching names through N of M or regex patterns.',
    'The database is created and chosen databases are shown/introspected in the Explorer.',
    'DG-017/DG-019 cover shown-schema selection and refresh, and DG-086 covers the separate diagram action; no existing row specifies New > Database.',
    ['DG-REQ-CAND-109-CREATE-DATABASE']),
  s('ddl-mappings.html', ['DG-083', 'DG-084', 'DG-085'],
    'Data Sources and Drivers > DDL Mappings, or Explorer > DDL Mapping > Create DDL Mapping',
    'Pair live and DDL sources, choose schema scope, then Update from live source or Apply to live source with migration review.',
    'DDL files synchronize in the chosen direction; applying to live source executes reviewed migration SQL.',
    'DG-084/085 cover virtual source and VCS DDL, while DG-083 covers reviewed apply; MongoDB is explicitly unsupported for this mapping.'),
  s('diagrams.html', ['DG-056', 'DG-086'],
    'Settings > Diagrams',
    'Set visible key/other columns or plan attributes, default layout/scope and relayout or fit behavior.',
    'New database diagrams and graphical plans use the chosen presentation defaults.',
    'DG-086 diagramSettingsAcceptance already names these controls; DG-056 covers graphical plan attributes.'),
  s('editing-data-in-mongodb.html', ['DG-062', 'DG-063', 'DG-064', 'DG-065', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > MongoDB collection > data editor',
    'Edit a cell, add/delete document or dynamic field, preview pending changes, use Value Editor/type control, then Submit.',
    'The collection reflects submitted documents and fields; unset fields need not be stored.',
    'The vendor gap covers MongoDB-specific document semantics, while existing grid rows cover editing, pending changes and row actions.'),
  s('foreign-keys.html', ['DG-028', 'DG-040', 'DG-066', 'DG-079'],
    'Database Explorer > table > New > Foreign Key',
    'Set target table and source/target column pairs in Modify, review generated SQL and confirm.',
    'The FK appears in Explorer and can drive JOIN completion and Related Rows navigation.',
    'DG-079 covers key editing; DG-028/DG-066 cover the documented editor/grid consequences and DG-040 covers generated naming templates.'),
  s('how-to-fetch-more-fields-for-mongodb-introspection.html', ['DG-020', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > MongoDB source > Properties > Advanced',
    'Change the fetch_documents_for_metainfo JDBC parameter from its default ten-document sample.',
    'MongoDB field metadata loads from the configured number of sampled documents.',
    'The vendor gap covers MongoDB metadata behavior; DG-020 covers amount of metadata loaded, not a new generic schema feature.'),
  s('indexes.html', ['DG-040', 'DG-079', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > table or column > New > Index',
    'Enter index name and columns, inspect generated SQL and confirm; change code-generation naming template if desired.',
    'The index appears in Explorer; MongoDB 4.0+ exposes display/drop only.',
    'DG-079 covers index editing and DG-040 naming templates; the vendor gap retains MongoDB create-limit distinction.'),
  s('introspection-levels.html', ['DG-019', 'DG-020'],
    'Data Sources and Drivers > Options > Introspection > Default level, or Explorer > object > Introspection Level',
    'Choose level 1, 2 or 3, optionally enable level icons and refresh a specific object.',
    'The metadata depth changes; inherited/direct icons differ and an object may load source on demand.',
    'DG-020 introspectionLevelAcceptance already has vendor limits and all three UI states; DG-019 covers object refresh.'),
  s('primary-keys.html', ['DG-040', 'DG-079'],
    'Database Explorer > table > New > Primary Key, or Modify Table > column > Make Primary Key',
    'Name the key, add one or several columns, inspect generated SQL and confirm.',
    'A single-column or composite primary key appears under the table.',
    'DG-079 covers PK and constraint editing; DG-040 covers name templates.'),
  s('run-tool-window.html', ['DG-045', 'DG-054', 'DG-GAP-ADDITIONAL-UI-001'],
    'Run a SQL file or database script configuration > Run tool window',
    'Pin or split output tabs, rerun/stop and restore layout, with file-specific output in each tab.',
    'The chosen SQL run output remains visible or closes according to tab and process controls.',
    'DG-045 runConfigurationAcceptance already covers Run output and pin/split behavior; the additional-UI gap covers this surface.'),
  s('submitting-and-reverting-changes.html', ['DG-048', 'DG-062', 'DG-063', 'DG-081'],
    'Data editor toolbar > Tx / Submit / Preview Pending Changes / Revert Selected',
    'Choose transaction mode, preview DML, submit Ctrl+Enter or revert selected cells; on DDL source conflict review three-way merge.',
    'Pending edits submit or revert, and an outdated DDL conflict can be merged before deployment.',
    'DG-062/DG-063 cover grid submit/preview/revert; DG-048 covers transaction mode and DG-081 sourceChangeAcceptance already includes conflict routes.'),
  s('views.html', ['DG-081'],
    'Database Explorer > schema > New > View',
    'Enter view name and source SQL in Create, review generated SQL, then confirm; later Ctrl+B opens DDL for edit and Ctrl+K submits.',
    'A new view appears in Explorer and existing view source changes deploy to the server.',
    'DG-081 covers modification/deploy but not the separate New > View creation dialog.',
    ['DG-REQ-CAND-109-CREATE-VIEW']),
  s('run-a-query.html', ['DG-044', 'DG-045', 'DG-069', 'DG-NEW-STRUCTURE-WINDOW'],
    'Query console F4 or SQL file > Execute Ctrl+Enter; routine context > Run Function',
    'Run statement/selection with optional Statements chooser, export a SELECT to file, or supply arguments in Execute Routine.',
    'Results or exported data appear; routine execution uses the supplied argument values.',
    'DG-044/DG-045 cover SQL run, DG-069 export and the Structure candidate covers statement navigation; Execute Routine has a distinct argument/session dialog.',
    ['DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG']),
  s('store-your-queries.html', ['DG-026', 'DG-041', 'DG-045', 'DG-053', 'DG-GAP-PROJECT-FILES-001'],
    'Explorer New > Virtual View, Settings > Live Templates, Files > attached SQL file, or Run > Edit Configurations',
    'Save recurring SELECT or SQL in the chosen virtual view, template, file or database-script configuration.',
    'The query can be reopened or expanded and rerun from its stored location.',
    'DG-053 queryStorageAcceptance already lists these four storage paths; the other rows cover their individual mechanisms.'),
  s('run-debug-configuration-database-script.html', ['DG-045'],
    'Run > Edit Configurations > Add New Configuration > Database script',
    'Select target source/schema and script text/files, set parallel-instance/project-file options and ordered before-launch tasks.',
    'A saved configuration runs scripts against the selected targets and can be shared as a project file.',
    'DG-045 runConfigurationAcceptance already specifies this dialog, target mapping, warning and before-launch sequence.'),
  s('services-tool-window.html', ['DG-047', 'DG-048', 'DG-049', 'DG-050', 'DG-GAP-ADDITIONAL-UI-001'],
    'View > Tool Windows > Services > Database source or session',
    'Choose session, attach/switch client, commit/rollback, cancel statement, deactivate source or move service to another tab/window.',
    'Session clients and output remain grouped by source; transaction and connection state follow the selected action.',
    'The additional-UI gap names Services sessions; DG-047 through DG-050 cover session and transaction behavior, while unrelated Docker/Kubernetes sections are out of this DB scope.'),
  s('manage-multiple-projects.html', ['DG-GAP-PROJECT-FILES-001'],
    'Window > Next Project Window or Previous Project Window',
    'With multiple projects open, use Ctrl+Alt+] or Ctrl+Alt+[ to choose the adjacent project window.',
    'Focus switches to the selected already-open project.',
    'The project-files gap covers open/current-versus-new-window behavior, but not navigation among existing windows; macOS Merge All is a separate platform branch.',
    ['DG-REQ-CAND-109-PROJECT-WINDOW-NAV']),
  s('use-files-tool-window.html', ['DG-045', 'DG-072', 'DG-GAP-PROJECT-FILES-001'],
    'View > Tool Windows > Files, or Alt+4',
    'Attach a directory, create/open an SQL file or run/import it against a selected target source and schema.',
    'The Files tree includes project and attached directories and leads to editor, Run or Import flows.',
    'The project-files gap owns the tree; DG-045/DG-072 cover SQL file execution and import branches.'),
  s('working-with-projects.html', ['DG-GAP-PROJECT-FILES-001'],
    'Open a DataGrip project',
    'Load project data sources, consoles, attached directories and project/global settings.',
    'The project context and its attached files/data sources become available while attached directories remain at their original paths.',
    'This is the existing project-files gap lifecycle, not a separate new feature.'),
  s('working-with-user-files.html', ['DG-032', 'DG-NEW-PROJECT-ANALYSIS', 'DG-GAP-PROJECT-FILES-001'],
    'Files > attach directory or New > SQL File; file context > Exclude, Include, Detach or Delete',
    'Choose whether a file stays in the project/analysis scope, is detached, or is physically deleted.',
    'Excluded files remain on disk but lose analysis; detached files remain on disk; Delete removes the file.',
    'The project-files gap covers file lifecycle, DG-NEW-PROJECT-ANALYSIS covers exclusion and DG-032 covers SQL resolution scope.'),
  s('file-nesting-dialog.html', ['DG-GAP-PROJECT-FILES-001'],
    'Files > Appearance > File Nesting',
    'Toggle same-name nesting and edit parent/child suffix rules in the dialog.',
    'Matching files in the same directory group visually without moving or recursively nesting files.',
    'The project-files gap owns Files tree context but does not specify configurable visual nesting.',
    ['DG-REQ-CAND-109-FILE-NESTING']),
  s('move-file-dialog.html', ['DG-GAP-PROJECT-FILES-001'],
    'Files > file > Refactor > Move, or F6',
    'Choose destination and options to search references or open the moved file in the editor.',
    'The physical file moves and selected references are updated when requested.',
    'The project-files gap already covers file movement and its reference-aware result.'),
  s('project-security.html', ['DG-GAP-PROJECT-FILES-001'],
    'Open a project or file from an unfamiliar source > Trust dialog',
    "Choose Preview in Safe Mode, Trust Project, Don't Open, or trust the parent location.",
    "Safe Mode opens with DB connections and VCS disabled; Trust loads fully; Don't Open cancels.",
    'The project-files gap covers opening, but lacks this trust-state gate and its disabled-capability result.',
    ['DG-REQ-CAND-109-PROJECT-TRUST']),
  s('rename-dialog-for-a-file.html', ['DG-GAP-PROJECT-FILES-001'],
    'Files > file > Refactor > Rename',
    'Enter a new name, choose search scope and references/comments/text options, then Preview or Refactor.',
    'The file and selected usages are renamed.',
    'The existing project-files gap covers file rename; this article supplies the dialog options.'),
  s('rename-dialog-for-a-directory.html', ['DG-GAP-PROJECT-FILES-001'],
    'Files > directory > Refactor > Rename',
    'Enter a new name, choose reference/comment/text search and scope, then Preview or Refactor.',
    'The directory and selected references are renamed.',
    'The existing project-files gap covers directory rename; no separate feature candidate is needed.'),
  s('copy-dialog.html', ['DG-GAP-PROJECT-FILES-001'],
    'Files > file or directory > Refactor > Copy',
    'Set destination and copied name, optionally browse or open the copy in the editor.',
    'A separate file or directory copy appears at the selected destination.',
    'This refines the project-files gap copy flow rather than creating a distinct requirement.'),
  s('working-with-files.html', ['DG-032', 'DG-GAP-PROJECT-FILES-001'],
    'Files tool window > query file, console, scratch or user file',
    'Choose file type and data-source association or SQL Resolution Scope.',
    'Files retain their distinct project/source association and SQL names resolve in the chosen scope.',
    'The project-files gap already lists each file kind; DG-032 covers SQL source resolution.'),
  s('using-file-and-code-templates.html', ['DG-GAP-PROJECT-FILES-001'],
    'Settings > Editor > File and Code Templates, or File > Save File as Template',
    'Choose project/IDE scheme and specify name, extension, body and template variables.',
    'New file actions create content expanded from the chosen template.',
    'The project-files gap file-template acceptance already covers schemes and generated files.'),
  s('settings-file-and-code-templates.html', ['DG-GAP-PROJECT-FILES-001'],
    'Settings > Editor > File and Code Templates',
    'Edit Files, Includes and Code templates or child templates, then copy, remove or revert.',
    'New file actions can create one or several files from the chosen template structure.',
    'This settings page is explicitly covered by the project-files gap file-template acceptance.'),
  s('settings-tools-ssh-configurations.html', ['DG-010', 'DG-GAP-IDE-SHELL-TOOLS-001'],
    'Settings > Tools > SSH Configurations',
    'Add or copy host/user/port and password/key/agent settings, choose project scope and host-key handling, then Test Connection.',
    'A reusable SSH configuration is saved for eligible data-source or IDE tool connections.',
    'DG-010 covers DB tunnel use; the IDE-shell gap owns SSH configuration reuse beyond the database surface.'),
  s('settings-tools-server-certificates.html', [],
    'Settings > Tools > Server Certificates',
    'Add or remove a trusted .crt/.cer/.pem certificate, or choose the untrusted-certificate handling policy.',
    'The IDE service trust store affects HTTPS tools and web services, not the Git CLI certificate store.',
    'DG-008 configures database TLS, not this separate IDE service trust store.',
    ['DG-REQ-CAND-109-IDE-SERVER-CERTIFICATES']),
  s('settings-tools-database-other.html', ['DG-025', 'DG-032', 'DG-041', 'DG-045', 'DG-078', 'DG-081', 'DG-083', 'DG-084'],
    'Settings > Database > Other',
    'Set schema-dialog cancellation, migration preview, DDL mapping suggestion, context-template destination, virtual FK patterns, console resolution and statement delimiter.',
    'Each setting changes the corresponding Create/Modify, DDL, console or SQL editing workflow.',
    'The old free-text Settings-page target hides multiple existing behavior rows; none requires a new standalone candidate.'),
  s('settings-tools-database-csv-formats.html', ['DG-069', 'DG-072', 'DG-GAP-ADDITIONAL-UI-001'],
    'Settings > Database > CSV Formats',
    'Create, reorder or choose a format with separators, quotation, null and header options while checking a preview.',
    'DSV file table view, export and import parse using the chosen format.',
    'DG-069/DG-072 cover export/import and the additional-UI gap covers file-as-table; no duplicate CSV candidate is needed.'),
  s('settings-tools-database-user-parameters.html', ['DG-042', 'DG-043'],
    'Settings > Database > User Parameters',
    'Toggle parameter detection in files/consoles or injected strings and set named-pattern regular expressions/scopes.',
    'Execution recognizes and substitutes parameters according to the chosen patterns.',
    'DG-043 is the parameter workflow; DG-042 applies where the setting includes injected-language fragments.'),
  s('settings-file-encodings.html', ['DG-GAP-PROJECT-FILES-001'],
    'Settings > Editor > File Encodings',
    'Set global, project, path or properties-file encodings and UTF-8 BOM policy.',
    'File read/write defaults follow path-over-project-over-global precedence and new UTF-8 files follow the BOM option.',
    'The project-files gap owns files but does not specify encoding precedence or BOM settings.',
    ['DG-REQ-CAND-109-FILE-ENCODING'])
];

const newCandidates = [
  {
    id: 'DG-REQ-CAND-109-CREATE-DATABASE', sourceSlug: 'databases.html',
    entry: 'Database Explorer > source or database context > New > Database.',
    input: 'Enter a database name, inspect/edit generated SQL preview and confirm.',
    result: 'The new database is created and appears in the source tree.',
    boundary: 'DG-078 is table design, while DG-017/DG-019 only select and refresh existing databases.'
  },
  {
    id: 'DG-REQ-CAND-109-CREATE-VIEW', sourceSlug: 'views.html',
    entry: 'Database Explorer > schema context > New > View.',
    input: 'Name the view, enter source SQL, review the generated statement and confirm.',
    result: 'A new server view appears in Explorer.',
    boundary: 'DG-081 specifies modification/deployment of existing view source; DG-026 is a client-side virtual view.'
  },
  {
    id: 'DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG', sourceSlug: 'run-a-query.html',
    entry: 'Database Explorer > stored function > Run Function.',
    input: 'Supply routine parameters in Execute Routine and optionally choose the file/console session.',
    result: 'The function executes with the supplied argument values and output appears in the run/result view.',
    boundary: 'DG-044 covers statement/selection execution, not the object-context parameter dialog; the Oracle debug gap covers a debug-specific path.'
  },
  {
    id: 'DG-REQ-CAND-109-PROJECT-WINDOW-NAV', sourceSlug: 'manage-multiple-projects.html',
    entry: 'Window > Next Project Window or Previous Project Window.',
    input: 'With multiple projects open, press Ctrl+Alt+] or Ctrl+Alt+[.',
    result: 'Focus moves between already-open project windows.',
    boundary: 'DG-GAP-PROJECT-FILES-001 covers creating/opening projects and new-window choice, not switching existing project windows.'
  },
  {
    id: 'DG-REQ-CAND-109-FILE-NESTING', sourceSlug: 'file-nesting-dialog.html',
    entry: 'Files > Appearance > File Nesting.',
    input: 'Toggle same-name nesting and set parent/child suffix patterns.',
    result: 'Matching files in one directory appear as a visual parent-child group without a filesystem move.',
    boundary: 'DG-GAP-PROJECT-FILES-001 covers the Files tree but not configurable visual nesting rules.'
  },
  {
    id: 'DG-REQ-CAND-109-PROJECT-TRUST', sourceSlug: 'project-security.html',
    entry: 'Open an unfamiliar project or file > Trust dialog.',
    input: "Choose Preview in Safe Mode, Trust Project, Don't Open or trust the containing folder.",
    result: "Safe Mode disables DB connections and VCS; Trust loads the project; Don't Open cancels.",
    boundary: 'DG-GAP-PROJECT-FILES-001 covers project opening but not the trust-state gate and capability restrictions.'
  },
  {
    id: 'DG-REQ-CAND-109-IDE-SERVER-CERTIFICATES', sourceSlug: 'settings-tools-server-certificates.html',
    entry: 'Settings > Tools > Server Certificates.',
    input: 'Add/remove a trusted certificate or choose whether to accept untrusted certificates automatically.',
    result: 'The IDE HTTPS/web-service trust store changes; Git CLI trust remains separate.',
    boundary: 'DG-008 concerns database TLS connection settings, not certificates used by the IDE services.'
  },
  {
    id: 'DG-REQ-CAND-109-FILE-ENCODING', sourceSlug: 'settings-file-encodings.html',
    entry: 'Settings > Editor > File Encodings.',
    input: 'Choose global/project/path encodings and UTF-8 BOM policy.',
    result: 'File read/write defaults resolve by path, project and global precedence; new files use the chosen BOM policy.',
    boundary: 'DG-GAP-PROJECT-FILES-001 covers file lifecycles, not encoding precedence or BOM behavior.'
  }
];

const topics = new Map(overlay.topics.map(topic => [topic.slug, topic]));
const validIds = new Set([
  ...requirements.rows.filter(row => row.product === 'DataGrip').map(row => row.id),
  ...inventory.gaps.map(gap => gap.id),
  ...triage.newIndependentCandidates.map(candidate => candidate.id),
  ...prior.flatMap(batch => batch.newCandidates.map(candidate => candidate.id))
]);
const screenSlugs = new Set(screenCandidates.candidates.map(row => new URL(row.officialUrl).pathname.split('/').at(-1)));
const extraSlugs = new Set(extraScreenFlows.rows.map(row => new URL(row.url).pathname.split('/').at(-1)));
const priorSlugs = new Set(prior.flatMap(batch => batch.rows.map(row => row.slug)));
const selectedSlugs = new Set();
for (const item of selections) {
  if (selectedSlugs.has(item.slug)) throw Error(`Duplicate selected topic: ${item.slug}`);
  selectedSlugs.add(item.slug);
  const topic = topics.get(item.slug);
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length || screenSlugs.has(item.slug) || extraSlugs.has(item.slug) || priorSlugs.has(item.slug)) {
    throw Error(`Selected topic is not a remaining unlinked non-screen topic: ${item.slug}`);
  }
  if ((!item.ids.length && !item.newCandidates.length) || item.ids.some(id => !validIds.has(id))) throw Error(`Unknown or absent requirement/candidate link: ${item.slug}`);
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error(`No recorded article hash: ${item.slug}`);
  for (const field of ['entry', 'input', 'result', 'finding']) if (!item[field]) throw Error(`Missing ${field}: ${item.slug}`);
}
if (selections.length > 40) throw Error(`Too many selected topics: ${selections.length}`);
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !selectedSlugs.has(candidate.sourceSlug)) throw Error(`Duplicate or detached candidate: ${candidate.id}`);
  candidateIds.add(candidate.id);
}
for (const item of selections) for (const id of item.newCandidates) if (!candidateIds.has(id)) throw Error(`Missing candidate definition: ${id}`);
if (newCandidates.some(candidate => !selections.some(item => item.newCandidates.includes(candidate.id)))) throw Error('Unreferenced candidate definition.');

const rows = selections.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug: item.slug, url: topic.url, title: topic.title,
    priorWorkGroup: topic.category.workGroup, priorTriageTarget: topic.triageTarget,
    recordedOfficialHtmlSha256: topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds: item.ids, newCandidateIds: item.newCandidates,
    documentedEntry: item.entry, documentedInput: item.input, documentedResult: item.result,
    reviewFinding: item.finding,
    originalInstalledObserved: false, rocketbrainInstalledObserved: false, rocketbrainSourceReassessed: false
  };
});
const priorCount = prior.reduce((sum, batch) => sum + batch.rows.length, 0);
const output = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'DataGrip 2026.3',
  baseOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals: ['106', '107', '108'].map(version => `docs/datagrip-requirement-link-proposals-${version}.json`),
  sourceMethod: 'A fourth bounded review of official help topics without an exact canonical requirement URL. Official page bodies were reopened; recorded HTML hashes are from the prior census. Original and Rocketbrain installed behavior was not observed. JetBrains Registry workaround pages were excluded.',
  counts: {
    previouslyUnlinkedOfficialTopics: overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics: priorCount, remainingBeforeThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - priorCount,
    selectedTopics: rows.length, remainingAfterThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - priorCount - rows.length,
    existingRequirementGapOrCandidateLinksProposed: rows.reduce((sum, row) => sum + row.proposedRequirementIds.length, 0),
    newRequirementCandidates: newCandidates.length, originalInstalledObserved: 0, rocketbrainInstalledObserved: 0
  },
  rows,
  newCandidates: newCandidates.map(candidate => ({...candidate, evidenceUrl: topics.get(candidate.sourceSlug).url}))
};

const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 네 번째 묶음', '',
  `2026-12-05. 직접 요구사항 URL이 없던 ${output.counts.previouslyUnlinkedOfficialTopics}개 중 앞선 ${priorCount}개를 제외한 ${output.counts.remainingBeforeThisBatch}개에서 ${rows.length}개를 검토했다. 기존 216행 원장이나 설치본 동등성 판정은 바꾸지 않는다.`, '',
  `기존 요구사항·갭·기존 후보 연결 **${output.counts.existingRequirementGapOrCandidateLinksProposed}건**, 새 독립 후보 **${newCandidates.length}건**. 누적 공식 주제 검토는 **${priorCount + rows.length}/${output.counts.previouslyUnlinkedOfficialTopics}개**이고, 원본·Rocketbrain 설치본 입력 관찰은 **0/${rows.length}**이다.`, '',
  '| 공식 주제 | 제안 연결 | 사용자 흐름과 검토 결과 |', '| --- | --- | --- |',
  ...rows.map(row => `| [${row.title.replace(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${row.url}) | ${[...row.proposedRequirementIds, ...row.newCandidateIds].join(', ')} | ${row.documentedEntry}; ${row.documentedInput} ${row.documentedResult} ${row.reviewFinding} |`),
  '', '## 새 요구사항 후보', '',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |', '| --- | --- | --- |',
  ...output.newCandidates.map(candidate => `| [${candidate.id}](${candidate.evidenceUrl}) | ${candidate.entry} ${candidate.input} ${candidate.result} | ${candidate.boundary} |`),
  '', '## 이전 분류와 범위', '',
  '- [Databases](https://www.jetbrains.com/help/datagrip/2026.3/databases.html)의 New > Database는 테이블 생성(DG-078)과 별도이다. N of M·정규식 선택은 DG-017 범위이다.',
  '- [Views](https://www.jetbrains.com/help/datagrip/2026.3/views.html)의 New > View와 기존 뷰 Ctrl+B/Ctrl+K 편집은 서로 다른 진입 흐름이다.',
  '- [Database Output](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html)과 [Services](https://www.jetbrains.com/help/datagrip/2026.3/services-tool-window.html)는 결과/세션 표시가 설정에 따라 갈리는 화면이다.',
  '- [Schema objects are duplicated](https://www.jetbrains.com/help/datagrip/2026.3/schema-objects-are-duplicated.html)의 제품 내부 Registry 키 조작 절차는 이번 요구사항 연결 대상에서 제외했다.', '',
  '`configuring-project-settings.html`은 이번 검토에서 공식 2026.3 본문을 열 수 없어 개수에 포함하지 않았다.', '',
  '이번 묶음은 공식 문서 본문에 한정된다. 원본 앱·Rocketbrain 설치본의 같은 입력과 결과 비교는 아직 수행되지 않았다. 재생성 검사: `node scripts/build-datagrip-requirement-links-109.mjs --check`.', ''
].join('\n');

const jsonPath = path.join(root, 'docs/datagrip-requirement-link-proposals-109.json');
const mdPath = path.join(root, 'docs/datagrip-requirement-link-proposals-109.md');
const json = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath, 'utf8') !== json || fs.readFileSync(mdPath, 'utf8') !== md) throw Error('DataGrip 109 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath, json);
  fs.writeFileSync(mdPath, md);
}
console.log(JSON.stringify(output.counts));
