'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const { compiledRegistration } = require('../../desktop/patch-workbench.cjs');

const exclusiveNativeCommands = [
  'workbench.action.showCommands', 'workbench.view.extensions', 'workbench.extensions.installExtension',
  'workbench.action.chat.open', 'inlineChat.start', 'workbench.action.openWalkthrough',
  'workbench.action.remote.showMenu', 'workbench.userDataSync.actions.turnOn', 'workbench.mcp.listServer',
];

function createWorkbench(initialMode = 'intellij', restoredOutline = false, workspaceFolderCount = 1, restoredNative = [], settings = {}) {
  const contextValues = new Map([
    ['rocketbrain.workspaceMode', initialMode],
    ['isWorkspaceTrusted', true],
    ['workspaceFolderCount', workspaceFolderCount],
  ]);
  const kinds = new Map([
    ['workbench.view.extension.rocketbrain', 0],
    ['rocketbrain.project', 0], ['rocketbrain.databases', 0],
    ['workbench.view.extension.rocketbrain-database', 0],
    ['workbench.view.extension.rocketbrain-java-tools', 0],
    ['workbench.view.extension.rocketbrain-maven-tools', 2],
    ['workbench.view.extension.rocketbrain-gradle-tools', 2],
    ['workbench.view.extension.rocketbrain-hierarchy', 2],
    ['workbench.view.extension.rocketbrain-json-path', 2],
    ['workbench.view.extension.rocketbrain-messages', 1],
    ['workbench.view.extension.rocketbrain-dependencies', 1],
    ['workbench.view.extension.rocketbrain-module-dependencies', 2],
    ['workbench.view.extension.rocketbrain-endpoints', 2],
    ['workbench.view.extension.rocketbrain-database-changes', 1],
    ['workbench.view.extension.rocketbrain-java-run', 1],
    ['workbench.view.extension.rocketbrain-java-debug', 1],
    ['workbench.view.extension.rocketbrain-java-documentation', 1],
    ['workbench.view.extension.rocketbrain-db-documentation', 1],
    ['workbench.view.extension.rocketbrain-git-log', 1],
    ['workbench.view.extension.rocketbrain-git-commit', 0],
    ['workbench.view.extension.rocketbrain-infrastructure', 0],
    ['workbench.view.explorer', 0], ['workbench.explorer.fileView', 0],
    ['workbench.view.extension.rocketbrain-database-files', settings.initialFilesLocation ?? 0],
    ['rocketbrain.dbFiles', settings.initialFilesLocation ?? 0],
    ['workbench.view.debug', settings.initialDebugLocation ?? 0],
    ['workbench.view.extension.rocketbrain-query-panel', 1], ['outline', restoredOutline ? 2 : 0],
    ['workbench.view.extension.rocketbrain-db-services-panel', 1], ['rocketbrain.results', 1],
    ['workbench.view.extension.rocketbrain-db-todo', 1], ['rocketbrain.todo.view', 1],
    ['workbench.view.extension.rocketbrain-db-notifications', 1], ['rocketbrain.db.notifications', 1],
    ['workbench.view.scm', 0], ['workbench.panel.output', 1], ['rocketbrain.java.runTool', 1],
    ['rocketbrain.java.debugTool', 1], ['rocketbrain.java.documentation', 1], ['rocketbrain.gitLog', 1], ['rocketbrain.gitCommit', 0], ['rocketbrain.bookmarks.view', 0],
    ['rocketbrain.java.servicesTool', 1], ['rocketbrain.java.findResults', 1],
    ['rocketbrain.dbServices', 1], ['rocketbrain.db.documentation', 1],
    ['workbench.panel.markers.view', 1], ['terminal', 1],
  ]);
  const visible = new Map(restoredOutline ? [[2, 'outline']] : restoredNative);
  const viewContainers = new Map([['outline', restoredOutline ? 'outline' : 'workbench.view.explorer'],
    ['rocketbrain.project', 'workbench.view.extension.rocketbrain'],
    ['rocketbrain.databases', 'workbench.view.extension.rocketbrain-database'],
    ['rocketbrain.java.runTool', 'workbench.view.extension.rocketbrain-java-run'],
    ['rocketbrain.java.documentation', 'workbench.view.extension.rocketbrain-java-documentation']]);
  viewContainers.set('rocketbrain.results', 'workbench.view.extension.rocketbrain-query-panel');
  viewContainers.set('rocketbrain.dbServices', 'workbench.view.extension.rocketbrain-db-services-panel');
  viewContainers.set('rocketbrain.todo.view', 'workbench.view.extension.rocketbrain-db-todo');
  viewContainers.set('rocketbrain.db.notifications', 'workbench.view.extension.rocketbrain-db-notifications');
  viewContainers.set('rocketbrain.db.documentation', 'workbench.view.extension.rocketbrain-db-documentation');
  // The views that each container was registered with, and those that are in one now, in their order.
  const registeredViews = new Map([['workbench.view.explorer', ['workbench.explorer.fileView', 'outline']], ['workbench.view.extension.rocketbrain-database-files', ['rocketbrain.dbFiles']], ['rocketbrain.bookmarks.view', ['rocketbrain.bookmarks.view']], ['terminal', ['terminal']]]);
  for (const [view, container] of viewContainers) if (view !== 'outline') registeredViews.set(container, [view]);
  const homeOf = view => [...registeredViews].find(([, views]) => views.includes(view))?.[0];
  for (const id of kinds.keys()) if (id.startsWith('rocketbrain.') && !viewContainers.has(id) && !homeOf(id)) registeredViews.set(id, [id]);
  const containerOf = view => viewContainers.get(view) ?? homeOf(view) ?? view;
  const viewsIn = container => [...new Set([...registeredViews.get(container) ?? [], ...viewContainers.keys()])].filter(view => containerOf(view) === container);
  const usualKinds = new Map(kinds);
  for (const [id, location] of settings.startKinds ?? []) kinds.set(id, location);
  for (const [id, container] of settings.startViewContainers ?? []) viewContainers.set(id, container);
  const viewExpanded = new Map([['workbench.explorer.fileView', true], ['rocketbrain.dbFiles', false],
    ['rocketbrain.project', !settings.projectTreeInitiallyUnrendered],
    ['rocketbrain.databases', !settings.databaseTreeInitiallyUnrendered]]);
  const staleVisibleContainers = new Map();
  const profileStorage = settings.profileStorage ?? new Map();
  if (settings.firstRun !== true && !profileStorage.has('rocketbrain.workbench.firstRunComplete.v1')) {
    profileStorage.set('rocketbrain.workbench.firstRunComplete.v1', 'true');
  }
  const lastVisible = new Map(visible);
  const locations = new Map([['workbench.parts.sidebar', 0], ['workbench.parts.panel', 1], ['workbench.parts.auxiliarybar', 2]]);
  const partsByLocation = new Map([...locations].map(([part, location]) => [location, part]));
  let activityBarVisible = false;
  let statusBarVisible = true;
  let panelPosition = 2, panelAlignment = settings.panelAlignment ?? 'center';
  let sidebarPosition = settings.sidebarPosition ?? 0;
  let centered = false;
  const partSizes = new Map([
    ['workbench.parts.sidebar', { width: settings.initialSideBarWidth ?? 300, height: 800 }],
    ['workbench.parts.auxiliarybar', { width: settings.initialAuxiliaryWidth ?? 280, height: 800 }],
    ['workbench.parts.panel', { width: 900, height: 240 }],
    ['workbench.parts.editor', { width: 600, height: 560 }],
  ]);
  let focusedPart;
  const windowListeners = new Map();
  const documentListeners = new Map();
  const moveCalls = [];
  const events = [];
  const shutdownListeners = new Set();
  // Who asked for the focus, in the order it arrives: a view, or a part. The outline of Code OSS waits for a promise of its own first,
  // so it comes after whatever is asked meanwhile. A container hands it to the view of it that had it last.
  const focusTaken = [], lastFocusedIn = new Map();
  const takeFocus = (id, container) => { const arrive = () => { focusTaken.push(id); if (container) lastFocusedIn.set(container, id); }; if (id === 'outline') setTimeout(arrive, 2); else arrive(); };
  const menus = [];
  const menuListeners = new Set();
  const notifyMenu = id => { for (const listener of menuListeners) listener({ has: menu => menu === id }); };
  const nativeMenus = [
    { command: { id: 'workbench.action.files.openFolder' }, alt: { id: 'workbench.action.openWalkthrough' } },
    { command: { id: 'workbench.view.extensions' } },
    { command: { id: 'workbench.action.chat.open' } },
    { submenu: { id: 'MenubarHomeMenu' } },
    { submenu: { id: 'LayoutControlMenu' } },
  ];
  const nativeViewMenus = [
    { group: '3_sidebar', command: { id: 'workbench.view.explorer' } },
    { group: '4_auxbar', command: { id: 'workbench.view.extension.rocketbrain' } },
    { group: '5_panel', command: { id: 'workbench.panel.output' } },
    { group: '3_open', command: { id: 'workbench.action.openView' } },
  ];
  const providers = ['', '>', '?', 'view ', 'ext install ', 'mcpr ', '#', '@', ':'].map(prefix => ({ prefix }));
  const configurationDefaults = [];
  const quickAccess = {
    getQuickAccessProvider(value) {
      return providers.slice(1).find(provider => value.startsWith(provider.prefix)) ?? providers[0];
    },
    getQuickAccessProviders: () => providers,
  };
  const addedCommands = new Map();
  const menuRegistry = {
    addCommand(command) { addedCommands.set(command.id, command); return { dispose() { addedCommands.delete(command.id); } }; },
    onDidChangeMenu(listener) {
      menuListeners.add(listener);
      return { dispose() { menuListeners.delete(listener); } };
    },
    appendMenuItems(items) {
      menus.push(...items);
      for (const row of items) notifyMenu(row.id);
    },
    appendMenuItem(id, item) {
      const row = { id, item };
      menus.push(row);
      notifyMenu(id);
      return { dispose() {
        const index = menus.indexOf(row); if (index >= 0) menus.splice(index, 1);
        notifyMenu(id);
      } };
    },
    getMenuItems(menu) {
      const key = typeof menu === 'string' ? menu : menu?.id;
      const registered = menus.filter(row => (typeof row.id === 'string' ? row.id : row.id?.id) === key)
        .map(row => row.item);
      if (key === 'RocketbrainHomeAppearanceMenu') return registered.sort((a, b) =>
        String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
      if (key === 'RocketbrainHomeFileMenu' || key === 'RocketbrainHomeRecentMenu' ||
        key === 'RocketbrainHomeLocalHistoryMenu' || key === 'RocketbrainHomeExportMenu' ||
        key === 'RocketbrainHomeViewMenu' || key === 'RocketbrainHomeAppearanceMenu' ||
        key === 'RocketbrainHomeMainMenuPlacementMenu' ||
        key === 'RocketbrainHomeBidiDirectionMenu') return registered;
      if (key === 'view') return [...nativeMenus, ...nativeViewMenus,
        { submenu: 'appearance', title: 'Appearance' }, ...registered];
      if (key === 'appearance') return registered;
      // Code OSS registers its macOS Open row before Rocketbrain's.
      if (key === 'file') return [...nativeMenus,
        { command: { id: 'workbench.action.files.newUntitledFile' } },
        { group: '4_save', command: { id: 'workbench.action.files.saveAs', title: { value: 'Save &&As...', original: 'Save As...' } } },
        { group: '2_open', command: { id: 'workbench.action.files.openFileFolder', title: { value: 'Open...', original: 'Open...' } },
          when: contextKeyExpr.equals('isMacNative', true) }, ...registered];
      if (key === 'main') return [...nativeMenus, { order: 1, submenu: 'file', title: 'File' }, { order: 2, submenu: 'edit', title: 'Edit' }, { order: 4, submenu: 'view', title: 'View' },
        { order: 5, submenu: 'go', title: 'Go' }, { order: 6, submenu: 'run', title: 'Run' }, { order: 8, submenu: 'help', title: 'Help' },
        { submenu: { id: 'MenubarSelectionMenu' }, title: 'Selection' },
        { submenu: { id: 'MenubarTerminalMenu' }, title: 'Terminal' }, ...registered];
      return [...nativeMenus, ...registered];
    },
    getCommand(id) { return addedCommands.get(id) ?? menus.find(row => row.item.command?.id === id)?.item.command; },
  };
  const registeredCommands = new Map();
  const commandRegistry = {
    registerCommand(id, handler) {
      if (id === 'workbench.action.openSettings' && this.getCommand(id)) {
        throw Error('Cannot register two commands with the same id: ' + id);
      }
      registeredCommands.set(id, { id, handler });
      return { dispose: () => registeredCommands.delete(id) };
    },
    getCommand(id) { return registeredCommands.get(id) ??
      (id === 'workbench.action.openSettings' ? undefined : { id }); },
    getCommands() {
      const commands = ['workbench.action.files.openFolder', ...exclusiveNativeCommands].map(id => this.getCommand(id)).filter(Boolean);
      return new Map([...commands.map(command => [command.id, command]),
        ...[...registeredCommands].filter(([id]) => id.startsWith('rocketbrain.quickList.open.'))]);
    },
  };
  let contextListener;
  let partListener;
  let zenListener;
  let zenModeActive = false;
  let viewListener;
  let containerListener;
  let Workbench;
  const showTool = id => {
    const location = kinds.get(id);
    const wasVisible = visible.has(location);
    const containerId = id === 'rocketbrain.dbFiles' ? 'workbench.view.extension.rocketbrain-database-files'
      : id === 'workbench.explorer.fileView' ? 'workbench.view.explorer'
        : viewContainers.get(id) ?? id;
    visible.set(location, containerId);
    lastVisible.set(location, containerId);
    if (!wasVisible) partListener({ partId: partsByLocation.get(location), visible: true });
  };
  class MockInputElement {}
  class MockButtonElement {}
  const document = {
    activeElement: null,
    addEventListener(name, listener) { documentListeners.set(name, listener); },
    removeEventListener(name) { documentListeners.delete(name); },
    defaultView: { innerWidth: 1440, innerHeight: 900, getComputedStyle: () => ({ visibility: 'visible' }),
      requestAnimationFrame(callback) { callback(); return 1; }, cancelAnimationFrame() {}, localStorage: {
      getItem: key => profileStorage.get(key) ?? null,
      setItem: (key, value) => profileStorage.set(key, value),
    }, BroadcastChannel: settings.BroadcastChannel, DOMParser: settings.DOMParser, Image: settings.Image,
      setTimeout(callback, delay) { return setTimeout(callback, delay); }, clearTimeout(id) { clearTimeout(id); },
      setInterval(callback, delay) { const timer = setInterval(callback, delay); timer.unref(); return timer; }, clearInterval(id) { clearInterval(id); },
      // Two listeners of one event, as blur, are called one after the other.
      addEventListener(name, listener) { const before = windowListeners.get(name); windowListeners.set(name, before ? (...args) => { before(...args); return listener(...args); } : listener); },
      removeEventListener(name) { windowListeners.delete(name); } },
    createElementNS(_space, tag) { return document.createElement(tag); },
    createElement(tag) {
      const classes = new Set();
      const element = {
        ownerDocument: document,
        tag, className: '', classList: {
          add(...names) { for (const name of names) classes.add(name); },
          toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
          remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); },
        },
        children: [], dataset: {}, style: { setProperty(name, value) { this[name] = String(value); }, removeProperty(name) { delete this[name]; } },
        attributes: new Map(), listeners: new Map(), value: '', checked: false,
        get lastElementChild() { return this.children.at(-1); },
        get firstElementChild() { return this.children[0] ?? null; },
        append(...elements) { for (const element of elements) { element.parentElement = this; this.children.push(element); } },
        insertBefore(element, reference) {
          const left = element.parentElement?.children, from = left ? left.indexOf(element) : -1;
          if (from >= 0) left.splice(from, 1);
          const index = reference ? this.children.indexOf(reference) : -1;
          element.parentElement = this;
          if (index < 0) this.children.push(element);
          else this.children.splice(index, 0, element);
        },
        replaceChildren(...elements) {
          for (const child of this.children) child.parentElement = undefined;
          this.children = [];
          this.append(...elements);
        },
        prepend(...elements) { for (const element of elements) { element.parentElement = this; this.children.unshift(element); } },
        setAttribute(name, value) { this.attributes.set(name, value); },
        getAttribute(name) { return this.attributes.get(name) ?? null; },
        removeAttribute(name) { this.attributes.delete(name); },
        querySelector(selector) {
          const classes = selector.replace(/^:scope\s*>\s*/, '').split('.').filter(Boolean);
          return this.children.find(child => classes.every(name => child.className.split(/\s+/).includes(name)));
        },
        querySelectorAll() { return []; },
        reportValidity() { return true; },
        setSelectionRange(start, end) { this.selection = [start, end]; },
        getBoundingClientRect() { return { left: 8, top: 40, right: 42, bottom: 74,
          width: settings.workbenchWidth ?? 1440, height: 900 }; },
        contains(element) { return element === this || this.children.some(child => child.contains(element)); },
        closest(selector) {
          if (selector !== '.monaco-editor') return null;
          for (let node = this; node; node = node.parentElement)
            if (node.className.split(/\s+/).includes('monaco-editor')) return node;
          return null;
        },
        focus() { document.activeElement = this; },
        addEventListener(name, fn) { this.listeners.set(name, fn); },
        removeEventListener(name) { this.listeners.delete(name); },
        click() { this.listeners.get('click')?.(); },
        remove() {
          if (!this.parentElement) return;
          // What leaves the page takes the focus with it.
          if (document.activeElement && this.contains(document.activeElement)) document.activeElement = null;
          const index = this.parentElement.children.indexOf(this);
          if (index >= 0) this.parentElement.children.splice(index, 1);
          this.parentElement = undefined;
        },
      };
      if (settings.rejectRawHtml) Object.defineProperty(element, 'innerHTML', {
        set() { throw new TypeError('This document requires TrustedHTML assignment.'); },
      });
      if (tag === 'input') Object.setPrototypeOf(element, MockInputElement.prototype);
      if (tag === 'button') Object.setPrototypeOf(element, MockButtonElement.prototype);
      if (tag === 'canvas' && settings.canvas) Object.assign(element, settings.canvas);
      return element;
    },
  };
  const root = document.createElement('main');
  // Every listener of the root runs, as several modules listen there (the bell of the status bar and the Database Explorer both take clicks).
  const rootHandlers = new Map();
  root.addEventListener = (name, fn) => { const list = rootHandlers.get(name) ?? []; list.push(fn); rootHandlers.set(name, list);
    root.listeners.set(name, (...args) => { let result; for (const handler of [...list]) result = handler(...args); return result; }); };
  root.removeEventListener = (name, fn) => { const list = (rootHandlers.get(name) ?? []).filter(handler => fn !== undefined && handler !== fn);
    if (list.length) { rootHandlers.set(name, list); root.listeners.set(name, (...args) => { let result; for (const handler of [...list]) result = handler(...args); return result; }); }
    else { rootHandlers.delete(name); root.listeners.delete(name); } };
  const parts = new Map(['titlebar', 'editor', 'statusbar', 'activitybar'].map(name => ['workbench.parts.' + name, document.createElement('div')]));
  parts.get('workbench.parts.editor').className = 'monaco-editor';
  for (const [name, location] of [['sidebar', 0], ['panel', 1], ['auxiliarybar', 2]]) {
    const host = document.createElement('div');
    const compositeTitle = document.createElement('div');
    compositeTitle.className = 'composite title';
    const titleLabel = document.createElement('div');
    titleLabel.className = 'title-label';
    compositeTitle.append(titleLabel);
    host.append(compositeTitle);
    const paneHeaders = [];
    const paneTitles = name === 'sidebar' ? settings.sidebarPaneTitles ?? [] :
      name === 'auxiliarybar' ? settings.auxiliaryPaneTitles ?? [] : [];
    for (const paneTitle of paneTitles) {
      const paneHeader = document.createElement('div');
      paneHeader.className = 'pane-header';
      paneHeader.classList.add('pane-header');
      const heading = document.createElement('h3');
      heading.className = 'title'; heading.textContent = paneTitle;
      paneHeader.append(heading);
      if (paneTitle === 'Database Explorer' && settings.databaseViewOptionsAction) {
        const actions = document.createElement('div');
        actions.className = 'actions'; actions.classList.add('actions');
        const viewOptions = document.createElement('button');
        viewOptions.setAttribute('aria-label', 'View Options');
        actions.append(viewOptions); paneHeader.append(actions);
      }
      host.append(paneHeader); paneHeaders.push(paneHeader);
    }
    host.querySelectorAll = selector => {
      if (selector === '.monaco-pane-view .pane-header') return paneHeaders;
      const id = visible.get(location);
      return id ? [{ id, getClientRects: () => [{}], getAttribute: () => null }] : [];
    };
    parts.set(`workbench.parts.${name}`, host);
  }
  const nativeProjectTreeContainer = document.createElement('div');
  parts.get('workbench.parts.sidebar').append(nativeProjectTreeContainer);
  const projectTreeNode = document.createElement('div');
  nativeProjectTreeContainer.append(projectTreeNode);
  const projectTree = {
    container: settings.projectTreeInitiallyUnrendered ? undefined : nativeProjectTreeContainer,
    visible: true, node: projectTreeNode,
    show(container) {
      const previous = projectTreeNode.parentElement;
      if (previous) previous.children.splice(previous.children.indexOf(projectTreeNode), 1);
      container.append(projectTreeNode);
      this.container = container;
      events.push(['tree-host', container.className]);
    },
    setVisibility(visible) { this.visible = visible; events.push(['tree-visible', visible]); },
    layout(height, width) { events.push(['tree-layout', height, width]); },
    focus() { events.push(['tree-focus']); },
    focusListeners: [], onDidChangeSelectionAndFocus(listener) { this.focusListeners.push(listener); return { dispose() {} }; },
  };
  // The Files tool window of DataGrip mode: only the focus of its rows is used here.
  const filesTree = { focusListeners: [], onDidChangeSelectionAndFocus(listener) { this.focusListeners.push(listener); return { dispose() {} }; } };
  const nativeDatabaseTreeContainer = document.createElement('div');
  parts.get('workbench.parts.sidebar').append(nativeDatabaseTreeContainer);
  const databaseTreeNode = document.createElement('div');
  nativeDatabaseTreeContainer.append(databaseTreeNode);
  const databaseTree = {
    container: settings.databaseTreeInitiallyUnrendered ? undefined : nativeDatabaseTreeContainer,
    visible: true, node: databaseTreeNode,
    show(container) {
      const previous = databaseTreeNode.parentElement;
      if (previous) previous.children.splice(previous.children.indexOf(databaseTreeNode), 1);
      container.append(databaseTreeNode);
      this.container = container;
      events.push(['database-tree-host', container.className]);
    },
    setVisibility(visible) { this.visible = visible; events.push(['database-tree-visible', visible]); },
    focusListeners: [], onDidChangeSelectionAndFocus(listener) { this.focusListeners.push(listener); return { dispose() {} }; },
    layout(height, width) { events.push(['database-tree-layout', height, width]); },
    focus() { events.push(['database-tree-focus']); },
  };
  const auxiliaryWindows = [];
  const auxiliaryWindowService = settings.auxiliaryWindowService ?? {
    async open(options) {
      if (settings.failAuxiliaryOpen?.(options)) throw new Error('Auxiliary window unavailable');
      const container = document.createElement('div');
      container.className = settings.auxiliaryContainerClass ?? 'monaco-workbench rb-workbench';
      container.ownerDocument = { createElement() {
        throw new Error('Code OSS forbids creating elements in an auxiliary document');
      } };
      let beforeUnload, unload, layout;
      const auxiliaryWindowListeners = new Map();
      const auxiliary = {
        container, options, window: {
          document,
          focus() { events.push(['aux-focus']); },
          addEventListener(name, listener) { auxiliaryWindowListeners.set(name, listener); },
          removeEventListener(name, listener) {
            if (auxiliaryWindowListeners.get(name) === listener) auxiliaryWindowListeners.delete(name);
          },
          sendKey(event) { auxiliaryWindowListeners.get('keydown')?.(event); },
        },
        whenStylesHaveLoaded: Promise.resolve(),
        createState: () => ({ bounds: { x: 100, y: 100, width: 420, height: 600, ...options.bounds } }),
        onBeforeUnload(fn) { beforeUnload = fn; return { dispose() { beforeUnload = undefined; } }; },
        onDidLayout(fn) { layout = fn; return { dispose() { layout = undefined; } }; },
        onUnload(fn) { unload = fn; return { dispose() { unload = undefined; } }; },
        resize() { layout?.(); },
        // With a key such as Shift down, Code OSS asks before any of its windows closes that was not confirmed already.
        dispose() { events.push(['aux-close']); if (!this.skipUnloadConfirmation) events.push(['aux-asks']); beforeUnload?.({ veto() {} }); unload?.(); },
        closeByUser() {
          events.push(['aux-user-close']);
          let veto;
          beforeUnload?.({ veto(reason) { veto = reason; } });
          if (veto) { events.push(['aux-veto', veto]); return; }
          unload?.();
        },
      };
      auxiliaryWindows.push(auxiliary);
      events.push(['aux-open', options]);
      return auxiliary;
    },
  };
  const title = document.createElement('div');
  title.className = 'titlebar-container';
  parts.get('workbench.parts.titlebar').append(title);
  const left = document.createElement('div');
  left.className = 'titlebar-left';
  title.append(left);
  const statusItems = document.createElement('div');
  statusItems.className = 'left-items';
  parts.get('workbench.parts.statusbar').append(statusItems);
  const statusbarEntries = settings.statusbarEntries ?? [];
  const hiddenStatusbarEntries = settings.hiddenStatusbarEntries ?? new Set();
  const statusbarVisibilityListeners = new Set();
  // What Rocketbrain itself adds, by id; a test reads the texts there.
  const ownStatusbarEntries = settings.ownStatusbarEntries ?? new Map();
  const statusbarService = {
    addEntry(entry, id) {
      const own = { entry };
      ownStatusbarEntries.set(id, own);
      return { update(value) { own.entry = value; }, dispose() { if (ownStatusbarEntries.get(id) === own) ownStatusbarEntries.delete(id); } };
    },
    getPart(container) {
      assert.equal(container, root);
      return { viewModel: { entries: statusbarEntries } };
    },
    isEntryVisible: id => !hiddenStatusbarEntries.has(id),
    updateEntryVisibility(id, visible) {
      if (visible) hiddenStatusbarEntries.delete(id);
      else hiddenStatusbarEntries.add(id);
      events.push(['statusbar-widget', id, visible]);
      // Code OSS tells nothing of an entry that is not on the bar.
      if (id.startsWith('rocketbrain.') && !ownStatusbarEntries.has(id)) return;
      for (const listener of statusbarVisibilityListeners) listener({ id, visible });
    },
    onDidChangeEntryVisibility(listener) {
      statusbarVisibilityListeners.add(listener);
      return { dispose() { statusbarVisibilityListeners.delete(listener); } };
    },
  };

  const decorate = () => {};
  class Store {
    constructor() { this.entries = new Set(); }
    add(entry) { if (entry) this.entries.add(entry); return entry; }
    delete(entry) { this.entries.delete(entry); entry?.dispose?.(); }
    dispose() { for (const item of [...this.entries]) this.delete(item); }
  }
  const historyIdentifier = Symbol();
  const editorHistoryIdentifier = Symbol();
  const explorerIdentifier = Symbol();
  const clipboardIdentifier = Symbol();
  const scmIdentifier = Symbol();
  const actionWidgetIdentifier = () => {};
  const actionWidgetService = settings.actionWidgetService ?? {
    isVisible: false, getFocusedElement: () => undefined, show() {},
  };
  const configurationIdentifier = () => {};
  const configurationService = settings.configurationService ?? {
    getValue: key => typeof key === 'object' && key?.resource
      ? settings.folderConfigurations?.[key.resource.path]
      : key === 'search' ? { mode: settings.searchMode } : undefined,
    keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {},
  };
  const extensionsIdentifier = Symbol();
  const galleryIdentifier = Symbol();
  const enablementIdentifier = Symbol();
  const fileDialogIdentifier = Symbol();
  const keybindingIdentifier = Symbol();
  const keybindingEditingIdentifier = Symbol();
  const trustIdentifier = () => {};
  const searchIdentifier = () => {};
  const statusbarIdentifier = () => {};
  const textFileIdentifier = () => {};
  const notificationIdentifier = () => {};
  const fileIdentifier = () => {};
  const nativeHostIdentifier = () => {};
  const accessibilitySignalIdentifier = () => {};
  const themeIdentifier = () => {};
  const customEditorLabelIdentifier = () => {};
  // The names the patched CustomEditorLabelService was given last (Database | Query Files and Consoles).
  const customEditorLabels = settings.customEditorLabelService ?? { names: undefined, setRocketbrainNames(names) { this.names = [...names]; },
    getName(resource) { return this.names?.find(([key]) => key === resource.toString())?.[1]; } };
  const editorIdentifier = () => {};
  // Every expression can be negated, as in Code OSS, which writes each one out as a list of alternatives. `terms` counts them and `opposite`
  // those of its negation. A condition with very many stops the window for good, so it is an error here.
  const negatable = expr => {
    expr.terms ??= 1; expr.opposite ??= 1;
    if (expr.terms > 5000) throw Error(`A condition with ${expr.terms} alternatives would stop the window.`);
    return Object.assign(expr, { negate: () => negatable({ terms: expr.opposite, opposite: expr.terms, serialize: () => `!(${expr.serialize()})`,
      evaluate: context => !expr.evaluate(context) }) });
  };
  const together = (list, join) => ({ terms: list.reduce((all, expr) => join === 'and' ? all * (expr.terms ?? 1) : all + (expr.terms ?? 1), join === 'and' ? 1 : 0),
    opposite: list.reduce((all, expr) => join === 'and' ? all + (expr.opposite ?? 1) : all * (expr.opposite ?? 1), join === 'and' ? 0 : 1) });
  const contextKeyExpr = {
    false() { return negatable({ serialize: () => 'false', evaluate: () => false }); },
    equals(key, value) { return negatable({ key, value, serialize: () => `${key} == ${value}`,
      evaluate: context => context.getValue(key) === value }); },
    notEquals(key, value) { return negatable({ key, value, serialize: () => `${key} != ${value}`,
      evaluate: context => context.getValue(key) !== value }); },
    greater(key, value) { return negatable({ key, value, serialize: () => `${key} > ${value}`,
      evaluate: context => Number(context.getValue(key)) > value }); },
    and(...expressions) { expressions = expressions.filter(Boolean); return negatable({ expressions, ...together(expressions, 'and'),
      serialize: () => expressions.map(expr => expr.serialize()).join(' && '),
      evaluate: context => expressions.every(expr => expr.evaluate(context)) }); },
    or(...expressions) { expressions = expressions.filter(Boolean); return negatable({ expressions, ...together(expressions, 'or'),
      serialize: () => expressions.map(expr => expr.serialize()).join(' || '),
      evaluate: context => expressions.some(expr => expr.evaluate(context)) }); },
    regex(key, pattern) { return negatable({ key, serialize: () => `${key} =~ /${pattern.source}/${pattern.flags}`,
      evaluate: context => pattern.test(String(context.getValue(key) ?? '')) }); },
    // The subset of the Code OSS syntax the menus use: ==, !=, =~ /re/, > and <, in and not in, !, &&, || and parentheses.
    deserialize(text) {
      const tokens = text.match(/\/(?:\\.|[^/])+\/[a-z]*|&&|\|\||==|!=|=~|[()!]|[^\s()!&|=]+/g) ?? [];
      let at = 0;
      const primary = () => {
        const token = tokens[at++];
        if (token === '(') { const inner = or(); at++; return inner; }
        if (token === '!') { const inner = primary(); return inner.negate(); }
        const op = tokens[at];
        if (op === '==' || op === '!=') { at++; const value = tokens[at++]; const typed = value === 'true' ? true : value === 'false' ? false : value;
          return op === '==' ? contextKeyExpr.equals(token, typed) : contextKeyExpr.notEquals(token, typed); }
        if (['>', '>=', '<', '<='].includes(op)) { at++; const value = Number(tokens[at++]), compare = { '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b }[op];
          return negatable({ key: token, serialize: () => `${token} ${op} ${value}`, evaluate: context => compare(Number(context.getValue(token)), value) }); }
        // a in b holds when the list (or the object's keys) of b has the value of a, as in Code OSS.
        if (op === 'in' || op === 'not' && tokens[at + 1] === 'in') { const not = op === 'not'; at += not ? 2 : 1; const list = tokens[at++];
          const inside = negatable({ key: token, serialize: () => `${token} in ${list}`, evaluate: context => { const source = context.getValue(list), item = context.getValue(token);
            return Array.isArray(source) ? source.includes(item) : typeof item === 'string' && !!source && typeof source === 'object' && Object.hasOwn(source, item); } });
          return not ? inside.negate() : inside; }
        if (op === '=~') { at++; const literal = tokens[at++]; const regex = new RegExp(literal.slice(1, literal.lastIndexOf('/')), literal.slice(literal.lastIndexOf('/') + 1));
          return negatable({ key: token, serialize: () => `${token} =~ ${literal}`, evaluate: context => regex.test(String(context.getValue(token) ?? '')) }); }
        return negatable({ key: token, serialize: () => token, evaluate: context => !!context.getValue(token) });
      };
      const and = () => { const parts = [primary()]; while (tokens[at] === '&&') { at++; parts.push(primary()); } return parts.length === 1 ? parts[0] : contextKeyExpr.and(...parts); };
      const or = () => { const parts = [and()]; while (tokens[at] === '||') { at++; parts.push(and()); } return parts.length === 1 ? parts[0] : contextKeyExpr.or(...parts); };
      return or();
    },
  };
  const diffClass = settings.diffClass ?? class {};
  const contextIdentifier = () => {}, descriptorIdentifier = () => {}, viewsIdentifier = () => {};
  // Code OSS gutter action generators; the debug one adds breakpoint rows to the gutter menu.
  const gutterActions = { generators: [(context, result) => {
    for (const id of ['addBreakpoint', 'addConditionalBreakpoint', 'addLogPoint', 'addTriggeredBreakpoint']) result.push({ id }, '2_debug');
  }, (context, result) => result.push({ id: 'testing.runAtCursor' }, 'testing')],
  getGutterActionsGenerators() { return [...this.generators]; } };
  // The registration's global object; menu rows publish their recorded shortcuts there.
  const registrationGlobal = {
    getZoomLevel: () => Number(configurationService.getValue?.('window.zoomLevel')) || 0,
    D: contextKeyExpr,
    P: Store,
    L: {
      file: path => ({ scheme: 'file', fsPath: path, path, toString: () => 'file:///' + path.replace(/\\/g, '/') }),
      revive: value => value,
      parse: value => ({ scheme: value.split(':')[0], path: value.replace(/^file:\/\//, ''),
        fsPath: value.replace(/^file:\/\//, ''), toString: () => value }),
      joinPath: (base, ...parts) => ({ ...base, path: [base.path, ...parts].join('/'),
        toString: () => [base.toString?.() || base.path, ...parts].join('/') }),
      from: value => ({ ...value, toString: () => `${value.scheme}://${value.authority}${value.path}` }),
    },
    F: {
      MenubarFileMenu: 'file', MenubarEditMenu: 'edit', MenubarHelpMenu: 'help', MenubarMainMenu: 'main',
      MenubarGoMenu: 'go', MenubarSelectionMenu: 'selection', MenubarTerminalMenu: 'terminal',
      MenubarDebugMenu: 'run',
      MenubarViewMenu: 'view', MenubarAppearanceMenu: 'appearance', MenubarRecentMenu: 'recent',
      EditorTitleContext: 'editor-title-context', EditorContext: 'editor-context', ViewItemContext: 'view-item-context', ViewTitle: 'view-title',
      EditorLineNumberContext: 'editor-line-number-context', EditorTabsBarContext: 'editor-tabs-bar-context', EditorTitle: 'editor-title', EditorContent: 'editor-content',
      SCMTitle: 'scm-title',
      for(identifier) { return { id: identifier }; },
    },
    De: menuRegistry,
    Dm: decorate,
    st(id, type, phase) {
      assert.equal(id, 'rocketbrain.desktop.workbench');
      assert.equal(phase, 3);
      Workbench = type;
    },
    rt: { AfterRestored: 3 },
    ye: decorate, ne: contextIdentifier, Ae: notificationIdentifier, Co: descriptorIdentifier,
    Tt: decorate, Ed: decorate, hi: viewsIdentifier,
    le: editorIdentifier, Dt: decorate, We: decorate, $o: decorate,
    ym: diffClass, Zx: historyIdentifier, Tl: explorerIdentifier, so: clipboardIdentifier, Tr: trustIdentifier,
    Ne: class {
      token = { isCancellationRequested: false };
      cancel() { this.token.isCancellationRequested = true; }
      dispose() {}
    },
    tt: decorate, he: { as(key) {
      if (key === 'gutterActionsRegistry') return gutterActions;
      if (key === 'base.contributions.configuration') return { registerDefaultConfigurations: defaults => configurationDefaults.push(...defaults) };
      if (key === 'workbench.registry.view') return { getViews: ({ id }) => (registeredViews.get(id) ?? []).map(view => ({ id: view })), getView: id =>
        id === 'rocketbrain.project' ? { treeView: projectTree } : id === 'rocketbrain.dbFiles' ? { treeView: filesTree } :
          id === 'rocketbrain.databases' ? { treeView: databaseTree } : settings.toolTrees?.[id] ? { treeView: settings.toolTrees[id] } : null };
      assert.equal(key, 'workbench.contributions.quickaccess'); return quickAccess;
    } },
    lm: { Quickaccess: 'workbench.contributions.quickaccess' }, Ke: commandRegistry,
    HTMLInputElement: MockInputElement,
    HTMLButtonElement: MockButtonElement,
    Hl: scmIdentifier,
    Xd: actionWidgetIdentifier,
    V: configurationIdentifier,
    bo: extensionsIdentifier,
    Wc: galleryIdentifier,
    Ba: enablementIdentifier,
    yn: fileDialogIdentifier,
    Fe: keybindingIdentifier,
    spo: keybindingEditingIdentifier,
    YR: decorate,
    gh: decorate,
    zf: searchIdentifier,
    mi: decorate,
    Es: statusbarIdentifier,
    _n: textFileIdentifier,
    Ce: fileIdentifier,
    pe: serviceId => {
      if (serviceId === 'historyService') return editorHistoryIdentifier;
      if (serviceId === 'customEditorLabelService') return customEditorLabelIdentifier;
      if (serviceId === 'accessibilitySignalService') return accessibilitySignalIdentifier;
      if (serviceId === 'themeService') return themeIdentifier;
      if (serviceId === 'lifecycleService') return decorate;
      if (serviceId === 'secretStorageService') return decorate;
      if (['debugService', 'modelService', 'textModelService', 'openerService', 'instantiationService', 'markerService', 'ILanguageFeaturesService', 'languageService'].includes(serviceId)) return decorate;
      assert.equal(serviceId, 'nativeHostService');
      return nativeHostIdentifier;
    },
    URL,
    TextEncoder,
    structuredClone,
    // The sandboxed window globals, where a test gives them (the system language for File Encodings).
    vscode: settings.vscodeGlobal,
  };
  vm.runInNewContext(compiledRegistration(), registrationGlobal);
  // Code OSS registers this built-in after the workbench contribution loads.
  // The Rocketbrain redirect must not make registration look like a duplicate.
  commandRegistry.registerCommand('workbench.action.openSettings', () => undefined);
  const startupCommands = [...commandRegistry.getCommands().keys()];

  const updateContext = (key, value) => {
    if (key === 'rocketbrain.workspaceMode') settings.onModeContextChange?.(visible, value);
    contextValues.set(key, value);
    contextListener({ affectsSome: keys => keys.has(key) });
  };
  let instance;
  let openingOutlineViaFocus = false;
  const commands = { async executeCommand(id, ...args) {
    const command = commandRegistry.getCommand(id);
    if (!command) throw Error(`command '${id}' not found`);
    events.push(['command', id, ...args]);
    if (id === 'outline.focus') {
      openingOutlineViaFocus = true;
      try { return await instance.views.openView('outline', !args[0]?.preserveFocus); }
      finally { openingOutlineViaFocus = false; }
    }
    if (id === 'workbench.action.moveSideBarLeft') sidebarPosition = 0;
    if (id === 'workbench.action.moveSideBarRight') sidebarPosition = 1;
    if (id === 'workbench.action.toggleFullScreen') root.classList.toggle('fullscreen', !root.classList.contains('fullscreen'));
    if (id === 'workbench.action.toggleZenMode') {
      zenModeActive = !zenModeActive;
      root.classList.toggle('fullscreen', zenModeActive);
      zenListener?.(zenModeActive);
    }
    if (id === 'rocketbrain.desktop.listRecentWorkingTreeChanges') return settings.externalChanges;
    if (settings.externalCommands?.[id]) return settings.externalCommands[id](...args);
    // The debugger is not part of this workbench; test/desktop-debug-window.test.js has a stand-in for it.
    if (['rocketbrain.desktop.debug.connect', 'rocketbrain.desktop.find.connect', 'rocketbrain.desktop.menu.connect'].includes(id)) return;
    if (id.startsWith('rocketbrain.mode.')) {
      await commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
      updateContext('rocketbrain.workspaceMode', id.split('.').at(-1));
    }
    let accessorValid = true;
    const accessor = { get(service) {
      if (settings.expireCommandAccessorAfterDispatch && !accessorValid) {
        throw Error('Illegal state: service accessor is only valid during command invocation');
      }
      if (service === decorate) return commands;
      if (service === contextIdentifier) return instance.context;
      if (service === descriptorIdentifier) return instance.descriptors;
      if (service === viewsIdentifier) return instance.views;
      if (service === editorIdentifier) return { get activeEditor() { return settings.activeEditor; },
        get activeTextEditorControl() { return settings.activeTextEditorControl; } };
      if (service === explorerIdentifier) return { getContext: () => settings.selectedFiles ?? [],
        refresh: async () => settings.refreshExplorer?.() };
      if (service === textFileIdentifier) return settings.textFileService ?? {files: {models: [], async resolve() {}}};
      if (service === notificationIdentifier) return settings.notificationService ?? {
        error: settings.onNotificationError ?? assert.fail,
        info: message => events.push(['info', message]), warn: message => events.push(['warn', message]) };
      if (service === clipboardIdentifier) return { async writeText(text) { events.push(['clipboard', text]); } };
      if (service === scmIdentifier) return settings.scm;
      if (service === actionWidgetIdentifier) return actionWidgetService;
      if (service === configurationIdentifier) return configurationService;
      if (service === extensionsIdentifier) return settings.extensionsService ?? {
        whenInitialized: Promise.resolve(), queryLocal: async () => [], queryGallery: async () => ({ firstPage: [] }),
        async install() {}, async setEnablement() {}, async updateRunningExtensions() {},
      };
      if (service === galleryIdentifier) return settings.galleryService ?? { isEnabled: () => false };
      if (service === enablementIdentifier) return settings.enablementService ?? {
        isEnabled: () => true, canChangeEnablement: () => false,
      };
      if (service === fileDialogIdentifier) return settings.fileDialogService ?? { showOpenDialog: async () => undefined };
      if (service === keybindingIdentifier) return settings.keybindingService ?? {
        getKeybindings: () => [], customKeybindingsCount: () => 0, resolveUserBinding: value => value ? [{ getUserSettingsLabel: () => value }] : [],
      };
      if (service === keybindingEditingIdentifier) return settings.keybindingEditingService ?? {
        async addKeybinding() {}, async editKeybinding() {}, async removeKeybinding() {}, async resetKeybinding() {},
      };
      if (service === editorHistoryIdentifier) return settings.editorHistory ?? { getHistory: () => [] };
      if (service === customEditorLabelIdentifier) return customEditorLabels;
      assert.equal(service, historyIdentifier);
      return settings.history;
    } };
    const result = command.handler?.(accessor, ...args);
    if (settings.expireCommandAccessorAfterDispatch) accessorValid = false;
    return result;
  } };
  let picker;
  const quickInput = {
    async pick(items, options) {
      events.push(['pick', options.placeHolder, Array.from(items, item => item.label)]);
      settings.onPick?.(items, options);
      const chosenLabel = settings.picks?.shift() ?? settings.pick ?? 'Terminal';
      return items.find(item => item.label === chosenLabel);
    },
    createQuickPick() {
      let onAccept, onHide, onChangeValue;
      picker = {
        activeItems: [], selectedItems: [], value: '',
        hide() { onHide?.(); }, show() {}, dispose() {}, accept() { onAccept?.(); },
        changeValue(value) { this.value = value; onChangeValue?.(value); },
        onDidAccept(listener) { onAccept = listener; return { dispose() {} }; },
        onDidHide(listener) { onHide = listener; return { dispose() {} }; },
        onDidChangeValue(listener) { onChangeValue = listener; return { dispose() {} }; },
      };
      return picker;
    },
  };
  instance = new Workbench(
    {
      mainContainer: root,
      layout() {},
      getContainer: (_window, part) => parts.get(part),
      isVisible: part => part === 'workbench.parts.activitybar' ? activityBarVisible
        : part === 'workbench.parts.statusbar' ? statusBarVisible : visible.has(locations.get(part)),
      onDidChangePartVisibility(fn) { partListener = fn; },
      onDidChangeZenMode(fn) { zenListener = fn; return { dispose() { zenListener = undefined; } }; },
      setPartHidden(hidden, part) {
        const location = locations.get(part);
        events.push(['hidden', hidden, part]);
        if (part === 'workbench.parts.activitybar') activityBarVisible = !hidden;
        if (part === 'workbench.parts.statusbar') statusBarVisible = !hidden;
        if (hidden) visible.delete(location);
        else if (lastVisible.has(location)) visible.set(location, lastVisible.get(location));
        partListener({ partId: part, visible: !hidden });
      },
      isAuxiliaryBarMaximized: () => false,
      isMainEditorLayoutCentered: () => centered,
      centerMainEditorLayout(value) { centered = value; events.push(['centered', value]); },
      // Code OSS hears the blur of a view a moment later, and not at all when the view has moved to another container by then.
      focusPart(part) {
        events.push(['focus-part', part]); takeFocus(part);
        const view = contextValues.get('focusedView'), home = viewContainers.get(view);
        if (view && part === 'workbench.parts.editor') setTimeout(() => { if (contextValues.get('focusedView') === view && viewContainers.get(view) === home) contextValues.set('focusedView', ''); }, 0);
      },
      hasFocus: part => part === focusedPart,
      getSideBarPosition: () => sidebarPosition,
      resizePart(part, width, height) { events.push(['resize', part, width, height]); },
      getSize: part => partSizes.get(part) ?? { width: 300, height: 800 },
      setSize(part, size) { partSizes.set(part, { ...size }); events.push(['size', part, size.width, size.height]); },
      getPanelPosition: () => panelPosition,
      getPanelAlignment: () => panelAlignment,
      setPanelAlignment(alignment) { panelAlignment = alignment; events.push(['panel-alignment', alignment]); },
      setPanelPosition(position) {
        panelPosition = position;
        events.push(['panel-position', position]);
      },
      ...settings.layout,
    },
    commands,
    {
      getContextKeyValue: key => contextValues.get(key),
      // The context of an element: its own values (an editor's), then the window's.
      getContext: element => ({ getValue: key => element?.contextValues?.get(key) ?? contextValues.get(key) }),
      onDidChangeContext(fn) { contextListener = fn; },
      createKey(key, defaultValue) {
        const changed = contextValues.get(key) !== defaultValue;
        contextValues.set(key, defaultValue);
        // Code OSS reports a new key's value at once; listeners such as trees may read menus right then.
        if (changed) settings.onContextKeyCreated?.(key);
        return {
          set(value) { contextValues.set(key, value); contextListener?.({ affectsSome: keys => keys.has(key) }); },
          reset() { this.set(defaultValue); },
          get: () => contextValues.get(key),
        };
      },
    },
    {
      getViewContainerById: id => kinds.has(id) ? { id } : null,
      getViewContainerByViewId: id => kinds.has(id) ? { id: viewContainers.get(id) ?? (id === 'rocketbrain.dbFiles'
        ? 'workbench.view.extension.rocketbrain-database-files'
        : id === 'workbench.explorer.fileView' ? 'workbench.view.explorer' : id) } : null,
      getDefaultContainerById: id => id === 'outline' ? { id: 'workbench.view.explorer' }
        : id === 'rocketbrain.java.documentation' ? { id: 'workbench.view.extension.rocketbrain-java-documentation' }
          : id === 'rocketbrain.bookmarks.view' ? { id } : homeOf(id) ? { id: homeOf(id) } : null,
      getViewContainerModel: ({ id }) => ({ activeViewDescriptors: viewsIn(id).map(view => ({ id: view })) }),
      getViewContainerLocation: ({ id }) => kinds.get(id),
      getDefaultViewContainerLocation: ({ id }) => usualKinds.get(id) ?? null,
      moveViewContainerToLocation({ id }, location) {
        moveCalls.push(['container', id, location]);
        const previous = kinds.get(id);
        if (visible.get(previous) === id) visible.delete(previous);
        kinds.set(id, location);
        if (id === 'workbench.view.explorer') kinds.set('workbench.explorer.fileView', location);
        for (const view of viewsIn(id)) kinds.set(view, location);
      },
      getViewDescriptorById: id => kinds.has(id) ? { id } : null,
      getViewLocationById: id => kinds.get(id),
      moveViewToLocation({ id }, location) {
        moveCalls.push(['view', id, location]);
        const previous = kinds.get(id);
        if (visible.get(previous) === containerOf(id) && viewsIn(containerOf(id)).every(view => view === id)) visible.delete(previous);
        kinds.set(id, location);
        if (id === 'outline') viewContainers.set(id, 'outline');
      },
      moveViewsToContainer(descriptors, container, _visibility, reason) {
        for (const { id } of descriptors) {
          moveCalls.push(['view-container', id, container.id, reason]);
          const previous = kinds.get(id);
          if (visible.get(previous) === containerOf(id) && viewsIn(containerOf(id)).every(view => view === id)) visible.delete(previous);
          kinds.set(id, kinds.get(container.id));
          viewContainers.set(id, container.id);
          // A view that comes to an open container is there at once.
          if (visible.get(kinds.get(container.id)) === container.id && container.id !== id) viewListener?.({ id, visible: true });
        }
      },
    },
    {
      onDidChangeViewVisibility(fn) { viewListener = fn; },
      onDidChangeViewContainerVisibility(fn) { containerListener = fn; },
      async openViewContainer(id, focus) {
        events.push(['open-container', id]);
        await settings.beforeOpenViewContainer?.(id, focus);
        const own = instance?.apart?.opening('container', id); if (own) return own(focus);
        const place = instance?.places.opening('container', id);
        if (place?.view) { showTool(place.view); if (focus) takeFocus(place.view, containerOf(place.view)); }
        else { showTool(id); if (focus) takeFocus(lastFocusedIn.get(id) ?? id, id); }
        place?.then?.();
        containerListener({ id, visible: true });
        return settings.composite?.(id);
      },
      async openView(id, focus) {
        const own = instance?.apart?.opening('view', id); if (own) return own(focus);
        const place = instance?.places.opening('view', id), view = await this.showView(id, focus);
        place?.then?.();
        return view;
      },
      async showView(id, focus) {
        events.push(['open-view', id]);
        if (id === 'workbench.view.search' && settings.searchView) return settings.searchView;
        if (id === 'outline' && settings.outlineDirectOpenFails && !openingOutlineViaFocus) return undefined;
        if (viewExpanded.has(id)) viewExpanded.set(id, true);
        if (id === 'rocketbrain.project') projectTree.container = nativeProjectTreeContainer;
        if (id === 'rocketbrain.databases') databaseTree.container = nativeDatabaseTreeContainer;
        showTool(id); if (focus) takeFocus(id, viewContainers.get(id) ?? id);
        viewListener({ id, visible: true });
        return viewExpanded.has(id) ? {
          id, isBodyVisible: () => viewExpanded.get(id),
          setExpanded(expanded) { viewExpanded.set(id, expanded); events.push(['expanded', id, expanded]); return true; },
        } : { id };
      },
      getActiveViewPaneContainerWithId(id) {
        const own = settings.paneContainer?.(id), container = instance?.places.joined(id) ?? id, views = viewsIn(container);
        if (own || views.length < 2 || !instance?.places.inside(container).second) return own ?? null;
        const names = { 'rocketbrain.project': ['Project'], 'rocketbrain.bookmarks.view': ['Bookmarks'], outline: ['Structure', 'Outline'], 'rocketbrain.databases': ['Database Explorer'], 'rocketbrain.dbFiles': ['Files'] };
        const headers = parts.get(partsByLocation.get(kinds.get(container)))?.querySelectorAll('.monaco-pane-view .pane-header') ?? [];
        return { panes: views.map(view => {
          const header = headers.find(item => names[view]?.includes(item.children[0].textContent));
          return { id: view, element: { querySelector: selector => selector.includes('.rb-left-top-header') && !header?.classList.contains('rb-left-top-header') ? undefined : header } };
        }) };
      },
      getActiveViewWithId(id) { return settings.activeView?.(id) ?? null; },
      getViewWithId(id) {
        return viewExpanded.has(id) ? {
          id, isBodyVisible: () => viewExpanded.get(id),
          setExpanded(expanded) { viewExpanded.set(id, expanded); events.push(['expanded', id, expanded]); return true; },
        } : null;
      },
      closeViewContainer(id) {
        if (instance?.apart?.closing('container', id)) return undefined;
        if (instance?.places.closing('container', id)) return containerListener({ id, visible: false });
        events.push(['close-container', id]);
        const location = kinds.get(id);
        if (visible.get(location) === id) {
          visible.delete(location);
          partListener({ partId: partsByLocation.get(location), visible: false });
        }
        containerListener({ id, visible: false });
      },
      closeView(id) {
        events.push(['close-view', id]);
        if (instance?.apart?.closing('view', id)) return undefined;
        if (instance?.places.closing('view', id)) return viewListener({ id, visible: false });
        const location = kinds.get(id);
        if (visible.get(location) === containerOf(id)) {
          visible.delete(location);
          partListener({ partId: partsByLocation.get(location), visible: false });
        }
        viewListener({ id, visible: false });
      },
      isViewVisible: id => viewExpanded.has(id)
        ? visible.get(kinds.get(id)) === (id === 'rocketbrain.project'
          ? 'workbench.view.extension.rocketbrain' : 'workbench.view.explorer') && viewExpanded.get(id)
        : visible.get(kinds.get(id)) === (viewContainers.get(id) ?? id),
      isViewContainerVisible(id) { if (instance?.apart?.composite(id)) return true; const at = instance?.places.joined(id) ?? id; return visible.get(kinds.get(at)) === at; },
      getFocusedView: () => contextValues.get('focusedView') ? { id: contextValues.get('focusedView') } : null,
      getVisibleViewContainer(location) {
        const id = staleVisibleContainers.get(location) ?? visible.get(location);
        return id ? { id } : null;
      },
    },
    { extensions: settings.extensions ?? [], async whenInstalledExtensionsRegistered() {}, async activateByEvent(event) { events.push(['activate', event]); } },
    settings.notificationService ?? { error: settings.onNotificationError ?? assert.fail,
      info: message => events.push(['info', message]), warn: message => events.push(['warn', message]) },
    quickInput,
    { getEditors: () => settings.editors ?? [], get activeEditor() { return settings.activeEditor; },
      get activeEditorPane() { return settings.activeEditorPane; },
      get activeTextEditorControl() { return settings.activeTextEditorControl; },
      get activeTextEditorLanguageId() { return settings.activeTextEditorLanguageId; },
      get visibleTextEditorControls() { return settings.visibleTextEditorControls ?? []; },
      onDidActiveEditorChange: settings.onDidActiveEditorChange ?? (() => ({ dispose() {} })),
      onDidVisibleEditorsChange: settings.onDidVisibleEditorsChange ?? (() => ({ dispose() {} })),
      async openEditor(...args) { events.push(['open-editor', ...args]); } },
    { getGroup: settings.getGroup ?? (() => undefined) },
    { isInsideWorkspace: settings.isInsideWorkspace ?? (() => true),
      getWorkspace: () => ({ id: settings.workspaceId, folders: settings.workspaceFolders ?? [] }),
      onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    { get lastFocusedList() { return settings.focusedList ?? { getFocus: () => settings.focusedRows ?? [] }; } },
    settings.workspacesService ?? { getRecentlyOpened: async () => ({ workspaces: settings.recentProjects ?? [], files: [] }),
      onDidChangeRecentlyOpened: () => ({ dispose() {} }) },
    settings.trustService ?? {
      async setUrisTrust(uris, trusted) { events.push(['set-trust', uris[0]?.fsPath, trusted]); },
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
    auxiliaryWindowService,
    configurationService,
    actionWidgetService,
    settings.webviewService,
    settings.hostService ?? { async openWindow(openables, options) { events.push(['open-window', openables, options]); },
      onDidChangeFocus: () => ({ dispose() {} }) },
    statusbarService,
    settings.textFileService ?? { files: { models: [], get: () => undefined,
      onDidResolve: () => ({ dispose() {} }),
      onDidChangeDirty: () => ({ dispose() {} }), onDidSave: () => ({ dispose() {} }),
      onDidRevert: () => ({ dispose() {} }), onDidRemove: () => ({ dispose() {} }),
      onDidSaveError: () => ({ dispose() {} }) } },
    settings.fileService ?? { onDidFilesChange: () => ({ dispose() {} }) },
    settings.nativeHostService ?? { windowId: settings.windowId ?? 1,
      async getWindows() { return []; },
      async focusWindow(options) { events.push(['focus-window', options.targetWindowId]); } },
    settings.accessibilitySignalService ?? { async playSound(sound, many) { events.push(['play-sound', sound.fileName, many]); } },
    { getColorTheme: () => settings.colorTheme ?? { settingsId: 'Rocketbrain Dark', themeTokenColors: [], colorMap: {}, getDefault: () => undefined } },
    { onWillShutdown(fn) { shutdownListeners.add(fn); return { dispose() { shutdownListeners.delete(fn); } }; } },
    customEditorLabels,
    settings.languageService ?? { guessLanguageIdByFilepathOrFirstLine: file => /\.(?:sql|ddl|fnc|pck|pk[bs]|pls|prc|tp[bs]|trg|vw)$/iu.test(file.path) ? 'sql' : 'plaintext' },
    settings.secretStorageService,
  );

  const header = title.querySelector('.rb-workbench-header');
  const rail = parts.get('workbench.parts.activitybar').querySelector('.rb-workbench-tool-rail');
  const [javaUpperTools, javaSecondTools, databaseTools, more, javaBottomTools] = rail.children;
  // The groups of the first and the second place, as they stand below each other.
  const oneBar = (element, children) => new Proxy(element, { get: (target, key) => key === 'children' ? children() : Reflect.get(target, key) });
  const javaTools = oneBar(javaUpperTools, () => [...javaUpperTools.children, ...javaSecondTools.children]);
  const javaRightBar = root.querySelector('.rb-workbench-right-tools');
  const javaRightTools = oneBar(javaRightBar, () => javaRightBar.children.flatMap(child => child.className.includes('rb-workbench-tool-group') ? child.children : [child]));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => [...descendants(rail), ...descendants(javaRightTools), ...descendants(header)]
    .find(element => element.attributes.get('aria-label') === label);
  // Menus built inside the workbench context are arrays of that context; tests compare them as local arrays.
  const contextMenuItems = menuRegistry.getMenuItems;
  menuRegistry.getMenuItems = menu => Array.from(contextMenuItems.call(menuRegistry, menu));
  return { button, events, menus, kinds, viewContainers, moveCalls, root, updateContext, contextValue: key => contextValues.get(key),
    customEditorLabels, openMenu: id => menuRegistry.getMenuItems({ id }), menuKeys: () => registrationGlobal.rocketbrainMenuKeys,
    // What the patched tree and tab renderers call with each row and tab they draw.
    drawn: element => registrationGlobal.rocketbrainFileColors?.(element), gutterActions,
    dispose: () => instance.dispose(), instance, focusTaken,
    // The end of the window as Code OSS has it: it is announced, the contributions are taken down, and only then does the page hear of it.
    endWindow() { for (const listener of [...shutdownListeners]) listener({ reason: 2 }); instance.dispose(); windowListeners.get('beforeunload')?.(); },
    openView: id => instance.views.openView(id),
    contextValue: key => contextValues.get(key), rail, header, viewExpanded,
    projectTree, filesTree, nativeProjectTreeContainer, databaseTree, nativeDatabaseTreeContainer, auxiliaryWindows,
    javaTools, javaBottomTools, javaRightTools, databaseTools, statusItems,
    statusbarService, statusbarEntries,
    homeSidebar: parts.get('workbench.parts.sidebar').querySelector('.rb-home-sidebar'),
    homeEditor: parts.get('workbench.parts.editor').querySelector('.rb-home-editor'),
    databaseHomeEditor: parts.get('workbench.parts.editor').querySelector('.rb-database-home-editor'),
    get firstRun() { return root.querySelector('.rb-first-run-backdrop'); },
    get activeElement() { return document.activeElement; },
    profileStorage, partSizes,
    toolHeader: name => parts.get(`workbench.parts.${name}`).querySelector(':scope > .composite.title'),
    get activityBarVisible() { return activityBarVisible; },
    get centered() { return centered; },
    setStaleVisibleContainer(location, id) { staleVisibleContainers.set(location, id); },
    activateNativeExplorer() {
      showTool('workbench.view.explorer');
      containerListener({ id: 'workbench.view.explorer', visible: true });
    },
    hidePart(part) { visible.delete(locations.get(part)); partListener({ partId: part, visible: false }); },
    commands, commandRegistry, menuRegistry, contextKeyExpr, quickAccess, configurationDefaults, startupCommands, visible, windowListeners, documentListeners,
    part: id => parts.get(id),
    get sidebarPosition() { return sidebarPosition; },
    get picker() { return picker; },
    focus(part, view) {
      focusedPart = part;
      contextValues.set('focusedView', view ?? '');
      root.listeners.get('focusin')({ target: parts.get(part) });
    } };
}

function layoutDialog(root) {
  const overlay = root.children.find(child => child.className === 'rb-dialog-backdrop');
  assert.ok(overlay, 'The layout action should open a workbench dialog.');
  const dialog = overlay.children[0];
  const form = dialog.children.find(child => child.className === 'rb-dialog-form');
  const input = form.children.find(child => child.tag === 'label')?.children.find(child => child.tag === 'input');
  const action = id => form.children.at(-1).children.find(child => child.dataset.action === id);
  return { overlay, dialog, input, action };
}


module.exports = { createWorkbench, layoutDialog, exclusiveNativeCommands };
