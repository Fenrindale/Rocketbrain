'use strict';

const crypto = require('node:crypto');
const { createRunConfigurationDialog } = require('./run-configuration-dialog');
const { createRunConfigurationTemplates } = require('./run-configuration-templates');

const COMMANDS = Object.freeze({ open: 'rocketbrain.java.runConfigDialog.open',
  action: 'rocketbrain.java.runConfigDialog.action',
  list:'rocketbrain.java.runConfigDialog.list',select:'rocketbrain.java.runConfigDialog.select',
  selected:'rocketbrain.java.runConfigDialog.selected',run:'rocketbrain.java.runConfigDialog.run' });

function registerRunConfigurationDialog(vscode, workbench, temporaryConfigurations = null,
  {workspaceState=null,testing=()=>null}={}) {
  const subscriptions = [];
  let session = null,selectedAdditionalId=null;
  const register = (name, handler) => subscriptions.push(vscode.commands.registerCommand(name, handler));
  const additional=workspaceState&&createRunConfigurationTemplates(workspaceState,workbench,testing,
    ()=>vscode.workspace.isTrusted);
  register(COMMANDS.list,()=>workbench.listRunConfigurations().map(row=>({id:row.id,name:row.name,
    type:row.springBoot?'spring-boot':'application'})).concat((additional?.list()||[]).map(row=>({
    id:row.id,name:row.name,type:row.type}))));
  register(COMMANDS.select,async id=>{
    if(!vscode.workspace.isTrusted)throw Error('Trust this workspace before selecting a run configuration.');
    const chosen=additional?.get(id);
    if(chosen){selectedAdditionalId=id;return {id:chosen.id,name:chosen.name,type:chosen.type};}
    selectedAdditionalId=null;
    await vscode.commands.executeCommand('rocketbrain.java.workbench.selectRunConfiguration',id);
    return true;
  });
  register(COMMANDS.selected,()=>{
    const chosen=selectedAdditionalId&&additional?.get(selectedAdditionalId);
    if(!chosen){selectedAdditionalId=null;return null;}
    return {id:chosen.id,name:chosen.name,type:chosen.type};
  });
  register(COMMANDS.run,async options=>{
    if(!vscode.workspace.isTrusted)throw Error('Trust this workspace before running Java project code.');
    const chosen=additional?.get(options?.id);
    if(!chosen)throw Error('The selected test or build configuration is no longer available.');
    selectedAdditionalId=chosen.id;
    return additional.run(chosen.id,{debug:options?.debug===true});
  });
  register(COMMANDS.open, options => {
    if (session) return { sessionId: session.id, ...session.model.snapshot() };
    const id = crypto.randomUUID();
    const model = createRunConfigurationDialog(workbench, {
      isTrusted: () => vscode.workspace.isTrusted, selectedId: options?.selectedId,
      temporaryConfigurations,additional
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
    if(result?.closed && result.started?.configurationId && additional?.get(result.started.configurationId))
      selectedAdditionalId=result.started.configurationId;
    if (result?.closed) { session.model.dispose(); session = null; }
    return result;
  });
  return { dispose() {
    session?.model.dispose(); session = null;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { COMMANDS, registerRunConfigurationDialog };
