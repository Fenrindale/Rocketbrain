'use strict';

// The tabs of a Documentation tool window as IntelliJ IDEA and DataGrip 2026.3 keep them
// (docs/desktop-04500-documentation-window-menus.md, docs/desktop-04510-java-documentation-tabs.md): the kept tabs, then
// the tab that follows the source, which has the Back and Forward history. The owner draws the pages; the tabs tell the
// workbench the state of the window's menus through context keys that start with `keys`. With inTitle the workbench draws them
// beside the name of the window (rocketbrainDocumentation.ts; docs/desktop-06010-tool-windows.md) and the page has no row of its own.

const escapeHtml = value => String(value).replace(/[&<>"']/gu, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

// The style and the script of the tab row. A click chooses or closes a tab. Escape goes back
// to the editor, and the size of Adjust Font Size… comes as a message.
const TAB_STYLE = 'header{display:flex;gap:2px;align-items:center;flex-wrap:wrap;padding:4px 7px;border-bottom:1px solid var(--vscode-panel-border)}' +
  'header button{background:transparent;color:var(--vscode-foreground);border:0;border-radius:3px;padding:4px 7px;cursor:pointer;font-family:inherit;font-size:inherit}' +
  'header button[aria-selected="true"]{background:var(--vscode-toolbar-activeBackground,var(--vscode-button-secondaryBackground))}';
const TAB_SCRIPT = "document.addEventListener('click',event=>{const button=event.target.closest('header button[data-action]');" +
  'if(button)vscode.postMessage({action:button.dataset.action,id:Number(button.dataset.id)});});' +
  "document.addEventListener('keydown',event=>{if(event.key==='Escape')vscode.postMessage({action:'leave'});});" +
  "window.addEventListener('message',event=>{if(Number.isFinite(event.data?.fontSize))document.documentElement.style.setProperty('--doc-size',event.data.fontSize+'px');});";

const HISTORY_LIMIT = 32, KEPT_LIMIT = 8, TITLE_TABS = 'rocketbrain.desktop.documentationTabs';

function createDocumentationTabs(vscode, { keys, render, hasView, inTitle = false }) {
  let history = [], kept = [], current = -1, selected, follows = false, shownTabs;
  const told = new Map();
  const list = () => [...kept.map(page => page.id), ...history[current] ? [undefined] : []];
  const page = () => kept.find(item => item.id === selected) || history[current];

  function update() {
    // A closed tab hands the view to the last kept tab.
    if (selected !== undefined && !kept.some(item => item.id === selected)) selected = undefined;
    if (selected === undefined && !history[current] && kept.length) selected = kept.at(-1).id;
    const count = list().length;
    for (const [name, value] of [['FollowsCaret', follows], ['Following', follows && Boolean(history[current])], ['CanGoBack', selected === undefined && current > 0],
      ['CanGoForward', selected === undefined && current < history.length - 1], ['CanKeep', selected === undefined && Boolean(history[current])],
      ['HasTabs', count > 0], ['ManyTabs', count > 1], ['TabCount', count]]) {
      if (told.get(name) === value) continue;
      told.set(name, value);
      void Promise.resolve(vscode.commands.executeCommand?.('setContext', keys + name, value)).catch(() => {});
    }
    const drawn = JSON.stringify(tabList());
    if (inTitle && drawn !== shownTabs) { shownTabs = drawn; void Promise.resolve(vscode.commands.executeCommand?.(TITLE_TABS, keys, tabList())).catch(() => {}); }
    render();
  }
  // IntelliJ IDEA and DataGrip hid the tool window when Close All Tabs closed its last tab.
  function hideWhenEmpty() {
    if (list().length || !hasView()) return;
    void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.hideToolWindow', 'documentation')).catch(() => {});
  }
  // A new page goes to the tab that follows the source; the same page again only shows that tab.
  function remember(next) {
    if (!next) return false;
    selected = undefined;
    if (history[current]?.key !== next.key || history[current]?.text !== next.text) {
      history = [...history.slice(0, current + 1), next].slice(-HISTORY_LIMIT);
      current = history.length - 1;
    }
    update();
    return true;
  }
  function back() { if (current <= 0) return false; current--; selected = undefined; update(); return true; }
  function forward() { if (current >= history.length - 1) return false; current++; selected = undefined; update(); return true; }
  // The tab that a row of a tab's menu is about: the one it was opened on, which a right click does not choose, or else the one on show. The tab
  // that follows the source is named null.
  const aimOf = asked => asked && typeof asked === 'object' && 'id' in asked ? asked.id ?? undefined : selected;
  // Keep This Documentation turns the tab that follows the source into a kept tab; the next page opens a new one.
  function keep(asked) {
    const following = history[current];
    if (aimOf(asked) !== undefined || !following) return false;
    kept = [...kept, following].slice(-KEPT_LIMIT); selected ??= following.id; history = []; current = -1; update(); return true;
  }
  function choose(id) {
    if (id === undefined ? !history[current] : !kept.some(item => item.id === id)) return false;
    selected = id; update(); return true;
  }
  function closeKept(id) {
    if (!kept.some(item => item.id === id)) return false;
    kept = kept.filter(item => item.id !== id); update(); hideWhenEmpty(); return true;
  }
  // Close Tab closes the tab on show, or the one that is named.
  function closeTab(asked) {
    const id = aimOf(asked); if (id !== undefined) return closeKept(id);
    if (current < 0) return false;
    history = []; current = -1; update(); hideWhenEmpty(); return true;
  }
  function closeAll() { history = []; kept = []; current = -1; selected = undefined; update(); hideWhenEmpty(); return true; }
  function closeOthers(asked) {
    const id = aimOf(asked); if (list().length < 2 || !list().includes(id)) return false;
    selected = id;
    if (selected === undefined) kept = [];
    else { kept = kept.filter(item => item.id === selected); history = []; current = -1; }
    update(); return true;
  }
  function step(by) {
    const tabs = list();
    if (tabs.length < 2) return false;
    selected = tabs[(tabs.indexOf(selected) + by + tabs.length) % tabs.length]; update(); return true;
  }
  // Show List of Tabs and the choice in it; the tab that follows the source has no id.
  function tabList() {
    return list().map(id => {
      const item = id === undefined ? history[current] : kept.find(one => one.id === id);
      return { ...id === undefined ? {} : { id }, title: `${id === undefined ? '* ' : ''}${item.label}`, ...item.page?.kind && { kind: item.page.kind }, shown: id === selected };
    });
  }
  // The messages of the tab row; false for a message that is not about the tabs.
  function handle(message) {
    if (message.action === 'leave') void Promise.resolve(vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup')).catch(() => {});
    else if (message.action === 'select-current') choose(undefined);
    else if (message.action === 'select-pin' && Number.isSafeInteger(message.id)) choose(message.id);
    else if (message.action === 'close-pin' && Number.isSafeInteger(message.id)) closeKept(message.id);
    else return false;
    return true;
  }
  // What Ctrl+Q does while the window is open or the popup does not come first (docs/desktop-04530-documentation-options.md): a tab that
  // follows the source takes the focus, one that does not shows the name at the caret, and 'popup' leaves the key to the popup.
  function keyStep(popupFirst, visible) {
    if (visible && follows && history[current]) return 'focus';
    return visible && history[current] || !popupFirst ? 'page' : 'popup';
  }
  const header = () => inTitle ? '' : `<header role="tablist" aria-label="Documentation tabs">${kept.map(item =>
    `<button role="tab" data-action="select-pin" data-id="${item.id}" aria-selected="${selected === item.id}">${escapeHtml(item.label)}</button>` +
    `<button data-action="close-pin" data-id="${item.id}" aria-label="Close ${escapeHtml(item.label)}">×</button>`).join('')}${history[current]
    ? `<button role="tab" data-action="select-current" aria-selected="${selected === undefined}">* ${escapeHtml(history[current].label)}</button>` : ''}</header>`;
  return {
    page, remember, keyStep, back, forward, keep, closeTab, closeAll, closeOthers, handle, header, update, tabList, showTab: tab => choose(tab?.id),
    nextTab: () => step(1), previousTab: () => step(-1), selectCurrent: () => choose(undefined), selectPin: id => choose(id),
    // With kept tabs alone, IntelliJ IDEA did not open a new tab as the caret moved; Ctrl+Q does.
    closePin: closeKept, following: () => follows && Boolean(history[current]), follows: () => follows, setFollows(value) { follows = value === true; update(); },
    snapshot: () => ({ history: history.length, current, pins: kept.length, selectedPin: selected }),
  };
}

// The sizes of Adjust Font Size…, and the style that gives the page the chosen one.
const DOCUMENTATION_SIZES = [10, 12, 13, 14, 16, 18, 24];
const documentationSize = value => DOCUMENTATION_SIZES.includes(value) ? value : 13;
const sizeStyle = value => `:root{--doc-size:${documentationSize(value)}px}main,main pre,main code,main table{font-size:var(--doc-size)}`;

module.exports = { createDocumentationTabs, TAB_STYLE, TAB_SCRIPT, escapeHtml, DOCUMENTATION_SIZES, documentationSize, sizeStyle };
