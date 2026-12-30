'use strict';

// A small Java project in a folder of its own, with the refactoring windows of the desktop app over it. The Java engine is played by a
// search for whole words, so every name of the project has to stand for one thing only.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const M = require('../../src/java/class-members');
const { javaFile } = require('../../src/java/java-syntax');
const { registerRefactoringWindows } = require('../../src/java/refactoring-windows');
const { declaredAt, offsetAt, pointAt } = require('../../src/java/usage-target');
const { typeWorld } = require('./type-world');

const WINDOW = 'rocketbrain.desktop.refactoring.window', MENU = 'rocketbrain.desktop.refactoring.choose', TAB = 'rocketbrain.desktop.findUsagesWindow', HINT = 'rocketbrain.desktop.refactoring.hint', NAME = 'rocketbrain.desktop.refactoring.inplace', LIST = 'rocketbrain.desktop.chooseUnwrap', TARGETS = 'rocketbrain.desktop.targets.choose', MIGRATION = 'rocketbrain.desktop.migration.', TYPES = 'rocketbrain.desktop.typeMigrationWindow';
class Uri {
  constructor(value) { this.value = value; }
  get scheme() { return this.value.slice(0, this.value.indexOf(':')); }
  get path() { return decodeURIComponent(new URL(this.value).pathname); }
  get fsPath() { return path.normalize(this.path.replace(/^\/(?=[A-Za-z]:)/u, '')); }
  toString() { return this.value; }
  // Like Code OSS, a Uri writes its drive in one way, while the engine may write it in another.
  static parse(value) { return new Uri(value.replace(/^(file:\/\/\/[A-Za-z])%3A/iu, '$1:')); }
  static file(value) { return new Uri(pathToFileURL(value).href); }
}
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
/** What a command leaves selected. */
class Selection extends Range { get active() { return this.end; } }
class WorkspaceEdit {
  constructor() { this.items = []; this.files = []; }
  replace(uri, range, text) { this.items.push({ file: uri.fsPath, range, text }); }
  renameFile(from, to) { this.files.push(['rename', from.fsPath, to.fsPath]); }
  createFile(uri, { contents }) { this.files.push(['create', uri.fsPath, new TextDecoder().decode(contents)]); }
  deleteFile(uri) { this.files.push(['delete', uri.fsPath]); }
}

const shopFiles = {
  'shop/Crate.java': `package shop;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** What is sold. */
public class Crate implements Comparable<Crate> {
    /** The most that fits. */
    public static final int LIMIT = 10;
    private int weight = 2;
    public String label = "one";
    static int made;

    public Crate() {
        made++;
    }

    /** Both together. */
    public static int both(int first, int second) {
        return first + second;
    }

    /**
     * Twice the weight.
     */
    public int doubled(int more) throws IOException {
        return both(weight, weight) + more;
    }

    List<String> words() {
        List<String> found = new ArrayList<>();
        found.add(label);
        return found;
    }

    void fill() {
        weight++;
        this.label = label + weight;
    }

    @Override
    public int compareTo(Crate other) {
        return weight - other.weight;
    }
}
`,
  'shop/Sack.java': `package shop;

public class Sack extends Crate {
    int holes = 3;

    void tear() {
        holes = 4;
        fill();
        label += "torn";
    }
}
`,
  'shop/Tools.java': `package shop;

public class Tools {
    static int three() {
        return Crate.both(1, 2);
    }
}
`,
  'till/Till.java': `package till;

import shop.Crate;

public class Till {
    // shop.Crate goes here
    int pay(Crate crate) {
        crate.label = "paid";
        return Crate.both(Crate.LIMIT, 1) + crate.label.length();
    }
}
`
};

const isDeclared = (text, offset) => ['class', 'interface', 'method', 'constructor', 'field'].includes(declaredAt(text, offset)?.kind);
const valueOf = item => item.kind === 'tree' ? item.chosen : item.kind === 'members' ? { on: item.rows.filter(row => row.on).map(row => row.id), second: item.rows.filter(row => row.on && row.second).map(row => row.id) }
  : item.kind === 'slots' ? item.rows.map(({ from, type, name, on }) => ({ from, type, name, on })) : item.kind === 'accessors' ? item.rows.map(({ id, on, getter, setter }) => ({ id, on: on === true, getter, setter })) : item.value ?? item.on === true;
/** The values of a window as it opens. */
const valuesOf = items => Object.assign({}, ...items.map(item => ({ ...item.items ? valuesOf(item.items) : {}, ...item.options ? valuesOf(item.options.flatMap(option => [...option.beside ? [option.beside] : [], ...option.below ?? []])) : {}, ...item.id ? { [item.id]: valueOf(item) } : {} })));
/** The tables with the members of a class. */
const tables = items => items.flatMap(item => item.kind === 'members' || item.kind === 'accessors' ? [item] : item.items ? tables(item.items) : []);
/** Chooses members by the beginning of their label. second: those that become or stay abstract. */
const take = (labels, change = {}, second = []) => (values, request) => { const [{ rows }] = tables(request.items), ids = list => list.map(label => rows.find(row => row.label.startsWith(label)).id); return { ...values, members: { on: ids(labels), second: ids(second) }, ...change }; };

/** The engine for a piece of code that gives a value: it takes it out as a method, or gives a method one more parameter. */
const engineFor = (type, inputs, method) => ({
  'java/getChangeSignatureInfo': (params, { text }) => {
    const found = M.classAt(text, text.indexOf('class ') + 6).members.find(item => item.name === method);
    return { methodIdentifier: method, methodName: method, modifier: '', returnType: '', parameters: found.parameters.map(item => ({ type: item.type, name: text.slice(...item.name) })), exceptions: [] };
  },
  'java/getRefactorEdit': ({ command, context, commandArguments }, { uri, text }) => {
    const edits = [], put = (start, end, newText) => edits.push({ range: { start: pointAt(text, start), end: pointAt(text, end) }, newText }); let named;
    if (command === 'changeSignature') {
      const { name, type: added, defaultValue } = commandArguments[5].at(-1), head = text.indexOf(`${method}(`);
      for (let from = head; from >= 0; from = text.indexOf(`${method}(`, from + 1)) { let end = from + method.length + 1, depth = 1; while (depth) { if (text[end] === '(') depth++; else if (text[end] === ')') depth--; end++; } put(end - 1, end - 1, `, ${from === head ? `${added} ${name}` : defaultValue}`); }
    } else {
      const start = offsetAt(text, context.range.start), end = offsetAt(text, context.range.end), { stop, isStatic } = M.classAt(text, start).members.find(item => item.start <= start && start < item.stop);
      put(start, end, `made(${inputs.map(item => item.split(' ').at(-1)).join(', ')})`); put(stop, stop, `\n\n    private ${isStatic ? 'static ' : ''}${type} made(${inputs.join(', ')}) {\n        return ${text.slice(start, end)};\n    }`); named = { offset: start, length: 4 };
    }
    return { edit: { documentChanges: [{ textDocument: { uri: uri.toString() }, edits }] }, ...named && { command: { arguments: [named] } } };
  }
});

/** The lines that a change took away (-) and put there (+), by files. */
function changedLines(before, after) {
  return Object.keys({ ...before, ...after }).sort().filter(name => before[name] !== after[name]).flatMap(name => {
    const a = (before[name] ?? '').split('\n'), b = (after[name] ?? '').split('\n'), long = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)), list = [];
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = a[i] === b[j] ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
    for (let i = 0, j = 0; i < a.length || j < b.length;) if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; } else if (j >= b.length || i < a.length && long[i + 1][j] >= long[i][j + 1]) list.push(`-${a[i++]}`); else list.push(`+${b[j++]}`);
    return [name, ...list.filter(line => line.length > 1)];
  });
}

/**
 * The project with the caret at a place, or with a text selected that begins there. run(kind, …replies): each reply gets the values of a window, the window and its check, and
 * answers the chosen values, with preview: true or back: true for the other buttons, or the label of a row when a menu or a list was
 * opened, or the answer of the name that is written in the text. It answers the files after the change, by their names. engine: what the Java engine answers to more requests than those played here.
 * withTypes: the engine is played by type-world.js, which knows what each name means, and not by a search for words.
 * workbench: what the project model answers, from the folder of the sources. isKept: changes are written into the files, so that new ones can be opened.
 */
function classProject(t, { file = 'shop/Crate.java', caret, from = 0, select = '', own = shopFiles, engine = {}, withTypes = false, workbench, isKept = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-class-')), base = path.join(root, 'src'); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(own)) { fs.mkdirSync(path.dirname(path.join(base, name)), { recursive: true }); fs.writeFileSync(path.join(base, name), text); }
  const walk = folder => fs.readdirSync(folder, { withFileTypes: true }).flatMap(item => item.isDirectory() ? walk(path.join(folder, item.name)) : [path.join(folder, item.name)]), all = () => walk(base).map(full => ({ uri: Uri.file(full), text: fs.readFileSync(full, 'utf8') }));
  const textOf = uri => all().find(item => item.uri.toString() === uri.toString()).text, nameOf = full => path.relative(base, full).replaceAll('\\', '/');
  const uri = Uri.file(path.join(base, file)), text = own[file], at = text.indexOf(caret) + from; assert.ok(text.includes(caret), caret);
  const positionOf = offset => { const { line, character } = pointAt(text, offset); return new Position(line, character); }, spot = positionOf(at), stop = positionOf(at + select.length), begin = () => ({ start: spot, end: stop, active: stop });
  const documentOf = place => { const body = textOf(place); return { uri: place, languageId: 'java', version: 1, isClosed: false, getText: () => body, offsetAt: point => offsetAt(body, point), positionAt: offset => { const { line, character } = pointAt(body, offset); return new Position(line, character); } }; };
  // The editor shows what was written last, and what is typed as soon as it is there (seen.typing).
  const shown = () => written?.[file] === undefined ? text : seen.typing?.(written[file]) ?? written[file], document = { ...documentOf(uri), getText: shown, offsetAt: point => offsetAt(shown(), point), positionAt: offset => { const { line, character } = pointAt(shown(), offset); return new Position(line, character); } }, editor = { document, options: { tabSize: 4, insertSpaces: true }, selection: begin() };
  const handlers = new Map(), seen = { menus: [], names: [], requests: [], windows: [], states: [], tabs: [], hints: [], asked: [], said: [], settings: {}, shown: [], configuration: {} }, answers = [], folder = { uri: Uri.file(root), name: 'shops', index: 0 };
  let written;

  const apply = edit => {
    const tree = new Map(all().map(item => [item.uri.fsPath, item.text]));
    for (const [kind, name, body] of edit.files) if (kind === 'create') tree.set(name, body);
    for (const name of new Set(edit.items.map(item => item.file))) {
      const before = tree.get(name), edits = edit.items.filter(item => item.file === name).map(item => ({ start: offsetAt(before, item.range.start), end: offsetAt(before, item.range.end), text: item.text }));
      const order = [...edits].sort((a, b) => a.start - b.start || a.end - b.end); for (let index = 1; index < order.length; index++) assert.ok(order[index].start >= order[index - 1].end, `edits overlap in ${nameOf(name)}`);
      tree.set(name, M.changed(before, edits));
    }
    for (const [kind, name, to] of edit.files) { if (kind === 'rename') tree.set(to, tree.get(name)); if (kind !== 'create') tree.delete(name); }
    if (isKept) for (const [name, body] of tree) { fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, body); }
    written = Object.fromEntries([...tree].map(([name, body]) => [nameOf(name), body])); return true;
  };
  const execute = async (id, ...args) => {
    if (id === HINT) { seen.hints.push(args[0].message); return true; }
    if (id === TARGETS) { seen.menus.push(args[0]); return answers.shift(); }
    if (id === TAB || id === TYPES) { seen.tabs.push(args[0]); return undefined; }
    if (id === MENU) { const [{ rows }] = args; seen.menus.push(args[0]); const label = answers.shift(), index = rows.findIndex(row => row.label === label); assert.ok(label === undefined || index >= 0, label); return label === undefined ? undefined : index; }
    if (id === LIST) { const [{ choices }] = args, label = answers.shift(), index = choices.findIndex(row => row.label.startsWith(label)); seen.menus.push(args[0]); assert.ok(label === undefined || index >= 0, label); return label === undefined ? undefined : index; }
    if (id === NAME) {
      // The editor writes the edits while the name is chosen, and keeps them.
      const [request] = args, next = typeof answers[0] === 'object' ? answers.shift() : {}; seen.names.push(request); if (!request.back && !next.action) apply({ files: [], items: request.edits.map(item => ({ file: uri.fsPath, range: ranged(text, item), text: item.text })) });
      return { action: 'accept', name: request.choices?.[0], options: [], ...next };
    }
    if (id.startsWith(MIGRATION)) { seen.windows.push({ id: id.slice(MIGRATION.length), ...args[0] }); return answers.shift()?.(args[0]); }
    if (id !== WINDOW) return handlers.get(id)?.(...args);
    const [request] = args, check = async values => request.check ? handlers.get(request.check)(request.token, values) : {}; seen.windows.push(request);
    const feet = Object.fromEntries((request.feet ?? []).map(item => [item.id, item.on === true])), next = await answers.shift()?.({ ...valuesOf(request.items), ...feet }, request, check); if (!next) return undefined;
    const { preview, back, ...values } = next, state = await check(values); seen.states.push(state);
    return state?.block ? undefined : { action: back ? 'back' : preview ? 'preview' : 'refactor', values };
  };
  const vscode = { Uri, Position, Range, Selection, WorkspaceEdit, ConfigurationTarget: { Global: 1 },
    window: { activeTextEditor: editor, showErrorMessage: async message => { throw Error(message); }, showInformationMessage: async message => { seen.said.push(message); }, showWarningMessage: async (_, { detail }, go) => { seen.asked.push(detail); return seen.refuses ? undefined : go; }, showTextDocument: async place => { seen.shown.push(nameOf(place.fsPath)); } },
    workspace: { isTrusted: true, getConfiguration: section => ({ get: key => seen.configuration[`${section}.${key}`], update: async (key, value) => { seen.configuration[`${section}.${key}`] = value; } }), textDocuments: [document], getWorkspaceFolder: place => place.fsPath.startsWith(root) ? folder : undefined, applyEdit: async edit => apply(edit), openTextDocument: async place => documentOf(place), findFiles: async glob => all().map(item => item.uri).filter(item => item.path.endsWith(glob.replace(/^\*\*(?:\/\*(?=\.))?/u, ''))) },
    languages: { registerCodeActionsProvider: (_, value) => { seen.actions = value; return { dispose() {} }; } }, CodeActionKind: { RefactorRewrite: 'rewrite' }, CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } }, ProgressLocation: { Notification: 15 },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose: () => handlers.delete(id) }; }, executeCommand: execute } };

  const ranged = (body, { start, end }) => ({ start: pointAt(body, start), end: pointAt(body, end) });
  const places = (word, isDeclaration) => all().flatMap(item => javaFile(item.text).tokens.filter(token => token.value === word && isDeclared(item.text, token.start) === isDeclaration).map(token => ({ uri: item.uri.toString(), range: ranged(item.text, token) })));
  const wordAt = ({ textDocument, position }) => { const body = textOf(textDocument.uri), offset = offsetAt(body, position); return javaFile(body).tokens.find(token => token.start <= offset && offset <= token.end).value; };
  const above = item => [.../(?:extends|implements) ([\w<>, ]+?) ?(?:implements|\{)/u.exec(textOf(item.uri))?.[1].matchAll(/\w+/gu) ?? []].map(match => match[0]);
  const typed = withTypes ? typeWorld(own, { isVague: true }) : undefined, toReal = file => file.isOwn ? Uri.file(path.join(base, file.uri.replace('file:///', ''))).toString().replace(/^(file:\/\/\/[A-Za-z]):/u, '$1%3A') : `jdt://contents/${typed.files.indexOf(file)}.java`;
  const fromReal = value => value.startsWith('jdt:') ? typed.files[Number(/(\d+)\.java$/u.exec(value)[1])] : typed.file(nameOf(Uri.parse(value).fsPath)), located = ({ file: one, offset }, length = 0) => ({ uri: toReal(one), range: ranged(one.text, { start: offset, end: offset + length }) });
  const tokenAt = params => { const one = fromReal(params.textDocument.uri), offset = offsetAt(one.text, params.position); return { file: one, token: one.tokens.find(item => item.start <= offset && offset < item.end) }; };
  const request = async (method, params) => {
    seen.requests.push(method);
    if (typed && method === 'textDocument/definition') { const { file: one, token } = tokenAt(params), found = await typed.world.define(one, token.start); return found ? [located(found, found.isUnsure ? 0 : token.value.length)] : []; }
    if (typed && method === 'workspace/symbol') { const own_ = await typed.world.classNamed(params.query); return own_ ? [{ name: own_.name, containerName: own_.fullName.slice(0, -own_.name.length - 1), location: located({ file: own_.file, offset: own_.node.name[0] }) }] : []; }
    if (typed && method === 'java/classFileContents') return fromReal(params.uri).text;
    if (method === 'textDocument/definition') return places(wordAt(params), true).slice(0, 1);
    if (method === 'textDocument/prepareTypeHierarchy') return places(wordAt(params), true).filter(item => item.uri === params.textDocument.uri).slice(0, 1).map(item => ({ uri: item.uri, selectionRange: item.range, word: wordAt(params) }));
    if (method === 'typeHierarchy/supertypes') return above(params.item).flatMap(word => places(word, true).slice(0, 1)).filter(item => item.uri !== params.item.uri).map(item => ({ uri: item.uri, selectionRange: item.range }));
    if (method === 'typeHierarchy/subtypes') return all().filter(item => item.uri.toString() !== params.item.uri && above({ uri: item.uri }).includes(params.item.word)).map(item => { const [start, end] = javaFile(item.text).parts.find(node => node.type === 'type').name; return { uri: item.uri.toString(), selectionRange: ranged(item.text, { start, end }) }; });
    if (engine[method]) return engine[method](params, { uri: (params.textDocument ?? params.context.textDocument).uri, text: textOf(uri) });
    throw Error(method);
  };
  const java = { navigationLocations: async (kind, params) => {
    if (!typed) return kind === 'references' ? places(wordAt(params), false) : [];
    const { file: one, token } = tokenAt(params); if (kind === 'references') return (await typed.world.uses(one, token.start)).map(item => located(item, token.value.length));
    const { declarations, lambdas, isOpen } = await typed.world.family(one, token.start), others = declarations.filter(item => item.file !== one || item.offset !== token.start);
    return kind === 'super' ? [...others.filter(item => item.isAbove).map(item => located(item, token.value.length)), ...isOpen ? [{ uri: 'jdt://contents/0.java', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } }] : []] : [...others.filter(item => !item.isAbove).map(item => located(item, token.value.length)), ...lambdas.map(item => located(item))];
  } };
  const describe = async (doc, point) => {
    const word = wordAt({ textDocument: { uri: doc.uri.toString() }, position: point }), [place] = places(word, true);
    if (!place) { const target = declaredAt(text, offsetAt(text, point)); return target && { target, uri, text, point }; }
    const body = textOf(place.uri); return { target: declaredAt(body, offsetAt(body, place.range.start)), uri: Uri.parse(place.uri), text: body, point: place.range.start };
  };
  const words = async word => all().flatMap(item => {
    const code = new Set(javaFile(item.text).tokens.map(token => token.start));
    return [...item.text.matchAll(new RegExp(`(?<![\\w])${word.replace('.', '\\.')}(?!\\w)`, 'gu'))].filter(match => !code.has(match.index)).map(match => ({ uri: item.uri, range: ranged(item.text, { start: match.index, end: match.index + word.length }) }));
  });
  if (workbench) java.workbench = workbench(base, seen);
  const finding = glob => new RegExp(`(?:^|/)${glob.replace('**/', '').replace(/[.$]/gu, '\\$&').replace('{', '(?:').replace('}', ')').replaceAll(',', '|').replaceAll('*', '[^/]*')}$`, 'u');
  const plain = vscode.workspace.findFiles; vscode.workspace.findFiles = async (glob, ...more) => typeof glob === 'string' && (glob.includes('{') || glob.startsWith('**/*') && glob.lastIndexOf('*') > 4) || /^\*\*\/\w+\.java$/u.test(glob) ? all().filter(item => finding(glob).test(item.uri.path)).map(item => item.uri) : plain(glob, ...more);
  vscode.window.withProgress = async (options, run) => { seen.said.push(options.title); return run({}, {}); };
  const windows = registerRefactoringWindows(vscode, { java, request, usages: { scopes: async () => [{ id: 'project', label: 'Project Files' }], filesOf: async () => () => true, describe, words }, state: { get: () => seen.settings, update: (_, value) => { seen.settings = value; } } });
  return { seen, editor, handlers, vscode, java, files: windows.files,
    currentFiles: () => written,
    /** A row of the project tree. */
    row: name => ({ resourceUri: Uri.file(path.join(base, name)) }),
    async run(kind, ...replies) { if (editor.selection instanceof Selection) editor.selection = begin(); answers.splice(0, answers.length, ...replies); written = undefined; await windows.run(kind); return written; },
    async execute(id, args, ...replies) { answers.splice(0, answers.length, ...replies); written = undefined; await handlers.get(id)(...args); return written; },
    /** Presses the first button under the last preview. left: the places that were excluded. */
    async go(left = []) { const { actions } = seen.tabs.at(-1); written = undefined; await handlers.get(actions[0].command)(...actions[0].args, left); return written; } };
}

module.exports = { changedLines, classProject, engineFor, shopFiles, tables, take, valuesOf };
