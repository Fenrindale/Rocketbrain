'use strict';

// The options of Settings > Editor > Inlay Hints that Rocketbrain keeps itself, with the defaults recorded in IntelliJ IDEA and
// DataGrip 2026.3. The page (desktop/workbench/rocketbrainInlayHintsPage.ts) stores only what differs from them in
// rocketbrain.editor.inlayHints. Rows that Code OSS has a setting for (JavaScript, TypeScript, code lenses) are not here.

const SETTING = 'rocketbrain.editor.inlayHints';

const DEFAULTS = Object.freeze({
  'vision.usages': true, 'vision.inheritors': true, 'vision.author': true,
  // Where the metrics of a declaration stand, and how many of them: beside it, or in a line above it.
  'vision.position': 'right', 'vision.above': 5, 'vision.beside': 5,
  'vision.usages.position': 'default', 'vision.inheritors.position': 'default', 'vision.author.position': 'default',
  'params.java': true, 'params.java.sameName': false, 'params.java.multiple': false, 'params.java.numbered': false,
  'params.java.enum': true, 'params.java.new': true, 'params.java.complex': false, 'params.kotlin': true,
  'types.java.var': false, 'types.java.lambda': true, 'types.java.chains': true, 'types.java.chains.unique': 2,
  'types.kotlin.property': false, 'types.kotlin.local': false, 'types.kotlin.return': false, 'types.kotlin.parameter': false,
});

// Calls that explain themselves get no parameter names: by the names of the parameters, by the method, or by both.
const JAVA_EXCLUDED = Object.freeze([
  '(begin*, end*)', '(start*, end*)', '(first*, last*)', '(first*, second*)', '(from*, to*)', '(min*, max*)', '(key, value)',
  '(format, arg*)', '(message)', '(message, error)', '*Exception', '*.set*(*)', '*.add(*)', '*.set(*,*)', '*.get(*)', '*.create(*)',
  '*.getProperty(*)', '*.setProperty(*,*)', '*.print(*)', '*.println(*)', '*.append(*)', '*.charAt(*)', '*.indexOf(*)', '*.contains(*)',
  '*.startsWith(*)', '*.endsWith(*)', '*.equals(*)', '*.equal(*)', '*.compareTo(*)', '*.compare(*,*)', 'java.lang.Math.*',
  'org.slf4j.Logger.*', '*.singleton(*)', '*.singletonList(*)', '*.Set.of', '*.ImmutableList.of', '*.ImmutableMultiset.of',
  '*.ImmutableSortedMultiset.of', '*.ImmutableSortedSet.of', '*.Arrays.asList',
]);

const POSITIONS = new Set(['default', 'top', 'right']);

function hintOptions(stored) {
  const value = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  const options = { ...DEFAULTS };
  for (const [key, initial] of Object.entries(DEFAULTS)) {
    const own = value[key];
    if (typeof own !== typeof initial) continue;
    if (typeof own === 'number' && !(Number.isInteger(own) && own >= 0 && own <= 100)) continue;
    if (typeof own === 'string' && (!POSITIONS.has(own) || key === 'vision.position' && own === 'default')) continue;
    options[key] = own;
  }
  const excluded = value['params.java.exclude'];
  options['params.java.exclude'] = Array.isArray(excluded) ? excluded.filter(item => typeof item === 'string').slice(0, 1000) : [...JAVA_EXCLUDED];
  return options;
}

const readHintOptions = (vscode, uri) => hintOptions(vscode.workspace.getConfiguration('rocketbrain.editor', uri).get('inlayHints', {}));

const glob = pattern => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);

// "package.Type.method(name, name)", with * for any text and either half left out. A constructor goes by the name of its class.
function exclusion(patterns) {
  const rules = patterns.flatMap(line => {
    const pattern = line.trim(), open = pattern.indexOf('(');
    if (!pattern || open >= 0 && !pattern.endsWith(')')) return [];
    const head = (open < 0 ? pattern : pattern.slice(0, open)).trim(), inner = open < 0 ? undefined : pattern.slice(open + 1, -1).trim();
    if (!head && inner === undefined) return [];
    const names = inner === undefined ? undefined : inner ? inner.split(',').map(name => name.trim()) : [];
    const own = /^\*\.([^.]+)$/.exec(head);
    return [{ method: head ? glob(head) : undefined, inside: head && !head.includes('*') ? `${head}.` : undefined, names: names?.map(glob), count: names?.length,
      // Known from the call alone: "*.name" with nothing said about the parameters but their number.
      simple: own && names?.every(name => name === '*') ? glob(own[1]) : undefined }];
  });
  return {
    // Whether the name of the method and the number of its arguments settle it.
    early: (name, count) => rules.some(rule => rule.simple && rule.count === count && rule.simple.test(name)),
    test: ({ qualified, names }) => rules.some(rule => (!rule.method || rule.method.test(qualified) || rule.inside && qualified.startsWith(rule.inside)) &&
      (!rule.names || rule.count === names.length && rule.names.every((item, index) => item.test(names[index])))),
  };
}

module.exports = { SETTING, DEFAULTS, JAVA_EXCLUDED, hintOptions, readHintOptions, exclusion };
