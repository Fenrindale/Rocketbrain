'use strict';

const { isRocketbrainDesktop } = require('../workspace-mode');
const { prepareRoutineRefactor, prepareRoutineSignature, describeRoutineSignature, describeRoutineInvocation,
  describeRoutineParameter } = require('./sql-routine-refactoring');
const { registerWorkspaceRoutineSignature } = require('./sql-routine-workspace-vscode');
const { prepareSubqueryAsCte } = require('./sql-subquery-cte');

function registerSqlRefactorings(vscode, { database, sqlAnalysis }) {
  const workspaceSignature = registerWorkspaceRoutineSignature(vscode, database, sqlAnalysis);
  let disposed = false;
  const liveIdentity = () => JSON.stringify(database.liveCatalogIdentity());
  function frame() {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (disposed || !vscode.workspace.isTrusted || document?.languageId !== 'sql' || document.isClosed ||
        editor.selections.length !== 1 || !['file', 'untitled'].includes(document.uri.scheme) || sqlAnalysis.virtualActive(document)) {
      throw Error('Open editable SQL source in a trusted workspace.');
    }
    const selection = editor.selection;
    const version = document.version;
    const identity = liveIdentity();
    const profile = sqlAnalysis.snapshot();
    return { editor, document, selection, version, identity,
      range: { start: document.offsetAt(selection.start), end: document.offsetAt(selection.end) },
      options: { dialect: profile?.dialect ?? 'mysql', database: profile?.database, sqlMode: profile?.sqlMode },
      assertSource() {
        if (disposed || !vscode.workspace.isTrusted || document.isClosed || document.version !== version ||
            liveIdentity() !== identity || sqlAnalysis.virtualActive(document)) {
          throw Error('The source or database connection changed. Open Refactor This again.');
        }
      },
      assertEditor() {
        this.assertSource();
        if (vscode.window.activeTextEditor !== editor || !selection.isEqual(editor.selection) || editor.selections.length !== 1) {
          throw Error('The SQL editor selection changed. Open Refactor This again.');
        }
      }
    };
  }

  function routine(source, mode) {
    const text = source.document.getText();
    const prepare = () => prepareRoutineRefactor(text, source.range, source.options, mode);
    if (mode === 'variable') return prepare();
    return { ...workspacePlan(source, prepare, () => describeRoutineParameter(text, source.range, source.options)), mode };
  }

  function signature(source) {
    const text = source.document.getText(), offset = source.document.offsetAt(source.selection.active);
    try {
      return workspacePlan(source, () => prepareRoutineSignature(text, offset, source.options),
        () => describeRoutineSignature(text, offset, source.options));
    } catch (error) {
      if (!workspaceSignature.folderFor(source.document)) throw error;
      const invocation = describeRoutineInvocation(text, offset, { ...source.options, catalog: database.liveCatalogSnapshot?.() });
      if (!invocation) throw error;
      return { name: invocation.name, requiresWorkspace: true, fromInvocation: true };
    }
  }

  function workspacePlan(source, prepare, describe) {
    const folder = workspaceSignature.folderFor(source.document);
    const workspaceAvailable = candidate => Boolean(folder && candidate.schema && /^[A-Za-z0-9_$]+$/u.test(candidate.name));
    try {
      const plan = prepare();
      const available = workspaceAvailable(plan);
      if (plan.callerSpecific && available) return { name: plan.name, requiresWorkspace: true };
      return { ...plan, workspaceAvailable: available };
    } catch (error) {
      if (!folder) throw error;
      const declaration = describe();
      if (!workspaceAvailable(declaration)) throw error;
      return { name: declaration.name, requiresWorkspace: true };
    }
  }

  function apply(source, changes) {
    source.assertEditor();
    return source.editor.edit(builder => {
      for (const change of changes) builder.replace(new vscode.Range(source.document.positionAt(change.start), source.document.positionAt(change.end)), change.text);
    }, { undoStopBefore: true, undoStopAfter: true });
  }

  function applyRoutineChanges(source, plan, changes) {
    return plan.review ? plan.review(changes) : apply(source, changes);
  }

  async function introduce(source, plan) {
    source.assertEditor();
    if (plan.requiresWorkspace) return introduce(source, await workspaceSignature.capture(source, 'parameter'));
    if (plan.workspaceAvailable) {
      const local = { label: 'This SQL File' };
      const workspace = { label: 'Review Workspace CALLs…' };
      const choice = await vscode.window.showQuickPick([local, workspace], { title: 'Introduce Parameter Scope' });
      if (choice === workspace) return introduce(source, await workspaceSignature.capture(source, 'parameter'));
      if (choice !== local) return;
      source.assertEditor();
    }
    const variable = plan.mode === 'variable';
    const name = await vscode.window.showInputBox({ title: variable ? 'Introduce Variable' : 'Introduce Parameter', value: plan.suggested,
      prompt: variable ? `Name the ${plan.type} local in ${plan.name}` :
        `Name the ${plan.type} input in ${plan.name}. Updates ${plan.callCount} direct CALL(s) ${plan.review ? 'across the workspace' : 'in this file'}. Review external callers before deployment.`,
      validateInput(value) { try { plan.plan(value); } catch (error) { return error.message; } } });
    if (name === undefined) return;
    return applyRoutineChanges(source, plan, plan.plan(name));
  }

  function validateInput(check) {
    return value => { try { check(value); } catch (error) { return error.message; } };
  }

  async function addParameter(source, plan) {
    const modes = [{ label: 'IN', description: 'Input value' }, { label: 'OUT', description: 'Output variable' },
      { label: 'INOUT', description: 'Input and output variable' }];
    const fn = plan.type === 'FUNCTION';
    const mode = fn ? modes[0] : await vscode.window.showQuickPick(modes, { title: 'Parameter Mode' });
    if (!modes.includes(mode)) return;
    source.assertEditor();
    const name = await vscode.window.showInputBox({ title: 'Parameter Name', validateInput: validateInput(plan.checkName) });
    if (name === undefined) return;
    source.assertEditor();
    const type = await vscode.window.showInputBox({ title: 'Parameter Type', value: 'BIGINT', validateInput: validateInput(plan.checkType) });
    if (type === undefined) return;
    source.assertEditor();
    const argumentsFor = value => ({ name, mode: mode.label, type, value });
    const value = await vscode.window.showInputBox({ title: fn ? 'New Function Argument' : 'New CALL Argument',
      prompt: mode.label === 'IN' ? 'Enter a literal for all matching ' + (fn ? 'function invocations' : 'CALLs') :
        'Enter a writable @variable for all matching CALLs',
      value: mode.label === 'IN' ? 'NULL' : '', validateInput: validateInput(value => plan.add(argumentsFor(value))) });
    if (value !== undefined) return applyRoutineChanges(source, plan, plan.add(argumentsFor(value)));
  }

  async function changeSignature(source, plan) {
    source.assertEditor();
    if (plan.requiresWorkspace) {
      return changeSignature(source, await workspaceSignature.capture(source, plan.fromInvocation ? 'invocation' : 'signature'));
    }
    const entries = plan.parameters.map((parameter, index) => ({ label: parameter.name,
      description: `${parameter.mode} ${parameter.type}`, index, unused: parameter.unused }));
    const unused = entries.filter(item => item.unused);
    const renameable = entries.filter(item => plan.renameable.includes(item.index));
    const add = { label: 'Add Parameter…' }, remove = { label: 'Remove Unused Parameter…' };
    const rename = { label: 'Rename IN Parameter…' };
    const workspace = { label: 'Review Workspace CALLs…' };
    const invocation = plan.type === 'FUNCTION' ? 'function invocation' : 'direct CALL';
    const choices = [...(entries.length > 1 ? entries : []), add, ...(unused.length ? [remove] : []),
      ...(renameable.length ? [rename] : []),
      ...(plan.workspaceAvailable ? [workspace] : [])];
    const choice = await vscode.window.showQuickPick(choices, { title: 'Change Signature · ' + plan.name,
      placeHolder: plan.review ? `Review updates to ${plan.callCount} ${invocation}(s) in the workspace folder.` :
        `Updates ${plan.callCount} ${invocation}(s) in this file. Review external callers before deployment.` });
    if (!choices.includes(choice)) return;
    source.assertEditor();
    if (choice === workspace) return changeSignature(source, await workspaceSignature.capture(source));
    if (choice === add) return addParameter(source, plan);
    if (choice === rename) {
      const selected = await vscode.window.showQuickPick(renameable, { title: 'Rename IN Parameter' });
      if (!renameable.includes(selected)) return;
      source.assertEditor();
      const name = await vscode.window.showInputBox({ title: 'Parameter Name', value: selected.label,
        validateInput: validateInput(value => plan.rename(selected.index, value)) });
      if (name !== undefined) return applyRoutineChanges(source, plan, plan.rename(selected.index, name));
      return;
    }
    if (choice === remove) {
      const selected = await vscode.window.showQuickPick(unused, { title: 'Remove Unused Parameter',
        placeHolder: 'Removes the declaration and its argument from every matched ' + invocation });
      if (unused.includes(selected)) return applyRoutineChanges(source, plan, plan.remove(selected.index));
      return;
    }
    const positions = entries.filter(item => item.index !== choice.index).map(item => ({
      label: `Position ${item.index + 1}`, description: `Currently ${item.label}`, index: item.index
    }));
    const target = await vscode.window.showQuickPick(positions, { title: 'Move ' + choice.label });
    if (positions.includes(target)) return applyRoutineChanges(source, plan, plan.plan(choice.index, target.index));
  }

  async function refactorThis() {
    const source = frame();
    const actions = [];
    try {
      const prepared = sqlAnalysis.prepareRename(source.document, source.selection.active);
      if (prepared) actions.push({ label: 'Rename…', description: prepared.placeholder,
        run: () => vscode.commands.executeCommand(isRocketbrainDesktop(vscode) ? 'rocketbrain.refactoring.rename' : 'editor.action.rename') });
    } catch { /* The selection may be a catalog target or a stored routine expression. */ }

    if (!actions.length) {
      let catalog;
      try { catalog = sqlAnalysis.catalogTargetAt(source.document, source.selection.active); }
      catch { /* A SQL draft can still use local refactorings while disconnected. */ }
      if (catalog && ['table', 'column'].includes(catalog.kind)) {
        actions.push({ label: `Rename ${catalog.kind === 'table' ? 'Table' : 'Column'}…`, description: catalog.column ?? catalog.table,
          run: () => vscode.commands.executeCommand(catalog.kind === 'table' ? 'rocketbrain.schema.renameTable' : 'rocketbrain.schema.renameColumn',
            { table: { name: catalog.table }, column: catalog.column, database: catalog.database, assertSource: source.assertSource }) });
      }
    }
    for (const [mode, label] of [['variable', 'Introduce Variable…'], ['parameter', 'Introduce Parameter…']]) {
      try {
        const plan = routine(source, mode);
        actions.push({ label, description: plan.name, run: () => introduce(source, plan) });
      } catch { /* Refactor This presents only actions supported at this selection. */ }
    }
    const cte = prepareSubqueryAsCte(source.document.getText(), source.range);
    if (cte) actions.push({ label: 'Subquery as CTE…',
      description: 'Extract the selected derived table', run: () => extractCte(source, cte) });
    try {
      const plan = signature(source);
      actions.push({ label: 'Change Signature…', description: plan.name, run: () => changeSignature(source, plan) });
    } catch { /* The current selection is outside the supported procedure signature. */ }
    if (!actions.length) return vscode.window.showInformationMessage('No SQL refactoring is available at this selection.');
    const selected = await vscode.window.showQuickPick(actions, { title: 'Refactor This' });
    if (!selected) return;
    source.assertEditor();
    return selected.run();
  }

  const introduceCurrent = mode => {
    const source = frame();
    return introduce(source, routine(source, mode));
  };
  async function extractCte(source, prepared) {
    if (!prepared) throw Error('Place the caret inside a derived SELECT after FROM or JOIN.');
    source.assertEditor();
    const name = await vscode.window.showInputBox({ title: 'Subquery as CTE', value: prepared.suggested,
      prompt: 'Name the new common table expression',
      validateInput: validateInput(value => prepared.plan(value)) });
    if (name === undefined) return { status: 'cancelled' };
    source.assertEditor();
    const result = prepared.plan(name);
    const applied = await apply(source, result.changes);
    return { status: applied ? 'applied' : 'not-applied', name };
  }
  const subscriptions = [
    ['rocketbrain.sql.refactorThis', refactorThis],
    ['rocketbrain.sql.extractSubqueryAsCte', () => { const source = frame();
      return extractCte(source, prepareSubqueryAsCte(source.document.getText(), source.range)); }],
    ['rocketbrain.sql.changeRoutineSignature', () => { const source = frame(); return changeSignature(source, signature(source)); }],
    ['rocketbrain.sql.introduceRoutineVariable', () => introduceCurrent('variable')],
    ['rocketbrain.sql.introduceRoutineParameter', () => introduceCurrent('parameter')]
  ].map(([command, action]) => vscode.commands.registerCommand(command, async () => {
    try { return await action(); }
    catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
  }));
  return { dispose() { disposed = true; workspaceSignature.dispose(); for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerSqlRefactorings };
