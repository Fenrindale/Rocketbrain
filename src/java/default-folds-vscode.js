'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { elements, projectDirOf } = require('./iml-layout');
const { defaultFolds, DEFAULT_FOLD_KINDS } = require('./default-folds');
const { xmlFolds } = require('./xml-folds');
const { sqlNumberFolds } = require('../db/sql-number-folds');

// The rows of Settings | Editor | General | Code Folding that have a setting of their own; Imports is the setting of Code OSS.
const FOLD_SETTING = 'rocketbrain.editor.folding';

// The Java engine accepts levels starting at 8. A lower level in an IDEA module
// affects the presentation of anonymous classes only. Do not change compiler options.
function legacyModule(workspace, state, uri) {
  if (!workspace.isTrusted || uri.scheme !== 'file' || uri.authority) return false;
  const root = workspace.getWorkspaceFolder?.(uri)?.uri;
  if (root?.scheme !== 'file' || root.authority) return false;
  const within = (base, file) => {
    const rel = path.relative(base, file);
    return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  };
  const legacy = level => /^(?:JDK_)?(?:1[_.])?[3-7]$/.test(level ?? '');
  try {
    const file = uri.fsPath, base = root.fsPath;
    if (!within(base, file) || path.relative(fs.realpathSync(file), file) || path.relative(fs.realpathSync(base), base)) return false;
    for (let dir = path.dirname(file), depth = 0; depth < 24 && within(base, dir); depth++) {
      const entries = fs.opendirSync(dir);
      let module, eclipse = false;
      try {
        for (let n = 0, entry; (entry = entries.readSync()); n++) {
          if (n >= 1024 || /^(?:pom\.xml|(?:build|settings)\.gradle(?:\.kts)?)$/i.test(entry.name)) return false;
          if (/^\.(?:project|classpath)$/i.test(entry.name)) eclipse = true;
          if (!/\.iml$/i.test(entry.name)) continue;
          if (module || !entry.isFile() || entry.isSymbolicLink()) return false;
          module = path.join(dir, entry.name);
        }
      } finally { entries.closeSync(); }
      if (eclipse && !elements(path.join(dir, '.classpath'))?.some(item => item.name === 'classpathentry' &&
        item.attributes.kind === 'output' && item.attributes.path === '.rocketbrain-jdt-out')) return false;
      if (module) {
        const data = elements(module);
        const managers = data?.filter(item => item.depth === 1 && item.component === 'NewModuleRootManager');
        if (data?.[0]?.name !== 'module' || managers?.length !== 1) return false;
        const source = item => {
          const url = item.attributes.url;
          if (!url?.startsWith('file://$MODULE_DIR$/')) return false;
          const folder = path.resolve(dir, url.slice('file://$MODULE_DIR$/'.length));
          return within(dir, folder) && within(folder, file);
        };
        const roots = data.filter(item => item.parent === 'content' && item.component === 'NewModuleRootManager' && source(item));
        if (roots.some(item => item.name === 'excludeFolder') ||
          !roots.some(item => item.name === 'sourceFolder' && [undefined, 'java-source', 'java-test-source'].includes(item.attributes.type))) return false;
        const chosen = state?.get?.('rocketbrain.java.languageLevels.v1');
        const own = chosen?.modules?.[pathToFileURL(dir).href];
        if (own) return false;
        const level = managers[0].attributes.LANGUAGE_LEVEL;
        if (own !== '' && level !== undefined) return legacy(level);
        if (chosen?.project || chosen?.isSdkDefault || data.some(item => item.name === 'orderEntry' && item.attributes.type === 'jdk')) return false;
        const project = projectDirOf(dir, [base]);
        const settings = project && elements(path.join(project, '.idea', 'misc.xml'));
        const manager = settings?.find(item => item.depth === 1 && item.component === 'ProjectRootManager');
        return manager?.attributes.default !== 'true' && legacy(manager?.attributes.languageLevel);
      }
      if (eclipse || dir === base || path.dirname(dir) === dir) break;
      dir = path.dirname(dir);
    }
  } catch { /* A partial, inaccessible or changing workspace keeps the class visible. */ }
  return false;
}

// The workbench asks once per file and session which places are folded on opening and folds them itself: an extension can
// neither fold a place that is no folding range of a provider nor draw a folded line.
function registerDefaultFolds(context, vscode) {
  let sqlContext = {};
  const options = () => {
    const settings = vscode.workspace.getConfiguration(), own = vscode.workspace.getConfiguration(FOLD_SETTING), read = {};
    for (const kind of DEFAULT_FOLD_KINDS) if (typeof own.get(kind) === 'boolean') read[kind] = own.get(kind);
    read.imports = settings.get('editor.foldingImportsByDefault') !== false;
    read.rightMargin = Number(settings.get('editor.wordWrapColumn')) || 120;
    return read;
  };
  // The command and the language provider usually see the same document in succession.
  const cache = new WeakMap(), levels = new WeakMap();
  const java = (document, settings) => {
    const read = options(), editor = vscode.window.visibleTextEditors.find(item => item.document === document);
    if (typeof settings?.suppressWarnings === 'boolean') read.suppressWarnings = settings.suppressWarnings;
    if (typeof settings?.closures === 'boolean') read.closures = settings.closures;
    if (Number(editor?.options.tabSize) > 0) read.tabSize = Number(editor.options.tabSize);
    let source;
    if (read.closures !== false && vscode.workspace.isTrusted && document.uri.scheme === 'file' && document.lineCount <= 50000) {
      if (!levels.has(document)) {
        source = document.getText();
        if (/\bnew\s+[\p{L}_$]/u.test(source) && /\(\s*\)\s*\{/.test(source)) levels.set(document, legacyModule(vscode.workspace, context.workspaceState, document.uri));
      }
      read.beforeJava8 = levels.get(document);
    }
    const key = JSON.stringify(read), previous = cache.get(document);
    if (previous?.key === key && previous.result.version === document.version) return previous.result;
    const javaLabels = [];
    const folds = defaultFolds(source ?? document.getText(), read, javaLabels);
    const result = { version: document.version, folds, javaLabels };
    cache.set(document, { key, result });
    return result;
  };
  // The answer names the version it was read from, so that the workbench never folds a text that has changed meanwhile.
  const answer = (uri, settings) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri);
    if (!document) return undefined;
    const option = key => settings?.[key] ?? vscode.workspace.getConfiguration(FOLD_SETTING).get(key);
    if (document.languageId === 'xml') {
      const xmlEntities = option('xmlEntities') !== false, xmlTags = option('xmlTags') === true;
      return { version: document.version, folds: xmlEntities || xmlTags ? xmlFolds(document.getText(), { xmlEntities, xmlTags }) : [] };
    }
    if (['sql', 'duckdb-sql', 'rocketbrain-sqlite', 'rocketbrain-jdbc'].includes(document.languageId)) {
      if (option('numericUnderscores') !== true) return { version: document.version, folds: [] };
      const dialect = sqlContext.dialectOf?.(document);
      const modes = ['mysql', 'mariadb'].includes(dialect) ? sqlContext.modesOf?.(document) : undefined;
      return { version: document.version, folds: sqlNumberFolds(document.getText(), dialect, modes) };
    }
    if (document.languageId === 'java') return java(document, settings);
  };
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.defaultFolds', answer));
  if (vscode.languages?.registerFoldingRangeProvider) context.subscriptions.push(vscode.languages.registerFoldingRangeProvider('java', {
    provideFoldingRanges(document, _context, token) {
      if (token?.isCancellationRequested || document.lineCount > 50000) return;
      const { javaLabels } = java(document);
      if (javaLabels.length) return javaLabels.map(({ startLine, endLine }) => new vscode.FoldingRange(startLine, endLine));
    }
  }));
  if (vscode.languages?.registerFoldingRangeProvider) context.subscriptions.push(vscode.languages.registerFoldingRangeProvider('xml', {
    provideFoldingRanges(document) {
      const tags = xmlFolds(document.getText(), { xmlTags: true, xmlEntities: false });
      return tags.length ? tags.map(tag => new vscode.FoldingRange(tag.startLine, tag.endLine)) : undefined;
    }
  }));
  return { answer, setSqlContext(value) { sqlContext = value; } };
}

module.exports = { registerDefaultFolds, FOLD_SETTING, legacyModule };
