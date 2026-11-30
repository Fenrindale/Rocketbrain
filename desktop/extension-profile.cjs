'use strict';

const fs = require('node:fs');
const { desktopProfileVersion, isDesktopExcludedContribution } = require('../src/desktop-extension-profile');
const selectedConsoleBinding = {
  command: 'rocketbrain.connections.openSelectedConsole',
  key: 'f4',
  when: 'focusedView == rocketbrain.connections && listFocus && rocketbrain.connections.sourceSelected && rocketbrain.workspaceMode == datagrip && isWorkspaceTrusted',
};
const selectedTableBinding = {
  command: 'rocketbrain.openSelectedTable',
  key: 'f4',
  when: 'focusedView == rocketbrain.databases && listFocus && rocketbrain.databaseTableSelected && rocketbrain.workspaceMode == datagrip && isWorkspaceTrusted',
};

function desktopMenuEntry(entry) {
  if (isDesktopExcludedContribution(entry.command)) return [];
  if (!isDesktopExcludedContribution(entry.alt)) return [entry];
  const { alt, ...primary } = entry;
  return [primary];
}

function desktopKeybinding(binding) {
  if (isDesktopExcludedContribution(binding.command)) return false;
  if (binding.command === 'rocketbrain.searchEverywhere') return false;
  if (/\brocketbrain\.keyboardProfile\.enabled\b/.test(binding.when || '')) return false;
  // Desktop has separate native workspace actions and no Rocketbrain chord layer.
  return !['key', 'win', 'linux', 'mac'].some(platform =>
    /^(?:ctrl|cmd)\+k\s/i.test(binding[platform] || ''));
}

function desktopConfiguration(configuration) {
  if (!configuration.properties) return configuration;
  const properties = Object.fromEntries(
    Object.entries(configuration.properties).filter(([id]) => !isDesktopExcludedContribution(id)));
  return { ...configuration, properties };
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
  contributions.keybindings = (contributions.keybindings || []).filter(binding =>
    desktopKeybinding(binding) && binding.command !== selectedConsoleBinding.command && binding.command !== selectedTableBinding.command);
  contributions.keybindings.push(selectedConsoleBinding, selectedTableBinding);
  contributions.menus = Object.fromEntries(Object.entries(contributions.menus || {})
    .map(([id, entries]) => [id, entries.flatMap(desktopMenuEntry)])
    .filter(([, entries]) => entries.length > 0));
  contributions.viewsWelcome = (contributions.viewsWelcome || [])
    .filter(entry => ![...entry.contents.matchAll(/\bcommand:([^?)\s]+)/g)]
      .some(([, id]) => isDesktopExcludedContribution(id)))
    .map(entry => entry.view === 'rocketbrain.databases' && entry.contents.includes('local sample')
      ? { ...entry, contents: 'Connect a data source to browse tables.\n[Add Database Connection](command:rocketbrain.connections.add)' }
      : entry);
  if (Array.isArray(contributions.configuration)) {
    contributions.configuration = contributions.configuration.map(desktopConfiguration);
  } else if (contributions.configuration) {
    contributions.configuration = desktopConfiguration(contributions.configuration);
  }
  contributions.configurationDefaults = {
    ...contributions.configurationDefaults,
    'workbench.startupEditor': 'none',
    'window.commandCenter': false,
    'workbench.layoutControl.enabled': false,
    'chat.disableAIFeatures': true,
    'extensions.ignoreRecommendations': true,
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
