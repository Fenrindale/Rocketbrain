'use strict';

const { isRocketbrainDesktop } = require('../workspace-mode');
const { prepareRoutineRefactor, prepareRoutineSignature, describeRoutineSignature, describeRoutineInvocation,
  describeRoutineParameter } = require('./sql-routine-refactoring');
const { registerWorkspaceRoutineSignature } = require('./sql-routine-workspace-vscode');
const { prepareSubqueryAsCte } = require('./sql-subquery-cte');
const { prepareInline } = require('./sql-inline');

const { caretOnStatement } = require('./query-execution-settings');
const SUBQUERY_AT_CARET = 'rocketbrain.sql.subqueryAtCaret';
// Execute to File is in the Run menu and in the SQL editor menu only with the caret on a statement (docs/desktop-04520-run-menu-by-sql-editor.md).
const STATEMENT_AT_CARET = 'rocketbrain.sql.statementAtCaret';
const INLINE_AT_CARET = 'rocketbrain.sql.inlineAtCaret';

function registerSqlRefactorings(vscode, { database, sqlAnalysis }) {
  const workspaceSignature = registerWorkspaceRoutineSignature(vscode, database, sqlAnalysis);
  let disposed = false;
  // "with" and "as" of a new CTE follow the keyword case of the SQL formatter; DataGrip wrote them in lower case.
  const cteOptions = document => ({ keywordCase: vscode.workspace.getConfiguration('rocketbrain.sql', document.uri).get('formatting.keywordCase', 'preserve') });
  const subqueryAt = (document, selection) => prepareSubqueryAsCte(document.getText(),
    { start: document.offsetAt(selection.start), end: document.offsetAt(selection.end) }, cteOptions(document));
  // Inline… works on the caret alone, as in DataGrip; a selection is read at its active end.
  const inlineAt = (document, selection) => prepareInline(document.getText(), document.offsetAt(selection.active ?? selection.start));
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

  // DataGrip lists what can be done at the caret beside it, in a list titled "Refactor", in the groups of its Refactor menu
  // and with their keys: rename and change, extract and introduce, subquery and inline, the file. Rows that Rocketbrain
  // cannot do yet are shown where DataGrip shows them, and stay off.
  async function refactorThis() {
    const source = frame();
    const groups = [[], [], [], []];
    try {
      const prepared = sqlAnalysis.prepareRename(source.document, source.selection.active);
      if (prepared) groups[0].push({ label: 'Rename…', key: 'Shift+F6', description: prepared.placeholder,
        run: () => vscode.commands.executeCommand(isRocketbrainDesktop(vscode) ? 'rocketbrain.refactoring.rename' : 'editor.action.rename') });
    } catch { /* The selection may be a catalog target or a stored routine expression. */ }
    const catalog = catalogAt(source);
    const kind = catalog?.kind === 'table' ? 'Table' : 'Column';
    if (catalog && !groups[0].length) {
      groups[0].push({ label: 'Rename…', key: 'Shift+F6', description: catalog.column ?? catalog.table,
        run: () => vscode.commands.executeCommand(catalog.kind === 'table' ? 'rocketbrain.schema.renameTable' : 'rocketbrain.schema.renameColumn',
          { table: { name: catalog.table }, column: catalog.column, database: catalog.database, assertSource: source.assertSource }) });
    }
    // Ctrl+F6 is one action of DataGrip that is called after what it changes: a routine's signature, or a table.
    try {
      const plan = signature(source);
      groups[0].push({ label: 'Change Signature…', key: 'Ctrl+F6', description: plan.name, run: () => changeSignature(source, plan) });
    } catch { /* The current selection is outside the supported procedure signature. */ }
    if (catalog && groups[0].length < 2) groups[0].push({ label: `Modify ${kind}…`, key: 'Ctrl+F6', description: catalog.column ?? catalog.table, run: () => modify(catalog) });
    for (const [mode, label, key] of [['variable', 'Introduce Variable…', 'Ctrl+Alt+V'], ['parameter', 'Introduce Parameter…']]) {
      try {
        const plan = routine(source, mode);
        groups[1].push({ label, key, description: plan.name, run: () => introduce(source, plan) });
      } catch { /* Refactor This presents only actions supported at this selection. */ }
    }
    groups[1].push({ label: 'Extract Routine...', key: 'Ctrl+Alt+M', off: true });
    try {
      const cte = subqueryAt(source.document, source.selection);
      if (cte) groups[2].push({ label: 'Subquery as CTE', run: () => extractCte(source, cte) });
    } catch { /* The selection is not in a subquery that can become a CTE. */ }
    try {
      const inline = inlineAt(source.document, source.selection);
      if (inline) groups[2].push({ label: 'Inline…', key: 'Ctrl+Alt+N', description: inline.name, run: () => inlineHere(source, inline) });
    } catch { /* Nothing at the caret can be inlined. */ }
    if (source.document.uri.scheme === 'file') {
      groups[3].push({ label: 'Move File…', key: 'F6', run: () => vscode.commands.executeCommand('rocketbrain.sql.moveFile') },
        { label: 'Copy File…', key: 'F5', run: () => vscode.commands.executeCommand('rocketbrain.db.files.copyItem') });
    }
    const rows = groups.flatMap(group => group.map((row, index) => ({ ...row, line: index === 0 })));
    if (rows.length) rows[0].line = false;
    let selected;
    if (isRocketbrainDesktop(vscode)) {
      const index = await vscode.commands.executeCommand('rocketbrain.desktop.refactoring.choose', { title: 'Refactor', plain: true,
        rows: rows.map(row => ({ label: row.label, ...row.key ? { key: row.key } : {}, ...row.off ? { off: true } : {}, ...row.line ? { line: true } : {} })) });
      selected = Number.isInteger(index) ? rows[index] : undefined;
    } else {
      const usable = rows.filter(row => !row.off);
      if (!usable.length) return vscode.window.showInformationMessage('No SQL refactoring is available at this selection.');
      selected = await vscode.window.showQuickPick(usable.map(row => ({ label: row.label, description: row.description, row })), { title: 'Refactor' });
      selected = selected?.row;
    }
    if (!selected || selected.off) return;
    source.assertEditor();
    return selected.run();
  }

  const introduceCurrent = mode => {
    const source = frame();
    return introduce(source, routine(source, mode));
  };
  // DataGrip changes the text at once and then lets the new name be typed over in every place that names it, with the
  // name offered below it. A snippet does the same here: one placeholder in all those places, the name as its choice.
  async function extractCte(source, prepared) {
    if (!prepared) throw Error('Place the caret inside a parenthesized SELECT.');
    source.assertEditor();
    const snippet = new vscode.SnippetString();
    let first = true;
    for (const part of prepared.segments()) {
      if (!part.name) snippet.appendText(part.text);
      else if (first) { snippet.appendChoice([prepared.name], 1); snippet.appendTabstop(0); first = false; }
      else snippet.appendTabstop(1);
    }
    const { document } = source;
    const applied = await source.editor.insertSnippet(snippet, new vscode.Range(document.positionAt(prepared.start),
      document.positionAt(prepared.end)), { undoStopBefore: true, undoStopAfter: true, keepWhitespace: true });
    return { status: applied ? 'applied' : 'not-applied', name: prepared.name };
  }
  // DataGrip changes the text at once, with no window: the alias or the CTE is gone and the places that used it say what
  // it stood for. One undo takes it back.
  async function inlineHere(source, prepared) {
    if (!prepared) throw Error('Place the caret on a table alias or on a CTE that is used once.');
    const applied = await apply(source, prepared.changes);
    return { status: applied ? 'applied' : 'not-applied', kind: prepared.kind, name: prepared.name };
  }
  // Subquery as CTE is on only with the caret or the selection in a parenthesized SELECT, and Inline… only at what can be
  // inlined, as in DataGrip. Both keys start off.
  const shown = new Map([[SUBQUERY_AT_CARET, false], [INLINE_AT_CARET, false], [STATEMENT_AT_CARET, false]]);
  const show = (name, on) => {
    if (shown.get(name) === on) return undefined;
    shown.set(name, on);
    return Promise.resolve(vscode.commands.executeCommand('setContext', name, on)).catch(() => {});
  };
  const showAt = (document, selection, usable) => {
    let subquery = false, inline = false, statement = false;
    try { subquery = Boolean(usable && subqueryAt(document, selection)); }
    catch { /* A closed editor has nothing to extract. */ }
    try { inline = Boolean(usable && inlineAt(document, selection)); }
    catch { /* A closed editor has nothing to inline. */ }
    try { statement = Boolean(usable && caretOnStatement(document.getText(), document.offsetAt(selection.active), { dialect: sqlAnalysis.snapshot?.()?.dialect })); }
    catch { /* A closed editor has no statement. */ }
    return Promise.all([show(SUBQUERY_AT_CARET, subquery), show(INLINE_AT_CARET, inline), show(STATEMENT_AT_CARET, statement)]);
  };
  const showSubquery = () => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    void showAt(document, editor?.selection, !disposed && document?.languageId === 'sql' && editor.selections.length === 1);
  };
  /** The table or column of the connected database the caret is on. */
  function catalogAt(source) {
    let catalog;
    try { catalog = sqlAnalysis.catalogTargetAt(source.document, source.selection.active); }
    catch { /* A SQL draft can still use local refactorings while disconnected. */ }
    return catalog && ['table', 'column'].includes(catalog.kind) ? catalog : undefined;
  }
  // Ctrl+F6 on a table or column opens the Modify window of Database Explorer at it (docs/desktop-03600-editor-modify-table.md).
  const modify = catalog => vscode.commands.executeCommand('rocketbrain.db.tree.modifyNamed', { schema: catalog.database, table: catalog.table,
    ...catalog.kind === 'column' ? { column: catalog.column } : {} });
  // The desktop asks for the keys of the place a right-click put the caret before it opens the menu there; the
  // selection event of that move may come later.
  const caretKeys = async place => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (disposed || !document || String(document.uri) !== place?.uri || !Number.isInteger(place.line) || !Number.isInteger(place.character)) return false;
    const position = document.validatePosition ? document.validatePosition(new vscode.Position(place.line, place.character)) : new vscode.Position(place.line, place.character);
    await showAt(document, new vscode.Selection(position, position), document.languageId === 'sql');
    return true;
  };
  const watching = [vscode.window.onDidChangeTextEditorSelection?.(showSubquery), vscode.window.onDidChangeActiveTextEditor?.(showSubquery)];
  showSubquery();
  const subscriptions = [
    ['rocketbrain.sql.refactorThis', refactorThis],
    ['rocketbrain.sql.extractSubqueryAsCte', () => { const source = frame(); return extractCte(source, subqueryAt(source.document, source.selection)); }],
    ['rocketbrain.sql.caretKeys', caretKeys],
    ['rocketbrain.sql.inline', () => { const source = frame(); return inlineHere(source, inlineAt(source.document, source.selection)); }],
    ['rocketbrain.sql.changeRoutineSignature', () => {
      const source = frame();
      let plan;
      try { plan = signature(source); }
      catch (error) { const catalog = catalogAt(source); if (catalog) return modify(catalog); throw error; }
      return changeSignature(source, plan);
    }],
    ['rocketbrain.sql.introduceRoutineVariable', () => introduceCurrent('variable')],
    ['rocketbrain.sql.introduceRoutineParameter', () => introduceCurrent('parameter')]
  ].map(([command, action]) => vscode.commands.registerCommand(command, async (...args) => {
    try { return await action(...args); }
    catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
  }));
  return { dispose() { disposed = true; workspaceSignature.dispose(); for (const subscription of [...subscriptions, ...watching]) subscription?.dispose(); } };
}

module.exports = { INLINE_AT_CARET, SUBQUERY_AT_CARET, registerSqlRefactorings };
