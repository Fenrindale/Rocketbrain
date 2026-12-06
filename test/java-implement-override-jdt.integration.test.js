'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { editedText } = require('../src/java/refactoring');
const { registerJavaRefactoring } = require('../src/java/refactoring');
const { methodList, singleSourceEdit } = require('../src/java/implement-override-vscode');
const { StdioLsp, positionOf, until } = require('./helpers/stdio-lsp');

const configPath = process.env.RB_EXISTING_SOURCES_JDT_CONFIG;

function write(root, relative, text) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}
function apply(edit, uri, text) {
  singleSourceEdit(edit, uri);
  const entries = Object.values(edit.changes || {}).flat().concat(
    edit.documentChanges?.flatMap(change => change.edits) || []);
  return editedText(text, entries);
}

test('JDT generates actual overload, generic inheritance and superclass override edits',
  { skip: !configPath && 'Provide managed independent JDK and JDT LS config.', timeout: 360000 }, async t => {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const { javaHome, serverPath } = config;
    assert.ok(javaHome && serverPath);
    const temp = fs.realpathSync.native(os.tmpdir());
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rocketbrain-jdt-methods-')));
    const storage = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rocketbrain-jdt-method-data-')));
    t.after(() => {
      for (const [folder, prefix] of [[root, 'rocketbrain-jdt-methods-'],
        [storage, 'rocketbrain-jdt-method-data-']]) {
        assert.equal(path.dirname(folder), temp);
        assert.ok(path.basename(folder).startsWith(prefix));
        assert.equal(fs.realpathSync.native(folder), folder);
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
      }
    });
    write(root, 'pom.xml', '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>' +
      '<groupId>sample</groupId><artifactId>method-fixture</artifactId><version>1.0.0</version>' +
      '<properties><maven.compiler.release>25</maven.compiler.release></properties></project>');
    const source = path.join('src', 'main', 'java', 'sample');
    write(root, path.join(source, 'Contract.java'),
      'package sample; public interface Contract<T> { T convert(T value); T convert(T value, int count); }\n');
    write(root, path.join(source, 'Base.java'),
      'package sample; public abstract class Base<T> implements Contract<T> { public T inherited(T value) { return value; } }\n');
    const implementation = write(root, path.join(source, 'Implementation.java'),
      'package sample; public class Implementation extends Base<String> { }\n');
    const override = write(root, path.join(source, 'OverrideTarget.java'),
      'package sample; public abstract class OverrideTarget extends Base<String> { }\n');
    const rootUri = pathToFileURL(root).href;
    const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
    settings.java.import.gradle.enabled = false;
    settings.java.autobuild.enabled = false;
    const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: storage }));
    try {
      await lsp.request('initialize', { processId: process.pid, rootUri,
        workspaceFolders: [{ uri: rootUri, name: 'method-fixture' }],
        capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: {} },
        initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings } }, 90000);
      lsp.notify('initialized', {});
      await until(async () => {
        const projects = await lsp.request('workspace/executeCommand',
          { command: 'java.project.getAll', arguments: [] }, 30000);
        return projects?.some(uri => path.resolve(fileURLToPath(uri)).toLowerCase() ===
          path.resolve(root).toLowerCase());
      }, 180000);
      async function generate(file, kind, wanted, { unsavedPrefix = '' } = {}) {
        const uri = pathToFileURL(file).href, diskText = fs.readFileSync(file, 'utf8');
        const text = unsavedPrefix + diskText;
        lsp.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'java', version: 1, text: diskText } });
        if (unsavedPrefix) lsp.notify('textDocument/didChange', {
          textDocument: { uri, version: 2 }, contentChanges: [{ text }]
        });
        const name = path.basename(file, '.java');
        const position = positionOf(text, name, 2);
        const context = { textDocument: { uri }, range: { start: position, end: position },
          context: { diagnostics: [] } };
        const listed = await until(async () => {
          const response = await lsp.request('java/listOverridableMethods', context, 30000);
          const found = methodList(response, kind);
          return wanted.every(name => found.methods.some(method => method.name === name)) ? found : null;
        }, 120000);
        const methods = listed.methods.filter(method => wanted.includes(method.name));
        assert.equal(methods.length, wanted.length, 'Expected distinct inherited overloads.');
        const edit = await lsp.request('java/addOverridableMethods',
          { context, overridableMethods: methods }, 30000);
        const result = apply(edit, uri, text);
        const parse = value => { const filePath = fileURLToPath(value); return {
          scheme: 'file', fsPath: filePath, authority: '', query: '', fragment: '',
          toString: () => pathToFileURL(filePath).href
        }; };
        const document = { uri: parse(uri), languageId: 'java', version: unsavedPrefix ? 2 : 1,
          isDirty: Boolean(unsavedPrefix), isClosed: false, getText: () => text };
        const vscode = { Uri: { parse }, workspace: { isTrusted: true, textDocuments: [document],
          getWorkspaceFolder: value => {
            const relative = path.relative(root, value.fsPath);
            return relative && relative !== '..' && !relative.startsWith('..' + path.sep) ?
              { uri: parse(rootUri) } : undefined;
          },
          openTextDocument: async () => document,
          registerTextDocumentContentProvider: () => ({ dispose() {} }) },
        commands: { registerCommand: () => ({ dispose() {} }) } };
        const refactoring = registerJavaRefactoring({}, vscode, { request: async () => [] });
        try {
          const preview = await refactoring.previewWorkspaceEdit(edit, {
            title: 'Generate inherited methods', kind: `refactor.generate.java.${kind}`,
            anchorDocument: document, validate: async () => {}, preApply: () => {}
          });
          assert.equal(preview.documents.length, 1);
          assert.equal(preview.documents[0].after, result);
        } finally { await refactoring.dispose(); }
        assert.notEqual(result, text);
        assert.equal(fs.readFileSync(file, 'utf8'), diskText, 'Review must not save the dirty buffer.');
        fs.writeFileSync(file, result);
        return { methods, result };
      }
      const implemented = await generate(implementation, 'implement', ['convert', 'convert'],
        { unsavedPrefix: '// unsaved user note\n' });
      assert.ok(implemented.result.startsWith('// unsaved user note\n'));
      assert.equal((implemented.result.match(/@Override/g) || []).length, 2);
      assert.match(implemented.result, /String convert\(String/);
      assert.match(implemented.result, /String convert\(String [^,]+, int/);
      const overridden = await generate(override, 'override', ['inherited']);
      assert.match(overridden.result, /super\.inherited\(/);
      const javac = path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
      const compiled = spawnSync(javac, ['-d', path.join(root, 'classes'),
        path.join(root, source, 'Contract.java'), path.join(root, source, 'Base.java'), implementation, override],
      { encoding: 'utf8', windowsHide: true, timeout: 30000 });
      assert.equal(compiled.status, 0, compiled.stderr || compiled.error?.message);
    } finally { await lsp.close(); }
  });
