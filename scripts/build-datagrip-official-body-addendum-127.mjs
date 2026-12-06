#!/usr/bin/env node
// Public documentation only. No product binary, GUI, private source or credentials.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const officialBase = 'https://www.jetbrains.com/help/datagrip/2026.3/';
const jsonPath = path.join(root, 'docs/datagrip-official-body-addendum-127.json');
const markdownPath = path.join(root, 'docs/datagrip-official-body-addendum-127.md');
// Tuple: slug, entry, action, popup/setting, cancel, error, success, persistence, applicability.
// Null means the cited article does not specify the branch.
const facts = [
  ['accessibility', 'First launch screen-reader suggestion, Settings > Appearance & Behavior > Accessibility, or View > Appearance > Zoom IDE.', 'Enable screen-reader support or adjust zoom, contrast, sound, fonts and keyboard focus.', 'First-launch enable prompt; Accessibility settings; Zoom IDE popup.', null, null, 'Selected accessibility controls change UI appearance, focus behavior or event sounds.', 'Settings are saved with OK; individual restart behavior is not specified.', 'IDE-wide Windows, macOS and Linux UI; screen-reader integrations differ by OS.'],
  ['add-edit-filter', 'Settings > Editor > TODO > Filters > Add or Edit.', 'Name a filter and select the TODO patterns it includes.', 'Add/Edit Filter dialog with Name and pattern checkboxes.', null, null, 'Accepted filter becomes selectable for TODO results.', null, 'Project source comments; no database provider dependency.'],
  ['add-edit-pattern-dialog', 'Settings > Editor > TODO > Patterns > Add or Edit.', 'Enter a TODO regular expression and choose icon, case sensitivity and visual style.', 'Add/Edit Pattern dialog with regex, icon, font, colors, error stripe and effects.', null, null, 'Accepted pattern defines which valid source comments are recognized as TODO items.', null, 'Supported file comment syntax; no database provider dependency.'],
  ['code-folding-settings', 'Settings > Editor > General > Code Folding.', 'Choose arrow visibility and which fragments fold when a file is first opened.', 'Code Folding settings page with Show code folding arrows and Fold by default.', null, null, 'Newly opened editor files use the selected folding and gutter-arrow behavior.', null, 'Editor file types with foldable structure; provider independent.'],
  ['customizing-profiles', 'Settings > Editor > Inspections, or Ctrl+Alt+Shift+H > Configure Inspections.', 'Duplicate or restore a profile, copy it between IDE/project levels, or import/export it.', 'Inspection profile dropdown, actions menu and import/export file picker.', null, null, 'Editor analysis uses the selected profile; project profile can be shared via VCS.', 'IDE profiles live in configuration; project profiles under .idea/inspectionProfiles.', 'Supported source inspections; SQL-specific profile effects require separate validation.'],
  ['documentation-tool-window', 'Quick Documentation Ctrl+Q twice, popup > Open in Documentation Tool Window, or View > Tool Windows > Documentation.', 'Browse documentation history, F4 to source, configure popup-first, mouse hover, font, view mode and docking.', 'Quick Documentation popup followed by Documentation tool window and its settings menu.', 'Close All closes the tool window and its tabs; other cancellation is unspecified.', null, 'Documentation for code symbols, database objects or cell values appears in the tool window.', 'Popup-first and hover settings persist through IDE settings; exact restart behavior is unspecified.', 'Context-sensitive; database object and cell details depend on provider and value.'],
  ['inlay-hints', 'Right-click a visible hint, Alt+Enter on a hint, Settings > Editor > Inlay Hints, or Find Action > Toggle Inlay Hints Globally.', 'Show/hide hint categories and styles; SQL parameter and JOIN cardinality hints vary by context.', 'Hint context menu, intention popup, Inlay Hints settings and color-scheme settings.', null, null, 'Enabled hints appear inline; SQL parameter hints work in query consoles rather than injected SQL.', 'Selected settings persist; exact restart behavior is unspecified.', 'Language/plugin dependent; SQL context and schema metadata affect available hints.'],
  ['language-and-region', 'First-start region prompt or Settings > Appearance & Behavior > System Settings > Language and Region.', 'Choose UI language or region; Get More Languages opens a language-pack installation path.', 'Initial region prompt and Language/Region settings lists.', null, null, 'Available language packs change UI language; region changes service/proxy behavior where supported.', 'Language packs are plugins; exact restart requirement is not stated in this article.', 'IDE-wide; bundled Chinese, Korean and Japanese packs may be disabled.'],
  ['menus-and-toolbars-appearance-settings', 'Settings > Appearance & Behavior > Menus and Toolbars.', 'Expand an action tree; add, remove, reorder, assign an icon or restore actions.', 'Menus and Toolbars settings, Add Action, Choose Action Icon and Restore Actions dialogs.', 'Restore Actions discards custom changes for selected or all items.', null, 'Changed actions occupy the configured menu or toolbar positions after settings are applied.', 'Settings persistence is implied; restart behavior is not specified.', 'Workbench UI independent of database provider.'],
  ['plugins-settings', 'Settings > Plugins.', 'Browse Installed, Bundled, Suggested and Marketplace; install from disk/repository, update, enable or disable.', 'Plugins settings, filters, repository, proxy, certificate and local archive dialogs.', null, null, 'Installed/enabled plugins add their supported capabilities.', 'Some plugin operations require restart; automatic update can apply on restart.', 'Available providers and editor languages may depend on installed plugins.'],
  ['settings-accessibility', 'Settings > Appearance & Behavior > Accessibility.', 'Set UI zoom, contrast scrollbars, color adjustment, screen-reader announcements and event sounds.', 'Accessibility settings with Vision, Screen reader mode and Sound signals sections.', null, null, 'Saved settings change displayed UI and audible event behavior.', null, 'IDE-wide; announcement modes differ by OS.'],
  ['settings-file-colors', 'Settings > Appearance & Behavior > File Colors.', 'Enable file colors in tabs, Files and search; add, remove and reorder scope/color associations.', 'File Colors settings with Manage Scopes, color picker and local/shared association list.', null, null, 'Files in matched scopes show the configured colors in enabled UI areas.', 'Shared associations are stored under .idea/fileColors.xml; local associations stay personal.', 'Project files and search results; provider independent.'],
  ['settings-required-plugins', 'Settings > Appearance & Behavior > Required Plugins.', 'Add, edit or remove a required plugin and optional minimum/maximum versions.', 'Required Plugins settings and Add/Edit required plugin dialog.', null, null, 'Project records required-plugin constraints for later availability checks.', 'Required-plugin settings are project scoped; exact restart behavior is unspecified.', 'Project technologies and provider extensions depend on plugin availability.'],
  ['settings-scopes', 'Settings > Appearance & Behavior > Scopes.', 'Add local/shared file scopes, write patterns, include/exclude tree items, copy or reorder scopes.', 'Scopes settings with pattern editor, project tree and scope action toolbar.', null, 'Incorrect or empty patterns show Syntax Error and cannot be stored.', 'Valid named scope can restrict supported search and visual file grouping.', 'Local scopes stay personal; shared scopes are kept with project configuration.', 'Project files and folders; provider independent.'],
  ['settings-smart-keys-html-css', 'Settings > Editor > General > Smart Keys > HTML/CSS.', 'Control closing tags, required attributes, paired-tag edits, quotes and CSS double-click selection.', 'HTML/CSS Smart Keys settings page.', null, null, 'Typing or double-clicking follows selected HTML/XML/CSS options.', null, 'HTML/XML files and HTML injected into SQL where supported; plugin/language dependent.'],
  ['settings-smart-keys-json', 'Settings > Editor > General > Smart Keys > JSON.', 'Control comma insertion, pasted-fragment commas/escaping, quoted property names and colon placement.', 'JSON Smart Keys settings page.', null, null, 'Typing and paste in JSON follow enabled assistance options.', null, 'JSON files or JSON language contexts; provider independent.'],
  ['settings-smart-keys-markdown', 'Install/enable Markdown plugin, then Settings > Editor > General > Smart Keys > Markdown.', 'Control table reformatting, table-cell navigation, list indentation/numbering, drag-and-drop links and emphasis style.', 'Markdown Smart Keys settings; Plugins page if Markdown support is absent.', null, null, 'Markdown typing, Enter, Tab, Shift+Enter and drag/drop follow selected options.', 'Markdown plugin may request IDE restart after installation.', 'Markdown plugin dependent; no database provider dependency.'],
  ['settings-smart-keys', 'Settings > Editor > General > Smart Keys.', 'Set Home/End, pair insertion, CamelHumps, surround selection, multicaret, Enter, Backspace and paste/reformat behavior.', 'Smart Keys settings; second reformat can show a confirmation dialog.', 'The second reformat confirmation can be controlled with Do not ask again; explicit cancel outcome is unspecified.', null, 'Editor input follows each selected smart-key rule.', 'Settings persistence after restart is not stated in this article.', 'Editor language and code-style dependent; provider independent.'],
  ['settings-todo', 'Settings > Editor > TODO.', 'Enable multiline TODO comments; add, edit, remove regex patterns and filters with keyboard or buttons.', 'TODO settings with Patterns, Filters and Add/Edit dialogs.', null, null, 'Saved patterns and filters change recognized TODO items and tool-window filtering.', 'Settings retention after restart is not specified.', 'Supported source comment syntax; provider independent.'],
  ['todo-tool-window', 'View > Tool Windows > TODO.', 'Switch Project, Current File, Scope Based or Default Changelist tabs; filter, preview, navigate and group TODO results.', 'TODO tool window with tabs, toolbar, source preview and item context menu.', 'Navigation with Single Click can be disabled; other cancellation is unspecified.', null, 'Click/double-click/F4 opens the selected TODO comment in the editor.', 'Default Changelist tab requires VCS integration; stored toolbar state is unspecified.', 'Project files and VCS; provider independent.'],
  ['using-todo', 'Write TODO/FIXME comments in supported files, then View > Tool Windows > TODO or Settings > Editor > TODO.', 'Create multiline comments, custom regex patterns and filters; select filter in TODO tool window.', 'Editor highlighting, TODO settings and TODO tool window.', null, null, 'Matching comments are indexed and shown in the selected TODO scope/filter.', 'Settings retain custom patterns; exact restart behavior is not stated.', 'Supported file comment syntax; provider independent.'],
  ['update', 'Standalone release: top-right Update DataGrip button; Settings > System Settings > Updates; Help > What is New in DataGrip.', 'Check, install, postpone or ignore an update; choose plugin update and What is New options.', 'Toolbar update button and update choices, Updates settings page, What is New editor tab.', 'Postpone or Ignore defers an offered update.', 'Offline IDE cannot check or apply a patch through the network.', 'Successful patch update normally replaces current installation after restart; separate install can be chosen.', 'Update policy depends on standalone versus Toolbox or Snap installation.', 'Standalone application workflow; database provider independent.'],
  ['structural-search-and-replace-examples', 'Edit > Find > Search Structurally or Replace Structurally.', 'Choose language/template, variable modifiers, target and scripted constraints; preview then replace results.', 'Structural Search/Replace dialog, modifier panel and Find tool window.', null, null, 'Template matches are found; selected replacement changes matching source.', null, 'Article examples are HTML/XML, not proof of equivalent SQL behavior.'],
  ['troubleshooting-materials', 'Help > About, Show Log, Show SQL Log or Diagnostic Tools > Debug Log Settings.', 'Copy product info, locate IDE/SQL logs, and set diagnostic log categories.', 'About dialog, OS log directory, SQL log and Custom Debug Log Configuration dialog.', null, null, 'Diagnostic files and settings become available for troubleshooting.', 'SQL logs remain on disk until deleted/overwritten and rotate at a size threshold.', 'Logs can contain JDBC URLs and query text; privacy-sensitive, provider dependent.'],
  ['reporting-loading-of-database-objects-takes-too-much-time', 'Data source context menu > Diagnostics > Diagnostic Mode.', 'Enable diagnostic mode, rerun introspection, disable it and open the resulting log from notification.', 'Data source Diagnostics menu and Diagnostic log stopped notification.', 'Diagnostic Mode is disabled manually after the run; cancellation of introspection is unspecified.', null, 'Detailed timestamped introspection log is written for support review.', 'Log remains on disk until removed; exact retention is unspecified.', 'Introspected providers; collected metadata and log content depend on data source.'],
];
// These triage IDs already exist in the 184-group canonical workflow ledger;
// they are separate from the 216 baseline feature rows.
const reviewFocusByGroupId = {
  'DG-NEW-ACCESSIBILITY': 'First-launch screen-reader prompt and Accessibility settings change focus, sound and the whole UI.',
  'DG-NEW-TODO': 'TODO patterns, filters and the four-tab tool window form one independent editor workflow.',
  'DG-NEW-CODE-FOLDING': 'Folding settings change both the gutter controls and initial file-open state.',
  'DG-NEW-INSPECTION-PROFILES': 'Profile creation, sharing, import and export have distinct Settings and file-picker outcomes.',
  'DG-NEW-DOCUMENTATION-WINDOW': 'Ctrl+Q switches from a popup to a docked tool window with its own navigation and options.',
  'DG-NEW-INLAY-HINTS': 'Hint context actions, global toggle and SQL-only hint contexts require separate input checks.',
  'DG-CAND-LANGUAGE-REGION': 'First-start region choice and later language/plugin settings form a persistent application flow.',
  'DG-NEW-MENU-TOOLBAR-CUSTOM': 'Menu/toolbar action trees and Restore Actions alter the actual position of commands.',
  'DG-NEW-PLUGIN-MANAGEMENT': 'Installed, bundled, suggested, disk and required-plugin paths have different results and restart conditions.',
  'DG-NEW-FILE-SCOPES-COLORS': 'Scope patterns and file-color associations affect tabs, Files and search results.',
  'DG-NEW-SMART-KEYS': 'General and language-specific typing options change editor input for several file contexts.',
  'DG-NEW-UPDATE-UX': 'The standalone top-right update control, choices and policy settings are application-level flow.',
  'DG-NEW-STRUCTURAL-SEARCH': 'Modifier panels and Find/Replace result actions go beyond plain text search.',
  'DG-CAND-HELP-DIAGNOSTICS': 'SQL logs and per-source introspection diagnostic mode produce different support artifacts.',
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const decode = value => value.replace(/&(?:nbsp|amp|lt|gt|quot|apos|#(\d+)|#x([\da-f]+));/gi, (all, dec, hex) => {
  if (dec) return String.fromCodePoint(Number.parseInt(dec, 10));
  if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
  return { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }[all.toLowerCase()] ?? all;
});
const articleText = html => {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  if (!article) throw new Error('Official HTML has no article element');
  return decode(article.replace(/<(?:script|style|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|svg)>/gi, '')
    .replace(/<\/(?:p|h[1-6]|li|tr|div|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/[\t ]+/g, ' ').replace(/ *\n */g, '\n'))
    .split('\n').map(x => x.trim()).filter(Boolean).join('\n');
};
async function fetchArticle(slug) {
  const url = officialBase + slug + '.html';
  const response = await fetch(url, { headers: { 'user-agent': 'Rocketbrain clean-room documentation census/127' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(url + ': ' + response.status + ' ' + response.headers.get('content-type'));
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return { slug, url, bytes: bytes.length, sha256: sha256(bytes), characters: articleText(bytes.toString('utf8')).length };
}
async function limitedMap(items, limit, fn) {
  const result = Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; result[i] = await fn(items[i]); }
  }));
  return result;
}
const slugs = facts.map(row => row[0]);
if (slugs.length !== 25 || new Set(slugs).size !== 25 || facts.some(row => row.length !== 9)) {
  throw new Error('The selected body facts must contain exactly 25 unique nine-field rows');
}
const args = process.argv.slice(2);
const overlay = JSON.parse(await readFile(path.join(root, 'docs/datagrip-official-topic-overlay-20261205.json'), 'utf8'));
const triage = JSON.parse(await readFile(path.join(root, 'docs/datagrip-p0-topic-triage-20261202.json'), 'utf8'));
const prior = JSON.parse(await readFile(path.join(root, 'docs/datagrip-official-body-addendum-126.json'), 'utf8'));
const canonicalWorkflowShard = JSON.parse(await readFile(path.join(root, 'docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json'), 'utf8'));
const bySlug = new Map(overlay.topics.map(row => [row.slug, row]));
const groups = new Map(triage.newIndependentCandidates.map(row => [row.id, row]));
const canonicalById = new Map(canonicalWorkflowShard.items.map(row => [row.id, row]));
const priorSlugs = new Set(prior.rows.map(row => row.slug));
const noDirect = overlay.topics.filter(row => row.directRequirementIds.length === 0);
const independentNoDirect = noDirect.filter(row => row.category.verdict === 'new-independent-flow');
if (noDirect.length !== 474) throw new Error('The frozen official overlay changed');
function build(metadata) {
  const rows = metadata.map((meta, i) => {
    const [slug, entry, action, popupOrSetting, cancel, error, success, restartOrPersistence, providerApplicability] = facts[i];
    const topic = bySlug.get(slug + '.html');
    if (!topic || topic.url !== meta.url || topic.category.verdict !== 'new-independent-flow'
      || topic.directRequirementIds.length || priorSlugs.has(topic.slug)) {
      throw new Error(slug + ': not a new unlinked flow in the frozen overlay');
    }
    if (meta.slug !== slug || !Number.isSafeInteger(meta.bytes) || meta.bytes <= 0
      || !/^[a-f0-9]{64}$/.test(meta.sha256) || !Number.isSafeInteger(meta.characters)) {
      throw new Error(slug + ': official body evidence incomplete');
    }
    const group = groups.get(topic.triageTarget);
    if (!group) throw new Error(slug + ': candidate group missing');
    const canonicalGroup = canonicalById.get(group.id);
    if (!canonicalGroup || !canonicalGroup.provenance?.officialUrls?.includes(meta.url)) {
      throw new Error(slug + ': exact URL and group ID missing from full canonical workflow ledger');
    }
    return {
      slug: topic.slug,
      title: topic.title.replace(/ \| DataGrip Documentation$/, ''),
      source: {
        url: meta.url, format: 'official-html', utf8Bytes: meta.bytes, sha256: meta.sha256,
        articleTextCharacters: meta.characters,
        matchesPriorRecordedSha256: meta.sha256 === topic.priorBodyReview.officialHtmlSha256,
      },
      documented: { entry, action, popupOrSetting, cancel, error, success, restartOrPersistence, providerApplicability },
      mapping: {
        directRequirementIds: [], existingCandidateGroupId: group.id,
        existingCanonicalWorkflowGroupId: canonicalGroup.id,
        existingCandidatePriority: group.priority,
        existingCandidateCheckpoints: group.acceptanceCheckpoints,
        existingScreenCandidateIds: topic.screenCandidateIds,
        canonicalDisposition: 'already-present-in-canonical-workflow-group',
        additionalBodyReviewFocus: reviewFocusByGroupId[group.id],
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
  const existingCanonicalWorkflowGroups = [...new Set(rows.map(row => row.mapping.existingCanonicalWorkflowGroupId))]
    .map(id => ({
      workflowGroupId: id,
      additionalBodyReviewFocus: reviewFocusByGroupId[id],
      documentedBy: rows.filter(row => row.mapping.existingCandidateGroupId === id).map(row => row.slug),
      acceptanceCheckpoints: groups.get(id).acceptanceCheckpoints,
      status: 'existing-canonical-workflow-group; original and Rocketbrain installed input not compared',
    }));
  if (existingCanonicalWorkflowGroups.length !== 14 || existingCanonicalWorkflowGroups.some(row => !row.additionalBodyReviewFocus)) {
    throw new Error('Expected 14 existing canonical workflow groups with documented body detail');
  }
  return {
    schemaVersion: 1, asOf: '2026-12-06', product: 'DataGrip 2026.3',
    scope: 'Second deterministic 25-topic body rereview of independent UI/settings flows without direct IDs in the earlier topic overlay; full canonical workflow groups already contain their exact URLs.',
    method: 'Re-fetch official 2026.3 HTML article bytes, paraphrase user-visible branches and map to existing triage groups. No installed product input or binary inspection.',
    selection: {
      sourceOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
      sourceTriage: 'docs/datagrip-p0-topic-triage-20261202.json',
      priorAddendum: 'docs/datagrip-official-body-addendum-126.json',
      order: slugs.map(slug => slug + '.html'), priorOfficialTopics: overlay.topics.length,
      priorWithoutDirectRequirementUrl: noDirect.length, priorAddendumSelected: prior.rows.length,
      priorWithoutDirectRequirementUrlScope: 'earlier topic overlay directRequirementIds only; full canonical workflow groups already link the selected URLs',
      independentWithoutDirectRequirementUrl: independentNoDirect.length,
      independentReviewedAcrossTwoAddenda: prior.rows.length + rows.length,
      independentRemainingAfterThisAddendum: independentNoDirect.length - prior.rows.length - rows.length,
    },
    counts: {
      selected: rows.length, liveOfficialBodiesFetched: rows.length,
      currentHashMatchesPrior: rows.filter(row => row.source.matchesPriorRecordedSha256).length,
      mappedToExistingCandidateGroup: rows.filter(row => row.mapping.existingCandidateGroupId).length,
      mappedToExistingCanonicalWorkflowGroup: rows.filter(row => row.mapping.existingCanonicalWorkflowGroupId).length,
      exactOfficialUrlsAlreadyInCanonicalWorkflowGroups: rows.filter(row => row.gaps.exactOfficialUrlInCanonicalRequirement === 'present-in-workflow-group').length,
      existingCanonicalWorkflowGroups: existingCanonicalWorkflowGroups.length,
      existingCanonicalWorkflowGroupsAcrossTwoAddenda: new Set([...prior.rows, ...rows].map(row => row.mapping.existingCandidateGroupId)).size,
      exactOfficialUrlsAlreadyInCanonicalWorkflowGroupsAcrossTwoAddenda: prior.rows.length + rows.length,
      newCanonicalContractProposals: 0,
      exactCanonicalRequirementLinksAdded: 0,
      originalInstalledInteractions: 0, rocketbrainInstalledInteractions: 0, pairedAccepted: 0,
    },
    interpretation: 'Body detail and current hashes are added for 25 already URL-linked canonical workflow groups; no new contract, source implementation or installed parity is inferred.',
    existingCanonicalWorkflowGroups,
    rows,
  };
}
function renderMarkdown(model) {
  const lines = [
    '# DataGrip 2026.3 공식 본문 추가 조사 127', '',
    '앞선 주제 오버레이에서 직접 ID가 빈 474개 중 126 묶음과 겹치지 않는 설정·툴창 중심 25개를 공식 HTML 본문으로 다시 읽었다. 이 빈 직접 ID는 전체 정식 요구사항 원장의 URL 공백을 뜻하지 않는다. 독립 흐름으로 분류된 75개 중 두 묶음에서 50개를 다시 읽었고 25개가 남는다. URL·본문 크기·SHA-256과 진입, 팝업·설정, 취소, 오류, 성공, 지속 조건은 [JSON](datagrip-official-body-addendum-127.json)에 기록했다.', '',
    `두 묶음 50개 문서의 정확한 URL은 모두 기존 정식 워크플로 그룹 ${model.counts.existingCanonicalWorkflowGroupsAcrossTwoAddenda}개에 이미 연결돼 있다. 이번 묶음 그룹 ID는 14개이며 새 계약·URL 추가는 0개다. 기존 216행 기능표와 184개 워크플로 그룹은 다른 단위다. 이 조사는 본문 근거와 분기 설명을 보충했으며 원본·Rocketbrain 설치본 입력과 동일 입력 수락은 각각 0개다.`, '',
    '| 공식 문서 | 기존 정식 워크플로 그룹 | 진입 | 적용 범위 |',
    '| --- | --- | --- | --- |',
  ];
  for (const row of model.rows) {
    const escape = value => value.replaceAll('|', '\\|');
    lines.push('| [' + row.title + '](' + row.source.url + ') | ' + row.mapping.existingCandidateGroupId
      + ' | ' + escape(row.documented.entry) + ' | ' + escape(row.documented.providerApplicability) + ' |');
  }
  lines.push('', '## 기존 정식 워크플로 그룹 대조', '',
    '| 워크플로 그룹 | 본문 재검토 초점 | 공식 문서 수 |',
    '| --- | --- | ---: |');
  for (const row of model.existingCanonicalWorkflowGroups) {
    lines.push('| ' + row.workflowGroupId + ' | ' + row.additionalBodyReviewFocus + ' | ' + row.documentedBy.length + ' |');
  }
  lines.push('', '## 판정 기준', '',
    'JSON의 null은 공식 문서에서 해당 결과를 명시하지 않는다는 뜻이다. 기존 후보 매핑은 화면·기능·키 입력 수락이 아니다. 잠금 해제 완료 안내 후 Craft Anything CLI로 원본과 설치본의 같은 입력, 팝업, 취소, 오류, 성공 및 재열기를 관찰한다.', '');
  return lines.join('\n');
}
if (args[0] === '--write') {
  const model = build(await limitedMap(slugs, 4, fetchArticle));
  await writeFile(jsonPath, JSON.stringify(model, null, 2) + '\n');
  await writeFile(markdownPath, renderMarkdown(model));
  process.stdout.write(JSON.stringify(model.counts) + '\n');
} else if (args[0] === '--rewrite-stored') {
  const stored = JSON.parse(await readFile(jsonPath, 'utf8'));
  const metadata = stored.rows.map((row, i) => ({
    slug: facts[i][0], url: row.source.url, bytes: row.source.utf8Bytes,
    sha256: row.source.sha256, characters: row.source.articleTextCharacters,
  }));
  const model = build(metadata);
  await writeFile(jsonPath, JSON.stringify(model, null, 2) + '\n');
  await writeFile(markdownPath, renderMarkdown(model));
  process.stdout.write(JSON.stringify(model.counts) + '\n');
} else if (args[0] === '--check' || args[0] === '--verify-live') {
  const storedText = await readFile(jsonPath, 'utf8');
  const stored = JSON.parse(storedText);
  const metadata = stored.rows.map((row, i) => ({
    slug: facts[i][0], url: row.source.url, bytes: row.source.utf8Bytes,
    sha256: row.source.sha256, characters: row.source.articleTextCharacters,
  }));
  const rebuilt = build(metadata);
  if (storedText !== JSON.stringify(rebuilt, null, 2) + '\n'
    || await readFile(markdownPath, 'utf8') !== renderMarkdown(rebuilt)) {
    throw new Error('Stored addendum differs from the reproducible body mapping');
  }
  if (args[0] === '--verify-live') {
    const live = await limitedMap(slugs, 4, fetchArticle);
    for (let i = 0; i < live.length; i++) {
      if (live[i].sha256 !== metadata[i].sha256 || live[i].bytes !== metadata[i].bytes
        || live[i].characters !== metadata[i].characters) {
        throw new Error(slugs[i] + ': official body changed since review');
      }
    }
  }
  process.stdout.write(args[0] + ' passed: ' + rebuilt.rows.length + ' topics\n');
} else {
  throw new Error('Use --write, --rewrite-stored, --check or --verify-live');
}
