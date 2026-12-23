'use strict';
const { lexJava, parseJavaTokens, matching } = require('../spring/java');

const QUERY_CALLS = new Set(['createQuery', 'createNativeQuery']);
// Without one of these words there is no query to look for in a file: they are the annotations, the calls and the Spring Data repositories.
const QUERY_WORDS = new Set([...QUERY_CALLS, 'NamedQuery', 'NamedNativeQuery', 'Query', 'JpaRepository', 'Repository', 'CrudRepository', 'ListCrudRepository', 'PagingAndSortingRepository', 'ListPagingAndSortingRepository']);
const CONTRIBUTOR = 'org.hibernate.boot.model.FunctionContributor';

// What a Java file { uri, text } says is kept as long as its object is. Who keeps the objects of the files that did not change
// pays for the edited file alone. The kept answers are shared: whoever has to change one works on a copy of it.
const kept = new WeakMap();

function sourceOf(file) {
  let source = kept.get(file);
  if (source?.text !== file.text || source.uri !== file.uri) kept.set(file, source = { uri: file.uri, text: file.text });
  return source;
}
/** The tokens without the bodies of the methods, whose braces stay. */
function withoutBodies(tokens, types) {
  const at = new Map(tokens.map((token, index) => [token.start, index])), closes = new Map(), left = [];
  for (const type of types) for (const method of type.methods) {
    let body = matching(tokens, at.get(method.start) + 1) + 1;
    while (body < tokens.length && tokens[body].text !== '{' && tokens[body].text !== ';') body++;
    if (tokens[body]?.text === '{') closes.set(body, matching(tokens, body));
  }
  for (let index = 0; index < tokens.length; index++) { left.push(tokens[index]); if (closes.get(index) > index) index = closes.get(index) - 1; }
  return left;
}
/**
 * The parsed file with its tokens. A body is read only for the queries it makes and for the functions it adds to Hibernate, and most of the
 * code stands in bodies: where they have neither, their tokens are not kept.
 */
function parsedJava(file) {
  const source = sourceOf(file);
  if (source.parsed) return source.parsed;
  const lexical = source.lexical || lexJava(file.text), { tokens } = lexical, parsed = parseJavaTokens(file, lexical);
  source.lexical = undefined;
  source.hasQueries = tokens.some(token => QUERY_WORDS.has(token.text));
  source.readsBodies = tokens.some(token => QUERY_CALLS.has(token.text)) || parsed.types.some(type => type.superTypes.includes(CONTRIBUTOR));
  return source.parsed = { ...parsed, tokens: source.readsBodies ? tokens : withoutBodies(tokens, parsed.types) };
}
/** The file as a model shows it, { uri, text } and nothing else, always the same object for the same file. */
function plainFile(file) {
  const source = sourceOf(file);
  if (!source.plain) kept.set(source.plain = { uri: file.uri, text: file.text }, source);
  return source.plain;
}
/** Whether a query may be declared or made in the file. */
function hasQueries(file) { parsedJava(file); return sourceOf(file).hasQueries; }
/** The code that the rest of the project can see: all but the bodies of the methods. Nothing where the bodies count too. */
function outlineOf(file) {
  const { tokens, issues } = parsedJava(file), source = sourceOf(file);
  return source.outline ??= source.readsBodies ? '' : [...issues, ...tokens.map(token => token.text)].join('\0');
}
/** Whether the offset lies between the quotes of a string or text block. */
function insideString(file, offset) {
  const source = sourceOf(file), { tokens } = source.lexical ||= lexJava(file.text);
  return tokens.some(token => token.start < offset && offset < token.end && (token.kind === 'string' || token.kind === 'text-block'));
}

module.exports = { parsedJava, plainFile, hasQueries, outlineOf, insideString };
