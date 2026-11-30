'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');
const { compiledRegistration, patchListContextMenu } = require('../desktop/patch-workbench.cjs');

const exclusiveNativeCommands = [
  'workbench.action.showCommands', 'workbench.action.openView', 'workbench.view.extensions', 'workbench.extensions.installExtension',
  'workbench.action.chat.open', 'inlineChat.start', 'workbench.action.openWalkthrough',
  'workbench.action.remote.showMenu', 'workbench.userDataSync.actions.turnOn', 'workbench.mcp.listServer',
];

test('list context menus keep Shift+F10 and let chords with other modifiers reach the IDE', () => {
  for (const compiled of [false, true]) {
    const sample = compiled
      ? '.filter(r=>o=r.keyCode===58||r.shiftKey&&r.keyCode===68).filter(r=>r.keyCode===58||r.shiftKey&&r.keyCode===68)'
      : '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
        '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
    const result = patchListContextMenu(sample, compiled);
    assert.equal([...result.matchAll(/!\w+\.ctrlKey\s*&&\s*!\w+\.altKey\s*&&\s*!\w+\.metaKey/g)].length, 2);
    assert.throws(() => patchListContextMenu(result, compiled), /insertion point/);
  }
});

test('compiled desktop file commands resolve native explorer and clipboard services', async () => {
  const editor = { scheme: 'file', fsPath: 'C:\\project\\active file.sql' };
  const selected = { scheme: 'file', fsPath: 'C:\\project\\selected file.dat' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeEditor: { resource: editor },
    selectedFiles: [{ resource: selected, isDirectory: false }]
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.copyActiveFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFileReference');
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.events.at(-1))), ['command', 'rocketbrain.sql.copyFileReferences',
    [{ resource: selected, isDirectory: false }]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.moveSelectedFile');
  assert.deepEqual(workbench.events.filter(event => event[0] === 'clipboard'), [
    ['clipboard', editor.fsPath], ['clipboard', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.filter(event => event[1] === 'rocketbrain.editor.rememberClipboardText'), [
    ['command', 'rocketbrain.editor.rememberClipboardText', editor.fsPath],
    ['command', 'rocketbrain.editor.rememberClipboardText', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.sql.moveFile', selected]);
});

test('copy and cut capture the editor text prepared for the Windows clipboard without reading the system clipboard', async () => {
  const selections = [{ startLineNumber: 2 }];
  let readOnly = false;
  const focused = {
    getSelections: () => selections,
    getOption: option => { assert.equal(option, 105); return readOnly; },
    _getViewModel: () => ({
      model: { getEOL: () => '\r\n' },
      getEditorOption: option => { assert.equal(option, 45); return true; },
      getPlainTextToCopy(ranges, fullLine, forceCRLF) {
        assert.equal(ranges, selections);
        assert.equal(fullLine, true);
        assert.equal(forceCRLF, true);
        return { sourceText: ['first span', 'second span'] };
      }
    })
  };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: focused });
  await flush();
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', false), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCopyAction');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCutAction');
  readOnly = true;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), undefined);
});

test('the editor and tool switcher opens the prior editor and cycles while Control remains down', async () => {
  const editor = name => ({ getName: () => name, getDescription: () => 'src', isDisposed: () => false });
  const first = editor('First.java'), second = editor('Second.java');
  const group = { contains: candidate => [first, second].includes(candidate) };
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [{ editor: first, groupId: 7 }, { editor: second, groupId: 7 }],
    getGroup: id => id === 7 ? group : undefined
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  assert.equal(workbench.picker.title, 'Switch Editor or Tool Window');
  assert.equal(workbench.picker.activeItems[0].label, 'Second.java');
  assert.ok(workbench.picker.items.some(item => item.label === 'Bookmarks'));
  workbench.windowListeners.get('keyup')({ key: 'Control', ctrlKey: false });
  await flush();
  assert.equal(workbench.events.find(item => item[0] === 'open-editor')[1], second);
  assert.equal(workbench.windowListeners.has('keyup'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let consumed = false;
  workbench.windowListeners.get('keydown')({
    key: 'Tab', ctrlKey: true, preventDefault() { consumed = true; }, stopImmediatePropagation() {}
  });
  assert.equal(consumed, true);
  assert.equal(workbench.picker.activeItems[0].label, 'Project');
  workbench.windowListeners.get('keyup')({ key: 'Control', ctrlKey: false });
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain']);
});

test('tool shortcuts focus the last tool and stretch its usable docking edge', async () => {
  const workbench = createWorkbench();
  await flush();
  const sidebar = 'workbench.parts.sidebar', panel = 'workbench.parts.panel';
  workbench.focus(sidebar, 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'right');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize'), [['resize', sidebar, 40, 0]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  workbench.focus('workbench.parts.editor');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusLastTool');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  workbench.button('Terminal').listeners.get('click')();
  await flush();
  workbench.focus(panel, 'terminal');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'down');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize').slice(-2),
    [['resize', panel, 0, 40], ['resize', panel, 0, -40]]);
});

test('recent changes show saved revisions in date order and use the native history comparison', async () => {
  const resource = path => ({ path, toString: () => path });
  const project = resource('/project/Account.java'), elsewhere = resource('/other/Ignore.java');
  const entry = (id, timestamp, resource) => ({ id, timestamp, workingCopy: { name: resource.path.split('/').at(-1), resource } });
  const requested = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    history: { async getAll() { return [project, elsewhere]; }, async getEntries(uri) {
      requested.push(uri);
      return [entry('first', 1000, uri), entry('latest', 2000, uri)];
    } },
    isInsideWorkspace: value => value.path.startsWith('/project/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(requested, [project]);
  assert.deepEqual(Array.from(workbench.picker.items, item => item.entry.id), ['latest', 'first']);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  const selected = workbench.events.at(-1);
  assert.equal(selected[1], 'workbench.action.localHistory.compareWithPrevious');
  assert.equal(selected[2].handle, 'latest');
  assert.equal(selected[2].uri, project);
});

test('recent changes lists each dirty workspace editor once and compares the exact resource with disk', async () => {
  const resource = (path, scheme = 'file') => ({ path, scheme, toString: () => scheme + ':' + path });
  const dirty = resource('/workspace/Dirty.java');
  const outside = resource('/elsewhere/Ignore.java');
  const scratch = resource('/workspace/Scratch.java', 'untitled');
  const saved = resource('/workspace/Saved.java');
  const item = (uri, isDirty) => ({ editor: { resource: uri, isDirty: () => isDirty, getName: () => uri.path.split('/').at(-1) } });
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [item(dirty, true), item(dirty, true), item(outside, true), item(scratch, true), item(saved, false)],
    history: { async getAll() { return []; }, async getEntries() { assert.fail('Unexpected saved entries'); } },
    isInsideWorkspace: uri => uri.path.startsWith('/workspace/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(Array.from(workbench.picker.items, choice => [choice.label, choice.description]), [['Dirty.java', 'Unsaved']]);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  assert.equal(workbench.events.at(-1)[1], 'workbench.files.action.compareWithSaved');
  assert.equal(workbench.events.at(-1)[2], dirty);
});

test('source-control comparison follows the focused Git row regardless of click settings', async () => {
  const resource = name => ({ toString: () => name });
  const sourceUri = resource('file:///repo/Change.txt');
  const head = resource('git:///repo/Change.txt?head'), index = resource('git:///repo/Change.txt?index');
  const provider = { providerId: 'git' };
  const group = { provider };
  const row = { sourceUri, resourceGroup: group, multiDiffEditorOriginalUri: head, multiDiffEditorModifiedUri: index };
  provider.groups = [group];
  group.resources = [row];
  const workbench = createWorkbench('intellij', false, 1, [], { focusedRows: [row] });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);
  workbench.focus('workbench.parts.sidebar', 'workbench.scm');
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  const [, compare] = workbench.events.at(-1);
  assert.equal(compare.original.resource, head);
  assert.equal(compare.modified.resource, index);
});

test('Accept Right applies the prepared hunk to the editable original and rejects stale versions', async () => {
  const from = { start: 3, end: 7 }, to = { start: 4, end: 8 };
  let version = 1, started, finishDiff;
  let readonly = false;
  const edits = [];
  const model = { uri: { scheme: 'file' }, getVersionId: () => version };
  const source = { getVersionId: () => 1, getValueInRange(range) { assert.equal(range, from); return 'new line'; } };
  const position = { lineNumber: 4, equals: other => other === position };
  const selection = { isEmpty: () => true };
  const original = {
    getModel: () => model, hasTextFocus: () => true, getPosition: () => position, getSelection: () => selection,
    getSelections: () => [selection], getOption: () => readonly, pushUndoStop() { edits.push('undo'); },
    executeEdits(_source, changes) { edits.push(...changes); }
  };
  class Diff {
    getOriginalEditor() { return original; }
    getModifiedEditor() { return { getModel: () => source }; }
    waitForDiff() { return started ? new Promise(resolve => { finishDiff = resolve; }) : Promise.resolve(); }
    getDiffComputationResult() {
      return { quitEarly: false, changes2: [{
        original: { isEmpty: false, contains: line => line === 4 },
        innerChanges: [{ originalRange: to, modifiedRange: from }]
      }] };
    }
  }
  const diff = new Diff();
  const workbench = createWorkbench('intellij', false, 1, [], {
    diffClass: Diff, activeEditorPane: { getControl: () => diff }, pick: 'Inline'
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.compareOptions');
  assert.deepEqual(workbench.events.at(-1), ['command', 'diffEditor.setViewMode.inline']);
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.deepEqual(edits.map(item => typeof item === 'string' ? item : item.text), ['undo', 'new line', 'undo']);
  assert.equal(edits[1].range, to);
  readonly = true;
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.equal(edits.length, 3);
  readonly = false;
  started = true;
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  version++;
  finishDiff();
  await pending;
  assert.equal(edits.length, 3);
});

function createWorkbench(initialMode = 'intellij', restoredOutline = false, workspaceFolderCount = 1, restoredNative = [], settings = {}) {
  const contextValues = new Map([
    ['rocketbrain.workspaceMode', initialMode],
    ['isWorkspaceTrusted', true],
    ['workspaceFolderCount', workspaceFolderCount],
  ]);
  const kinds = new Map([
    ['workbench.view.extension.rocketbrain', 0], ['workbench.view.explorer', 0],
    ['workbench.view.debug', 0], ['workbench.view.extension.rocketbrain-query-panel', 1], ['outline', restoredOutline ? 2 : 0],
    ['workbench.view.scm', 0], ['workbench.panel.output', 1], ['rocketbrain.java.runTool', 1], ['rocketbrain.bookmarks.view', 0],
    ['rocketbrain.java.servicesTool', 1], ['rocketbrain.agentSessions.view', 1],
    ['workbench.panel.markers.view', 1], ['terminal', 1],
  ]);
  const visible = new Map(restoredOutline ? [[2, 'outline']] : restoredNative);
  const lastVisible = new Map(visible);
  const locations = new Map([['workbench.parts.sidebar', 0], ['workbench.parts.panel', 1], ['workbench.parts.auxiliarybar', 2]]);
  const partsByLocation = new Map([...locations].map(([part, location]) => [location, part]));
  let activityBarVisible = false;
  let panelPosition = 0;
  let focusedPart;
  let focusedView;
  const windowListeners = new Map();
  const events = [];
  const menus = [];
  const nativeMenus = [
    { command: { id: 'workbench.action.files.openFolder' }, alt: { id: 'workbench.action.openWalkthrough' } },
    { command: { id: 'workbench.view.extensions' } },
    { command: { id: 'workbench.action.chat.open' } },
    { submenu: { id: 'MenubarHomeMenu' } },
  ];
  const providers = ['', '>', '?', 'view ', 'ext install ', 'mcpr ', '#', '@', ':'].map(prefix => ({ prefix }));
  const quickAccess = {
    getQuickAccessProvider(value) {
      return providers.slice(1).find(provider => value.startsWith(provider.prefix)) ?? providers[0];
    },
    getQuickAccessProviders: () => providers,
  };
  const menuRegistry = {
    appendMenuItems(items) { menus.push(...items); },
    getMenuItems() { return nativeMenus; },
  };
  const registeredCommands = new Map();
  const commandRegistry = {
    registerCommand(id, handler) {
      registeredCommands.set(id, { id, handler });
      return { dispose: () => registeredCommands.delete(id) };
    },
    getCommand(id) { return registeredCommands.get(id) ?? { id }; },
    getCommands() {
      const commands = ['workbench.action.files.openFolder', ...exclusiveNativeCommands].map(id => this.getCommand(id)).filter(Boolean);
      return new Map(commands.map(command => [command.id, command]));
    },
  };
  let contextListener;
  let partListener;
  let viewListener;
  let containerListener;
  let Workbench;
  const showTool = id => {
    const location = kinds.get(id);
    const wasVisible = visible.has(location);
    visible.set(location, id);
    lastVisible.set(location, id);
    if (!wasVisible) partListener({ partId: partsByLocation.get(location), visible: true });
  };
  const document = {
    defaultView: { addEventListener(name, listener) { windowListeners.set(name, listener); },
      removeEventListener(name) { windowListeners.delete(name); } },
    createElement(tag) {
      return {
        ownerDocument: document,
        tag, className: '', classList: { toggle() {}, remove() {} },
        children: [], dataset: {}, attributes: new Map(), listeners: new Map(),
        get lastElementChild() { return this.children.at(-1); },
        append(...elements) { this.children.push(...elements); },
        prepend(...elements) { this.children.unshift(...elements); },
        setAttribute(name, value) { this.attributes.set(name, value); },
        querySelector(selector) { return this.children.find(child => '.' + child.className === selector); },
        addEventListener(name, fn) { this.listeners.set(name, fn); },
        removeEventListener(name) { this.listeners.delete(name); },
        remove() {},
      };
    },
  };
  const root = document.createElement('main');
  const parts = new Map(['titlebar', 'editor', 'statusbar', 'activitybar'].map(name => ['workbench.parts.' + name, document.createElement('div')]));
  const title = document.createElement('div');
  title.className = 'titlebar-container';
  parts.get('workbench.parts.titlebar').append(title);
  const left = document.createElement('div');
  left.className = 'titlebar-left';
  title.append(left);
  const statusItems = document.createElement('div');
  statusItems.className = 'left-items';
  parts.get('workbench.parts.statusbar').append(statusItems);

  const decorate = () => {};
  class Store {
    constructor() { this.entries = new Set(); }
    add(entry) { if (entry) this.entries.add(entry); return entry; }
    delete(entry) { this.entries.delete(entry); entry?.dispose?.(); }
    dispose() { for (const item of [...this.entries]) this.delete(item); }
  }
  const historyIdentifier = Symbol();
  const explorerIdentifier = Symbol();
  const clipboardIdentifier = Symbol();
  const editorIdentifier = () => {};
  const diffClass = settings.diffClass ?? class {};
  vm.runInNewContext(compiledRegistration(), {
    P: Store,
    F: { MenubarFileMenu: 'file', MenubarHelpMenu: 'help' },
    De: menuRegistry,
    st(id, type, phase) {
      assert.equal(id, 'rocketbrain.desktop.workbench');
      assert.equal(phase, 3);
      Workbench = type;
    },
    rt: { AfterRestored: 3 },
    ye: decorate, ne: decorate, Ae: decorate, Co: decorate, Tt: decorate, Ed: decorate, hi: decorate,
    le: editorIdentifier, Dt: decorate, We: decorate, $o: decorate,
    ym: diffClass, Zx: historyIdentifier, Tl: explorerIdentifier, so: clipboardIdentifier,
    Ne: class {
      token = { isCancellationRequested: false };
      cancel() { this.token.isCancellationRequested = true; }
      dispose() {}
    },
    tt: decorate, he: { as(key) { assert.equal(key, 'workbench.contributions.quickaccess'); return quickAccess; } },
    lm: { Quickaccess: 'workbench.contributions.quickaccess' }, Ke: commandRegistry,
  });
  const startupCommands = [...commandRegistry.getCommands().keys()];

  const updateContext = (key, value) => {
    contextValues.set(key, value);
    contextListener({ affectsSome: keys => keys.has(key) });
  };
  const commands = { async executeCommand(id, ...args) {
    const command = commandRegistry.getCommand(id);
    if (!command) throw Error(`command '${id}' not found`);
    events.push(['command', id, ...args]);
    if (id === 'rocketbrain.desktop.listRecentWorkingTreeChanges') return settings.externalChanges;
    if (id.startsWith('rocketbrain.mode.')) updateContext('rocketbrain.workspaceMode', id.split('.').at(-1));
    const accessor = { get(service) {
      if (service === decorate) return commands;
      if (service === editorIdentifier) return { activeEditor: settings.activeEditor, activeTextEditorControl: settings.activeTextEditorControl };
      if (service === explorerIdentifier) return { getContext: () => settings.selectedFiles ?? [] };
      if (service === clipboardIdentifier) return { async writeText(text) { events.push(['clipboard', text]); } };
      assert.equal(service, historyIdentifier);
      return settings.history;
    } };
    return command.handler?.(accessor, ...args);
  } };
  let picker;
  const quickInput = {
    async pick(items, options) {
      events.push(['pick', options.placeHolder, Array.from(items, item => item.label)]);
      return items.find(item => item.label === (settings.pick ?? 'Terminal'));
    },
    createQuickPick() {
      let onAccept, onHide;
      picker = {
        activeItems: [], selectedItems: [], value: '',
        hide() { onHide?.(); }, show() {}, dispose() {}, accept() { onAccept?.(); },
        onDidAccept(listener) { onAccept = listener; return { dispose() {} }; },
        onDidHide(listener) { onHide = listener; return { dispose() {} }; },
      };
      return picker;
    },
  };
  new Workbench(
    {
      mainContainer: root,
      getContainer: (_window, part) => parts.get(part),
      isVisible: part => part === 'workbench.parts.activitybar' ? activityBarVisible : visible.has(locations.get(part)),
      onDidChangePartVisibility(fn) { partListener = fn; },
      setPartHidden(hidden, part) {
        const location = locations.get(part);
        events.push(['hidden', hidden, part]);
        if (part === 'workbench.parts.activitybar') activityBarVisible = !hidden;
        if (hidden) visible.delete(location);
        else if (lastVisible.has(location)) visible.set(location, lastVisible.get(location));
        partListener({ partId: part, visible: !hidden });
      },
      isAuxiliaryBarMaximized: () => false,
      focusPart(part) { events.push(['focus-part', part]); },
      hasFocus: part => part === focusedPart,
      getSideBarPosition: () => 0,
      resizePart(part, width, height) { events.push(['resize', part, width, height]); },
      getPanelPosition: () => panelPosition,
      setPanelPosition(position) {
        panelPosition = position;
        events.push(['panel-position', position]);
      },
    },
    commands,
    {
      getContextKeyValue: key => contextValues.get(key),
      onDidChangeContext(fn) { contextListener = fn; },
    },
    {
      getViewContainerById: id => kinds.has(id) ? { id } : null,
      getViewContainerLocation: ({ id }) => kinds.get(id),
      moveViewContainerToLocation({ id }, location) { kinds.set(id, location); },
      getViewDescriptorById: id => kinds.has(id) ? { id } : null,
      getViewLocationById: id => kinds.get(id),
      moveViewToLocation({ id }, location) { kinds.set(id, location); },
    },
    {
      onDidChangeViewVisibility(fn) { viewListener = fn; },
      onDidChangeViewContainerVisibility(fn) { containerListener = fn; },
      async openViewContainer(id) {
        events.push(['open-container', id]);
        showTool(id);
        containerListener({ id, visible: true });
      },
      async openView(id) {
        events.push(['open-view', id]);
        showTool(id);
        viewListener({ id, visible: true });
      },
      isViewVisible: id => visible.get(kinds.get(id)) === id,
      isViewContainerVisible: id => visible.get(kinds.get(id)) === id,
      getFocusedView: () => focusedView ? { id: focusedView } : null,
      getVisibleViewContainer(location) {
        const id = visible.get(location);
        return id ? { id } : null;
      },
    },
    { async whenInstalledExtensionsRegistered() {} },
    { error: assert.fail },
    quickInput,
    { getEditors: () => settings.editors ?? [], activeEditorPane: settings.activeEditorPane,
      async openEditor(...args) { events.push(['open-editor', ...args]); } },
    { getGroup: settings.getGroup ?? (() => undefined) },
    { isInsideWorkspace: settings.isInsideWorkspace ?? (() => true) },
    { lastFocusedList: { getFocus: () => settings.focusedRows ?? [] } },
  );

  const header = title.querySelector('.rb-workbench-header');
  const rail = parts.get('workbench.parts.activitybar').querySelector('.rb-workbench-tool-rail');
  const [javaTools, databaseTools, more] = rail.children;
  const button = label => [...header.children.flatMap(group => group.children), ...javaTools.children, ...databaseTools.children, more]
    .find(element => element.attributes.get('aria-label') === label);
  return { button, events, menus, kinds, root, updateContext, rail, javaTools, databaseTools, statusItems,
    commands, menuRegistry, quickAccess, startupCommands, visible, windowListeners, get picker() { return picker; },
    focus(part, view) { focusedPart = part; focusedView = view; root.listeners.get('focusin')(); } };
}

test('the native shell docks Java and database tools around the editor and restores each mode', async () => {
  const { button, events, kinds, root } = createWorkbench();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'java');
  assert.equal(button('Java Mode').attributes.get('aria-pressed'), 'true');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === false && event[2] === 'workbench.parts.activitybar'));
  assert.equal(kinds.get('workbench.view.debug'), 1);
  assert.equal(kinds.get('outline'), 2);
  assert.equal(events.some(event => event[0] === 'panel-position'), false);
  assert.equal(events.some(event => event[0] === 'open-view' && event[1] === 'outline'), false);

  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'database');
  assert.equal(button('Database Mode').attributes.get('aria-pressed'), 'true');
  assert.equal(kinds.get('workbench.view.explorer'), 2);
  assert.ok(events.some(event => event[0] === 'panel-position' && event[1] === 2));
  assert.deepEqual(events.slice(-3), [
    ['open-container', 'workbench.view.extension.rocketbrain'],
    ['open-container', 'workbench.view.explorer'],
    ['open-container', 'workbench.view.extension.rocketbrain-query-panel'],
  ]);

  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.explorer'), 0);
  assert.deepEqual(events.slice(-3), [
    ['open-container', 'workbench.view.extension.rocketbrain'],
    ['hidden', true, 'workbench.parts.panel'],
    ['hidden', true, 'workbench.parts.auxiliarybar'],
  ]);
});

test('Structure opens on demand and keeps the current window choice across workspace modes', async () => {
  const { button, events } = createWorkbench('intellij', true, 0);
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);

  await click('Structure');
  assert.deepEqual(events.at(-1), ['open-view', 'outline']);
  await click('Database Mode');
  await click('Java Mode');
  assert.deepEqual(events.at(-1), ['open-view', 'outline']);

  await click('Structure');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
  await click('Database Mode');
  await click('Java Mode');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
});

test('the native shell preserves Structure restored in an opened project', async () => {
  const { events } = createWorkbench('intellij', true);
  await flush();
  assert.equal(events.some(event => event[0] === 'open-view' || event[2] === 'workbench.parts.auxiliarybar'), false);
});

test('the native tool window toggle restores only the open panes and preserves active tools', async () => {
  const { button, commands, events, visible } = createWorkbench();
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  await click('Version Control');
  await click('Terminal');
  const javaTools = new Map([[0, 'workbench.view.scm'], [1, 'terminal']]);
  assert.deepEqual(visible, javaTools);
  await toggle();
  assert.equal(visible.size, 0);
  assert.deepEqual(events.slice(-3), [
    ['hidden', true, 'workbench.parts.panel'],
    ['hidden', true, 'workbench.parts.sidebar'],
    ['focus-part', 'workbench.parts.editor'],
  ]);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'false');
  await toggle();
  assert.deepEqual(visible, javaTools);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'true');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'false');

  await click('Structure');
  await toggle();
  await click('Database Mode');
  const databaseTools = new Map([
    [0, 'workbench.view.extension.rocketbrain'], [1, 'workbench.view.extension.rocketbrain-query-panel'], [2, 'workbench.view.explorer'],
  ]);
  assert.deepEqual(visible, databaseTools);
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, databaseTools);
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
});

test('opening a specific tool after hiding the desktop resets the restore point', async () => {
  const { button, commands, visible } = createWorkbench('datagrip');
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  await flush();
  await toggle();
  button('Database Output').listeners.get('click')();
  await flush();
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, new Map([[1, 'workbench.view.extension.rocketbrain-query-panel']]));
});

test('desktop closes previously restored exclusive native panels', async () => {
  const { events } = createWorkbench('intellij', false, 1, [
    [1, '~remote.forwardedPorts'], [2, 'workbench.panel.chatSidebar'],
  ]);
  await flush();
  assert.deepEqual(events.slice(-2), [
    ['hidden', true, 'workbench.parts.panel'], ['hidden', true, 'workbench.parts.auxiliarybar'],
  ]);
});

test('the side rail connects each tool button directly to its native view or command', async () => {
  const { button, events, rail, javaTools, databaseTools, statusItems } = createWorkbench();
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  const pressed = label => button(label).attributes.get('aria-pressed');
  await flush();
  assert.equal(rail.tag, 'nav');
  assert.equal(rail.attributes.get('aria-label'), 'Tool windows');
  assert.equal(javaTools.hidden, false);
  assert.equal(databaseTools.hidden, true);
  assert.deepEqual(statusItems.children, []);
  assert.equal(pressed('Project'), 'true');
  await click('Project');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  assert.equal(pressed('Project'), 'false');
  await click('Project');
  assert.deepEqual(events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain']);

  const panel = 'workbench.parts.panel';
  const targets = [
    ['Version Control', 'open-container', 'workbench.view.scm', 'workbench.parts.sidebar'],
    ['Structure', 'open-view', 'outline', 'workbench.parts.auxiliarybar'],
    ['Output', 'open-view', 'workbench.panel.output', panel],
    ['Run', 'open-view', 'rocketbrain.java.runTool', panel],
    ['Services', 'open-view', 'rocketbrain.java.servicesTool', panel],
    ['Debug', 'open-container', 'workbench.view.debug', panel],
    ['Problems', 'open-view', 'workbench.panel.markers.view', panel],
    ['Terminal', 'open-view', 'terminal', panel],
  ];
  for (const [label, action, id, part] of targets) {
    await click(label);
    assert.deepEqual(events.at(-1), [action, id]);
    assert.equal(pressed(label), 'true');
    await click(label);
    assert.deepEqual(events.at(-1), ['hidden', true, part]);
    assert.equal(pressed(label), 'false');
  }

  await click('More Tools');
  assert.deepEqual(events.at(-2), ['pick', 'Select a tool window',
    ['Project', 'Bookmarks', 'Structure', 'Version Control', 'Output', 'Run', 'Debug', 'Problems', 'Services', 'Terminal']]);
  assert.deepEqual(events.at(-1), ['open-view', 'terminal']);
  await click('Database Mode');
  assert.equal(javaTools.hidden, true);
  assert.equal(databaseTools.hidden, false);
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Explorer');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  await click('Database Explorer');
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Output');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
  await click('Files');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
  await click('More Tools');
  assert.deepEqual(events.at(-1), ['pick', 'Select a tool window', ['Database Explorer', 'Database Output', 'Files', 'Agent Sessions']]);
  await click('Agent Sessions');
  assert.deepEqual(events.at(-1), ['open-view', 'rocketbrain.agentSessions.view']);
  assert.equal(pressed('Agent Sessions'), 'true');
  await click('Agent Sessions');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
});

test('desktop filters native commands at startup and blocks their menus and quick access prefixes', async () => {
  const { commands, events, menuRegistry, quickAccess, startupCommands } = createWorkbench();
  await flush();
  assert.deepEqual(startupCommands, ['workbench.action.files.openFolder']);
  const menu = menuRegistry.getMenuItems('any');
  assert.equal(menu.length, 1);
  assert.equal(menu[0].command.id, 'workbench.action.files.openFolder');
  assert.equal(menu[0].alt, undefined);
  for (const command of exclusiveNativeCommands) {
    await assert.rejects(commands.executeCommand(command), /not found/);
    assert.equal(events.some(event => event[1] === command), false);
  }
  for (const command of [
    'workbench.action.quickOpen', 'workbench.action.files.openFolder', 'workbench.action.openSettings',
    'workbench.action.terminal.toggleTerminal', 'rocketbrain.searchEverywhere', 'rocketbrain.desktop.checkForUpdates',
  ]) {
    await commands.executeCommand(command);
    assert.deepEqual(events.at(-1), ['command', command]);
  }
  for (const value of ['>show commands', 'view Terminal', 'ext install Java', 'mcpr resource', '?']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, '');
  }
  for (const value of ['#workspace symbol', '@reference', ':42']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, value[0]);
  }
  assert.deepEqual(Array.from(quickAccess.getQuickAccessProviders(), item => item.prefix), ['', '#', '@', ':']);
});

test('the native shell uses real actions and observes workspace and SQL context enablement', async () => {
  const { button, events, menus, updateContext } = createWorkbench('datagrip');
  assert.equal(button('Run SQL').disabled, true);
  updateContext('rocketbrain.sqlToolbarRunnable', true);
  assert.equal(button('Run SQL').disabled, false);
  assert.equal(button('Commit').disabled, true);
  updateContext('rocketbrain.sqlToolbarPendingTransaction', true);
  assert.equal(button('Commit').disabled, false);
  updateContext('isWorkspaceTrusted', false);
  assert.equal(button('Run SQL').disabled, true);
  assert.equal(button('Run Java').disabled, true);
  updateContext('isWorkspaceTrusted', true);
  assert.equal(button('Run Java').disabled, false);

  button('Check for Updates').listeners.get('click')();
  button('Java Setup').listeners.get('click')();
  await flush();
  assert.deepEqual(menus.map(({ id, item }) => [id, item.command.id]), [
    ['file', 'rocketbrain.java.setup'],
    ['help', 'rocketbrain.desktop.checkForUpdates'],
  ]);
  assert.ok(events.some(event => event[1] === 'rocketbrain.desktop.checkForUpdates'));
  assert.ok(events.some(event => event[1] === 'rocketbrain.java.setup'));
});

test('recent changes delivers a tracked working-tree pick as its own immutable comparison request', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    externalChanges: [{ id: 'captured-working-tree-choice', label: 'Unopened.java', detail: 'src/Unopened.java' }],
    history: { async getAll() { return []; } }
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  const picked = workbench.picker.items[0];
  assert.deepEqual([picked.label, picked.description, picked.detail], ['Unopened.java', 'Git Working Tree', 'src/Unopened.java']);
  workbench.picker.selectedItems = [picked];
  workbench.picker.accept();
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.desktop.compareRecentWorkingTreeChange', 'captured-working-tree-choice']);
});
