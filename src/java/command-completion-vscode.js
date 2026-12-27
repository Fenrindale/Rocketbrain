'use strict';

// Command completion in a Java editor (docs/desktop-04930-command-completion.md): the list of what can be done with the code before one or
// two dots, and what happens when a row of it is chosen. The dots go away first, so every command works on the code as it is without them.
// The list itself is drawn by the suggestion list of the desktop build, which knows a command by its sortText.

const C = require('./command-completion');
const { javaFile, partsAround } = require('./java-syntax');
const { askEditor, missingEngine } = require('./engine-client');
const { followSign, selectIn, writeStep } = require('../one-step-edit');
const { showTypeInfo } = require('../type-info');
const { typedPairs } = require('../typed-pairs');

const COMMAND = 'rocketbrain.java.completionCommand', OFFERS = 'rocketbrain.java.placeOffers', ACT = 'rocketbrain.java.inspections.live', HINT = 'rocketbrain.desktop.refactoring.hint';
/**
 * How long a list waits for what Alt+Enter has at the place, in milliseconds. Behind one dot the members must not come later than they
 * would alone, and the compiler tells the postfix templates their types first. What comes late is there with the next letter.
 */
const WITH_MEMBERS = 100, ALONE = 600, AFTER_TYPES = 20;
/** The places that are remembered while something is typed, how long one is fresh when the dots are typed again, and how long a chosen command waits for the editor to take the dots away. */
const KEPT = 8, FRESH = 3000, PATIENCE = 2000;
const KEYS = { rename: 'rocketbrain.refactoring.rename', signature: 'rocketbrain.java.changeSignature', declaration: 'rocketbrain.goToDeclarationOrUsages', copy: 'rocketbrain.java.copy', move: 'rocketbrain.java.moveSelected', imports: 'rocketbrain.desktop.optimizeImports', documentation: 'rocketbrain.editor.quickDocumentation',
  safeDelete: 'rocketbrain.java.safeDelete', usages: 'rocketbrain.java.showUsagesPopup', hierarchy: 'rocketbrain.java.typeHierarchy', typeInfo: 'rocketbrain.java.typeInfo', reference: 'rocketbrain.java.copyReference', extract: 'rocketbrain.java.extractMethod', members: 'rocketbrain.java.fileStructure', inline: 'rocketbrain.java.inlineMethod',
  constant: 'rocketbrain.java.extractConstant', field: 'rocketbrain.java.extractField', parameter: 'rocketbrain.java.introduceParameter', variable: 'rocketbrain.java.extractVariable', templates: 'rocketbrain.liveTemplates.insert', logpoint: 'editor.debug.action.addLogPoint' };
/** These work on the code that is selected, the others on the name at the caret. */
const SELECTED = new Set(['typeInfo', 'extract', 'constant', 'field', 'parameter', 'variable']), INTRODUCED = { extract: 'method', constant: 'constant', field: 'field', parameter: 'parameter', variable: 'variable' }, NAMED = new Set(['rename', 'signature', 'move', 'inline']);

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });
/** What was typed at a place of a text since it was read: '' when it is the same, undefined when something else happened to it. */
function typedSince(before, offset, now) { const more = now.length - before.length; return more >= 0 && now.startsWith(before.slice(0, offset)) && now.endsWith(before.slice(offset)) ? now.slice(offset, offset + more) : undefined; }
const isOn = vscode => vscode.workspace.getConfiguration('rocketbrain.java').get('commandCompletion', true) !== false;
/**
 * The signs that the app closes behind the one that is typed in a Java editor. A brace is none of them: Smart Keys pairs one only
 * behind =, ] and ->, never behind dots, so a brace behind the dots was written by the user and stays.
 */
const CLOSED = new Set(typedPairs().java.map(pair => pair.open));
/**
 * The dots before a place in a text of a document. A bracket or a quote behind them can only be one that the editor closed where it closes
 * them: Smart Keys turns each of the two off, and the settings file can do so for Java alone.
 */
function dotsIn(vscode, document, text, offset) {
  const editor = vscode.workspace.getConfiguration('editor', document), closes = (sign, key) => CLOSED.has(sign) && editor.get(key) !== 'never';
  return C.dotsAt(text, offset, { braces: closes('{', 'autoClosingBrackets'), quotes: closes("'", 'autoClosingQuotes') });
}
/** The parts that are values. One that begins a line goes on with the code of the line above it, as deep as that line was wrapped. */
const VALUE_PARTS = new Set(['array', 'assignment', 'call', 'cast', 'chain', 'creation', 'instanceof', 'lambda', 'new-array', 'ternary', 'unary', 'value']);
/**
 * One step of the indentation at a statement: how much deeper its line begins than the nearest code around it that begins further left.
 * A statement in the middle of a line counts by the statement or the member around it that begins a line. Where the lines tell nothing,
 * or tabs stand against blanks, the editor does. The class is not asked: listing its members takes long in a large file.
 */
function stepAt(text, start, { tabSize, insertSpaces }) {
  const lineOf = offset => text.lastIndexOf('\n', offset - 1) + 1, indentAt = offset => /^[ \t]*/u.exec(text.slice(lineOf(offset)))[0]; let own;
  for (const node of partsAround(javaFile(text).parts, start)) {
    const indent = indentAt(node.start);
    if (own === undefined) { if (!node.isExpression && !VALUE_PARTS.has(node.type) && lineOf(node.start) + indent.length === node.start) own = indent; }
    else if (own.length > indent.length && own.startsWith(indent)) return own.slice(indent.length); else if (!indent.startsWith(own)) break;
  }
  return insertSpaces ? ' '.repeat(tabSize) : '\t';
}
/**
 * Whether a completion is asked for behind two dots, where only commands are offered: the Java engine has nothing to say there. It has not
 * with the caret back among the letters either, where no commands are: its rows took the place of the list, and stayed.
 */
function asksForCommands(vscode, document, position) {
  if (!isOn(vscode)) return false; const text = document.getText(), caret = document.offsetAt(position), offset = caret + /^[\p{L}\p{N}_]*/u.exec(text.slice(caret, caret + 120))[0].length; return /\.\.[^.\r\n]*$/u.test(text.slice(Math.max(0, offset - 120), offset)) && dotsIn(vscode, document, text, offset)?.dots === 2;
}

/** isActive: whether the window shows its Java mode. */
function registerJavaCommandCompletion(vscode, { java, isActive = () => true }) {
  const sessions = [], execute = (...args) => vscode.commands.executeCommand(...args); let count = 0, disposed = false;
  const isJava = document => !disposed && document.languageId === 'java' && document.uri.scheme === 'file' && !document.isClosed && vscode.workspace.isTrusted !== false && isActive(), isWanted = document => isJava(document) && isOn(vscode);

  /** What is known of a place in a text without the dots: it stays the same while letters are typed behind them. */
  function sessionFor(document, { text, at, dots, filter }) {
    const uri = document.uri.toString(), known = sessions.find(item => item.uri === uri && item.at === at && item.text === text); if (known && (filter || Date.now() - known.begun < FRESH)) return known;
    const place = C.placeAt(text, at), generated = ['className', 'classBlank'].includes(place?.kind) || place?.field ? C.generatedAt(text, at, place) : {};
    const session = { id: String(++count), begun: Date.now(), uri, text, at, place, generated, offers: [], about: new Map(), isReady: false }, asked = place && isOn(vscode) && C.offersAt(text, at, place);
    session.ready = (async () => {
      if (!asked) return; if (dots === 1 && !C.BARE.has(place.kind)) await pause(AFTER_TYPES); const found = await execute(OFFERS, document.uri, text, asked), titles = new Set();
      session.offers = (found?.offers ?? []).filter(({ title }) => !titles.has(title) && titles.add(title)); session.isVoid = found?.isVoid === true;
    })().catch(() => {}).then(() => { session.isReady = true; });
    sessions.unshift(session); sessions.length = Math.min(sessions.length, KEPT); return session;
  }
  /** The rows of a place: repairs and intentions, then the commands. */
  function rowsOf({ text, place, offers, generated, isVoid }, dots) {
    const commands = C.commandsFor(text, place, { dots, generated }).filter(({ id }) => id !== 'variable' || !isVoid); if (!commands.length) return [];
    return [...offers.map((offer, index) => ({ id: `offer:${index}`, label: offer.title, isFix: offer.isProblem === true, offer })), ...C.LOGGED.has(place.kind) ? [{ id: 'logpoint', label: 'Add Logpoint' }] : [], ...commands];
  }
  /** What the window beside the list shows for a row. A logpoint has none. */
  function aboutOf(session, { id, offer }) {
    if (id === 'logpoint') return undefined;
    if (!session.about.has(id)) {
      const said = offer ? C.aboutOffer(session.text, session.place, offer) : C.aboutOf(session.text, session.place, id, session.generated, session.at), made = new vscode.MarkdownString();
      // The list reads the number of the first line behind the language, and a + when the code is still to be written.
      if (said.code) made.appendCodeblock(said.code, `java:${said.isMade ? '+' : ''}${said.line}`); else made.appendText(said.words); session.about.set(id, made);
    }
    return session.about.get(id);
  }

  /**
   * Whether a text that changed while a list waited still asks for it: more was typed behind the same dots, and nothing else. The editor
   * asks nobody again for such letters before the answer is there. It filters the rows of the place by them, or asks again at once.
   */
  function asksOn(document, source, offset, { dots, at, text }) {
    const now = document.getText(), typed = typedSince(source, offset, now), later = typed ? dotsIn(vscode, document, now, offset + typed.length) : undefined;
    return typed === '' || later?.dots === dots && later.at === at && later.text === text;
  }
  async function provide(document, position, token) {
    const editor = vscode.window.activeTextEditor; if (!isWanted(document) || editor?.document !== document || editor.selections.length !== 1 || !editor.selection.isEmpty) return undefined;
    const source = document.getText(), offset = document.offsetAt(position), found = dotsIn(vscode, document, source, offset); if (!found) return undefined;
    const { version } = document, { dots, at, filter, close } = found, session = sessionFor(document, found), { place } = session; if (!place) return undefined;
    // Behind a name the editor filters the one list; anywhere else each letter asks again, because a command has other names too.
    const hasMembers = dots === 1 && !C.BARE.has(place.kind); if (!session.isReady) { let timer; await Promise.race([session.ready, new Promise(resolve => { timer = setTimeout(resolve, hasMembers ? WITH_MEMBERS : ALONE); })]); clearTimeout(timer); }
    if (token?.isCancellationRequested || document.isClosed || document.version !== version && !asksOn(document, source, offset, found)) return undefined;
    // A closing quote or bracket goes with the letters: one that is typed over after this belongs to them, and only the editor knows it then.
    const point = value => document.positionAt(value), start = offset - filter.length, items = [], range = new vscode.Range(point(start), point(offset + close)), taken = [new vscode.TextEdit(new vscode.Range(point(at), point(start)), '')];
    const add = (label, more, isFix = false) => { const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Event); items.push(Object.assign(item, { range, insertText: '', sortText: `~~command:${String(items.length).padStart(4, '0')}${isFix ? '!' : ''}` }, more)); };
    // A second dot behind the type of a parameter is on its way to a third one.
    if (dots === 2 && !filter && place.canVary) add({ label: '.', description: '(varargs)' }, { insertText: '.', filterText: '.' });
    // A command that is asked for by the whole of its other name stands before the repairs and intentions.
    const rows = rowsOf(session, dots).map(row => ({ row, match: C.matchOf(row, hasMembers ? '' : filter) })).filter(({ match }) => match);
    for (const { row, match } of [...rows.filter(({ match }) => match.isWhole), ...rows.filter(({ match }) => !match.isWhole)]) {
      add({ label: row.label, ...match.isTag ? { detail: ` Tag: '${row.tag}'` } : {}, description: row.key ? `(${row.key})` : '' }, {
        additionalTextEdits: taken, documentation: aboutOf(session, row), command: { command: COMMAND, title: row.label, arguments: [session.id, row.id] },
        // Every row fits what is typed equally well, so their order stays. A row whose other name begins with the letters keeps both names: until the
        // next answer is there, the list has to see for itself when that name is typed out.
        filterText: hasMembers || !filter || !match.isWhole && row.tag?.toLowerCase().startsWith(filter.toLowerCase()) ? [row.label, row.tag].filter(Boolean).join(' ') : `${filter}${match.rest}` }, row.isFix);
    }
    return items.length ? new vscode.CompletionList(items, !hasMembers || !session.isReady) : undefined;
  }

  // ----- What a chosen row does

  /** The editor once the dots are gone. Nothing when something else was typed or opened in the meantime. */
  async function editorOf({ uri, text, at }) {
    for (const end = Date.now() + PATIENCE; ; await pause(15)) {
      const editor = vscode.window.activeTextEditor; if (disposed || editor?.document.uri.toString() !== uri || editor.document.isClosed) return undefined;
      const now = editor.document.getText(); if (now === text) return editor; if (Date.now() > end) return undefined;
      // The list is not asked again before the first letter of a word, so a bracket and a quote that the editor closed until then are still there.
      const left = [...CLOSED.has('{') ? ["}'", '}'] : [], "'"].find(signs => now.startsWith(signs, at) && now.slice(0, at) + now.slice(at + signs.length) === text);
      if (left) await editor.edit(builder => { builder.replace(new vscode.Range(editor.document.positionAt(at), editor.document.positionAt(at + left.length)), ''); }, { undoStopBefore: false, undoStopAfter: false });
    }
  }
  async function run(id, row) {
    const session = sessions.find(item => item.id === String(id)), editor = session?.place && await editorOf(session); if (!editor) return undefined;
    const { document } = editor, { text, at, place, offers } = session, point = offset => document.positionAt(offset), range = (start, end) => new vscode.Range(point(start), point(end));
    /** Chooses code, or puts the caret somewhere, unless something was typed in between. That stays, and nothing is done to it. */
    const select = (start, end = start) => writeStep(vscode, editor, [], [start, end]);
    /** One change that one Undo takes back, and what is selected after it, when the caret still stands where the dots were. */
    const write = async (edits, [start, end]) => { if (!await writeStep(vscode, editor, edits.map(([from, to, words]) => ({ start: from, end: to, text: words })), [start, end], { text, within: [at, at] })) return false; editor.revealRange?.(range(start, end)); return true; };
    const { indentSize, tabSize, insertSpaces } = editor.options, options = { tabSize: [indentSize, tabSize].find(Number.isInteger) ?? 4, insertSpaces: insertSpaces !== false };
    if (!await writeStep(vscode, editor, [], [at, at], { text })) return undefined;

    if (row.startsWith('offer:')) {
      const offer = offers[Number(row.slice(6))]; if (!offer) return undefined; await execute(ACT, { do: 'take', uri: session.uri, offer });
      // The caret stays with the declaration, unless somebody has typed on in the meantime.
      if (offer.title === 'Split into declaration and assignment' && offer.edits?.length === 1) { const [[from, to, words]] = offer.edits, split = text.slice(0, from) + words + text.slice(to), end = split.indexOf(';', from); if (end >= 0) await selectIn(vscode, editor, split, [end, end]); }
      return undefined;
    }
    if (row === 'commentBlock' || row === 'commentLine') { const made = C.commentOf(text, place, row === 'commentLine'); return made && write(made.edits, [at + made.move, at + made.move]); }
    if (row === 'delete') { const [start, end, comma = [0, 0]] = C.deletionOf(text, place), rest = text.slice(end), indent = start === end || text[start - 1] === '\n' || !start ? /^[ \t]*/u.exec(rest)[0].length : 0, caret = start + indent - (comma[1] - comma[0]); return write([...comma[1] ? [[...comma, '']] : [], [start, end, '']], [caret, caret]); }
    if (row === 'reformat') {
      const code = C.formatted(place); if (!code) return undefined; const first = text.lastIndexOf('\n', code.start - 1) + 1, asked = range(text.slice(first, code.start).trim() ? code.start : first, code.end);
      // The editor answers with nothing where the engine failed, where none is up and where there is nothing to change. The last is no failure.
      const { answer: found, failure, isAnswered } = await askEditor(document.uri, ['textDocument/rangeFormatting'], () => execute('vscode.executeFormatRangeProvider', document.uri, asked, options));
      const reason = found?.length ? undefined : failure ?? (isAnswered ? undefined : await missingEngine(vscode, true)); if (reason) throw Error(reason); if (document.getText() !== text) return undefined; const made = C.formatEdits(text, at, place, (found ?? []).map(edit => [document.offsetAt(edit.range.start), document.offsetAt(edit.range.end), edit.newText])); return write(made.edits, [made.caret, made.caret]);
    }
    if (row.startsWith('surround:')) {
      const made = C.surroundOf(text, place, row.slice(9), { step: stepAt(C.asRead(text, place), (place.statement ?? place).start, options) }); if (!await write(made.edits, made.select) || !made.isNamed) return undefined;
      return await select(made.select[1]) ? execute(KEYS.rename) : undefined;
    }
    // The accessors of one field are those of Generate with the caret in that field.
    if (row.startsWith('generate:') || row.startsWith('generateOne:')) return java.generateMember?.(row.slice(row.indexOf(':') + 1));
    if (!Object.hasOwn(KEYS, row)) return undefined;
    // A name that a method gets in its head is no expression, so its type is told as it is written there.
    if (row === 'typeInfo' && place.valueType) { const { start, end, valueType: type } = place; if (await select(start, end)) await showTypeInfo(vscode, editor, [{ start, end, type }]); return undefined; }
    // The variable of a test with instanceof stands for the test.
    if (Object.hasOwn(INTRODUCED, row)) return introduce(session, editor, row);
    // In front of a name that is declared, Safe delete means that name.
    let isThere = true; if (SELECTED.has(row)) { const { start, end } = place.value ?? place; isThere = await select(start, end); } else if (row === 'safeDelete' && place.of) isThere = await select(place.of[1]);
    // Behind the brace of a method, on an empty line and at a parameter these are about the declaration around it.
    else if (NAMED.has(row) && place.name && (!place.word || row !== 'rename' && place.kind.startsWith('parameter')) && !(row === 'signature' && place.kind === 'parameter')) isThere = await select(place.name[1]);
    if (!isThere) return undefined; await execute(KEYS[row]); if (row === 'declaration') await toEnd(editor, point(at)); return undefined;
  }
  /**
   * Introduces something for the code before the dots. A line without its semicolon gets one first: with the next line, `name` and
   * `below++;` would be a variable called below, and the engine finds no value there. It goes again when nothing came of it.
   */
  async function introduce({ text, at, place }, editor, row) {
    const { document } = editor, { start, end } = place.value ?? place, windows = java.refactoringWindows, quiet = { stopBefore: false, stopAfter: false, isJoined: true }, now = place.isOpen ? `${text.slice(0, at)};${text.slice(at)}` : text;
    // Whatever is typed meanwhile, the semicolon is found again.
    const sign = place.isOpen && windows ? followSign(vscode, document, at, now) : undefined;
    try {
      // The windows of the app are told the code. If it were selected, the next letter would take its place while the engine thinks about it.
      if (!await writeStep(vscode, editor, place.isOpen ? [{ start: at, end: at, text: ';' }] : [], windows ? [at, at] : [start, end], { text, ...quiet })) return undefined;
      let isDone = false; try { isDone = await (windows ? windows.run(INTRODUCED[row], { text: now, start, end, isJoined: place.isOpen === true }) : execute(KEYS[row])) === true; }
      finally {
        // It ends the new line when something came of it. A letter can come first each time, so it is tried until none does.
        for (const end = Date.now() + PATIENCE; place.isOpen && !isDone; await pause(15)) {
          const found = document.getText(), own = sign ? sign.at : found === now ? at : undefined;
          // Who typed on right behind it has taken it for the end of the line.
          if (own === undefined || document.isClosed || found[own + 1] !== now[at + 1] || await writeStep(vscode, editor, [{ start: own, end: own + 1, text: '' }], undefined, quiet) || Date.now() > end) break;
        }
      }
    } finally { sign?.dispose(); }
    return undefined;
  }
  /** Go to declaration leaves the caret behind the name, not before it. */
  async function toEnd(before, from) {
    for (let turn = 0; turn < 10; turn++) {
      const editor = vscode.window.activeTextEditor, active = editor?.selection.active; if (!active || disposed) return;
      if (editor !== before || active.line !== from.line || active.character !== from.character) { const word = editor.selection.isEmpty ? editor.document.getWordRangeAtPosition(active) : undefined; if (word && word.start.line === active.line && word.start.character === active.character) editor.selection = new vscode.Selection(word.end, word.end); return; }
      await pause(20);
    }
  }

  const subscriptions = [
    vscode.languages.registerCompletionItemProvider({ language: 'java', scheme: 'file' }, { provideCompletionItems: (document, position, token) => provide(document, position, token).catch(() => undefined) }, '.'),
    vscode.commands.registerCommand(COMMAND, async (id, row) => { try { return await run(id, String(row)); } catch (error) { await execute(HINT, { message: error.message }); return undefined; } })
  ];
  return { provide, run, isOn: () => !disposed && vscode.workspace.isTrusted !== false && isActive() && isOn(vscode),
    /** The place behind whose dots a caret stands, for the postfix templates. They need it without the commands as well. text: what they read, when the document has gone on since. */
    sessionAt(document, offset, text = document.getText()) { const found = isJava(document) ? dotsIn(vscode, document, text, offset) : undefined; return found && sessionFor(document, found); },
    /** What a row of another provider runs to do the same as a command. */
    requestOf: (session, row) => ({ command: COMMAND, title: '', arguments: [session.id, row] }),
    dispose() { disposed = true; sessions.length = 0; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COMMAND, asksForCommands, registerJavaCommandCompletion, typedSince };
