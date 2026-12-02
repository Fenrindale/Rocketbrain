'use strict';

const COMMAND = 'rocketbrain.java.showUsagesPopup';
const VISIBLE_CONTEXT = 'rocketbrain.java.usagePopupVisible';
const SCOPES = Object.freeze({file: 'Current File', folder: 'Project Files', workspace: 'Open Workspace'});
const DEFAULT_SCOPE = 'folder';
const PAGE_SIZE = 100;
const PROVIDERS = Object.freeze({
  java: 'Java', kotlin: 'Kotlin', 'spring-class': 'Spring bean classes',
  'spring-property': 'Spring properties', 'spring-config': 'Spring configuration'
});

function createUsagePopup(vscode, {inspect, reveal, resultsView, describeTarget}) {
  if (!vscode.window?.createQuickPick || !vscode.CancellationTokenSource) return null;
  let active, disposed = false;
  const error = problem => void vscode.window.showErrorMessage('Show Usages: ' + problem.message);
  const button = (id, icon, tooltip) => ({id, iconPath: new vscode.ThemeIcon(icon), tooltip});
  const scopeButton = button('scope', 'globe', 'Change search scope');
  const findButton = button('find', 'list-tree', 'Show all results in Find');

  function close(popup) {
    if (popup.closed) return;
    popup.closed = true;
    popup.generation++;
    popup.cancellation?.cancel();
    popup.cancellation?.dispose();
    if (active === popup) active = undefined;
    void vscode.commands?.executeCommand('setContext', VISIBLE_CONTEXT, false);
    for (const subscription of popup.subscriptions) subscription.dispose();
    popup.picker.dispose();
  }

  function render(popup) {
    if (popup.closed || !popup.report) return;
    const report = popup.report;
    const filtered = report.targets.filter(target => !popup.hiddenProviders.has(target.provider));
    const shown = filtered.slice(0, popup.shownCount);
    const items = shown.map(target => ({kind: 'usage', target, report,
      label: target.displayPath.split(/[\\/]/).at(-1),
      description: `${target.range.start.line + 1}:${target.range.start.character + 1} · ${target.displayPath}`,
      detail: popup.snippets.get(target.id) || target.label || PROVIDERS[target.provider] || target.provider }));
    if (filtered.length > shown.length) items.push({kind: 'more',
      label: `Show ${Math.min(PAGE_SIZE, filtered.length - shown.length)} more usages…`,
      description: `${shown.length} of ${filtered.length} visible`});
    if (!filtered.length) items.push({kind: 'empty', label: report.targets.length ?
      'No usages match the selected filters.' : 'No usages found in this scope.'});
    const count = filtered.length === report.targets.length ? `${filtered.length}` : `${filtered.length} of ${report.targets.length}`;
    popup.picker.title = `Usages of ${report.symbol || 'symbol'} in ${SCOPES[popup.scope]} · Found ${count} ${filtered.length === 1 ? 'usage' : 'usages'}`;
    popup.picker.placeholder = report.notes.join(' ') || 'Select a usage to jump to its exact source location';
    popup.picker.buttons = [scopeButton, ...[...new Set(report.targets.map(target => target.provider))].map(provider =>
      button('filter:' + provider, popup.hiddenProviders.has(provider) ? 'circle-slash' : 'filter',
        `${popup.hiddenProviders.has(provider) ? 'Show' : 'Hide'} ${PROVIDERS[provider] || provider} usages`)), findButton];
    popup.picker.items = items;
  }

  async function hydrate(popup, generation) {
    if (!describeTarget || !popup.report) return;
    const report = popup.report;
    const targets = report.targets.filter(target => !popup.hiddenProviders.has(target.provider))
      .slice(0, popup.shownCount).filter(target => !popup.snippets.has(target.id));
    let offset = 0;
    await Promise.all(Array.from({length: Math.min(6, targets.length)}, async () => {
      while (offset < targets.length) {
        const target = targets[offset++];
        let snippet;
        try { snippet = await describeTarget(report, target.id); } catch { /* A preview is optional. */ }
        if (popup.closed || popup.generation !== generation || popup.report !== report) return;
        popup.snippets.set(target.id, snippet || '');
      }
    }));
    if (!popup.closed && popup.generation === generation && popup.report === report) render(popup);
  }

  async function search(popup, scope) {
    if (popup.closed || disposed) return null;
    const generation = ++popup.generation;
    popup.cancellation?.cancel();
    popup.cancellation?.dispose();
    const cancellation = new vscode.CancellationTokenSource();
    popup.cancellation = cancellation;
    popup.report = undefined;
    popup.scope = scope;
    popup.shownCount = PAGE_SIZE;
    popup.hiddenProviders.clear();
    popup.snippets.clear();
    popup.picker.busy = true;
    popup.picker.title = `Usages in ${SCOPES[scope]} · Searching…`;
    popup.picker.items = [];
    popup.picker.buttons = [scopeButton];
    try {
      const report = await inspect({...popup.query, scope, cancellation: cancellation.token});
      if (popup.closed || popup.generation !== generation || cancellation.token.isCancellationRequested) return null;
      popup.report = report;
      popup.picker.busy = false;
      render(popup);
      void hydrate(popup, generation).catch(error);
      return report;
    } catch (problem) {
      if (popup.closed || popup.generation !== generation || cancellation.token.isCancellationRequested) return null;
      error(problem);
      popup.picker.hide();
      return null;
    }
  }

  async function navigate(popup, item) {
    if (!item || item.kind !== 'usage') return;
    const report = popup.report, target = item.target;
    if (!report || item.report !== report || report.targets[target.id] !== target) {
      throw Error('The usage results changed. Search again.');
    }
    popup.picker.hide();
    await reveal(report, target.id);
    return target;
  }

  async function showAll(popup) {
    const report = popup.report;
    if (!report || !resultsView) return;
    const query = Object.freeze({...popup.query, scope: popup.scope});
    popup.picker.hide();
    await resultsView.present(report, query);
    return report;
  }

  function makePopup(query) {
    const picker = vscode.window.createQuickPick();
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.ignoreFocusOut = true;
    picker.title = 'Show Usages';
    picker.placeholder = 'Searching for usages…';
    picker.items = [];
    const popup = {picker, query: Object.freeze({...query}), scope: query.scope || DEFAULT_SCOPE,
      report: undefined, shownCount: PAGE_SIZE, hiddenProviders: new Set(), snippets: new Map(),
      generation: 0, cancellation: undefined, closed: false, subscriptions: []};
    popup.subscriptions.push(picker.onDidHide(() => close(popup)));
    popup.subscriptions.push(picker.onDidAccept(() => {
      const item = picker.selectedItems?.[0] || picker.activeItems?.[0];
      if (item?.kind === 'more') {
        popup.shownCount += PAGE_SIZE;
        render(popup);
        void hydrate(popup, popup.generation).catch(error);
      } else void navigate(popup, item).catch(error);
    }));
    popup.subscriptions.push(picker.onDidTriggerButton(selected => {
      if (selected.id === 'scope') {
        const scopes = Object.keys(SCOPES);
        const next = scopes[(scopes.indexOf(popup.scope) + 1) % scopes.length];
        void search(popup, next);
      } else if (selected.id === 'find') void showAll(popup).catch(error);
      else if (selected.id?.startsWith('filter:') && popup.report) {
        const provider = selected.id.slice('filter:'.length);
        if (popup.hiddenProviders.has(provider)) popup.hiddenProviders.delete(provider);
        else popup.hiddenProviders.add(provider);
        popup.shownCount = PAGE_SIZE;
        render(popup);
        void hydrate(popup, popup.generation).catch(error);
      }
    }));
    return popup;
  }

  async function show(query) {
    if (disposed) throw Error('The usage popup is closed.');
    if (active && !active.closed) return search(active, DEFAULT_SCOPE);
    const popup = makePopup(query);
    active = popup;
    void vscode.commands?.executeCommand('setContext', VISIBLE_CONTEXT, true);
    popup.picker.show();
    return search(popup, popup.scope);
  }

  return {show, isOpen: () => Boolean(active && !active.closed),
    dispose() { if (disposed) return; disposed = true; if (active && !active.closed) {
      const popup = active;
      popup.picker.hide(); close(popup);
    } }};
}

module.exports = {COMMAND, VISIBLE_CONTEXT, SCOPES, DEFAULT_SCOPE, PAGE_SIZE, PROVIDERS, createUsagePopup};
