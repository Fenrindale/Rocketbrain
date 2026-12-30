'use strict';

// Rows that IntelliJ IDEA 2026.3 has in the completion list of Java and the engine does not (docs/desktop-05540-java-chains.md): what stands
// behind the stream() of a collection, an array or an Optional, calls whose argument is known, collectors that end a stream, and the
// parameters of the method around handed on as they are.

const { classesOf, importEdits, source } = require('./class-members');
const { completionPlace } = require('./completion-order');
const { jdtCommand } = require('./jdt-completion-acceptance');
const { receiverAt, typedSource } = require('./postfix-templates');

const CHAINS = 'rocketbrain.java.chains', LONGEST = 512 * 1024, PATIENCE = 2500;
/** The classes of the library don't keep the names of their parameters. */
const MANY = { collect: ['supplier', 'accumulator', 'combiner'], reduce: ['identity', 'accumulator', 'combiner'] };
const ONE = { collect: 'collector', gather: 'gatherer', limit: 'maxSize', max: 'comparator', min: 'comparator', onClose: 'closeHandler', peek: 'action', reduce: 'accumulator', skip: 'n', sorted: 'comparator', toArray: 'generator' };
const takenName = (name, index, count) => count > 1 ? MANY[name]?.[index] : ONE[name] ?? (/^(?:flatMap|map)/u.test(name) ? 'mapper' : /(?:Match|While)$|^filter$/u.test(name) ? 'predicate' : undefined);
/** Calls of a String that are seldom right without their argument: what it is, and the class it needs. */
const FILLED = [['getBytes', 'StandardCharsets.UTF_8', 'java.nio.charset.StandardCharsets', 'byte[]'], ['toLowerCase', 'Locale.ROOT', 'java.util.Locale', 'String'], ['toUpperCase', 'Locale.ROOT', 'java.util.Locale', 'String']];
const ABOVE = { String: ['String', 'CharSequence'], List: ['List', 'SequencedCollection', 'Collection', 'Iterable'], Set: ['Set', 'Collection', 'Iterable'], Collection: ['Collection', 'Iterable'] };

const escaped = value => value.replace(/[\\$}]/gu, sign => `\\${sign}`);
const [bare, within] = [type => type.replace(/<.*$/u, '').replace(/^.*\./u, ''), type => /<.*>$/u.exec(type)?.[0].replace(/\s+/gu, '') ?? ''];
/** Whether a value of one type can be kept in a variable of another, as far as their names say it. */
const fitsType = (wanted, type) => Boolean(wanted) && (ABOVE[bare(type)] ?? [bare(type)]).includes(bare(wanted)) && (!within(wanted) || within(wanted) === within(type)) && /\[\]$/u.test(wanted) === /\[\]$/u.test(type);
/** The type of the variable that a value is written for, when the value begins at a place. */
const wantedAt = (text, start) => /(?:^|[;{}(])\s*(?:final\s+)?([\p{L}_$][\p{L}\p{N}_$.]*(?:<[^;{}()=]*>)?(?:\[\])*)\s+[\p{L}_$][\p{L}\p{N}_$]*\s*=\s*$/u.exec(text.slice(Math.max(0, start - 400), start).replace(/\/\/.*|\/\*[\s\S]*?\*\//gu, ''))?.[1];

/**
 * The rows behind a value, in the order of the list: { name: what is typed for it, label, more: its parameters, type, text, start?, imports,
 * rank or like }. rows: what the compiler says of the value (runtime/java-inspections/Chains.java). rest: what follows the caret on its line.
 * start: the value goes away from there, because the row writes it anew. like: the call among whose rows it stands, before them if isFirst.
 */
function chainedRows(text, place, rows, rest) {
  const found = [], value = rows.find(([what]) => what === 'value')?.[1], isArray = rows.some(([what]) => what === 'array'), wanted = wantedAt(text, place.outer), hasBrackets = /^\s*\(/u.test(rest);
  if (value === 'String') for (const [name, argument, needed, type] of FILLED) found.push({ name, label: `${name}(${argument})`, more: '', type, text: `${name}(${argument})$0`, imports: [needed], like: name, isFirst: true });
  for (const [what, name, type, ...taken] of rows) {
    if (what === 'collector') {
      const isWanted = fitsType(wanted, type), call = `${name}(${name === 'toCollection' ? '$0' : ''})`;
      // Where the value ends the declaration that wants it, the semicolon comes with it.
      found.push({ name: 'collect', label: `collect(Collectors.${name}())`, more: '', type, text: `collect(Collectors.${call})${isWanted && !rest.trim() ? ';' : ''}${call.includes('$0') ? '' : '$0'}`, imports: ['java.util.stream.Collectors'], ...isWanted ? { rank: [1, 0, 'collect'] } : { like: 'collect' } });
    }
    if (what !== 'chain') continue;
    const more = `(${taken.map((one, index) => [one, takenName(name, index, taken.length)].filter(Boolean).join(' ')).join(', ')})`, call = `${isArray ? `Arrays.stream(${escaped(place.text)})` : 'stream()'}.${name}`;
    found.push({ name, label: `stream().${name}`, more, type, text: `${call}${hasBrackets ? '' : taken.length ? '($0)' : '()'}`, ...isArray ? { start: place.inner, imports: ['java.util.Arrays'] } : { imports: [] }, rank: [fitsType(wanted, type) ? 1 : 3, 2, name.toLowerCase()] });
  }
  return found;
}

/** The parameters of the method around a place: [{ name, type }]. */
function parametersAround(text, offset) {
  const methods = classesOf(source(text)).flatMap(item => item.members).filter(item => ['method', 'constructor'].includes(item.kind) && item.start <= offset && offset <= item.stop);
  return methods.sort((a, b) => a.stop - a.start - (b.stop - b.start))[0]?.parameters.map(({ name, type }) => ({ name: text.slice(...name), type })) ?? [];
}
const simple = type => type.replace(/^\s*(?:final\s+|@[\p{L}\p{N}_.$]+(?:\([^)]*\))?\s*)*/u, '').replace(/(?:[\p{L}_$][\p{L}\p{N}_$]*\.)+/gu, '').replace(/\s+/gu, '');
/**
 * What hands the parameters of the method around on, "title, amount, person", when a call at a place takes two or more that all have the name
 * and the type of one of them. signatures: what the engine says the call takes, as VS Code gives it.
 */
function handedOn(own, signatures) {
  for (const { label, parameters = [] } of signatures ?? []) {
    if (parameters.length < 2 || own.length < 2) continue;
    const taken = parameters.map(({ label: one }) => /^([\s\S]+?)\s+([\p{L}_$][\p{L}\p{N}_$]*)$/u.exec((Array.isArray(one) ? label.slice(...one) : one).trim()));
    if (taken.every(one => one && own.some(({ name, type }) => name === one[2] && simple(type) === simple(one[1])))) return taken.map(one => one[2]).join(', ');
  }
  return undefined;
}

/**
 * The rows of a place as items for shapeCompletions: [{ item, rank, like, isFirst }]. Nobody waits long for them: a list without them is
 * better than none, and the next letter asks the engine no more.
 */
async function chainedCompletions(vscode, document, position, token) {
  const text = document.getText(), offset = document.offsetAt(position); if (text.length > LONGEST) return [];
  const where = completionPlace(text, offset), line = text.indexOf('\n', offset), rest = text.slice(offset, line < 0 ? text.length : line).replace(/\r$/u, ''), suffix = /^[\p{L}\p{N}_$]*/u.exec(rest)[0]; if (where.within) return [];
  const kind = vscode.CompletionItemKind, spot = at => document.positionAt(at), range = { inserting: new vscode.Range(spot(where.start), position), replacing: new vscode.Range(spot(where.start), spot(offset + suffix.length)) };
  const patient = asked => { let timer; return Promise.race([Promise.resolve(asked), new Promise(done => { timer = setTimeout(done, PATIENCE); timer.unref?.(); })]).catch(() => undefined).finally(() => clearTimeout(timer)); };
  if (where.kind === 'code') {
    if (!/\(\s*$/u.test(text.slice(Math.max(0, where.start - 80), where.start)) || !/^\s*\)/u.test(rest.slice(suffix.length))) return [];
    const own = parametersAround(text, offset); if (own.length < 2) return [];
    const words = handedOn(own, (await patient(vscode.commands.executeCommand('vscode.executeSignatureHelpProvider', document.uri, spot(where.start))))?.signatures); if (!words) return [];
    const item = Object.assign(new vscode.CompletionItem(words, kind.Variable), { isOwn: true, filterText: words.split(',')[0], insertText: new vscode.SnippetString(escaped(words)), range, command: { title: 'Complete Java symbol', command: jdtCommand, arguments: [null] } });
    return [{ item, name: item.filterText, rank: [2, 0.5, ''] }];
  }
  const place = where.kind === 'member' ? receiverAt(text, offset) : undefined; if (!place || place.behind !== where.start) return [];
  const asked = typedSource(text, place, offset), rows = await patient(vscode.commands.executeCommand(CHAINS, document.uri, asked.text, asked.at)); if (!rows?.length || token?.isCancellationRequested || document.isClosed) return [];
  let file; const imported = names => names.length ? importEdits(file ??= source(text), names.map(name => ({ name, isStatic: false }))).map(edit => new vscode.TextEdit(new vscode.Range(spot(edit.start), spot(edit.end)), edit.text)) : [];
  return chainedRows(text, place, rows, rest.slice(suffix.length)).map(row => {
    const edits = [...imported(row.imports), ...row.start === undefined ? [] : [new vscode.TextEdit(new vscode.Range(spot(row.start), spot(place.behind)), '')]];
    const item = Object.assign(new vscode.CompletionItem({ label: row.label, ...row.more ? { detail: row.more } : {}, description: row.type }, kind.Method), { isOwn: true, filterText: row.name, insertText: new vscode.SnippetString(row.text), range, ...edits.length ? { additionalTextEdits: edits } : {}, command: { title: 'Complete Java symbol', command: jdtCommand, arguments: [null] } });
    return { item, name: row.name, rank: row.rank, like: row.like, isFirst: row.isFirst };
  });
}

module.exports = { CHAINS, chainedCompletions, chainedRows, fitsType, handedOn, parametersAround, wantedAt };
