'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
if (!process.env.ROCKETBRAIN_VSCODE ||
    path.basename(process.env.ROCKETBRAIN_VSCODE).toLowerCase() !== 'rocketbrain.exe' ||
    !fs.existsSync(process.env.ROCKETBRAIN_VSCODE)) {
  throw new Error('Set ROCKETBRAIN_VSCODE to an installed Rocketbrain.exe to test the VSIX in the supported standalone host.');
}
const yauzl = createRequire(require.resolve('@vscode/vsce/package.json'))('yauzl');
const archive = path.resolve(process.argv[2] || path.join(root, `${manifest.name}-${manifest.version}.vsix`));
const parent = path.join(root, '.vscode-test', 'packages');
fs.mkdirSync(parent, { recursive: true });
const destination = fs.mkdtempSync(path.join(parent, `${manifest.version}-`));
const expected = new Set(['[Content_Types].xml', 'extension.vsixmanifest', ...[
  'package.json', 'readme.md', 'NOTICE.txt', 'THIRD-PARTY-LICENSES.txt',
  'dist/java-quality-gate.js', 'dist/ide-mcp-server.js',
  'dist/extension.js', 'dist/engine-install-worker.js', 'dist/library-search-worker.js', 'dist/worker.js', 'dist/sqlite-edit-worker.js', 'dist/sqlite-console-worker.js', 'dist/http-script-worker.js', 'dist/sql-wasm.wasm', 'dist/results.js', 'dist/results.css', 'dist/data-compare.js', 'dist/data-compare.css',
  'dist/java-inspections.json', 'dist/java-layout.json', 'dist/java-async/TaskTrace.java', 'dist/java-async/ReactorTaskTrace.java',
  'dist/spring-registration/RegistrationTrace.java', 'dist/spring-registration/BootServletRegistrationTrace.java',
  'dist/java-debug/LocalValueInspection.java', 'dist/java-debug/CoroutineFrameWatch.java',
  'dist/java-debug/KotlinWatchEvaluation.java',
  'dist/java-debug/KotlinLocalAssignment.java', 'dist/java-debug/KotlinObjectFields.java', 'dist/java-debug/KotlinFieldAccess.java',
  'dist/java-debug/KotlinFieldValues.java',
  'dist/java-debug/KotlinCollectionInspection.java',
  'dist/java-debug/JvmStringPages.java', 'dist/java-debug/ForcedExecution.java', 'dist/java-debug/DebugWindowRequests.java', 'dist/java-debug/BreakpointActions.java',
  'dist/android-debug/AndroidBreakpoint.java',
  'dist/ios-debug/simulator_lldb.py',
  'dist/java-debug/KmpClassLines.java', 'dist/java-debug/KotlinLineBreakpoints.java',
  'themes/rocketbrain-dark.json', 'media/rocketbrain.svg', 'media/duckdb.tmLanguage.json', 'media/sqlite.tmLanguage.json', 'media/jdbc.tmLanguage.json',
  'media/scala.tmLanguage.json', 'media/jpql.tmLanguage.json', 'media/java-regex.tmLanguage.json',
  'media/http.tmLanguage.json', 'media/http-answer-json.tmLanguage.json', 'media/http-answer-xml.tmLanguage.json', 'media/http-answer-html.tmLanguage.json', 'media/http-language-configuration.json',
  'media/http-examples/get-requests.http', 'media/http-examples/graphql-requests.http', 'media/http-examples/guest.json', 'media/http-examples/http-client.env.json', 'media/http-examples/post-requests.http', 'media/http-examples/requests-with-authorization.http', 'media/http-examples/requests-with-include.http', 'media/http-examples/requests-with-loop.http', 'media/http-examples/requests-with-tests.http', 'media/http-examples/response-presentations.http', 'media/http-examples/websocket-requests.http', 'media/http-examples/whats-new.http'
].map(file => `extension/${file}`)]);

async function extract() {
  const seen = new Set();
  await new Promise((resolve, reject) => {
    yauzl.open(archive, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error);
      let failed = false;
      const fail = error => { if (!failed) { failed = true; zip.close(); reject(error); } };
      zip.on('error', fail);
      zip.on('entry', entry => {
        const target = path.resolve(destination, entry.fileName);
        const maximumMiB = entry.fileName === 'extension/dist/extension.js' ? 32 : 16;
        if (!expected.has(entry.fileName) || seen.has(entry.fileName) || !target.startsWith(destination + path.sep) || entry.uncompressedSize > maximumMiB * 1024 * 1024 || ((entry.externalFileAttributes >>> 16) & 0xF000) === 0xA000) return fail(new Error(`Invalid VSIX payload: ${entry.fileName}`));
        seen.add(entry.fileName);
        zip.openReadStream(entry, (error, stream) => {
          if (error) return fail(error);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          const output = fs.createWriteStream(target, { flags: 'wx' });
          stream.on('error', fail); output.on('error', fail);
          output.on('finish', () => { if (!failed) zip.readEntry(); }); stream.pipe(output);
        });
      });
      zip.on('end', () => seen.size === expected.size ? resolve() : reject(new Error('The VSIX is incomplete.')));
      zip.readEntry();
    });
  });
  process.env.ROCKETBRAIN_TEST_EXTENSION_PATH = path.join(destination, 'extension');
  console.log(`Testing the extracted VSIX payload: ${process.env.ROCKETBRAIN_TEST_EXTENSION_PATH}`);
  require('./test-extension');
}
extract().catch(error => { console.error(error); process.exitCode = 1; });
