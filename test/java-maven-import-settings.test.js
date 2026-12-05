'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SaxesParser } = require('saxes');
const { resolveMavenImportSettings } = require('../src/java/maven-import-settings');
const { serverSettings } = require('../src/java/runtime');

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-maven-settings-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-maven-settings-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

function parsedSettings(xml) {
  const parser = new SaxesParser({ xmlns: true });
  const elements = [];
  let current = '', depth = 0, repository = '';
  parser.on('opentag', tag => { depth++; elements.push(tag.local); current = tag.local; });
  parser.on('text', text => {
    if (current === 'localRepository' && depth === 2) repository += text;
  });
  parser.on('closetag', () => { depth--; current = ''; });
  parser.write(xml).close();
  return { elements, repository };
}

test('selected repository overrides only localRepository while keeping the account and mirror settings', t => {
  const root = fixture(t), home = path.join(root, 'home'), storage = path.join(root, 'storage');
  const repository = path.join(root, 'repository'), nextRepository = path.join(root, 'next-repository');
  fs.mkdirSync(home); fs.mkdirSync(repository); fs.mkdirSync(nextRepository);
  const source = path.join(root, 'settings.xml');
  const original = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<settings xmlns="http://maven.apache.org/SETTINGS/1.2.0">' +
    '<servers><server><id>private</id><username>fixture</username><password>test-only</password></server></servers>' +
    '<mirrors><mirror><id>mirror</id><url>https://example.invalid/maven</url></mirror></mirrors>' +
    '<localRepository>old</localRepository></settings>';
  fs.writeFileSync(source, original);
  const first = resolveMavenImportSettings({ userSettings: source,
    localRepository: repository, storagePath: storage, homeDirectory: home });
  const merged = fs.readFileSync(first, 'utf8');
  const parsed = parsedSettings(merged);
  assert.equal(parsed.repository, repository);
  assert.equal(parsed.elements.filter(item => item === 'localRepository').length, 1);
  assert.match(merged, /<servers><server><id>private<\/id>/);
  assert.match(merged, /<mirrors><mirror><id>mirror<\/id>/);
  assert.equal(fs.readFileSync(source, 'utf8'), original);
  assert.equal(serverSettings([], { mavenUserSettings: first }).java.configuration.maven.userSettings, first);
  assert.equal(resolveMavenImportSettings({ userSettings: source,
    localRepository: repository, storagePath: storage, homeDirectory: home }), first);
  const second = resolveMavenImportSettings({ userSettings: source,
    localRepository: nextRepository, storagePath: storage, homeDirectory: home });
  assert.notEqual(second, first);
  assert.equal(parsedSettings(fs.readFileSync(second, 'utf8')).repository, nextRepository);
});

test('default user settings are retained and an empty settings root gets the selected repository', t => {
  const root = fixture(t), home = path.join(root, 'home'), storage = path.join(root, 'storage');
  const repository = path.join(root, 'repository');
  fs.mkdirSync(path.join(home, '.m2'), { recursive: true }); fs.mkdirSync(repository);
  const defaultFile = path.join(home, '.m2', 'settings.xml');
  fs.writeFileSync(defaultFile, '<settings><mirrors><mirror><id>default</id></mirror></mirrors></settings>');
  const output = resolveMavenImportSettings({ localRepository: repository,
    storagePath: storage, homeDirectory: home });
  assert.match(fs.readFileSync(output, 'utf8'), /<id>default<\/id>/);
  assert.equal(parsedSettings(fs.readFileSync(output, 'utf8')).repository, repository);
  fs.rmSync(defaultFile);
  const minimal = resolveMavenImportSettings({ localRepository: repository,
    storagePath: storage, homeDirectory: home });
  assert.equal(parsedSettings(fs.readFileSync(minimal, 'utf8')).repository, repository);
  assert.notEqual(minimal, output);
  fs.writeFileSync(defaultFile, '<settings/>');
  const selfClosing = resolveMavenImportSettings({ localRepository: repository,
    storagePath: storage, homeDirectory: home });
  assert.equal(parsedSettings(fs.readFileSync(selfClosing, 'utf8')).repository, repository);
});

test('unsafe or unreadable Maven settings cannot become an importer overlay', t => {
  const root = fixture(t), storage = path.join(root, 'storage');
  const repository = path.join(root, 'repository'), source = path.join(root, 'settings.xml');
  fs.mkdirSync(repository);
  fs.writeFileSync(source, '<!DOCTYPE settings [<!ENTITY secret SYSTEM "file:///secret">]><settings/>');
  assert.throws(() => resolveMavenImportSettings({ userSettings: source,
    localRepository: repository, storagePath: storage }), /unsupported XML declarations/);
  fs.writeFileSync(source, '<settings><localRepository>a</localRepository><localRepository>b</localRepository></settings>');
  assert.throws(() => resolveMavenImportSettings({ userSettings: source,
    localRepository: repository, storagePath: storage }), /could not be reviewed/);
  assert.throws(() => resolveMavenImportSettings({ localRepository: path.join(root, 'missing'),
    storagePath: storage }), /ENOENT/);
  assert.equal(fs.existsSync(storage), false);
});
