'use strict';

// What a completed name brings with it in Java, as IntelliJ IDEA 2026.3 writes it (docs/desktop-04880-java-completion.md): the brackets
// of a while, the block of a try, a blank behind a keyword, the semicolon of a statement that is there already. A `$0` is the caret.

const { lexJava } = require('../spring/java');
const { behindName } = require('./anonymous-class');

const HEADS = new Set(['if', 'while', 'for', 'switch', 'synchronized', 'catch']);
const BLOCKS = new Set(['do', 'try', 'finally']);
const ALONE = new Set(['this', 'super', 'null', 'true', 'false', 'boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void']);
/** Annotations of the JDK that need a value. */
const VALUED = new Set(['SuppressWarnings', 'Target', 'Retention', 'Repeatable', 'Generated', 'ConstructorProperties', 'SupportedAnnotationTypes', 'SupportedOptions', 'SupportedSourceVersion']);
const STATEMENT = ['abstract class', 'assert', 'class', 'do', 'enum', 'final', 'for', 'if', 'interface', 'new', 'record', 'return', 'super', 'switch', 'synchronized', 'this', 'throw', 'try', 'var', 'while'];
const PRIMITIVES = ['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void'];
const NO_VALUE = new Set(['return', 'throw', 'new', 'case', 'assert', 'else', 'do', 'instanceof', 'extends', 'implements', 'throws', 'yield', 'final']);
/** Behind these a declaration goes on with a keyword or a type. Behind another word, as behind the type of a field, its name is typed. */
const MODIFIERS = new Set(['abstract', 'default', 'final', 'native', 'private', 'protected', 'public', 'sealed', 'static', 'strictfp', 'synchronized', 'transient', 'volatile']);
/** Empty braces behind the brackets of a class. */
const BRACES = /\s*\{\s*\$\{?0\}?\s*\};?$/u;
const isWord = char => char !== undefined && /[\p{L}\p{N}_$]/u.test(char);

const opening = (tokens, at) => { for (let depth = 0; at >= 0; at--) { const { text } = tokens[at]; if (text === ')' || text === '}' || text === ']') depth++; else if ((text === '(' || text === '{' || text === '[') && !--depth) return at; } return -1; };

/**
 * What the code before a place says of it: whether a statement or an expression begins there, whether the method around it gives
 * nothing back, what may follow the block before it, and whether a member of a class begins there.
 */
function codeBefore(text, start) {
  const { tokens } = lexJava(text.slice(0, start)), last = tokens.length - 1, before = tokens[last]?.text, facts = { isStatement: false, isMember: false, isVoid: false, isSwitch: false, isValue: false, isNamed: false, follows: [] };
  // The brackets that are open at the place, the inmost first.
  const around = []; for (let at = last, depth = 0; at >= 0; at--) { const { text: sign } = tokens[at]; if (sign === ')' || sign === '}') depth++; else if (sign === '(' || sign === '{') { if (depth) depth--; else around.push(at); } }
  const headOf = brace => { let from = brace - 1; while (from >= 0 && ![';', '{', '}'].includes(tokens[from].text)) from--; return tokens.slice(from + 1, brace); };
  const inmost = around[0], head = inmost !== undefined && tokens[inmost].text === '{' ? headOf(inmost) : [], words = head.map(token => token.text);
  const isClass = list => ['class', 'interface', 'enum', 'record'].some(word => { const at = list.indexOf(word); return at >= 0 && list[at - 1] !== '.'; }), isType = isClass(words) || words.includes('new') && words.at(-1) === ')';
  facts.isMember = inmost !== undefined && isType || inmost === undefined && (!tokens.length || before === ';' || before === '}'); facts.isSwitch = words.includes('switch') && !isType;
  // Behind `List<String>` and `int[]` as well, but not behind the `<T>` of a method nor behind an annotation.
  let from = last; for (let depth = 0; from >= 0; from--) { const { text: sign } = tokens[from]; if (/^>+$/u.test(sign)) depth += sign.length; else if (sign === '<') depth--; else if (sign !== '[' && sign !== ']' && !depth) break; }
  const { kind, text: type } = tokens[from] ?? {}; while (tokens[from - 1]?.text === '.') from -= 2; facts.isNamed = facts.isMember && kind === 'id' && !MODIFIERS.has(type) && tokens[from - 1]?.text !== '@';
  for (const brace of around) { if (tokens[brace].text !== '{') continue; const list = headOf(brace).map(token => token.text); if (list.at(-1) === '->' ) break; const open = list.indexOf('('); if (isClass(list)) break; if (open > 0 && !['if', 'for', 'while', 'switch', 'synchronized', 'catch', 'try'].includes(list[0]) && !list.includes('new')) { facts.isVoid = list[open - 2] === 'void' || open === 1 || list.slice(0, open - 1).every(word => ['public', 'private', 'protected'].includes(word)); break; } }
  const isHead = before === ')' && ['if', 'for', 'while'].includes(tokens[opening(tokens, last) - 1]?.text);
  facts.isStatement = !facts.isMember && inmost !== undefined && tokens[inmost].text === '{' && (['{', '}', ';', 'else', 'do', '->'].includes(before) || isHead || before === ':' && facts.isSwitch);
  // Behind a name or a closed bracket an expression is complete; only an operator goes on with it.
  facts.isValue = !facts.isStatement && !facts.isMember && (before === ')' || before === ']' || tokens[last]?.kind === 'id' && !NO_VALUE.has(before)) && inmost !== undefined;
  if (!facts.isMember && (before === '}' || before === ';')) {
    let from = before === '}' ? opening(tokens, last) - 1 : last - 1; if (before === ';') while (from >= 0 && ![';', '{', '}'].includes(tokens[from].text)) from--;
    const starter = before === '}' ? tokens[from]?.text === ')' ? tokens[opening(tokens, from) - 1]?.text : tokens[from]?.text : tokens[from + 1]?.text;
    const elseBefore = before === '}' && starter === 'if' || before === ';' && starter === 'if'; if (elseBefore) facts.follows = ['else']; else if (starter === 'try' || before === '}' && starter === 'catch') facts.follows = ['catch', 'finally']; else if (before === '}' && starter === 'do') facts.follows = ['while'];
  }
  return facts;
}

/** The keywords the engine leaves out: those of an empty place, else behind an if and catch behind a try. */
function missingKeywords({ facts, prefix, there }) {
  const words = [...facts.follows]; if (facts.isValue) words.push('instanceof'); else if (facts.isStatement) words.push(...STATEMENT, ...PRIMITIVES); else if (facts.isMember) { if (!facts.isNamed) words.push('record', 'sealed', 'non-sealed', ...PRIMITIVES); } else words.push('new', 'null', 'super', 'switch', 'this', ...PRIMITIVES);
  return [...new Set(words)].filter(word => word.toLowerCase().startsWith(prefix.toLowerCase()) && !there.has(word));
}

/** The text of a keyword and how much of what stands behind the caret goes with it. */
function keywordText(word, { facts, rest }) {
  const blank = text => ({ text: `${text} `, swallow: rest[0] === ' ' ? 1 : 0 }), isSemi = rest[0] === ';';
  if (facts.isMember && !['static', 'default'].includes(word)) return ALONE.has(word) && word !== 'void' ? { text: word, swallow: 0 } : blank(word);
  if (HEADS.has(word)) return rest[0] === '(' ? { text: `${word} ($0`, swallow: 1 } : { text: `${word} ($0)`, swallow: 0 };
  if (BLOCKS.has(word)) return /^\s*\{/u.test(rest) ? { text: word, swallow: 0 } : { text: `${word} {\n\t$0\n}`, swallow: 0 };
  if (word === 'break' || word === 'continue' || word === 'return' && facts.isVoid) return { text: `${word};`, swallow: isSemi ? 1 : 0 };
  return ALONE.has(word) || word === 'default' && !facts.isSwitch ? { text: word, swallow: 0 } : word === 'default' ? { text: 'default -> ', swallow: 0 } : blank(word);
}

/** What is written of a new object: the engine's brackets, unless the name has brackets or types there already, which stay. */
function creationText(text, rest, chooseType = false) {
  const { types, all } = behindName(rest), hasBrackets = /^\s*\(/u.test(rest.slice(types));
  // Without a target type the first thing to fill is the diamond. Keep
  // explicit type arguments and any constructor arguments already present.
  if (chooseType && !types && /<>\(\)$/u.test(text)) {
    return { text: `${text.slice(0, -4)}<$0>${hasBrackets ? '' : '()'}`, swallow: 0 };
  }
  if (!types && !hasBrackets) return { text: /<>\(\)$/u.test(text) ? `${text.slice(0, -1)}$0)` : text, swallow: 0 };
  const name = types ? text.replace(/(?:<[\s\S]*>)?\(\)$/u, '') + rest.slice(0, types).trim().replace(/[\\$}]/gu, sign => `\\${sign}`) : text.slice(0, -2);
  return hasBrackets && all === types ? { text: name, swallow: types } : { text: `${name}($0)`, swallow: all };
}

/**
 * What is written instead of the text of the engine: { text, swallow }, or nothing where the engine is right. `rest` is what stands
 * behind the name that is completed, `isWanted` whether the type is the one that is expected, `anonymous` what the engine proposes for an
 * anonymous class behind a `new` (anonymousClasses). `isMember` says that a whole method is written, which has an empty line below it;
 * `isAnonymous` that the braces of an anonymous class are, which get their methods behind the completion (anonymous-class.js).
 */
function completedText({ name, kind, text, place, facts, rest, isWanted = false, anonymous }) {
  if (place.kind === 'import') { const plain = kind === 'Keyword' ? `${name} ` : text.replace(/\$\{0:\*\}/u, '').replace(/;$/u, ''); return plain === text ? undefined : { text: plain, swallow: 0 }; }
  if (kind === 'Keyword') return keywordText(name, { facts, rest });
  if (kind === 'Method' || kind === 'Constructor' || kind === 'Class' || kind === 'Interface') {
    // A getter, a setter and an overriding method: what is in their braces is selected.
    const body = /^((?:@Override\s+)?(?:public|protected)[^{]*\{\r?\n\s*)([^$\s][^\r\n]*)(\r?\n\s*\})$/u.exec(text); if (body) return { text: `${body[1]}\${0:${body[2].replace(/[\\$}]/gu, sign => `\\${sign}`)}}${body[3]}`, swallow: 0, isMember: true };
    if (facts.isMember && /^(?:@Override\s|public\s|protected\s)[\s\S]*\}$/u.test(text)) return { text, swallow: 0, isMember: true };
    if (anonymous) {
      // The arguments are Java source, including any literal snippet metacharacters.
      const escape = value => value.replace(/[\\$}]/gu, sign => `\\${sign}`);
      const head = escape(anonymous.head), { types, all, call, hasBody, incomplete } = anonymous.tail ?? behindName(rest, true);
      if (anonymous.isWanted && !hasBody && !incomplete) return { text: `${head}${escape(call)} {\n\t$0\n}`, swallow: all, isAnonymous: true };
      if (hasBody && call !== '()') {
        const open = rest.indexOf('(', types);
        return { text: `${head}${rest.slice(types, open + 1)}$0`, swallow: open + 1 };
      }
      // Of another type only the name comes, with the caret behind its brackets. A class that has its braces already gets another name too.
      return types || /^\s*\(/u.test(rest) ? creationText(`${head}()`, rest) : { text: anonymous.hasArguments ? `${head}($0)` : `${head}()`, swallow: 0 };
    }
    if (/;(?:\$\{0\}|\$0)?$/u.test(text) && rest[0] === ';') return { text, swallow: 1 };
    if (place.kind === 'new') {
      const created = (isWanted ? text : text.replace(BRACES, '')).replace(/<>\(\$(?:0|\{0\})\)$/u, '<>()');
      if (created.endsWith('()')) return creationText(created, rest, !isWanted && (!place.wanted || place.wanted === 'var'));
    }
  }
  if (place.kind === 'annotation' && !text.includes('(')) return { text: VALUED.has(name) && rest[0] !== '(' ? `${text.trimEnd()}($0)` : text.trimEnd(), swallow: 0 };
  return undefined;
}

module.exports = { codeBefore, completedText, isWord, keywordText, missingKeywords };
