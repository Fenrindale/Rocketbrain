'use strict';

const { prepareRoutineRefactor, prepareRoutineSignature } = require('./sql-routine-refactoring');

function registerSqlRefactorings(vscode, { database, sqlAnalysis }) {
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
    return prepareRoutineRefactor(source.document.getText(), source.range, source.options, mode);
  }

  function signature(source) {
    return prepareRoutineSignature(source.document.getText(), source.document.offsetAt(source.selection.active), source.options);
  }

  function apply(source, changes) {
    source.assertEditor();
    return source.editor.edit(builder => {
      for (const change of changes) builder.replace(new vscode.Range(source.document.positionAt(change.start), source.document.positionAt(change.end)), change.text);
    }, { undoStopBefore: true, undoStopAfter: true });
  }

  async function introduce(source, plan) {
    source.assertEditor();
    const variable = plan.mode === 'variable';
    const name = await vscode.window.showInputBox({ title: variable ? 'Introduce Variable' : 'Introduce Parameter', value: plan.suggested,
      prompt: variable ? 'Name the BIGINT local in ' + plan.name :
        `Name the BIGINT input in ${plan.name}. Updates ${plan.callCount} direct CALL(s) in this file. Review external callers before deployment.`,
      validateInput(value) { try { plan.plan(value); } catch (error) { return error.message; } } });
    if (name === undefined) return;
    return apply(source, plan.plan(name));
  }

  async function changeSignature(source, plan) {
    source.assertEditor();
    const choices = plan.inputs.map((label, index) => ({ label, index }));
    const moved = await vscode.window.showQuickPick(choices, { title: 'Change Signature · ' + plan.name, placeHolder: 'Choose the input parameter to move' });
    if (!moved) return;
    source.assertEditor();
    const positions = choices.filter(item => item.index !== moved.index).map(item => ({
      label: `Input position ${item.index + 1}`, description: `Currently ${item.label}`, index: item.index
    }));
    const target = await vscode.window.showQuickPick(positions, { title: 'Move ' + moved.label,
      placeHolder: `Updates ${plan.callCount} direct CALL(s) in this file. Review external callers before deployment.` });
    if (!target) return;
    return apply(source, plan.plan(moved.index, target.index));
  }

  async function refactorThis() {
    const source = frame();
    const actions = [];
    try {
      const prepared = sqlAnalysis.prepareRename(source.document, source.selection.active);
      if (prepared) actions.push({ label: 'Rename…', description: prepared.placeholder,
        run: () => vscode.commands.executeCommand('editor.action.rename') });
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
  const subscriptions = [
    ['rocketbrain.sql.refactorThis', refactorThis],
    ['rocketbrain.sql.changeRoutineSignature', () => { const source = frame(); return changeSignature(source, signature(source)); }],
    ['rocketbrain.sql.introduceRoutineVariable', () => introduceCurrent('variable')],
    ['rocketbrain.sql.introduceRoutineParameter', () => introduceCurrent('parameter')]
  ].map(([command, action]) => vscode.commands.registerCommand(command, async () => {
    try { return await action(); }
    catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
  }));
  return { dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerSqlRefactorings };
