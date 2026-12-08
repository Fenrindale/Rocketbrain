'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const { source } = require('../desktop/windows-x64.json');
const { queryPrefix } = require('../desktop/db-ddl-tab-label.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;

test('pinned Code OSS URI preserves DDL profile query and session fragment', { skip: !checkout }, async () => {
  const esbuild = require('esbuild');
  const readPinnedSource = relative => execFileSync('git',
    ['-C', checkout, 'show', `${source.codeOssCommit}:${relative}`], { encoding: 'utf8' });
  const built = await esbuild.build({
    entryPoints: ['src/vs/base/common/uri.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    plugins: [{ name: 'pinned-codeoss-source', setup(build) {
      build.onResolve({ filter: /^(\.|src\/vs\/)/ }, args => {
        const relative = args.kind === 'entry-point' ? args.path :
          path.posix.normalize(path.posix.join(path.posix.dirname(args.importer), args.path));
        return { path: relative.replace(/\.js$/, '.ts'), namespace: 'pinned' };
      });
      build.onLoad({ filter: /.*/, namespace: 'pinned' }, args => ({
        contents: readPinnedSource(args.path), loader: 'ts',
      }));
    } }],
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(module, module.exports, require);
  const { URI } = module.exports;
  for (const profile of ['RB Maria Page 01566', '%', '&', '#', '서울 %&#']) {
    const first = URI.from({
      scheme: 'rocketbrain-object-source',
      path: `/Database/${profile}/rocketbrain_fixture/tables/departments`,
      query: queryPrefix + profile,
      fragment: 'session-1',
    });
    const second = first.with({ fragment: 'session-2.plain' });
    const restored = URI.parse(first.toString());
    assert.equal(restored.query, queryPrefix + profile);
    assert.equal(restored.path, first.path);
    assert.equal(restored.fragment, 'session-1');
    assert.equal(URI.parse(second.toString()).fragment, 'session-2.plain');
    assert.notEqual(first.toString(), second.toString());
  }
});
