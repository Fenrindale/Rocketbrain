'use strict';

// Hands the workbench what a Java file holds (structure-members.js): for the Structure window and for the File Structure popup, which
// draw it (desktop/workbench/rocketbrainStructureWindow.ts). The text alone tells the classes and members at once, also while the engine
// is still starting. The engine is asked which classes stand above one and what a lambda is made for; it is never started for that.

const fs = require('node:fs/promises');
const { source } = require('./class-members');
const { inheritedOf, plainType, structureOf } = require('./structure-members');
const { pointAt } = require('./usage-target');

const MODEL = 'rocketbrain.java.structure.model', OPEN = 'rocketbrain.java.structure.open', SHOW = 'rocketbrain.desktop.javaFileStructure';
const MOST_TEXT = 2 * 1024 * 1024, MOST_LAMBDAS = 60, MOST_ABOVE = 60, MOST_KEPT = 300, TIMEOUT = 15000;
// What every class has from Object, in the order of its source. The engine leaves it out.
const OBJECT = { name: 'Object', kind: 'class', isNear: false, generics: [], uri: 'java.lang.Object', rows: [['getClass', [], 'Class<?>', 'final'], ['hashCode', [], 'int'], ['equals', ['Object'], 'boolean'], ['clone', [], 'Object', 'protected'], ['toString', [], 'String'],
  ['notify', [], 'void', 'final'], ['notifyAll', [], 'void', 'final'], ['wait', [], 'void', 'final'], ['wait', ['long'], 'void', 'final'], ['wait', ['long', 'int'], 'void', 'final'], ['finalize', [], 'void', 'protected']]
  .map(([name, parameters, type, word]) => ({ kind: 'method', name, parameters, type, text: `${name}(${parameters.join(', ')}): ${type}`, visibility: word === 'protected' ? word : 'public', isStatic: false, isFinal: word === 'final', isAbstract: false, isOld: name === 'finalize', generics: [] })) };

/** What "void java.util.function.Consumer.accept(Integer arg0)" says of the type of a lambda, and where that type stands. */
function hoverType(hover) {
  const contents = [hover?.contents ?? []].flat().map(item => typeof item === 'string' ? item : item?.value ?? ''), line = contents[0]?.trim() ?? '', found = / - |->/u.test(line) ? null : /^(?:<[^(]*>\s*)?(.+?)\s+((?:[\p{L}\p{N}_$]+\.)+)([\p{L}\p{N}_$]+)\(([^]*)\)(?:\s+throws\s[^]*)?$/u.exec(line);
  if (!found) return undefined;
  const parameters = []; let depth = 0, word = '';
  for (const sign of `${found[4]},`) { if (sign === '<') depth++; else if (sign === '>') depth--; if (sign === ',' && !depth) { const type = word.trim().replace(/\s+[\p{L}\p{N}_$]+$/u, ''); if (type) parameters.push(type); word = ''; } else word += sign; }
  const path = found[2].slice(0, -1), at = contents.join('\n').match(/\((jdt:[^)\s#]+|file:[^)\s#]+)/u)?.[1];
  return { type: found[1], path, name: path.split('.').at(-1), method: found[3], parameters, uri: at };
}
/** "Function" with what its type variables stand for: "Function<Lamp, String>". Its bare name when the method doesn't tell one of them. */
function typeOfLambda(known, row) {
  const variables = row?.generics ?? [], method = row?.rows.find(item => item.kind === 'method' && item.name === known.method && item.parameters.length === known.parameters.length);
  if (!variables.length || !method) return known.name;
  const found = new Map(), take = (formal, actual) => { if (variables.includes(formal) && !found.has(formal)) found.set(formal, actual); };
  method.parameters.forEach((type, index) => take(plainType(type), known.parameters[index])); take(plainType(method.type), known.type);
  return variables.every(name => found.has(name)) ? `${known.name}<${variables.map(name => found.get(name)).join(', ')}>` : known.name;
}
const classesIn = rows => rows.flatMap(row => [...row.rows ? [row, ...classesIn(row.rows)] : [], ...classesIn(row.unnamed ?? [])]);

/** extended: the symbols of a document with those of the classes above it; hover: what the engine says of a place; content: the text of a class file. */
function registerStructureMembers(vscode, { java, extended, hover, content, symbols, output }) {
  const kept = new WeakMap(), library = new Map(); let disposed = false;
  const quiet = (promise, after = TIMEOUT) => { let timer; return Promise.race([Promise.resolve(promise), new Promise((_, no) => { timer = setTimeout(() => no(Error('The Java engine gave no answer in time.')), after); timer.unref?.(); })]).catch(error => { output?.appendLine?.(`Structure: ${error?.message ?? error}`); return undefined; }).finally(() => clearTimeout(timer)); };
  const isReady = () => java.getState?.().state === 'running', openOf = uri => vscode.workspace.textDocuments.find(item => !item.isClosed && item.uri.toString() === uri.toString());
  const usable = document => document && !document.isClosed && document.languageId === 'java';

  /** The classes of a file above, by their paths. Those of a library never change. */
  async function classesAt(uri) {
    const known = library.get(uri); if (known) return known;
    const reading = (async () => {
      const parsed = vscode.Uri.parse(uri), text = openOf(parsed)?.getText() ?? (parsed.scheme === 'file' ? (await fs.readFile(parsed.fsPath, 'utf8')).replace(/^\uFEFF/u, '') : await content(uri)); if (typeof text !== 'string' || text.length > MOST_TEXT) return undefined;
      const file = source(text), rows = structureOf(file); return { package: file.package ?? '', text, rows, classes: classesIn(rows).filter(row => row.path) };
    })().catch(() => undefined);
    // A failed reading is tried again the next time.
    if (/^jdt:/iu.test(uri)) { library.set(uri, reading); void reading.then(found => { if (!found) library.delete(uri); }); if (library.size > MOST_KEPT) library.delete(library.keys().next().value); }
    return reading;
  }
  const classNamed = (found, name) => { const path = found.package && name.startsWith(`${found.package}.`) ? name.slice(found.package.length + 1) : name; return found.classes.find(row => row.path === path) ?? found.classes.find(row => row.name === path.split('.').at(-1)); };

  /** Gives the classes of a file what they have from above: inherited, and over at the methods that stand for another. */
  async function addAbove(document, text, about, rows, { inherited }) {
    const answer = await quiet(extended(document)); if (!Array.isArray(answer)) return false;
    const own = classesIn(rows), uri = document.uri.toString(), places = new Map();
    for (const row of own) for (const at of [row.at, row.from]) { const { line, character } = pointAt(text, at); places.set(`${line}:${character}`, row); }
    const isOwn = value => { try { return vscode.Uri.parse(value).toString() === uri; } catch { return false; } }, work = [];
    const walk = symbols => { for (const symbol of symbols ?? []) {
      if (!symbol || symbol.uri && !isOwn(symbol.uri)) continue;
      const row = [symbol.selectionRange?.start, symbol.range?.start].map(point => point && places.get(`${point.line}:${point.character}`)).find(Boolean);
      if (row && [5, 10, 11, 23].includes(symbol.kind) && !work.some(item => item.row === row)) work.push({ row, children: symbol.children ?? [] });
      walk(symbol.children);
    } };
    walk(answer);
    for (const { row, children } of work) {
      const above = [], seen = new Set();
      for (const child of children) {
        const name = /^\s*-\s*(\S[^]*)$/u.exec(child?.detail ?? '')?.[1]?.trim(); if (!name || !child.uri || [5, 10, 11, 23].includes(child.kind) || seen.has(name) || /\.new\s|\(/u.test(name) || above.length >= MOST_ABOVE) continue;
        seen.add(name); const here = isOwn(child.uri), found = here ? { ...about, text } : await classesAt(child.uri), one = found && classNamed(found, name); if (!one || one === row) continue;
        above.push({ name: one.name, kind: one.kind, isNear: found.package === about.package, generics: one.generics ?? [], rows: one.rows, uri: child.uri, placeOf: at => { const { line, character } = pointAt(found.text, at); return [line, character]; } });
      }
      const chain = above.findLastIndex(one => one.kind !== 'interface' && one.kind !== 'annotation') + 1;
      if (row.kind !== 'interface' && row.kind !== 'annotation') above.splice(chain, 0, OBJECT);
      const found = inheritedOf(row.rows, above); for (const [method, over] of found.over) method.over = over; if (inherited) row.inherited = found.inherited;
    }
    return true;
  }
  /** Asks the engine for the types of the lambdas that the code around them doesn't tell. */
  async function addLambdas(document, text, rows) {
    const list = [], walk = items => { for (const row of items) { if (row.kind === 'lambda' && !row.type && Number.isSafeInteger(row.arrow)) list.push(row); walk(row.unnamed ?? []); walk(row.rows ?? []); } }; walk(rows);
    await Promise.all(list.slice(0, MOST_LAMBDAS).map(async row => {
      const known = hoverType(await quiet(hover(document, pointAt(text, row.arrow)))); if (!known) return;
      const found = known.uri && await classesAt(known.uri); row.type = typeOfLambda(known, found ? classNamed(found, known.path) : undefined);
    }));
  }

  /** What a document holds. isWhole: false while the engine could not say what stands above its classes. */
  async function model(value, options = {}) {
    const uri = vscode.Uri.parse(String(value)), document = openOf(uri); if (!usable(document) || disposed) return undefined;
    const { version } = document, text = document.getText(); if (text.length > MOST_TEXT) return { version, rows: [], isWhole: true };
    const wanted = { inherited: options?.inherited === true, lambdas: options?.lambdas === true }, ready = options?.quick !== true && isReady(), key = JSON.stringify([wanted, ready]), old = kept.get(document);
    if (old?.version === version && old.key === key && old.isWhole && Date.now() - old.at < 2000) return old.answer;
    const file = source(text), rows = structureOf(file), about = { package: file.package ?? '', classes: classesIn(rows).filter(row => row.path) };
    const isWhole = ready && await addAbove(document, text, about, rows, wanted).catch(error => { output?.appendLine?.(`Structure: ${error.message}`); return false; });
    if (ready && wanted.lambdas) await addLambdas(document, text, rows);
    if (disposed || document.isClosed || document.version !== version) return undefined;
    const place = at => { const { line, character } = pointAt(text, at); return [line, character]; };
    const shown = ({ at, from, to, parameters, generics, path, arrow, rows: below, unnamed, inherited, place: there, ...row }) => ({ ...row, ...row.isInherited ? there && { at: there } : { at: place(at), from: place(from), to: place(to) },
      ...parameters && { parameters }, ...below && { rows: below.map(shown) }, ...unnamed && { unnamed: unnamed.map(shown) }, ...inherited && { inherited: inherited.map(shown) } });
    const answer = { version, rows: rows.map(shown), isWhole, hasEngine: ready }; kept.set(document, { version, key, answer, isWhole, at: Date.now() }); return answer;
  }
  /** Goes to a member of a class above: its file, or the text of its class file. */
  async function open(value, at, options = {}) {
    let uri = String(value);
    if (uri === OBJECT.uri) {
      const found = (await quiet(symbols(uri)) ?? []).find(item => item?.name === 'Object' && item.containerName === 'java.lang'); if (!found?.location?.uri) return void vscode.window.showInformationMessage('The source of java.lang.Object is not at hand.');
      uri = found.location.uri; const name = options?.name, text = await content(uri).catch(() => undefined), row = text && classesIn(structureOf(source(text))).find(item => item.path === 'Object')?.rows.find(item => item.text === name || item.name === String(name).split('(')[0]); if (row) { const { line, character } = pointAt(text, row.at); at = [line, character]; }
    }
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(uri)), point = new vscode.Position(at?.[0] ?? 0, at?.[1] ?? 0);
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(point, point), preview: true, preserveFocus: options?.focus === false }); return undefined;
  }
  /** Ctrl+F12 in a Java file: the window asks for the members and goes to the chosen one itself. */
  const popup = () => { const document = vscode.window.activeTextEditor?.document; return usable(document) ? Promise.resolve(vscode.commands.executeCommand(SHOW, document.uri.toString())).then(isShown => isShown !== undefined) : Promise.resolve(false); };

  const commands = [vscode.commands.registerCommand(MODEL, model), vscode.commands.registerCommand(OPEN, open)];
  return { model, open, popup, dispose() { disposed = true; library.clear(); for (const command of commands) command.dispose(); } };
}

module.exports = { hoverType, registerStructureMembers, typeOfLambda };
