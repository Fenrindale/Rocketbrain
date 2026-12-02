import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Replays the second-pass decision ledger against cached official 2026.3 pages.
// The cache contains public help pages, not product binaries or source code.
const root = process.cwd();
const cacheRoot = process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE || 'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const original = read(path.join(root, 'docs/idea-official-topic-classification-20261202.json'));
const summaries = read(path.join(cacheRoot, 'idea-unknown-page-summaries.json')).summaries;
const dg = read(path.join(root, 'docs/datagrip-p0-topic-triage-20261202.json')).rows;
const byNumber = new Map();

function assign(numbers, verdict, relatedIds, reason) {
  for (const number of numbers) {
    if (byNumber.has(number)) throw new Error(`Duplicate decision: ${number}`);
    byNumber.set(number, { verdict, relatedIds, reason });
  }
}

// Build, refactoring, project setup, and IDE settings.
assign([36, 41, 57], 'new-candidate', ['IDEA-OFFICIAL-GAP-042'], 'Gant file creation and target execution are an actionable build-tool flow.');
assign([67], 'existing-row', ['IDEA-034'], 'Anonymous-class conversion fits the existing conversion requirement.');
assign([68, 90, 98], 'plugin-or-edition-condition', ['IDEA-033'], 'The page requires the Additional Java Refactorings plugin; this is not a default action.');
assign([69], 'new-candidate', ['IDEA-OFFICIAL-GAP-043'], 'Static-to-instance conversion has a dedicated refactoring dialog and call-site rewrite.');
assign([74], 'new-candidate', ['IDEA-OFFICIAL-GAP-044'], 'Extract Into Class creates a new object and redirects selected members.');
assign([77], 'new-candidate', ['IDEA-OFFICIAL-GAP-045'], 'Extract Superclass changes the hierarchy and creates a source class.');
assign([78], 'plugin-or-edition-condition', ['IDEA-046'], 'Extract Trait is a Scala-plugin-specific refactoring variant.');
assign([83], 'new-candidate', ['IDEA-OFFICIAL-GAP-046'], 'Invert Boolean updates a declaration and dependent uses.');
assign([84], 'new-candidate', ['IDEA-OFFICIAL-GAP-047'], 'Make Static transforms an inner class or method and updates access.');
assign([85], 'new-candidate', ['IDEA-OFFICIAL-GAP-048'], 'Migrate applies a configured class/package migration mapping.');
assign([93], 'new-candidate', ['IDEA-OFFICIAL-GAP-049'], 'Constructor-to-factory conversion rewrites construction sites.');
assign([94], 'new-candidate', ['IDEA-OFFICIAL-GAP-050'], 'Inheritance-to-delegation conversion changes class structure and references.');
assign([97], 'new-candidate', ['IDEA-OFFICIAL-GAP-051'], 'Use Interface Where Possible changes declarations and usages.');
assign([108], 'new-candidate', ['IDEA-OFFICIAL-GAP-052'], 'Facets add framework support to an already opened module.');
assign([114], 'new-candidate', ['IDEA-OFFICIAL-GAP-053'], 'Export to HTML creates a separate rendered file.');
assign([129], 'new-candidate', ['IDEA-OFFICIAL-GAP-054'], 'Print and Save as PDF have their own output dialog.');
assign([150], 'new-candidate', ['IDEA-OFFICIAL-GAP-055'], 'Accessibility settings change focus, narration, and visual behavior.');
assign([151, 154, 161, 168, 185], 'reference-or-troubleshooting', [], 'The body describes platform diagnostics, runtime tuning, or offline operating constraints.');
assign([164], 'new-candidate', ['IDEA-OFFICIAL-GAP-056'], 'Language and region settings change the application UI.');
assign([170], 'new-candidate', ['IDEA-OFFICIAL-GAP-057'], 'Notifications have a dedicated history and configuration flow.');
assign([171], 'new-candidate', ['IDEA-OFFICIAL-GAP-058'], 'Path variables are a user-managed project portability setting.');
assign([408], 'new-candidate', ['IDEA-OFFICIAL-GAP-060'], 'Eclipse export writes Eclipse project metadata; it differs from importing Eclipse.');
assign([419, 421], 'reference-or-troubleshooting', [], 'The page explains product packaging or OS-level removal, not an IDE editing workflow.');
assign([420], 'plugin-or-edition-condition', [], 'JetBrains subscription activation is a commercial condition, not a Rocketbrain feature to clone.');
assign([422], 'new-candidate', ['IDEA-OFFICIAL-GAP-059'], 'Update checks, channels, downloads, restart, and release notes form a lifecycle workflow.');

// Integrated tools: bundled capabilities are separated from optional plugins.
assign([423, 424, 433, 434, 464], 'plugin-or-edition-condition', [], 'Swing UI Designer must be installed and enabled.');
assign([432, 444, 449, 460, 463, 467], 'new-candidate', ['IDEA-OFFICIAL-GAP-061'], 'The IDE exposes a command-line entry for editor, diff, merge, formatting, inspection, or plugins.');
assign([438, 482], 'existing-row', ['IDEA-110'], 'Jupyter data/output interactions refine the existing notebook requirement.');
assign([442, 452, 455, 461, 471, 472, 479, 480, 481, 485, 486], 'plugin-or-edition-condition', [], 'The body identifies a separate integration plugin or marketplace installation.');
assign([454], 'new-candidate', ['IDEA-OFFICIAL-GAP-062'], 'Bundled LSP Connection Manager maps files to a configured language server.');
assign([474], 'new-candidate', ['IDEA-OFFICIAL-GAP-063'], 'Bundled TextMate support imports and assigns grammar bundles.');

// JVM frameworks and app servers.
assign([488, 493, 496, 611], 'existing-row', ['IDEA-046'], 'Scala-specific behavior refines the existing Scala and sbt requirement.');
assign([490, 503, 516, 545, 552, 570, 595, 623, 627], 'existing-row', ['IDEA-068'], 'This is a Jakarta EE module or application-server variant already in scope.');
assign([500], 'existing-row', ['IDEA-068', 'IDEA-102'], 'REST coding assistance and HTTP Client fit existing Jakarta and HTTP workflows.');
assign([489, 492, 495, 498, 499, 522, 528, 531, 533, 539, 540, 546, 547, 559, 560, 564, 568, 569, 573, 593, 612, 613, 614, 615, 625], 'plugin-or-edition-condition', [], 'The page names an optional, subscription-gated, or unsupported framework integration.');
assign([535, 566], 'reference-or-troubleshooting', [], 'The body is a deprecated starter note or performance guidance.');
assign([592], 'new-candidate', ['IDEA-OFFICIAL-GAP-064'], 'Spring scheduled method triggering and cron expression help have distinct editor actions.');
assign([616], 'new-candidate', ['IDEA-OFFICIAL-GAP-065'], 'Thymeleaf templates have dedicated Spring-aware navigation and preview behavior.');

// Non-JVM pages: record optional languages and platform-specific features as conditions.
assign([640], 'reference-or-troubleshooting', [], 'The page describes the external App Engine platform and related links.');
assign([643, 648, 649, 651, 652, 669, 685, 689, 693, 694, 695, 696], 'plugin-or-edition-condition', [], 'The capability depends on a language plugin, platform, or Ultimate-only XML tooling.');
assign([655], 'new-candidate', ['IDEA-OFFICIAL-GAP-066'], 'The XML action generates a DTD or converts it to XSD.');
assign([688], 'new-candidate', ['IDEA-OFFICIAL-GAP-067'], 'Full web-content validation has a separate invocation and results view.');
assign([720], 'new-candidate', ['IDEA-OFFICIAL-GAP-068'], 'A bundled Shell Script plugin enables Java shebang script execution.');

// Web development: group related launchers/settings, preserve optional/edition conditions.
assign([1101, 1104, 1109, 1115, 1156, 1160, 1162, 1175, 1190], 'plugin-or-edition-condition', [], 'The workflow is tied to an optional or subscription-gated web plugin.');
assign([1102, 1116, 1117, 1152, 1186, 1189], 'new-candidate', ['IDEA-OFFICIAL-GAP-069'], 'Package managers and task runners expose project tasks and run results.');
assign([1103, 1112, 1130, 1134, 1135, 1157, 1174], 'new-candidate', ['IDEA-OFFICIAL-GAP-070'], 'Web linters and formatters have settings, diagnostics, and fix/format actions.');
assign([1114], 'existing-row', ['IDEA-086'], 'Unused JS/CSS inspection is driven by the existing coverage workflow.');
assign([1132, 1136, 1137, 1144, 1159, 1178, 1187], 'new-candidate', ['IDEA-OFFICIAL-GAP-071'], 'Web test launchers expose test discovery, run/debug, and results.');
assign([1138], 'reference-or-troubleshooting', [], 'The body focuses on language-service memory modes and troubleshooting.');
assign([1142, 1143], 'new-candidate', ['IDEA-OFFICIAL-GAP-072'], 'CSS/JS minification generates a compressed artifact through a configured action.');
assign([1147], 'new-candidate', ['IDEA-OFFICIAL-GAP-073'], 'Next.js project, routing, and run actions are distinct framework workflow.');
assign([1153], 'new-candidate', ['IDEA-OFFICIAL-GAP-074'], 'Nuxt project and run actions are distinct framework workflow.');
assign([1177], 'new-candidate', ['IDEA-OFFICIAL-GAP-075'], 'Tailwind class completion and configuration go beyond generic CSS editing.');
assign([1184], 'existing-row', ['IDEA-087', 'IDEA-088'], 'Node V8 CPU and memory evidence refines existing profiler requirements, subject to Node plugin.');

// Editor, data search, and localization.
assign([1198], 'new-candidate', ['IDEA-OFFICIAL-GAP-076'], 'Copyright profiles and file notices are a generated-content workflow.');
assign([1201], 'existing-row', ['IDEA-108'], 'Emmet is explicitly in the existing HTML/CSS row.');
assign([1203, 1231], 'existing-gap-group', ['BOTH-WF-FIND-REPLACE-001'], 'Current-file and regex replacement are covered by the prior search requirement.');
assign([1205], 'existing-gap-group', ['DG-GAP-ADDITIONAL-UI-001'], 'Database-wide full-text search is in the DataGrip UI gap register.');
assign([1210, 1214, 1224, 1229], 'new-candidate', ['IDEA-OFFICIAL-GAP-077'], 'Hard-coded strings, properties, and bundles form the localization workflow.');
assign([1215], 'existing-row', ['IDEA-036'], 'Annotation contracts and nullability refine static Java analysis.');
assign([1240], 'new-candidate', ['IDEA-OFFICIAL-GAP-078'], 'Base text direction is an editor setting with visible rendering effect.');

const dgBySlug = new Map(dg.map(row => [path.basename(new URL(row.url).pathname), row]));
function dgDecision(summary) {
  const slug = path.basename(new URL(summary.url).pathname).replace(/\.md$/, '');
  const row = dgBySlug.get(slug);
  if (!row) return null;
  const verdict = {
    'existing-96-row': 'existing-row',
    'existing-gap-group': 'existing-gap-group',
    'new-independent-flow': 'new-candidate',
    'settings-vendor-plugin': 'plugin-or-edition-condition',
    'documentation-only': 'reference-or-troubleshooting',
    unclear: 'unknown',
  }[row.verdict];
  const relatedIds = (row.target.match(/(?:DG|IDEA)-(?:GAP|NEW|\d{3})[A-Z0-9-]*/g) || []);
  return { verdict, relatedIds, reason: `Official IDEA body reviewed; same-slug DataGrip 2026.3 topic has ${row.verdict} verdict. Product UI equivalence is unverified.`, dgCrosswalk: row.url, dgCrosswalkBasis: row.reviewBasis };
}
assign([239], 'existing-row', ['DG-001', 'DG-017', 'DG-022'], 'Bundled Database tool window is the source/object tree already covered by DataGrip rows.');
assign([244], 'existing-gap-group', ['DG-GAP-ORACLE-DEBUG-001'], 'Oracle PL/SQL probe debugging matches the existing DataGrip Oracle debugger gap.');
assign([254], 'reference-or-troubleshooting', [], 'The body is a glossary of data sources, sessions, and objects.');
assign([263], 'existing-row', ['IDEA-119'], 'Executing SQL from an injected string belongs to the existing language-injection requirement.');
assign([307], 'existing-row', ['DG-023', 'DG-084'], 'DDL source editing and generated SQL belong to existing object-source and DDL rows.');

const reviewed = summaries.map(summary => {
  const body = fs.readFileSync(summary.localPath, 'utf8');
  if (!body || summary.bytes < 1) throw new Error(`Empty official page ${summary.url}`);
  if (createHash('sha256').update(body).digest('hex') !== summary.sha256) throw new Error(`Official page body hash changed: ${summary.url}`);
  const local = byNumber.get(summary.number);
  const crosswalk = summary.category.startsWith('Database') ? dgDecision(summary) : null;
  const decision = local || crosswalk;
  if (!decision) throw new Error(`Unclassified ${summary.number}: ${summary.title}`);
  const conditional = {
    bundledPlugin: /plugin[^\n]{0,100}(?:is|are) bundled|which\s+is\s+bundled|\(bundled\)|bundled and enabled/i.test(body),
    separatePlugin: /not bundled|need to install and enable|install the .{0,90} plugin/i.test(body),
    ultimateGate: /Ultimate subscription|Ultimate-only/i.test(body),
    retiredOrDeprecated: /no longer supported|deprecated|discontinued/i.test(body),
    platformGate: /only on Linux|only on Windows|Windows operating system/i.test(body),
  };
  return {
    number: summary.number,
    category: summary.category,
    title: summary.title,
    officialUrl: summary.url,
    bodySha256: summary.sha256,
    bodyBytes: summary.bytes,
    originalVerdict: 'unknown',
    verdict: decision.verdict,
    relatedIds: decision.relatedIds,
    decisionReason: decision.reason,
    evidence: { pageBodyDownloaded: true, headingCount: summary.headings.length, proceduralStepsPresent: summary.procedureCount > 0, conditionSignals: conditional },
    ...(decision.dgCrosswalk ? { crosswalk: { url: decision.dgCrosswalk, basis: decision.dgCrosswalkBasis, sameSlugOnly: true } } : {}),
    reviewDepth: decision.dgCrosswalk ? 'official-body-condition-signals-plus-datagrip-title-crosswalk' : 'official-body-headings-opening-and-condition-passages',
    directInstalledObservation: false,
    rocketbrainParityVerified: false,
    uncertainty: decision.verdict === 'unknown' ? 'Official body is insufficient to decide a current workflow.' : 'Original installed UI, conditions, and Rocketbrain behavior remain unverified.',
  };
});

const reviewNumbers = new Set(summaries.map(x => x.number));
const originalUnknown = original.entries.filter(e => reviewNumbers.has(e.number));
if (originalUnknown.length !== 255 || reviewed.length !== 255 || new Set(reviewed.map(x => x.number)).size !== 255) throw new Error('255-page review cardinality mismatch');
for (const x of reviewed) if (!originalUnknown.some(y => y.number === x.number && y.url === x.officialUrl)) throw new Error(`Unexpected page ${x.number}`);

const counts = Object.fromEntries([...new Set(reviewed.map(x => x.verdict))].sort().map(v => [v, reviewed.filter(x => x.verdict === v).length]));
const review = {
  schemaVersion: 1,
  asOf: '2026-12-02',
  sourceIndex: original.sourceIndex,
  method: '255 previously unresolved IntelliJ IDEA 2026.3 official Markdown bodies were downloaded and hashed. Headings, opening passages, procedure presence, and support/condition passages were screened; selected procedures were read more deeply. 83 database pages were compared by same slug to a separately title-classified DataGrip index. Classification is documentation triage, not exhaustive paragraph-by-paragraph review or installed UI verification.',
  checkedBodyCount: reviewed.length,
  directInstalledObservationCount: 0,
  rocketbrainParityVerifiedCount: 0,
  counts,
  entries: reviewed,
};
write(path.join(root, 'docs/idea-official-body-review-20261202.json'), review);

const replacement = new Map(reviewed.map(x => [x.number, x]));
const merged = structuredClone(original);
merged.schemaVersion = 2;
merged.scope = 'All 27 categories and all 1244 official 2026.3 topic titles; second-pass body review for the 255 formerly unknown pages';
if (!merged.classificationNote.includes('A second-pass official-body decision')) merged.classificationNote += ' A second-pass official-body decision is recorded for the former unknown titles, including page hash and conditional signals. DataGrip same-slug crosswalks are title-level corroboration only; IntelliJ UI and Rocketbrain parity remain unverified.';
merged.bodyReview = 'docs/idea-official-body-review-20261202.json';
merged.bodyReviewedCount = 255;
merged.entries = merged.entries.map(entry => {
  const x = replacement.get(entry.number);
  return x ? { ...entry, class: x.verdict, relatedIds: x.relatedIds, basis: x.decisionReason, depth: x.reviewDepth, bodySha256: x.bodySha256, ...(x.crosswalk ? { crosswalk: x.crosswalk } : {}) } : entry;
});
merged.classCounts = Object.fromEntries([...new Set(merged.entries.map(x => x.class))].sort().map(v => [v, merged.entries.filter(x => x.class === v).length]));
merged.categoryCounts = [...new Set(merged.entries.map(x => x.category))].map(category => ({ category, count: merged.entries.filter(x => x.category === category).length, classes: Object.fromEntries([...new Set(merged.entries.filter(x => x.category === category).map(x => x.class))].sort().map(v => [v, merged.entries.filter(x => x.category === category && x.class === v).length])) }));
if (merged.entries.length !== 1244 || Object.values(merged.classCounts).reduce((a,b) => a+b, 0) !== 1244) throw new Error('1244-page merged cardinality mismatch');
write(path.join(root, 'docs/idea-official-topic-classification-20261202.json'), merged);
console.log(JSON.stringify({ bodyReview: review.counts, all1244: merged.classCounts }, null, 2));
