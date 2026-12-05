import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  { slug: 'advanced-code-completion', bytes: 8478, sha: '076951472575c926c13276e4bdc028bb4f1cce1822080788c338b75666fde817', group: 'navigation-and-editor', ids: ['IDEA-007'], entry: 'Use Code > Code Completion > Type-Matching or Ctrl+Shift+Space at a Java caret.', interaction: 'Invoke a second time to broaden type-matching candidates; Ctrl+Shift+Enter completes a statement and Alt+/ cycles nearby words.', result: 'The selected type or syntactic construct is inserted; chained-expression suggestions require the IntelliJ compiler.', next: 'Compare first and second smart-completion popups, statement completion and compiler-dependent chain suggestions.' },
  { slug: 'command-completion', bytes: 6284, sha: 'db46ad9e7061d4606818fa3a4b657f66c0fb7111adc314f157f19d70675027ac', group: 'navigation-and-editor', ids: ['IDEA-007', 'IDEA-037'], entry: 'Type two dots in an editor to open command completion; one dot combines it with ordinary completion.', interaction: 'Search context actions and inspect the automatic change preview, then select an action; Settings > Editor > General > Code Completion > Popup controls grouping and read-only use.', result: 'The chosen fix, transformation, navigation or generation action runs; read-only files offer a narrower navigation set.', next: 'Compare dot trigger, grouping, command preview, selection, cancel and read-only choices.' },
  { slug: 'viewing-structure-and-hierarchy-of-the-source-code', bytes: 8729, sha: 'f02ea0739cbea9d0ef9a1f71104430455b78f5fe33e506cf5fed3b14036c0664', group: 'navigation-and-editor', ids: ['IDEA-017', 'IDEA-018'], entry: 'Choose Navigate > Type, Method or Call Hierarchy on a class, method or field.', interaction: 'Use the Hierarchy tool window for callers/callees, supertypes/subtypes, scope selection and pinned result tabs.', result: 'The selected tree navigates source while subsequent hierarchy requests replace an unpinned tab.', next: 'Compare three entry keys, tab pinning, scope choices, direction buttons and source navigation.' },
  { slug: 'extract-into-class-refactorings', bytes: 4784, sha: 'bcc99e928cd1e87420286b8aa5e552449a074890d85660b0f31e3cfdeede09a5', group: 'refactoring', ids: ['IDEA-033'], entry: 'Select code and choose Refactor > Extract > Delegate, Method Object or Parameter Object.', interaction: 'Name the new class and method, choose parameter options, and Preview before applying.', result: 'The chosen extraction creates a class and rewrites the selected usage; each variant has its own transformation.', next: 'Compare three variant dialogs, preview, generated class, changed callers and cancellation.' },
  { slug: 'replace-constructor-with-builder', bytes: 6452, sha: 'bd739b470ae307a9b4b77b68035d0f944b4b743416ea87f06a9550021478c827', group: 'refactoring', ids: ['IDEA-034', 'IDEA-035'], entry: 'Place the caret at a constructor call and choose the Replace constructor with builder intention.', interaction: 'Choose setter names, field initialization and the destination package, then Preview.', result: 'Applying generates a builder class and changes constructor calls to use it.', next: 'Compare intention popup, destination picker, preview, generated builder and cancellation.' },
  { slug: 'debug-asynchronous-code', bytes: 10332, sha: '19fa8205b4e6519c3aa1b908a042ab4853343d557d13044d372d5ca0622704a7', group: 'debugging', ids: ['IDEA-079'], entry: 'Debug an asynchronous Java call and inspect Frames; configure Settings > Debugger > Async Stack Traces.', interaction: 'Select the instrumenting agent, built-in or custom async annotations and exception stack output, then restart the session.', result: 'Captured scheduling frames augment the stack; throttled captures are marked unavailable in Frames.', next: 'Compare settings, async frame markers, annotation configuration, remote JVM conditions and throttling.' },
  { slug: 'debugging-your-first-java-application', bytes: 13647, sha: '593228144385bd818717065a2234d50584f782055cab8dcbb80ec1f9764816f4', group: 'debugging', ids: ['IDEA-073', 'IDEA-075', 'IDEA-080'], entry: 'Create a Java Maven sample, set a line breakpoint and choose Debug from the main-method gutter icon.', interaction: 'Edit program arguments in Modify Run Configuration and inspect variables while stepping into code.', result: 'The Debug tool window suspends at the breakpoint; Step Into changes execution position and variable values.', next: 'Compare gutter menu, argument dialog, initial stop, variable tree, Step Into and Resume.' },
  { slug: 'monitor-debugger-overhead', bytes: 2586, sha: '626b0f6b3657cd06a508b96dcdbff70eeb8c0e054f4022c89cd1d253797e1fdb', group: 'debugging', ids: ['IDEA-075', 'IDEA-079'], entry: 'During a debug session, open the Overhead tab in the Debug tool window.', interaction: 'Inspect resource use by debugger feature and adjust expensive conditional breakpoints.', result: 'The view identifies costly debugger features so a condition or feature can be changed.', next: 'Compare Overhead tab location, metrics, condition warnings and adjustment path.' },
  { slug: 'tutorial-remote-debug', bytes: 8959, sha: 'e915a14eab2b724dcbf429e2c3de3e3330c35c62281f203e85623b2598fd5245', group: 'debugging', ids: ['IDEA-075'], entry: 'Open Run > Edit Configurations and add Remote JVM Debug.', interaction: 'Copy the generated VM agent options into the target process configuration, start it, then choose the remote configuration.', result: 'The debugger attaches to the JVM and stops at a source breakpoint when reached.', next: 'Compare remote dialog fields, VM options, connection failure, attach, breakpoint and detach.' },
  { slug: 'gradle', bytes: 19180, sha: 'c8d0b41d2d8625aa948bfd200f043c7221be7d25c75685b96fe945588f66ff8f', group: 'project-and-build', ids: ['IDEA-070', 'IDEA-071'], entry: 'Create Gradle in New Project or open a Gradle directory through Home Open or File > Open.', interaction: 'Choose JDK and Kotlin/Groovy DSL; a linked project uses the Gradle tool window Add action and Import Module from Gradle options.', result: 'The new or linked project is imported and synchronized with its modules and build script.', next: 'Compare Home/File open, DSL choice, linked-build dialog, imported modules, Cancel and sync.' },
  { slug: 'work-with-maven-dependencies', bytes: 18279, sha: 'ad1db5d19299f0b43544fce666bc3bda67159376ae0efa2fc06c68129e4838b4', group: 'project-and-build', ids: ['IDEA-069'], entry: 'Open a POM and use Generate > Dependency or edit dependency XML with completion.', interaction: 'Search Maven Artifact Search, select a version or managed dependency from parent/BOM, and sync Maven changes.', result: 'The dependency appears in the POM and Maven model, with management supplying a version when selected.', next: 'Compare artifact search dialog, BOM/parent selection, XML edits, refresh and missing artifact handling.' },
  { slug: 'work-with-maven-profiles', bytes: 5894, sha: '992e61d3fd93b1f5c28208846ce072444e74e67ee07b3928d335508674296a66', group: 'project-and-build', ids: ['IDEA-069', 'IDEA-073'], entry: 'Declare profiles in a POM, then open the Maven tool window Profiles node.', interaction: 'Check or clear multiple profiles and sync; a goal run configuration has its own Profiles field.', result: 'Activated profile configurations merge into the Maven project and affect subsequent goal runs.', next: 'Compare profile checkboxes, import prompt, sync, run configuration and persistence.' },
  { slug: 'project-analysis', bytes: 7751, sha: '560f07e158e7b2b3c83654d6eef20f05c99c6e6fdfe7989463605c749e1f162a', group: 'project-and-build', ids: ['IDEA-071'], entry: 'Open or clone a project and watch the status bar project analysis indicator.', interaction: 'Click it to open Processes; scanning cannot pause, while analysis can pause and resume.', result: 'When analysis completes the status indicator clears and smart navigation, completion and refactoring become ready.', next: 'Compare status indicator, Processes dialog, pause/resume, incomplete-state behavior and completion.' },
  { slug: 'spring-boot', bytes: 20893, sha: '6730f39851b3fd15f37df54b75bd124cff221a9057b465798bb5bb4a6b5688cc', group: 'spring-and-jpa', ids: ['IDEA-051', 'IDEA-052', 'IDEA-057'], entry: 'Choose New Project > Spring Boot or Add Starters from a Maven/Gradle dependency block.', interaction: 'Configure starters and Spring facet files; after Run, inspect Actuator Beans, Health, Mappings and Environment in Services.', result: 'Spring Boot runtime endpoints and update actions are available for the selected application.', next: 'Compare wizard, Add Starters dialog, Services tabs, Actuator refresh and update choices.' },
  { slug: 'spring-debugger', bytes: 27748, sha: '39aabe8a2c1a97aa67b92f3d0dc9a756656bf2fdec20a381afda343093383f80', group: 'spring-and-jpa', ids: ['IDEA-058', 'IDEA-063', 'IDEA-080'], entry: 'Enable the Ultimate-only Spring Debugger plugin and debug a supported Spring run configuration.', interaction: 'Inspect runtime property inlays, discovered DB connections, Spring-aware expressions, bean runtime popup and transaction state.', result: 'The Debug and Database tools show runtime values and connections; Spring property inlays navigate to their overriding source.', next: 'Compare plugin condition, property source click, DB refresh, bean popup, expression evaluation and transaction frame.' },
  { slug: 'spring-tool-window', bytes: 6287, sha: 'e3358900d130cf76f4c864b957dc18a949937bc53cb3fe5728473a516c7ca6fc', group: 'spring-and-jpa', ids: ['IDEA-053', 'IDEA-054', 'IDEA-059', 'IDEA-065'], entry: 'Open View > Tool Windows > Spring or Select in Spring View from a bean gutter icon.', interaction: 'Choose Documentation, Bean Graph, MVC or Data tab for the selected bean, controller or repository.', result: 'The pane shows relevant bean metadata and opens an MVC or repository method source on double-click.', next: 'Compare rail position, conditional tabs, selection sync, graph, method double-click and Beans rename for mixed frameworks.' },
  { slug: 'spring-settings', bytes: 2274, sha: '1b66f01d45d274996650d11be7c574772073b6a8977e06bfce3afb41e0bcde6d', group: 'spring-and-jpa', ids: ['IDEA-055', 'IDEA-057'], entry: 'Open Settings > Languages & Frameworks > Spring.', interaction: 'Toggle multiple contexts, bean completion, generated-project formatting, Actuator health refresh and automatic run configuration.', result: 'The preferences alter Spring project analysis, generated files and runtime presentation.', next: 'Compare field order, defaults, Apply/Cancel, reopen and effect on Spring project.' },
  { slug: 'spring-diagrams', bytes: 4890, sha: 'b2faea6f82a9157884f3080b0b4d25dbd6dabf0b322cda4fd13e88496c1c79bc', group: 'spring-and-jpa', ids: ['IDEA-054'], entry: 'With Spring and Diagrams plugins, use a bean gutter icon or Diagrams > Show Diagram.', interaction: 'Choose Bean Dependencies or Context Dependencies and open as an editor tab or popup; toolbar filters neighbors and library beans.', result: 'The diagram shows bean or context links; red context edges indicate errors.', next: 'Compare plugin condition, gutter menu, diagram type popup, layout, filters and source double-click.' },
  { slug: 'hibernate-and-jpa-facet-pages', bytes: 2268, sha: '88fcb458362754c36f9a9df8cda34a83a10fb12ba27e0012d9f2d036a3ae0656', group: 'spring-and-jpa', ids: ['IDEA-061', 'IDEA-062'], entry: 'Open Project Structure > Modules or Facets for Hibernate or JPA.', interaction: 'Add, replace or remove descriptor and mapping files; choose a default JPA provider or Fix missing libraries.', result: 'The facet associates the chosen files and provider; Remove may only unlink or also delete the file.', next: 'Compare descriptor list, add/edit/remove dialogs, safe-delete choice, provider output and Fix action.' },
  { slug: 'run-debug-configuration-spring-boot', bytes: 23563, sha: '9699c5dea2b1f188819ffab4ce02505a1e1031284b3c36909ba3d2bd6358602e', group: 'spring-and-jpa', ids: ['IDEA-073', 'IDEA-057'], entry: 'Open Run > Edit Configurations and add Spring Boot.', interaction: 'Set module, main class, profiles, VM/environment, endpoints, update policy and Before Launch tasks.', result: 'The saved configuration launches Boot and controls JMX endpoints, resource/class updates and tool-window focus.', next: 'Compare required fields, Ultimate-only options, profile chooser, update action and persisted run result.' }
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
  'idea-official-body-review-addendum-106'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 345) throw new Error(`Expected 345 prior unique reviewed topics, found ${priorUrls.size}.`);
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
  '# IntelliJ 공식 본문 검토 0.107', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-107.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')} | ${entry.nextSameInputCheck} |`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.', '',
  'Command completion의 두 점 입력과 미리보기, 프로젝트 분석 중의 Processes 창과 일시정지, Spring 도구창의 선택 대상별 탭, Spring Debugger의 Ultimate 및 플러그인 조건을 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-107.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-107.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-107.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
