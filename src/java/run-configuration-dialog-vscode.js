'use strict';

const crypto = require('node:crypto');
const { createRunConfigurationDialog } = require('./run-configuration-dialog');
const { createRunConfigurationTemplates } = require('./run-configuration-templates');

const COMMANDS = Object.freeze({ open: 'rocketbrain.java.runConfigDialog.open',
  action: 'rocketbrain.java.runConfigDialog.action' });

function registerRunConfigurationDialog(vscode, workbench, temporaryConfigurations = null,
  {workspaceState=null,testing=()=>null,selection=null,changed=()=>{}}={}) {
  const subscriptions = [];
  let session = null;
  const register = (name, handler) => subscriptions.push(vscode.commands.registerCommand(name, handler));
  const additional=workspaceState&&createRunConfigurationTemplates(workspaceState,workbench,testing,
    ()=>vscode.workspace.isTrusted);
  register(COMMANDS.open, options => {
    if (session) return { sessionId: session.id, ...session.model.snapshot() };
    const id = crypto.randomUUID();
    const model = createRunConfigurationDialog(workbench, {
      isTrusted: () => vscode.workspace.isTrusted, selectedId: options?.selectedId,
      temporaryConfigurations,additional,replaced: (old, id) => selection?.replace(old, id)
    });
    session = { id, model };
    return { sessionId: id, ...model.snapshot() };
  });
  register(COMMANDS.action, async request => {
    if (!session || request?.sessionId !== session.id) {
      throw Error('Reopen Run/Debug Configurations.');
    }
    const { sessionId, ...action } = request;
    const result = await session.model.dispatch(action);
    if (result?.closed && result.started?.configurationId) await selection?.used(result.started.configurationId);
    changed();
    if (result?.closed) { session.model.dispose(); session = null; }
    return result;
  });
  return { additional, dispose() {
    session?.model.dispose(); session = null;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { COMMANDS, registerRunConfigurationDialog };
