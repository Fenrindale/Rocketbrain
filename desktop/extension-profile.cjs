'use strict';

const fs = require('node:fs');
const { desktopProfileVersion, isDesktopExcludedContribution } = require('../src/desktop-extension-profile');

function desktopMenuEntry(entry) {
  if (isDesktopExcludedContribution(entry.command)) return [];
  if (!isDesktopExcludedContribution(entry.alt)) return [entry];
  const { alt, ...primary } = entry;
  return [primary];
}

function desktopKeybinding(binding) {
  if (isDesktopExcludedContribution(binding.command)) return false;
  if (['rocketbrain.searchEverywhere', 'rocketbrain.runQuery'].includes(binding.command)) return false;
  if (/\brocketbrain\.keyboardProfile\.enabled\b/.test(binding.when || '')) return false;
  // Desktop has separate native workspace actions and no Rocketbrain chord layer.
  return !['key', 'win', 'linux', 'mac'].some(platform =>
    /^(?:ctrl|cmd)\+k\s/i.test(binding[platform] || ''));
}

function contributeCopyReference(contributions) {
  const contexts = [
    ['rocketbrain.sql.copyReference', 'editor/context', 'editorLangId == sql'],
    ['rocketbrain.desktop.copySelectedFileReference', 'explorer/context', 'resourceScheme == file'],
    ['rocketbrain.connections.copyReference', 'view/item/context',
      'view == rocketbrain.connections && viewItem == rocketbrain.connectionProfile'],
    ['rocketbrain.java.copyReference','editor/context','resourceScheme == file','intellij'],
    ['rocketbrain.project.copyReference','view/item/context','view == rocketbrain.project','intellij'],
    ['rocketbrain.project.copyPath','view/item/context','view == rocketbrain.project','intellij','Copy Absolute Path']
  ];
  contributions.menus.commandPalette ??= [];
  for (const [command, menu, when, mode = 'datagrip', title = 'Copy Reference'] of contexts) {
    const availability = 'rocketbrain.workspaceMode == ' + mode +
      (command === 'rocketbrain.project.copyPath' ? '' : ' && isWorkspaceTrusted');
    const existing = contributions.commands.find(candidate => candidate.command === command);
    if (existing) existing.title = title;
    else {
      contributions.commands.push({ command, title, category: mode === 'intellij' ? 'Java' : 'Database', enablement: availability });
      contributions.menus.commandPalette.push({ command, when: 'false' });
    }
    contributions.menus[menu] ??= [];
    const context = availability + ' && ' + when;
    if (!contributions.menus[menu].some(entry => entry.command === command && entry.when === context)) {
      contributions.menus[menu].push({ command, when: context, group: 'copy@2' });
    }
  }
  const catalogCommand = contributions.commands.find(entry => entry.command === 'rocketbrain.schemaCatalog.copyReference');
  if (catalogCommand) catalogCommand.title = 'Copy Reference';
}

function desktopConfiguration(configuration) {
  if (!configuration.properties) return configuration;
  const properties = Object.fromEntries(
    Object.entries(configuration.properties).filter(([id]) => !isDesktopExcludedContribution(id)));
  return { ...configuration, properties };
}

function contributeAgentSessions(contributions) {
  const prefix = 'rocketbrain.agentSessions.';
  const view = prefix + 'view';
  const container = 'rocketbrain-agent-sessions';
  if (contributions.viewsContainers.panel.some(entry => entry.id === container)) return;
  const databaseMode = 'rocketbrain.workspaceMode == datagrip';
  const trustedMode = databaseMode + ' && isWorkspaceTrusted';
  const commands = [
    ['start', 'Start Agent Session', 'add'], ['configure', 'Configure Local Agents', 'settings-gear'],
    ['open', 'Open Session Transcript', 'comment-discussion'], ['continue', 'Continue Agent Session', 'play'],
    ['cancel', 'Cancel Agent Prompt', 'debug-stop']
  ];
  contributions.viewsContainers.panel.push({ id: container, title: 'Agent Sessions', icon: 'media/rocketbrain.svg' });
  contributions.views[container] = [{ id: view, name: 'Agent Sessions', when: databaseMode }];
  contributions.commands.push(...commands.map(([id, title, icon]) => ({ command: prefix + id, title,
    category: 'Agent Sessions', icon: '$(' + icon + ')', enablement: trustedMode })));
  contributions.menus['commandPalette'] ??= [];
  contributions.menus['commandPalette'].push(...commands.map(([id]) => ({ command: prefix + id,
    when: id === 'start' || id === 'configure' ? trustedMode : 'false' })));
  contributions.menus['view/title'] ??= [];
  contributions.menus['view/title'].push(...['start', 'configure'].map((id, index) => ({ command: prefix + id,
    when: 'view == ' + view + ' && ' + trustedMode, group: 'navigation@' + (index + 1) })));
  contributions.menus['view/item/context'] ??= [];
  contributions.menus['view/item/context'].push(...[['continue', 'continuable'], ['cancel', 'running']].map(([id, state]) => ({
    command: prefix + id, when: 'view == ' + view + ' && viewItem == ' + prefix + state + ' && ' + trustedMode, group: 'inline@1'
  })));

  const properties = {
    [prefix + 'profiles']: {
      type: 'array', scope: 'application', default: [], maxItems: 12,
      description: 'Local ACP v1 agents for Database mode. The selected program runs as the local user and receives the chosen workspace folder and prompt.',
      items: { type: 'object', required: ['label', 'executable'], properties: {
        label: { type: 'string', description: 'Display name for the local agent.' },
        executable: { type: 'string', description: 'Absolute path to the local ACP executable.' },
        args: { type: 'array', default: [], maxItems: 32, items: { type: 'string' }, description: 'Literal arguments for the agent stdio mode.' }
      } }
    }
  };
  if (Array.isArray(contributions.configuration)) contributions.configuration.push({ title: 'Agent Sessions', properties });
  else contributions.configuration = { ...contributions.configuration,
    properties: { ...contributions.configuration?.properties, ...properties } };
}

function applyDesktopExtensionProfile(manifest) {
  if (manifest.name !== 'rocketbrain' || manifest.publisher !== 'rocketbrain-local' || !manifest.contributes) {
    throw new Error('Expected the bundled Rocketbrain extension manifest.');
  }
  const result = structuredClone(manifest);
  const contributions = result.contributes;
  result.rocketbrainDesktopProfile = { version: desktopProfileVersion };
  result.enabledApiProposals = [...new Set([...(result.enabledApiProposals || []), 'treeViewActiveItem'])];
  result.activationEvents = (result.activationEvents || []).filter(event =>
    !isDesktopExcludedContribution(event.slice(event.indexOf(':') + 1)));
  result.categories = (result.categories || []).filter(category => category !== 'Themes');
  const trust = result.capabilities?.untrustedWorkspaces;
  if (trust) trust.description = 'Java project import and network database sessions require a trusted workspace.';
  if (trust?.restrictedConfigurations) {
    trust.restrictedConfigurations = trust.restrictedConfigurations.filter(id => !isDesktopExcludedContribution(id));
  }
  contributions.notebooks = (contributions.notebooks || []).filter(entry => !isDesktopExcludedContribution(entry.type));
  contributions.commands = (contributions.commands || []).filter(entry => !isDesktopExcludedContribution(entry.command));
  for (const container of contributions.viewsContainers?.panel || []) {
    if (container.id === 'rocketbrain-query-panel') container.title = 'Database Output';
  }
  for (const view of contributions.views?.['rocketbrain-query-panel'] || []) {
    if (view.id === 'rocketbrain.results') view.name = 'Database Output';
  }
  contributions.viewsContainers ??= {};
  contributions.viewsContainers.panel ??= [];
  contributions.views ??= {};
  for (const [id, name, viewId] of [
    ['rocketbrain-java-run', 'Run', 'rocketbrain.java.runTool'],
    ['rocketbrain-java-services', 'Services', 'rocketbrain.java.servicesTool']
  ]) {
    if (!contributions.viewsContainers.panel.some(container => container.id === id)) {
      contributions.viewsContainers.panel.push({ id, title: name, icon: 'media/rocketbrain.svg' });
    }
    const existing = contributions.views[id] || [];
    contributions.views[id] = [
      { id: viewId, name, type: 'webview', when: 'rocketbrain.workspaceMode == intellij' },
      ...existing.filter(view => view.id !== viewId)
    ];
  }
  contributions.keybindings = (contributions.keybindings || []).filter(desktopKeybinding);
  contributions.menus = Object.fromEntries(Object.entries(contributions.menus || {})
    .map(([id, entries]) => [id, entries.flatMap(desktopMenuEntry)])
    .filter(([, entries]) => entries.length > 0));
  contributeCopyReference(contributions);
  contributions.viewsWelcome = (contributions.viewsWelcome || [])
    .filter(entry => ![...entry.contents.matchAll(/\bcommand:([^?)\s]+)/g)]
      .some(([, id]) => isDesktopExcludedContribution(id)))
    .map(entry => entry.view === 'rocketbrain.databases' && entry.contents.includes('local sample')
      ? { ...entry, contents: 'Create Data Source\n[MySQL](command:rocketbrain.connections.add?%5B%22mysql%22%5D)\n[MariaDB](command:rocketbrain.connections.add?%5B%22mariadb%22%5D)\n[Choose Data Source…](command:rocketbrain.connections.add)' }
      : entry);
  if (Array.isArray(contributions.configuration)) {
    contributions.configuration = contributions.configuration.map(desktopConfiguration);
  } else if (contributions.configuration) {
    contributions.configuration = desktopConfiguration(contributions.configuration);
  }
  contributeAgentSessions(contributions);
  contributions.configurationDefaults = {
    ...contributions.configurationDefaults,
    'workbench.startupEditor': 'none',
    'window.commandCenter': false,
    'workbench.layoutControl.enabled': false,
    'chat.disableAIFeatures': true,
    'extensions.ignoreRecommendations': true,
    'workbench.editor.limit.enabled': true,
    'workbench.editor.limit.value': 10,
    'workbench.editor.limit.perEditorGroup': true,
    'workbench.editor.limit.excludeDirty': false,
    'terminal.integrated.commandsToSkipShell': [...new Set([
      ...(contributions.configurationDefaults?.['terminal.integrated.commandsToSkipShell'] ?? []),
      'rocketbrain.desktop.toggleToolWindows',
    ])],
  };
  delete contributions.themes;
  return result;
}

if (require.main === module) {
  try {
    const [file, ...extra] = process.argv.slice(2);
    if (!file || extra.length) throw new Error('Usage: node desktop/extension-profile.cjs <built-in package.json>');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const projected = applyDesktopExtensionProfile(manifest);
    fs.writeFileSync(file, JSON.stringify(projected, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({
      profileVersion: desktopProfileVersion,
      removedCommands: manifest.contributes.commands.length - projected.contributes.commands.length,
      removedKeybindings: manifest.contributes.keybindings.length - projected.contributes.keybindings.length,
    }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { applyDesktopExtensionProfile };
