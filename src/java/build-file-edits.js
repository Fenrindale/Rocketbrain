'use strict';

// What is written into a pom.xml or a build script (docs/desktop-05770-build-files.md): a dependency, a plugin and the like, in the layout of the
// file. Text only. Create Test, Generate and the quick fixes of an unknown class all write with this.

const { child, children, eolOf, indentAt, lineStart, readXml, wordIn, xml } = require('./pom-text');
const { lexJava } = require('../spring/java');

const BUILD_FILE = /^(?:pom\.xml|build\.gradle(?:\.kts)?)$/iu;
const isWhole = node => node.isClosed && node.children.every(isWhole);
/** The project of a pom.xml, undefined for a text that is not finished or none. */
function wholeProject(text) {
  const document = readXml(text), [project, ...more] = document.root.children;
  return project?.name === 'project' && !more.length && isWhole(project) && !project.isEmpty ? { document, project } : undefined;
}
/** How deep one step goes in this file. */
function stepOf(text, project) {
  const first = project.children.find(item => item.name !== 'modelVersion'); return first && indentAt(text, first.start).slice(indentAt(text, project.start).length) || '    ';
}
/** An element as [name, text] or [name, [elements]]. An empty text is a place for the caret. */
function linesOf([name, content], indent, step) {
  return Array.isArray(content) ? [`${indent}<${name}>`, ...content.flatMap(item => linesOf(item, indent + step, step)), `${indent}</${name}>`] : [`${indent}<${name}>${xml(content)}</${name}>`];
}

/**
 * The change that puts an element into the project, below the elements of `names`; those that are not there are made. near: where the caret is.
 * In the list that is there the element goes before the one behind the caret, else to its end. Answers { start, end, text, select }, where
 * select is the place of the caret in the changed text: in the first empty element, else behind the new one. undefined for a text that is not finished.
 */
function elementEdit(text, names, element, { near } = {}) {
  const whole = wholeProject(text); if (!whole) return undefined;
  const eol = eolOf(text), step = stepOf(text, whole.project); let holder = whole.project, depth = 0;
  for (let next; depth < names.length && (next = child(holder, names[depth])); depth++) holder = next;
  const base = indentAt(text, holder.start), missing = names.slice(depth), made = missing.reduceRight((inner, name) => [name, [inner]], element), lines = linesOf(made, base + step, step).join(eol);
  const placed = (start, end, before, after) => {
    const whole = before + lines + after, own = linesOf(element, base + step.repeat(missing.length + 1), step).join(eol), from = before.length + lines.indexOf(own), empty = /<([\w.-]+)><\/\1>/u.exec(own);
    return { start, end, text: whole, select: start + from + (empty ? empty.index + empty[1].length + 2 : own.length) };
  };
  if (holder.isEmpty) return placed(holder.start, holder.end, `${text.slice(holder.start, holder.end).replace(/\s*\/>$/u, '>')}${eol}`, `${eol}${base}</${holder.name}>`);
  const before = !missing.length && near !== undefined && holder.open <= near && near <= holder.close ? holder.children.find(item => item.start >= near) : undefined;
  const at = before ? before.start : holder.close, begin = lineStart(text, at);
  if (!text.slice(begin, at).trim()) return placed(begin, begin, '', eol);
  return placed(at, at, eol, before ? `${eol}${indentAt(text, at)}` : `${eol}${base}`);
}

/** A dependency as an element. What is empty is left out, but `blank` keeps places to be filled in. */
const dependencyElement = ({ group, artifact, version, type, classifier, scope }, { blank = [] } = {}) => ['dependency', [['groupId', group], ['artifactId', artifact], ['version', version], ['type', type === 'jar' ? '' : type], ['classifier', classifier], ['scope', scope]]
  .map(([name, value]) => [name, value ?? '']).filter(([name, value]) => value || blank.includes(name))];
const dependenciesOf = (project, isManaged) => children(child(isManaged ? child(project, 'dependencyManagement') : project, 'dependencies'), 'dependency');

/** The change that gives a pom.xml a dependency, undefined when it has it already. The version is left out when the file itself manages one. */
function pomDependencyEdit(text, wanted, { near, isManaged = false } = {}) {
  const whole = wholeProject(text); if (!whole) return undefined;
  const { document, project } = whole, isIt = node => wordIn(document, node, 'groupId') === wanted.group && wordIn(document, node, 'artifactId') === wanted.artifact && (wordIn(document, node, 'type') || 'jar') === (wanted.type || 'jar') && wordIn(document, node, 'classifier') === (wanted.classifier ?? '');
  if (dependenciesOf(project, isManaged).some(isIt)) return undefined;
  const known = !isManaged && dependenciesOf(project, true).some(isIt);
  return elementEdit(text, [...isManaged ? ['dependencyManagement'] : [], 'dependencies'], dependencyElement(known ? { ...wanted, version: '' } : wanted), { near });
}

/**
 * The change that gives a build script a dependency: { group, artifact, version } or { project: ':name' }. undefined when the script names it
 * already or can't be read.
 */
function gradleDependencyEdit(text, wanted, configuration, isKotlin) {
  const { tokens, issues } = lexJava(text), eol = eolOf(text), quote = value => isKotlin ? `"${value}"` : `'${value}'`; let depth = 0;
  const named = wanted.project ? `project(${quote(wanted.project)})` : quote([wanted.group, wanted.artifact, wanted.version].filter(Boolean).join(':')), line = isKotlin ? `${configuration}(${named})` : `${configuration} ${named}`;
  const isIt = (token, index) => typeof token.value === 'string' && (wanted.project ? token.value === wanted.project && tokens.slice(Math.max(0, index - 4), index).some(item => item.text === 'project') : token.value === `${wanted.group}:${wanted.artifact}` || token.value.startsWith(`${wanted.group}:${wanted.artifact}:`));
  if (issues.length || tokens.some(isIt)) return undefined;
  for (const [index, token] of tokens.entries()) {
    if (!depth && token.text === 'dependencies' && tokens[index + 1]?.text === '{') {
      let end = index + 2, nesting = 1; for (; end < tokens.length; end++) { if (tokens[end].text === '{') nesting++; else if (tokens[end].text === '}' && !--nesting) break; }
      if (!tokens[end]) return undefined;
      const at = tokens[end].start, begin = lineStart(text, at), base = indentAt(text, token.start), isOwnLine = !text.slice(begin, at).trim(), next = tokens[index + 2], step = end > index + 2 && lineStart(text, next.start) !== lineStart(text, token.start) ? indentAt(text, next.start) : `${base}    `;
      return isOwnLine ? { start: begin, end: begin, text: `${step}${line}${eol}` } : { start: at, end: at, text: `${eol}${step}${line}${eol}${base}` };
    }
    if (token.text === '{') depth++; else if (token.text === '}') depth--;
  }
  return { start: text.length, end: text.length, text: `${text && !text.endsWith('\n') ? eol : ''}${eol}dependencies {${eol}    ${line}${eol}}${eol}` };
}

module.exports = { BUILD_FILE, dependencyElement, elementEdit, gradleDependencyEdit, pomDependencyEdit, wholeProject };
