import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const read = name => JSON.parse(readFileSync(path.join(docs, name), 'utf8'));
const output = path.join(docs, 'datagrip-35-acceptance-backlog-158.json');
const unknown = () => ({ status: 'unknown-from-official-text', result: null, sourceUrl: null });
const known = (result, sourceUrl) => ({ status: 'documented', result, sourceUrl });

// Order is intentional: direct database/editor/project actions precede shell
// administration and optional launcher commands. These are backlog ranks, not
// a claim that an original UI position or installed behavior has been observed.
const lanes = {
  'direct-db-editor-project': [
    'DG-NEW-GRID-CELL-EXPRESSION', 'DG-NEW-DROP-OBJECT',
    'DG-NEW-PROJECT-ANALYSIS', 'DG-NEW-SQL-EXTRACT-REFACTOR',
    'DG-NEW-SMART-KEYS', 'DG-NEW-INLAY-HINTS', 'DG-NEW-CODE-FOLDING',
    'DG-NEW-MULTICURSOR', 'DG-NEW-STRUCTURAL-SEARCH',
    'DG-NEW-CUSTOM-INSPECTIONS', 'DG-NEW-INSPECTION-PROFILES',
    'DG-NEW-TODO', 'DG-NEW-STICKY-LINES', 'DG-CAND-SPELLCHECKING',
    'DG-CAND-REGEX-EDITOR-TOOLS', 'DG-NEW-FILE-SAVE-ACTIONS',
    'DG-CAND-CODE-STYLE-SCHEMES'
  ],
  'project-and-application-ui': [
    'DG-NEW-LIGHTEDIT', 'DG-NEW-FILE-SCOPES-COLORS',
    'DG-NEW-COMPOUND-RUN', 'DG-NEW-FOLDER-DIFF-SYNC',
    'DG-NEW-EDITOR-MACROS', 'DG-NEW-QUICK-LISTS',
    'DG-CAND-NOTIFICATIONS', 'DG-CAND-LANGUAGE-REGION',
    'DG-NEW-PLUGIN-MANAGEMENT', 'DG-NEW-ACCESSIBILITY',
    'DG-NEW-UPDATE-UX', 'DG-NEW-REPAIR-IDE',
    'DG-CAND-HELP-DIAGNOSTICS', 'DG-NEW-PRINT-FILES'
  ],
  'optional-command-line-tools': [
    'DG-NEW-CLI-DATA-SOURCE', 'DG-NEW-CLI-INSPECTION',
    'DG-NEW-CLI-FILE-TOOLS', 'DG-NEW-GENERAL-CLI'
  ]
};

// These nine groups have no body-addendum paraphrase. Each short statement
// comes from the exact official URL already linked to its candidate. Unknown
// cancellation and restart behavior remains unknown.
const directSourceNotes = {
  'DG-NEW-CLI-DATA-SOURCE': {
    url: 'cli-commands-manage.html',
    sourceSlugs: {
      action: ['cli-commands-list.html', 'cli-commands-manage.html'],
      surface: ['cli-commands-for-data-sources.html', 'cli-commands-list.html', 'cli-commands-manage.html'],
      success: ['cli-commands-list.html', 'cli-commands-manage.html']
    },
    action: 'Run dataSources list for a project, or pass ordered JSON actions to dataSources manage.',
    surface: 'Terminal stdout or selected JSON output file; no in-app popup is specified.',
    success: 'List emits dataSources JSON; manage emits a result for each action in input order.',
    error: 'A failed manage action has an error message in its corresponding JSON result.'
  },
  'DG-NEW-CLI-INSPECTION': {
    url: 'command-line-code-inspector.html',
    action: 'Run inspect with project, inspection profile, output path and optional scope/format.',
    surface: 'Background inspection writes a report; it can later be opened in the Problems offline view.',
    success: 'The report is written as XML, JSON or plain text.',
    error: 'The headless inspector cannot run while another DataGrip instance is running.'
  },
  'DG-NEW-CLI-FILE-TOOLS': {
    url: 'command-line-formatter.html',
    sourceSlugs: {
      action: ['command-line-differences-viewer.html', 'command-line-merge-tool.html', 'command-line-formatter.html'],
      surface: ['command-line-differences-viewer.html', 'command-line-merge-tool.html', 'command-line-formatter.html'],
      success: ['command-line-differences-viewer.html', 'command-line-merge-tool.html', 'command-line-formatter.html']
    },
    action: 'Invoke diff, merge or format with the documented input paths and options.',
    surface: 'Diff viewer or Merge dialog for interactive commands; formatter runs in the background.',
    success: 'Diff opens comparison; merge targets an output file; format updates eligible files or checks them in dry mode.',
    error: 'The formatter needs file-type support and cannot run beside another DataGrip instance.'
  },
  'DG-NEW-GENERAL-CLI': {
    url: 'opening-files-from-command-line.html',
    action: 'Invoke the installed executable with a file or folder path and optional line/column.',
    surface: 'A project window or LightEdit window opens according to the target path.',
    success: 'An existing project folder opens as a project; a standalone file opens in LightEdit unless associated with an open project.'
  },
  'DG-NEW-GRID-CELL-EXPRESSION': {
    url: 'cells.html',
    action: 'Use the cell context menu to edit/set an SQL expression, then submit the grid change.',
    surface: 'The cell and Value Editor show SQL expression mode; the Value Editor toggle is at its upper right.',
    success: 'On submit, the expression is sent within INSERT or UPDATE and evaluated by the database.'
  },
  'DG-NEW-SQL-EXTRACT-REFACTOR': {
    url: 'refactoring-source-code.html',
    action: 'Convert a subquery to a CTE or extract a selected query as a routine and choose its name/parameters.',
    surface: 'Routine fields and optional Refactoring Preview; selected changes can be reviewed in the Find tool window.',
    success: 'The selected SQL is transformed after the refactoring is applied.'
  },
  'DG-NEW-FOLDER-DIFF-SYNC': {
    url: 'comparing-files-and-folders.html',
    action: 'Compare two selected folders, choose per-file copy/remove/no-op directions, then synchronize selected or all.',
    surface: 'Diff Viewer for Folders lists files above a per-file diff pane.',
    success: 'The chosen copy or removal operations update the destination folder.'
  },
  'DG-CAND-CODE-STYLE-SCHEMES': {
    url: 'settings-code-style-other-file-types.html',
    sourceSlugs: {
      surface: ['settings-code-style-other-file-types.html', 'code-style-markdown.html',
        'settings-code-style-html.html', 'settings-code-style-xml.html']
    },
    action: 'Choose Project or IDE scheme, edit file-type formatting, or use the scheme actions list.',
    surface: 'Code Style settings with scheme actions and a Preview pane on supported file-type pages.',
    success: 'Selected scheme settings apply to generated, refactored and reformatted code.',
    cancel: 'Escape cancels a scheme Rename operation.'
  },
  'DG-CAND-REGEX-EDITOR-TOOLS': {
    url: 'regular-expression-syntax-reference.html',
    action: 'At a regular expression, press Alt+Enter and choose Check, Explain or Edit RegExp Fragment.',
    surface: 'Intention list, check dialog with pattern above sample, explanation tooltip or split scratchpad tab.',
    success: 'The check shows match status; scratchpad edits synchronize to the original expression.',
    error: 'A sample that does not match shows a nonmatch indicator.'
  }
};

const documentedPositions = {
  'DG-NEW-GRID-CELL-EXPRESSION': ['Value Editor mode toggle at upper right; expression icon in grid cell', 'cells.html'],
  'DG-NEW-CODE-FOLDING': ['Fold arrows in editor gutter', 'code-folding-settings.html'],
  'DG-NEW-INLAY-HINTS': ['Hints inline in the editor', 'inlay-hints.html'],
  'DG-NEW-MULTICURSOR': ['Multiple carets in the editor', 'multicursor.html'],
  'DG-NEW-STICKY-LINES': ['Sticky parent lines in the editor while scrolling', 'sticky-lines.html'],
  'DG-NEW-PROJECT-ANALYSIS': ['Progress control in the bottom status bar', 'project-analysis.html'],
  'DG-NEW-FOLDER-DIFF-SYNC': ['File list above a per-file diff pane inside the viewer', 'comparing-files-and-folders.html'],
  'DG-CAND-NOTIFICATIONS': ['Balloon at bottom right by default; location is configurable', 'notifications.html'],
  'DG-CAND-REGEX-EDITOR-TOOLS': ['Pattern above sample inside the check dialog; scratchpad in split editor tab', 'regular-expression-syntax-reference.html']
};

const documentedCancel = {
  'DG-NEW-PROJECT-ANALYSIS': ['Scanning cannot pause or cancel; analysis can pause/resume but cannot cancel.', 'project-analysis.html'],
  'DG-NEW-MULTICURSOR': ['Escape removes extra carets and leaves the primary caret.', 'multicursor.html'],
  'DG-NEW-REPAIR-IDE': ['Just Restart keeps caches; Everything Works Now ends the repair sequence.', 'repair-ide.html'],
  'DG-NEW-UPDATE-UX': ['Postpone defers an update; Ignore suppresses it until removed from the ignored list.', 'update.html'],
  'DG-CAND-NOTIFICATIONS': ['A sticky balloon stays until closed; balloon display can be disabled.', 'notifications.html'],
  'DG-CAND-SPELLCHECKING': ['Ctrl+Z reverses an accidental dictionary addition.', 'spellchecking.html']
};

const documentedError = {
  'DG-NEW-PLUGIN-MANAGEMENT': ['Missing, disabled or outdated required plugins produce a project notification.', 'managing-plugins.html'],
  'DG-NEW-FILE-SCOPES-COLORS': ['An invalid or empty scope pattern shows a syntax error and cannot be stored.', 'settings-scopes.html'],
  'DG-NEW-UPDATE-UX': ['An offline IDE cannot fetch or apply a network update patch.', 'update.html'],
  'DG-NEW-REPAIR-IDE': ['If a repair step fails, More offers cache invalidation and restart.', 'repair-ide.html'],
  'DG-CAND-NOTIFICATIONS': ['Errors and important suggestions carry a red notification indicator.', 'notifications.html']
};

const documentedReopen = {
  'DG-NEW-MULTICURSOR': ['Column selection mode resets when its tab is reopened.', 'multicursor.html'],
  'DG-NEW-REPAIR-IDE': ['Selected cache invalidation takes effect after restart.', 'invalidate-caches.html'],
  'DG-CAND-NOTIFICATIONS': ['Notification history is cleared when the project is reopened.', 'notifications.html']
};

export function expectedDatagrip35AcceptanceBacklog() {
  const map = read('datagrip-75-flow-map-158.json');
  const triage = read('datagrip-p0-topic-triage-20261202.json');
  const topics = read('datagrip-official-topic-census-20261202.json').topics;
  const bodyNotes = [...read('datagrip-official-body-addendum-126.json').rows,
    ...read('datagrip-official-body-addendum-127.json').rows];
  const sourceByUrl = new Map(topics.map(topic => [topic.url, topic]));
  const selected = map.groups.filter(group => group.decision === 'needs-specific-contract');
  assert.equal(selected.length, 35);
  const ordered = Object.entries(lanes).flatMap(([lane, ids]) => ids.map(id => ({ lane, id })));
  assert.deepEqual(ordered.map(item => item.id).sort(), selected.map(group => group.id).sort());
  const selectedById = new Map(selected.map(group => [group.id, group]));
  const candidateById = new Map(triage.newIndependentCandidates.map(row => [row.id, row]));
  const bodyByGroup = new Map(selected.map(group => [group.id, bodyNotes.filter(row =>
    row.mapping.existingCandidateGroupId === group.id)]));
  const sourceUrlFor = (group, slug) => {
    const url = `https://www.jetbrains.com/help/datagrip/2026.3/${slug}`;
    assert.ok(group.sourceArticlesIn75.some(article => article.url === url) ||
      group.sourceUrlsOutside75.includes(url), `${group.id}: ${slug} is not a group source`);
    return url;
  };
  const rows = ordered.map(({ lane, id }, index) => {
    const group = selectedById.get(id), candidate = candidateById.get(id);
    const body = bodyByGroup.get(id);
    assert.equal(candidate.officialBodyConfirmed, true, `${id}: source body not confirmed`);
    assert.equal(candidate.originalUIVerified, false, `${id}: original observation status changed`);
    assert.equal(candidate.rocketbrainParityVerified, false, `${id}: installed parity status changed`);
    assert.equal(group.originalAppObserved, false, `${id}: original observation status changed`);
    assert.equal(group.rocketbrainInstalledObserved, false, `${id}: installed observation status changed`);
    assert.equal(group.pairedAccepted, false, `${id}: paired acceptance status changed`);
    const urls = [...group.sourceArticlesIn75.map(article => article.url), ...group.sourceUrlsOutside75];
    assert.deepEqual([...urls].sort(), [...candidate.sourceUrls].sort(), `${id}: source URLs drifted`);
    const sourcePages = urls.map(url => {
      const topic = sourceByUrl.get(url);
      assert.equal(topic?.officialHtmlCached, true, `${id}: official body not cached: ${url}`);
      assert.match(topic.officialHtmlSha256, /^[0-9a-f]{64}$/);
      const mapped = group.sourceArticlesIn75.find(article => article.url === url);
      if (mapped) assert.equal(mapped.officialHtmlSha256, topic.officialHtmlSha256);
      return { url, officialHtmlSha256: topic.officialHtmlSha256 };
    });
    for (const note of body) {
      assert.ok(urls.includes(note.source.url), `${id}: unlinked body note`);
      assert.equal(note.source.sha256, sourceByUrl.get(note.source.url).officialHtmlSha256);
    }
    const manual = directSourceNotes[id];
    assert.equal(Boolean(manual), body.length === 0, `${id}: manual source note coverage changed`);
    const fromBody = key => body.map(note => ({
      text: note.documented[key], sourceUrls: [note.source.url]
    })).filter(item => typeof item.text === 'string' && item.text.length);
    const manualUrl = manual && sourceUrlFor(group, manual.url);
    const manualCase = key => ({ text: manual[key],
      sourceUrls: (manual.sourceSlugs?.[key] ?? [manual.url]).map(slug => sourceUrlFor(group, slug)) });
    const actions = manual ? [manualCase('action')] : fromBody('action');
    const surfaces = manual ? [manualCase('surface')] :
      body.map(note => ({ text: note.documented.popupOrDialog ?? note.documented.popupOrSetting,
        sourceUrls: [note.source.url] })).filter(item => item.text);
    const successes = manual ? [manualCase('success')] : fromBody('success');
    assert.ok(actions.length && surfaces.length && successes.length, `${id}: incomplete source behavior`);
    const position = documentedPositions[id];
    const positionEvidence = position ? known(position[0], sourceUrlFor(group, position[1])) :
      ['DG-NEW-CLI-DATA-SOURCE', 'DG-NEW-CLI-INSPECTION', 'DG-NEW-GENERAL-CLI']
        .includes(id) ? { status: 'not-applicable-no-in-app-popup', result: null, sourceUrl: null } : unknown();
    const outcome = (dictionary, manualKey) => {
      const item = dictionary[id];
      if (item) return known(item[0], sourceUrlFor(group, item[1]));
      if (manual?.[manualKey]) return known(manual[manualKey], manualUrl);
      return unknown();
    };
    return {
      rank: index + 1, lane, id, title: group.title, priority: candidate.priority,
      adjacentBaselineRowIds: group.baselineRowIds,
      entryPoint: candidate.acceptanceCheckpoints.entryPoint,
      initialCondition: candidate.acceptanceCheckpoints.enabledConditions,
      userActions: actions, visibleSurfaces: surfaces,
      placement: positionEvidence, exactOriginalPlacementObserved: false,
      outcomes: {
        cancel: outcome(documentedCancel, 'cancel'),
        error: outcome(documentedError, 'error'),
        success: { status: 'documented', cases: successes },
        reopen: outcome(documentedReopen, 'reopen')
      },
      persistenceNotes: fromBody('restartOrPersistence'),
      sourcePages,
      originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false
    };
  });
  const countKnown = name => rows.filter(row => row.outcomes[name].status === 'documented').length;
  return {
    schemaVersion: 1, asOf: '2026-12-06',
    status: 'official-source-acceptance-backlog-not-installed-acceptance',
    inputs: ['docs/datagrip-75-flow-map-158.json',
      'docs/datagrip-p0-topic-triage-20261202.json',
      'docs/datagrip-official-topic-census-20261202.json',
      'docs/datagrip-official-body-addendum-126.json',
      'docs/datagrip-official-body-addendum-127.json'],
    interpretation: 'Each row is an official-source test target. Unknown means the cited articles do not establish the result or exact location. Source hashes identify recorded HTML; they do not prove original or installed UI behavior. Persistence notes are not promoted to reopen outcomes.',
    counts: {
      flows: rows.length, directDbEditorProject: lanes['direct-db-editor-project'].length,
      projectAndApplicationUi: lanes['project-and-application-ui'].length,
      optionalCommandLineTools: lanes['optional-command-line-tools'].length,
      officialSourcePages: new Set(rows.flatMap(row => row.sourcePages.map(page => page.url))).size,
      placementDocumented: rows.filter(row => row.placement.status === 'documented').length,
      placementUnknown: rows.filter(row => row.placement.status === 'unknown-from-official-text').length,
      placementNotApplicable: rows.filter(row => row.placement.status === 'not-applicable-no-in-app-popup').length,
      cancelDocumented: countKnown('cancel'), errorDocumented: countKnown('error'),
      successDocumented: countKnown('success'), reopenDocumented: countKnown('reopen'),
      exactOriginalPlacementObserved: 0, originalAppObserved: 0,
      rocketbrainInstalledObserved: 0, pairedAccepted: 0
    },
    flows: rows
  };
}

export function checkDatagrip35AcceptanceBacklog() {
  const expected = JSON.stringify(expectedDatagrip35AcceptanceBacklog(), null, 2) + '\n';
  assert.equal(readFileSync(output, 'utf8'), expected,
    'DataGrip 35-flow acceptance backlog drifted; review source changes before --write');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write'))
    writeFileSync(output, JSON.stringify(expectedDatagrip35AcceptanceBacklog(), null, 2) + '\n');
  else checkDatagrip35AcceptanceBacklog();
  console.log('DataGrip 35 official-source acceptance flows reconciled.');
}
