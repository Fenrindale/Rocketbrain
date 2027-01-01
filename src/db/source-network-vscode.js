'use strict';

const { connectionProtection } = require('./connection-protection');
const { createSourceNetwork } = require('./source-network');
const { serverOf } = require('./source-tls');
const { createSshTunnels } = require('./ssh-tunnels');
const { registerSshConfigurations } = require('../remote/ssh-configurations-vscode');

/**
 * The way of the data sources to their servers in the editor: the SSH configurations, the tunnels, the settings of the page SSH/SSL, and what is asked
 * about a server on another computer (docs/desktop-05780-ssh-tunnels.md).
 */
function registerSourceNetwork(context, vscode) {
  const ssh = registerSshConfigurations(context, vscode), tunnels = createSshTunnels({ configurations: ssh });
  const network = createSourceNetwork({ state: context.workspaceState, global: context.globalState, secrets: context.secrets, tunnels, configurations: ssh });
  const protect = (engine, profile) => connectionProtection(engine, profile, network.get(profile.id));
  /** Whether a connection may go to another computer without protection. It is asked once for a source and the address of its server. */
  async function approveServer(engine, profile) {
    const protection = protect(engine, profile), { id, name, host, port } = profile;
    if (!protection || ['checked', 'choose'].includes(protection.level)) return true;
    const isOpen = protection.level === 'open', action = 'Connect Anyway';
    return network.accepts(id, { host, port, level: protection.level }, async () => await vscode.window.showWarningMessage(
      isOpen ? `Connect to ${name} without protection?` : `Connect to ${name} without checking its server?`,
      { modal: true, detail: [`${host}${port ? `:${port}` : ''}`, protection.text, 'You are asked once for this data source and this address. Its SSH/SSL page has an SSH tunnel and SSL.'].join('\n\n') }, action) === action);
  }
  /** The question of an engine whose databases can start programs: for every server, but once. A file is asked about each time it is opened. */
  function approveSource({ id, profile, file, endpoint, level }, ask) {
    if (file || ['embedded'].includes(profile?.connectionType)) return ask();
    const { host, port } = serverOf(endpoint) ?? profile;
    return network.accepts(id, { host, port, level: level ?? 'local', isAlways: true }, ask);
  }
  context.subscriptions.push({ dispose: () => tunnels.dispose() });
  return { ...network, ssh, tunnels, protect, approveServer, approveSource };
}

module.exports = { registerSourceNetwork };
