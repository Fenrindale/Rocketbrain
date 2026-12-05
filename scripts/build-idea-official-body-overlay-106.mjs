import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  { slug: 'extract-method', bytes: 5049, sha: '8af60bd15ce26825639da4ba8681f32b8bfea9b94102e797d5e51e3110851ba3', group: 'refactoring', ids: ['IDEA-026', 'IDEA-033'], entry: 'Select Java code, then Refactor > Extract > Method or Ctrl+Alt+M.', interaction: 'Review the proposed method and variables; partial duplicates may prompt a parameter, and multiple outputs may block automatic extraction.', result: 'The selected code is replaced by a method call; modal or editor-based refactoring is a setting.', next: 'Compare selection, dialog or in-editor preview, multi-output refusal, cancel and undo.' },
  { slug: 'move-refactorings', bytes: 6574, sha: '5c71686c18931e56165c87e1a84ad6048c7d953f5d0fd0be7b302fe11cc04798', group: 'refactoring', ids: ['IDEA-028', 'IDEA-033'], entry: 'Select a class, package, file or member and choose Refactor > Move or F6; Copy uses F5.', interaction: 'Copy asks for a name and location; static member and instance method moves have distinct destination dialogs, with Preview where offered.', result: 'Copy creates a new item; Move relocates the target and relevant references; Ctrl+Z reverses a completed move.', next: 'Observe copy and each move dialog, preview, conflict, cancellation and reference changes.' },
  { slug: 'rename-refactorings', bytes: 9068, sha: '6ddd1b1e200a5511bc3cd79bef9b3954b41d6111115437f5432f3be21966f0f1', group: 'refactoring', ids: ['IDEA-024', 'IDEA-033'], entry: 'Use Refactor > Rename or Shift+F6 on an editor symbol or Project tree item.', interaction: 'Inline rename can expand to a dialog; package, directory and module targets can require a scope, options or warning.', result: 'Preview lists affected usages in Find, and applying updates selected references and implementations.', next: 'Compare inline and dialog paths, package or module warning, preview exclusions, cancel and undo.' },
  { slug: 'refactoring-source-code', bytes: 7198, sha: '8834bb0194d9ed9adbe6e2140beb0b3e4df7139168f9cea38f48b8345950de8d', group: 'refactoring', ids: ['IDEA-033'], entry: 'Select an editor symbol or Project item and open Refactor This.', interaction: 'Choose an action, optionally open Preview, inspect Find entries, exclude selected usages, and resolve conflicts.', result: 'Do Refactor applies the reviewed set; settings choose editor or modal refactoring presentation.', next: 'Compare available action list, preview placement, excluded usage, conflict dialog, Apply and Cancel.' },
  { slug: 'create-new-method', bytes: 2417, sha: '3b9979bbc52d6ff7ce5de21ddcdf0ef184840c9984ffc6959886cfd5d79c1466', group: 'refactoring', ids: ['IDEA-022', 'IDEA-035'], entry: 'In a UML Class diagram node menu, choose New > Method; the UML plugin is required.', interaction: 'Edit method name, return type, parameters, visibility, abstract flag and exceptions while reading a signature preview.', result: 'The page defines the draft signature preview; generated source and cancellation need installed observation.', next: 'Treat this as plugin-conditional; observe the dialog only when the UML feature is available.' },
  { slug: 'convert-to-instance-method', bytes: 2821, sha: 'f83dc90294c983fe07f164b1c346574481fe18d4b22beb7ee829b11af274b535', group: 'refactoring', ids: ['IDEA-028', 'IDEA-033'], entry: 'Place the caret on a suitable static method or use and choose Refactor > Convert to Instance Method.', interaction: 'Choose a project class represented by a parameter as the new owner; preview the update.', result: 'The method becomes an instance method and owner references inside it become this.', next: 'Compare eligibility rejection, owner selection, preview, changed call sites and cancellation.' },
  { slug: 'using-breakpoints', bytes: 33446, sha: '8f3e83014b73d8dbdb097c4caf081b8f66372d94233b8add0a60e8dbc24123cf', group: 'debugging', ids: ['IDEA-076', 'IDEA-077', 'IDEA-078'], entry: 'Use the editor gutter or Ctrl+F8 for a line, or Run > View Breakpoints for typed breakpoints.', interaction: 'Method, field and exception breakpoints have distinct targets; right-click a gutter line for condition or logging, and Alt+gutter for temporary breakpoints.', result: 'A matching execution suspends or logs according to enabled conditions, filters, pass counts and remove-on-hit options.', next: 'Observe gutter modifier icons, typed Add dialog, condition popup, breakpoint persistence and each hit outcome.' },
  { slug: 'debug-tool-window', bytes: 7494, sha: 'e80f6ff825cce5c079f67c346e6140ffbc087eb2e5f7ab5c85a28268604faac5', group: 'debugging', ids: ['IDEA-075', 'IDEA-080'], entry: 'Start debugging or open View > Tool Windows > Debug.', interaction: 'Choose a session tab and inspect Frames, Variables, Watches, Console, Threads, Memory and Overhead; move or restore tabs.', result: 'The selected session controls editor execution markers; closing its tab terminates that session.', next: 'Compare session tab placement, tab layout and restore, action toolbar, focus and session close.' },
  { slug: 'starting-the-debugger-session', bytes: 7353, sha: 'e6e185fe7c6ee2d6d06651eeff3db73367b73d361b7d321b9151fa054d340a9a', group: 'debugging', ids: ['IDEA-073', 'IDEA-075'], entry: 'Choose Debug from a main or test gutter icon, the run widget, or an existing configuration picker.', interaction: 'A gutter launch creates a temporary configuration; an existing configuration supplies build, VM and classpath options.', result: 'The Debug tool window controls pause, resume, rerun and stop, with parallel sessions in separate tabs.', next: 'Compare gutter popup, temporary configuration, run widget picker and stop/pause results.' },
  { slug: 'settings-debugger', bytes: 3618, sha: '867cfccaaa998b047134b417f5c96b30a94f2f5b3242e8706a3726237f953ea1', group: 'debugging', ids: ['IDEA-075', 'IDEA-076'], entry: 'Open Settings > Build, Execution, Deployment > Debugger.', interaction: 'Configure breakpoint focus and window visibility, run-to-cursor click, breakpoint removal, Java transport and memory agent.', result: 'The settings change subsequent debugger window and breakpoint behavior; Windows also offers shared-memory transport.', next: 'Compare settings hierarchy, defaults, Apply/Cancel and resulting debugger behavior.' },
  { slug: 'run-debug-configuration-java-application', bytes: 17153, sha: '9f37498c4952ff3089f7b1c2e2e11a21d08e2967af8dceab071c7c073f71e147', group: 'debugging', ids: ['IDEA-073', 'IDEA-074'], entry: 'Open Run > Edit Configurations and select an Application configuration.', interaction: 'Set main class, module, JDK, arguments, working directory, environment, VM options, logs, coverage and Before Launch tasks.', result: 'A saved configuration drives subsequent Run or Debug, including ordered prelaunch actions.', next: 'Compare field order, Modify options, environment dialog, prelaunch list, validation and persistence.' },
  { slug: 'creating-and-managing-projects', bytes: 3604, sha: '3ced936ba7861d1071435ad61dd7d448e894d2d7506e99c987711c59b25f1d13', group: 'project-and-build', ids: ['IDEA-071'], entry: 'Open a project with File > Open; older .ipr files can represent a file-based project.', interaction: 'For a file-based project, use File > Manage IDE Settings > Save as Directory-Based Format.', result: 'The project model is stored under the directory-based .idea layout.', next: 'Compare .ipr open, project format transition, files created, cancellation and reopen.' },
  { slug: 'gradle-jvm-selection', bytes: 3023, sha: '2316515cfa18693fafe32c43f847c3df4d81a4152deb7630c2920f54166c696e', group: 'project-and-build', ids: ['IDEA-042', 'IDEA-070'], entry: 'Open or import a Gradle project, or inspect Settings > Build Tools > Gradle.', interaction: 'Resolve the Gradle JVM using project SDK, gradle.properties org.gradle.java.home, JAVA_HOME or a compatible installed JDK according to project state.', result: 'The chosen JVM is used for Gradle import and is shown in Gradle settings.', next: 'Compare JVM selection precedence for new, existing and linked modules, plus invalid JDK handling.' },
  { slug: 'work-with-gradle-projects', bytes: 20325, sha: '697fa85e2ffe65f2f4a01d7b5e8ff7c444a7adff7a4a050675f136f8ea10a37f', group: 'project-and-build', ids: ['IDEA-070', 'IDEA-071', 'IDEA-072'], entry: 'Use the Gradle tool window on a linked project or Project tree build script.', interaction: 'Sync, ignore, unlink and relink a Gradle project; navigate config with F4 and subproject references with Ctrl+click.', result: 'Sync reloads the complete project; unlink removes imported modules, while ignore retains the Gradle node and stops module import.', next: 'Compare unlink popup, orphan module recovery, sync status, source sets and composite-build UI.' },
  { slug: 'maven-support', bytes: 16452, sha: '2069e6b301438b58e875cafbcb6b6a2bb3b1468bab86d4d8eb0ef49b94c3aa7e', group: 'project-and-build', ids: ['IDEA-069', 'IDEA-071'], entry: 'Create Maven from New Project or open pom.xml with File > Open.', interaction: 'Set Maven coordinates and JDK on creation; on opening a POM choose Open as Project, then review import settings and sync.', result: 'The project opens with Maven modules and dependencies; the new-project Maven Settings prompt is optional.', next: 'Compare POM selection, Open as Project prompt, .mvn/maven.config setting, import errors and module addition.' },
  { slug: 'maven-refactorings', bytes: 3775, sha: '008cd0638b162d3a7772e56e9c0135a1de2d10343f11cd5dfa111e7e0d9cf98e', group: 'project-and-build', ids: ['IDEA-069', 'IDEA-033'], entry: 'In a POM choose Refactor > Extract Managed Dependency or Refactor > Property.', interaction: 'For managed dependency extraction choose a dependency; for a property enter its name and destination POM.', result: 'Maven edits the parent dependencyManagement or properties section and presents multiple property usages in Find.', next: 'Compare target POM choice, generated XML, multiple-use review, cancel and undo.' },
  { slug: 'auto-completing-code', bytes: 23856, sha: '23647fab61a11d02aad1403b80a5748ac15fcb4e367e7f1dce2a35f291fa50f9', group: 'editor-and-testing', ids: ['IDEA-007', 'IDEA-011'], entry: 'Type at a Java caret or use Code > Code Completion > Basic and Ctrl+Space.', interaction: 'The popup ranks reachable symbols; repeated invocation broadens candidates, and Enter, Tab or context characters accept or replace.', result: 'The chosen symbol and imports are inserted; Settings > Editor > General > Code Completion > Popup changes timing and acceptance.', next: 'Compare popup row layout, repeated invocation, filter/rank, acceptance keys, cancel and auto-import.' },
  { slug: 'implementing-methods-of-an-interface', bytes: 3153, sha: '0654b406a4440c19844f9b7758384356e31b3bb0d4039b12b1aaae62c45d03f5', group: 'editor-and-testing', ids: ['IDEA-035'], entry: 'In a class choose Code > Implement Methods, Generate > Implement Methods, or an intention.', interaction: 'Select one or several accessible unimplemented methods and optionally Copy JavaDoc.', result: 'Confirming adds the selected implementation stubs to the class.', next: 'Compare three entry routes, method list exclusions, multiselect, JavaDoc, Cancel and generated body.' },
  { slug: 'overriding-methods-of-a-superclass', bytes: 2808, sha: 'f3b7a008d8495a19f949d33e9891be56ce5c0f0a96b8eb9ffa3a6eba4187bd04', group: 'editor-and-testing', ids: ['IDEA-035'], entry: 'In a subclass choose Code > Override Methods or Generate > Override Methods.', interaction: 'Select one or several accessible methods not already overridden.', result: 'Confirming adds overrides and a method body to the subclass.', next: 'Compare popup list, inherited-method filtering, multiselect, Cancel and generated body.' },
  { slug: 'code-coverage', bytes: 22268, sha: '32aeb7e93ac31767ef138d5aa5fc4989b660384fda4f16774f6b025145c968ca', group: 'editor-and-testing', ids: ['IDEA-086'], entry: 'Choose Run with Coverage from a run target, or Run > Manage Coverage Reports.', interaction: 'Select coverage suites, inspect Coverage tool window and gutter markers, and optionally generate an HTML report.', result: 'Per-test coverage requires JUnit or TestNG with the IntelliJ runner; gutter and Coverage window navigate tests and lines.', next: 'Compare suite picker, runner-dependent gutter popup, per-test toggle, result navigation and report output.' }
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
  'idea-official-body-review-addendum-105'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 325) throw new Error(`Expected 325 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 20 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 20 unique topics.');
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
    relatedRequirementIds: row.ids, workGroup: row.group,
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
  rocketbrainInstalledUiObserved: 0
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
  }, counts, entries
};
const markdown = [
  '# IntelliJ 공식 본문 검토 0.106', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-106.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')} | ${entry.nextSameInputCheck} |`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.', '',
  '메서드 추출의 다중 출력 제한, 이동 대상별 대화창, 중단점 종류별 진입점, Gradle JVM 선택 순서, Maven POM 열기, 테스트별 커버리지의 JUnit/TestNG 및 러너 조건은 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-106.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-106.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-106.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
