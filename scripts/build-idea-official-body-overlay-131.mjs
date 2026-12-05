import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "using-subversion-integration",
    "group": "vcs-index",
    "ids": [
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-131-001",
      "title": "Subversion version-control integration"
    },
    "entry": "Open Subversion integration help landing page.",
    "interaction": "Follow linked Subversion repository and change-management procedures.",
    "result": "The short landing page itself has no distinct UI result.",
    "next": "Inspect actual SVN workflow before linking it to Rocketbrain implementation.",
    "bytes": 675,
    "sha": "d6b09884a55c9f9acdd6ab725b36f72f79751a00e3925515a73a64e25e8c8a5c"
  },
  {
    "slug": "using-the-flow-type-checker",
    "group": "javascript-analysis",
    "ids": [
      "IDEA-038",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-131-002",
      "title": "Flow language-server type checking and context assistance"
    },
    "entry": "Settings > Languages & Frameworks > JavaScript > Flow.",
    "interaction": "Set Flow executable and two server-assist toggles, add .flowconfig or // @flow via completion/intention, then open Problems.",
    "result": "Flow errors appear in file/project panes and assist navigation/completion.",
    "next": "Compare settings controls, config tooltip, Problems panes and fix result.",
    "bytes": 6561,
    "sha": "8f8e09459d710164f235df623dbcbb0bc3ea02ba304991560696687fb4e0d5af"
  },
  {
    "slug": "using-webpack",
    "group": "javascript-build",
    "ids": [
      "IDEA-071",
      "IDEA-106"
    ],
    "entry": "Settings > Languages & Frameworks > JavaScript > Webpack.",
    "interaction": "Choose automatic per-module config detection or manual config path, edit webpack config and navigate import alias.",
    "result": "Alias/module resolution, completion and Quick Documentation use selected webpack config.",
    "next": "Compare auto/manual picker, file names, alias Ctrl+click, completion and docs.",
    "bytes": 8246,
    "sha": "1e934b5812f48b431bfa0f36282b218a7f3036be8623b7fa3020b19686304532"
  },
  {
    "slug": "v8-cpu-and-memory-profiling",
    "group": "profiling",
    "ids": [
      "IDEA-087",
      "IDEA-106"
    ],
    "candidate": {
      "id": "IDEA-CAND-131-003",
      "title": "V8 CPU and heap profiler interactive analysis"
    },
    "entry": "Run > Edit Configurations > Node.js > V8 profiling or Profiler tool window.",
    "interaction": "Enable CPU or heap profiling, capture, switch call trees/flame chart/snapshots, jump to source, save/compare/export.",
    "result": "Profiler tabs display CPU hotspots and object retention with source links.",
    "next": "Compare configuration toggles, collection controls, tree/flame/snapshot tabs and export.",
    "bytes": 22982,
    "sha": "8e55931129242418e528685936880eaa0d16abe1833c19cef79b4b5356566177"
  },
  {
    "slug": "vaadin",
    "group": "linked-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Vaadin help landing page or Settings > Plugins.",
    "interaction": "Follow the linked concrete integration procedure.",
    "result": "The index itself describes no distinct in-product operation.",
    "next": "Inspect linked workflow before claiming installed parity.",
    "bytes": 675,
    "sha": "f81fa28895a612862245ac3f28b1a7f5af780b604c97eb6aad0e704c81352b56"
  },
  {
    "slug": "vagrant-support",
    "group": "linked-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Vagrant help landing page or Settings > Plugins.",
    "interaction": "Follow the linked concrete integration procedure.",
    "result": "The index itself describes no distinct in-product operation.",
    "next": "Inspect linked workflow before claiming installed parity.",
    "bytes": 997,
    "sha": "97563c255e6f4ee754bba43f0eebe461ebe3810ff127f10849fa28b5e528f1ea"
  },
  {
    "slug": "working-with-clouds",
    "group": "linked-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Cloud Foundry help landing page or Settings > Plugins.",
    "interaction": "Follow the linked concrete integration procedure.",
    "result": "The index itself describes no distinct in-product operation.",
    "next": "Inspect linked workflow before claiming installed parity.",
    "bytes": 643,
    "sha": "e6e0d0b3be9410c847c1718546b3490d1e3030b3e5d04265f25946af29ecebc5"
  },
  {
    "slug": "workspaces",
    "group": "multi-project",
    "ids": [
      "IDEA-001",
      "IDEA-071",
      "IDEA-090",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-131-004",
      "title": "Multi-project workspace create, clone, load and unlink flow"
    },
    "entry": "Install Multi-Project Workspace plugin; Welcome/File > New Project > Workspace.",
    "interaction": "Create empty/attached workspace, add local or cloned project, choose Add to Workspace, checkout subset, unload/load or unlink Maven/Gradle project.",
    "result": "One Project tool window shows multiple repositories/projects and build windows, with workspace file preserving links.",
    "next": "Compare new workspace wizard, project-add dialog, clone subset, tree context actions and build window state.",
    "bytes": 9308,
    "sha": "1a44c4c16abb802ae3a3cd3dfe1b61049cf88f9eb1414a239fa0b35e76b4149a"
  },
  {
    "slug": "yaml",
    "group": "yaml-editor",
    "ids": [
      "IDEA-010",
      "IDEA-015",
      "IDEA-016",
      "IDEA-024",
      "IDEA-037",
      "IDEA-038"
    ],
    "candidate": {
      "id": "IDEA-CAND-131-005",
      "title": "YAML schema switcher, property fill and anchor navigation"
    },
    "entry": "Open YAML editor; status-bar schema switcher; Structure tool window.",
    "interaction": "Choose inferred/local/remote schema, fill required/all properties through intention, navigate/rename anchor, toggle Aliased sub-trees and copy key path.",
    "result": "Editor offers schema-aware completion/errors and Structure tree follows option; references update on rename.",
    "next": "Compare schema popup/mapping page, intentions, Ctrl+click anchor, Structure View Options and Copy Reference.",
    "bytes": 15963,
    "sha": "759947679fc3bff71212b12f04353e1306da6989322bd616edd0bcc7b8c95b21"
  },
  {
    "slug": "yeoman",
    "group": "linked-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open the Yeoman help landing page or Settings > Plugins.",
    "interaction": "Follow the linked concrete integration procedure.",
    "result": "The index itself describes no distinct in-product operation.",
    "next": "Inspect linked workflow before claiming installed parity.",
    "bytes": 772,
    "sha": "fb7ed8a3fb01369478d1fc4188f495123f5aff13696c5d7daaf598dc632244cc"
  }
];

const args = new Set(process.argv.slice(2));
if ([...args].some(arg => !['--write', '--check', '--verify-live'].includes(arg)) || (args.has('--write') && args.has('--check'))) {
  throw new Error('Use --write or --check, optionally with --verify-live.');
}
const census = await readJson('idea-official-topic-census-20261205');
const requirements = await readJson('reference-requirements-20261201');
const previousFiles = [
  'idea-ui-reference-body-review-20261202',
  'idea-import-official-body-review-104',
  'idea-official-body-review-addendum-20261205',
  'idea-official-body-review-addendum-105',
  'idea-official-body-review-addendum-106',
  'idea-official-body-review-addendum-107',
  'idea-official-body-review-addendum-108',
  'idea-official-body-review-addendum-109',
  'idea-official-body-review-addendum-110',
  'idea-official-body-review-addendum-111',
  'idea-official-body-review-addendum-112',
  'idea-official-body-review-addendum-113',
  'idea-official-body-review-addendum-114',
  'idea-official-body-review-addendum-115',
  'idea-official-body-review-addendum-116',
  'idea-official-body-review-addendum-117',
  'idea-official-body-review-addendum-118',
  'idea-official-body-review-addendum-119',
  'idea-official-body-review-addendum-120',
  'idea-official-body-review-addendum-121',
  'idea-official-body-review-addendum-122',
  'idea-official-body-review-addendum-123',
  'idea-official-body-review-addendum-124',
  'idea-official-body-review-addendum-125',
  'idea-official-body-review-addendum-126',
  'idea-official-body-review-addendum-127',
  'idea-official-body-review-addendum-128',
  'idea-official-body-review-addendum-129',
  'idea-official-body-review-addendum-130'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1265) throw new Error(`Expected 1265 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 10 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 10 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-131-\d{3}$/u.test(id))) {
  throw new Error('Invalid or duplicate new requirement candidate ID.');
}
const entries = rows.map(row => {
  const topic = bySlug.get(row.slug);
  if (!topic || normalizedUrl(topic.url) !== canonicalUrl(row.slug) || priorUrls.has(topic.url)) {
    throw new Error(`Topic missing from census or already reviewed: ${row.slug}`);
  }
  if (!row.ids.length || row.ids.some(id => !validIds.has(id))) throw new Error(`Unknown requirement ID for ${row.slug}`);
  if (!/^[a-f0-9]{64}$/u.test(row.sha) || !Number.isSafeInteger(row.bytes) || row.bytes <= 0) throw new Error(`Invalid body digest for ${row.slug}`);
  return {
    slug: `${row.slug}.html`, officialTitle: topic.officialTitle, officialUrl: topic.url,
    markdownBodySha256: row.sha, markdownBodyBytes: row.bytes,
    relatedRequirementIds: row.ids, newRequirementCandidate: row.candidate ?? null, workGroup: row.group,
    documented: { entry: row.entry, interaction: row.interaction, result: row.result },
    nextSameInputCheck: row.next,
    originalInstalledUiObserved: false, rocketbrainSourceInspected: false,
    rocketbrainInstalledUiObserved: false, sameInputParityVerified: false
  };
});
if (args.has('--verify-live')) {
  for (let index = 0; index <entries.length; index += 4) {
    await Promise.all(entries.slice(index, index + 4).map(async entry => {
      const response = await fetch(`${entry.officialUrl}.md`);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${entry.officialUrl}.md`);
      const bytes = Buffer.from(await response.arrayBuffer());
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (bytes.length !== entry.markdownBodyBytes || hash !== entry.markdownBodySha256) throw new Error(`Body changed: ${entry.slug}`);
    }));
  }
}
const counts = {
  previousUniqueBodyReviewed: priorUrls.size,
  newUniqueBodyReviewed: entries.length,
  currentUniqueBodyReviewed: priorUrls.size + entries.length,
  officialTopics: census.counts.sitemapTopics,
  topicsWithoutRecordedBodyReview: census.counts.sitemapTopics - priorUrls.size - entries.length,
  originalInstalledUiObserved: 0,
  rocketbrainInstalledUiObserved: 0,
  newRequirementCandidates: candidateIds.length
};
const document = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'IntelliJ IDEA', referenceVersion: '2026.3',
  sourceCensus: 'docs/idea-official-topic-census-20261205.json',
  priorReviews: previousFiles.map(file => `docs/${file}.json`),
  method: 'Read the official 2026.3 Markdown body for user-visible entry, procedure, result and conditions. Exact UTF-8 body byte counts and SHA-256 digests are recorded; summaries paraphrase the source.',
  evidenceBoundary: {
    officialDocumentationBodyReviewed: true, originalInstalledUiObservedThisPass: false,
    rocketbrainSourceInspectedThisPass: false, rocketbrainInstalledUiObservedThisPass: false,
    sameInputParityVerified: false
  }, counts, newRequirementCandidates: entries.filter(entry => entry.newRequirementCandidate).map(entry => ({
    ...entry.newRequirementCandidate, sourceTopic: entry.officialUrl,
    relatedRequirementIds: entry.relatedRequirementIds
  })), entries
};
const markdown = [
  '# IntelliJ 공식 본문 검토 0.131', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-131.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 10개 모두 **0**이다.', '',
  'Workspace·YAML·Flow·V8·Webpack과 잔여 공식 색인 10개의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-131.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-131.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-131.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
