'use strict';

// The Java templates of Editor | General | Postfix Completion as IntelliJ IDEA 2026.3 offers them behind an expression and a dot
// (docs/desktop-04880-java-completion.md): which ones fit the type of the expression, and what each one writes. `$0` is the caret.

const { lexJava } = require('../spring/java');
const { componentOf, namesFor } = require('../live-templates/functions');
const { importEdits, source } = require('./class-members');
const { VALUES, namesTaken } = require('./command-completion');
const { typedSince } = require('./command-completion-vscode');
const { valueNames } = require('./introduce');
const { caughtName } = require('./taken-names');

const LONGEST = 512 * 1024, TYPES = 'rocketbrain.java.expressionTypes', EXPAND = 'rocketbrain.java.postfix.expand';
const PRIMITIVES = new Set(['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short']), WHOLE = new Set(['byte', 'char', 'int', 'long', 'short', 'Byte', 'Character', 'Integer', 'Long', 'Short']);
const STRUCTURAL = new Set(('abstract assert break case catch class continue default do else enum extends final finally for if implements '
  + 'import instanceof interface native new package private protected public record return sealed static super switch synchronized throw '
  + 'throws try void while yield').split(' '));
/** key: what the list shows behind it. */
const EXAMPLES = {
  arg: 'functionCall(expr)', assert: 'assert expr', cast: '((SomeType) expr)', castvar: 'T name = (T)expr', else: 'if (!expr)', field: 'myField = expr', for: 'for (T item : expr)', fori: 'for (int i = 0; i < expr.length; i++)', format: 'String.format(expr)',
  forr: 'for (int i = expr.length-1; i >= 0; i--)', if: 'if (expr)', inst: 'expr instanceof Type ? ((Type) expr). : null', instanceof: 'expr instanceof Type ? ((Type) expr). : null', iter: 'for (T item : expr)', lambda: '() -> expr', nn: 'if (expr != null)',
  not: '!expr', notnull: 'if (expr != null)', null: 'if (expr == null)', opt: 'Optional.ofNullable(expr)', par: '(expr)', reqnonnull: 'Objects.requireNonNull(expr)', return: 'return expr', serr: 'System.err.println(expr)', souf: 'System.out.printf("", expr)',
  sout: 'System.out.println(expr)', soutv: 'System.out.println(expr)', stream: 'Arrays.stream(expr)', switch: 'switch(expr)', synchronized: 'synchronized (expr)', throw: 'throw expr', toList: 'new ArrayList<>(exp)', toSet: 'new HashSet<>(exp)',
  try: 'try { exp } catch(Exception e)', var: 'T name = expr', while: 'while (expr) {}'
};

const matchingOpen = (tokens, at) => { for (let depth = 0; at >= 0; at--) { const { text } = tokens[at]; if (text === ')' || text === ']' || text === '}') depth++; else if ((text === '(' || text === '[' || text === '{') && !--depth) return at; } return -1; };
const isName = token => token?.kind === 'id' && !STRUCTURAL.has(token.text);

/**
 * The first token of the smallest expression that ends with the token at a place: a name, a call, a chain of them, new with its class, or
 * the class of a type, which ends in a keyword: String.class.
 */
function atomStart(tokens, at, depth = 0) {
  const token = tokens[at]; if (!token || depth > 40) return -1;
  let start = at;
  if (token.text === ')' || token.text === ']') {
    const open = matchingOpen(tokens, at); if (open < 0) return -1; const before = tokens[open - 1]; start = isName(before) || before && [')', ']'].includes(before.text) && token.text === ']' ? atomStart(tokens, open - 1, depth + 1) : before?.text === '>' && token.text === ')' ? genericStart(tokens, open - 1) : token.text === ')' ? open : -1;
  } else if (!isName(token) && !(token.text === 'class' && tokens[at - 1]?.text === '.' && !depth) && !['string', 'char', 'number', 'text-block'].includes(token.kind) && !(token.value !== undefined && token.kind !== 'symbol' && token.kind !== 'id')) return -1;
  if (start > 1 && tokens[start - 1].text === '.') start = atomStart(tokens, start - 2, depth + 1);
  return start > 0 && tokens[start - 1].text === 'new' ? start - 1 : start;
}
/** The name before the type arguments that end at a place: ArrayList of new ArrayList<String>(). */
function genericStart(tokens, at) { let depth = 0; for (; at >= 0; at--) { if (tokens[at].text === '>') depth++; else if (tokens[at].text === '<' && !--depth) return isName(tokens[at - 1]) ? at - 1 : -1; } return -1; }

/** Whether the colon at a place of the tokens belongs to a label or a case, so that a statement begins behind it. */
function beginsStatement(tokens, at) {
  // A colon between two values has a question mark before it.
  const front = tokens[at - 2]?.text; if (isName(tokens[at - 1]) && ([undefined, ';', '{', '}', 'else', 'do'].includes(front) || front === ':' && beginsStatement(tokens, at - 2))) return true;
  for (let index = at - 1; index >= 0 && ![';', '{', '}', ':', '?'].includes(tokens[index].text); index--) if (['case', 'default'].includes(tokens[index].text)) return true; return false;
}

/**
 * What stands before a caret behind a dot: { prefix, dot, behind, inner, outer, isStatement }, or nothing where no expression ends. Two
 * dots count as one when `most` says so: they ask for commands. `behind` is where the letters begin.
 */
function receiverAt(text, offset, most = 1) {
  const prefix = /[A-Za-z]*$/u.exec(text.slice(0, offset))[0], behind = offset - prefix.length; let dot = behind - 1; while (behind - dot < most && text[dot - 1] === '.') dot--;
  if (text[dot] !== '.' || /[\p{L}\p{N}_$]/u.test(text[offset] ?? '') || /[\s.]/u.test(text[dot - 1] ?? ' ')) return undefined;
  const { tokens, issues } = lexJava(text.slice(0, dot)); if (issues.length || !tokens.length || tokens.at(-1).end !== dot) return undefined;
  // An increment behind its variable ends a value as well: size++. The lexer reads its two signs one by one.
  const last = tokens.length - 1, isStep = last > 1 && ['+', '-'].includes(tokens[last].text) && tokens[last - 1].text === tokens[last].text && tokens[last - 1].end === tokens[last].start, first = atomStart(tokens, isStep ? last - 2 : last); if (first < 0) return undefined;
  let from = first; for (; from > 0; from--) {
    const { text: sign } = tokens[from - 1]; if (sign === ')' || sign === ']') { const open = matchingOpen(tokens, from - 1); if (open < 0 || ['if', 'while', 'for', 'switch', 'synchronized', 'catch'].includes(tokens[open - 1]?.text)) break; from = open + 1; continue; }
    // The signs of the lexer stand alone: >= is two of them, and so is an arrow.
    const touches = tokens[from - 2]?.end === tokens[from - 1].start ? tokens[from - 2].text : undefined; if (sign === '=' && ['<', '>', '=', '!'].includes(touches)) { from--; continue; }
    if ([';', '{', '}', '(', '[', ',', '?', ':', '=', 'return', 'throw', 'else', 'do', 'case', 'assert', 'yield', '@'].includes(sign) || sign === '>' && touches === '-') break;
  }
  const before = tokens[from - 1]?.text, isStatement = before === undefined || [';', '{', '}', ')', 'else', 'do', '>'].includes(before) || before === ':' && beginsStatement(tokens, from - 1);
  return { prefix, dot, behind, inner: tokens[first].start, outer: tokens[from].start, isStatement, text: text.slice(tokens[first].start, dot) };
}

/** The source in which the types are looked for: without the dots and what follows it, and a statement as a value that is kept. */
function typedSource(text, { dot, outer, isStatement }, offset) {
  const lead = isStatement ? 'var rocketbrain$ = ' : '', after = text.slice(offset), end = isStatement && !/^\s*;/u.test(after) ? ';' : '';
  return { text: `${text.slice(0, outer)}${lead}${text.slice(outer, dot)}${end}${after}`, at: dot + lead.length, shift: lead.length };
}

/** The type of a value that is written out, which the compiler is not asked for. */
const literalType = value => /^"/u.test(value) && /"$/u.test(value) ? 'String' : /^'(?:[^'\\]|\\.+)'$/u.test(value) ? 'char' : /^\d+$/u.test(value) ? 'int' : /^\d+[lL]$/u.test(value) ? 'long' : /^(?:true|false)$/u.test(value) ? 'boolean' : undefined;
const escaped = value => value.replace(/[\\$}]/gu, sign => `\\${sign}`);
/** What try writes around code. Behind an arrow only one statement may stand: there the try gets braces around it. */
function guarded(code, caught, isArrow) { const made = `try {\n\t${escaped(code)}$0\n} catch (Exception ${caught}) {\n\tthrow new RuntimeException(${caught});\n}`; return isArrow ? `{\n${made.replace(/^/gmu, '\t')}\n}` : made; }
/** A sign that calculates with the value before it. A comment may stand between them, and the slash of a comment is no such sign. */
const CALCULATED = /^(?:[ \t]|\/\*(?:[^*]|\*(?!\/))*\*\/)*(?:[-+*%<>=&|^?]|\/(?![\/*])|instanceof\b)/u;
/** What may follow a statement on its line: its semicolon, then comments, of which one in stars is closed there. */
const ENDS_LINE = /^[ \t]*;?(?:[ \t]|\/\*(?:[^*]|\*(?!\/))*\*\/)*(?:\/\/.*)?\r?$/u;
/** A name right behind a value on its line. No value stands there: it is the type of that name. A word of the language can go on behind a value. */
const NAMED = new RegExp(`^[ \\t]+(?!(?:${[...STRUCTURAL].join('|')}|when)(?![\\p{L}\\p{N}_$]))[\\p{L}_$]`, 'u');
/** Whether a key begins with the letters that are typed. Capitals count no more than they do when the list filters its rows. */
const fits = (key, typed) => key.toLowerCase().startsWith(typed.toLowerCase());
const FLIPPED = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' };
/** The opposite of a condition: a comparison is turned round, one ! goes away. */
function opposite(value) {
  const comparison = /^([^<>=!&|?]+?)\s*(==|!=|<=|>=|<|>)\s*([^<>=!&|?]+)$/u.exec(value); if (comparison) return `${comparison[1]} ${FLIPPED[comparison[2]]} ${comparison[3]}`;
  if (/^!(?:[\p{L}\p{N}_$.]+(?:\([^()]*\))?|\(.*\))$/u.test(value)) return value.slice(1);
  return /^[\p{L}\p{N}_$.]+(?:\([^()]*\))?(?:\.[\p{L}\p{N}_$]+(?:\([^()]*\))?)*$|^\(.*\)$|^\S+$/u.test(value) ? `!${value}` : `!(${value})`;
}

/**
 * The templates at a place. `types` are the expressions that end there, the smallest first: [{ start, end, type }]; without them only
 * what fits any type is offered. isCommand: they stand among the commands, where a primitive value has them without a letter as well.
 * From the first letter on they are the same in both. from: where the value begins when it is more than the receiver says, as the test
 * with instanceof is that ends in the variable it declares. isTyped: letters come behind the place, though the text does not have them.
 * arrow: what the value stands behind when it is all behind an arrow, as command completion tells it.
 * Each is { key, example, body, start, end, imports }.
 */
function postfixTemplates(text, offset, { types, off = [], isCommand = false, from, isTyped = false, arrow } = {}) {
  const place = receiverAt(text, offset, isCommand ? 2 : 1); if (!place) return [];
  // The statement ends its line though a comment follows it, one to the end of the line or one in stars that is closed there.
  const { prefix, dot, isStatement } = place, inner = from ?? place.inner, outer = from ?? place.outer, lineEnd = text.indexOf('\n', offset), tail = text.slice(offset, lineEnd < 0 ? text.length : lineEnd), semicolon = /^[ \t]*;/u.exec(tail)?.[0].length ?? 0, isLast = isStatement && ENDS_LINE.test(tail);
  const typeAt = start => types?.find(item => item.start === start && item.end === dot)?.type, innerType = typeAt(inner) ?? literalType(text.slice(inner, dot)); if (types && innerType === undefined) return [];
  const type = innerType ?? '', plain = type.replace(/<.*>/u, '').replace(/^.*\./u, ''), isUnknown = !type, isPrimitive = PRIMITIVES.has(type), isArray = /\[\]$/u.test(type), found = [], disabled = new Set(off); if (type === 'void' || isPrimitive && !prefix && !isTyped && !isCommand) return [];
  const small = text.slice(inner, dot), whole = typeAt(outer) && typeAt(outer) !== 'void' ? outer : inner, large = text.slice(whole, dot), value = escaped(small), all = escaped(large), largeType = typeAt(whole) ?? type; if (/[\r\n]/u.test(large)) return [];
  const condition = types?.find(item => item.end === dot && item.start >= outer && /^(?:java\.lang\.)?[Bb]oolean$/u.test(item.type)), test = condition ? text.slice(condition.start, dot) : isUnknown ? small : undefined, testStart = condition?.start ?? inner;
  // A statement takes the semicolon behind it along; an expression leaves everything there.
  const add = (key, body, start, { imports = [], isWhole = false, example = EXAMPLES[key] } = {}) => { if (EXAMPLES[key] && !disabled.has(key) && fits(key, prefix)) found.push({ key, example, body, start, end: offset + (isWhole ? semicolon : 0), imports }); };
  const statement = (key, body, start = whole, more = {}) => { if (isLast) add(key, body, start, { ...more, isWhole: true }); }, block = head => `${head} {\n\t$0\n}`;
  let taken; const isListed = !isUnknown && !isArray && /(?:List|Set|Collection|Queue|Deque|Vector|Stack)$/u.test(plain), isRow = isArray || !isUnknown && (isListed || ['Iterable', 'Path'].includes(plain)), names = () => taken ??= namesTaken(text.slice(0, dot) + text.slice(offset), inner), free = name => { let word = name; for (let count = 1; names().has(word); count++) word = `${name}${count}`; return word; };
  add('arg', `$1(${value})$0`, inner); add('opt', `Optional.ofNullable(${value})$0`, inner, { imports: ['java.util.Optional'] });
  if (!isPrimitive) {
    if (plain === 'String' || isUnknown) add('format', `String.format(${value}, $1)$0`, inner);
    add('reqnonnull', `Objects.requireNonNull(${value})$0`, inner, { imports: ['java.util.Objects'] });
    for (const key of ['nn', 'notnull']) statement(key, block(`if (${all} != null)`)); statement('null', block(`if (${all} == null)`)); statement('synchronized', block(`synchronized (${all})`));
    if (!/^"/u.test(small)) for (const key of ['inst', 'instanceof']) statement(key, `${all} instanceof $1 ? (($1) ${all})$0 : null;`);
    if (/(?:Exception|Error|Throwable)$/u.test(plain)) statement('throw', `throw ${all};$0`);
  }
  // A number can be kept under another type as well as an object can. A test is cast as a whole, in brackets of its own.
  statement('castvar', `$1 $2 = ($1) ${all};$0`); add('cast', `(($1) ${from === undefined ? value : `(${value})`})$0`, inner); add('par', `(${value})$0`, inner); statement('lambda', `() -> ${all}$0`);
  if (test !== undefined) { const no = escaped(opposite(test)), yes = escaped(test); statement('if', block(`if (${yes})`), testStart); statement('else', block(`if (${no})`), testStart); statement('while', block(`while (${yes})`), testStart); statement('assert', `assert ${yes};$0`, testStart); add('not', `${no}$0`, testStart); }
  if (isRow && isLast) { const element = componentOf(type) ?? 'Object', name = free(namesFor(element, small, 'part')[0] ?? 'item'); for (const key of ['for', 'iter']) statement(key, block(`for (${escaped(element)} \${1:${name}} : ${all})`)); }
  if (isLast && (isArray || isListed || WHOLE.has(type))) { const count = WHOLE.has(type) ? all : `${all}${isArray ? '.length' : '.size()'}`, letter = free('i'); statement('fori', block(`for (int \${1:${letter}} = 0; \${1:${letter}} < ${count}; \${1:${letter}}++)`)); statement('forr', block(WHOLE.has(type) ? `for (int \${1:${letter}} = ${count}; \${1:${letter}} > 0; \${1:${letter}}--)` : `for (int \${1:${letter}} = ${count} - 1; \${1:${letter}} >= 0; \${1:${letter}}--)`)); }
  if (isArray) add('stream', `Arrays.stream(${value})$0`, inner, { imports: ['java.util.Arrays'] });
  if (isArray) { add('toList', `Arrays.asList(${value})$0`, inner, { imports: ['java.util.Arrays'], example: 'Arrays.asList(exp)' }); add('toList', `List.of(${value})$0`, inner, { imports: ['java.util.List'], example: 'List.of(exp)' }); }
  if (isListed) { add('toList', `new ArrayList<>(${value})$0`, inner, { imports: ['java.util.ArrayList'] }); add('toSet', `new HashSet<>(${value})$0`, inner, { imports: ['java.util.HashSet'] }); }
  // A value that is calculated with has no switch.
  if (plain === 'String' || WHOLE.has(type)) { if (isLast) statement('switch', block(`switch (${all})`)); else if (!CALCULATED.test(tail)) add('switch', block(`switch (${value})`), inner); }
  statement('return', `return ${all};$0`); statement('serr', `System.err.println(${all});$0`); statement('sout', `System.out.println(${all});$0`); statement('souf', `System.out.printf("$1", ${all});$0`); statement('soutv', `System.out.println("${escaped(large.replace(/["\\]/gu, sign => `\\${sign}`))} = " + ${all});$0`);
  // The original has this one where the statement ends, and not in front of its semicolon. A switch that needs the value has no place for it.
  if (!isPrimitive && !semicolon && isLast && arrow !== 'value' && fits('try', prefix)) statement('try', guarded(large, caughtName(names()), arrow));
  if (isLast) { const shown = largeType && !/[?&]|capture|^null$/u.test(largeType) ? largeType : 'var', name = free(valueNames(large, largeType)[0] ?? 'value'); statement('var', `${escaped(shown)} \${1:${name}} = ${all};$0`); }
  return found.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** commands: what registerJavaCommandCompletion answers; the templates stand behind its commands then, and behind two dots too. */
function registerJavaPostfixTemplates(vscode, { commands } = {}) {
  /**
   * The types of the expressions that end at a receiver, as the engine tells them: { types, typed }, with no list where it has no answer.
   * Behind a name and a closing bracket the engine looks at the sign before the place by itself. Behind size++ and "text" it has to be asked there.
   * typed: the letters that came in the meantime. Nothing when the text went another way. source, at: the text and the caret the receiver
   * was found in.
   */
  async function typesFor(document, token, text, offset, place, source = text, at = offset) {
    const { version } = document, asked = typedSource(source, place, at), found = await Promise.resolve(vscode.commands.executeCommand(TYPES, document.uri, asked.text, asked.at - Number(/[-+"']/u.test(asked.text[asked.at - 1])))).catch(() => undefined);
    // Letters typed in the meantime go on with the key: the editor waits for this answer and filters it with them.
    const typed = document.version === version ? '' : typedSince(text, offset, document.getText()); if (token?.isCancellationRequested || document.isClosed || typed === undefined || /[^A-Za-z]/u.test(typed)) return undefined;
    return { typed, types: Array.isArray(found) ? found.filter(item => item.end === asked.at && item.start >= place.outer + asked.shift).map(item => ({ ...item, start: item.start - asked.shift, end: place.dot })) : undefined };
  }
  let leave;
  /**
   * The letters that come next at a place of a text, or nothing when something else happens first: another sign or change, the caret
   * somewhere else, a request that is taken back, or the next place that is waited at.
   */
  function lettersNext(document, text, offset, token) {
    leave?.(); const editor = vscode.window.activeTextEditor;
    return new Promise(resolve => {
      const listeners = [], end = letters => { if (leave === stop) leave = undefined; for (const item of listeners) item?.dispose(); resolve(letters); }, stop = () => end(); leave = stop;
      listeners.push(
        vscode.workspace.onDidChangeTextDocument(event => { const typed = event.document === document ? typedSince(text, offset, document.getText()) : ''; if (typed !== '') end(typed && !/[^A-Za-z]/u.test(typed) ? typed : undefined); }),
        vscode.window.onDidChangeTextEditorSelection(({ textEditor, selections }) => { if (textEditor === editor && textEditor.document === document && (selections.length !== 1 || !selections[0].isEmpty || document.offsetAt(selections[0].active) !== offset)) stop(); }),
        token?.onCancellationRequested(stop));
    });
  }
  /** Has the editor open the list anew, as one that comes by itself. It takes no such request while a list is open. */
  async function openAnew(document) { if (vscode.window.activeTextEditor?.document !== document) return; await vscode.commands.executeCommand('hideSuggestWidget'); await vscode.commands.executeCommand('editor.action.triggerSuggest', { auto: true }); }
  /** The templates at a caret, with the imports they need as edits. context: how the editor asks for a list, when it does. */
  async function templatesAt(document, position, token, isCommand = false, context) {
    const settings = vscode.workspace.getConfiguration('rocketbrain.java', document.uri); if (!settings.get('postfixCompletion', true)) return [];
    const text = document.getText(), offset = document.offsetAt(position); if (text.length > LONGEST) return [];
    const place = receiverAt(text, offset, isCommand ? 2 : 1); if (!place) return isCommand ? aroundStatement(document, text, offset, settings, token) : [];
    // The variable that ends a test with instanceof stands for the test, as it does for the commands.
    const session = commands?.sessionAt(document, offset, text), from = session?.place?.as === 'test' ? session.place.value.start : undefined; if (from !== undefined) place.inner = place.outer = from;
    // A name that is being declared is no value, whatever type the engine knows for the word. Among the commands the object a method is
    // called on, which its head names like one, has no template either.
    const { kind, isType, arrow } = session?.place ?? {}; if (isCommand && kind === 'receiver' || kind === 'declared' && from === undefined) return [];
    // Neither is the type in front of such a name, a word of the language or the name of a method. The engine, asked for a value, has a type for them.
    if (isType || ['typeEnd', 'keyword', 'methodName'].includes(kind) || NAMED.test(text.slice(offset))) return [];
    const answer = await typesFor(document, token, text, offset, place); if (!answer) return []; const { types, typed } = answer, type = types?.find(item => item.end === place.dot && item.start === place.inner)?.type ?? literalType(text.slice(place.inner, place.dot));
    const isBare = PRIMITIVES.has(type) && !isCommand && !place.prefix && !typed; if (isBare && !context) return [];
    let file; const edited = made => made.imports.length ? importEdits(file ??= source(text), made.imports.map(name => ({ name, isStatic: false }))).map(edit => new vscode.TextEdit(new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.text)) : [];
    const off = settings.get('postfixDisabled', []) || [], list = postfixTemplates(text, offset, { types, off, isCommand, from, isTyped: isBare || Boolean(typed), arrow }).filter(made => document.positionAt(made.start).line === position.line).map(made => ({ made, place, imports: edited(made) }));
    // A field comes from Introduce Field, and the variable of a part of a statement from Introduce Variable.
    const introduced = commands && type !== 'void' ? [['field', 'field'], ...list.some(({ made }) => made.key === 'var') ? [] : [['var', 'variable']]].filter(([key]) => !off.includes(key) && fits(key, place.prefix)) : [];
    // The test with instanceof is kept like any other value, though the variable it declares is known only where the test stands.
    if (session?.place && (VALUES.has(session.place.kind) || from !== undefined) && session.place.isCode && !session.place.isChanged) for (const [key, row] of introduced) list.push({ made: { key, example: EXAMPLES[key], body: '', start: place.dot, end: offset, run: commands.requestOf(session, row) }, place, imports: [] });
    list.sort((a, b) => a.made.key < b.made.key ? -1 : a.made.key > b.made.key ? 1 : 0); if (!isBare || !list.length) return list;
    // A primitive value alone shows nothing before a letter. But the editor asks nobody at a letter while an answer is open, and drops a
    // list that begins empty. So the answer to the dot waits for the letter: the editor filters it then, as behind any other value.
    if (context.triggerCharacter === '.' && !commands?.isOn()) return await lettersNext(document, text, offset, token) ? list : [];
    // Behind the commands and after Ctrl+Space the others can't wait for that. There the list is made anew at the letter.
    void lettersNext(document, text, offset).then(letters => letters && list.some(({ made }) => fits(made.key, letters)) ? openAnew(document) : undefined).catch(() => {}); return [];
  }
  /**
   * The templates for a whole statement, behind its semicolon: try around one behind which the code goes on, a call, an assignment or a
   * declaration, and none around one that leaves. Behind the one statement of an if, a loop or a label that one is meant. A call that gives
   * an object has the two with instanceof as well, which do the same as in front of the semicolon and are found as if the dots stood there.
   */
  async function aroundStatement(document, text, offset, settings, token) {
    const session = commands.sessionAt(document, offset), { kind, arrow } = session?.place ?? {}, { start, end, type } = session?.place?.inner ?? session?.place ?? {}, isRule = kind === 'rule', code = (kind === 'statement' || isRule && arrow !== 'value') && ['expression', 'declaration'].includes(type) ? text.slice(start, end) : '';
    const prefix = /[A-Za-z]*$/u.exec(text.slice(0, offset))[0], behind = offset - prefix.length, off = settings.get('postfixDisabled', []) || [], list = []; if (!code || /[\r\n]/u.test(code) || text[behind - 1] !== '.') return list;
    if (type === 'expression' && !isRule && ['inst', 'instanceof'].some(key => fits(key, prefix) && !off.includes(key))) {
      const moved = `${text.slice(0, end - 1)}${text.slice(end, offset)};${text.slice(offset)}`, place = receiverAt(moved, offset - 1, 2), answer = place?.isStatement && place.outer === start ? await typesFor(document, token, text, offset, place, moved, offset - 1) : {}; if (!answer) return list;
      if (answer.types) for (const made of postfixTemplates(moved, offset - 1, { types: answer.types, off, isCommand: true })) if (made.key === 'inst' || made.key === 'instanceof') list.push({ made, place: { behind }, imports: [] });
    }
    if (fits('try', prefix) && !off.includes('try')) list.push({ made: { key: 'try', example: EXAMPLES.try, body: guarded(code, caughtName(namesTaken(session.text, start)), isRule), start, end: offset }, place: { behind }, imports: [] });
    return list;
  }
  async function provide(document, position, token, context) {
    const isCommand = Boolean(commands?.isOn()) && vscode.workspace.getConfiguration('rocketbrain.java', document.uri).get('postfixAsCommands', true);
    return (await templatesAt(document, position, token, isCommand, context)).map(({ made, place, imports }, index) => {
      const item = new vscode.CompletionItem({ label: made.key, detail: `  ${made.example}` }, vscode.CompletionItemKind.Snippet); item.insertText = new vscode.SnippetString(made.body); item.range = new vscode.Range(document.positionAt(place.behind), document.positionAt(made.end)); item.filterText = made.key; item.sortText = isCommand ? `~~postfix:${String(index).padStart(4, '0')}` : `~${String(index).padStart(3, '0')}`; if (made.run) item.command = made.run;
      // The expression goes away with an edit of its own: the editor puts an item first whose range begins before the letters that are typed.
      item.additionalTextEdits = [...imports, new vscode.TextEdit(new vscode.Range(document.positionAt(made.start), document.positionAt(place.behind)), '')];
      return item;
    });
  }
  const provider = vscode.languages.registerCompletionItemProvider({ language: 'java', scheme: 'file' }, { async provideCompletionItems(document, position, token, context) { try { return await provide(document, position, token, context); } catch { return []; } } }, '.');
  /** Tab behind a whole key writes its template without the list. Says whether it did. */
  async function expand() {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (document?.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty) return false;
    const { active } = editor.selection, { version } = document, found = (await templatesAt(document, active)).find(({ made, place }) => made.key === place.prefix); if (!found || document.version !== version || !editor.selection.active.isEqual(active)) return false;
    const { made, imports } = found, range = new vscode.Range(document.positionAt(made.start), document.positionAt(made.end)); if (!await editor.insertSnippet(new vscode.SnippetString(made.body), range)) return false;
    if (imports.length) await editor.edit(builder => { for (const edit of imports) builder.replace(edit.range, edit.newText); }, { undoStopBefore: false, undoStopAfter: false });
    // A template that is a command begins on the code that is left, as it does from the list.
    if (made.run) await Promise.resolve(vscode.commands.executeCommand(made.run.command, ...made.run.arguments)).catch(() => {}); return true;
  }
  const command = vscode.commands.registerCommand?.(EXPAND, () => expand().catch(() => false));
  return { provide, expand, dispose() { leave?.(); provider.dispose(); command?.dispose(); } };
}

module.exports = { EXAMPLES, opposite, postfixTemplates, receiverAt, registerJavaPostfixTemplates, typedSource };
