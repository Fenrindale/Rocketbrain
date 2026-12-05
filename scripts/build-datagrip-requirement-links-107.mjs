import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = read('docs/datagrip-requirement-link-proposals-106.json');
const screenCandidates = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const extraScreenFlows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');

// Direct links to requirement behavior, not implementation or installed parity claims.
const selections = [
  {
    slug: 'how-to-connect-to-mysql-with-named-pipes.html', ids: ['DG-001', 'DG-011'],
    entry: 'File > New > Data Source > MySQL, or Database Explorer > New > Data Source > MySQL',
    input: 'On Windows with a local pipe-enabled server, enter pipe protocol/path (or choose Unix Socket), Test Connection, select schemas, then OK.',
    result: 'The MySQL source appears in Database Explorer with selected schemas.',
    finding: 'DG-011 already covers named-pipe transport; the article also shows source creation and test checkpoints.'
  },
  {
    slug: 'how-to-connect-to-mysql-with-unix-sockets.html', ids: ['DG-004', 'DG-005', 'DG-011'],
    entry: 'Data Sources and Drivers > Drivers > duplicate MySQL driver, then File > New > Data Source > MySQL',
    input: 'On Linux with a local server, add junixsocket JARs, set socketFactory and junixsocket.file, select the custom driver, then Test Connection.',
    result: 'The socket-backed source appears in Database Explorer after OK.',
    finding: 'DG-011 covers transport, while DG-004/DG-005 cover custom JARs and driver duplication. The earlier single DG-011 triage obscured those prerequisites.'
  },
  {
    slug: 'cannot-connect-to-mysql-5-1.html', ids: ['DG-001', 'DG-005'],
    entry: 'File > New > Data Source > MySQL > Driver link',
    input: 'Select MySQL for 5.1, download or choose a compatible JDBC version, enter connection settings, then Test Connection and OK.',
    result: 'The compatible source is listed in Database Explorer; the cloud SSL section likewise changes driver version before testing.',
    finding: 'Existing DG-005 is the version choice; DG-001 records the connection/test result. No new workflow is needed.'
  },
  {
    slug: 'connect-to-oracle-cloud-by-using-wallet-and-thin-driver.html', ids: ['DG-009', 'DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    entry: 'File > New > Data Source > Oracle',
    input: 'Select TNS and Thin, choose the extracted wallet directory in TNSADMIN, complete TNS alias and credentials, then test.',
    result: 'An Oracle Cloud source uses the wallet-backed TNS connection.',
    finding: 'The per-vendor gap covers Oracle Cloud capability; DG-009 covers wallet material and DG-012 cloud connection. This is not evidence that Oracle support works in Rocketbrain.'
  },
  {
    slug: 'azure-sql-database.html', ids: ['DG-006', 'DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    entry: 'File > New > Data Source > Azure SQL Database',
    input: 'Set host/database and choose password, Kerberos or Microsoft Entra authentication (password, interactive or integrated); test the source.',
    result: 'A vendor-specific Azure SQL source is created after a successful connection test.',
    finding: 'Existing cloud/auth rows cover the class of action; the vendor gap must retain each Entra branch and its driver prerequisites.'
  },
  {
    slug: 'cli-commands-for-data-sources.html', ids: ['DG-NEW-CLI-DATA-SOURCE'],
    entry: 'DataGrip launcher > dataSources list or manage',
    input: 'Provide project path and structured list/manage action input on the command line.',
    result: 'The launcher prints the data-source list or a per-action result/error.',
    finding: 'DG-NEW-CLI-DATA-SOURCE already exists in the 2026-12-02 triage candidate list; creating a second candidate would duplicate it.'
  },
  {
    slug: 'create-ddl-data-source-using-sql-files.html', ids: ['DG-041', 'DG-084', 'DG-GAP-PROJECT-FILES-001'],
    entry: 'Files > directory > New > SQL File, then drag the file to Database Explorer',
    input: 'Write CREATE TABLE DDL, optionally use Ctrl+J live templates, and drop the SQL file on the Explorer.',
    result: 'A virtual DDL source resolves table and column names in a later SQL file.',
    finding: 'DG-084 covers the virtual model; DG-041 and the project-files gap cover the documented template and file entry.'
  },
  {
    slug: 'editor-gutter.html', ids: ['DG-GAP-CROSS-IDE-001', 'DG-NEW-CODE-FOLDING'],
    newCandidates: ['DG-REQ-CAND-107-EDITOR-GUTTER-CONTROLS'],
    entry: 'Editor gutter > context menu > Appearance, Code Folding or Gutter Icons',
    input: 'Choose line-number mode, folding/gutter icon visibility or bookmark actions.',
    result: 'The gutter changes presentation and offers bookmark marks beside editor lines.',
    finding: 'The cross-IDE gap specifies bookmarks and DG-NEW-CODE-FOLDING specifies folding. The remaining line-number and gutter-icon presentation controls need their own checkpoint. This is not SQL-only behavior despite its topic group.'
  },
  {
    slug: 'file-cache-conflict.html', ids: ['DG-GAP-PROJECT-FILES-001'],
    newCandidates: ['DG-REQ-CAND-107-FILE-CACHE-CONFLICT'],
    entry: 'Open and modify a file in DataGrip while another process changes the same disk file',
    input: 'Choose Load FS Changes, Keep Memory Changes or Show Difference and merge.',
    result: 'The chosen disk/editor version or merged content becomes the editor state.',
    finding: 'The project-files gap owns the file context, but its documented acceptance has no external modification conflict resolution; DG-088 covers VCS diff rather than this cache conflict.'
  },
  {
    slug: 'finding-and-replacing-text-in-file.html', ids: ['DG-GAP-CROSS-IDE-001'],
    entry: 'Open file > Ctrl+F or Ctrl+R',
    input: 'Enter find/replace text; adjust regex, selection, case or word scope and choose Replace or Replace All.',
    result: 'Matches are highlighted and chosen replacements update the current file.',
    finding: 'Existing cross-IDE find/replace gap covers the action; this article adds in-file controls and key entry.'
  },
  {
    slug: 'language-injection-settings-dialog-sql-type-injection.html', ids: ['DG-042'],
    entry: 'Editor > Language Injections > SQL Type Injection settings',
    input: 'Enter a data-type regular expression, choose language ID and optional prefix/suffix; check the pattern.',
    result: 'String values of matching SQL types receive the configured injected language.',
    finding: 'DG-042 already covers language-injection rules; this page supplies its type-pattern dialog fields.'
  },
  {
    slug: 'reformat-file-dialog.html', ids: ['DG-040'],
    entry: 'SQL editor > Ctrl+Alt+Shift+L',
    input: 'Choose selected text, whole file or VCS-only changes and cleanup/line-break options; press Run.',
    result: 'Only the specified scope is reformatted using the selected SQL style.',
    finding: 'DG-040 sqlStyleAcceptance already names this exact options dialog and Ctrl+Alt+L immediate path.'
  },
  {
    slug: 'settings-database-query-files-and-consoles.html', ids: ['DG-GAP-PROJECT-FILES-001'],
    newCandidates: ['DG-REQ-CAND-107-QUERY-FILE-PRESENTATION'],
    entry: 'Settings > Database > Query Files and Consoles',
    input: 'Set file-tree source labels/colors/icons, default console basename, and tab-title template/variables.',
    result: 'New consoles receive the configured filenames and file-tree/editor tabs display the selected source and title cues.',
    finding: 'DG-044/DG-047 concern execution and sessions, not this settings page. The project-files gap provides context but does not specify configurable naming/presentation behavior.'
  },
  {
    slug: 'editing-csv-and-tsv-files.html', ids: ['DG-069', 'DG-072', 'DG-GAP-ADDITIONAL-UI-001'],
    entry: 'Files > open DSV file > Edit as Table, or editor Text/Data tab',
    input: 'Choose a CSV/TSV/custom format with separators, quoting and header options; edit, sort or export in the Data tab.',
    result: 'The file is presented as an editable table, and Import to Database opens target mapping when requested.',
    finding: 'The existing additional-UI gap explicitly names file table editing; DG-069/DG-072 cover its export/import branches, not the text/table switch itself.'
  },
  {
    slug: 'import-sql-dump-files.html', ids: ['DG-045', 'DG-GAP-ADDITIONAL-UI-001', 'DG-GAP-PROJECT-FILES-001'],
    entry: 'Database Explorer > source/schema > SQL Scripts > Run SQL Script, or Files > attached .sql > Run',
    input: 'Choose schema/data dump SQL files and target schema in the run configuration, then Run.',
    result: 'The SQL scripts execute and output appears in the Run tool window.',
    finding: 'The prior DG-074 target is misleading: the demonstrated flow runs SQL files, whereas DG-074 is native dump/restore tool integration.'
  },
  {
    slug: 'virtual-columns.html', ids: ['DG-026'],
    entry: 'Database Explorer > table > New > Virtual Column',
    input: 'Enter a name and expression in Modify, click OK, and save the external data XML if prompted.',
    result: 'A client-side calculated column appears in table data and Explorer without server DDL or stored database values.',
    finding: 'DG-026 is the exact virtual-column row; the file persistence prompt refines its acceptance.'
  },
  {
    slug: 'working-with-the-data-editor.html', ids: ['DG-016', 'DG-073', 'DG-078', 'DG-079'],
    entry: 'Database Explorer > table double-click or context > New, Modify Table, Object Actions > Drop, Copy Table to',
    input: 'Choose table/constraint properties, preview SQL, toggle grid read-only, or map copy target and start Import.',
    result: 'The table opens, changes structure, is protected from grid edits, or copies data to the selected destination.',
    finding: 'Despite the slug and prior DG-059/DG-062/DG-067 triage, this article is titled Tables and centers table lifecycle, constraints, read-only and copy operations.'
  },
  {
    slug: 'show-all-databases-or-schemas.html', ids: ['DG-017', 'DG-019'],
    entry: 'Database Explorer > N of M selector, Data Sources and Drivers > Schemas, or View Options > All Namespaces',
    input: 'Select introspected schemas, or show all names without introspection and Refresh a grey name when needed.',
    result: 'Selected namespaces load metadata; unselected names can remain visible in grey until refreshed.',
    finding: 'DG-017 covers schema selection; DG-019 covers refresh. The All Namespaces visible-but-not-introspected state should be added to acceptance.'
  },
  {
    slug: 'reporting-loading-of-database-objects-takes-too-much-time.html', ids: ['DG-CAND-HELP-DIAGNOSTICS'],
    entry: 'Database Explorer > data source > Diagnostics > Diagnostic Mode',
    input: 'Enable mode, run introspection, disable mode, and open the generated log from the notification.',
    result: 'A detailed data-source introspection log is available for diagnostic review or support.',
    finding: 'The existing Help Diagnostics candidate already includes this official URL and diagnostic collection; no new candidate.'
  },
  {
    slug: 'cannot-find-a-database-object-in-the-database-tree-view.html', ids: ['DG-017', 'DG-019', 'DG-CAND-HELP-DIAGNOSTICS'],
    entry: 'Database Explorer > missing object, or source context > Diagnostics',
    input: 'Generate introspector files, check schema selection/level and tree filter, refresh or clear cache.',
    result: 'Visible metadata is restored when configuration/cache caused the problem, or diagnostic files are available for investigation.',
    finding: 'The old free-text object lookup triage should resolve to schema selection/refresh and the existing diagnostics candidate; it does not define a new feature.'
  }
];

const newCandidates = [
  {
    id: 'DG-REQ-CAND-107-EDITOR-GUTTER-CONTROLS', sourceSlug: 'editor-gutter.html',
    entry: 'Editor gutter > context menu > Appearance, Code Folding or Gutter Icons.',
    input: 'Choose absolute, relative or hybrid line numbers and toggle gutter icon visibility.',
    result: 'The gutter presents the selected numbering and visible action icons beside the edited file.',
    boundary: 'DG-GAP-CROSS-IDE-001 specifies bookmarks and DG-NEW-CODE-FOLDING specifies folding; neither specifies these numbering and icon presentation choices.',
    evidenceUrl: 'https://www.jetbrains.com/help/datagrip/2026.3/editor-gutter.html'
  },
  {
    id: 'DG-REQ-CAND-107-FILE-CACHE-CONFLICT', sourceSlug: 'file-cache-conflict.html',
    entry: 'An externally modified file conflicts with unsaved editor content.',
    input: 'Select Load FS Changes, Keep Memory Changes, or Show Difference and merge.',
    result: 'The editor retains the selected/merged version; choosing the disk version overwrites unsaved local content.',
    boundary: 'DG-GAP-PROJECT-FILES-001 covers file kinds and lifecycle; DG-088 covers Git comparison. Neither specifies an external-file cache conflict choice.',
    evidenceUrl: 'https://www.jetbrains.com/help/datagrip/2026.3/file-cache-conflict.html'
  },
  {
    id: 'DG-REQ-CAND-107-QUERY-FILE-PRESENTATION', sourceSlug: 'settings-database-query-files-and-consoles.html',
    entry: 'Settings > Database > Query Files and Consoles.',
    input: 'Change file-tree source indicators, console default filename, or variable-based editor tab title template.',
    result: 'The Files tree and editor tabs reflect chosen display settings; newly created consoles use the configured basename.',
    boundary: 'DG-044/DG-047 cover execution/session behavior and DG-GAP-PROJECT-FILES-001 covers file lifecycles, not these user-configurable labels.',
    evidenceUrl: 'https://www.jetbrains.com/help/datagrip/2026.3/settings-database-query-files-and-consoles.html'
  }
];

const topics = new Map(overlay.topics.map(topic => [topic.slug, topic]));
const validIds = new Set([
  ...requirements.rows.filter(row => row.product === 'DataGrip').map(row => row.id),
  ...inventory.gaps.map(gap => gap.id),
  ...triage.newIndependentCandidates.map(candidate => candidate.id)
]);
const screenedSlugs = new Set(screenCandidates.candidates.map(row => new URL(row.officialUrl).pathname.split('/').at(-1)));
const extraSlugs = new Set(extraScreenFlows.rows.map(row => new URL(row.url).pathname.split('/').at(-1)));
const priorSlugs = new Set(prior.rows.map(row => row.slug));
const selectedSlugs = new Set();
for (const item of selections) {
  if (selectedSlugs.has(item.slug)) throw Error(`Duplicate selected topic: ${item.slug}`);
  selectedSlugs.add(item.slug);
  const topic = topics.get(item.slug);
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length || screenedSlugs.has(item.slug) || extraSlugs.has(item.slug) || priorSlugs.has(item.slug)) {
    throw Error(`Selected topic is not a remaining unlinked non-screen topic: ${item.slug}`);
  }
  if (!item.ids.length || item.ids.some(id => !validIds.has(id))) throw Error(`Unknown requirement/candidate link: ${item.slug}`);
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error(`No recorded article hash: ${item.slug}`);
  for (const field of ['entry', 'input', 'result', 'finding']) if (!item[field]) throw Error(`Missing ${field}: ${item.slug}`);
}
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !selectedSlugs.has(candidate.sourceSlug)) throw Error(`Duplicate or detached candidate: ${candidate.id}`);
  if (candidate.evidenceUrl !== topics.get(candidate.sourceSlug).url) throw Error(`Candidate evidence mismatch: ${candidate.id}`);
  candidateIds.add(candidate.id);
}
for (const item of selections) for (const id of item.newCandidates ?? []) if (!candidateIds.has(id)) throw Error(`Missing candidate definition: ${id}`);
if (newCandidates.some(candidate => !selections.some(item => item.newCandidates?.includes(candidate.id)))) throw Error('Unreferenced candidate definition.');

const rows = selections.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug: item.slug, url: topic.url, title: topic.title,
    priorWorkGroup: topic.category.workGroup, priorTriageTarget: topic.triageTarget,
    recordedOfficialHtmlSha256: topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds: item.ids, newCandidateIds: item.newCandidates ?? [],
    documentedEntry: item.entry, documentedInput: item.input, documentedResult: item.result,
    reviewFinding: item.finding,
    originalInstalledObserved: false, rocketbrainInstalledObserved: false, rocketbrainSourceReassessed: false
  };
});
const output = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'DataGrip 2026.3',
  baseOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposal: 'docs/datagrip-requirement-link-proposals-106.json',
  sourceMethod: 'A second bounded review of 20 remaining official help topics without an exact canonical requirement URL. Official page bodies were reopened; recorded HTML hashes are from the prior census. Original and Rocketbrain installed behavior was not observed.',
  counts: {
    previouslyUnlinkedOfficialTopics: overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics: prior.rows.length, remainingBeforeThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - prior.rows.length,
    selectedTopics: rows.length, remainingAfterThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - prior.rows.length - rows.length,
    existingRequirementGapOrCandidateLinksProposed: rows.reduce((sum, row) => sum + row.proposedRequirementIds.length, 0),
    newRequirementCandidates: newCandidates.length, originalInstalledObserved: 0, rocketbrainInstalledObserved: 0
  },
  rows, newCandidates
};

const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 두 번째 묶음', '',
  `2026-12-05. 직접 요구사항 URL이 없던 ${output.counts.previouslyUnlinkedOfficialTopics}개 공식 주제 중 앞선 20개를 제외한 ${output.counts.remainingBeforeThisBatch}개에서 20개를 재검토했다. 연결 제안은 기능 동작 기준이며 216행 원장이나 설치본 동등성 판정을 바꾸지 않는다.`, '',
  `기존 요구사항·갭·기존 후보 연결 **${output.counts.existingRequirementGapOrCandidateLinksProposed}건**, 새로운 독립 후보 **${newCandidates.length}건**. 두 묶음에서 검토한 공식 주제는 **${prior.rows.length + rows.length}/${output.counts.previouslyUnlinkedOfficialTopics}개**이고, 원본·Rocketbrain 설치본 관찰은 **0/20**이다.`, '',
  '| 공식 주제 | 제안 연결 | 사용자 흐름과 검토 결과 |', '| --- | --- | --- |',
  ...rows.map(row => `| [${row.title.replace(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${row.url}) | ${[...row.proposedRequirementIds, ...row.newCandidateIds].join(', ')} | ${row.documentedEntry}; ${row.documentedInput} ${row.documentedResult} ${row.reviewFinding} |`),
  '', '## 새 요구사항 후보', '',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |', '| --- | --- | --- |',
  ...newCandidates.map(candidate => `| [${candidate.id}](${candidate.evidenceUrl}) | ${candidate.entry} ${candidate.input} ${candidate.result} | ${candidate.boundary} |`),
  '', '## 이전 분류 정정', '',
  '- [Import SQL dump files](https://www.jetbrains.com/help/datagrip/2026.3/import-sql-dump-files.html)의 본문 흐름은 SQL 파일 실행이다. 이전 DG-074(native dump/restore) 단독 연결 대신 DG-045와 SQL 파일 실행·프로젝트 파일 갭으로 연결한다.',
  '- [Tables](https://www.jetbrains.com/help/datagrip/2026.3/working-with-the-data-editor.html)는 파일명과 이전 결과 그리드 분류와 달리 테이블 생성·수정·삭제·복사와 읽기 전용 토글을 설명한다.',
  '- [Query Files and Consoles](https://www.jetbrains.com/help/datagrip/2026.3/settings-database-query-files-and-consoles.html)는 실행·세션 설정(DG-044/DG-047)이 아니라 파일 트리와 탭 제목의 표시 설정이다.',
  '- [Cannot find a database object](https://www.jetbrains.com/help/datagrip/2026.3/cannot-find-a-database-object-in-the-database-tree-view.html)의 자유 텍스트 분류는 DG-017/DG-019와 기존 진단 후보로 구체화한다.', '',
  '재생성 검사: `node scripts/build-datagrip-requirement-links-107.mjs --check`. 공식 문서의 예시 절차는 원본 앱 또는 Rocketbrain 설치본 검증을 대신하지 않는다.', ''
].join('\n');

const jsonPath = path.join(root, 'docs/datagrip-requirement-link-proposals-107.json');
const mdPath = path.join(root, 'docs/datagrip-requirement-link-proposals-107.md');
const json = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath, 'utf8') !== json || fs.readFileSync(mdPath, 'utf8') !== md) throw Error('DataGrip 107 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath, json);
  fs.writeFileSync(mdPath, md);
}
console.log(JSON.stringify(output.counts));
