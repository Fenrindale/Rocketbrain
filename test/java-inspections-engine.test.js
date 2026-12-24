'use strict';

// The preferences file that Settings › Editor › Inspections gives the Java engine (src/inspections/inspections-vscode.js), read by the
// real Eclipse JDT Language Server: at its start, and again when the profile changes.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { IDEA, inspectionsHost } = require('./helpers/inspections-host');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const configFile = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const source = `package demo;

import java.util.List;

public class Parcel {
    int weigh() {
        int spare = 3;
        return 4;
    }
}
`;

// The braces of values, once with spaces around them and once without.
const braces = `package demo;

@SuppressWarnings({ "unused", "rawtypes" })
class Crate {
    int[] sizes = { 1, 2 };
    int[][] grid = {{ 1,2 },{ 3 }};
    int[] none = {};

    int[] make(){
        return new int[] { 4, 5 };
    }
}
`;
const laidOut = `package demo;

@SuppressWarnings({"unused", "rawtypes"})
class Crate {
    int[] sizes = {1, 2};
    int[][] grid = {{1, 2}, {3}};
    int[] none = {};

    int[] make() {
        return new int[]{4, 5};
    }
}
`;

test('the engine reports what the profile turns on, and looks again after a change of the profile', { skip: !configFile, timeout: 220000 }, async t => {
  const { javaHome, serverPath } = JSON.parse(await fs.readFile(configFile, 'utf8'));
  const owned = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-inspections-')));
  t.after(() => fs.rm(owned, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }));
  const project = path.join(owned, 'project'), rootUri = pathToFileURL(project).href, file = path.join(project, 'src/main/java/demo/Parcel.java'), uri = pathToFileURL(file).href;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, source);
  await fs.copyFile(path.join(__dirname, 'fixtures/java/debugger/pom.xml'), path.join(project, 'pom.xml'));

  // The profile lives in memory; the file for the engine is written to the disk for it.
  const host = await inspectionsHost(t);
  const preferences = async () => {
    const url = await host.api.engineSettingsUrl(), [address, text] = [...host.disk].find(([name]) => url.endsWith(name.slice(name.lastIndexOf('/'))));
    const copy = path.join(owned, path.basename(address)); await fs.writeFile(copy, text);
    return pathToFileURL(copy).href;
  };
  const base = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]), settings = url => ({ java: { ...base.java, settings: { url } } });
  const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: path.join(owned, 'jdt') }));
  // The engine writes letters outside ASCII as they are, and the drive in its own case.
  const plain = address => decodeURIComponent(address).toLowerCase();
  const problems = () => lsp.notifications.filter(item => item.method === 'textDocument/publishDiagnostics' && plain(item.params.uri) === plain(uri)).at(-1)?.params.diagnostics.map(item => item.code).sort();
  try {
    const first = settings(await preferences());
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'inspections' }],
      capabilities: { workspace: { configuration: true, didChangeConfiguration: { dynamicRegistration: true } }, textDocument: { publishDiagnostics: {} } }, initializationOptions: { workspaceFolders: [rootUri], settings: first } }, 75000);
    lsp.notify('initialized', {});
    lsp.notify('workspace/didChangeConfiguration', { settings: first });
    lsp.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'java', version: 1, text: source } });
    // 268435844: the import is never used; 536870973: the value of the local variable is not used.
    await until(() => problems()?.length >= 2, 120000);
    assert.deepEqual(problems(), ['268435844', '536870973']);
    const tool = (id, on) => `<inspection_tool class="${id}" enabled="${on}" level="WARNING" enabled_by_default="${on}" />`;
    host.disk.set(`${IDEA}Project_Default.xml`, `<component name="InspectionProjectProfileManager"><profile version="1.0"><option name="myName" value="Project Default" />${tool('UNUSED_IMPORT', false)}</profile></component>`);
    await host.api.refresh();
    const url = await preferences();
    assert.notEqual(url, first.java.settings.url);
    lsp.notify('workspace/didChangeConfiguration', { settings: settings(url) });
    await until(() => problems()?.length === 1, 60000);
    assert.deepEqual(problems(), ['536870973']);

    // Reformat Code lays the text out as the same file tells.
    const crate = pathToFileURL(path.join(path.dirname(file), 'Crate.java')).href; lsp.notify('textDocument/didOpen', { textDocument: { uri: crate, languageId: 'java', version: 1, text: braces } });
    const starts = [0]; for (let at = 0; (at = braces.indexOf('\n', at) + 1);) starts.push(at); const offset = ({ line, character }) => starts[line] + character;
    const edits = await lsp.request('textDocument/formatting', { textDocument: { uri: crate }, options: { tabSize: 4, insertSpaces: true } }, 60000);
    assert.equal(edits.sort((a, b) => offset(b.range.start) - offset(a.range.start)).reduce((text, { range, newText }) => text.slice(0, offset(range.start)) + newText + text.slice(offset(range.end)), braces), laidOut);
  } finally { await lsp.close(); }
});
