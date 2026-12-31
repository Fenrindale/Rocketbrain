'use strict';

// The views of the values (desktop/workbench/rocketbrainDebugViews.ts, src/java/debug-views.js) and Step Out of Code Block with the engine
// of the product and a program that runs. ROCKETBRAIN_JAVA_TEST_CONFIG names a JSON file with javaHome, serverPath and debugBundlePath.

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { buildSync } = require('esbuild');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { debugSettings } = require('../src/java/debug-exceptions');
const { createDebugViews, STEP_OUT_OF_BLOCK } = require('../src/java/debug-views');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainDebugViews.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const views = module_.exports, source = `package fixture;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class ViewFixture extends ViewBase {
    static int runs = 1;
    static final int LIMIT = 9;
    private final String zone = "north";
    private int area = 12;

    static class Item {
        private final int price;
        Item(int price) { this.price = price; }
        int twice() { return price * 2; }
        public String toString() { return "item " + price; }
    }

    int look(char letter) {
        Number declared = 255;
        final long big = 65535;
        Object[] words = { "one", null, "three" };
        List<Object> list = new ArrayList<>(Arrays.asList(new Item(3), null, "text"));
        int sum = 0;
        for (int step = 0; step < 4; step++) {
            sum += step; // LOOP
            sum += 0; // INSIDE
        }
        if (sum > 5) { // AFTER LOOP
            sum++; // IF
        }
        Runnable task = new Runnable() { // AFTER IF
            public void run() {
                System.out.println(big + letter); // CAUGHT
            }
        };
        task.run();
        return sum;
    }

    public static void main(String[] args) {
        int sum = new ViewFixture().look('x'); // CALL
        System.out.println(sum); // END
    }
}

class ViewBase {
    protected String base = "root";
}
`;
const line = mark => source.split('\n').findIndex(text => text.endsWith(`// ${mark}`)) + 1;

test('the engine and the window show the values of a program with every option, and blocks are left at once', { skip: !runtimeConfig, timeout: 300000 }, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(await fs.readFile(runtimeConfig, 'utf8')), root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-debug-views-')), project = path.join(root, 'project');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const file = path.join(project, 'src/main/java/fixture/ViewFixture.java'), rootUri = pathToFileURL(project).href, mainClass = 'fixture.ViewFixture'; await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, source); await fs.copyFile(path.join(__dirname, 'fixtures/java/debugger/pom.xml'), path.join(project, 'pom.xml'));
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]), launch = resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(root, 'jdt') }), lsp = new StdioLsp(launch), command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args });
  const told = createDebugViews({ workspace: {} }), messages = [], events = new EventEmitter(); let adapter, sequence = 0;
  const request = async (name, args = {}) => { const seq = ++sequence; adapter.handleMessage({ type: 'request', seq, command: name, arguments: args }); const answer = await until(() => messages.find(message => message.type === 'response' && message.request_seq === seq), 60000); if (!answer.success) throw Error(answer.message || answer.body?.error?.format); return answer.body; };
  const event = (name, after = 0) => until(() => messages.slice(after).find(message => message.event === name)?.body, 60000);
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'views' }], capabilities: { workspace: { configuration: true } }, initializationOptions: { bundles: launch.bundles, workspaceFolders: [rootUri], settings } }, 75000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const { projectName } = await until(async () => (await command('vscode.java.resolveMainClass', rootUri))?.find(item => item.mainClass === mainClass), 65000); await command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    const [modulePaths, classPaths] = await command('vscode.java.resolveClasspath', mainClass, projectName), javaExec = await command('vscode.java.resolveJavaExecutable', mainClass, projectName);
    const port = await command('vscode.java.startDebugSession'), vscode = { EventEmitter: class { constructor() { this.event = run => { events.on('message', run); return { dispose() {} }; }; } fire(value) { events.emit('message', value); } dispose() {} } };
    adapter = new JavaDebugAdapter(vscode, port, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'UTF-8', undefined, undefined, told.read); adapter.onDidSendMessage(message => messages.push(message));
    await request('initialize', { adapterID: 'rocketbrain-java', clientID: 'views', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsRunInTerminalRequest: true });
    const started = request('launch', { type: 'rocketbrain-java', name: 'views', request: 'launch', mainClass, projectName, modulePaths, classPaths, javaExec, cwd: project, vmArgs: '', console: 'integratedTerminal', sourcePaths: [] }); started.catch(() => {});
    await event('initialized'); await request('setBreakpoints', { source: { name: 'ViewFixture.java', path: file }, breakpoints: ['LOOP', 'INSIDE', 'IF', 'CAUGHT', 'END'].map(mark => ({ line: line(mark) })) }); await request('configurationDone'); await started;

    let { threadId } = await event('stopped'); const top = async () => (await request('stackTrace', { threadId, startFrame: 0, levels: 20 })).stackFrames;
    // The values as Code OSS makes them of the answers, with the lazy ones asked for.
    const made = async (item, name = item.name) => { let { value, type, evaluateName, presentationHint, variablesReference } = item; if (presentationHint?.lazy) { const { variables: [real] } = await request('variables', { variablesReference }); ({ value, presentationHint, variablesReference } = real); }
      return { name, value, type, evaluateName, presentationHint, hasChildren: variablesReference > 0, getChildren: async () => Promise.all((await request('variables', { variablesReference })).variables.map(child => made(child))) }; };
    const session = { evaluate: async (expression, frameId, context) => ({ body: await request('evaluate', { expression, frameId, context }) }) };
    const expression = name => ({ name, value: 'not available', available: false, async evaluate(_session, frame, context) { const { result, ...found } = await request('evaluate', { expression: name, frameId: frame.frameId, context }); Object.assign(this, await made({ ...found, value: result, evaluateName: name }, name), { available: true }); } });
    const write = shown => `${shown.type ? `{${shown.type.replace(/@\d+$/u, '@')}} ` : ''}${shown.text}`.trim();
    // The variables of the frame, or the rows of one of them, under the options.
    const see = async (dataViews = {}, { open, muted = false, more = {} } = {}) => {
      const options = views.readDebugViews(key => ({ [views.debugViewsSetting]: dataViews, ...more })[key], muted); told.tell(views.debugEngineViews(options)); await command('vscode.java.updateDebugSettings', debugSettings({}, { javaHome, views: told.engine() }));
      const [frame] = await top(), info = await request('rocketbrain/debugWindow', { action: 'frame', frameId: frame.id }), { scopes } = await request('scopes', { frameId: frame.id }), all = await Promise.all((await request('variables', { variablesReference: scopes[0].variablesReference })).variables.map(item => made(item)));
      const by = views.createDebugLook(options, session, { frameId: frame.id, range: { startLineNumber: frame.line } }, true, expression); Object.assign(by.about, { info, source, that: all.find(item => item.name === 'this') });
      const row = async ({ label, note, expression: item, declared }) => note ?? `${label}${declared ? `: ${declared}` : ''} = ${write(await by.shown(item))}`;
      if (open) { const item = all.find(value => value.name === open); return Promise.all((await by.rows(item, await item.getChildren())).map(row)); }
      return Promise.all([...all.filter(item => !by.isStatic(item, all)).map(item => ({ label: item.name, expression: item, declared: item.name === 'this' ? undefined : by.declared(item) })), ...await by.caught()].map(row));
    };
    const place = async () => { const [frame] = await top(); return [frame.name.replace(/\(.*/u, ''), frame.line]; }, go = async (name, args = {}) => { const seen = messages.length; await request(name, { threadId, ...args }); ({ threadId } = await event('stopped', seen)); return messages.slice(seen); };

    assert.deepEqual(await place(), ['ViewFixture.look', line('LOOP')]);
    assert.deepEqual(await see(), ["letter = 'x' 120", 'declared = {Integer@} 255', 'big = 65535', 'words = {Object[3]@}', 'list = {ArrayList@} size = 3', 'sum = 0', 'step = 0', 'this = {ViewFixture@}']);
    assert.deepEqual(await see({ declaredType: true, hexValues: true, objectIds: false }), ["letter: char = 'x' (0x78)", 'declared: Number = {Integer} 255', 'big: long = 65535 (0xFFFF)', 'words: Object[] = {Object[3]}', 'list: List = {ArrayList} size = 3', 'sum: int = 0 (0x0)', 'step: int = 0 (0x0)', 'this = {ViewFixture}']);
    assert.deepEqual((await see({ declaredType: true, qualifiedNames: true })).slice(1, 5), ['declared: java.lang.Number = {java.lang.Integer@} 255', 'big: long = 65535', 'words: java.lang.Object[] = {java.lang.Object[3]@}', 'list: java.util.List = {java.util.ArrayList@} size = 3']);
    // Fields: the own class before its parent, in the order of the source.
    assert.deepEqual([await see({}, { open: 'this' }), await see({ staticFields: true }, { open: 'this' }), await see({ staticFields: true, staticFinalFields: true, declaredType: true }, { open: 'this' })], [['zone = "north"', 'area = 12', 'base = "root"'], ['runs = 1', 'zone = "north"', 'area = 12', 'base = "root"'], ['runs: int = 1', 'LIMIT: int = 9', 'zone: String = "north"', 'area: int = 12', 'base: String = "root"']]);
    assert.deepEqual([await see({}, { open: 'words' }), await see({ hideNulls: false }, { open: 'words' })], [['Not showing null elements', '0 = "one"', '2 = "three"'], ['0 = "one"', '1 = null', '2 = "three"']]);
    assert.deepEqual([await see({}, { open: 'list' }), await see({ toStringView: false }, { open: 'list' })], [['Not showing null elements', '0 = {ViewFixture$Item@} "item 3"', '2 = "text"'], ['Not showing null elements', '0 = {ViewFixture$Item@}', '2 = "text"']]);
    const listed = { [views.debugTextsSetting]: 'listed' }; assert.deepEqual([(await see({ toStringClasses: ['fixture.*'] }, { open: 'list', more: listed }))[1], (await see({ toStringClasses: ['java.util.*'] }, { open: 'list', more: listed }))[1]], ['0 = {ViewFixture$Item@} "item 3"', '0 = {ViewFixture$Item@}']);
    // Without the view of collections a list is the object that it is, with the text of its toString.
    assert.deepEqual([(await see({ collectionView: false }))[4], await see({ collectionView: false }, { open: 'list' })], ['list = {ArrayList@} "[item 3, null, text]"', ['elementData = {Object[3]@}', 'size = 3', 'modCount = 0']]);
    assert.deepEqual([(await see({}, { muted: true })).slice(1, 5), await see({}, { muted: true, open: 'list' })], [['declared = {Integer@} 255', 'big = 65535', 'words = {Object[3]@}', 'list = {ArrayList@}'], ['elementData = {Object[3]@}', 'size = 3', 'modCount = 0']]);
    // A renderer of a class, and one of an interface with a class level watch.
    const renderers = { [views.debugRenderersSetting]: [{ type: 'fixture.ViewFixture$Item', label: 'price * 100 + ": " + twice()' }, ...views.addClassWatch([], 'java.util.List', 'size() + 1')] };
    assert.deepEqual([await see({}, { open: 'list', more: renderers }), await see({}, { muted: true, open: 'list', more: renderers })], [['size() + 1 = 4', 'Not showing null elements', '0 = {ViewFixture$Item@} 300: 6', '2 = "text"'], ['elementData = {Object[3]@}', 'size = 3', 'modCount = 0']]);

    // Out of the loop, over the breakpoint in it and all of its rounds: the client is told of one step.
    const seen = await go(STEP_OUT_OF_BLOCK, views.debugBlock(source, line('LOOP'))); assert.deepEqual([await place(), seen.filter(message => message.type === 'event' && /stopped|continued/u.test(message.event)).map(message => message.event)], [['ViewFixture.look', line('AFTER LOOP')], ['continued', 'stopped']]);
    assert.equal((await see()).find(row => row.startsWith('sum')), 'sum = 6'); await go('continue'); assert.deepEqual(await place(), ['ViewFixture.look', line('IF')]);
    await go(STEP_OUT_OF_BLOCK, views.debugBlock(source, line('IF'))); assert.deepEqual(await place(), ['ViewFixture.look', line('AFTER IF')]); assert.equal(views.debugBlock(source, line('AFTER IF')), undefined);

    // What an anonymous class caught, in the order in which its compiler wrote it.
    await go('continue'); assert.deepEqual((await place())[1], line('CAUGHT')); const reflected = (await request('evaluate', { expression: 'java.util.Arrays.toString(this.getClass().getDeclaredFields())', frameId: (await top())[0].id, context: 'clipboard' })).result; assert.ok(reflected.indexOf('this$0') < reflected.indexOf('val$letter'), reflected);
    assert.deepEqual([await see(), await see({}, { open: 'this' }), await see({ valFieldsAsLocals: false }), await see({ valFieldsAsLocals: false }, { open: 'this' }), await see({ syntheticFields: false }, { open: 'this' })], [['this = {ViewFixture$1@}', "letter = 'x' 120"], ['this$0 = {ViewFixture@}'], ['this = {ViewFixture$1@}'], ['this$0 = {ViewFixture@}', "val$letter = 'x' 120"], ['No fields to display']]);
    // The static fields of the class are no variables of a static method.
    await go('continue'); assert.deepEqual(await place(), ['ViewFixture.main', line('END')]); assert.deepEqual([await see(), await see({ staticFields: true, staticFinalFields: true })], [['args = {String[0]@}', 'sum = 7'], ['args = {String[0]@}', 'sum = 7']]);
    await request('continue', { threadId }); await event('terminated');
  } finally { adapter?.dispose(); await lsp.close(); }
});
