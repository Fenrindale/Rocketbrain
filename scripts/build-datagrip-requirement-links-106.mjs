import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const screenCandidates = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const additionalScreenFlows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');

// A narrow second pass over user-visible actions. Entries state proposed links, not parity.
const selections = [
  {
    slug: 'configuring-database-connections.html', ids: ['DG-001', 'DG-013', 'DG-017', 'DG-019'],
    flow: 'Data Sources and Drivers > Options stages keep-alive, auto-disconnect, startup SQL and auto-sync; Schemas offers object filtering.',
    finding: 'The prior DG-001/DG-003/DG-006 target misses DG-013; the DG-017 acceptance already includes object filtering.',
    newCandidates: ['DG-REQ-CAND-106-CONNECTION-TIMEZONE']
  },
  {
    slug: 'connect-to-a-database-with-ssh.html', ids: ['DG-010'],
    flow: 'A MySQL data source opens SSH/SSL, adds a jump-host configuration, tests SSH and then tests the database connection.',
    finding: 'Existing DG-010 covers the SSH tunnel and authentication workflow.'
  },
  {
    slug: 'connecting-to-a-database.html', ids: ['DG-001', 'DG-018', 'DG-047'],
    flow: 'A data source keeps connection settings and cached metadata; consoles, SQL files and data editors create session clients with different connection timing.',
    finding: 'The prior DG-001/DG-003 target omits the documented session-client and cached-startup behavior.'
  },
  {
    slug: 'columns.html', ids: ['DG-078'],
    flow: 'Database Explorer table/column New, Modify and Drop open schema object dialogs with generated SQL preview.',
    finding: 'Prior target DG-068 concerns result-grid column layout; this article concerns database schema columns.'
  },
  {
    slug: 'explore-data-in-data-editor.html', ids: ['DG-060', 'DG-061', 'DG-066', 'DG-067', 'DG-076'],
    flow: 'Data editor filters loaded or server rows, sorts headers, follows foreign keys, opens cells and visualizes rows.',
    finding: 'This tutorial spans several existing grid rows, including DG-060 sorting and DG-066 related records omitted by the prior target.'
  },
  {
    slug: 'import-from-excel-files.html', ids: ['DG-072', 'DG-GAP-PROJECT-FILES-001'],
    flow: 'Explorer Import Data from File(s), or drag an attached XLSX from Files; Import dialog maps target table and source columns before OK.',
    finding: 'DG-072 covers the import operation; the Files drag entry belongs to the existing project-files gap.'
  },
  {
    slug: 'output-and-results.html', ids: ['DG-052', 'DG-054', 'DG-058'],
    flow: 'Database Output settings choose timestamps, result location, automatic opening and focus after query execution.',
    finding: 'The prior target is consistent; this link records distinct output, result-tab and in-editor settings.'
  },
  {
    slug: 'code-editor.html', ids: ['DG-040', 'DG-044'],
    flow: 'SQL editor context actions include Reformat Code and Execute; selecting INSERT text exposes Edit as Table.',
    finding: 'The prior DG-027/DG-034/DG-040 target overlooks the selected-INSERT table editor flow.',
    newCandidates: ['DG-REQ-CAND-106-INSERT-AS-TABLE']
  },
  {
    slug: 'query-consoles.html', ids: ['DG-044', 'DG-046', 'DG-047', 'DG-GAP-PROJECT-FILES-001'],
    flow: 'Database Explorer creates a console; Files lists it under Scratches and Consoles; the console runs on a data-source session.',
    finding: 'Existing execution/session rows cover behavior, and the project-files gap covers console file management.'
  },
  {
    slug: 'update-data-in-data-editor.html', ids: ['DG-064'],
    flow: 'Copy selected cells or external CSV text, select destination cells and paste into the data editor grid.',
    finding: 'The article only documents multi-cell paste, not the general cell submit or DML preview in prior DG-062/DG-063 targets.'
  },
  {
    slug: 'query-files.html', ids: ['DG-032', 'DG-044', 'DG-GAP-PROJECT-FILES-001'],
    flow: 'Explorer creates and attaches a query file; Files or Explorer opens, renames and deletes it; its SQL runs against the attached source.',
    finding: 'The existing project-files gap covers file lifecycle, while DG-032/DG-044 cover source resolution and execution.'
  },
  {
    slug: 'pre-introspected-objects-from-system-catalogs.html', ids: ['DG-021'],
    flow: 'Data source Options toggles pre-introspected system objects; schema selection can override each catalog.',
    finding: 'Existing DG-021 is the exact functional row.'
  },
  {
    slug: 'rename-dialog-for-a-table-or-column.html', ids: ['DG-037'],
    flow: 'Rename dialog selects loaded-source, text, comment/string and scope searches, previews DDL and refactors.',
    finding: 'Existing DG-037 covers semantic table and column rename; these controls belong in its acceptance.'
  },
  {
    slug: 'schemas.html', ids: ['DG-017', 'DG-019'],
    flow: 'Explorer selects shown/introspected schemas, sets console defaults and opens New > Schema with editable SQL preview.',
    finding: 'DG-017/DG-019 cover selection and refresh; New > Schema is a separate schema creation operation.',
    newCandidates: ['DG-REQ-CAND-106-CREATE-SCHEMA']
  },
  {
    slug: 'update-source-code-of-database-objects.html', ids: ['DG-081', 'DG-083'],
    flow: 'Load view/routine source, edit its DDL, inspect Object Migration preview and submit the reviewed change.',
    finding: 'DG-081 covers source deploy and DG-083 covers reviewed migration SQL.'
  },
  {
    slug: 'add-items-to-project.html', ids: ['DG-GAP-PROJECT-FILES-001'],
    flow: 'Files New creates directory/file, or imports OS files and folders by drag or paste; unfamiliar extension opens file-type association.',
    finding: 'All entry and result checkpoints refine the existing project-files gap rather than a second baseline row.'
  },
  {
    slug: 'clone-gitlab-project.html', ids: ['DG-GAP-VCS-FULL-001'],
    flow: 'With GitLab plugin, Clone Repository accepts URL or account list, destination and shallow depth; sharing uses a separate GitLab dialog.',
    finding: 'The existing full-VCS gap includes this plugin-conditioned GitLab project flow.'
  },
  {
    slug: 'comparing-file-versions.html', ids: ['DG-088'],
    flow: 'Commit/Files context opens a diff against repository, revision or branch; local pane can be edited and F4 returns to source.',
    finding: 'DG-088 covers Git diff; the official body supplies the missing entry and focus checkpoints.'
  },
  {
    slug: 'settings-tools-database-explorer.html', ids: ['DG-014', 'DG-022'],
    flow: 'Explorer settings retain speed-search filtering and apply data-source color to tree, tabs, editor background and toolbar.',
    finding: 'Prior DG-017/DG-019 target concerns introspection; this settings page primarily refines DG-014 color and DG-022 search.'
  },
  {
    slug: 'settings-tools-database-data-views.html', ids: ['DG-059', 'DG-061', 'DG-065', 'DG-067'],
    flow: 'Data Editor settings control page/prefetch, local filter, typed value rendering and transposed table view.',
    finding: 'Existing grid rows cover these controls; prior DG-068 column layout is not the primary setting in this article.'
  }
];

const newCandidates = [
  {
    id: 'DG-REQ-CAND-106-CONNECTION-TIMEZONE', sourceSlug: 'configuring-database-connections.html',
    entry: 'Data Sources and Drivers > selected source > Options > Time zone',
    input: 'Choose a time zone and Apply or OK.',
    result: 'The chosen time zone is configured for the connection.',
    boundary: 'DG-013 enumerates startup SQL, keep-alive and idle timeout, but does not state a connection time-zone control.'
  },
  {
    id: 'DG-REQ-CAND-106-INSERT-AS-TABLE', sourceSlug: 'code-editor.html',
    entry: 'SQL editor > select INSERT statements > context menu > Edit as Table',
    input: 'Edit values in the opened table representation and press Enter.',
    result: 'Selected INSERT content is confirmed through the table editor.',
    boundary: 'DG-062/DG-064 operate on database data grids; this action edits selected SQL text as a table.'
  },
  {
    id: 'DG-REQ-CAND-106-CREATE-SCHEMA', sourceSlug: 'schemas.html',
    entry: 'Database Explorer > data source/database/schema context > New > Schema',
    input: 'Enter schema name, inspect or edit generated SQL preview, then OK.',
    result: 'A new database schema is created.',
    boundary: 'DG-078 specifies table creation/alteration and P0-SCREEN-019 starts at New > Table, not New > Schema.'
  }
];

const topics = new Map(overlay.topics.map(topic => [topic.slug, topic]));
const validIds = new Set([
  ...requirements.rows.filter(row => row.product === 'DataGrip').map(row => row.id),
  ...inventory.gaps.map(gap => gap.id)
]);
const screenedSlugs = new Set(screenCandidates.candidates.map(row => new URL(row.officialUrl).pathname.split('/').at(-1)));
const extraSlugs = new Set(additionalScreenFlows.rows.map(row => new URL(row.url).pathname.split('/').at(-1)));
const selectedSlugs = new Set();
for (const item of selections) {
  if (selectedSlugs.has(item.slug)) throw Error(`Duplicate selected topic: ${item.slug}`);
  selectedSlugs.add(item.slug);
  const topic = topics.get(item.slug);
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length || screenedSlugs.has(item.slug) || extraSlugs.has(item.slug)) {
    throw Error(`Selected topic is not an unlinked non-screen topic: ${item.slug}`);
  }
  if (!item.ids.length || item.ids.some(id => !validIds.has(id))) throw Error(`Unknown requirement link: ${item.slug}`);
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error(`No recorded article hash: ${item.slug}`);
}
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !selectedSlugs.has(candidate.sourceSlug)) {
    throw Error(`Duplicate or detached candidate: ${candidate.id}`);
  }
  candidateIds.add(candidate.id);
}
for (const item of selections) for (const id of item.newCandidates ?? [])
  if (!candidateIds.has(id)) throw Error(`Missing candidate definition: ${id}`);
if (newCandidates.some(candidate => !selections.some(item => item.newCandidates?.includes(candidate.id)))) {
  throw Error('Unreferenced candidate definition.');
}

const rows = selections.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug: item.slug, url: topic.url, title: topic.title,
    priorWorkGroup: topic.category.workGroup, priorTriageTarget: topic.triageTarget,
    recordedOfficialHtmlSha256: topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds: item.ids, newCandidateIds: item.newCandidates ?? [],
    documentedFlow: item.flow, reviewFinding: item.finding,
    originalInstalledObserved: false, rocketbrainInstalledObserved: false,
    rocketbrainSourceReassessed: false
  };
});
const output = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'DataGrip 2026.3',
  baseOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
  sourceMethod: 'A bounded second pass over 20 selected official help topics with no exact requirement URL. The recorded HTML hashes are from the earlier census; page flows were reopened for this pass. This does not certify original or Rocketbrain installed behavior.',
  counts: {
    previouslyUnlinkedOfficialTopics: overlay.counts.topicsWithoutDirectRequirementLink,
    selectedTopics: rows.length, existingRequirementOrGapLinksProposed: rows.reduce((sum, row) => sum + row.proposedRequirementIds.length, 0),
    newRequirementCandidates: newCandidates.length, originalInstalledObserved: 0, rocketbrainInstalledObserved: 0
  },
  rows, newCandidates
};

const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안', '',
  '2026-12-05. 공식 문서 557개 중 기존 요구사항 URL이 직접 연결되지 않은 474개에서 기능적으로 중요한 20개를 골라 본문 흐름을 다시 대조했다. 아래 연결은 **요구사항 제안**이며 기존 216행 기능표를 수정하거나 원본·Rocketbrain 설치본 동등성을 판정하지 않는다.', '',
  `기존 행·갭 그룹 연결 제안 **${output.counts.existingRequirementOrGapLinksProposed}건**, 별도 기능 요구사항 후보 **${newCandidates.length}건**이다. 원본·설치본 입력 관찰은 **0/20**이다.`, '',
  '| 공식 주제 | 제안 연결 | 검토 결과 |', '| --- | --- | --- |',
  ...rows.map(row => `| [${row.title.replace(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${row.url}) | ${row.proposedRequirementIds.join(', ')}${row.newCandidateIds.length ? '; ' + row.newCandidateIds.join(', ') : ''} | ${row.reviewFinding} |`),
  '', '## 별도 기능 요구사항 후보', '',
  '| 후보 | 진입·입력·결과 | 기존 행과의 경계 |', '| --- | --- | --- |',
  ...newCandidates.map(row => `| ${row.id} | ${row.entry}; ${row.input} ${row.result} | ${row.boundary} |`),
  '', '기존 원장의 `columns.html → DG-068` 연결은 데이터 그리드 열 배치와 스키마 열 편집을 혼동한다. `update-data-in-data-editor.html` 본문은 다중 셀 붙여넣기에 한정되므로 DG-064로 좁혔다. `settings-tools-database-explorer.html`은 데이터 소스 색과 속도 검색 필터를 설명한다. 이 정정은 설치본 검증 없이 공식 문서 본문과 기존 요구사항 문구를 비교한 결과다.', '',
  '재생성: `node scripts/build-datagrip-requirement-links-106.mjs --check`. 현재 공식 문서와 설치본을 같은 입력으로 대조하는 작업은 별도 관문이다.', ''
].join('\n');

const jsonPath = path.join(root, 'docs/datagrip-requirement-link-proposals-106.json');
const mdPath = path.join(root, 'docs/datagrip-requirement-link-proposals-106.md');
const json = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath, 'utf8') !== json || fs.readFileSync(mdPath, 'utf8') !== md) {
    throw Error('DataGrip requirement-link proposal output differs from the deterministic source.');
  }
} else {
  fs.writeFileSync(jsonPath, json);
  fs.writeFileSync(mdPath, md);
}
console.log(JSON.stringify(output.counts));
