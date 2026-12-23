'use strict';

// The marks IntelliJ IDEA 2026.3 draws beside Java text for inheritance and for a method that calls itself
// (_local/qa-0165-claude/orig-idea/pages-0494/observed.md): which places of a text may carry one, what the Java engine has to be asked
// about them, and the words of the tooltip and of the list of targets. Nothing here asks the engine: inheritance-marks-vscode.js does,
// and desktop/workbench/rocketbrainGutterMarks.ts draws the marks.

const { classesOf, source } = require('./class-members');

// What every class has from Object. A method of such a name may override without any "extends" in front of its class.
const FROM_OBJECT = new Set(['toString', 'equals', 'hashCode', 'clone', 'finalize']);
// A call of one of these may go to Object's method instead of to an overload beside it.
const OF_OBJECT = new Set([...FROM_OBJECT, 'wait', 'notify', 'notifyAll', 'getClass']);
/** More targets than these are not listed in a tooltip. */
const MOST_LISTED = 5;
const KEYS = { up: { text: 'Ctrl+U', command: 'rocketbrain.java.goToSuperMethod' }, down: { text: 'Ctrl+Alt+B', command: 'rocketbrain.java.goToImplementation' } };
const ICONS = { enum: 'symbol-enum', interface: 'symbol-interface', '@interface': 'symbol-interface' };
// A call that may be the method calling itself: "name(", "this.name(", "this.<T>name(" or "Outer.this.name(".
const SELF_CALL = /^(?:(?:([\p{L}_$][\p{L}\p{N}_$]*)\.)?this\.(?:<.*>)?)?([\p{L}_$][\p{L}\p{N}_$]*)$/u;

const firstWhere = (length, holds) => { let low = 0, high = length; while (low < high) { const middle = (low + high) >> 1; if (holds(middle)) high = middle; else low = middle + 1; } return low; };
const lineStarts = text => { const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1); return starts; };
const within = (range, offset) => Boolean(range) && range[0] <= offset && offset <= range[1];
/** Code without its blanks and comments: "List < String >" is "List<String>". */
const bare = text => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|\s+/gu, '');
const typesOf = method => method.parameters.map(item => item.type);
const sameTypes = (a, b) => bare(a.join(',')) === bare(b.join(','));
const wordsOf = node => node.modifiers ?? [];
const isBodiless = method => !method.body && !wordsOf(method).includes('native');
const chip = (text, look = 'chip') => ({ text, look });
const IN = Object.freeze({ text: 'in' });

const bodyLists = new WeakMap();
/** Every body of a class in a text with what stands before it: a type with a name, "new Name() {", or a constant of an enum. */
function bodiesOf(file) {
  if (!bodyLists.has(file)) {
    const named = new Map(classesOf(file).map(own => [own.node.body, own]));
    bodyLists.set(file, file.parts.filter(part => part.type === 'class-body' && (named.has(part) || ['creation', 'constant'].includes(part.parent?.type))).map(body => {
      const own = named.get(body);
      return { body, head: body.parent, own, kind: own ? own.kind : body.parent.type === 'constant' ? 'constant' : 'anonymous' };
    }));
  }
  return bodyLists.get(file);
}

/**
 * What of a text may carry a mark. types and methods: where the name stands; up and down tell which way a mark may point; local: the
 * targets the text itself shows, which are all there are when isLocal. calls: where a method may call itself; isSure when the text
 * alone tells that it does.
 */
function scan(text, file = source(text)) {
  const starts = lineStarts(text), place = offset => { const line = firstWhere(starts.length, index => starts[index] > offset) - 1; return { at: offset, line, character: offset - starts[line] }; };
  const bodies = bodiesOf(file), nameOf = node => text.slice(...node.name), facts = new Map(), types = [], methods = [], calls = [];
  const methodsOf = body => body.members.filter(member => member.type === 'method' && !member.isConstructor && member.name);
  for (const { body, own, kind } of bodies) {
    // The constants of an enum that have a body are its only subclasses, and they stand in the same text.
    const constants = kind === 'enum' ? bodies.filter(other => other.kind === 'constant' && other.head.parent === body) : [];
    const canHaveMore = kind === 'interface' || kind === 'class' && !own.modifiers.includes('final') || constants.length > 0;
    const hasSupers = !own || Boolean(own.head.extends || own.head.implements);
    facts.set(body, { kind, hasSupers });
    if (canHaveMore) types.push({ ...place(own.node.name[0]), name: own.name, isInterface: kind === 'interface', ...kind === 'enum' && { local: constants.map(other => place(other.head.name[0])) } });
    for (const method of methodsOf(body)) {
      const words = wordsOf(method), name = nameOf(method), parameters = typesOf(method), isHidden = words.includes('static') || words.includes('private');
      const isSame = other => nameOf(other) === name && sameTypes(typesOf(other), parameters) && !wordsOf(other).includes('static');
      methods.push({ ...place(method.name[0]), name, parameters, owner: own?.name, ownerAt: own?.node.name[0], isLocal: kind === 'enum', isAbstract: isBodiless(method),
        up: !isHidden && (hasSupers || words.includes('Override') || FROM_OBJECT.has(name)), down: !isHidden && !words.includes('final') && canHaveMore,
        local: constants.flatMap(other => methodsOf(other.body).filter(isSame).map(found => place(found.name[0]))) });
    }
  }
  const takes = (method, count) => method.parameters.at(-1)?.type.endsWith('...') ? count >= method.parameters.length - 1 : count === method.parameters.length;
  for (const call of file.parts) {
    if (call.type !== 'call' || !call.name) continue;
    const match = SELF_CALL.exec(bare(text.slice(...call.name))); if (!match) continue;
    // A lambda and a class inside the method are code of their own: what they call is not the method calling itself.
    let around = call.parent; while (around && !['method', 'lambda', 'class-body'].includes(around.type)) around = around.parent;
    const [, outer, name] = match, count = call.args?.length ?? 0, fact = around?.type === 'method' ? facts.get(around.parent) : undefined;
    if (!fact || around.isConstructor || !around.body || nameOf(around) !== name || !takes(around, count)) continue;
    // "Outer.this.name()" in an inner class calls the method of the outer one.
    if (outer !== undefined && (around.parent.parent.type !== 'type' || nameOf(around.parent.parent) !== outer)) continue;
    const hasOthers = around.parent.members.some(other => other !== around && other.type === 'method' && nameOf(other) === name && takes(other, count));
    calls.push({ ...place(call.name[1] - name.length), method: around.name[0], isSure: !hasOthers && !fact.hasSupers && ['class', 'interface'].includes(fact.kind) && !OF_OBJECT.has(name) });
  }
  return { types, methods, calls };
}

const keyOf = (kind, item) => `${kind}:${item.at}`;
/**
 * The questions about a text, each with the place it is asked at: super and implementation for inheritance, declaration for a call.
 * needs: the question about the class of a method. Nothing overrides a method of a class that nothing extends.
 */
function questions(found) {
  const ask = (kind, item, of) => ({ key: keyOf(kind, item), kind, of, item, line: item.line, character: item.character });
  return [...found.types.filter(type => !type.local).map(type => ask('implementation', type, 'type')),
    ...found.methods.flatMap(method => [...method.up ? [ask('super', method, 'method')] : [],
      ...method.down && !method.isLocal ? [{ ...ask('implementation', method, 'method'), needs: `implementation:${method.ownerAt}` }] : []]),
    ...found.calls.filter(call => !call.isSure).map(call => ask('declaration', call, 'call'))];
}
/**
 * The questions that go to the engine now: those within reach of the lines on screen that have not been asked, the nearest first, and
 * no more than most of them. visible: [first, last] lines; without any the whole text counts as on screen. count(key): the number of
 * targets a question has found, while it is known; a question that needs another waits for its answer.
 */
function plan(found, { visible = [], asked = new Set(), count = () => undefined, reach = Infinity, most = Infinity } = {}) {
  const far = line => visible.length ? Math.min(...visible.map(([first, last]) => line < first ? first - line : line > last ? line - last : 0)) : 0;
  const all = questions(found), byKey = new Map(all.map(item => [item.key, item])), near = new Map();
  const take = (item, distance) => { if (!asked.has(item.key) && distance <= reach && !(near.get(item.key)?.far <= distance)) near.set(item.key, { ...item, far: distance }); };
  for (const item of all) {
    const distance = far(item.line), targets = item.needs === undefined ? undefined : count(item.needs);
    if (item.needs === undefined || targets > 0) take(item, distance);
    // The class of a method on screen is asked about wherever its own name stands.
    else if (targets === undefined && byKey.has(item.needs)) take(byKey.get(item.needs), distance);
  }
  return [...near.values()].sort((a, b) => a.far - b.far || a.item.at - b.item.at).slice(0, most).map(({ far: _far, ...item }) => item);
}

/**
 * How a declaration is known when its text has moved or changed around it: an answer of the engine stays with it until it is asked
 * again. The same name twice in a text (two classes without a name) is told apart by its turn.
 */
function identities(found) {
  const turns = new Map(), turn = name => { const count = turns.get(name) ?? 0; turns.set(name, count + 1); return `${name}#${count}`; }, ids = new Map();
  for (const type of found.types) ids.set(type, turn(`type ${type.name}`));
  for (const method of found.methods) ids.set(method, turn(`method ${method.owner ?? ''}.${method.name}(${bare(method.parameters.join(','))})`));
  const owners = new Map(found.methods.map(method => [method.at, method]));
  for (const call of found.calls) ids.set(call, turn(`call ${ids.get(owners.get(call.method)) ?? ''}`));
  return ids;
}

/**
 * The marks of a text. answer(kind, item) tells what is known: for "super" { isAbstract } of the method above or nothing, for
 * "implementation" the number of targets, for "declaration" whether the call goes to its own method. A line has one mark that points up
 * and one that points down; what inherits comes before a call there.
 */
function marksOf(found, answer) {
  const up = new Map(), down = new Map(), put = (lines, item, kind, of) => { if (!lines.has(item.line)) lines.set(item.line, { line: item.line, kind, of, item }); };
  for (const type of found.types) if ((type.local?.length ?? 0) + (answer('implementation', type) ?? 0) > 0) put(down, type, type.isInterface ? 'implemented' : 'overridden', 'type');
  for (const method of found.methods) {
    const above = method.up ? answer('super', method) : undefined;
    if (above) put(up, method, above.isAbstract && !method.isAbstract ? 'implementing' : 'overriding', 'method');
    if (method.down && method.local.length + (answer('implementation', method) ?? 0) > 0) put(down, method, method.isAbstract ? 'implemented' : 'overridden', 'method');
  }
  for (const call of found.calls) if (call.isSure || answer('declaration', call) === true) put(down, call, 'recursive', 'call');
  return [...up.values(), ...down.values()].sort((a, b) => a.line - b.line || (a.kind === 'implementing' || a.kind === 'overriding' ? -1 : 1));
}

/** The name of a class in the words of the tooltip and of the list: "Inner in Outer", "Anonymous in backup in Tap". */
function nameOf(file, item) {
  const { text } = file;
  if (item.own) { const names = item.own.path.split('.').reverse(); return { segments: names.flatMap((name, index) => index ? [IN, chip(name)] : [chip(name)]), label: names.join(' in ') }; }
  // A class without a name is told by the member it stands in and by the class around that.
  let member = item.head; while (member.parent && member.parent.type !== 'class-body') member = member.parent;
  const around = member.parent && bodiesOf(file).find(other => other.body === member.parent), outer = around ? nameOf(file, around) : undefined, behind = outer ? [IN, ...outer.segments] : [];
  if (item.kind === 'constant') {
    const name = text.slice(...item.head.name);
    return { segments: [chip(name), IN, chip(name, 'constant'), ...behind], label: `Enum constant '${name}' in '${around?.own?.name ?? outer?.label ?? ''}'` };
  }
  const field = member.type === 'field' ? member.names?.findLast(range => range[0] <= item.head.start) ?? member.names?.[0] : undefined;
  const inside = member.type === 'method' && member.name ? chip(`${text.slice(...member.name)}(${typesOf(member).join(', ')})`) : member.type === 'constant' ? chip(text.slice(...member.name), 'constant')
    : field ? chip(text.slice(...field), wordsOf(member).includes('static') ? 'constant' : 'field') : undefined;
  const segments = [chip('Anonymous'), ...inside ? [IN, inside] : [], ...behind];
  return { segments, label: segments.map(part => part.text).join(' ') };
}

/**
 * The class at a place the engine names, or the class around the method there: its name for the tooltip (segments) and for the list
 * (label), its package, and for a method what it takes and whether it has a body.
 */
function targetAt(text, offset, file = source(text)) {
  const bodies = bodiesOf(file), method = file.parts.find(part => part.type === 'method' && part.parent?.type === 'class-body' && within(part.name, offset));
  const smallest = list => list.sort((a, b) => (a.body.end - a.body.start) - (b.body.end - b.body.start))[0];
  const item = method ? bodies.find(other => other.body === method.parent)
    : bodies.find(other => within(other.head.name, offset)) ?? smallest(bodies.filter(other => other.head.start <= offset && offset <= other.body.end));
  if (!item) return undefined;
  return { ...nameOf(file, item), icon: ICONS[item.kind] ?? 'symbol-class', package: file.package || '',
    ...method && { method: { name: text.slice(...method.name), parameters: typesOf(method), isAbstract: isBodiless(method) } } };
}

const textOf = target => target.segments.map(part => part.text).join(' ');
const byName = (a, b) => a.localeCompare(b, 'en');

/**
 * The tooltip of a mark: its lines as pieces of text (look: chip, field, constant, place, or none for plain words) and the key below.
 * of: "type" or "method"; own: the method of an up mark; targets: what targetAt tells of each; count: how many there are in all.
 */
function tooltip({ kind, of, own, targets = [], count = targets.length }) {
  if (kind === 'recursive') return { lines: [[{ text: 'Recursive call' }]] };
  const placed = target => [...target.segments, ...target.package ? [chip(`(${target.package})`, 'place')] : []];
  if (kind === 'implementing' || kind === 'overriding') {
    const [target] = targets, words = kind === 'implementing' ? 'Implements method' : 'Overrides method';
    // The name is told where the method above declares other types: compare(T, T) above compare(String, String).
    const differs = Boolean(target?.method && own && !sameTypes(target.method.parameters, own.parameters));
    return { lines: [target ? [{ text: differs ? words : `${words} in` }, ...differs ? [chip(target.method.name), IN] : [], ...placed(target)] : [{ text: words }]], foot: KEYS.up };
  }
  const isType = of === 'type', head = isType ? kind === 'implemented' ? 'Is implemented by' : 'Is subclassed by' : kind === 'implemented' ? 'Is implemented in' : 'Is overridden in';
  const many = kind === 'implemented' ? 'Has implementations' : isType ? 'Has subclasses' : 'Is overridden in subclasses';
  const list = [...targets].sort((a, b) => byName(textOf(a), textOf(b)));
  return { lines: count > MOST_LISTED || !list.length ? [[{ text: many }]] : list.length === 1 ? [[{ text: head }, ...placed(list[0])]] : [[{ text: head }], ...list.map(placed)], foot: KEYS.down };
}

/** How the list calls what it is about: "Valve" for a type, "Valve.flow(int)" for a method. */
const targetName = own => own.parameters ? `${own.owner ? `${own.owner}.` : ''}${own.name}(${own.parameters.join(', ')})` : own.name;
const listTitle = (own, count) => `Choose Implementation of ${targetName(own)} (${count} found)`;
/** A row of that list. */
const rowOf = target => ({ label: target.label, detail: target.package ? `(${target.package})` : '', icon: target.icon });

module.exports = { KEYS, MOST_LISTED, byName, identities, keyOf, listTitle, marksOf, plan, questions, rowOf, scan, targetAt, targetName, tooltip };
