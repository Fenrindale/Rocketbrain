'use strict';

const { isRocketbrainDesktop } = require('../workspace-mode');
const { writeStep } = require('../one-step-edit');
const { prepareRoutineRefactor, prepareRoutineSignature, describeRoutineSignature, describeRoutineInvocation,
  describeRoutineParameter } = require('./sql-routine-refactoring');
const { registerWorkspaceRoutineSignature } = require('./sql-routine-workspace-vscode');
const { prepareSubqueryAsCte } = require('./sql-subquery-cte');
const { prepareInline } = require('./sql-inline');
const { prepareTableAlias } = require('./sql-table-alias');
const { catalogObjectAt, editorObjectAt } = require('./sql-catalog-object');
const { objectScript } = require('./sql-object-scope');
const { ExtractHint, extractRoutineEdits, prepareExtractRoutine, routineSignature } = require('./sql-extract-routine');
const { SQL_DIALECTS } = require('./sql-dialect-mappings');
const { isReserved } = require('./reserved-words');

const { caretOnStatement } = require('./query-execution-settings');
const { localName } = require('./sql-local-names');
const { changed, codeStyleOf, createSqlFormatter, keywordCaseOf } = require('./sql-code-style');
const SUBQUERY_AT_CARET = 'rocketbrain.sql.subqueryAtCaret';
// Execute to File is in the Run menu and in the SQL editor menu only with the caret on a statement (docs/desktop-04520-run-menu-by-sql-editor.md).
const STATEMENT_AT_CARET = 'rocketbrain.sql.statementAtCaret';
const INLINE_AT_CARET = 'rocketbrain.sql.inlineAtCaret';
// Table alias... stands in Extract/Introduce only at a table of the data source that has no alias (docs/desktop-04680-table-alias.md).
const TABLE_ALIAS_AT_CARET = 'rocketbrain.sql.tableAliasAtCaret';
// The editor menu's Refactor shows Modify Table…, Modify View… or Modify Column… at those objects of the data source (docs/desktop-04690-editor-modify-rows.md).
const MODIFY_AT_CARET = 'rocketbrain.sql.modifyAtCaret';
// Rename… of Edit ▸ Refactor is on only at a name that can be changed: an object of the data source, the alias of a table or the name of a
// query in WITH (docs/desktop-04770-refactor-rows.md).
const RENAME_AT_CARET = 'rocketbrain.sql.canRenameAtCaret';
const DIALECT_AT_CARET = 'rocketbrain.sql.caretDialect';
// The Extract Routine window asks this while the name and the parameters change.
const EXTRACT_ROUTINE_CHECK = 'rocketbrain.sql.extractRoutine.check';

const LONG_TEXT = 30_000;
function registerSqlRefactorings(vscode, { database, sqlAnalysis, dialectOf = () => undefined, formatter = createSqlFormatter(vscode, { dialectOf }) }) {
  const workspaceSignature = registerWorkspaceRoutineSignature(vscode, database, sqlAnalysis);
  let disposed = false;
  // "with" and "as" of a new CTE follow the keyword case of the SQL formatter; DataGrip wrote them in lower case. It belongs to the
  // window: read for a file, as at each letter and caret move, it costs a line in the log.
  const cteOptions = () => ({ keywordCase: keywordCaseOf(codeStyleOf(vscode)) });
  const subqueryAt = (document, selection) => prepareSubqueryAsCte(document.getText(),
    { start: document.offsetAt(selection.start), end: document.offsetAt(selection.end) }, cteOptions());
  // Inline… works on the caret alone, as in DataGrip; a selection is read at its active end.
  const inlineAt = (document, selection) => prepareInline(document.getText(), document.offsetAt(selection.active ?? selection.start));
  // Reuse syntax across caret movements, never the catalog or the result of a
  // lookup. A connection can change while the text stays the same.
  const scripts = new WeakMap();
  function contextAt(document, selection) {
    let catalog;
    try { catalog = sqlAnalysis.consoleCatalog?.(document); } catch { catalog = undefined; }
    const source = catalog ?? sqlAnalysis.snapshot?.();
    const dialect = dialectOf(document) ?? source?.dialect, sqlMode = source?.sqlMode;
    const text = document.getText(), offset = document.offsetAt(selection.active ?? selection.start);
    const key = JSON.stringify([document.version, dialect, sqlMode]);
    let saved = scripts.get(document);
    if (saved?.key !== key || saved.parsed?.text !== text) {
      saved = { key, parsed: objectScript(text, { dialect, sqlMode }) };
      scripts.set(document, saved);
    }
    return { text, offset, catalog, dialect, parsed: saved.parsed };
  }
  function objectAt(document, selection, { text, offset, catalog, parsed } = contextAt(document, selection)) {
    return editorObjectAt(text, offset, catalog, parsed) ?? undefined;
  }
  /** Whether the data source of the file has a table of that name: in its catalog, or as the table the caret is on. */
  function aliasAt(document, selection, { text, offset, catalog, parsed } = contextAt(document, selection)) {
    // Asked only at a table without an alias, so that moving the caret elsewhere reads nothing more.
    const targetOf = () => { try { return sqlAnalysis.catalogTargetAt?.(document, selection.active ?? selection.start); } catch { return undefined; } };
    const isTable = ({ schema, table }) => {
      if (catalog) return !!catalogObjectAt(text, offset, catalog, parsed);
      const target = targetOf();
      return target?.kind === 'table' && same(target.table, table) && (schema === undefined || target.database === undefined || same(target.database, schema));
    };
    return prepareTableAlias(text, offset, { isTable, parsed, database: catalog?.database, catalog });
  }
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

  /** The changes of a refactoring with the layout of what they made, as DataGrip lays the statement out (docs/desktop-05020-sql-layout.md). A text that cannot be read keeps the plain changes. */
  function laidOut(source, changes) {
    try { return formatter.withLayout(source.document, changes, source.editor.options); } catch { return { edits: changes, placeOf: at => at }; }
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
  // Refactor This (Ctrl+Alt+Shift+T) as DataGrip 2026.3 shows it: "Refactor This" with numbered rows, the names first, then the
  // "Extract/Introduce" group with Inline…, then Copy File…. Modify, Subquery as CTE, Table alias and Move File… are not in it
  // (docs/desktop-04700-editor-object-rows.md).
  async function refactorThis() {
    const source = frame();
    const groups = [[], [], []];
    try {
      const prepared = sqlAnalysis.prepareRename(source.document, source.selection.active);
      if (prepared) groups[0].push({ label: 'Rename…', key: 'Shift+F6', description: prepared.placeholder,
        run: () => vscode.commands.executeCommand(isRocketbrainDesktop(vscode) ? 'rocketbrain.refactoring.rename' : 'editor.action.rename') });
    } catch { /* The selection may be a catalog target or a stored routine expression. */ }
    // A table, view or column of the file's own data source is renamed in it, as DataGrip does (docs/desktop-04760-console-rename.md).
    const object = !groups[0].length && objectAt(source.document, source.selection);
    if (object) groups[0].push({ label: 'Rename…', key: 'Shift+F6', description: object.column ?? object.table, run: () => renameAtCaret(source) });
    const catalog = catalogAt(source);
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
    for (const [mode, label, key] of [['variable', 'Introduce Variable…', 'Ctrl+Alt+V'], ['parameter', 'Introduce Parameter…']]) {
      try {
        const plan = routine(source, mode);
        groups[1].push({ label, key, description: plan.name, run: () => introduce(source, plan) });
      } catch { /* Refactor This presents only actions supported at this selection. */ }
    }
    // Its window and balloons are the desktop's own.
    groups[1].push({ label: 'Extract Routine...', key: 'Ctrl+Alt+M', ...isRocketbrainDesktop(vscode) ? { run: () => extractRoutine() } : { off: true } });
    try {
      const inline = inlineAt(source.document, source.selection);
      if (inline) groups[1].push({ label: 'Inline…', key: 'Ctrl+Alt+N', description: inline.name, run: () => inlineHere(source, inline) });
    } catch { /* Nothing at the caret can be inlined. */ }
    if (source.document.uri.scheme === 'file') groups[2].push({ label: 'Copy File…', key: 'F5', run: () => vscode.commands.executeCommand('rocketbrain.db.files.copyItem') });
    // A line before each group but the first, and the name of the Extract/Introduce group above it.
    const rows = groups.flatMap((group, at) => group.map((row, index) => ({ ...row, line: index === 0, ...index === 0 && at === 1 ? { title: 'Extract/Introduce' } : {} })));
    if (rows.length) rows[0].line = false;
    let selected;
    if (isRocketbrainDesktop(vscode)) {
      const index = await vscode.commands.executeCommand('rocketbrain.desktop.refactoring.choose', { title: 'Refactor This',
        rows: rows.map(row => ({ label: row.label, ...row.key ? { key: row.key } : {}, ...row.off ? { off: true } : {}, ...row.line ? { line: true } : {}, ...row.title ? { title: row.title } : {} })) });
      selected = Number.isInteger(index) ? rows[index] : undefined;
    } else {
      const usable = rows.filter(row => !row.off);
      if (!usable.length) return vscode.window.showInformationMessage('No SQL refactoring is available at this selection.');
      selected = await vscode.window.showQuickPick(usable.map(row => ({ label: row.label, description: row.description, row })), { title: 'Refactor This' });
      selected = selected?.row;
    }
    if (!selected || selected.off) return;
    source.assertEditor();
    return selected.run();
  }

  // ----- Extract Routine (Ctrl+Alt+M) as DataGrip 2026.3 does it in MySQL and MariaDB files (docs/desktop-04670-extract-routine.md)
  const routineChecks = new Map();
  let routineAsked = 0;
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  /** The dialect of the file in lower case: its data source's, its own from SQL Dialects, or Generic SQL as in DataGrip. */
  const routineDialect = document => document.languageId === 'rocketbrain-sqlite' ? 'sqlite' : String(dialectOf(document) || 'GenericSQL').toLowerCase();
  const dialectLabel = id => SQL_DIALECTS.find(item => same(item.id, id) || same(item.name, id))?.name ?? id.charAt(0).toUpperCase() + id.slice(1);
  // DataGrip says why it can't in a red balloon over the selection.
  const balloon = message => vscode.commands.executeCommand('rocketbrain.desktop.refactoring.hint', { message })
    .then(shown => { if (!shown) void vscode.window.showErrorMessage(message); });
  /** The type of a column of the tables that the data source of the file knows, as its catalog writes it. */
  function catalogColumns(document) {
    let catalog;
    try { catalog = sqlAnalysis.consoleCatalog?.(document); } catch { catalog = undefined; }
    if (!catalog) return undefined;
    const tables = [...catalog.tables ?? [], ...catalog.views ?? []];
    return ({ schema, table, column }) => {
      if (schema !== undefined && catalog.database !== undefined && !same(schema, catalog.database)) return undefined;
      const found = tables.find(item => same(item.name, table))?.columns?.find(item => same(item.name, column));
      return typeof found?.type === 'string' ? found.type.toLowerCase() : undefined;
    };
  }
  async function extractRoutine() {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (disposed || !document || !vscode.workspace.isTrusted || !['sql', 'rocketbrain-sqlite'].includes(document.languageId)) throw Error('Open editable SQL source in a trusted workspace.');
    const dialect = routineDialect(document);
    if (dialect !== 'mysql' && dialect !== 'mariadb') return balloon(`Extract Function is not supported for ${dialectLabel(dialect)}`);
    const source = frame(), text = document.getText();
    let found, plan;
    try {
      found = prepareExtractRoutine(text, source.range, { dialect, columnType: catalogColumns(document) });
      plan = found.plan;
      if (!plan) {
        // With the caret alone DataGrip lists the expressions around it, the smallest first, and marks the chosen one in the editor.
        const index = await vscode.commands.executeCommand('rocketbrain.desktop.chooseUnwrap', { name: 'Expressions',
          choices: found.choices.map(item => ({ label: item.label, keep: [[item.start, item.end]] })) });
        if (!Number.isInteger(index) || !found.choices[index]) return undefined;
        plan = found.choices[index].plan();
      }
    } catch (error) { if (error instanceof ExtractHint) return balloon(error.message); throw error; }
    source.assertSource();
    const chosen = values => (Array.isArray(values?.parameters) ? values.parameters : plan.parameters.map((item, from) => ({ from, name: item.name })))
      .filter(row => plan.parameters[row?.from]).map(row => ({ ...plan.parameters[row.from], name: typeof row.name === 'string' ? row.name.trim() : plan.parameters[row.from].name }));
    const nameOf = values => typeof values?.name === 'string' ? values.name.trim() : plan.name;
    const token = String(++routineAsked);
    // An empty name leaves OK off without a word, as in DataGrip; a name that MySQL can't read bare is written in backquotes.
    routineChecks.set(token, values => {
      const name = nameOf(values), parameters = chosen(values);
      return { code: routineSignature(plan, { name, parameters, dialect }), block: !name || parameters.some(item => !item.name) };
    });
    let answer;
    try {
      answer = await vscode.commands.executeCommand('rocketbrain.desktop.refactoring.window', { title: 'Extract Routine', width: 540, ok: 'OK', help: false,
        focus: 'name', check: EXTRACT_ROUTINE_CHECK, token, items: [{ kind: 'field', id: 'name', label: 'Name:', value: plan.name }, { kind: 'line', text: 'Parameters' },
          { kind: 'picks', id: 'parameters', rows: plan.parameters.map((item, from) => ({ from, name: item.name, type: item.type, on: true })), height: 142 },
          { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 176, sql: true }] });
    } finally { routineChecks.delete(token); }
    if (answer?.action !== 'refactor') return undefined;
    const name = nameOf(answer.values), parameters = chosen(answer.values);
    if (!name || parameters.some(item => !item.name)) return undefined;
    source.assertSource();
    const eol = document.eol === vscode.EndOfLine?.CRLF ? '\r\n' : '\n', { edits, call } = extractRoutineEdits(plan, { name, parameters, dialect, eol });
    // The call is chosen afterwards with the caret at its start.
    if (!await writeStep(vscode, editor, edits, [call.end, call.start], { within: [source.range.start, source.range.end] })) throw Error('The SQL editor did not take the change.');
    editor.revealRange(editor.selection);
    return undefined;
  }

  // DataGrip writes the alias at once and lets it be typed over in all its places; Escape keeps it as it is (docs/desktop-04680-table-alias.md).
  async function introduceTableAlias() {
    const source = frame(), prepared = aliasAt(source.document, source.selection);
    if (!prepared) throw Error('Place the caret on a table of the data source that has no alias.');
    source.assertSource();
    // The style may put the alias into quotes, which stay when it is typed over.
    const { edits, placeOf } = laidOut(source, prepared.edits), made = changed(source.document.getText(), edits), names = prepared.names.map(([start, end]) => { const at = placeOf(start), from = at + (/["`[]/u.test(made[at] ?? '') ? 1 : 0); return [from, from + end - start]; });
    if (!isRocketbrainDesktop(vscode)) return apply(source, edits);
    return vscode.commands.executeCommand('rocketbrain.desktop.refactoring.inplace', { uri: String(source.document.uri), version: source.document.version, kind: 'alias',
      edits, names, primary: prepared.primary, sign: 'comments', keep: true, isSelected: true });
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
    const applied = await apply(source, laidOut(source, prepared.changes).edits);
    return { status: applied ? 'applied' : 'not-applied', kind: prepared.kind, name: prepared.name };
  }
  // Subquery as CTE is on only with the caret or the selection in a parenthesized SELECT, and Inline… only at what can be
  // inlined, as in DataGrip. Both keys start off.
  const shown = new Map([[SUBQUERY_AT_CARET, false], [INLINE_AT_CARET, false], [STATEMENT_AT_CARET, false], [TABLE_ALIAS_AT_CARET, false], [MODIFY_AT_CARET, ''], [RENAME_AT_CARET, false], [DIALECT_AT_CARET, '']]);
  const show = (name, on) => {
    if (shown.get(name) === on) return undefined;
    shown.set(name, on);
    return Promise.resolve(vscode.commands.executeCommand('setContext', name, on)).catch(() => {});
  };
  const showAt = (document, selection, usable) => {
    let subquery = false, inline = false, statement = false, alias = false, modifies = '', renames = false;
    try { subquery = Boolean(usable && subqueryAt(document, selection)); }
    catch { /* A closed editor has nothing to extract. */ }
    try { inline = Boolean(usable && inlineAt(document, selection)); }
    catch { /* A closed editor has nothing to inline. */ }
    try { statement = Boolean(usable && caretOnStatement(document.getText(), document.offsetAt(selection.active), { dialect: sqlAnalysis.snapshot?.()?.dialect })); }
    catch { /* A closed editor has no statement. */ }
    let context;
    try { if (usable) context = contextAt(document, selection); } catch { /* The editor may be closing. */ }
    try { alias = Boolean(context && aliasAt(document, selection, context)); }
    catch { /* A closed editor has no table. */ }
    try { modifies = context ? objectAt(document, selection, context)?.kind ?? '' : ''; }
    catch { /* A closed editor names nothing. */ }
    try { renames = Boolean(context && (modifies || localName(context.text, context.offset, { dialect: context.dialect, ansiQuotes: context.catalog?.sqlMode?.includes('ANSI_QUOTES') }))); }
    catch { /* Nothing at the caret can be renamed in the statement. */ }
    // Enter reads strings and comments by the dialect (desktop/workbench/rocketbrainSmartKeys.ts).
    let dialect = ''; try { dialect = document?.languageId === 'sql' ? routineDialect(document) : ''; } catch { /* A closed editor has none. */ }
    return Promise.all([show(DIALECT_AT_CARET, dialect), show(SUBQUERY_AT_CARET, subquery), show(INLINE_AT_CARET, inline), show(STATEMENT_AT_CARET, statement), show(TABLE_ALIAS_AT_CARET, alias),
      show(MODIFY_AT_CARET, modifies), show(RENAME_AT_CARET, renames)]);
  };
  const showSubquery = () => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    void showAt(document, editor?.selection, !disposed && document?.languageId === 'sql' && editor.selections.length === 1);
  };
  /** Whether the caret is on a name: the key of Change Signature says nothing on a keyword, a sign and an empty place. */
  function isOnName({ document, selection, options }) {
    const text = document.getText(), at = document.offsetAt(selection.active), word = /[\p{L}\p{N}_$#]*$/u.exec(text.slice(0, at))[0] + /^[\p{L}\p{N}_$#]*/u.exec(text.slice(at))[0];
    return Boolean(word) && !/^\d/u.test(word) && !isReserved(word, options.dialect) && !isReserved(word, 'mysql');
  }
  /** The table or column of the connected database the caret is on. */
  function catalogAt(source) {
    let catalog;
    try { catalog = sqlAnalysis.catalogTargetAt(source.document, source.selection.active); }
    catch { /* A SQL draft can still use local refactorings while disconnected. */ }
    return catalog && ['table', 'column'].includes(catalog.kind) ? catalog : undefined;
  }
  // Ctrl+F6 on a table or column opens the Modify window of Database Explorer at it (docs/desktop-03600-editor-modify-table.md).
  const modify = (catalog, source) => vscode.commands.executeCommand('rocketbrain.db.tree.modifyNamed', { uri: String(source.document.uri), schema: catalog.database, table: catalog.table,
    ...catalog.kind === 'column' ? { column: catalog.column } : {} });
  // The same window for what the catalog of the file's own data source names: also a SQLite file and a console of any data source.
  function modifyAtCaret(source = frame()) {
    const found = objectAt(source.document, source.selection);
    if (!found) throw Error('Put the caret on a table, view or column of the data source.');
    return vscode.commands.executeCommand('rocketbrain.db.tree.modifyNamed', { uri: String(source.document.uri), schema: found.schema, table: found.table,
      ...found.kind === 'column' ? { column: found.column } : {}, ...found.kind === 'view' ? { view: true } : {} });
  }
  // Shift+F6 and the Rename… rows of the DataGrip menus on a table, view or column of the data source open the Rename window of
  // DataGrip 2026.3 for it; anywhere else they rename as before (docs/desktop-04760-console-rename.md).
  function renameAtCaret(source) {
    if (!source) try { source = frame(); } catch { return vscode.commands.executeCommand('rocketbrain.refactoring.rename'); }
    const found = objectAt(source.document, source.selection);
    if (!found || found.local) return vscode.commands.executeCommand('rocketbrain.refactoring.rename');
    return vscode.commands.executeCommand('rocketbrain.db.tree.renameNamed', { uri: String(source.document.uri), schema: found.schema, table: found.table,
      ...found.kind === 'column' ? { column: found.column } : {}, ...found.kind === 'view' ? { view: true } : {} });
  }
  // Edit Data (F4) of DataGrip 2026.3 opens the data tab of the table or view at the caret, with the first cell of a column chosen;
  // elsewhere F4 does nothing and Navigate has no Edit Data row (docs/desktop-04700-editor-object-rows.md).
  function editDataAtCaret(source = frame()) {
    const found = objectAt(source.document, source.selection);
    if (!found) return undefined;
    return vscode.commands.executeCommand('rocketbrain.db.tree.editDataNamed', { uri: String(source.document.uri), schema: found.schema, table: found.table,
      ...found.kind === 'column' ? { column: found.column } : {}, ...found.kind === 'view' ? { view: true } : {} });
  }
  // File ▸ New ▸ Column, Index, Table and View of DataGrip 2026.3 work on the table, view or column at the caret: Column and Index
  // open the Modify window of its table with a new one, Table and View the Create window in its schema.
  function newAtCaret(kind, source = frame()) {
    const found = objectAt(source.document, source.selection);
    if (!found || found.local) throw Error('Put the caret on a table, view or column of the data source.');
    return vscode.commands.executeCommand('rocketbrain.db.tree.newNamed', { uri: String(source.document.uri), schema: found.schema, table: found.table, kind });
  }
  // The desktop asks for the keys of the place a right-click put the caret before it opens the menu there; the
  // selection event of that move may come later.
  const caretKeys = async place => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (disposed || !document || String(document.uri) !== place?.uri || !Number.isInteger(place.line) || !Number.isInteger(place.character)) return false;
    const position = document.validatePosition ? document.validatePosition(new vscode.Position(place.line, place.character)) : new vscode.Position(place.line, place.character);
    await showAt(document, new vscode.Selection(position, position), document.languageId === 'sql');
    return true;
  };
  // In a package of 5,000 lines each place costs 40 ms. While a key moves the caret on, only the place where it stops is looked at.
  let moving; const showStopped = () => { clearTimeout(moving); if ((vscode.window.activeTextEditor?.document.getText().length ?? 0) > LONG_TEXT) moving = setTimeout(showSubquery, 100); else showSubquery(); };
  const watching = [vscode.window.onDidChangeTextEditorSelection?.(showStopped), vscode.window.onDidChangeActiveTextEditor?.(showSubquery),
    sqlAnalysis.onDidChange?.(document => {
      const active = vscode.window.activeTextEditor?.document;
      if (active?.languageId === 'sql' && (!document || document === active)) showStopped();
    }), { dispose: () => clearTimeout(moving) }];
  showSubquery();
  const subscriptions = [
    ['rocketbrain.sql.refactorThis', refactorThis],
    ['rocketbrain.sql.extractSubqueryAsCte', () => { const source = frame(); return extractCte(source, subqueryAt(source.document, source.selection)); }],
    ['rocketbrain.sql.caretKeys', caretKeys],
    ['rocketbrain.sql.inline', () => { const source = frame(); return inlineHere(source, inlineAt(source.document, source.selection)); }],
    ['rocketbrain.sql.changeRoutineSignature', by => {
      const source = frame();
      let plan;
      try { plan = signature(source); }
      catch (error) { const catalog = catalogAt(source); if (catalog) return modify(catalog, source); if (objectAt(source.document, source.selection)) return modifyAtCaret(source); if (by === 'key' && !isOnName(source)) return undefined; throw error; }
      return changeSignature(source, plan);
    }],
    ['rocketbrain.sql.introduceRoutineVariable', () => introduceCurrent('variable')],
    ['rocketbrain.sql.introduceRoutineParameter', () => introduceCurrent('parameter')],
    ['rocketbrain.sql.extractRoutine', () => extractRoutine()],
    ['rocketbrain.sql.introduceTableAlias', () => introduceTableAlias()],
    ['rocketbrain.sql.modifyAtCaret', () => modifyAtCaret()],
    ['rocketbrain.sql.editDataAtCaret', () => editDataAtCaret()],
    ['rocketbrain.sql.renameAtCaret', () => renameAtCaret()],
    ['rocketbrain.sql.newAtCaret', kind => newAtCaret(kind)],
    [EXTRACT_ROUTINE_CHECK, (token, values) => routineChecks.get(token)?.(values)]
  ].map(([command, action]) => vscode.commands.registerCommand(command, async (...args) => {
    try { return await action(...args); }
    catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
  }));
  return { dispose() { disposed = true; workspaceSignature.dispose(); for (const subscription of [...subscriptions, ...watching]) subscription?.dispose(); } };
}

module.exports = { INLINE_AT_CARET, SUBQUERY_AT_CARET, registerSqlRefactorings };
