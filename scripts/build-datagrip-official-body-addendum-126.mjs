#!/usr/bin/env node
// Reproducible, documentation-only DataGrip 2026.3 body review. No application input.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const slugs = [
  'confirm-drop-dialog',
  'customize-actions-menus-and-toolbars',
  'project-analysis',
  'configuring-scopes-and-file-colors',
  'reporting-connection-issues',
  'reporting-database-objects-list-in-the-database-tree-is-not-accurate',
  'generating-code',
  'notifications',
  'code-structure',
  'creating-custom-inspections',
  'invalidate-caches',
  'lightedit-mode',
  'managing-plugins',
  'multicursor',
  'repair-ide',
  'run-debug-multiple',
  'saving-and-reverting-changes',
  'search-templates',
  'settings-quick-lists',
  'spellchecking',
  'sticky-lines',
  'structural-search-and-replace',
  'using-macros-in-the-editor',
  'print',
  'settings-updates',
];
const officialBase = 'https://www.jetbrains.com/help/datagrip/2026.3/';
// Values are paraphrases of the linked official article bodies. Null means that
// the article does not state the behavior, not that the product lacks it.
// Tuple: entry, action, popup/dialog, cancel, error, success, restart/persistence, applicability.
const facts = {
  'confirm-drop-dialog': [
    'Database Explorer object context menu > Object Actions > Drop, or Delete.',
    'Set SQL generation options, optionally edit the preview, then choose OK or Open query in console.',
    'Confirm Drop dialog with qualification, IF EXISTS, CASCADE, reformat and editable Preview.',
    null, null,
    'OK executes the previewed DROP statements; the console button copies statements into a query console.',
    null, 'Database objects; generated syntax and available options depend on the connected dialect.',
  ],
  'customize-actions-menus-and-toolbars': [
    'Settings > Appearance & Behavior > Menus and Toolbars, or toolbar context menu > Customize Toolbar.',
    'Add, remove, reorder, restore or assign icons to actions; View > Appearance also controls toolbar, main menu and bars.',
    'Menus and Toolbars settings and Customize Main Toolbar dialog; icon and project-color pickers.',
    null, null,
    'OK saves the changed menu or toolbar layout; pinned tool window icons and action locations change.',
    'The article says OK saves changes; behavior after full restart is not specified.',
    'Workbench UI; independent of database provider, with Windows/Linux main-menu controls.',
  ],
  'project-analysis': [
    'Open or clone a project, change plugins or branches, or make a large external file update.',
    'Click status-bar progress to inspect Processes; pause/resume only the analyzing phase.',
    'Processes dialog with scanning and analyzing tasks and progress.',
    'Scanning cannot pause or cancel; analyzing can pause/resume but cannot cancel.',
    'Smart features can be temporarily unavailable or partial while analysis runs.',
    'Status-bar progress clears when analysis completes and smart features become ready.',
    'Exclusions affect future analysis; cache invalidation can restart analysis.',
    'Project files and SQL analysis; independent of a live database connection.',
  ],
  'configuring-scopes-and-file-colors': [
    'Settings > Appearance & Behavior > Scopes or File Colors (Ctrl+Alt+S).',
    'Create local/shared scopes with include/exclude patterns; associate and order colors for tabs, Files and search.',
    'Scope name dialog, pattern editor, scope/color list and custom color picker.',
    null, null,
    'Applied scopes filter supported actions and color matching files; the last matching scope color wins.',
    'Local scope settings stay in IDE configuration; shared scopes and colors are stored under .idea.',
    'Project files; independent of database provider.',
  ],
  'reporting-connection-issues': [
    'Data source context menu > Diagnostics > Show JDBC Log Settings.',
    'Enable driver logging, set level/path or custom java.util.logging configuration, save and retry connection.',
    'JDBC Log Settings dialog with Enabled, level, extra path, Browse and Custom configuration.',
    null, null,
    'A connection attempt writes a driver log to a location determined by driver logging capabilities.',
    null,
    'JDBC driver dependent; log path and java.util.logging support vary by driver.',
  ],
  'reporting-database-objects-list-in-the-database-tree-is-not-accurate': [
    'Data source context menu > Diagnostics > Generate Introspector Diagnostic Files.',
    'Generate three diagnostic files and click the completion notification link to open their directory.',
    'Diagnostic information collected notification; no input dialog is described.',
    null, null,
    'Creates dataSource.txt, introspector.txt and model.xml for a metadata introspection issue.',
    null,
    'Introspected data sources; content is connection and provider dependent.',
  ],
  'generating-code': [
    'Code > Generate (Alt+Insert), or selected table/view > Tools > Scripted Extensions > Generate POJOs.groovy.',
    'Choose a database entity from the popup, or choose a folder for generated Java POJO files.',
    'Generate popup and Java output-directory browser.',
    null, null,
    'Selected entity code or Java classes for selected tables/views are generated.',
    'Generated files remain in the chosen directory; generator-setting persistence is not specified.',
    'Entity choices depend on SQL dialect; POJO route applies to table/view selections.',
  ],
  'notifications': [
    'Settings > Appearance & Behavior > Notifications, or View > Tool Windows > Notifications.',
    'Select event-group balloon mode, sound, location and Timeline visibility; dismiss/restore suggestions.',
    'Notification balloon, event-group settings and Notifications tool window with Timeline.',
    'Balloon may be disabled or dismissed; Sticky balloon remains until closed.',
    'Error or important suggestion is marked with a red dot.',
    'Events appear according to the selected popup mode and can be read in Timeline.',
    'Timeline entries remain until cleared manually or project is reopened.',
    'IDE events; some groups require a corresponding tool window. Provider independent.',
  ],
  'code-structure': [
    'View > Tool Windows > Structure (Alt+7), or Navigate > File Structure (Ctrl+F12).',
    'Filter/sort and choose a structure item; the tool window can execute a SQL statement.',
    'Structure tool window or File Structure popup with narrowing on typing.',
    'Selecting an item closes the popup; Escape outcome is not specified.',
    null,
    'Enter/click navigates to the selected element; a statement context action executes it.',
    null,
    'Current file, SQL console or data editor; statement groups and table columns depend on context.',
  ],
  'creating-custom-inspections': [
    'Settings > Editor > Inspections, or Ctrl+Alt+Shift+H > Configure Inspections.',
    'Select a profile, add structural search or replace inspection, define template, name, tooltip and severity.',
    'Custom inspection template dialog and Structural Search Inspection details dialog.',
    null, null,
    'New inspection appears under Structural search and highlights matching code or suggests replacement.',
    'Stored in the selected inspection profile; exact restart behavior is not specified.',
    'Supported source languages and template contexts; SQL context must be checked separately.',
  ],
  'invalidate-caches': [
    'Find Action (Ctrl+Shift+A) > Invalidate Caches.',
    'Choose optional filesystem/Local History, VCS or embedded-browser cache deletion, then restart.',
    'Invalidate Caches dialog with optional deletion choices and two restart actions.',
    'Just Restart leaves caches and optional selected data intact.',
    null,
    'Invalidate and Restart removes selected caches after restart; caches rebuild when projects reopen.',
    'Deletion applies only after restart and covers all projects used in this IDE version.',
    'IDE-wide; independent of database provider.',
  ],
  'lightedit-mode': [
    'Open a file through the OS association or launcher -e/--edit, optionally with --wait.',
    'Edit and save without a project; Access full IDE opens the file in a project.',
    'LightEdit window, autosave status popup and project chooser when the file has no project.',
    '--wait returns after the LightEdit file is closed; unsaved-close prompt is not specified.',
    'Code completion and code navigation are unavailable in LightEdit.',
    'Basic editing, line navigation, folding, encoding and reformatting remain available.',
    'Autosave is selectable in the status bar; other persistence details are not specified.',
    'Local files; no database connection required.',
  ],
  'managing-plugins': [
    'Settings > Plugins (Ctrl+Alt+S).',
    'Search Marketplace/custom repositories, install disk archive, enable/disable/update, and configure required plugins.',
    'Plugins settings, plugin detail, archive picker, Custom Plugin Repositories and requirement notice.',
    null,
    'Missing, disabled or outdated required plugin produces a project notification; unknown update source stops auto-update.',
    'Installed/enabled plugin becomes available; an updated plugin may require IDE restart.',
    'Restart when prompted; required plugin list is stored in .idea/externalDependencies.xml.',
    'Plugin ecosystem and project technology dependent; database driver/provider functionality can be plugin supplied.',
  ],
  'multicursor': [
    'Editor Alt+Shift+click, Alt+J, Ctrl+Alt+Shift+J or column selection Alt+Shift+Insert.',
    'Add/remove carets, select occurrences or rectangular ranges, then type/copy/paste at all carets.',
    'Multiple carets and selections in the editor; no dialog for the core action.',
    'Escape removes all but the primary caret.',
    'Default limit is 1000 carets; behavior when exceeded is not specified.',
    'Typing and compatible editor actions apply to each caret; overlapping selections merge.',
    'Column selection mode is per tab and resets when the tab is reopened.',
    'Text editor; independent of database provider.',
  ],
  'repair-ide': [
    'Find Action (Ctrl+Shift+A) > Repair IDE, or file context menu > Repair IDE on File.',
    'Refresh file system, rescan indexes, reopen/resync, then optionally drop indexes; stop after a successful step.',
    'Stepwise recovery notification with Everything Works Now, next step and More actions.',
    'Everything Works Now ends the recovery after any step.',
    'If recovery fails, More offers Invalidate Caches and Restart.',
    'Current project or selected-file caches are repaired without a full IDE restart in earlier steps.',
    'Last optional invalidation/restart affects all projects; earlier repair is current-project scoped.',
    'IDE/project files; independent of database provider.',
  ],
  'run-debug-multiple': [
    'Run > Edit Configurations, or Alt+Shift+F10 then 0.',
    'Add a Compound target for parallel configurations, or add ordered Before Launch tasks for sequential prerequisites.',
    'Run/Debug Configurations dialog with Compound list and Before Launch task editor.',
    null, null,
    'Compound targets launch without guaranteed order; Before Launch runs another configuration and waits for it.',
    'Store as project file makes a compound configuration shareable; other persistence is not specified.',
    'Run configurations; a Before Launch task can disconnect a data source.',
  ],
  'saving-and-reverting-changes': [
    'File > Save All (Ctrl+S), Settings > System Settings, or Tools > Actions on Save.',
    'Set idle/application-switch autosave triggers and reformat-on-save scope; use Undo or Local History to revert.',
    'Autosave/Actions on Save settings; modified-tab marker is optional.',
    'Undo (Ctrl+Z) reverts the most recent edit; exact canceled-save outcome is not described.',
    null,
    'Eligible modified files are saved automatically or explicitly, and selected Actions on Save run.',
    'Settings are applied to current or newly created projects as configured; exact restart result is not stated.',
    'Project files and query text; independent of connected database provider.',
  ],
  'search-templates': [
    'Structural Search or Replace dialog > existing templates and variable modifier panel.',
    'Define $variable$ count, reference, type, text/regex or Groovy script constraints.',
    'Template picker and modifier editor; SQL context disambiguates expression, type and clause patterns.',
    null, null,
    'The syntax-aware search narrows results to matches satisfying variable constraints.',
    'Saved template sharing is covered by the structural search article, not this modifier reference.',
    'SQL grammar and type inference depend on dialect; script constraints execute in the IDE search context.',
  ],
  'settings-quick-lists': [
    'Settings > Appearance & Behavior > Quick Lists (Ctrl+Alt+S).',
    'Create/rename/delete a list, add and reorder actions/separators; bind a shortcut in Keymap.',
    'Quick Lists settings, Add Actions to Quick List dialog and resulting numbered action popup.',
    null, null,
    'Invoking the assigned shortcut opens the configured action list at current focus.',
    'Settings retention after restart is not specified in this article.',
    'IDE actions and keyboard focus; provider independent.',
  ],
  'spellchecking': [
    'Editor typo > Alt+Enter, Settings > Editor > Natural Languages > Spelling, or Run Inspection by Name.',
    'Correct a typo, rename an identifier, accept/suppress a word, configure dictionaries, or run a scoped inspection.',
    'Alt+Enter intention popup, spelling settings and Run Typo scope dialog; results open in Problems.',
    'Ctrl+Z removes an accidentally accepted word from the dictionary.',
    null,
    'Corrected text/identifier references change, accepted words stop highlighting, scoped findings appear in Problems.',
    'Project dictionary files under .idea can be shared; restart behavior is not specified.',
    'SQL comments/strings/identifiers plus other supported text and commit messages; provider independent.',
  ],
  'sticky-lines': [
    'Sticky-line or gutter context menu, or Settings > Editor > General > Sticky Lines.',
    'Set maximum visible parent lines, disable globally/per language, or adjust colors.',
    'Editor sticky lines and configuration settings; default maximum is five.',
    null, null,
    'Parent statement remains visible while scrolling; clicking the sticky line navigates to it.',
    'Settings retention after restart is not specified.',
    'Editor language/structure dependent, including SQL where supported; provider independent.',
  ],
  'structural-search-and-replace': [
    'Edit > Find > Search Structurally or Replace Structurally.',
    'Choose language, pattern variables, modifiers, SQL context/scope/target; Find, preview or replace matches.',
    'Structural Search/Replace dialog and Find tool window with per-result/all-result replacement controls.',
    null, null,
    'Syntax-aware matches highlight in editor; selected replacements alter the matched source.',
    'Templates can be saved to IDE or project and shared as XML via clipboard.',
    'SQL syntax and context dependent; search can select file type/dialect and source scope.',
  ],
  'using-macros-in-the-editor': [
    'Find Action (Ctrl+Shift+A) > Start Macro Recording / Stop Macro Recording.',
    'Record editor actions, name or leave temporary, play back, edit, bind shortcut or export settings.',
    'Recording indicator, Enter Macro Name dialog, Macros popup and Edit Macros dialog.',
    'A blank name keeps a temporary macro; cancellation behavior of recording is not described.',
    'Button clicks and navigation to popups, tool windows, menus or dialogs cannot be recorded.',
    'Recorded in-file editor actions replay at current caret.',
    'Named macros can be exported with IDE settings; temporary macro lifetime is not specified.',
    'Editor actions only; provider independent.',
  ],
  'print': [
    'File > Print from an editor, Files selection or selected text.',
    'Choose file/selection/directory, layout/header/footer/advanced options, then Print or system PDF output.',
    'DataGrip Print dialog followed by system Print dialog.',
    null, null,
    'Selected code, database object source or directory files are printed or saved as PDF.',
    'Output file persists; preference persistence is not specified.',
    'Printable files and database object source; the object source depends on provider.',
  ],
  'settings-updates': [
    'Settings > Appearance & Behavior > System Settings > Updates (Ctrl+Alt+S).',
    'Choose automatic check channel, Check Now, or view/edit ignored updates.',
    'Updates settings page with channel, Check Now and ignored-update list.',
    'Ignoring an update prevents it from being suggested until removed from the ignored list.',
    null,
    'Page shows current version and whether a newer version is available.',
    'Ignored updates remain on the list until removed; installation/restart behavior is covered elsewhere.',
    'Standalone application update channel; database provider independent.',
  ],
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const decode = text => text.replace(/&(?:nbsp|amp|lt|gt|quot|apos|#(\d+)|#x([\da-f]+));/gi, (all, dec, hex) => {
  if (dec) return String.fromCodePoint(Number.parseInt(dec, 10));
  if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
  return { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }[all.toLowerCase()] ?? all;
});
const articleText = html => {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  if (!article) throw new Error('Official HTML has no article element');
  return decode(article
    .replace(/<(?:script|style|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|svg)>/gi, '')
    .replace(/<\/(?:p|h[1-6]|li|tr|div|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\t ]+/g, ' ')
    .replace(/ *\n */g, '\n'))
    .split('\n').map(x => x.trim()).filter(Boolean).join('\n');
};
async function fetchArticle(slug) {
  const url = officialBase + slug + '.html';
  const response = await fetch(url, { headers: { 'user-agent': 'Rocketbrain clean-room documentation census/126' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`${url}: ${response.status} ${response.headers.get('content-type')}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const html = bytes.toString('utf8');
  return { slug, url, bytes: bytes.length, sha256: sha256(bytes), text: articleText(html) };
}
async function limitedMap(items, limit, fn) {
  const results = Array(items.length);
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const position = index++;
      results[position] = await fn(items[position]);
    }
  }));
  return results;
}

const args = process.argv.slice(2);
if (args[0] === '--inspect') {
  const requested = args.slice(1);
  if (!requested.length || requested.some(slug => !slugs.includes(slug))) throw new Error('Specify selected topic slugs after --inspect');
  for (const row of await limitedMap(requested, 4, fetchArticle)) {
    process.stdout.write(`\n### ${row.slug} (${row.bytes} bytes; ${row.sha256})\n${row.text}\n`);
  }
} else if (args[0] === '--fetch-meta') {
  const result = await limitedMap(slugs, 4, fetchArticle);
  process.stdout.write(JSON.stringify(result.map(({ slug, url, bytes, sha256 }) => ({ slug, url, bytes, sha256 })), null, 2) + '\n');
} else {
  const [overlay, triage, screenContracts, canonicalWorkflowShard] = await Promise.all([
    readFile(path.join(root, 'docs/datagrip-official-topic-overlay-20261205.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'docs/datagrip-p0-topic-triage-20261202.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'docs/datagrip-six-screen-contracts-125.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json'), 'utf8').then(JSON.parse),
  ]);
  const noDirect = overlay.topics.filter(topic => topic.directRequirementIds.length === 0);
  if (slugs.length !== 25 || new Set(slugs).size !== 25 || Object.keys(facts).length !== 25) {
    throw new Error('The reviewed 25-topic selection and facts must be one-to-one');
  }
  if (noDirect.length !== 474) throw new Error(`Expected 474 exact-URL gaps, found ${noDirect.length}`);
  const topicBySlug = new Map(overlay.topics.map(topic => [topic.slug, topic]));
  const groupById = new Map(triage.newIndependentCandidates.map(group => [group.id, group]));
  const canonicalById = new Map(canonicalWorkflowShard.items.map(group => [group.id, group]));
  const screenByTopic = new Map(screenContracts.screens.map(screen => [screen.topic, screen]));
  const build = metadata => {
    const rows = metadata.map(({ slug, url, bytes, sha256, text, articleTextCharacters }) => {
      const topic = topicBySlug.get(slug + '.html');
      if (!topic || topic.url !== url || topic.category.verdict !== 'new-independent-flow' || topic.directRequirementIds.length) {
        throw new Error(`${slug}: not an unlinked independent-flow topic in the frozen overlay`);
      }
      if (!Number.isSafeInteger(bytes) || bytes <= 0 || !/^[a-f0-9]{64}$/.test(sha256)) {
        throw new Error(`${slug}: source byte/hash evidence is incomplete`);
      }
      const tuple = facts[slug];
      if (!Array.isArray(tuple) || tuple.length !== 8) throw new Error(`${slug}: missing authored body findings`);
      const group = groupById.get(topic.triageTarget);
      if (!group) throw new Error(`${slug}: triage candidate group missing`);
      const canonicalGroup = canonicalById.get(group.id);
      if (!canonicalGroup || !canonicalGroup.provenance?.officialUrls?.includes(url)) {
        throw new Error(`${slug}: exact URL and group ID missing from full canonical workflow ledger`);
      }
      const screen = screenByTopic.get(topic.slug);
      return {
        slug: topic.slug,
        title: topic.title.replace(/ \| DataGrip Documentation$/, ''),
        source: {
          url,
          format: 'official-html',
          utf8Bytes: bytes,
          sha256,
          matchesPriorRecordedSha256: sha256 === topic.priorBodyReview.officialHtmlSha256,
          priorReviewScope: topic.priorBodyReview.scope ?? null,
          articleTextCharacters: text?.length ?? articleTextCharacters ?? null,
        },
        documented: Object.fromEntries([
          'entry', 'action', 'popupOrDialog', 'cancel', 'error', 'success',
          'restartOrPersistence', 'providerApplicability',
        ].map((name, index) => [name, tuple[index]])),
        mapping: {
          directRequirementIds: [],
          existingCandidateGroupId: group.id,
          existingCanonicalWorkflowGroupId: canonicalGroup.id,
          existingCandidatePriority: group.priority,
          existingCandidateCheckpoints: group.acceptanceCheckpoints,
          existingScreenCandidateIds: topic.screenCandidateIds,
          existingScreenContractId: screen?.id ?? null,
          existingScreenSourceAssessment: screen?.sourceAssessment ?? null,
        },
        gaps: {
          exactOfficialUrlInCanonicalRequirement: 'present-in-workflow-group',
          directRequirementIdsInEarlierTopicOverlay: 'absent',
          sourceImplementationAuditThisTranche: 'not-performed',
          originalInstalledInteraction: 'not-observed',
          rocketbrainInstalledInteraction: 'not-observed',
          pairedAcceptance: 'not-accepted',
        },
      };
    });
    return {
      schemaVersion: 1,
      asOf: '2026-12-06',
      product: 'DataGrip 2026.3',
      scope: 'Deterministic 25-topic body rereview of topics without direct IDs in the earlier topic overlay; full canonical workflow groups already contain their exact URLs.',
      officialBodyFormat: 'HTML; official .md and .html.md variants for confirm-drop-dialog returned HTTP 404 on 2026-12-06.',
      method: 'Re-fetch exact official HTML bytes, extract the article body, paraphrase user-visible behavior, then join existing candidate groups and six prior source-screen contracts. No original binary, private source, GUI input or server credentials were read.',
      selection: {
        sourceOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
        sourceTriage: 'docs/datagrip-p0-topic-triage-20261202.json',
        sourceScreenContracts: 'docs/datagrip-six-screen-contracts-125.json',
        order: slugs.map(slug => slug + '.html'),
        priorOfficialTopics: overlay.topics.length,
        priorBodyReviewed: overlay.counts.previouslyRecordedBodyReviewed,
        priorWithoutDirectRequirementUrl: noDirect.length,
        priorWithoutDirectRequirementUrlScope: 'earlier topic overlay directRequirementIds only; full canonical workflow groups already link the selected URLs',
      },
      counts: {
        selected: rows.length,
        liveOfficialBodiesFetched: rows.filter(row => row.source.articleTextCharacters !== null).length,
        currentHashMatchesPrior: rows.filter(row => row.source.matchesPriorRecordedSha256).length,
        mappedToExistingCandidateGroup: rows.filter(row => row.mapping.existingCandidateGroupId).length,
        mappedToExistingCanonicalWorkflowGroup: rows.filter(row => row.mapping.existingCanonicalWorkflowGroupId).length,
        exactOfficialUrlsAlreadyInCanonicalWorkflowGroups: rows.filter(row => row.gaps.exactOfficialUrlInCanonicalRequirement === 'present-in-workflow-group').length,
        mappedToPriorScreenContract: rows.filter(row => row.mapping.existingScreenContractId).length,
        exactCanonicalRequirementLinksAdded: 0,
        originalInstalledInteractions: 0,
        rocketbrainInstalledInteractions: 0,
        pairedAccepted: 0,
      },
      interpretation: 'This adds article-body detail and current hashes for 25 already URL-linked canonical workflow groups. No new contract or installed acceptance is inferred.',
      rows,
    };
  };
  const renderMarkdown = model => {
    const lines = [
      '# DataGrip 2026.3 공식 본문 추가 조사 126',
      '',
      `기존 공식 HTML 주제 ${model.selection.priorOfficialTopics}개 중 앞선 주제 오버레이의 직접 ID가 빈 ${model.selection.priorWithoutDirectRequirementUrl}개에서, 독립 흐름 ${model.counts.selected}개를 고정 순서로 다시 읽었다. 이 빈 직접 ID는 전체 정식 요구사항 원장의 URL 공백을 뜻하지 않는다. 원문은 DataGrip 2026.3 공식 HTML이며 각 행의 URL·UTF-8 바이트 수·SHA-256은 [JSON](datagrip-official-body-addendum-126.json)에 있다. 공식 Markdown 경로 두 형태는 404여서 HTML 본문을 사용했다.`,
      '',
      `25개 모두 기존 정식 워크플로 그룹 ID와 정확한 공식 URL이 이미 연결돼 있다. 기존 125 화면 계약 연결은 ${model.counts.mappedToPriorScreenContract}개다. 이 조사는 본문 근거와 분기 설명을 보충했으며 새 계약·URL은 추가하지 않았다. 원본과 Rocketbrain 설치본 입력·비교 수락은 각각 0개다.`,
      '',
      '| 공식 문서 | 기존 정식 워크플로 그룹 | 기존 화면 계약 | 적용 범위 |',
      '| --- | --- | --- | --- |',
    ];
    for (const row of model.rows) {
      lines.push(`| [${row.title}](${row.source.url}) | ${row.mapping.existingCandidateGroupId} | ${row.mapping.existingScreenContractId ?? '—'} | ${row.documented.providerApplicability} |`);
    }
    lines.push('', '## 판정 기준', '',
      'JSON의 `documented`는 공식 본문을 의역한 관찰 가능 동작이다. `null`은 문서가 그 결과를 명시하지 않았다는 뜻이다. `mapping`은 기존 정식 워크플로 그룹·화면 계약의 위치이며 기능 구현이나 설치본 동등성 판정이 아니다.',
      '',
      '잠금 해제 알림 이후 Craft Anything CLI로 원본과 Rocketbrain 설치본에 같은 입력을 넣어 진입·활성 조건·창·취소·오류·성공·재시작을 별도로 비교해야 한다. 그때까지 이 25개는 수락 관문으로 세지 않는다.',
      '',
    );
    return lines.join('\n');
  };
  const jsonPath = path.join(root, 'docs/datagrip-official-body-addendum-126.json');
  const mdPath = path.join(root, 'docs/datagrip-official-body-addendum-126.md');
  if (args[0] === '--write') {
    const fetched = await limitedMap(slugs, 4, fetchArticle);
    const model = build(fetched);
    await writeFile(jsonPath, JSON.stringify(model, null, 2) + '\n');
    await writeFile(mdPath, renderMarkdown(model));
    process.stdout.write(JSON.stringify(model.counts) + '\n');
  } else if (args[0] === '--rewrite-stored') {
    const stored = JSON.parse(await readFile(jsonPath, 'utf8'));
    const model = build(stored.rows.map(row => ({
      slug: row.slug.replace(/\.html$/, ''), url: row.source.url,
      bytes: row.source.utf8Bytes, sha256: row.source.sha256,
      articleTextCharacters: row.source.articleTextCharacters,
    })));
    await writeFile(jsonPath, JSON.stringify(model, null, 2) + '\n');
    await writeFile(mdPath, renderMarkdown(model));
    process.stdout.write(JSON.stringify(model.counts) + '\n');
  } else if (args[0] === '--check' || args[0] === '--verify-live') {
    const storedText = await readFile(jsonPath, 'utf8');
    const stored = JSON.parse(storedText);
    const rebuilt = build(stored.rows.map(row => ({
      slug: row.slug.replace(/\.html$/, ''), url: row.source.url,
      bytes: row.source.utf8Bytes, sha256: row.source.sha256,
      articleTextCharacters: row.source.articleTextCharacters,
    })));
    if (storedText !== JSON.stringify(rebuilt, null, 2) + '\n') throw new Error('JSON differs from reproducible model');
    if (await readFile(mdPath, 'utf8') !== renderMarkdown(rebuilt)) throw new Error('Markdown differs from reproducible model');
    if (args[0] === '--verify-live') {
      const live = await limitedMap(slugs, 4, fetchArticle);
      for (let i = 0; i < live.length; i++) {
        const expected = stored.rows[i].source;
        if (live[i].sha256 !== expected.sha256 || live[i].bytes !== expected.utf8Bytes || live[i].text.length !== expected.articleTextCharacters) {
          throw new Error(`${slugs[i]}: official HTML changed since the recorded body review`);
        }
      }
    }
    process.stdout.write(`${args[0]} passed: ${stored.rows.length} topics\n`);
  } else {
    throw new Error('Use --write, --rewrite-stored, --check, --verify-live, --inspect <slugs>, or --fetch-meta');
  }
}
