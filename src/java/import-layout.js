'use strict';

// The import lines of a Java file as IntelliJ IDEA lays them out (docs/desktop-05020-java-layout.md): which lines stand there after Optimize Imports, in which order, with which
// blank lines, and where a new one goes. Text only: what the file uses comes from the inspector (runtime/java-inspections/ImportFacts.java), the settings are those of the tab
// Imports (code-style.js).

const { readTable, usual } = require('./code-style');

const lastOf = name => name.slice(name.lastIndexOf('.') + 1), homeOf = name => name.slice(0, Math.max(0, name.lastIndexOf('.')));

// ----- The lines of a text

const WORD = /[\p{L}\p{Nl}_$][\p{L}\p{N}\p{M}_$]*/uy;
/** The next word or sign from a place on: { value, start, end }, with the comments before it. undefined at the end. */
function next(text, at) {
  const comments = [];
  while (at < text.length) {
    const c = text[at]; if (/\s/u.test(c)) { at++; continue; }
    if (text.startsWith('//', at) || text.startsWith('/*', at)) { const isLine = text[at + 1] === '/', found = text.indexOf(isLine ? '\n' : '*/', at + 2), end = found < 0 ? text.length : isLine ? found - (text[found - 1] === '\r' ? 1 : 0) : found + 2; comments.push({ start: at, end }); at = end; continue; }
    if (c === '"' || c === "'") { let end = at + 1; while (end < text.length && text[end] !== c && text[end] !== '\n') end += text[end] === '\\' ? 2 : 1; return { value: c, start: at, end: end + 1, comments }; }
    WORD.lastIndex = at; const value = WORD.exec(text)?.[0] ?? c; return { value, start: at, end: at + value.length, comments };
  }
  return { value: '', start: text.length, end: text.length, comments };
}
const isWord = value => value !== 'import' && /^[\p{L}\p{Nl}_$]/u.test(value);

/**
 * The imports of a text in their order: { start, end, name, isStatic, isModule, isMany }, where end is behind the comments on the same line and name has no ".*". loose: comments that
 * stand between them. head: the end of the package line, 0 without one, and own the name in it. isWhole: false when an import isn't written to its end, or when more of them stand behind something else.
 */
function readImports(text) {
  const imports = [], loose = []; let token = next(text, 0), head = 0, own = '', isWhole = true;
  const step = () => { token = next(text, token.end); return token; };
  // A name ends where a word follows a word: the semicolon behind it is missing then.
  const named = () => { let name = ''; while (token.value === '.' || token.value === '*' && name.endsWith('.') || isWord(token.value) && (!name || name.endsWith('.'))) { name += token.value; end = token.end; step(); } return name; }; let end = 0;
  // Annotations can stand before the package.
  const start = token; while (token.value === '@') { step(); while (step().value === '.') step(); if (token.value === '(') { let depth = 0; do { if (token.value === '(') depth++; if (token.value === ')') depth--; step(); } while (depth && token.value); } }
  if (token.value === 'package') { end = token.end; step(); own = named(); head = end; if (token.value === ';') { head = token.end; step(); } } else token = start;
  while (token.value === 'import' || token.value === ';' && imports.length && isFollowed(text, token)) {
    if (token.value === ';') { loose.push(...token.comments, { start: token.start, end: token.end }); step(); continue; }
    const { start: from, comments } = token, item = { start: from, end: from, name: '', isStatic: false, isModule: false, isMany: false }; if (imports.length) loose.push(...comments); step();
    if (token.value === 'static') { item.isStatic = true; step(); } else if (token.value === 'module' && isWord(next(text, token.end).value)) { item.isModule = true; step(); }
    item.name = named(); if (item.name.endsWith('.*')) { item.isMany = true; item.name = item.name.slice(0, -2); }
    if (/^$|\.\.|\*|\.$/u.test(item.name) || token.value !== ';' && isWord(token.value) && !text.slice(end, token.start).includes('\n')) { isWhole = false; break; }
    if (token.value === ';') { end = token.end; step(); } item.stop = item.end = end; imports.push(item);
    // What stands behind it on its line belongs to it.
    while (token.comments.length && !text.slice(item.end, token.comments[0].start).includes('\n')) item.end = token.comments.shift().end;
  }
  // Something stands between imports, as where two versions of a file are put together.
  while (isWhole && token.value && token.value !== '{') { isWhole = token.value !== 'import'; step(); }
  return { imports, loose, head, own, isWhole };
}
/** A lonely semicolon between two imports. */
function isFollowed(text, token) { while (token.value === ';') token = next(text, token.end); return token.value === 'import'; }

const eolOf = text => text.includes('\r\n') ? '\r\n' : '\n';
const written = ({ name, isStatic, isModule, isMany }) => `import ${isStatic ? 'static ' : isModule ? 'module ' : ''}${name}${isMany ? '.*' : ''};`;
const isSame = (a, b) => a.name === b.name && a.isStatic === b.isStatic && a.isModule === b.isModule && a.isMany === b.isMany;
const line = (name, more) => ({ name, isStatic: false, isModule: false, isMany: false, ...more });

// ----- The table of the groups

let chosen = () => ({});
/** read: says the code style that the settings hold now, for those who add an import to some text and know nothing of settings. */
function useCodeStyle(read) { chosen = read; }
/** The settings a new import of the inspector follows (runtime/java-inspections/ImportTable.java), as far as they aren't usual. */
const importSettings = () => { const style = chosen(); return ['IMPORT_LAYOUT_TABLE', 'PACKAGES_TO_USE_IMPORT_ON_DEMAND', 'CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND', 'USE_SINGLE_CLASS_IMPORTS', 'LAYOUT_STATIC_IMPORTS_SEPARATELY'].filter(field => field in style).map(field => [field, style[field]]); };

/** style: what readCodeStyle answers. rows: of the import layout, demand: the packages that always come with a *. */
function importStyle(style = {}) {
  const all = { ...usual, ...style }, rows = readTable(all.IMPORT_LAYOUT_TABLE);
  // Schemes from before Java 25 have no row for modules. They come first there.
  return { ...all, rows: rows.some(row => row.isModule) ? rows : [{ isModule: true, isStatic: false, name: '' }, ...rows], demand: readTable(all.PACKAGES_TO_USE_IMPORT_ON_DEMAND).filter(row => row.name) };
}
/** Whether a row stands for a package or the class around a member. */
const covers = (row, home) => row.name === home || row.isDeep && home.startsWith(`${row.name}.`);
/** The row of an import: the longest name that fits, else the one for all others. -1: none. */
function rowOf({ name, isStatic, isModule, isMany }, { rows, LAYOUT_STATIC_IMPORTS_SEPARATELY: isApart }) {
  const home = isMany || isModule ? name : homeOf(name); let best = -1;
  for (const [index, row] of rows.entries()) {
    if (row.isBlank || row.isModule !== isModule || !isModule && row.isStatic !== (isStatic && isApart) || row.name && !covers(row, home)) continue;
    if (best < 0 || rows[best].name.length < row.name.length) best = index;
  }
  // Without a row of their own the static ones stand among all others.
  return best < 0 && isStatic && isApart ? rows.findIndex(row => !row.isBlank && !row.isStatic && !row.isModule && !row.name) : best;
}
/** So many blank lines the table wants between two imports: the most that stand together between their rows. */
function blankLines(a, b, style) {
  const [from, to] = [rowOf(a, style), rowOf(b, style)].sort((x, y) => x - y); let most = 0, count = 0; for (const row of style.rows.slice(from + 1, Math.max(0, to))) { count = row.isBlank ? count + 1 : 0; most = Math.max(most, count); } return most;
}

const byText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
/** An import with a * stands where the first of its names would, at. */
const keyOf = ({ name, isMany, at }) => at ?? (isMany ? `${name}.*` : name);
function inOrder(a, b, style) {
  const [x, y] = [a, b].map(item => { const row = rowOf(item, style); return row < 0 ? style.rows.length : row; }); if (x !== y) return x - y;
  return byText(keyOf(a), keyOf(b)) || (a.isMany !== b.isMany ? (a.isMany ? 1 : -1) * (style.LAYOUT_ON_DEMAND_IMPORT_FROM_SAME_PACKAGE_FIRST ? -1 : 1) : Number(a.isStatic) - Number(b.isStatic));
}

// ----- Which imports a file needs

/** The lines of ImportFacts by what they say. */
function readFacts(lines) {
  const facts = { classes: [], members: [], near: [], lost: new Map(), unknown: new Set(), holds: new Map(), modules: new Map(), implicit: new Set(), spare: new Set() };
  for (const [what, ...part] of lines) {
    if (what === 'class') facts.classes.push(part[0]); else if (what === 'member') facts.members.push(part[0]); else if (what === 'near') facts.near.push(part[0]); else if (what === 'unknown') facts.unknown.add(part[0]); else if (what === 'implicit') facts.implicit.add(part[0]); else if (what === 'spare') facts.spare.add(part[0]);
    else if (what === 'lost') facts.lost.set(part[1], new Set([...facts.lost.get(part[1]) ?? [], part[0]])); else if (what === 'holds') facts.holds.set(`${part[0]} ${part[1]}`, new Set(part.slice(2))); else if (what === 'module') facts.modules.set(part[0], part.slice(1));
  }
  return facts;
}

/** Whether the names of one package or class come with a *. */
const isJoined = ({ name, isStatic, items }, style) => name !== '' && (!style.USE_SINGLE_CLASS_IMPORTS || items.length >= (isStatic ? style.NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND : style.CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND) || style.demand.some(row => covers(row, name)));

/** Says whether the imported modules bring a class of a package and another one of its name: a * of the package doesn't make it clear then. */
function twiceInModules(modules, facts) {
  const names = new Set(modules.flatMap(module => facts.modules.get(module) ?? [])); return (name, home) => names.has(`${home}.${name}`) && [...names].some(other => lastOf(other) === name && homeOf(other) !== home);
}

/** The imports that a file with these facts needs, in their order. */
function neededImports(imports, facts, style, own = '') {
  const isLost = facts.lost.size > 0, holds = (home, isStatic, name) => facts.holds.get(`${isStatic ? 'static' : 'class'} ${home}`)?.has(name) === true;
  const classes = new Map(facts.classes.map(name => [name, line(name)])), members = new Map(facts.members.map(name => [name, line(name, { isStatic: true })]));
  // An import that leads nowhere stays while something has its name. Of several classes with one name the first import counts, and of those that
  // lead nowhere the last.
  const firsts = new Map(); for (const item of imports) if (!item.isMany && !item.isModule && !item.isStatic && (!firsts.has(lastOf(item.name)) || facts.unknown.has(firsts.get(lastOf(item.name))) && facts.unknown.has(item.name))) firsts.set(lastOf(item.name), item.name);
  for (const item of imports) {
    if (item.isMany || item.isModule) continue; const last = lastOf(item.name), kinds = facts.lost.get(last), same = [...classes.keys(), ...facts.near].filter(name => lastOf(name) === last);
    if (!kinds || !item.isStatic && (firsts.get(last) !== item.name || !kinds.has('t') && !kinds.has('a')) || item.isStatic && kinds.size === 1 && kinds.has('t') && firsts.has(last)) continue; if (!item.isStatic) for (const other of same) classes.delete(other); (item.isStatic ? members : classes).set(item.name, line(item.name, { isStatic: item.isStatic }));
  }
  const unknown = imports.filter(item => item.isMany && facts.unknown.has(item.name) && isLost).map(item => line(item.name, { isStatic: item.isStatic, isMany: true }));

  // Modules bring all their classes, but a name that two of them have means none.
  let modules = style.PRESERVE_MODULE_IMPORTS ? [...new Set(imports.filter(item => item.isModule).map(item => item.name))].filter(name => !facts.implicit.has(name) && !facts.spare.has(name)) : [];
  if (style.DELETE_UNUSED_MODULE_IMPORTS) modules = modules.filter(module => facts.modules.get(module)?.some(name => classes.has(name)));
  const brought = new Map(); for (const module of [...modules, ...facts.implicit]) for (const name of facts.modules.get(module) ?? []) brought.set(lastOf(name), new Set([...brought.get(lastOf(name)) ?? [], name]));
  const isOfModules = twiceInModules(modules, facts), isBrought = name => brought.get(lastOf(name))?.size === 1 && brought.get(lastOf(name)).has(name) && !holds(own, false, lastOf(name)), covered = [...classes.keys()].filter(isBrought); for (const name of covered) classes.delete(name);

  const homes = new Map(); for (const item of [...classes.values(), ...members.values()]) { const key = `${item.isStatic} ${homeOf(item.name)}`; if (!homes.has(key)) homes.set(key, { name: homeOf(item.name), isStatic: item.isStatic, items: [] }); homes.get(key).items.push(item); }
  // A * that leads nowhere counts as one name of its package.
  const all = [...homes.values()], many = all.filter(home => isJoined({ ...home, items: [...home.items, ...unknown.filter(star => star.name === home.name && star.isStatic === home.isStatic)] }, style)), singles = all.filter(home => !many.includes(home)).flatMap(home => home.items);
  // A class with a * is hidden by the package of the file, and unclear when another * or a module has its name too: it gets a line of its own.
  // Of several static ones that lead nowhere, nobody knows which brings the name.
  const isOfSeveral = (name, home) => { const stars = unknown.filter(star => star.isStatic); return stars.length > 1 && stars.some(star => star.name === home) && facts.unknown.has(`${home}.${name}`); };
  const isUnclear = (name, home, isStatic) => isStatic && isOfSeveral(name, home) || many.some(other => (other.name !== home || other.isStatic !== isStatic) && holds(other.name, isStatic, name)) || !isStatic && ([own, 'java.lang'].some(other => home !== other && holds(other, false, name)) || isOfModules(name, home)) || isStatic && [...members.keys()].some(other => homeOf(other) !== home && lastOf(other) === name);
  const found = [];
  for (const home of many) { const alone = home.items.filter(item => isUnclear(lastOf(item.name), home.name, home.isStatic)); found.push(...alone); if (alone.length === home.items.length) continue;
    // It goes before or behind the lines of the same package that stand beside it.
    const byName = list => list.map(item => item.name).sort(byText), at = style.LAYOUT_ON_DEMAND_IMPORT_FROM_SAME_PACKAGE_FIRST ? byName(home.items)[0] : byName([byName(home.items.filter(item => !alone.includes(item)))[0], ...byName(alone)].map(name => ({ name }))).at(-1);
    found.push(line(home.name, { isStatic: home.isStatic, isMany: true, at }));
  }
  const hidden = name => many.some(other => other.name !== homeOf(name) && holds(other.name, false, lastOf(name))); found.push(...singles, ...[...covered, ...facts.near.filter(name => homeOf(name) === 'java.lang' && own !== 'java.lang')].filter(hidden).map(name => line(name)));
  if (style.DELETE_UNUSED_MODULE_IMPORTS) modules = modules.filter(module => facts.modules.get(module)?.some(name => covered.includes(name) && !hidden(name)));
  for (const item of [...unknown, ...modules.map(name => line(name, { isModule: true }))]) if (!found.some(other => isSame(other, item))) found.push(item);
  return found.sort((a, b) => inOrder(a, b, style));
}

// ----- The text of the lines

/** Import lines with the blank lines of the table between them. The ones that stand in the text keep how they are written, and the comments behind them: of one that stands there twice, the last with a comment. */
function linesOf(text, list, imports, style, eol) {
  return list.map((item, index) => { const same = imports.filter(other => isSame(other, item)), old = same.findLast(other => other.end > other.stop) ?? same.at(-1); return `${index ? eol.repeat(1 + blankLines(list[index - 1], item, style)) : ''}${old ? text.slice(old.start, old.end) : written(item)}`; }).join('');
}

/** The edits { start, end, text } that leave exactly the imports of a list, in its order, and lay them out. Nothing changes when they stand there so with comments between them. */
function layoutEdits(text, list, style) {
  const { imports, loose } = readImports(text); if (!imports.length) return []; const eol = eolOf(text), isKept = list.length === imports.length && list.every((item, index) => isSame(item, imports[index]));
  if (isKept && (loose.length || style.KEEP_BLANK_LINES_BETWEEN_IMPORTS)) return [];
  let { start } = imports[0], { end } = imports.at(-1); const made = [linesOf(text, list, imports, style, eol), loose.map(({ start: from, end: to }) => text.slice(from, to)).join(eol)].filter(Boolean).join(eol + eol), behind = /^\s*/u.exec(text.slice(end))[0];
  // What follows begins a line of its own.
  if (made) return end + behind.length === text.length || behind.split('\n').length > 2 ? replaced(text, start, end, made) : replaced(text, start, end + behind.length, made + eol);
  // Nothing is left: of the blanks before and behind, those with more lines stay.
  const before = /\s*$/u.exec(text.slice(0, start))[0], count = blank => blank.split('\n').length; if (count(behind) > count(before)) start -= before.length; else end += behind.length; return replaced(text, start, end, '');
}
/** One edit without what is the same at its ends. */
function replaced(text, start, end, made) {
  while (start < end && made && text[start] === made[0]) { start++; made = made.slice(1); } while (end > start && made && text[end - 1] === made.at(-1)) { end--; made = made.slice(0, -1); }
  return start === end && !made ? [] : [{ start, end, text: made }];
}

/** The edits of Optimize Imports. lines: what the inspector says about this text. */
function optimizeEdits(text, lines, codeStyle = chosen()) {
  const { imports, own, isWhole } = readImports(text); if (!imports.length || !isWhole) return []; const style = importStyle(codeStyle);
  return layoutEdits(text, neededImports(imports, readFacts(lines), style, own), style);
}

// ----- New imports

/** Where a new import goes among others: before the first of its row that comes behind it in the alphabet, or behind that row, or behind the last of a row above. */
function placeOf(list, item, style) {
  const rank = other => { const row = rowOf(other, style); return row < 0 ? style.rows.length : row; }, own = rank(item), same = list.flatMap((other, index) => rank(other) === own ? [index] : []);
  if (!same.length) return list.findLastIndex(other => rank(other) < own) + 1; return same.find(index => inOrder(item, list[index], style) < 0) ?? same.at(-1) + 1;
}
/** Whether a line isn't needed any more. Beside another * the one of its own package may leave its name unclear. */
const covered = (item, there) => there.some(other => isSame(other, item)) || !item.isMany && (stars => stars.length === 1 && stars[0].name === homeOf(item.name))(there.filter(other => other.isMany && other.isStatic === item.isStatic));
/** list: { name, isStatic }, with a name that can end with ".*". */
const asLines = list => list.map(({ name, isStatic = false }) => name.endsWith('.*') ? line(name.slice(0, -2), { isStatic, isMany: true }) : line(name, { isStatic }));

/** The edits that write imports into a text, each beside its neighbours in the table. The others stay where they are. */
function importEdits(text, list, codeStyle = chosen()) {
  const style = importStyle(codeStyle), { imports, head } = readImports(text), eol = eolOf(text), now = [...imports];
  for (const item of asLines(list).sort((a, b) => inOrder(a, b, style))) if (!covered(item, now)) now.splice(placeOf(now, item, style), 0, { ...item, isNew: true });
  const edits = [], gap = (a, b) => a && b ? eol.repeat(1 + blankLines(a, b, style)) : '', breaks = blank => blank.split('\n').length - 1;
  for (let from = 0; from < now.length; from++) {
    if (!now[from].isNew) continue; let to = from; while (now[to + 1]?.isNew) to++; const before = now[from - 1], after = now[to + 1], lines = now.slice(from, to + 1).map((item, index, all) => `${gap(all[index - 1], item)}${written(item)}`).join('');
    if (before && after && !text.slice(before.end, after.start).trim()) edits.push(...replaced(text, before.end, after.start, gap(before, now[from]) + lines + gap(now[to], after)));
    else if (before && !(after && rowOf(after, style) === rowOf(now[to], style))) {
      // The class behind the last one keeps its distance.
      const behind = /^\s*/u.exec(text.slice(before.end))[0], isCode = !after && before.end + behind.length < text.length && !/^\/[/*]/u.test(text.slice(before.end + behind.length)), wanted = isCode ? 1 + style.BLANK_LINES_AFTER_IMPORTS : behind.includes('\n') || !behind && before.end === text.length ? 0 : 1;
      edits.push({ start: before.end, end: before.end, text: gap(before, now[from]) + lines + eol.repeat(Math.max(0, wanted - breaks(behind))) });
    } else if (after) {
      const above = before ? '' : text.slice(head, after.start), isBelowHead = head > 0 && !before && !above.trim();
      edits.push({ start: after.start, end: after.start, text: (isBelowHead ? eol.repeat(Math.max(0, 1 + style.BLANK_LINES_AFTER_PACKAGE - breaks(above))) : '') + lines + gap(now[to], after) });
    } else {
      // The first ones: behind the package and comments that stand by themselves, before the class and the comment that belongs to it.
      const { comments, start } = next(text, head); let end = head, below = start; while (head && comments.length && !text.slice(end, comments[0].start).includes('\n')) end = comments.shift().end;
      while (comments.length && (text.startsWith('/**', comments.at(-1).start) ? below === start : breaks(text.slice(comments.at(-1).end, below)) < 2)) { const { start: at } = comments.pop(); if (text.startsWith('/**', at)) { below = at; break; } below = at; }
      const isBelow = comments.length > 0 || end > 0, isHead = head && !comments.length; if (comments.length) end = comments.at(-1).end; const blank = text.slice(end, below), isEnd = below === text.length;
      // More blank lines than are wanted stay before it, not behind it.
      const above = Math.max(isHead ? style.BLANK_LINES_AFTER_PACKAGE : style.BLANK_LINES_BEFORE_IMPORTS, isEnd ? 0 : Math.min(breaks(blank) - 1, style.KEEP_BLANK_LINES_IN_DECLARATIONS));
      edits.push(...isEnd ? [{ start: end, end, text: (isBelow ? eol.repeat(1 + above) : '') + lines + (blank ? '' : eol) }] : replaced(text, end, below - /[^\S\n]*$/u.exec(blank)[0].length, (isBelow ? eol.repeat(1 + above) : '') + lines + eol.repeat(1 + style.BLANK_LINES_AFTER_IMPORTS)));
    }
    from = to;
  }
  return edits;
}

/** The import lines of a new file. */
function importText(list, eol, codeStyle = chosen()) { const style = importStyle(codeStyle); return asLines(list).sort((a, b) => inOrder(a, b, style)).map((item, index, all) => `${index ? eol.repeat(1 + blankLines(all[index - 1], item, style)) : ''}${written(item)}`).join(''); }

const applied = (text, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((all, { start, end, text: made }) => all.slice(0, start) + made + all.slice(end), text);
/**
 * The edits of a text that has just got the imports of a list, as single lines: so many of one package, or of a package that always comes with a *, become one line, as Optimize
 * Imports makes them. lines: what the inspector says about this text.
 */
function joinedEdits(text, list, lines, codeStyle = chosen()) {
  const style = importStyle(codeStyle), facts = readFacts(lines), { own } = readImports(text), holds = (home, isStatic, name) => facts.holds.get(`${isStatic ? 'static' : 'class'} ${home}`)?.has(name) === true; let now = text; const change = edits => { now = applied(now, edits); };
  for (const { name, isStatic, isMany } of asLines(list)) {
    if (isMany) continue; const home = homeOf(name), { imports } = readImports(now), item = imports.find(other => isSame(other, line(name, { isStatic }))); if (!item) continue;
    // A module has it already.
    const bringing = isStatic ? [] : [...new Set([...imports.filter(other => other.isModule).map(other => other.name), ...facts.implicit].flatMap(module => facts.modules.get(module) ?? []).filter(other => lastOf(other) === lastOf(name)))], eol = eolOf(now), stars = imports.filter(other => other.isMany && !(other.name === home && other.isStatic === isStatic));
    if (bringing.length === 1 && bringing[0] === name && !holds(own, false, lastOf(name)) && !stars.some(other => holds(other.name, false, lastOf(name)))) { change(withoutLines(now, imports, [item])); continue; }
    const singles = imports.filter(other => !other.isMany && !other.isModule && other.isStatic === isStatic && homeOf(other.name) === home); if (!isJoined({ name: home, isStatic, items: singles }, style)) continue;
    const isOfModules = twiceInModules(imports.filter(other => other.isModule).map(other => other.name), facts), isUnclear = other => stars.some(star => holds(star.name, isStatic, other)) || !isStatic && ([own, 'java.lang'].some(near => holds(near, false, other)) || isOfModules(other, home)), joined = singles.filter(other => !isUnclear(lastOf(other.name))); if (!joined.length) continue;
    // What another * or java.lang brought until now is no longer clear.
    const single = other => imports.some(one => !one.isMany && lastOf(one.name) === lastOf(other)), hidden = [...facts.classes, ...facts.near.filter(other => homeOf(other) === 'java.lang' && own !== 'java.lang')].filter(other => homeOf(other) !== home && holds(home, false, lastOf(other)) && !single(other));
    // It is put where a new line goes, and then the others go.
    const star = line(home, { isStatic, isMany: true }); change(singleEdits(now, star, style)); const { imports: all } = readImports(now); change(withoutLines(now, all, all.filter(other => joined.some(one => isSame(one, other)))));
    change(gapEdits(now, [star], style)); for (const other of hidden) { change(singleEdits(now, line(other), style)); change(gapEdits(now, [line(other)], style)); }
  }
  return now === text ? [] : replaced(text, 0, text.length, now);
}
/** One more line beside others. java.lang needs one as well when a * hides it. */
function singleEdits(text, item, style) {
  const { imports } = readImports(text), at = placeOf(imports, item, style), before = imports[at - 1]; return [before ? { start: before.end, end: before.end, text: eolOf(text) + written(item) } : { start: imports[at].start, end: imports[at].start, text: written(item) + eolOf(text) }];
}
/** The blank lines of the table before and behind some of the lines. */
function gapEdits(text, list, style) {
  const { imports } = readImports(text), eol = eolOf(text); return imports.slice(1).flatMap((item, index) => { const before = imports[index]; if (!list.some(one => isSame(one, item) || isSame(one, before)) || text.slice(before.end, item.start).trim()) return []; return replaced(text, before.end, item.start, eol.repeat(1 + blankLines(before, item, style))); });
}
/** The edits that take imports away with their lines. */
function withoutLines(text, imports, gone) {
  return gone.map(item => { const before = imports[imports.indexOf(item) - 1]; if (before && !text.slice(before.end, item.start).trim()) return { start: before.end, end: item.end, text: '' }; const rest = /^[^\S\n]*\n?/u.exec(text.slice(item.end))[0].length; return { start: item.start, end: item.end + rest, text: '' }; });
}

// ----- Imports that somebody else writes

const bare = text => { let out = '', at = 0; for (const { start, stop } of readImports(text).imports) { out += text.slice(at, start); at = stop; } return (out + text.slice(at)).replace(/\s+/gu, ''); };
/**
 * The engine adds an import in an order of its own. edits: [{ start, end, text }] of a text. Answers the same edits with the new imports where the table wants them, and these as added:
 * [{ name, isStatic }]. When its edits do more to the head of the file than to add imports, they stay as they are, with an empty list.
 */
function inTable(text, edits, codeStyle = chosen()) {
  const none = { edits, added: [] }, { imports, head } = readImports(text), body = next(text, imports.at(-1)?.end ?? head).start, isAbove = edit => edit.end <= body, above = edits.filter(isAbove); if (!above.length) return none;
  const made = applied(text, above), after = readImports(made); if (!after.isWhole || bare(made) !== bare(text) || imports.some(item => !after.imports.some(other => isSame(other, item)))) return none;
  const added = after.imports.filter(item => !item.isModule && !imports.some(other => isSame(other, item))).map(({ name, isStatic, isMany }) => ({ name: isMany ? `${name}.*` : name, isStatic })); if (!added.length) return none;
  return { edits: [...importEdits(text, added, codeStyle), ...edits.filter(edit => !isAbove(edit))], added };
}
/** Whether the lines of new imports can become one with others, or go: only then somebody has to say what the names mean. */
function mayJoin(text, list, codeStyle = chosen()) {
  const style = importStyle(codeStyle), { imports } = readImports(text);
  return asLines(list).some(({ name, isStatic, isMany }) => !isMany && (!isStatic && imports.some(other => other.isModule) || isJoined({ name: homeOf(name), isStatic, items: imports.filter(other => !other.isMany && !other.isModule && other.isStatic === isStatic && homeOf(other.name) === homeOf(name)) }, style)));
}
/** The imports of a text in the order of the table, when nobody can say what the file uses: none goes but those that stand there twice. */
function sortedEdits(text, codeStyle = chosen()) {
  const { imports, isWhole } = readImports(text), style = importStyle(codeStyle); if (!imports.length || !isWhole) return [];
  return layoutEdits(text, imports.filter((item, index) => imports.findIndex(other => isSame(other, item)) === index).sort((a, b) => inOrder(a, b, style)), style);
}

module.exports = { applied, blankLines, importEdits, importSettings, importStyle, importText, inTable, joinedEdits, layoutEdits, mayJoin, neededImports, optimizeEdits, readFacts, readImports, replaced, rowOf, sortedEdits, useCodeStyle };
