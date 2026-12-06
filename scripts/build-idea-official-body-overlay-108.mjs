import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "run-debug-configuration-junit",
    "bytes": 19857,
    "sha": "0ecc96e389c419e87dd6965eb9eefe70c83314274f098e3de4ed6b3b48270684",
    "group": "testing",
    "ids": [
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Open Run > Edit Configurations, add JUnit, or modify the run configuration from a test gutter action.",
    "interaction": "Choose module classpath, JRE and Test kind such as class, method, package, pattern, category, UniqueId or JUnit 5 tags; set arguments and Before Launch tasks.",
    "result": "The saved configuration runs or debugs the selected JUnit scope using its specified runtime and options.",
    "next": "Compare add-template dialog, each Test kind field, pattern expansion, run result, debug entry and saved configuration."
  },
  {
    "slug": "run-debug-configuration-testng",
    "bytes": 17228,
    "sha": "5ce3ad4a70a4945e66833483f25b2a38d64831cd50c00856f04e80c95aa2cf23",
    "group": "testing",
    "ids": [
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Open Run > Edit Configurations and select a TestNG run/debug configuration.",
    "interaction": "On Configuration choose package, pattern, group, suite XML, class or method and module search scope; adjust JDK Settings, Parameters, coverage and Before Launch tabs.",
    "result": "The configuration runs or debugs the chosen TestNG tests with selected runner parameters.",
    "next": "Compare TestNG tabs, group and suite selectors, module scope, persisted options and test result."
  },
  {
    "slug": "work-with-tests-in-gradle",
    "bytes": 5727,
    "sha": "bce6858d4dd912860be759876ee8ff1f9c9a9058d0726e21617d2250ee2acf45",
    "group": "testing",
    "ids": [
      "IDEA-070",
      "IDEA-084",
      "IDEA-085",
      "IDEA-086"
    ],
    "entry": "In the Gradle tool window settings, choose Run test using; then use a test gutter or context menu Run/Debug action.",
    "interaction": "Select Gradle, IntelliJ IDEA or Choose per test runner; choose coverage or debug and optionally show internal Gradle test suites.",
    "result": "The chosen runner executes the test and displays results in the Run test tab; Choose per test remembers the choice.",
    "next": "Compare runner selector, dual gutter choices, persisted per-test choice, debug script option, coverage and Run results."
  },
  {
    "slug": "work-with-tests-in-maven",
    "bytes": 7175,
    "sha": "644f621f0c531133bf06e6c610aeb59bc4cbace25ece88b50b49540502267bfe",
    "group": "testing",
    "ids": [
      "IDEA-069",
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Use the test gutter, Maven Lifecycle > test, or a Maven run configuration to launch tests.",
    "interaction": "Choose a single test or lifecycle goal, optionally delegate to Maven, skip tests in Maven settings, or attach Remote JVM Debug for Maven test debugging.",
    "result": "Maven runs the configured tests and displays output in the Run tool window, or the debugger attaches at the configured port.",
    "next": "Compare gutter and lifecycle entry, single-test configuration, skip-tests setting, Run result and remote debug sequence."
  },
  {
    "slug": "list-of-run-debug-configurations",
    "bytes": 10514,
    "sha": "e4ba0965816495ac61eb7d7404e43999507998b75d0656e3ce7368458b46459d",
    "group": "run-and-build",
    "ids": [
      "IDEA-073"
    ],
    "entry": "Open the Add Configuration template chooser in Run/Debug Configurations.",
    "interaction": "Inspect available configuration types; availability depends on installed and enabled plugins.",
    "result": "The chooser presents a template catalogue leading to type-specific configuration dialogs.",
    "next": "Compare template list, categories, plugin-dependent presence and selected template dialog."
  },
  {
    "slug": "run-debug-configuration",
    "bytes": 12161,
    "sha": "8d53fae2295366374c28ed5d6823cecb772142f07ebb58fc1bdb929c9bdce33d",
    "group": "run-and-build",
    "ids": [
      "IDEA-073"
    ],
    "entry": "Use an executable gutter/context action or Run > Edit Configurations to create a run/debug configuration.",
    "interaction": "Modify a temporary configuration, add one from a template, set parameters, launch, and optionally Store as project file.",
    "result": "A named configuration appears in run lists and can be reused or shared as a project file.",
    "next": "Compare temporary-to-permanent action, add dialog, launch popup, project-file toggle and persistence."
  },
  {
    "slug": "run-debug-gradle",
    "bytes": 17332,
    "sha": "a853f9c392c3274d5c87d37e0e7e7c5309c969e5bd1881403db4d50bc594b72d",
    "group": "run-and-build",
    "ids": [
      "IDEA-070",
      "IDEA-073"
    ],
    "entry": "Choose Add Configuration > Gradle or Modify Run Configuration on a Gradle task.",
    "interaction": "Set task names and arguments, Gradle project location, target, environment, Gradle settings, logs, coverage and Before Launch options.",
    "result": "The named configuration runs the selected task sequence and displays output in the Run tool window.",
    "next": "Compare task prefill, Insert Tasks popup, project selector, target/options, run output and sharing."
  },
  {
    "slug": "run-debug-configuration-maven",
    "bytes": 19614,
    "sha": "0a46f5d9b370dffe67d7778553780cf1bed329a286f4e856393cf1ec0eed6dce",
    "group": "run-and-build",
    "ids": [
      "IDEA-069",
      "IDEA-073"
    ],
    "entry": "Choose Add Configuration > Maven or Modify Run Configuration on a Maven goal.",
    "interaction": "Select Maven version and project, enter valid phase or goal plus arguments and profiles, then set environment, Java, logs and Before Launch options.",
    "result": "The saved configuration executes the selected Maven goals; without a valid phase or goal it is not runnable.",
    "next": "Compare goal prefill, Insert Goals popup, profile and Maven selectors, invalid goal state and run output."
  },
  {
    "slug": "work-with-gradle-tasks",
    "bytes": 14684,
    "sha": "8eded3dd16492f384395b9ca07296a6abe1126b6a5688e913e64c43db4621208",
    "group": "run-and-build",
    "ids": [
      "IDEA-070",
      "IDEA-073"
    ],
    "entry": "Open Gradle tool window and double-click or right-click a task, or press Ctrl twice for Run Anything.",
    "interaction": "Enter one or multiple task names, create or modify a task run configuration, and set a task trigger if needed.",
    "result": "Gradle runs selected tasks in the Run tool window and stores a reusable configuration when requested.",
    "next": "Compare task tree, Run Anything choices, multi-task ordering, context menu, trigger and output."
  },
  {
    "slug": "work-with-maven-goals",
    "bytes": 8811,
    "sha": "353208a624071087c1e26c5552ae70d1651cedddb2d0372e2b5dc21d38492a40",
    "group": "run-and-build",
    "ids": [
      "IDEA-069",
      "IDEA-073"
    ],
    "entry": "Open Maven Lifecycle or click Execute Maven Goal; Ctrl twice opens Run Anything.",
    "interaction": "Search recent goals, run a lifecycle goal, select several goals for a run configuration, or attach activation-phase triggers.",
    "result": "The selected goals execute in Run and reusable entries appear under Run Configurations.",
    "next": "Compare lifecycle context menu, Run Anything recents, multi-goal dialog, triggers and output."
  },
  {
    "slug": "spring-support",
    "bytes": 1795,
    "sha": "a5d0af1b761940047ee7b0b84797a12217d09c7875afecc87eecad929f897cbb",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-051",
      "IDEA-053"
    ],
    "entry": "Open Settings > Plugins and inspect enabled Spring-related plugins.",
    "interaction": "Enable Spring support and create or open a Spring project; the documented full support requires Ultimate subscription.",
    "result": "Project wizard, code highlighting, context actions, embedded documentation, navigation, debugger and run configurations become available according to edition and plugins.",
    "next": "Compare plugin/edition state, project wizard entry, contextual editor actions and resulting tool windows."
  },
  {
    "slug": "spring-support-tutorial",
    "bytes": 27713,
    "sha": "560157b7a8fd2be85b8fe1f299ec5a0e80452429da498e3cd63de50f54e01aae",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-052",
      "IDEA-053",
      "IDEA-069"
    ],
    "entry": "In a Spring Boot pom.xml, invoke New > Add Starters and add Spring Data JPA plus H2.",
    "interaction": "Sync Maven, create entity, repository and controller classes, run the Boot application, then use endpoint gutter action to create and execute HTTP requests.",
    "result": "The REST endpoint responds and the HTTP client shows the request results after the added dependencies and code are built.",
    "next": "Compare Add Starters modal, Maven sync prompt, entity and endpoint gutters, HTTP request editor and response."
  },
  {
    "slug": "spring-boot-tutorial-create-project",
    "bytes": 6550,
    "sha": "8c473bc1163e554fadfb8184080b42e41e7020331002b37d62e7ea59df57585a",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-051",
      "IDEA-073"
    ],
    "entry": "From the launch wizard choose Spring Boot under Generators.",
    "interaction": "Set project name, Java, Maven, coordinates, JDK/Java version and Jar packaging; create a controller and run the main class from its gutter.",
    "result": "The generated Spring Boot project starts and the Run tool window reports the embedded server.",
    "next": "Compare wizard page order, version validation, generated tree, gutter Run and server output."
  },
  {
    "slug": "hibernate",
    "bytes": 11884,
    "sha": "c0b0f4593f4c9101d8324d6f85b911a2fd36e86ae84e067b74f7e2671574e9a3",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-061",
      "IDEA-062",
      "IDEA-063"
    ],
    "entry": "Create a Jakarta EE project with Persistence and Hibernate, or add Hibernate to an existing Maven/Gradle build.",
    "interaction": "Sync dependencies, invoke Edit Hibernate QL Fragment for an HQL string, or execute an HQL query in JPA Console with parameter dialog.",
    "result": "Hibernate tooling edits and validates the query and console execution displays query results.",
    "next": "Compare project dependency flow, HQL fragment popup, JPA Console execute button, parameter dialog and results."
  },
  {
    "slug": "hibernate-debugger",
    "bytes": 23941,
    "sha": "b11be1cd7a77db4c67e3cbe478f66a69c994a063f6632cfc2a6460cae4cc136d",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-063",
      "IDEA-075"
    ],
    "entry": "With Hibernate 6+ and Hibernate Debugger, JPA and Database plugins enabled, start a debug session that runs Hibernate queries.",
    "interaction": "Open Debug > Console, expand highlighted SQL entries, filter suspected N+1 queries, follow invocation stack, or rerun captured HQL and SQL.",
    "result": "Console entries reveal SQL/HQL, timing, transaction and origin; selected source links jump to the query trigger.",
    "next": "Compare plugin prerequisites, collapsed log, filter popup, invocation stack navigation and rerun parameters."
  },
  {
    "slug": "working-with-the-hibernate-console",
    "bytes": 6817,
    "sha": "3eb2c78d0bd26f0217041d554b226d726e0ad0476cf844ddea63ea17ef5a67f6",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-062",
      "IDEA-063"
    ],
    "entry": "In Persistence, right-click a session factory or entity and choose JPA Console.",
    "interaction": "Write and run HQL, navigate to a class or field, and optionally select VM and Env Configuration when custom JVM options are needed.",
    "result": "A dedicated console tab executes HQL and displays results using the selected runtime options.",
    "next": "Compare Persistence context menu, console tab toolbar, HQL results, source navigation and VM popup."
  },
  {
    "slug": "code-inspection",
    "bytes": 3875,
    "sha": "b9d4ec011225f7730e9e551320dc5de69422e4bed1d8834af23f2dbd1bee3649",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-038"
    ],
    "entry": "Open Settings > Editor > Inspections or Configure Current File Analysis > Configure Inspections.",
    "interaction": "Choose an inspection and its severity/settings; return to the editor to view highlighted findings and available fixes.",
    "result": "The selected inspection profile controls how code problems are marked and presented.",
    "next": "Compare settings tree, severity editor, current-file popup, highlighted finding and quick fix."
  },
  {
    "slug": "file-and-project-wide-analysis",
    "bytes": 8667,
    "sha": "d9f9f1e57ab1b46290a3323ee6a1185dcc9f2ae6c4c0dea578d28d357ac4a663",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-038",
      "IDEA-071"
    ],
    "entry": "Open View > Tool Windows > Problems for current-file issues; install Project Wide Analysis plugin for Java project errors.",
    "interaction": "Navigate current-file problems or enable Project Errors in Problems and configure advanced analysis settings.",
    "result": "Problems displays selected findings and source navigation; the Project Errors tab aggregates Java project findings when enabled.",
    "next": "Compare current-file navigation, plugin prerequisite, Project Errors toggle, source jump and settings."
  },
  {
    "slug": "bytecode-viewer",
    "bytes": 1142,
    "sha": "3f0178c92bb5c60fcc16b34141fcd6bc8abfb8a263df0ce73e04e9d65bfb0d46",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-048"
    ],
    "entry": "Enable Bytecode Viewer plugin in Settings > Plugins, open a compiled class and choose View > Show Bytecode.",
    "interaction": "Inspect the syntax-highlighted bytecode viewer.",
    "result": "The compiled class bytecode appears in a readable viewer.",
    "next": "Compare plugin state, View menu item, bytecode tab and source-to-bytecode context."
  },
  {
    "slug": "decompiler",
    "bytes": 2294,
    "sha": "593fdf4edd4347c3769bb72f1593a54cd835a0c753d3073c6bcab4792d2bd388",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-048"
    ],
    "entry": "Enable Java Bytecode Decompiler plugin and open a compiled .class file in the editor.",
    "interaction": "Inspect the human-readable Java view without creating a .java file.",
    "result": "The editor shows decompiled source while the original compiled file remains the opened artifact.",
    "next": "Compare class open, editor label/content, navigation from decompiled source and file persistence."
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
  'idea-official-body-review-addendum-107'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 365) throw new Error(`Expected 365 prior unique reviewed topics, found ${priorUrls.size}.`);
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
  '# IntelliJ 공식 본문 검토 0.108', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-108.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')} | ${entry.nextSameInputCheck} |`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 20개 모두 **0**이다.', '',
  'JUnit과 TestNG의 선택 범위, Gradle 테스트 실행기 선택, Maven 목표 실행, Hibernate 디버거의 플러그인 조건과 로그 출처 추적을 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-108.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-108.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-108.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
