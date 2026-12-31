'use strict';

// Download JDK… (src/java/jdk-catalog.js, src/java/jdk-install.js) against a stand-in for the list and for the vendors. Nothing is asked of a real server.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');
const { createJdkCatalog, jdkFolder } = require('../src/java/jdk-catalog');
const { installJdk, whyNot } = require('../src/java/jdk-install');
const { registerJdkDownload } = require('../src/java/jdk-download-vscode');
const { tarCommand } = require('../scripts/java-provision');

const id = name => crypto.createHash('md5').update(name).digest('hex');
const build = (distribution, major, version, more = {}) => ({ id: id(distribution + version), distribution, major_version: major, jdk_version: major, java_version: version, latest_build_available: true, size: 200_000_000, ...more });
const LISTS = {
  25: [build('zulu', 25, '25.0.5.1+2'), build('temurin', 25, '25.0.5.1+2'), build('oracle_open_jdk', 25, '25.0.2+10'), build('corretto', 25, '25.0.5.1+2'), build('jetbrains', 25, '25.0.5.1+635102'), build('sap_machine', 25, '25.0.5.1'), build('microsoft', 25, '25.0.5.1+1', { latest_build_available: false }),
    build('graalvm_community', 25, '25.4.4.1', { latest_build_available: false }), build('graalvm_community', 25, '25.0.5.1'), build('graalvm_community', 25, '25.0.2', { latest_build_available: false }), build('semeru', 25, '25.0.4', { latest_build_available: false }), build('semeru', 25, '25.0.5', { latest_build_available: false })],
  8: [build('temurin', 8, '8.0.492+9'), build('liberica', 8, '8.0.482+10'), build('liberica', 8, '8.0.492+10'), { ...build('zulu', 8, '8.0.492+9'), id: '../../x' }],
  7: [build('zulu', 7, '7.0.352')], 27: []
};
const majors = [[7, 'LTS'], [25, 'LTS'], [27, 'STS'], [8, 'LTS']].map(([major_version, term_of_support]) => ({ major_version, term_of_support }));
function server(more = {}) {
  const asked = [];
  const fetch = async address => {
    asked.push(address); const url = new URL(address), answer = value => value === undefined ? new Response('no', { status: 404 }) : typeof value === 'string' || value instanceof Uint8Array ? new Response(value) : Response.json(value);
    if (address in more) { const value = more[address]; return value instanceof Error ? Promise.reject(value) : answer(value); }
    if (url.pathname.endsWith('/major_versions')) return answer({ result: majors });
    if (url.pathname.endsWith('/packages')) return answer({ result: LISTS[url.searchParams.get('version')] });
    return answer(undefined);
  };
  return { fetch, asked, options: { fetch, platform: 'win32', arch: 'x64' } };
}
const API = 'https://api.foojay.io/disco/v3.0/', details = (name, value) => ({ [API + 'ids/' + id(name)]: { result: [value] } });

test('the list has the newest build of each vendor for every version from Java 8 on', async () => {
  const s = server(), catalog = createJdkCatalog(s.options), versions = await catalog.list();
  assert.deepEqual(versions.map(one => [one.major, one.isLts]), [[25, true], [8, true]]);
  assert.deepEqual(versions[0].jdks.map(jdk => [jdk.vendor, jdk.version, jdk.folder]), [['Oracle OpenJDK', '25.0.2', 'openjdk-25.0.2'], ['Amazon Corretto', '25.0.5.1', 'corretto-25.0.5.1'], ['Azul Zulu', '25.0.5.1', 'azul-25.0.5.1'],
    ['Eclipse Temurin', '25.0.5.1', 'temurin-25.0.5.1'], ['GraalVM Community Edition', '25.0.5.1', 'graalvm-ce-25.0.5.1'], ['IBM Semeru', '25.0.5', 'semeru-25.0.5'], ['Microsoft OpenJDK', '25.0.5.1', 'ms-25.0.5.1'], ['SAP SapMachine', '25.0.5.1', 'sapmachine-25.0.5.1']]);
  // One of the two is newer, and an identifier that is none is not used.
  assert.deepEqual(versions[1].jdks.map(jdk => `${jdk.vendor} ${jdk.version}`), ['BellSoft Liberica 8.0.492', 'Eclipse Temurin 8.0.492']);
  const query = new URL(s.asked.find(address => address.includes('/packages?version=25'))).searchParams; assert.deepEqual(['operating_system', 'architecture', 'archive_type', 'package_type', 'release_status'].map(name => query.get(name)), ['windows', 'x64', 'zip', 'jdk', 'ga']);
  // It is kept for an hour.
  const before = s.asked.length; assert.equal(await catalog.list(), versions); assert.equal(s.asked.length, before);
});

test('other systems ask for their own archives, and one without builds says so', async () => {
  const s = server(); await createJdkCatalog({ ...s.options, platform: 'linux', arch: 'arm64' }).list(); const query = new URL(s.asked.find(address => address.includes('/packages?'))).searchParams;
  assert.deepEqual(['operating_system', 'architecture', 'archive_type', 'lib_c_type'].map(name => query.get(name)), ['linux', 'aarch64', 'tar.gz', 'glibc']);
  await assert.rejects(createJdkCatalog({ ...s.options, arch: 'ia32' }).list(), /Windows, macOS and Linux on x64 and ARM64/u);
  const down = server({ [API + 'major_versions?ea=false&ga=true&maintained=true&include_versions=false']: Object.assign(TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }) });
  await assert.rejects(createJdkCatalog(down.options).list(), /could not be loaded\. ENOTFOUND/u);
});

test('the checksum comes from the list, from the address it names, or from the vendor', async () => {
  const sum = 'a'.repeat(64), s = server({
    ...details('temurin25.0.5.1+2', { direct_download_uri: 'https://github.com/adoptium/temurin25-binaries/releases/download/x/jdk.zip', checksum: sum.toUpperCase(), checksum_type: 'sha256' }),
    ...details('microsoft25.0.5.1+1', { direct_download_uri: 'https://aka.ms/download-jdk/ms.zip', checksum: '', checksum_uri: 'https://aka.ms/download-jdk/ms.zip.sha256sum.txt' }), 'https://aka.ms/download-jdk/ms.zip.sha256sum.txt': `${'b'.repeat(64)}  ms.zip\n`,
    ...details('corretto25.0.5.1+2', { direct_download_uri: 'https://corretto.aws/downloads/resources/25/corretto.zip', checksum: '', checksum_uri: '' }), 'https://corretto.aws/downloads/latest_sha256/amazon-corretto-25-x64-windows-jdk.zip': 'c'.repeat(64),
    ...details('sap_machine25.0.5.1', { direct_download_uri: 'https://github.com/SAP/SapMachine/releases/download/s/sap_bin.zip' }), 'https://github.com/SAP/SapMachine/releases/download/s/sap_bin.sha256.txt': `${'d'.repeat(64)} *sap_bin.zip`,
    ...details('liberica8.0.492+10', { direct_download_uri: 'https://github.com/bell-sw/Liberica/releases/download/8/liberica.zip', checksum: 'e'.repeat(40), checksum_type: 'sha1' }) });
  const catalog = createJdkCatalog(s.options); await assert.rejects(catalog.resolve(id('temurin25.0.5.1+2')), /Choose a JDK of the list/u); await catalog.list();
  const of = async name => { const found = await catalog.resolve(id(name)); return [found.vendor, found.kind, found.checksum[0]]; };
  assert.deepEqual(await of('temurin25.0.5.1+2'), ['Eclipse Temurin', 'sha256', 'a']); assert.deepEqual(await of('microsoft25.0.5.1+1'), ['Microsoft OpenJDK', 'sha256', 'b']); assert.deepEqual(await of('corretto25.0.5.1+2'), ['Amazon Corretto', 'sha256', 'c']);
  assert.deepEqual(await of('sap_machine25.0.5.1'), ['SAP SapMachine', 'sha256', 'd']); assert.deepEqual(await of('liberica8.0.492+10'), ['BellSoft Liberica', 'sha1', 'e']);
});

test('an address that is not one of the vendor, and a file without a checksum, are refused', async () => {
  const bad = ['http://github.com/adoptium/x.zip', 'https://github.com/other/x.zip', 'https://github.com.example.invalid/adoptium/x.zip', 'https://user@github.com/adoptium/x.zip', 'https://github.com:8443/adoptium/x.zip', undefined];
  for (const address of bad) { const catalog = createJdkCatalog(server(details('temurin25.0.5.1+2', { direct_download_uri: address, checksum: 'a'.repeat(64) })).options); await catalog.list(); await assert.rejects(catalog.resolve(id('temurin25.0.5.1+2')), /not one of Eclipse Temurin/u, String(address)); }
  for (const more of [{ checksum: '' }, { checksum: 'none' }, { checksum: 'abc' }, { checksum: '', checksum_uri: 'https://example.invalid/sum' }]) {
    const catalog = createJdkCatalog(server(details('temurin25.0.5.1+2', { direct_download_uri: 'https://github.com/adoptium/x.zip', ...more })).options); await catalog.list(); await assert.rejects(catalog.resolve(id('temurin25.0.5.1+2')), /checksum/u, JSON.stringify(more));
  }
});

test('a folder is offered below .jdks, with a number where the name is taken', () => {
  const taken = new Set(['temurin-25.0.5.1', 'temurin-25.0.5.1-1'].map(name => path.join('home', '.jdks', name)));
  assert.equal(jdkFolder('home', 'ms-25', file => taken.has(file)), path.join('home', '.jdks', 'ms-25')); assert.equal(jdkFolder('home', 'temurin-25.0.5.1', file => taken.has(file)), path.join('home', '.jdks', 'temurin-25.0.5.1-2'));
});

const isWindows = process.platform === 'win32', java = isWindows ? 'java.exe' : 'java';
function archive(t, tree) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-jdk-')); t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const inside = path.join(work, 'in'); for (const [name, text] of Object.entries(tree)) { const file = path.join(inside, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  const file = path.join(work, isWindows ? 'made.zip' : 'made.tar.gz'); execFileSync(tarCommand(), ['-a', '-cf', file, ...fs.readdirSync(inside)], { cwd: inside, windowsHide: true });
  const bytes = fs.readFileSync(file), jdk = { vendor: 'Eclipse Temurin', version: '25.0.5.1', url: 'https://github.com/adoptium/jdk.zip', kind: 'sha256', checksum: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
  return { work, jdk, bytes, homes: path.join(work, 'jdks 가ก'), fetch: async () => new Response(bytes, { headers: { 'content-length': String(bytes.length) } }) };
}
const TREE = { 'jdk-25.0.5.1+2/release': 'JAVA_VERSION="25.0.5.1"\n', [`jdk-25.0.5.1+2/bin/${java}`]: 'x'.repeat(5000), 'jdk-25.0.5.1+2/legal/LICENSE': 'text' };

test('a JDK is checked and unpacked into the chosen folder itself, and nothing else is left', async t => {
  const a = archive(t, TREE), told = [], target = path.join(a.homes, 'temurin-25.0.5.1');
  assert.equal(await installJdk(a.jdk, target, { fetch: a.fetch, onProgress: (text, share) => told.push([text, share]) }), target);
  assert.deepEqual(fs.readdirSync(target).sort(), ['bin', 'legal', 'release']); assert.deepEqual(fs.readdirSync(a.homes), ['temurin-25.0.5.1']);
  assert.deepEqual(told[0], ['Downloading Eclipse Temurin 25.0.5.1', 0]); assert.match(told[1][0], /^Downloading Eclipse Temurin 25\.0\.5\.1: \d+ MB of \d+ MB$/u); assert.deepEqual(told.at(-1), ['Unpacking Eclipse Temurin 25.0.5.1', 100]);
  // An empty folder is taken as well.
  const empty = path.join(a.homes, 'empty'); fs.mkdirSync(empty); assert.equal(await installJdk(a.jdk, empty, { fetch: a.fetch }), empty); assert.ok(fs.existsSync(path.join(empty, 'release')));
  await assert.rejects(installJdk(a.jdk, target, { fetch: a.fetch }), /not empty/u);
});

test('a wrong file, one without a JDK, a refusal and a cancelled download leave nothing behind', async t => {
  const a = archive(t, TREE), b = archive(t, { 'notes/one.txt': 'x', 'other/two.txt': 'y' }), target = path.join(a.homes, 'x'), left = () => fs.existsSync(a.homes) ? fs.readdirSync(a.homes) : [];
  await assert.rejects(installJdk({ ...a.jdk, checksum: '0'.repeat(64) }, target, { fetch: a.fetch }), /not the one that its checksum names/u); assert.deepEqual(left(), []);
  await assert.rejects(installJdk(b.jdk, target, { fetch: b.fetch }), /does not contain a JDK/u); assert.deepEqual(left(), []);
  await assert.rejects(installJdk(a.jdk, target, { fetch: async () => new Response('gone', { status: 410 }) }), /github\.com answered 410/u); assert.deepEqual(left(), []);
  const controller = new AbortController(); await assert.rejects(installJdk(a.jdk, target, { signal: controller.signal, fetch: async (_, { signal }) => { controller.abort(); signal.throwIfAborted(); } }), { name: 'AbortError' }); assert.deepEqual(left(), []);
});

test('what can be entered as a folder', t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-jdk-')); t.after(() => fs.rmSync(work, { recursive: true, force: true })); fs.writeFileSync(path.join(work, 'file'), '');
  assert.equal(whyNot(path.join(work, 'new')), undefined); assert.match(whyNot(' '), /Enter the folder/u); assert.match(whyNot('jdks/x'), /whole path/u); assert.match(whyNot(path.join(work, 'a?')), /whole path/u); assert.match(whyNot(path.join(work, 'file')), /a file with this name/u); assert.match(whyNot(work), /not empty/u);
});

function commands(t, { trusted = true, ...more } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-jdk-')); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const seen = { asked: [], told: [], published: [], logged: [] }, registered = new Map(), source = { handlers: [], isCancellationRequested: false, onCancellationRequested(handler) { this.handlers.push(handler); return { dispose() {} }; } };
  const vscode = { ProgressLocation: { Notification: 15 }, Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, workspace: { isTrusted: trusted },
    window: { async showOpenDialog(options) { seen.asked.push(options); return seen.picked && [{ scheme: 'file', fsPath: seen.picked }]; }, withProgress(options, run) { seen.options = options; return run({ report: value => seen.told.push(value) }, source); } },
    commands: { registerCommand(name, run) { registered.set(name, run); return { dispose() {} }; } } };
  registerJdkDownload(vscode, { home, output: { appendLine: line => seen.logged.push(line) }, publish: async made => { seen.published.push(made); return { name: '25', path: made }; }, ...more });
  return { home, seen, cancel: () => source.handlers.forEach(run => run()), run: (name, request) => registered.get('rocketbrain.java.jdkDownload.' + name)(request) };
}

test('the dialog gets the list with free folders, and what a folder lacks', async t => {
  const c = commands(t, { catalog: createJdkCatalog(server().options) }); fs.mkdirSync(path.join(c.home, '.jdks', 'temurin-8.0.492'), { recursive: true });
  const [newest, oldest] = await c.run('list'); assert.deepEqual([newest.major, newest.jdks.length, newest.jdks[0].location], [25, 8, path.join(c.home, '.jdks', 'openjdk-25.0.2')]);
  assert.deepEqual(oldest.jdks.map(jdk => path.basename(jdk.location)), ['liberica-8.0.492', 'temurin-8.0.492-1']); assert.deepEqual(Object.keys(oldest.jdks[0]), ['id', 'vendor', 'version', 'size', 'location']);
  assert.equal(await c.run('check', { folder: oldest.jdks[0].location }), ''); assert.match(await c.run('check', { folder: 'x' }), /whole path/u); assert.match(await c.run('check'), /Enter the folder/u);
  // The folder that is offered does not exist yet, so the choice begins at the nearest one that does.
  assert.equal(await c.run('browse', { folder: path.join(c.home, '.jdks', 'new', 'one') }), undefined); assert.deepEqual([c.seen.asked[0].defaultUri.fsPath, c.seen.asked[0].canSelectFolders, c.seen.asked[0].canSelectFiles], [path.join(c.home, '.jdks'), true, false]);
  c.seen.picked = c.home; assert.equal(await c.run('browse', { folder: 'x' }), c.home); assert.equal(c.seen.asked[1].defaultUri.fsPath, c.home);
});

test('a download shows how far it is, can be cancelled, and gives the new JDK to the list of SDKs', async t => {
  let go; const catalog = { list: async () => [], resolve: async (id, signal) => { signal.throwIfAborted(); if (id === 'bad') throw Error('Choose a JDK of the list.'); return { id, url: 'https://github.com/adoptium/jdk.zip' }; } };
  const install = async (jdk, folder, { signal, onProgress }) => { onProgress('Downloading', 0); onProgress('Downloading', 40); onProgress('Unpacking', 100); if (jdk.id === 'slow') await new Promise((_, reject) => { go = true; signal.addEventListener('abort', () => reject(signal.reason)); }); return folder; };
  const c = commands(t, { catalog, install }), folder = path.join(c.home, 'one');
  assert.deepEqual(await c.run('install', { id: 'one', folder }), { name: '25', path: folder }); assert.deepEqual(c.seen.published, [folder]); assert.deepEqual(c.seen.told, [{ message: 'Downloading', increment: 0 }, { message: 'Downloading', increment: 40 }, { message: 'Unpacking', increment: 60 }]);
  assert.deepEqual([c.seen.options.title, c.seen.options.cancellable, c.seen.logged], ['Download JDK', true, ['Download JDK: https://github.com/adoptium/jdk.zip']]);
  const slow = c.run('install', { id: 'slow', folder }); while (!go) await new Promise(setImmediate); await assert.rejects(c.run('install', { id: 'one', folder }), /being downloaded already/u); c.cancel(); assert.equal(await slow, undefined); assert.equal(c.seen.published.length, 1);
  await assert.rejects(c.run('install', { id: 'bad', folder }), /Choose a JDK/u); await assert.rejects(c.run('install', { id: 'one', folder: c.home + '?' }), /whole path/u);
  await assert.rejects(commands(t, { trusted: false, catalog, install }).run('install', { id: 'one', folder }), /Trust this workspace/u);
});
