'use strict';

const SQL_INSPECTION = 'rocketbrain.sql.runInspectionByName';
const rules = [
  { label: 'UPDATE or DELETE without WHERE', code: 'sql.dml.noWhere' },
  { label: 'Unknown column', code: 'sql.name.column' },
  { label: 'Ambiguous column', code: 'sql.name.ambiguous' },
  { label: 'Unknown table', code: 'sql.name.table' },
  { label: 'Duplicate relation alias', code: 'sql.name.alias.duplicate' },
  { label: 'Scalar subquery output count', code: 'sql.shape.scalar' },
  { label: 'Mismatched UNION output count', code: 'sql.shape.union' }
];
const eligible = document => document?.languageId === 'sql' && !document.isClosed &&
  ['file', 'untitled'].includes(document.uri.scheme);

function registerSqlInspectionShortcut(vscode, capture) {
  let disposed = false;
  const command = vscode.commands.registerCommand(SQL_INSPECTION, async () => {
    try {
      if (disposed || !vscode.workspace.isTrusted) return;
      const current = vscode.window.activeTextEditor?.document;
      const rule = await vscode.window.showQuickPick(rules.map(item => ({ ...item, description: item.code })), {
        title: 'Run SQL Inspection by Name', matchOnDescription: true
      });
      if (!rules.some(item => item.code === rule?.code) || disposed || !vscode.workspace.isTrusted) return;
      const scope = await vscode.window.showQuickPick([
        ...(eligible(current) ? [{ label: 'Current SQL File', documents: [current] }] : []),
        { label: 'Open SQL Files', documents: vscode.workspace.textDocuments.filter(eligible) }
      ], { title: 'SQL Inspection Scope' });
      if (!scope || disposed || !vscode.workspace.isTrusted) return;
      const documents = [...new Set(scope.documents)];
      if (documents.length > 32) throw Error('Open up to 32 SQL documents or choose the current file.');
      const checked = documents.flatMap(document => {
        const frame = eligible(document) && capture(document);
        return frame ? [{ document, frame }] : [];
      });
      const findings = [];
      for (const { document, frame } of checked) {
        for (const item of frame.diagnostics) {
          if (typeof item.code === 'string' && item.code === rule.code) {
            findings.push({
              label: item.message, description: document.uri.path.split('/').at(-1) + ':' + (item.range.start.line + 1),
              document, frame, range: item.range
            });
            if (findings.length > 500) throw Error('This inspection exceeds 500 findings. Run it on one file.');
          }
        }
      }
      const title = rule.label + ' · ' + findings.length + ' findings in ' + checked.length + ' SQL files';
      if (!findings.length) return vscode.window.showInformationMessage(title);
      const selected = await vscode.window.showQuickPick(findings, { title, matchOnDescription: true });
      if (!findings.includes(selected) || disposed || !vscode.workspace.isTrusted) return;
      if (!selected.frame.isCurrent()) throw Error('The SQL document or catalog changed. Run the inspection again.');
      await vscode.window.showTextDocument(selected.document, { preview: true, selection: selected.range });
    } catch (error) {
      if (!disposed) await vscode.window.showErrorMessage('Rocketbrain SQL: ' + error.message);
    }
  });
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { registerSqlInspectionShortcut };
