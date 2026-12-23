'use strict';

const COMMAND = 'rocketbrain.java.showUsagesPopup';
const VISIBLE_CONTEXT = 'rocketbrain.java.usagePopupVisible';
const DESKTOP_INPUT_COMMAND = 'rocketbrain.java.usagePopupInput';
const DESKTOP_SHOW_COMMAND = 'rocketbrain.desktop.showJavaUsagesPopup';
const DESKTOP_UPDATE_COMMAND = 'rocketbrain.desktop.updateJavaUsagesPopup';
const DESKTOP_HIDE_COMMAND = 'rocketbrain.desktop.hideJavaUsagesPopup';
const CANCELLED_DESKTOP_OPEN = Symbol('cancelled desktop popup open');
const SCOPES = Object.freeze({file: 'Current File', folder: 'Project Files', workspace: 'Open Workspace'});
const DEFAULT_SCOPE = 'folder';
const PAGE_SIZE = 100;
const PROVIDERS = Object.freeze({
  java: 'Java', kotlin: 'Kotlin', 'spring-class': 'Spring bean classes',
  'spring-property': 'Spring properties', 'spring-config': 'Spring configuration'
});

function createDesktopPicker(vscode, id) {
  const listeners = {hide: [], accept: [], button: []};
  const shortText = (value, maximum) => String(value || '').slice(0, maximum);
  const picker = {
    desktop: true, id, revision: 0, visible: false, disposed: false, busy: false,
    title: 'Show Usages', placeholder: 'Searching for usages…', items: [], buttons: [],
    selectedItems: [], activeItems: [],
    onDidHide(fn) {listeners.hide.push(fn); return {dispose() {
      const index = listeners.hide.indexOf(fn); if (index >= 0) listeners.hide.splice(index, 1);
    }};},
    onDidAccept(fn) {listeners.accept.push(fn); return {dispose() {
      const index = listeners.accept.indexOf(fn); if (index >= 0) listeners.accept.splice(index, 1);
    }};},
    onDidTriggerButton(fn) {listeners.button.push(fn); return {dispose() {
      const index = listeners.button.indexOf(fn); if (index >= 0) listeners.button.splice(index, 1);
    }};},
    show() {this.visible = true;},
    hide() {
      if (!this.visible) return;
      this.visible = false;
      void vscode.commands.executeCommand(DESKTOP_HIDE_COMMAND, {id}).catch(() => {});
      for (const fn of [...listeners.hide]) fn();
    },
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      void vscode.commands.executeCommand(DESKTOP_HIDE_COMMAND, {id}).catch(() => {});
    },
    sync() {
      if (!this.visible || this.disposed) return;
      const revision = ++this.revision;
      const payload = {
        id, revision, busy: Boolean(this.busy), title: shortText(this.title, 300),
        placeholder: shortText(this.placeholder, 1000),
        buttons: this.buttons.map(value => ({id: shortText(value.id, 80), label: shortText(value.tooltip, 200),
          hidden: value.iconPath?.id === 'circle-slash'})),
        items: this.items.map(value => ({kind: value.kind, label: shortText(value.label, 300),
          description: shortText(value.description, 500), detail: shortText(value.detail, 500)}))
      };
      Promise.resolve(vscode.commands.executeCommand(DESKTOP_UPDATE_COMMAND, payload))
        .then(accepted => {
          if (accepted !== true && !this.disposed && this.visible && this.revision === revision) this.hide();
        }, () => {
          if (!this.disposed && this.visible && this.revision === revision) this.hide();
        });
    },
    acceptInput(event) {
      if (!this.visible || this.disposed || !event || event.id !== id) return false;
      if (event.action === 'hide') {this.hide(); return true;}
      if (event.revision !== this.revision) return false;
      if (event.action === 'button') {
        const selected = this.buttons.find(value => value.id === event.buttonId);
        if (!selected) return false;
        for (const fn of [...listeners.button]) fn(selected);
        return true;
      }
      if (event.action === 'accept' && Number.isSafeInteger(event.index)) {
        const selected = this.items[event.index];
        if (!selected || selected.kind === 'empty') return false;
        this.selectedItems = [selected];
        for (const fn of [...listeners.accept]) fn();
        return true;
      }
      return false;
    }
  };
  return picker;
}

function createUsagePopup(vscode, {inspect, reveal, resultsView, describeTarget}) {
  if (!vscode.CancellationTokenSource || (!vscode.window?.createQuickPick &&
    !vscode.commands?.registerCommand)) return null;
  let active, opening, pendingDesktop, disposed = false, nextDesktopId = 0;
  let desktopInput;
  if (vscode.commands?.registerCommand) {
    try {
      desktopInput = vscode.commands.registerCommand(DESKTOP_INPUT_COMMAND, event => {
        const picker = active?.picker;
        if (picker?.desktop === true) return picker.acceptInput(event);
        if (pendingDesktop && event?.id === pendingDesktop.id && event.action === 'hide') {
          pendingDesktop.cancelled = true;
          return true;
        }
        return false;
      });
    } catch { /* A regular extension host can retain the Quick Pick fallback. */ }
  }
  const error = problem => void vscode.window.showErrorMessage('Show Usages: ' + problem.message);
  const button = (id, icon, tooltip) => ({id, iconPath: new vscode.ThemeIcon(icon), tooltip});
  const scopeButton = button('scope', 'globe', 'Change search scope');
  const findButton = button('find', 'list-tree', 'Show all results in Find');
  const previewLimit = () => {
    const configured = vscode.workspace?.getConfiguration?.('rocketbrain.workbench')
      ?.get?.('findPreviewMaxResults', PAGE_SIZE);
    return Number.isInteger(configured) && configured >= 1 && configured <= 10000 ? configured : PAGE_SIZE;
  };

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
      label: 'Show all results in Find…',
      description: `${shown.length} of ${filtered.length} visible in this preview`});
    if (!filtered.length) items.push({kind: 'empty', label: report.targets.length ?
      'No usages match the selected filters.' : 'No usages found in this scope.'});
    const count = filtered.length === report.targets.length ? `${filtered.length}` : `${filtered.length} of ${report.targets.length}`;
    popup.picker.title = `Usages of ${report.symbol || 'symbol'} in ${SCOPES[popup.scope]} · Found ${count} ${filtered.length === 1 ? 'usage' : 'usages'}`;
    popup.picker.placeholder = report.notes.join(' ') || 'Select a usage to jump to its exact source location';
    popup.picker.buttons = [scopeButton, ...[...new Set(report.targets.map(target => target.provider))].map(provider =>
      button('filter:' + provider, popup.hiddenProviders.has(provider) ? 'circle-slash' : 'filter',
        `${popup.hiddenProviders.has(provider) ? 'Show' : 'Hide'} ${PROVIDERS[provider] || provider} usages`)), findButton];
    popup.picker.items = items;
    popup.picker.sync?.();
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
    popup.shownCount = previewLimit();
    popup.hiddenProviders.clear();
    popup.snippets.clear();
    popup.picker.busy = true;
    popup.picker.title = `Usages in ${SCOPES[scope]} · Searching…`;
    popup.picker.items = [];
    popup.picker.buttons = [scopeButton];
    popup.picker.sync?.();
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

  function makePopup(query, picker) {
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.ignoreFocusOut = true;
    picker.title = 'Show Usages';
    picker.placeholder = 'Searching for usages…';
    picker.items = [];
    const popup = {picker, query: Object.freeze({...query}), scope: query.scope || DEFAULT_SCOPE,
      report: undefined, shownCount: previewLimit(), hiddenProviders: new Set(), snippets: new Map(),
      generation: 0, cancellation: undefined, closed: false, subscriptions: []};
    popup.subscriptions.push(picker.onDidHide(() => close(popup)));
    popup.subscriptions.push(picker.onDidAccept(() => {
      const item = picker.selectedItems?.[0] || picker.activeItems?.[0];
      if (item?.kind === 'more') {
        void showAll(popup).catch(error);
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
        popup.shownCount = previewLimit();
        render(popup);
        void hydrate(popup, popup.generation).catch(error);
      }
    }));
    return popup;
  }

  function choosePicker(isRow) {
    const fallback = () => vscode.window?.createQuickPick?.() || null;
    if (desktopInput && vscode.commands?.executeCommand) {
      const id = ++nextDesktopId;
      const pending = {id, cancelled: false};
      pendingDesktop = pending;
      try {
        return Promise.resolve(vscode.commands.executeCommand(DESKTOP_SHOW_COMMAND, {id, ...isRow && {isRow}}))
          .then(shown => {
            if (pending.cancelled || disposed) {
              if (pendingDesktop === pending) pendingDesktop = undefined;
              if (shown === true) void vscode.commands.executeCommand(DESKTOP_HIDE_COMMAND, {id}).catch(() => {});
              return CANCELLED_DESKTOP_OPEN;
            }
            if (shown === true) return createDesktopPicker(vscode, id);
            if (pendingDesktop === pending) pendingDesktop = undefined;
            return fallback();
          }, () => {
            if (pendingDesktop === pending) pendingDesktop = undefined;
            return pending.cancelled || disposed ? CANCELLED_DESKTOP_OPEN : fallback();
          });
      } catch { /* Code OSS without the Rocketbrain Workbench uses the original picker. */ }
      if (pendingDesktop === pending) pendingDesktop = undefined;
    }
    return fallback();
  }

  async function show(query) {
    if (disposed) throw Error('The usage popup is closed.');
    if (active && !active.closed) return search(active, DEFAULT_SCOPE);
    if (opening) {
      await opening;
      if (active && !active.closed) return search(active, DEFAULT_SCOPE);
    }
    opening = (async () => {
      const candidate = choosePicker(query?.isRow === true);
      const picker = candidate && typeof candidate.then === 'function' ? await candidate : candidate;
      if (picker === CANCELLED_DESKTOP_OPEN) return null;
      if (!picker) throw Error('The usage popup is unavailable in this workbench.');
      if (picker.desktop && pendingDesktop?.id === picker.id) {
        const cancelled = pendingDesktop.cancelled;
        pendingDesktop = undefined;
        if (cancelled) {picker.dispose(); return null;}
      }
      if (disposed) {picker.dispose(); return null;}
      const popup = makePopup(query, picker);
      active = popup;
      void vscode.commands?.executeCommand('setContext', VISIBLE_CONTEXT, true);
      picker.show();
      return search(popup, popup.scope);
    })();
    try { return await opening; } finally { opening = undefined; }
  }

  return {show, isOpen: () => Boolean(active && !active.closed),
    dispose() { if (disposed) return; disposed = true; if (active && !active.closed) {
      const popup = active;
      popup.picker.hide(); close(popup);
    } desktopInput?.dispose?.(); }};
}

module.exports = {COMMAND, VISIBLE_CONTEXT, DESKTOP_INPUT_COMMAND, DESKTOP_SHOW_COMMAND,
  DESKTOP_UPDATE_COMMAND, DESKTOP_HIDE_COMMAND, SCOPES, DEFAULT_SCOPE, PAGE_SIZE, PROVIDERS, createUsagePopup};
