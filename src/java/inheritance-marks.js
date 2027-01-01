'use strict';

// The marks IntelliJ IDEA 2026.3 draws beside Java text for inheritance and for a method that calls itself
// (_local/qa-0165-claude/orig-idea/pages-0494/observed.md): which places of a text may carry one, what the Java engine has to be asked
// about them, and the words of the tooltip and of the list of targets. Nothing here asks the engine: inheritance-marks-vscode.js does,
// and desktop/workbench/rocketbrainGutterMarks.ts draws the marks.

const { classesOf, source } = require('./class-members');
const { filledBy, isHidden, methodsOf, overriddenIn, signatureOf } = require('./method-overriding');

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
/** The words and signs that begin between two places, without the blanks and comments among them. */
const tokensIn = ({ tokens }, from, to) => { const at = offset => firstWhere(tokens.length, index => tokens[index].start >= offset); return tokens.slice(at(from), at(to)); };
const isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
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

/** The member a call stands in, outside of the classes within a method: the variables of that member may decide which method is called. */
function memberAround(part) {
  let member;
  for (let node = part; node; node = node.parent) {
    if (node.parent?.type === 'class-body') member ??= node;
    if (node.type === 'creation' || node.type === 'local-class') member = undefined;
  }
  return member ?? part;
}
const usesOf = (first, count) => name => first.get(name) < count;
/**
 * Tells of a call the code of that member up to it: a number that is another one when this code changes (basis), and whether a name
 * stands in it (uses). A member is walked over once, however often it calls itself.
 */
function readerOf(file) {
  const members = new Map();
  return (part, to) => {
    const member = memberAround(part);
    if (!members.has(member)) {
      const tokens = tokensIn(file, member.start, member.end), sums = new Float64Array(tokens.length + 1), first = new Map(); let low = 0x811c9dc5, high = 0x2f0b4c47;
      // Two running sums of 32 bits, of which a number has room for 53.
      const add = code => { low = Math.imul(low ^ code, 0x01000193); high = Math.imul(high ^ code, 0x5bd1e995); high ^= high >>> 15; };
      for (const [index, { value }] of tokens.entries()) {
        for (let at = 0; at < value.length; at++) add(value.charCodeAt(at));
        add(32); sums[index + 1] = (high >>> 11) * 2 ** 32 + (low >>> 0);
        if (isWord(value) && !first.has(value)) first.set(value, index);
      }
      members.set(member, { tokens, sums, first });
    }
    const { tokens, sums, first } = members.get(member), count = firstWhere(tokens.length, index => tokens[index].start >= to);
    return { basis: sums[count], uses: usesOf(first, count) };
  };
}
/** Whether a class without a name takes its types from the code before it: "new Name<>() {" or "outer.new Name() {". */
const isInferred = (file, { start }, body) => tokensIn(file, start, body.start).some(({ value }, index, all) => value === '<' && all[index + 1]?.value === '>') || /\.\s*$/u.test(file.text.slice(Math.max(0, start - 100), start));

/**
 * What of a text may carry a mark. types and methods: where the name stands and where the body of its class begins; up and down tell
 * which way a mark may point; local: the targets the text itself shows, which are all there are when isLocal. calls: where a method may
 * call itself; isSure when the text alone tells that it does; basis: the code the answer about the call rests on, uses: whether a name is
 * in it. A method has these two when its class takes its types from the code before it. isInterface: the type is one, or that of the method.
 */
function scan(text, file = source(text)) {
  const starts = lineStarts(text), place = offset => { const line = firstWhere(starts.length, index => starts[index] > offset) - 1; return { at: offset, line, character: offset - starts[line] }; };
  const bodies = bodiesOf(file), nameOf = node => text.slice(...node.name), facts = new Map(), types = [], methods = [], calls = [];
  const codeBefore = readerOf(file);
  for (const { body, own, kind } of bodies) {
    // The constants of an enum that have a body are its only subclasses, and they stand in the same text.
    const constants = kind === 'enum' ? bodies.filter(other => other.kind === 'constant' && other.head.parent === body) : [];
    const canHaveMore = kind === 'interface' || kind === 'class' && !own.modifiers.includes('final') || constants.length > 0;
    const hasSupers = !own || Boolean(own.head.extends || own.head.implements);
    facts.set(body, { kind, hasSupers });
    const before = kind === 'anonymous' && isInferred(file, body.parent, body) ? codeBefore(body.parent, body.start) : undefined;
    // The methods of its constants, each with the one of the enum that it overrides.
    const members = methodsOf(body), below = new Map(members.map(method => [method, []]));
    for (const other of constants) for (const found of methodsOf(other.body)) if (!isHidden(found)) below.get(overriddenIn(file, members, signatureOf(file, found))?.node)?.push(place(found.name[0]));
    if (canHaveMore) types.push({ ...place(own.node.name[0]), name: own.name, body: body.start, isInterface: kind === 'interface', ...kind === 'enum' && { local: constants.map(other => place(other.head.name[0])) } });
    for (const method of members) {
      const words = wordsOf(method), name = nameOf(method), parameters = typesOf(method), isFree = !isHidden(method);
      methods.push({ ...place(method.name[0]), name, parameters, owner: own?.name, ownerAt: own?.node.name[0], body: body.start, isInterface: kind === 'interface', isLocal: kind === 'enum', isAbstract: isBodiless(method), ...before,
        // Above an interface stand only the types it extends, not Object.
        up: isFree && (hasSupers || kind !== 'interface' && (words.includes('Override') || FROM_OBJECT.has(name))), down: isFree && !words.includes('final') && canHaveMore, local: below.get(method) });
    }
  }
  const takes = (method, count) => method.parameters.at(-1)?.type.endsWith('...') ? count >= method.parameters.length - 1 : count === method.parameters.length;
  for (const call of file.parts) {
    if (call.type !== 'call' || !call.name) continue;
    // A lambda and a class inside the method are code of their own: what they call is not the method calling itself.
    let around = call.parent; while (around && !['method', 'lambda', 'class-body'].includes(around.type)) around = around.parent;
    const count = call.args?.length ?? 0, fact = around?.type === 'method' ? facts.get(around.parent) : undefined; if (!fact || around.isConstructor || !around.body || !takes(around, count)) continue;
    // The name is looked at first: what stands before it may be a whole chain of calls.
    const match = text.endsWith(nameOf(around), call.name[1]) ? SELF_CALL.exec(bare(text.slice(...call.name))) : undefined, [, outer, name] = match ?? []; if (name !== nameOf(around)) continue;
    // "Outer.this.name()" in an inner class calls the method of the outer one.
    if (outer !== undefined && (around.parent.parent.type !== 'type' || nameOf(around.parent.parent) !== outer)) continue;
    const hasOthers = around.parent.members.some(other => other !== around && other.type === 'method' && nameOf(other) === name && takes(other, count));
    const isSure = !hasOthers && !fact.hasSupers && ['class', 'interface'].includes(fact.kind) && !OF_OBJECT.has(name);
    calls.push({ ...place(call.name[1] - name.length), method: around.name[0], ...!isSure && codeBefore(call, call.end), isSure });
  }
  return { types, methods, calls };
}

/**
 * What was found in a text, as it stands in the next one (file), in which a bracket is open or a statement cannot be read yet. Such a text
 * hides declarations or puts them into another class. So what the edit has left alone is taken over, each at its place of now, and only
 * what stands in the edit itself is taken from the new text (scanned). When all classes can be read (isWhole), only a call may be missing:
 * the one in the statement behind words that are still being typed. moved: each item that was taken over with the one of now.
 */
function moveFound(found, before, file, scanned, isWhole = false) {
  const { text: after, tokens, parts } = file, most = Math.min(before.length, after.length), starts = lineStarts(after), moved = new Map(), all = {}; let head = 0, tail = 0;
  while (head < most && before[head] === after[head]) head++;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const now = offset => offset < head ? offset : offset >= before.length - tail ? offset + after.length - before.length : undefined;
  const place = at => { const line = firstWhere(starts.length, index => starts[index] > at) - 1; return { at, line, character: at - starts[line] }; };
  const move = item => {
    const own = { ...item }; for (const key of ['at', 'ownerAt', 'body', 'method']) if (own[key] !== undefined && (own[key] = now(own[key])) === undefined) return undefined;
    const local = item.local?.map(({ at }) => now(at)); return local?.includes(undefined) ? undefined : { ...own, ...place(own.at), ...local && { local: local.map(place) } };
  };
  if (isWhole) {
    const calls = new Set(parts.filter(part => part.type === 'call' && part.name).map(part => part.name[1])), methods = new Set(scanned.methods.map(item => item.at));
    const isUnread = at => { const index = firstWhere(tokens.length, other => tokens[other].start >= at), name = tokens[index]; return name?.start === at && tokens[index + 1]?.value === '(' && !calls.has(at + name.value.length); };
    for (const item of found.calls) { const next = move(item); if (next && methods.has(next.method) && isUnread(next.at)) moved.set(item, next); }
    return { found: moved.size ? { ...scanned, calls: [...scanned.calls, ...moved.values()].sort((a, b) => a.at - b.at) } : scanned, moved };
  }
  for (const list of ['types', 'methods', 'calls']) {
    const lost = new Set(); for (const item of found[list]) { const next = move(item); if (next) moved.set(item, next); else lost.add(now(item.at)); }
    const kept = found[list].map(item => moved.get(item)).filter(Boolean), taken = new Set(kept.map(item => item.at));
    all[list] = [...kept, ...scanned[list].filter(({ at }) => !taken.has(at) && (at >= head && at < after.length - tail || lost.has(at)))].sort((a, b) => a.at - b.at);
  }
  return { found: all, moved };
}

const CLASS_WORDS = new Set(['class', 'interface', 'enum', 'record']), CLOSING = { __proto__: null, '(': ')', '[': ']', '{': '}' };
const MODULE = /(?:^|[;} ])module [\p{L}_$][\p{L}\p{N}_$]*(?: \. [\p{L}_$][\p{L}\p{N}_$]*)*$/u;
const HEAD_WORDS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'sealed', 'non', '-', 'strictfp', '@']);
/**
 * What the answers about this text and about others rest on: an edit that leaves it alone is no reason to ask again. frame: the heads of
 * the classes, of those within a method too, and all that stands outside of them; names: the methods, fields and constants, by name.
 * What a method does is not in it: an edit there can only change the answer about a call behind it (basis). classes: the number of each
 * class, by the place of its body. isWhole: false while a bracket is open or a statement around a class cannot be read, when the engine
 * may take the text for something else. isOpen: the former alone. An open brace takes what is declared behind it into the body around it.
 * It is read from the words and signs alone, so that a statement that is still being typed hides no class that stands behind it.
 */
function outline({ tokens, parts }) {
  const values = tokens.map(token => token.value), words = (from, to) => values.slice(from, to).join(' '), hasLombok = values.includes('lombok');
  const frame = [], names = new Map(), classes = new Map(), root = { sign: '', from: 0, context: '' }, open = [root]; let isWhole = true, closed = -1;
  // A member of a class up to its body or its end, or what has been typed of one. A word before a round bracket is the name of a method;
  // without any the last word before a sign is that of a field or a constant.
  const member = (own, from, to, hasBody) => {
    const code = `${own.index} ${own.context} ${words(from, to)}${hasBody ? ' {' : ''}`, called = new Set(), fields = new Set(), kept = []; let depth = 0, isValue = false;
    for (let at = from; at < to; at++) {
      const value = values[at]; if (value === ')' || value === ']' || value === '}') depth--;
      if (!depth) {
        if (value === '=') isValue = true; else if (value === ',') isValue = false;
        if (!isValue) { kept.push(value); if (isWord(value) && (at + 1 === to || ['=', ',', '['].includes(values[at + 1]))) fields.add(value); }
      }
      if (!CLOSING[value]) continue;
      if (!depth && value === '(' && isWord(values[at - 1]) && !['new', '.', '@'].includes(values[at - 2]) && values[at - 1] !== 'switch') if (hasBody || !isValue) called.add(values[at - 1]);
      depth++;
    }
    const isMethod = called.size > 0, line = isMethod ? code : `${own.index} ${kept.join(' ')}`;
    // Lombok makes methods of the fields.
    if (!isMethod && hasLombok && fields.size) frame.push(line);
    for (const name of isMethod ? called : fields) names.set(name, `${names.get(name) ?? ''}${line}\n`);
  };
  const piece = (own, to, hasBody) => { if (own === root) frame.push(words(own.from, to)); else if (own.index !== undefined) member(own, own.from, to, hasBody); };
  /** Where "new Name(…) {" begins, when the bracket that was closed last is that of its values. */
  const beforeTypes = at => { let depth = 0; for (; at >= 0; at--) if (values[at] === '>') depth++; else if (values[at] === '<' && !--depth) break; return at - 1; };
  const creationAt = () => {
    for (let at = closed - 1; ;) {
      if (values[at] === '>') at = beforeTypes(at);
      if (!isWord(values[at])) return -1;
      while (values[at - 2] === '@') at -= 2;
      const before = values[at - 1] === '>' ? beforeTypes(at - 1) : at - 1;
      if (values[before] === 'new') return before;
      if (values[before] !== '.') return -1;
      at = before - 1;
    }
  };
  const close = at => { const own = open.pop(), around = open.at(-1); if (own.index !== undefined) member(own, own.from, at, false); if (own.sign === '{' && !own.isPart) { around.from = at + 1; around.word = undefined; } return own; };
  for (const [at, value] of values.entries()) {
    const around = open.at(-1);
    if (value === '(' || value === '[') open.push({ sign: value, at, context: around.context });
    else if (value === '{') {
      const isConstant = around.isConstants && (isWord(values[at - 1]) || values[at - 1] === ')'), isNamed = around.word !== undefined, creation = !isNamed && !isConstant && values[at - 1] === ')' ? creationAt() : -1;
      let own;
      if (isNamed || isConstant || creation >= 0) {
        let from = isNamed ? around.word : isConstant ? values[at - 1] === ')' ? closed - 1 : at - 1 : creation; if (isNamed) while (from > around.from && HEAD_WORDS.has(values[from - 1])) from--;
        const outer = open.findLast(other => other.index !== undefined), isEnum = isNamed && values[around.word] === 'enum', head = isConstant ? `${values[from]} constant` : words(isNamed && hasLombok ? around.from : from, creation >= 0 ? closed : at);
        // "new Name<>() {" takes its types from the statement it stands in.
        const context = creation >= 0 && head.endsWith('< >') ? `${around.context} ${words(open.findLast(other => other.sign !== '(' && other.sign !== '[').from, at)}` : around.context;
        own = { sign: '{', index: classes.size, from: at + 1, context, isConstants: isEnum };
        classes.set(tokens[at].start, own.index);
        if (around !== root) frame.push(`${outer?.index} ${around.index === undefined ? 'inner' : 'member'} ${head}`);
        piece(around, isNamed && around !== root ? from : at, false);
      } else {
        // What a module requires decides which classes its files know: its body stays with what stands outside of the classes. The values
        // of an array stay with their field, which may declare another one behind them.
        const isPart = values[at - 1] === '=' || around === root && MODULE.test(words(around.from, at));
        own = { sign: '{', from: at + 1, context: around.index === undefined ? around.context : `${around.context} ${words(around.from, at)}`, isPart };
        if (!isPart) piece(around, at, true);
      }
      open.push(own);
    } else if (CLOSING[around.sign] === value) { if (value === ')') closed = around.at; close(at); }
    else if (value === ')' || value === ']' || value === '}') {
      isWhole = false;
      // A bracket that was not closed ends with the braces around it.
      if (value === '}' && open.some(other => other.sign === '{')) while (close(at).sign !== '{');
    } else if (value === ';' && around.sign !== '(') { if (around.index !== undefined) { member(around, around.from, at, false); around.isConstants = false; } if (around !== root) around.from = at + 1; around.word = undefined; }
    else if (CLASS_WORDS.has(value) && values[at - 1] !== '.' && isWord(values[at + 1]) && (value !== 'record' || ['(', '<'].includes(values[at + 2]))) around.word = at;
  }
  const isOpen = !isWhole || open.length > 1;
  isWhole &&= open.length === 1 && parts.filter(part => part.type === 'class-body').length === classes.size; while (open.length > 1) close(tokens.length);
  frame.push(words(root.from, tokens.length));
  return { frame: frame.join('\n'), names, classes, isWhole, isOpen };
}
/** What an edit has changed of an outline: all may be new (isAll), or only what has one of some names. */
function difference(before, after) {
  return { isAll: before.frame !== after.frame, names: [...new Set([...before.names.keys(), ...after.names.keys()])].filter(name => before.names.get(name) !== after.names.get(name)) };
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
 * again. The same name twice in a text (two classes without a name) is told apart by its turn. While the frame of the text is the same
 * (outline), the number of its class tells it better: that one stays when a class before it cannot be read for a while.
 */
function identities(found, classes) {
  const turns = new Map(), turn = name => { const count = turns.get(name) ?? 0; turns.set(name, count + 1); return `${name}#${count}`; }, ids = new Map(), inside = (item, name) => classes ? classes.get(item.body) : name;
  for (const type of found.types) ids.set(type, turn(`type ${inside(type, type.name)}`));
  for (const method of found.methods) ids.set(method, turn(`method ${inside(method, method.owner ?? '')}.${method.name}(${bare(method.parameters.join(','))})`));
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
const namesIn = path => { const names = [...path].reverse(); return { segments: names.flatMap((name, index) => index ? [IN, chip(name)] : [chip(name)]), label: names.join(' in ') }; };
/** The name of a class in the words of the tooltip and of the list: "Inner in Outer", "Anonymous in backup in Tap". */
function nameOf(file, item) {
  const { text } = file;
  if (item.own) return namesIn(item.own.path.split('.'));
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

const methodAt = (file, offset) => file.parts.find(part => part.type === 'method' && part.parent?.type === 'class-body' && within(part.name, offset));
/**
 * The body of the class the engine names at a place, or of the class that holds the method it names there. A class without a name is
 * named by the type behind "new", a constant of an enum by its own name. At any other place nothing is named, as at a lambda.
 */
function bodyAt(file, offset) {
  return methodAt(file, offset)?.parent ?? bodiesOf(file).find(({ head }) => within([head.type === 'creation' ? head.start : head.name[0], head.name[1]], offset))?.body;
}

/**
 * Where a class (body, in the text below) declares a method of a class above it anew, without a body: "abstract double size();" below
 * "double size() { … }", whose name stands at a place of the other text. Of these the engine tells nothing.
 */
function declaredAnew(file, at, below, body) {
  const method = methodAt(file, at); if (!method) return undefined;
  // One without any word of access is seen in its package only.
  if (!wordsOf(method).some(word => word === 'public' || word === 'protected') && method.parent.parent.word !== 'interface' && file.package !== below.package) return undefined;
  const name = file.text.slice(...method.name), found = methodsOf(body).filter(other => isBodiless(other) && !isHidden(other) && below.text.slice(...other.name) === name); if (!found.length) return undefined;
  const classIn = (all, own) => classesOf(all).find(type => type.node.body === own), upper = classIn(file, method.parent), lower = classIn(below, body), filled = upper && lower && filledBy(upper, lower);
  return found.find(other => overriddenIn(file, methodsOf(method.parent), signatureOf(below, other), filled)?.node === method)?.name;
}

/**
 * The class at a place the engine names, or the class around the method there: its name for the tooltip (segments) and for the list
 * (label), its package, and for a method what it takes and whether it has a body.
 */
function targetAt(text, offset, file = source(text)) {
  const bodies = bodiesOf(file), method = methodAt(file, offset);
  const smallest = list => list.sort((a, b) => (a.body.end - a.body.start) - (b.body.end - b.body.start))[0];
  const item = method ? bodies.find(other => other.body === method.parent)
    : bodies.find(other => within(other.head.name, offset)) ?? smallest(bodies.filter(other => other.head.start <= offset && offset <= other.body.end));
  if (!item) return undefined;
  return { ...nameOf(file, item), icon: ICONS[item.kind] ?? 'symbol-class', package: file.package || '',
    ...method && { method: { name: text.slice(...method.name), parameters: typesOf(method), isAbstract: isBodiless(method) } } };
}

/**
 * The method of a library that the engine names by its file and by words alone, "java.util.Map$Entry.getKey" or only "Map$Entry.class":
 * where its name stands in the text of that file. own: the method below it.
 */
function namedMethod(file, words, own) {
  const isFile = /\.(?:java|class)$/iu.test(words), dotted = name => name.replaceAll('$', '.'), owner = dotted(words.slice(0, words.lastIndexOf('.'))), all = [...classesOf(file)].sort((a, b) => a.node.start - b.node.start);
  const named = all.filter(type => dotted(isFile ? type.path : type.fullName) === owner), types = (named.length ? named : all).map(type => methodsOf(type.node.body));
  for (const methods of types) { const found = overriddenIn(file, methods, own); if (found) return found.node.name; }
  // The types of that library may be written in a way the text does not explain.
  return types.flat().find(method => file.text.slice(...method.name) === own.name && method.parameters.length === own.parameters.length)?.name;
}
/**
 * A target whose text tells nothing about it, by the path of its file ("/base.jar/java.util/Map$Entry.class") and by the words of the
 * engine: the name of that file, or the method with its class and package. isLibrary: the file is one of a library, whose folder is the package
 * also where the engine names the source of the class.
 */
function targetNamed(path, words, isLibrary = /\.class$/iu.test(path)) {
  const [name = '', folder = ''] = path.split('/').reverse(), types = name.replace(/\.(?:java|class)$/iu, '').split('$'), list = words === name ? [] : words.split(/[.$]/u).slice(0, -1);
  if (!list.length) return { ...namesIn(types), icon: 'symbol-class', package: isLibrary ? folder : '' };
  // The package ends where the class of the file begins, or the first name with a capital letter.
  const known = list.indexOf(types[0]), from = known < 0 ? list.findIndex(word => /^\p{Lu}/u.test(word)) : known, first = from < 0 ? list.length - 1 : from;
  return { ...namesIn(list.slice(first)), icon: 'symbol-class', package: list.slice(0, first).join('.') };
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

module.exports = { KEYS, MOST_LISTED, bodiesOf, bodyAt, byName, declaredAnew, difference, identities, keyOf, listTitle, marksOf, methodAt, moveFound, namedMethod, outline, plan, questions, rowOf, scan, targetAt, targetName, targetNamed, tooltip };
