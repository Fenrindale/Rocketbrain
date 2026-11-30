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

function createWorkbench(initialMode = 'intellij', restoredOutline = false, workspaceFolderCount = 1, restoredNative = []) {
  const contextValues = new Map([
    ['rocketbrain.workspaceMode', initialMode],
    ['isWorkspaceTrusted', true],
    ['workspaceFolderCount', workspaceFolderCount],
  ]);
  const kinds = new Map([
    ['workbench.view.extension.rocketbrain', 0], ['workbench.view.explorer', 0],
    ['workbench.view.debug', 0], ['workbench.view.extension.rocketbrain-query-panel', 1], ['outline', restoredOutline ? 2 : 0],
    ['workbench.view.scm', 0], ['workbench.panel.output', 1], ['workbench.panel.repl.view', 1],
    ['workbench.panel.markers.view', 1], ['terminal', 1],
  ]);
  const visible = new Map(restoredOutline ? [[2, 'outline']] : restoredNative);
  const lastVisible = new Map(visible);
  const locations = new Map([['workbench.parts.sidebar', 0], ['workbench.parts.panel', 1], ['workbench.parts.auxiliarybar', 2]]);
  const partsByLocation = new Map([...locations].map(([part, location]) => [location, part]));
  let activityBarVisible = false;
  let panelPosition = 0;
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
    defaultView: {},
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
  vm.runInNewContext(compiledRegistration(), {
    P: class { add() {} dispose() {} },
    F: { MenubarFileMenu: 'file', MenubarHelpMenu: 'help' },
    De: menuRegistry,
    st(id, type, phase) {
      assert.equal(id, 'rocketbrain.desktop.workbench');
      assert.equal(phase, 3);
      Workbench = type;
    },
    rt: { AfterRestored: 3 },
    ye: decorate, ne: decorate, Ae: decorate, Co: decorate, Tt: decorate, Ed: decorate, hi: decorate,
    tt: decorate, he: { as(key) { assert.equal(key, 'workbench.contributions.quickaccess'); return quickAccess; } },
    lm: { Quickaccess: 'workbench.contributions.quickaccess' }, Ke: commandRegistry,
  });
  const startupCommands = [...commandRegistry.getCommands().keys()];

  const updateContext = (key, value) => {
    contextValues.set(key, value);
    contextListener({ affectsSome: keys => keys.has(key) });
  };
  const commands = { async executeCommand(id) {
    const command = commandRegistry.getCommand(id);
    if (!command) throw Error(`command '${id}' not found`);
    events.push(['command', id]);
    if (id.startsWith('rocketbrain.mode.')) updateContext('rocketbrain.workspaceMode', id.split('.').at(-1));
    return command.handler?.();
  } };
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
      getVisibleViewContainer(location) {
        const id = visible.get(location);
        return id ? { id } : null;
      },
    },
    { async whenInstalledExtensionsRegistered() {} },
    { error: assert.fail },
    { async pick(items, options) {
      events.push(['pick', options.placeHolder, Array.from(items, item => item.label)]);
      return items.find(item => item.label === 'Terminal');
    } },
  );

  const header = title.querySelector('.rb-workbench-header');
  const rail = parts.get('workbench.parts.activitybar').querySelector('.rb-workbench-tool-rail');
  const [javaTools, databaseTools, more] = rail.children;
  const button = label => [...header.children.flatMap(group => group.children), ...javaTools.children, ...databaseTools.children, more]
    .find(element => element.attributes.get('aria-label') === label);
  return { button, events, menus, kinds, root, updateContext, rail, javaTools, databaseTools, statusItems, commands, menuRegistry, quickAccess, startupCommands, visible };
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
    ['Run', 'open-view', 'workbench.panel.repl.view', panel],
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
    ['Project', 'Structure', 'Version Control', 'Output', 'Run', 'Debug', 'Problems', 'Terminal']]);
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
  assert.deepEqual(events.at(-1), ['pick', 'Select a tool window', ['Database Explorer', 'Database Output', 'Files']]);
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
