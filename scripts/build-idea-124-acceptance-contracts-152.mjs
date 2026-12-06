import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const read = name => JSON.parse(readFileSync(path.join(docs, name), 'utf8'));
const output = path.join(docs, 'idea-124-acceptance-contracts-152.json');
const unknown = () => ({ status: 'unknown-from-official-text', result: null, sourceUrl: null });
const known = (result, sourceUrl) => ({ status: 'documented', result, sourceUrl });
const asList = value => value == null ? [] : Array.isArray(value) ? value.filter(Boolean) : [value];
const groupId = number => `IDEA-OFFICIAL-GAP-${String(number).padStart(3, '0')}`;
const official = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}`;

// Eight UI-reference pages have a body digest but no structured behavior note
// in the previous addenda. These short paraphrases were checked against their
// exact public 2026.3 pages. They do not assert installed UI placement.
const supplementaryBodyNotes = {
  'menus-and-toolbars-appearance-settings.html': {
    entry: 'Open the Menus and Toolbars settings page.',
    interaction: 'Select a menu or toolbar tree item, then add, remove, reorder, restore or change its icon.',
    surface: 'Settings tree with editing controls and Add Action or icon-choice dialogs.',
    result: 'The selected item changes or returns to its default configuration.'
  },
  'settings-tools-server-certificates.html': {
    entry: 'Open Server Certificates settings or encounter an untrusted-server warning.',
    interaction: 'Add a certificate file, remove a trusted entry or set the untrusted-certificate policy.',
    surface: 'Server Certificates settings list, file chooser and untrusted-certificate warning.',
    result: 'Added certificates are held in the IDE configuration trust store.'
  },
  'copy-dialog.html': {
    entry: 'Invoke Copy refactoring for a class, file, package or directory; this page omits the menu route.',
    interaction: 'Choose new name and destination, and optionally open the copy in the editor.',
    surface: 'Copy dialog with directory, package and source-root choosers.',
    result: 'A copy is created at the selected destination; opening it in the editor is optional.'
  },
  'file-cache-conflict.html': {
    entry: 'An external process changes an open file that also has unsaved IDE edits.',
    interaction: 'Choose filesystem changes, memory changes or compare and merge the two versions.',
    surface: 'Conflict choice and Diff Viewer with filesystem content left and IDE content right.',
    result: 'The selected version or merged content is loaded; the cache version is the default save choice.'
  },
  'settings-http-proxy.html': {
    entry: 'Open HTTP Proxy settings; this reference page does not state the full menu route.',
    interaction: 'Choose direct, automatic or HTTP/SOCKS proxy settings, optional authentication, then Check Connection with a URL.',
    surface: 'HTTP Proxy settings and a separate Check Connection URL window.',
    result: 'The chosen proxy policy applies to the IDE network connections described on the page.'
  },
  'gui-designer.html': {
    entry: 'Open GUI Designer settings for a project using visual forms.',
    interaction: 'Choose binary or Java-source generation, layout defaults, accessibility and form runtime options.',
    surface: 'GUI Designer settings page with generation and layout controls.',
    result: 'Compilation uses the selected generation mode; delegated Gradle builds do not generate Java source.'
  },
  'reference-ide-settings-password-safe.html': {
    entry: 'Open Passwords settings for protected VCS or database resources.',
    interaction: 'On Windows choose KeePass storage or do not save credentials; configure the KeePass database and master-password options.',
    surface: 'Passwords settings page with KeePass storage controls.',
    result: 'The selected policy determines whether credentials remain available across IDE sessions.'
  },
  'settings-tools-startup-tasks.html': {
    entry: 'Open Startup Tasks settings for a project.',
    interaction: 'Add, remove or edit an existing run/debug configuration and optionally mark a shareable task Shared.',
    surface: 'Startup Tasks list and Run/Debug Configurations dialog.',
    result: 'Listed configurations run when the project starts.'
  }
};

// Only statements explicitly present in the cited official body are promoted
// to these negative, reset or reopen outcomes. Most rows remain unknown.
const documentedCancel = {
  3: ['Everything Works Now stops the repair sequence after any step.', 'repair-ide.html'],
  82: ['Escape hides Speed Search.', 'speed-search-in-the-tool-windows.html'],
  118: ['Restore Actions resets the selected item or all customizations.', 'menus-and-toolbars-appearance-settings.html']
};
const documentedError = {
  1: ['If the test library is missing, the Create Test dialog offers Fix; Maven dependencies can be added through that path.', 'create-tests.html'],
  3: ['If a repair step does not resolve the issue, the next step is offered; the final path leads to cache invalidation.', 'repair-ide.html'],
  4: ['Type Migration reports detected conversion conflicts and exposes them in Preview.', 'type-migration.html'],
  11: ['A Spring Modulith boundary violation is highlighted and offers a quick fix.', 'spring-modulith.html'],
  14: ['Invalid CI definitions produce editor diagnostics.', 'github-actions.html'],
  21: ['Unsupported HotSwap changes offer Restart Debug in the code-changed popup.', 'altering-the-program-s-execution-flow.html'],
  22: ['Patch conflicts are highlighted in the Apply Patch comparison before applying.', 'using-patches.html'],
  70: ['Enabled JSLint shows source warnings.', 'jslint.html'],
  71: ['The Test Runner displays failed tests alongside passing tests.', 'running-unit-tests-on-jest.html'],
  83: ['Sync Fork reports an invalid origin or a conflicting upstream remote; multiple repositories are unsupported.', 'fork-github-projects.html'],
  92: ['An unknown XML schema or DTD reference is highlighted until mapped, fetched or ignored.', 'referencing-xml-schemas-and-dtds.html'],
  121: ['An untrusted server certificate triggers a warning.', 'settings-tools-server-certificates.html'],
  130: ['External changes to an open file with unsaved edits produce a conflict choice.', 'file-cache-conflict.html']
};
const documentedReopen = {
  3: ['Cache invalidation removes the selected IDE-version caches on restart; project analysis rebuilds them.', 'invalidate-caches.html'],
  56: ['Selected language and region settings take effect after any required restart.', 'language-and-region.html'],
  59: ['An accepted update takes effect when the application restarts.', 'update.html'],
  119: ['The configured startup choice controls whether recent projects reopen.', 'open-close-and-move-projects.html'],
  133: ['Do not save forgets credentials after restart; KeePass is the persistent storage choice on Windows.', 'reference-ide-settings-password-safe.html'],
  134: ['The listed run/debug configurations launch on the next project start.', 'settings-tools-startup-tasks.html']
};
const documentedInternalRegions = {
  130: ['Diff Viewer places filesystem content on the left and the IDE version on the right.', 'file-cache-conflict.html']
};

const documentedNamedSurfaces = {
  1: ['Create Test dialog with framework, target, name and method choices.', 'create-tests.html'],
  3: ['Repair-step notification with continuation controls.', 'repair-ide.html'],
  4: ['Type Migration dialog and change/conflict preview.', 'type-migration.html'],
  8: ['Analyze Stack Trace dialog followed by navigable output in the Run tool window.', 'analyzing-external-stacktraces.html'],
  11: ['Project and Structure tool windows with the Modulith Modules node and boundary inspections.', 'spring-modulith.html'],
  15: ['Project Open dialog, Build and Bazel tool windows, and a resync popup after build-file edits.', 'bazel.html'],
  20: ['Services tool window with service tree and Result or Output tabs.', 'using-services-tool-window.html'],
  21: ['Debugger Frames/Threads tabs, return/exception dialogs and code-changed popup.', 'altering-the-program-s-execution-flow.html'],
  22: ['Create Patch, Patch File Settings and Apply Patch dialogs with comparison view.', 'using-patches.html'],
  38: ['Ktor New Project wizard with project settings and plugin selection.', 'ktor.html'],
  45: ['Extract Superclass dialog with destination and member selection.', 'extract-superclass.html'],
  48: ['Migration-map chooser, scope dialog and rule editor.', 'migrate.html'],
  49: ['Alt+Enter intention list followed by inline factory-method naming in the editor.', 'replace-constructor-with-factory-method.html'],
  50: ['Replace Inheritance With Delegation dialog and change preview.', 'replace-inheritance-with-delegation.html'],
  52: ['Add Framework Support dialog and Project Structure Facets controls.', 'adding-support-for-frameworks-and-technologies.html'],
  53: ['Export Files to HTML dialog with source scope, destination and options.', 'export-files-to-html.html'],
  60: ['Export to Eclipse dialog with module selection and Project Structure module settings.', 'exporting-an-intellij-idea-project-to-eclipse.html'],
  73: ['New Project wizard with React and Next.js choices in its project settings.', 'next.html'],
  74: ['New Project wizard with Nuxt option and Node/Nuxt CLI selectors.', 'nuxt.html'],
  83: ['GitHub Sync Fork menu action with account chooser or remote-status message when needed.', 'fork-github-projects.html'],
  89: ['Generate Instance Document dialog for XSD-to-XML conversion.', 'generating-instance-document-from-xml-schema.html'],
  92: ['Alt+Enter suggestion list and Map External Resource dialog.', 'referencing-xml-schemas-and-dtds.html'],
  94: ['XML Refactorings action list and file-scope controls.', 'xml-refactorings.html'],
  99: ['Search-scope dialog followed by confirmation for each duplicate.', 'find-and-replace-code-duplicates.html'],
  100: ['Introduce Property dialog and Find tool window for multiple occurrences.', 'maven-refactorings.html'],
  112: ['Choose Methods to Implement dialog with multi-selection and JavaDoc option.', 'implementing-methods-of-an-interface.html'],
  128: ['CLI response and test-report output without an IDE window.', 'http-client-cli.html']
};
const documentedAdditionalSurfaces = {
  3: [['Invalidate Caches dialog with optional cache/history choices.', 'invalidate-caches.html']],
  89: [['Generate Schema From Instance Document dialog for XML-to-XSD conversion.',
    'generating-xml-schema-from-instance-document.html']]
};

const surfaceCue = /\b(dialog|popup|tool windows?|window|wizard|viewer|editor|toolbar|tab|menu|console|panel|pane|status bar|gutter|settings|home screen|palette|project tree|test runner|run widget|notification|preview)\b/i;

export function expectedIdea124AcceptanceContracts() {
  const map = read('idea-124-flow-map-151.json');
  const triage = read('idea-official-gap-triage-20261202.json');
  const ui = read('idea-ui-reference-body-review-20261202.json');
  const backfillByUrl = new Map(read('idea-official-body-digest-backfill-133.json').entries
    .map(entry => [entry.officialUrl, entry.markdownBodySha256]));
  const addendumFiles = readdirSync(docs).filter(name =>
    name.startsWith('idea-official-body-review-addendum-') && name.endsWith('.json'));
  const rich = new Map();
  for (const file of addendumFiles) for (const entry of read(file).entries ?? []) {
    const sha = entry.markdownBodySha256 ?? backfillByUrl.get(entry.officialUrl);
    if (rich.has(entry.officialUrl)) assert.equal(rich.get(entry.officialUrl).sha,
      sha, `conflicting source body: ${entry.officialUrl}`);
    else rich.set(entry.officialUrl, {
      sha, documented: entry.documented, record: `docs/${file}`
    });
  }
  const uiByUrl = new Map(ui.entries.map(entry =>
    [entry.officialUrl.endsWith('.html.md') ? entry.officialUrl.slice(0, -3) : entry.officialUrl, entry]));
  const triageById = new Map(triage.candidates.map(candidate => [candidate.id, candidate]));
  const decisionRank = { 'needs-specific-contract': 0, 'conditional-contract': 1, 'existing-row': 2 };
  const priorityRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
  const groups = [...map.groups].sort((a, b) =>
    priorityRank[a.priority] - priorityRank[b.priority] ||
    decisionRank[a.decision] - decisionRank[b.decision] || a.id.localeCompare(b.id));
  assert.equal(groups.length, 124);
  assert.deepEqual(map.counts.decisions,
    { 'existing-row': 1, 'needs-specific-contract': 77, 'conditional-contract': 46 });
  const sourceUrls = new Set();
  const manualUrls = new Set();
  const contracts = groups.map((group, index) => {
    const candidate = triageById.get(group.id);
    assert.equal(candidate?.conditions, group.condition, `${group.id}: precondition drifted`);
    assert.deepEqual(candidate.officialUrls.map(url => url.endsWith('.html.md') ?
      url.slice(0, -3) : url).sort(),
      group.officialSourcePages.map(page => page.url).sort(),
      `${group.id}: source URL coverage drifted`);
    assert.equal(group.originalAppObserved, false);
    assert.equal(group.rocketbrainInstalledObserved, false);
    assert.equal(group.pairedAccepted, false);
    const pageNotes = group.officialSourcePages.map(page => {
      sourceUrls.add(page.url);
      let note = rich.get(page.url);
      if (note) assert.equal(note.sha, page.markdownBodySha256, `${group.id}: source SHA drifted`);
      else {
        const uiPage = uiByUrl.get(page.url);
        assert.equal(uiPage?.bodySha256, page.markdownBodySha256,
          `${group.id}: UI reference SHA drifted`);
        assert.equal(uiPage.originalInstalledUiObserved, false,
          `${group.id}: original UI observation status changed`);
        assert.equal(uiPage.rocketbrainParityVerified, false,
          `${group.id}: installed parity status changed`);
        const supplement = supplementaryBodyNotes[page.url.split('/').pop()];
        assert.ok(supplement, `${group.id}: missing official-body behavior note: ${page.url}`);
        note = { sha: page.markdownBodySha256, documented: supplement,
          record: 'docs/idea-ui-reference-body-review-20261202.json + official page rereview' };
        manualUrls.add(page.url);
      }
      assert.match(page.markdownBodySha256, /^[0-9a-f]{64}$/);
      return { page, note };
    });
    const caseFor = (page, text) => ({ text, sourceUrl: page.url });
    const field = keys => pageNotes.flatMap(({ page, note }) =>
      keys.flatMap(key => asList(note.documented[key]).map(text => caseFor(page, text))));
    const entryPoints = field(['entry']);
    const userActions = field(['interaction', 'flow']);
    const successCases = field(['result']);
    assert.ok(entryPoints.length && userActions.length && successCases.length,
      `${group.id}: official source behavior incomplete`);
    const surfaces = pageNotes.flatMap(({ page, note }) => {
      const explicit = asList(note.documented.surface);
      const inferredFromText = explicit.length ? explicit :
        [...asList(note.documented.entry), ...asList(note.documented.interaction),
          ...asList(note.documented.flow), ...asList(note.documented.result)]
          .filter(text => surfaceCue.test(text)).slice(0, 2);
      return inferredFromText.map(text => caseFor(page, text));
    });
    const namedSurface = documentedNamedSurfaces[Number(group.id.slice(-3))];
    if (namedSurface) {
      const page = group.officialSourcePages.find(page => page.url === official(namedSurface[1]));
      assert.ok(page, `${group.id}: surface URL not linked`);
      surfaces.unshift(caseFor(page, namedSurface[0]));
    }
    for (const additional of documentedAdditionalSurfaces[Number(group.id.slice(-3))] ?? []) {
      const page = group.officialSourcePages.find(page => page.url === official(additional[1]));
      assert.ok(page, `${group.id}: additional surface URL not linked`);
      surfaces.push(caseFor(page, additional[0]));
    }
    const linkedOutcome = dictionary => {
      const row = dictionary[Number(group.id.slice(-3))];
      if (!row) return unknown();
      const page = group.officialSourcePages.find(page => page.url === official(row[1]));
      assert.ok(page, `${group.id}: outcome URL not linked`);
      return known(row[0], page.url);
    };
    const documentedCancelFromBody = field(['cancelOrBack']);
    const cancel = documentedCancelFromBody.length ?
      { status: 'documented', cases: documentedCancelFromBody } :
      linkedOutcome(documentedCancel);
    const region = linkedOutcome(documentedInternalRegions);
    return {
      rank: index + 1, id: group.id, workflow: group.workflow,
      priority: group.priority, decision: group.decision,
      baselineRowIds: group.baselineRowIds,
      precondition: { status: 'provisional-official-body-triage', text: group.condition },
      entryPoints, userActions,
      visibleSurface: { status: surfaces.length ? 'documented-surface-cues' :
        'unknown-from-official-text', cases: surfaces },
      placement: region.status === 'documented' ? region : unknown(),
      exactOriginalPlacementObserved: false,
      outcomes: {
        cancel, error: linkedOutcome(documentedError),
        success: { status: 'documented', cases: successCases },
        reopen: linkedOutcome(documentedReopen)
      },
      sourcePages: pageNotes.map(({ page, note }) => ({
        url: page.url, markdownBodySha256: page.markdownBodySha256,
        bodyReviewRecord: note.record
      })),
      originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false
    };
  });
  assert.equal(sourceUrls.size, 181);
  assert.equal(manualUrls.size, 8);
  assert.deepEqual([...manualUrls].map(url => url.split('/').pop()).sort(),
    Object.keys(supplementaryBodyNotes).sort());
  const knownCount = type => contracts.filter(row => row.outcomes[type].status === 'documented').length;
  return {
    schemaVersion: 1, asOf: '2026-12-06',
    status: 'official-body-acceptance-contracts-not-installed-acceptance',
    inputs: ['docs/idea-124-flow-map-151.json',
      'docs/idea-official-gap-triage-20261202.json',
      'docs/idea-official-body-review-addendum-*.json',
      'docs/idea-official-body-digest-backfill-133.json',
      'docs/idea-ui-reference-body-review-20261202.json'],
    interpretation: 'One group is one planning flow, not one official article. Documented entry, action and result are source paraphrases; preconditions are provisional source-triage conditions. Cancellation, error, reopening and exact placement stay unknown unless separately supported. All original and installed observations remain unaccepted.',
    counts: {
      groups: contracts.length, needsSpecific: 77, conditional: 46, existingRow: 1,
      sourceUrls: sourceUrls.size, structuredBodyPages: sourceUrls.size - manualUrls.size,
      uiReferencePagesRereviewed: manualUrls.size,
      visibleSurfaceDocumented: contracts.filter(row => row.visibleSurface.status === 'documented-surface-cues').length,
      visibleSurfaceUnknown: contracts.filter(row => row.visibleSurface.status === 'unknown-from-official-text').length,
      internalLayoutDocumented: contracts.filter(row => row.placement.status === 'documented').length,
      exactOriginalPlacementObserved: 0,
      cancelDocumented: knownCount('cancel'), errorDocumented: knownCount('error'),
      successDocumented: knownCount('success'), reopenDocumented: knownCount('reopen'),
      originalAppObserved: 0, rocketbrainInstalledObserved: 0, pairedAccepted: 0
    },
    contracts
  };
}

export function checkIdea124AcceptanceContracts() {
  const expected = JSON.stringify(expectedIdea124AcceptanceContracts(), null, 2) + '\n';
  assert.equal(readFileSync(output, 'utf8'), expected,
    'IntelliJ 124-contract backlog drifted; review source changes before --write');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write'))
    writeFileSync(output, JSON.stringify(expectedIdea124AcceptanceContracts(), null, 2) + '\n');
  else checkIdea124AcceptanceContracts();
  console.log('IntelliJ 124 official-source acceptance contracts reconciled.');
}
