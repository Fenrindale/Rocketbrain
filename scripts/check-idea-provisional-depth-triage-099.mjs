import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'docs/idea-official-provisional-body-review-20261202.json');
const baselinePath = path.join(root, 'docs/reference-requirements-20261201.json');
const outputPath = path.join(root, 'docs/idea-provisional-depth-triage-099.json');
const sourceBytes = fs.readFileSync(sourcePath);
const source = JSON.parse(sourceBytes.toString('utf8'));
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const baselineIds = new Set(baseline.rows.map(row => row.id));
const rows = source.entries.filter(row => row.correctionKind === 'retained-provisional-after-body-screen').sort((a, b) => a.number - b.number);
if (rows.length !== 129 || new Set(rows.map(row => row.number)).size !== 129) throw new Error('The retained provisional source set changed.');

// These are review queues, not completed functions or installed-product results.
const importModelAdjacent = new Set([37, 43, 45, 46, 47, 48, 50, 51, 52, 53]);
const definitionDirect = new Set([1040]);
const navigationInformationAdjacent = new Set([1037, 1042, 1046]);
const debuggerCategory = 'Debug code (all pages)';
const coreDailyCategories = new Set([
  'Build tools (all pages)',
  'Code refactoring (all pages)',
  'Compile and build applications with IntelliJ\u00a0IDEA (all pages)',
  'Debug code (all pages)',
  'Get to know the editor (all pages)',
  'Run code (all pages)',
  'Testing (all pages)',
  'Understand code (all pages)',
  'Write and edit source code (all pages)',
]);
const topPriority = [
  { number: 37, baselineIds: ['IDEA-069'], topic: 'Maven added to an existing Java project; import-adjacent, not the Clone wizard' },
  { number: 46, baselineIds: ['IDEA-070'], topic: 'Gradle JVM choice during project model setup' },
  { number: 47, baselineIds: ['IDEA-070'], topic: 'Gradle project linking, modules and synchronization' },
  { number: 1037, baselineIds: ['IDEA-008'], topic: 'Parameter and quick documentation popups near navigation' },
  { number: 1040, baselineIds: ['IDEA-015'], topic: 'Quick Definition and Ctrl-hover/click; type-definition popup still needs its own UI check' },
  { number: 312, baselineIds: ['IDEA-075'], topic: 'Local and remote JVM process attach' },
  { number: 315, baselineIds: ['IDEA-079'], topic: 'Asynchronous debugging stack display' },
  { number: 322, baselineIds: ['IDEA-075'], topic: 'Debugger session start and result' },
  { number: 610, baselineIds: ['IDEA-053', 'IDEA-055', 'IDEA-065'], topic: 'Spring tool window Bean, MVC and Data panes; separate surface acceptance is needed' },
  { number: 716, baselineIds: ['IDEA-073'], topic: 'Run configuration arguments, VM options and environment fields' },
];

for (const spec of topPriority) {
  const row = rows.find(item => item.number === spec.number);
  if (!row || !spec.baselineIds.every(id => baselineIds.has(id) && row.relatedIds.includes(id))) {
    throw new Error(`Priority mapping requires review: ${spec.number}`);
  }
}
const categoryCounts = [...new Set(rows.map(row => row.category))]
  .map(category => ({ category, count: rows.filter(row => row.category === category).length }))
  .sort((a, b) => b.count - a.count || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
const tagsFor = row => {
  const tags = [];
  if (importModelAdjacent.has(row.number)) tags.push('import-model-adjacent');
  if (definitionDirect.has(row.number)) tags.push('java-definition-direct');
  if (navigationInformationAdjacent.has(row.number)) tags.push('navigation-or-information-adjacent');
  if (row.category === debuggerCategory) tags.push('debugger-category');
  if (coreDailyCategories.has(row.category)) tags.push('core-daily-category');
  if (row.number === 314) tags.push('debugger-view-customization-only');
  return tags;
};
const entries = rows.map(row => {
  if (!row.officialUrl || !/^[a-f0-9]{64}$/.test(row.bodySha256) || row.reviewDepth !== 'official-body-headings-opening-and-condition-passages') {
    throw new Error(`Unstable source evidence for topic ${row.number}`);
  }
  return {
    sourceNumber: row.number,
    category: row.category,
    title: row.title,
    officialUrl: row.officialUrl,
    bodySha256: row.bodySha256,
    provisionalRelatedIds: row.relatedIds,
    triageTags: tagsFor(row),
    procedureReview: 'pending',
    originalInstalledObservation: 'pending',
    rocketbrainInstalledObservation: 'pending',
    pairedAcceptance: 'pending',
  };
});
const countTag = tag => entries.filter(row => row.triageTags.includes(tag)).length;
const result = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  sourceFile: 'docs/idea-official-provisional-body-review-20261202.json',
  sourceSha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'),
  meaning: '129 retained provisional mappings after official headings/opening/condition screening; no full procedure or installed parity conclusion',
  counts: {
    retainedProvisional: entries.length,
    directCloneOpenExistingSourcesTopics: 0,
    importModelAdjacent: countTag('import-model-adjacent'),
    javaDefinitionDirect: countTag('java-definition-direct'),
    navigationOrInformationAdjacent: countTag('navigation-or-information-adjacent'),
    genericViewCustomizationDirect: 0,
    debuggerCategory: countTag('debugger-category'),
    debuggerViewCustomizationOnly: countTag('debugger-view-customization-only'),
    coreDailyCategory: countTag('core-daily-category'),
    originalInstalledObserved: 0,
    pairedAccepted: 0,
  },
  categoryCounts,
  topPriority: topPriority.map(spec => ({ ...spec, officialUrl: rows.find(row => row.number === spec.number).officialUrl })),
  entries,
};
if (result.counts.importModelAdjacent !== 10 || result.counts.javaDefinitionDirect !== 1 ||
    result.counts.navigationOrInformationAdjacent !== 3 || result.counts.debuggerCategory !== 4 ||
    result.counts.debuggerViewCustomizationOnly !== 1 || result.counts.coreDailyCategory !== 59) {
  throw new Error('The review cohorts changed.');
}
const serialized = `${JSON.stringify(result, null, 2)}\n`;
if (process.argv.length === 3 && process.argv[2] === '--write') {
  fs.writeFileSync(outputPath, serialized);
} else if (process.argv.length === 2) {
  if (!fs.existsSync(outputPath) || fs.readFileSync(outputPath, 'utf8') !== serialized) throw new Error('Provisional depth triage changed; review and regenerate it.');
} else {
  throw new Error('Usage: node scripts/check-idea-provisional-depth-triage-099.mjs [--write]');
}
console.log(`IntelliJ provisional depth triage consistent: ${entries.length} topics; ${result.counts.coreDailyCategory} core daily category; 0 installed acceptance.`);
