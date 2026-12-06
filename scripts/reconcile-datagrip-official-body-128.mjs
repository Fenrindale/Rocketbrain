#!/usr/bin/env node
// Public DataGrip 2026.3 HTML only. Reconciles the final 25 independent-flow topics
// against the full canonical workflow-group ledger, not the 216 baseline rows.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'docs/datagrip-official-body-reconciliation-128.json');
const markdownPath = path.join(root, 'docs/datagrip-official-body-reconciliation-128.md');
const officialBase = 'https://www.jetbrains.com/help/datagrip/2026.3/';
const readJson = name => readFile(path.join(root, name), 'utf8').then(JSON.parse);
const [overlay, workflowLedger, prior126, prior127] = await Promise.all([
  readJson('docs/datagrip-official-topic-overlay-20261205.json'),
  readJson('docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json'),
  readJson('docs/datagrip-official-body-addendum-126.json'),
  readJson('docs/datagrip-official-body-addendum-127.json'),
]);
const previous = new Set([...prior126.rows, ...prior127.rows].map(row => row.slug));
const independent = overlay.topics.filter(topic => topic.category.verdict === 'new-independent-flow'
  && topic.directRequirementIds.length === 0);
const selected = independent.filter(topic => !previous.has(topic.slug));
const byId = new Map(workflowLedger.items.map(item => [item.id, item]));
if (independent.length !== 75 || previous.size !== 50 || selected.length !== 25
  || new Set(selected.map(topic => topic.slug)).size !== 25) {
  throw new Error('Frozen 75-topic independent-flow partition changed');
}
const deltaFacts = [
  {
    id: 'DG-NEW-CLI-DATA-SOURCE',
    slugs: ['cli-commands-manage.html'],
    documentedBranch: 'manage processes JSON actions in order and returns a separate result or error entry per action; modify requires exactly one match and input/output schemas are queryable.',
    acceptanceRefinement: 'Check action ordering, partial failures, zero/multiple-match errors, schema commands, and persistent results of each supported driver-artifact action.',
  },
  {
    id: 'DG-NEW-CLI-INSPECTION',
    slugs: ['command-line-code-inspector.html'],
    documentedBranch: 'inspect cannot run alongside another IDE instance; background launch trusts the project by default; its XML/JSON/plain report can be opened through Analyze Code > View Offline Inspection Results.',
    acceptanceRefinement: 'Check existing-instance failure, trust boundary, report formats, and the separate offline Problems import popup.',
  },
  {
    id: 'DG-NEW-CLI-FILE-TOOLS',
    slugs: ['command-line-formatter.html', 'command-line-merge-tool.html'],
    documentedBranch: 'format dry-run leaves files unchanged and exits nonzero on differences, uses EditorConfig over scheme on overlap, and cannot run beside another instance; merge can omit base and use current output content.',
    acceptanceRefinement: 'Check formatter exit/file state for dry-run and running-instance cases, settings precedence, and two-way merge base selection.',
  },
  {
    id: 'DG-NEW-PLUGIN-MANAGEMENT',
    slugs: ['custom-plugin-repositories.html', 'install-plugins-from-the-command-line.html'],
    documentedBranch: 'Repository Check Now attempts a connection; installPlugins places plugin files before app launch, which can suppress the first-launch prior-settings import suggestion.',
    acceptanceRefinement: 'Check URL validation and first-launch settings-import result after CLI plugin installation; keep install and activation/restart distinct.',
  },
  {
    id: 'DG-CAND-HELP-DIAGNOSTICS',
    slugs: [
      'performance-issues-high-cpu-usage.html',
      'performance-issues-high-memory-consumption.html',
      'performance-issues-slow-project-analysis.html',
      'performance-issues-slow-startup.html',
    ],
    documentedBranch: 'Diagnostic Tools has CPU start/stop, memory snapshot, indexing profile and slow-startup profile flows; memory settings Save and Restart changes heap limit.',
    acceptanceRefinement: 'Observe each menu position, plugin dependency, prompt, restart, snapshot notification/path and output artifact separately.',
  },
  {
    id: 'DG-NEW-GENERAL-CLI',
    slugs: ['opening-files-from-command-line.html', 'working-with-the-ide-features-from-command-line.html'],
    documentedBranch: '--wait returns after a file closes; dontReopenProjects and disableNonBundledPlugins change only that startup; opening an unfamiliar directory creates .idea metadata.',
    acceptanceRefinement: 'Check wait completion, temporary startup modes and file/known-project/new-directory routing with resulting filesystem state.',
  },
  {
    id: 'DG-CAND-XSLT-RUN',
    slugs: ['run-debug-configuration-xslt.html', 'xslt-run-configurations.html'],
    documentedBranch: 'File output overwrites an existing file without confirmation; empty parameter values are not passed; the default result location is an extra XSLT Output tab.',
    acceptanceRefinement: 'Check overwrite and unset-parameter outcomes, default extra-tab location, and failure for missing input files.',
  },
  {
    id: 'DG-CAND-YAML-EDITOR',
    slugs: ['yaml.html'],
    documentedBranch: 'Pasting a dotted key can expand it to nested YAML keys, and Enter/backspace/paired character handling depends on structural caret context.',
    acceptanceRefinement: 'Check exact caret-context transitions and Smart Keys toggle, including dotted-key paste, instead of treating all YAML typing as one pass.',
  },
];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const articleCharacters = html => {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  if (!article) throw new Error('Official HTML has no article element');
  return article.replace(/<(?:script|style|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|svg)>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
};
async function fetchMeta(topic) {
  const response = await fetch(topic.url, { headers: { 'user-agent': 'Rocketbrain clean-room workflow reconciliation/128' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(topic.url + ': ' + response.status + ' ' + response.headers.get('content-type'));
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return { slug: topic.slug, url: topic.url, bytes: bytes.length,
    sha256: sha256(bytes), articleTextCharacters: articleCharacters(bytes.toString('utf8')) };
}
async function limitedMap(items, limit, fn) {
  const result = Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; result[i] = await fn(items[i]); }
  }));
  return result;
}
function urls(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(urls);
  if (value && typeof value === 'object') return Object.values(value).flatMap(urls);
  return [];
}
function build(metadata) {
  const rows = metadata.map((meta, index) => {
    const topic = selected[index];
    const canonical = byId.get(topic.triageTarget);
    if (!canonical || topic.url !== officialBase + topic.slug
      || !urls(canonical.provenance.officialUrls).includes(topic.url)
      || meta.slug !== topic.slug || meta.url !== topic.url
      || !Number.isSafeInteger(meta.bytes) || meta.bytes <= 0
      || !/^[a-f0-9]{64}$/.test(meta.sha256)
      || !Number.isSafeInteger(meta.articleTextCharacters)) {
      throw new Error(topic.slug + ': canonical ID/URL or body evidence mismatch');
    }
    return {
      slug: topic.slug,
      title: topic.title.replace(/ \| DataGrip Documentation$/, ''),
      officialUrl: topic.url,
      officialHtmlBytes: meta.bytes,
      officialHtmlSha256: meta.sha256,
      articleTextCharacters: meta.articleTextCharacters,
      matchesPriorBodySha256: meta.sha256 === topic.priorBodyReview.officialHtmlSha256,
      canonicalWorkflowId: canonical.id,
      exactOfficialUrlAlreadyCanonical: true,
      originalInstalledInteraction: 'not-observed',
      rocketbrainInstalledInteraction: 'not-observed',
      pairedAcceptance: 'not-accepted',
    };
  });
  const refinements = deltaFacts.map(fact => {
    const canonical = byId.get(fact.id);
    const topics = fact.slugs.map(slug => {
      const row = rows.find(item => item.slug === slug);
      if (!row || row.canonicalWorkflowId !== fact.id) throw new Error('Refinement source mismatch: ' + slug);
      return row.officialUrl;
    });
    return {
      canonicalWorkflowId: fact.id,
      officialUrls: topics,
      existingAcceptance: canonical.acceptance,
      documentedBranch: fact.documentedBranch,
      proposedAcceptanceRefinement: fact.acceptanceRefinement,
      sourceImplementationAudit: 'not-performed',
      installedComparison: 'not-observed',
      status: 'refinement candidate within existing canonical workflow; not a new contract',
    };
  });
  return {
    schemaVersion: 1,
    asOf: '2026-12-06',
    product: 'DataGrip 2026.3',
    scope: 'Final 25 previously body-reviewed independent-flow articles, reconciled against the full canonical workflow-group ledger.',
    sources: {
      officialTopicOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
      fullCanonicalWorkflowGroups: 'docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json',
      earlierBodyAddenda: ['docs/datagrip-official-body-addendum-126.json', 'docs/datagrip-official-body-addendum-127.json'],
    },
    counts: {
      selected: rows.length,
      exactCanonicalWorkflowIdAndUrlMatches: rows.filter(row => row.exactOfficialUrlAlreadyCanonical).length,
      officialHashMatchesPriorRecordedBody: rows.filter(row => row.matchesPriorBodySha256).length,
      newCanonicalWorkflowContracts: 0,
      newCanonicalOfficialUrls: 0,
      existingWorkflowAcceptanceRefinementCandidates: refinements.length,
      originalInstalledInteractions: 0,
      rocketbrainInstalledInteractions: 0,
      pairedAccepted: 0,
    },
    interpretation: 'All 25 exact official URLs and workflow IDs were already canonical. This review adds body digests and bounded acceptance refinement candidates only.',
    rows,
    refinements,
  };
}
function renderMarkdown(model) {
  const lines = [
    '# DataGrip 공식 본문 대조 128', '',
    '공식 DataGrip 2026.3 문서의 잔여 독립 흐름 25개를 전체 workflow-group 원장과 다시 대조했다. **25개 모두 정확한 URL과 ID가 이미 정식 원장에 있었다.** 신규 계약 0개, 신규 공식 URL 0개다. 본문 해시와 크기는 [JSON](datagrip-official-body-reconciliation-128.json)에 있다.', '',
    '아래 8개는 새 기능 수가 아니라 기존 계약의 수락 조건을 더 구체적으로 관찰하기 위한 후보이다. 원본과 Rocketbrain 설치본의 동일 입력 관찰은 0건이다.', '',
    '| 기존 계약 | 공식 문서 | 추가 관찰 분기 |',
    '| --- | --- | --- |',
  ];
  for (const row of model.refinements) {
    const links = row.officialUrls.map(url => '[' + url.split('/').at(-1) + '](' + url + ')').join(', ');
    lines.push('| ' + row.canonicalWorkflowId + ' | ' + links + ' | '
      + row.proposedAcceptanceRefinement.replaceAll('|', '\\|') + ' |');
  }
  lines.push('', '## 재대조 결과', '',
    '| 결과 | 수 |', '| --- | ---: |',
    '| 정식 원장 ID·정확 URL 일치 | 25/25 |',
    '| 기존 본문 해시와 일치 | ' + model.counts.officialHashMatchesPriorRecordedBody + '/25 |',
    '| 신규 요구사항 계약/URL | 0/0 |',
    '| 원본·설치본 동일 입력 수락 | 0 |', '',
    '문서 본문 재검토는 소스 구현이나 설치본 동등성 증거가 아니다. 잠금 해제 완료 안내 후 Craft Anything CLI로 같은 입력의 메뉴·팝업·취소·오류·성공을 제품별로 확인한다.', '');
  return lines.join('\n');
}
const mode = process.argv[2];
if (mode === '--write') {
  const model = build(await limitedMap(selected, 4, fetchMeta));
  await writeFile(jsonPath, JSON.stringify(model, null, 2) + '\n');
  await writeFile(markdownPath, renderMarkdown(model));
  process.stdout.write(JSON.stringify(model.counts) + '\n');
} else if (mode === '--check' || mode === '--verify-live') {
  const storedText = await readFile(jsonPath, 'utf8');
  const stored = JSON.parse(storedText);
  const meta = stored.rows.map(row => ({
    slug: row.slug, url: row.officialUrl, bytes: row.officialHtmlBytes,
    sha256: row.officialHtmlSha256, articleTextCharacters: row.articleTextCharacters,
  }));
  const rebuilt = build(meta);
  if (storedText !== JSON.stringify(rebuilt, null, 2) + '\n'
    || await readFile(markdownPath, 'utf8') !== renderMarkdown(rebuilt)) {
    throw new Error('Stored reconciliation differs from canonical mapping');
  }
  if (mode === '--verify-live') {
    const live = await limitedMap(selected, 4, fetchMeta);
    for (let i = 0; i < live.length; i++) {
      if (live[i].sha256 !== meta[i].sha256 || live[i].bytes !== meta[i].bytes
        || live[i].articleTextCharacters !== meta[i].articleTextCharacters) {
        throw new Error(selected[i].slug + ': official HTML changed since recorded review');
      }
    }
  }
  process.stdout.write(mode + ' passed: ' + rebuilt.rows.length + ' canonical-linked topics\n');
} else {
  throw new Error('Use --write, --check or --verify-live');
}
