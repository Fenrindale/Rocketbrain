'use strict';

// The code that Generate writes into a class: constructors, getters and setters, equals() and hashCode(), toString(), and the bodies
// of methods that are overridden, implemented or passed on (docs/desktop-03230-generate.md). Text only; what can be overridden and what
// a library declares is asked of the Java engine.

const M = require('./class-members');
const { getterName, setterName } = require('./class-refactorings');
const { isName } = require('./introduce');

const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double']);
const BOXED = new Set(['Byte', 'Short', 'Integer', 'Long', 'Character', 'Float', 'Double']);
const dimensions = type => /(?:\[\s*\]\s*)+$/u.exec(type)?.[0].replace(/\s/gu, '').length / 2 || 0;
const signatureOf = member => `${member.name}(${(member.parameters ?? []).map(({ type }) => { const full = type.replace(/\s*\.\.\.\s*$/u, '[]'); return M.simpleName(full.replace(/(?:\[\s*\]\s*)+$/u, '')) + '[]'.repeat(dimensions(full)); }).join(',')})`;

// ----- Which fields are offered

const fieldsOf = own => own.members.filter(item => item.kind === 'field');
const hasMethod = (own, name, count) => own.members.some(item => item.kind === 'method' && item.name === name && item.parameters.length === count);
/** The parts of a record as fields. */
const componentsOf = own => own.kind === 'record' ? parametersOf(own) : [];
function parametersOf(own) {
  const { text, tokens } = own.file, open = tokens.findIndex(token => token.start >= own.node.name[1] && token.value === '('); if (open < 0 || tokens[open].start > own.node.body.start) return [];
  const found = []; let depth = 0, angle = 0, from = open + 1;
  const take = to => { const part = tokens.slice(from, to), name = part.at(-1); if (name && part.length > 1) { let at = 0; while (part[at]?.value === '@') { at += 2; while (part[at]?.value === '.') at += 2; if (part[at]?.value === '(') { let round = 0; do { if (part[at].value === '(') round++; else if (part[at].value === ')') round--; at++; } while (round && at < part.length); } } const type = text.slice(part[at].start, part.at(-2).end).replace(/\s+/gu, ' ').replace(/ ?\.\.\.$/u, '[]'); found.push({ kind: 'field', name: text.slice(name.start, name.end), nameAt: [name.start, name.end], type, visibility: 'private', isFinal: true, isStatic: false, modifiers: [], label: `${text.slice(name.start, name.end)}: ${type}` }); } };
  for (let index = open; index < tokens.length; index++) {
    const { value } = tokens[index];
    if ('([{'.includes(value)) depth++; else if (')]}'.includes(value)) { if (--depth === 0) { take(index); break; } } else if (value === '<') angle++; else if (/^>+$/u.test(value)) angle -= value.length; else if (value === ',' && depth === 1 && !angle) { take(index); from = index + 1; }
  }
  return found;
}
const instanceFields = own => [...componentsOf(own), ...fieldsOf(own).filter(item => !item.isStatic)];
/** Fields that a constructor can fill. */
const constructorFields = own => fieldsOf(own).filter(item => !item.isStatic && !(item.isFinal && item.value !== undefined));
const isNeeded = field => field.isFinal && !field.isStatic && field.value === undefined;
/** Fields without the accessors that are to be written. kind: get, set or both. */
function accessorFields(own, kind) {
  return [...componentsOf(own), ...fieldsOf(own)].filter(field => {
    const lacksGetter = !hasMethod(own, own.kind === 'record' && !field.isStatic ? field.name : getterName(field), 0), lacksSetter = !field.isFinal && !hasMethod(own, setterName(field), 1);
    return kind === 'get' ? lacksGetter : kind === 'set' ? lacksSetter : lacksGetter || lacksSetter;
  });
}

// ----- Where a member is put

/** The place behind the constants of an enum; needs: whether the ; behind them is missing. */
function bodyStart(own) {
  const { body } = own.node, from = body.start + 1; if (own.kind !== 'enum') return { at: from };
  let depth = 0, last = from;
  for (const { value, start, end } of own.file.tokens) {
    if (start < from) continue; if (end >= body.end) break;
    if ('({['.includes(value)) depth++; else if (')}]'.includes(value)) depth--; else if (value === ';' && !depth) return { at: end };
    last = end;
  }
  return { at: last, needs: true };
}
/**
 * The edits that put members at a caret: before the member the caret stands in, else where it stands, with one empty line around.
 * The last edit holds the members; placeOf(index, offset) is the place of a sign of a member in its text.
 */
function placed(own, caret, texts, options) {
  const { text } = own.file, eol = M.eolOf(text), { body } = own.node, floor = bodyStart(own), close = body.end - 1, indent = own.indent + M.stepOf(own, options);
  const isInside = caret > body.start && caret <= close, around = isInside && own.members.find(item => item.at < caret && caret < item.end);
  let at = around ? around.at : isInside ? caret : Math.max(floor.at, own.members.at(-1)?.end ?? 0); at = Math.max(at, floor.at);
  // A caret in a comment stands before it.
  for (const match of text.slice(floor.at, close).matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu)) { const start = floor.at + match.index; if (start < at && at < start + match[0].length && !own.members.some(item => item.start <= start && start < item.stop)) at = start; }
  const start = Math.max(text.slice(0, at).trimEnd().length, floor.at), end = at + /^\s*/u.exec(text.slice(at))[0].length, isFirst = start === body.start + 1, isLast = end >= close, isHere = floor.needs && start === floor.at;
  let out = `${isHere ? ';' : ''}${eol}${isFirst ? '' : eol}`; const starts = [], written = (item, isPart) => item.split('\n').map((line, index, all) => line || isPart && index && index === all.length - 1 ? indent + line : '').join(eol);
  for (const [index, item] of texts.entries()) { if (index) out += `${eol}${eol}`; starts.push(out.length); out += written(item); }
  const gap = text.slice(start, end), next = isLast ? own.indent : `${eol}${gap.includes('\n') ? /[^\n]*$/u.exec(gap)[0] : indent}`;
  return { edits: [...floor.needs && !isHere ? [{ start: floor.at, end: floor.at, text: ';' }] : [], { start, end: Math.min(end, close), text: `${out}${eol}${next}` }], placeOf: (index, offset) => starts[index] + written(texts[index].slice(0, offset), true).length };
}

// ----- Constructors and accessors

/** Names that stand beside each other: a second one gets a number. */
function freeName(name, taken) { let next = name, number = 1; while (taken.has(next)) next = `${name}${number++}`; taken.add(next); return next; }
const parameterOf = field => { const name = /^set(.+)$/u.exec(setterName(field))[1], given = /^\p{Lu}{2}/u.test(name) ? name : name.slice(0, 1).toLowerCase() + name.slice(1); return isName(given) ? given : field.name; };
const visible = word => !word || word === 'package' ? '' : `${word} `;

/** base: {parameters: {type, name}[], throws, visibility} of the constructor above. */
function constructorText(own, fields, { base, step }) {
  const taken = new Set(), above = (base?.parameters ?? []).map(item => ({ type: item.type, name: freeName(item.name, taken) })), list = fields.map(field => ({ field, type: field.type, name: freeName(field.name, taken) }));
  const word = own.kind === 'enum' ? '' : own.kind === 'record' ? visible(own.visibility) : 'public ', lines = [...above.length ? [`super(${above.map(item => item.name).join(', ')});`] : [], ...list.map(item => `this.${item.field.name} = ${item.name};`)];
  return [`${word}${own.name}(${[...above, ...list].map(item => `${item.type} ${item.name}`).join(', ')})${base?.throws ? ` throws ${base.throws}` : ''} {`, ...lines.map(line => step + line), '}'].join('\n');
}
const compactText = own => `${visible(own.visibility)}${own.name} {\n}`;

const NULLNESS = /@(?:[\p{L}\p{N}_$]+\.)*(?:Nullable|NotNull|NonNull|Nonnull|CheckForNull)\b(?!\s*\()/gu;
const nullness = (own, field) => field.start === undefined ? '' : [...own.file.text.slice(field.start, field.typeAt).matchAll(NULLNESS)].map(match => `${match[0]} `).join('');
function getterText(own, field, { template = 'default', step }) {
  const isPart = own.kind === 'record' && !field.isStatic, name = template === 'records' || isPart ? field.name : getterName(field), note = nullness(own, field).trim();
  return [...isPart ? ['@Override'] : [], ...note ? [note] : [], `public ${field.isStatic ? 'static ' : ''}${field.type} ${name}() {`, `${step}return ${field.name};`, '}'].join('\n');
}
function setterText(own, field, { template = 'default', step }) {
  const name = parameterOf(field), isBuilder = template === 'builder' && !field.isStatic, target = name !== field.name ? field.name : `${field.isStatic ? own.name : 'this'}.${field.name}`;
  return [`public ${field.isStatic ? 'static ' : ''}${isBuilder ? own.name + genericNames(own) : 'void'} ${setterName(field)}(${nullness(own, field)}${field.type} ${name}) {`, `${step}${target} = ${name};`, ...isBuilder ? [`${step}return this;`] : [], '}'].join('\n');
}
/** "<K, V>" of "<K extends Number, V>". as: another word for each. */
function genericNames(own, as) {
  const { generics } = own.head; if (!generics) return '';
  let depth = 0, from = 1; const found = [];
  for (let at = 0; at < generics.length; at++) { const sign = generics[at]; if (sign === '<') depth++; else if (sign === '>') depth--; if (depth === 1 && sign === ',' || !depth) { found.push(generics.slice(from, at)); from = at + 1; } }
  return `<${found.map(item => as ?? /[\p{L}_$][\p{L}\p{N}_$]*/u.exec(item.replace(/@[\p{L}_$.]+(?:\([^)]*\))?/gu, ''))?.[0] ?? '?').join(', ')}>`;
}

// ----- equals(), hashCode() and toString()

/** The name of the other object: "Gen5" is gen5, or gen51 where a field has that name. */
function otherName(own, fields) {
  const word = own.name.replace(/^\p{Lu}+(?=\p{Lu}\p{Ll})|^\p{Lu}+(?!\p{Ll})|^\p{Lu}/u, part => part.toLowerCase()), name = isName(word) ? word : `a${own.name}`;
  return freeName(name, new Set(['o', ...fields.map(item => item.name)]));
}
const readOf = (own, field, useGetters) => { const name = own.kind === 'record' && !field.isStatic ? field.name : getterName(field); return useGetters && hasMethod(own, name, 0) ? `${name}()` : field.name; };
const isPlain = field => PRIMITIVES.has(field.type);

/**
 * equals() and hashCode(). template: 'objects' (java.util.Objects) or 'default'. above: whether a class above has its own equals() and
 * hashCode(). enums: the names of fields whose type is an enum. release: the Java version of the code.
 */
function equalsText(own, fields, { template = 'objects', byInstance = false, useGetters = false, nonNull = new Set(), enums = new Set(), above = false, release = 25, step }) {
  const isShort = template === 'objects', other = otherName(own, fields), type = own.name + genericNames(own, '?'), imports = new Set(), hasPattern = byInstance && release >= 16;
  const same = field => {
    const one = readOf(own, field, useGetters), two = `${other}.${one}`, deep = dimensions(field.type);
    if (['float', 'double'].includes(field.type)) return `${field.type === 'float' ? 'Float' : 'Double'}.compare(${one}, ${two}) == 0`;
    if (isPlain(field) || enums.has(field.name)) return `${one} == ${two}`;
    if (deep && !isShort) { imports.add('java.util.Arrays'); return `Arrays.${deep > 1 ? 'deepEquals' : 'equals'}(${one}, ${two})`; }
    if (!deep && !isShort && nonNull.has(field.name)) return `${one}.equals(${two})`;
    imports.add('java.util.Objects'); return `Objects.${deep ? 'deepEquals' : 'equals'}(${one}, ${two})`;
  };
  const list = [...fields.filter(isPlain), ...fields.filter(field => !isPlain(field))].map(same), lines = [];
  lines.push(byInstance ? `if (!(o instanceof ${type}${hasPattern && list.length ? ` ${other}` : ''})) return false;` : 'if (o == null || getClass() != o.getClass()) return false;');
  if (above && list.length) lines.push('if (!super.equals(o)) return false;');
  if (!isShort) lines.push('');
  if (list.length && !hasPattern) lines.push(`${type} ${other} = (${type}) o;`);
  lines.push(`return ${list.join(' && ') || (above ? 'super.equals(o)' : 'true')};`);
  const isFixed = byInstance && !isShort && !own.modifiers.includes('final') && !['enum', 'record'].includes(own.kind);
  return { text: ['@Override', `public ${isFixed ? 'final ' : ''}boolean equals(Object o) {`, ...lines.map(line => line && step + line), '}'].join('\n'), imports: [...imports] };
}
function hashText(own, fields, { template = 'objects', useGetters = false, nonNull = new Set(), above = false, step }) {
  const imports = new Set(), lines = [], read = field => readOf(own, field, useGetters);
  const array = field => { imports.add('java.util.Arrays'); return `Arrays.${dimensions(field.type) > 1 ? 'deepHashCode' : 'hashCode'}(${read(field)})`; }, objects = text => { imports.add('java.util.Objects'); return text; };
  if (!fields.length) lines.push(`return ${above ? 'super.hashCode()' : '0'};`);
  else if (template === 'objects') {
    const parts = fields.map(field => dimensions(field.type) ? array(field) : read(field));
    lines.push(parts.length === 1 && !above ? dimensions(fields[0].type) ? `return ${parts[0]};` : objects(`return Objects.hashCode(${parts[0]});`) : objects(`return Objects.hash(${[...above ? ['super.hashCode()'] : [], ...parts].join(', ')});`));
  } else {
    const one = field => {
      if (dimensions(field.type)) return array(field);
      const boxed = { boolean: 'Boolean', long: 'Long', float: 'Float', double: 'Double' }[field.type];
      return boxed ? `${boxed}.hashCode(${read(field)})` : isPlain(field) ? read(field) : nonNull.has(field.name) ? `${read(field)}.hashCode()` : objects(`Objects.hashCode(${read(field)})`);
    };
    const parts = [...above ? ['super.hashCode()'] : [], ...fields.map(one)], result = freeName('result', new Set(fields.map(item => item.name)));
    if (parts.length === 1) lines.push(`return ${parts[0]};`); else lines.push(`int ${result} = ${parts[0]};`, ...parts.slice(1).map(part => `${result} = 31 * ${result} + ${part};`), `return ${result};`);
  }
  return { text: ['@Override', 'public int hashCode() {', ...lines.map(line => step + line), '}'].join('\n'), imports: [...imports] };
}

/** toString(). template: concat, super, buffer, builder or joiner. */
function stringText(own, fields, { template = 'concat', withOverride = true, useGetters = false, step }) {
  const imports = new Set(), isText = field => field.type === 'String' || field.type === 'java.lang.String', deep = step + step;
  const read = field => { const value = readOf(own, field, useGetters); if (!dimensions(field.type)) return value; imports.add('java.util.Arrays'); return `Arrays.toString(${value})`; };
  let lines;
  if (template === 'joiner') {
    imports.add('java.util.StringJoiner');
    lines = [`return new StringJoiner(", ", ${own.name}.class.getSimpleName() + "[", "]")`, ...fields.map(field => `${deep}.add("${field.name}=${isText(field) ? '\'' : ''}" + ${read(field)}${isText(field) ? ' + "\'"' : ''})`), `${deep}.toString();`];
  } else if (template === 'buffer' || template === 'builder') {
    const kind = template === 'buffer' ? 'StringBuffer' : 'StringBuilder', name = freeName('sb', new Set(fields.map(item => item.name)));
    lines = [`final ${kind} ${name} = new ${kind}("${own.name}{");`, ...fields.map((field, index) => `${name}.append("${index ? ', ' : ''}${field.name}=${isText(field) ? '\'' : ''}").append(${read(field)})${isText(field) ? '.append(\'\\\'\')' : ''};`), `${name}.append('}');`, `return ${name}.toString();`];
  } else {
    const end = template === 'super' ? '"} " + super.toString();' : '\'}\';';
    lines = fields.length ? [`return "${own.name}{" +`, ...fields.map((field, index) => `${deep}"${index ? ', ' : ''}${field.name}=${isText(field) ? '\'' : ''}" + ${read(field)}${isText(field) ? ' + \'\\\'\'' : ''} +`), deep + end] : [template === 'super' ? `return "${own.name}{} " + super.toString();` : `return "${own.name}{}";`];
  }
  return { text: [...withOverride ? ['@Override'] : [], 'public String toString() {', ...lines.map(line => step + line), '}'].join('\n'), imports: [...imports] };
}

// ----- Methods from above

/** What a method returns that does nothing yet. */
function emptyValue(type, release = 25) {
  const plain = M.simpleName(type), deep = dimensions(type);
  if (!type || type === 'void') return undefined;
  if (deep) return { text: `new ${type.replace(/<[\s\S]*>/u, '').replace(/(?:\[\s*\]\s*)+$/u, '').trim()}[0]${'[]'.repeat(deep - 1)}`, imports: [] };
  if (type === 'boolean') return { text: 'false', imports: [] };
  if (PRIMITIVES.has(type) || BOXED.has(plain)) return { text: PRIMITIVES.has(type) ? '0' : boxedZero(plain), imports: [] };
  if (plain === 'String') return { text: '""', imports: [] };
  if (release >= 9 && ['List', 'Collection', 'Set', 'Map'].includes(plain)) { const kind = plain === 'Collection' ? 'List' : plain; return { text: `${kind}.of()`, imports: [`java.util.${kind}`] }; }
  if (plain === 'Optional') return { text: 'Optional.empty()', imports: ['java.util.Optional'] };
  if (plain === 'Stream') return { text: 'Stream.empty()', imports: ['java.util.stream.Stream'] };
  return { text: 'null', imports: [] };
}
const boxedZero = type => ({ Long: '0L', Float: '0f', Double: '0.0', Byte: '(byte) 0', Short: '(short) 0', Character: '(char) 0' })[type] ?? '0';

/** The members of a class that the engine added to its text, in their order. */
function madeMembers(before, after, path) {
  const was = M.classNamed(before, path), now = M.classNamed(after, path); if (!was || !now) return [];
  const known = new Map(); for (const item of was.members) if (['method', 'constructor'].includes(item.kind)) known.set(signatureOf(item), (known.get(signatureOf(item)) ?? 0) + 1);
  return now.members.filter(item => ['method', 'constructor'].includes(item.kind)).filter(item => { const key = signatureOf(item), left = known.get(key) ?? 0; if (left) known.set(key, left - 1); return !left; })
    .map(item => ({ ...item, head: after.slice(item.typeAt ?? item.node.start, item.node.body?.start ?? item.stop).trimEnd(), bodyText: item.node.body ? after.slice(item.node.body.start + 1, item.node.body.end - 1) : '', throws: /\)\s*(?:\[\s*\]\s*)*throws\s+([\s\S]+)$/u.exec(after.slice(item.nameAt[1], item.node.body?.start ?? item.stop).trim())?.[1].replace(/\s+/gu, ' '),
      list: item.parameters.map(part => ({ type: part.type, name: part.name ? after.slice(...part.name) : '' })) }));
}
/** Names like arg0, that a class without its source leaves, as names of their types. */
function parameterNames(list) {
  const SHORT = { String: 's', int: 'i', long: 'l', boolean: 'b', double: 'v', float: 'v', char: 'c', byte: 'b', short: 'i', Object: 'o' }, taken = new Set(list.filter(item => !/^arg\d+$/u.test(item.name)).map(item => item.name));
  return list.map(item => { if (!/^arg\d+$/u.test(item.name)) return item.name; const simple = M.simpleName(item.type.replace(/\.\.\.$|\[[\s\S]*$/u, '')), word = SHORT[simple] ?? simple.slice(0, 1).toLowerCase() + simple.slice(1); return freeName(isName(word) ? word : 'o', taken); });
}
/** A word put for another one where it stands for itself. */
const renamed = (text, names) => names.size ? text.replace(/(?<![\p{L}\p{N}_$.])[\p{L}_$][\p{L}\p{N}_$]*/gu, word => names.get(word) ?? word) : text;

/**
 * A method or constructor from above as it is written. made: what madeMembers found. isMissing: it has no body above.
 * base: the visibility of a constructor above. Answers also where the caret goes: the range of the body.
 */
function inheritedText(own, made, { isMissing = false, withOverride = true, doc = '', base, release, step, names = parameterNames(made.list) }) {
  const changed = new Map(made.list.map((item, index) => [item.name, names[index]]).filter(([old, name]) => old !== name)), isConstructor = made.kind === 'constructor';
  const words = isConstructor ? own.kind === 'enum' ? '' : visible(base ?? made.visibility) : made.modifiers.filter(word => ['public', 'protected'].includes(word)).map(word => `${word} `).join('');
  const generics = !isConstructor && made.generics ? `${made.generics} ` : '', head = `${words}${generics}${renamed(made.head.replace(/\s*\n\s*/gu, ' '), changed)} {`.replace(/ {2,}/gu, ' ');
  const imports = [], lines = made.bodyText.split(/\r?\n/u).map(line => line.trim()).filter(line => line && !line.startsWith('// TODO')).map(line => renamed(line, changed));
  let body = lines;
  if (isMissing) { const value = emptyValue(made.type, release); body = value ? [`return ${value.text};`] : ['']; imports.push(...value?.imports ?? []); }
  const before = [...doc ? [doc] : [], ...withOverride && !isConstructor ? ['@Override'] : [], head].join('\n'), text = `${before}\n${body.map(line => line ? step + line : step).join('\n')}${body.length ? '\n' : ''}}`;
  const start = before.length + 1 + step.length;
  return { text, imports, body: body.length ? [start, start + body.map((line, index) => index ? step + line : line).join('\n').length] : [before.length, before.length], head: before.length };
}
/** A comment for a method that has none above. */
function emptyDoc(made, names = parameterNames(made.list)) {
  const generics = made.generics ? genericNames({ head: { generics: made.generics } }).slice(1, -1).split(', ') : [], lines = [...names.map(name => `@param ${name}`), ...generics.map(name => `@param <${name}>`), ...made.type && made.type !== 'void' ? ['@return'] : [], ...(made.throws ?? '').split(/\s*,\s*/u).filter(Boolean).map(name => `@throws ${name}`)];
  return ['/**', ...(lines.length ? lines : ['']).map(line => ` * ${line}`.trimEnd()), ' */'].join('\n');
}
/** A comment from above with the parameters that it leaves out. */
function fullDoc(doc, names) {
  const missing = names.filter(name => !new RegExp(`@param\\s+${name.replace(/\$/gu, '\\$&')}(?![\\w$])`, 'u').test(doc)).map(name => ` * @param ${name}`); if (!missing.length) return doc;
  const single = /^\/\*\*\s*(\S.*?)\s*\*\/$/u.exec(doc), lines = single ? ['/**', ` * ${single[1]}`, ' */'] : doc.split('\n'), isTag = line => /^\s*\*\s*@\w/u.test(line), last = lines.findLastIndex(line => /^\s*\*\s*@param\b/u.test(line));
  const next = lines.findIndex((line, index) => index > last && isTag(line)), at = next < 0 ? lines.length - 1 : next;
  lines.splice(at, 0, ...lines.some(isTag) ? [] : [' *'], ...missing); return lines.join('\n');
}
/** A comment from another class, from the first column on. */
function docOf(own, member) {
  if (!member.doc) return ''; const { text } = own.file;
  return M.indented(text.slice(...member.doc), /[ \t]*$/u.exec(text.slice(0, member.doc[0]))[0], '', '\n');
}

/** All edits of a class: the members at their place and the imports they need. placeOf: a place of a member in the text afterwards. */
function composed(own, caret, texts, { imports = [], options } = {}) {
  const { edits, placeOf } = placed(own, caret, texts.map(item => item.text), options), packageName = own.file.package, list = [...new Set(imports)].filter(name => !(name.slice(0, name.lastIndexOf('.')) === packageName)).map(name => ({ name, isStatic: false }));
  // A star brings a name of its package along.
  const there = M.importsOf(own.file), needed = list.filter(item => !there.some(other => !other.isStatic && other.simple === '*' && other.name.slice(0, -2) === item.name.slice(0, item.name.lastIndexOf('.'))));
  const first = M.importEdits(own.file, needed), start = [...first, ...edits.slice(0, -1)].reduce((at, item) => at + item.text.length - (item.end - item.start), edits.at(-1).start);
  return { edits: [...first, ...edits], placeOf: (index, offset) => start + placeOf(index, offset) };
}

module.exports = { accessorFields, bodyStart, compactText, componentsOf, composed, constructorFields, constructorText, docOf, emptyDoc, emptyValue, equalsText, fullDoc, getterText, hashText, inheritedText, instanceFields, isNeeded, madeMembers, parameterNames, placed, setterText, signatureOf, stringText };
