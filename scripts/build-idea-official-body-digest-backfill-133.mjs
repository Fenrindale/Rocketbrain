import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const readJson = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const canonicalUrl = url => url.replace(/\.html\.md$/u, '.html');
const hasDigest = entry => /^[a-f0-9]{64}$/u.test(entry.markdownBodySha256 ?? entry.bodySha256 ?? '');
const compareUrl = (left, right) => left.localeCompare(right, 'en');

const finalReview = await readJson('docs/idea-official-body-review-addendum-131.json');
const census = await readJson('docs/idea-official-topic-census-20261205.json');
const reviewFiles = [...finalReview.priorReviews, 'docs/idea-official-body-review-addendum-131.json'];
const canonicalTopics = new Map(census.topics.map(topic => [canonicalUrl(topic.url), topic]));
const recorded = new Map();

for (const file of reviewFiles) {
  const review = await readJson(file);
  for (const [index, entry] of (review.entries ?? review.topics ?? []).entries()) {
    const url = canonicalUrl(entry.officialUrl);
    if (!canonicalTopics.has(url)) throw new Error(`Recorded URL outside official census: ${url}`);
    const current = recorded.get(url) ?? { sourceRecords: [], digestRecorded: false };
    current.sourceRecords.push({ file, oneBasedEntry: index + 1 });
    current.digestRecorded ||= hasDigest(entry);
    recorded.set(url, current);
  }
}

if (recorded.size !== 1275 || recorded.size !== canonicalTopics.size) {
  throw new Error(`Review/census mismatch: ${recorded.size}/${canonicalTopics.size}`);
}
const missing = [...recorded].filter(([, value]) => !value.digestRecorded)
  .sort(([left], [right]) => compareUrl(left, right));
const existingDigestTopics = recorded.size - missing.length;
const duplicateSourceUrls = [...recorded.values()].filter(value => value.sourceRecords.length > 1).length;
const sourceReviewRecordCount = missing.reduce((count, [, value]) => count + value.sourceRecords.length, 0);
if (missing.length !== 25 || existingDigestTopics !== 1250 || duplicateSourceUrls !== 4 || sourceReviewRecordCount !== 29) {
  throw new Error(`Unexpected initial evidence gap: ${JSON.stringify({ missing: missing.length, existingDigestTopics, duplicateSourceUrls, sourceReviewRecordCount })}`);
}

const entries = [];
for (let index = 0; index < missing.length; index += 5) {
  const batch = await Promise.all(missing.slice(index, index + 5).map(async ([url, record]) => {
    const topic = canonicalTopics.get(url);
    const markdownUrl = `${url}.md`;
    const response = await fetch(markdownUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${markdownUrl}`);
    const body = Buffer.from(await response.arrayBuffer());
    const firstLine = body.toString('utf8').split(/\r?\n/u, 1)[0];
    if (!firstLine.startsWith('# ')) throw new Error(`No Markdown H1 at ${markdownUrl}`);
    if (firstLine.slice(2).replace(/\s+/gu, ' ').trim() !== topic.officialTitle.replace(/\s+/gu, ' ').trim()) {
      throw new Error(`Official topic title/body mismatch: ${markdownUrl}`);
    }
    return {
      slug: topic.slug,
      officialTitle: topic.officialTitle,
      officialUrl: url,
      markdownUrl,
      markdownBodySha256: createHash('sha256').update(body).digest('hex'),
      markdownBodyBytes: body.length,
      markdownH1: firstLine.slice(2),
      sourceRecords: record.sourceRecords,
      historicalSummariesModified: false,
      originalInstalledUiObserved: false,
      rocketbrainInstalledUiObserved: false,
      sameInputParityVerified: false
    };
  }));
  entries.push(...batch);
}

const counts = {
  officialTopics: canonicalTopics.size,
  reviewedUniqueTopicsBefore: recorded.size,
  existingDigestTopics,
  backfilledDigestTopics: entries.length,
  digestTopicsAfterBackfill: existingDigestTopics + entries.length,
  initialSourceReviewRecords: sourceReviewRecordCount,
  duplicateInitialUrls: duplicateSourceUrls,
  originalInstalledUiObservedThisPass: 0,
  rocketbrainInstalledUiObservedThisPass: 0
};
const document = {
  schemaVersion: 1,
  asOf: '2026-12-06',
  product: 'IntelliJ IDEA',
  referenceVersion: '2026.3',
  purpose: 'Add current official Markdown body digests to 25 previously reviewed topics whose initial HTML review records had no digest or byte count.',
  sourceCensus: 'docs/idea-official-topic-census-20261205.json',
  existingReviewScope: reviewFiles,
  evidenceBoundary: 'Current official Markdown body digest only. Historical HTML summaries and source records are unchanged; neither installed app was operated.',
  counts,
  entries
};
const markdown = [
  '# IntelliJ 초기 본문 해시 보완', '',
  `2026-12-06. 기존 공식 주제 본문 검토 기록은 **${counts.reviewedUniqueTopicsBefore}/${counts.officialTopics}**개 URL을 포괄한다. 그중 해시와 크기 기록이 없던 **${counts.backfilledDigestTopics}개**의 현재 2026.3 공식 Markdown 본문을 다시 받아 [JSON](idea-official-body-digest-backfill-133.json)에 바이트 수와 SHA-256을 남겼다. 이 보완 원장을 합치면 본문 해시가 있는 고유 주제는 **${counts.digestTopicsAfterBackfill}/${counts.officialTopics}**개다.`, '',
  `초기 출처는 104 검토와 20261205 검토의 ${counts.initialSourceReviewRecords}행이며, 두 기록 사이의 중복 URL ${counts.duplicateInitialUrls}개는 한 번씩만 계산했다. 기존 요약·URL·요구사항 매핑은 수정하지 않았다.`, '',
  '| 공식 주제 | 원본 검토 기록 | SHA-256 | 바이트 |', '| --- | --- | --- | ---: |',
  ...entries.map(entry => `| [${entry.officialTitle.replace(/\|/gu, '\\|')}](${entry.officialUrl}) | ${entry.sourceRecords.map(source => source.file.replace('docs/', '')).join(', ')} | \`${entry.markdownBodySha256}\` | ${entry.markdownBodyBytes} |`), '',
  '이 해시는 **현재 공식 Markdown 응답**의 증거다. 초기 검토 당시 HTML의 정확한 바이트를 소급 증명하지 않는다. 원본 IntelliJ와 Rocketbrain 설치본의 화면·입력은 관찰하지 않았으며 동작 일치를 판정하지 않는다.', '',
  '`node scripts/build-idea-official-body-digest-backfill-133.mjs --check`는 공식 Markdown을 다시 받아 선정 범위와 바이트·해시를 재검증한다. `--write`는 별도 JSON·MD 산출물을 갱신한다.', ''
].join('\n');

const outputs = [
  [new URL('docs/idea-official-body-digest-backfill-133.json', root), JSON.stringify(document, null, 2) + '\n'],
  [new URL('docs/idea-official-body-digest-backfill-133.md', root), markdown]
];
const write = process.argv.includes('--write');
for (const [path, text] of outputs) {
  if (write) await writeFile(path, text);
  else if ((await readFile(path, 'utf8')) !== text) throw new Error(`Generated output differs: ${path.pathname}`);
}
console.log(JSON.stringify({ counts, written: write, currentMarkdownVerified: true }));
