'use strict';

const { addressOf, createSshConfigurations, labelOf } = require('./ssh-configurations');

/**
 * The SSH configurations in the editor: where they are kept, what is asked about a server, and the command behind Tools > SSH Configurations and the
 * window of the same name (desktop/workbench/rocketbrainSshConfigurations.ts).
 */
function registerSshConfigurations(context, vscode) {
  const setting = () => vscode.workspace.getConfiguration('rocketbrain.sshWorkspace'), isTrusted = () => vscode.workspace.isTrusted;
  const ssh = createSshConfigurations({
    state: context.workspaceState, global: context.globalState, secrets: context.secrets, isTrusted,
    profiles: { read: () => setting()?.get('profiles', []) ?? [], write: list => setting().update('profiles', list, vscode.ConfigurationTarget.Global) },
    async askHostKey({ host, port, type, fingerprint }) {
      return await vscode.window.showWarningMessage(`Trust the SSH server ${addressOf({ host, port })}?`, { modal: true, detail: ['This computer has not seen the server before. Compare its key with the one its owner names.',
        `${type}\n${fingerprint}`, 'The key is kept after Yes. A server that shows another one later is refused.'].join('\n\n') }, 'Yes') === 'Yes';
    },
    askSecret: ({ row, kind }) => vscode.window.showInputBox({ title: labelOf(row), password: true, ignoreFocusOut: true,
      prompt: kind === 'password' ? `SSH password of ${row.user} on ${addressOf(row)}` : `Passphrase of the private key ${row.privateKeyPath}` })
  });
  const tests = new Map();
  const answer = async work => { try { return await work(); } catch (error) {
    // Of an error that is not ours nobody knows what it names.
    return { failed: ['ROCKETBRAIN_SSH', 'ROCKETBRAIN_CONNECTION_SECURITY'].includes(error?.code) ? error.message : 'The SSH configurations could not be changed.',
      ...error?.configurationId && { id: error.configurationId }, ...error?.reason && { reason: error.reason } };
  } };
  const state = () => ({ rows: ssh.rows(), restricted: !isTrusted() });
  const actions = {
    list: state,
    apply: async ({ rows, secrets, known }) => { await ssh.apply({ rows, secrets, known }); return state(); },
    async test({ row, secret, testId }) {
      const stop = new AbortController(); tests.set(testId, stop);
      try { return await ssh.test(row, { secret, signal: stop.signal }); } finally { tests.delete(testId); }
    },
    cancelTest: ({ testId }) => { tests.get(testId)?.abort(); return {}; },
    forgetHostKey: async ({ host, port }) => { await ssh.forgetHostKey({ host, port }); return state(); }
  };
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.ssh.configurations', request => answer(async () => {
    if (!Object.hasOwn(actions, request?.action)) return { failed: 'Choose an action for the SSH configurations.' };
    return actions[request.action](request);
  })), { dispose() { for (const stop of tests.values()) stop.abort(); } });
  return ssh;
}

module.exports = { registerSshConfigurations };
