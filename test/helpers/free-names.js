'use strict';
// Which names of a source are bound nowhere in it. Such a name ends the action with a ReferenceError when it is reached, and a test that puts
// its own function in that place does not notice. The parser of esbuild tells: a word of the text that is bound nowhere is taken from a file
// that offers every word.
const esbuild = require('esbuild');

// No name can be one of these.
const reserved = new Set(`arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function
 if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof undefined var void while with yield`.split(/\s+/u));

const options = { bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', outdir: 'out', logLevel: 'silent', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } };

/** The names that stand free in these modules: [[file, names]], for sources of { file: text } and the loader of esbuild. */
async function freeNames(sources, loader = 'ts') {
  const files = Object.keys(sources), words = new Set();
  for (const text of Object.values(sources)) for (const [word] of text.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)) if (!reserved.has(word)) words.add(word);
  const plugin = { name: 'names', setup(build) {
    build.onResolve({ filter: /.*/ }, asked => asked.path === 'every-word' || asked.kind === 'entry-point' ? { path: asked.path, namespace: 'names' } : { external: true });
    build.onLoad({ filter: /.*/, namespace: 'names' }, ({ path: file }) => file === 'every-word'
      ? { contents: [...words].map(word => `export const ${word} = "free name ${word}";`).join('\n'), loader: 'js' } : { contents: sources[files[file]], loader });
  } };
  const made = await esbuild.build({ ...options, entryPoints: files.map((file, index) => ({ in: String(index), out: String(index) })), inject: ['every-word'], plugins: [plugin] });
  return made.outputFiles.map(file => [files[Number(/(\d+)\.js$/u.exec(file.path)[1])], [...new Set([...file.text.matchAll(/"free name ([^"]+)"/gu)].map(([, name]) => name))].sort()]);
}

module.exports = { freeNames, options };
