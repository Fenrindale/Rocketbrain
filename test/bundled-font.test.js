'use strict';

// The editor font that the desktop app brings along: desktop/bundled-font.cjs, rocketbrainFonts.ts and the heights of rocketbrainFontPage.ts.
// With a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the module runs in a browser, with the measuring of its editors.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { transformSync, build } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { family, files, fontAnchor, fontFiles, withFontFiles } = require('../desktop/bundled-font.cjs');

const root = path.join(__dirname, '..'), workbench = path.join(root, 'desktop', 'workbench'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN FONT PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FONT PAGE/mu.exec(read('desktop/workbench/rocketbrainFontPage.ts'))[1];
/** The functions of the page. `shape` is what the browser measures of a font: its ascent and descent at 1000 px, or undefined where nobody can measure. */
const page = shape => new Function('document', `${transformSync(body.replace(/^export /gmu, ''), { loader: 'ts', target: 'es2022' }).code}
  return { lineHeightFactor, lineHeightValue, linePixels, ownFont, orderVariants };`)({ createElement: () => shape ? { getContext: () => ({ measureText: () => ({ fontBoundingBoxAscent: shape[0], fontBoundingBoxDescent: shape[1] }) }) } : {} });

/** The tags of the GSUB table of a WOFF2 file, which holds all tables in one Brotli stream. */
function featuresOf(bytes) {
  const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB'];
  let at = 48, before = 0, gsub; const number = () => { let value = 0; for (;;) { const byte = bytes[at++]; value = value * 128 + (byte & 127); if (!(byte & 128)) return value; } };
  for (let left = bytes.readUInt16BE(12); left > 0; left--) {
    const flags = bytes[at++], name = (flags & 63) === 63 ? bytes.toString('latin1', at, at += 4) : known[flags & 63], plain = number(), isMoved = ['glyf', 'loca'].includes(name) ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const size = isMoved ? number() : plain; if (name === 'GSUB') gsub = before; before += size;
  }
  const tables = zlib.brotliDecompressSync(bytes.subarray(at, at + bytes.readUInt32BE(20))), list = gsub + tables.readUInt16BE(gsub + 6);
  return [...new Set(Array.from({ length: tables.readUInt16BE(list) }, (_, index) => tables.toString('latin1', list + 2 + index * 6, list + 6 + index * 6)))];
}

test('the four faces are the pinned files, the audit knows the same ones, and their license comes along', () => {
  assert.deepEqual(files.map(file => [file.weight, file.style]), [['400', 'normal'], ['700', 'normal'], ['400', 'italic'], ['700', 'italic']]);
  assert.deepEqual(fs.readdirSync(path.join(root, 'desktop', 'fonts')).sort(), files.map(file => file.name).sort());
  const audit = read('scripts/publication-audit.js'); for (const file of files) assert.ok(audit.includes(`['desktop/fonts/${file.name}', '${file.sha256}']`), file.name);
  const given = fontFiles(); assert.equal(given.length, 4); for (const [index, { data }] of given.entries()) assert.equal(crypto.createHash('sha256').update(Buffer.from(data, 'base64')).digest('hex'), files[index].sha256);
  assert.throws(() => fontFiles([{ ...files[0], sha256: '0'.repeat(64) }]), /JetBrainsMono-Regular\.woff2 is not the pinned one/u);
  const license = read('third-party/licenses/JetBrainsMono-2.304-OFL.txt'); assert.match(license, /^Copyright 2020 The JetBrains Mono Project Authors[\s\S]+SIL OPEN FONT LICENSE Version 1\.1/u);
  assert.ok(read('THIRD-PARTY-LICENSES.txt').includes(license.trimEnd())); assert.ok(read('scripts/package.js').includes(crypto.createHash('sha256').update(license).digest('hex'))); assert.match(read('NOTICE.txt'), /JetBrains Mono 2\.304/u);
});

test('the files go into the module at one place', () => {
  const source = read('desktop/workbench/rocketbrainFonts.ts'), made = withFontFiles(source); assert.equal(source.split(fontAnchor).length, 2); assert.equal(made.split('"weight"').length, 5); assert.ok(!made.includes(fontAnchor));
  assert.throws(() => withFontFiles(made), /place of the font files changed/u);
});

test('Editor > Font offers the variants that the files have', () => {
  const { ownFont, orderVariants } = page(); assert.equal(ownFont.family, family);
  for (const { name } of files) assert.deepEqual([...ownFont.features], [...orderVariants(featuresOf(fs.readFileSync(path.join(root, 'desktop', 'fonts', name))))], name);
});

test('the line height is a factor of the height that the font has by itself, as in the originals', () => {
  const own = page(), font = "'JetBrains Mono', monospace";
  // orig-idea/terminal-0219.png: lines of 22 pixels at 13 and 1.2.
  assert.equal(own.lineHeightValue(1.2, 13, font), 1.6923); assert.equal(own.linePixels(1.6923, 13), 22); assert.equal(own.lineHeightFactor(1.6923, 13, font), 1.2);
  for (let size = 6; size <= 40; size++) for (const factor of [0.6, 0.8, 1, 1.1, 1.2, 1.3, 1.5, 2, 3]) {
    const plain = Math.ceil(size * 1.02 - 0.05) + Math.ceil(size * 0.3 - 0.05), value = own.lineHeightValue(factor, size, font), pixels = Math.ceil(plain * factor - 1e-9);
    assert.ok(value < 8, 'the editor takes it as a factor'); assert.equal(own.linePixels(value, size), pixels, `${size} at ${factor}`);
    // Another factor may make the same pixels. Whatever is shown makes them again.
    assert.equal(own.linePixels(own.lineHeightValue(own.lineHeightFactor(value, size, font), size, font), size), pixels, `${size} at ${factor}`);
  }
  // Pixels, and the default of the editor where a setting asks for it.
  assert.equal(own.linePixels(24, 13), 24); assert.equal(own.linePixels(0, 14), 19); assert.equal(own.lineHeightFactor(18, 13, font), 1);
  // Consolas is lower: 12 above the line and 4 below it at 13.
  assert.equal(page([920, 251]).lineHeightFactor(20, 13, 'Consolas'), 1.2);
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, runtime = browserRuntime();
test('the font is there before the first editor measures its letters, in every window and on the pages that are printed', { skip: checkout ? runtime.skip ?? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS', timeout: 120000 }, async t => {
  const vs = path.join(path.resolve(checkout), 'src', 'vs'), code = { name: 'code-oss', setup(maker) {
    maker.onResolve({ filter: /^\.\.\/\.\.\// }, args => path.dirname(args.importer) === workbench ? { path: path.join(vs, args.path.slice(6)).replace(/\.js$/u, '.ts') } : undefined);
    maker.onLoad({ filter: /rocketbrainFonts\.ts$/ }, args => ({ contents: withFontFiles(fs.readFileSync(args.path, 'utf8')), loader: 'ts', resolveDir: workbench }));
  } };
  const contents = `import { FontMeasurements } from './editor/browser/config/fontMeasurements.js'; import { BareFontInfo } from './editor/common/config/fontInfo.js'; import { registerWindow } from './base/browser/dom.js'; import { Registry } from './platform/registry/common/platform.js';
    const told = []; Registry.add('base.contributions.configuration', { registerDefaultConfigurations: list => told.push(...list) });
    globalThis.start = async () => {
      const { ownFont } = await import('${path.join(workbench, 'rocketbrainFontPage.ts').replaceAll('\\', '/')}'); await import('${path.join(workbench, 'rocketbrainFonts.ts').replaceAll('\\', '/')}');
      const read = (target, weight = 'normal') => { const info = FontMeasurements.readFontInfo(target, BareFontInfo._create(told[0].overrides['editor.fontFamily'], weight, 13, '', '', 22, 0, 1, true)); return [info.typicalHalfwidthCharacterWidth, info.spaceWidth, info.isMonospace]; };
      return { told: told[0].overrides, main: read(window), bold: read(window, 'bold'), ownFont, registerWindow, read };
    };`;
  const { outputFiles: [{ text }] } = await build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'silent', plugins: [code],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const tab = await browser.newPage(), errors = []; tab.on('pageerror', error => errors.push(error.message)); tab.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  // As the window of Code OSS: fonts come from the app alone.
  await tab.route('**/*', route => route.fulfill(route.request().url().endsWith('/code.js') ? { contentType: 'application/javascript', body: text }
    : { contentType: 'text/html', body: `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src 'self'; font-src 'self'"><body><script src="/code.js"></script></body>` }));
  await tab.goto('https://window.test/');
  const found = await tab.evaluate(async () => {
    window.vscodeWindowId = 1; const { told, main, bold, ownFont, registerWindow, read } = await window.start(), wide = target => { const pen = target.document.createElement('canvas').getContext('2d'); pen.font = "100px 'JetBrains Mono', serif"; return Math.round(pen.measureText('iiiiiWWWWW').width); };
    // A window of its own is told to everybody; a page that is printed asks for the font itself.
    const add = () => { const frame = document.createElement('iframe'); document.body.append(frame); return frame.contentWindow; }, other = add(), print = add(), before = [wide(other), wide(print)];
    other.vscodeWindowId = 2; registerWindow(other); ownFont.addTo(print);
    return { told, main, bold, other: read(other), before, after: [wide(other), wide(print)], faces: [...document.fonts].slice(0, 4).map(face => [face.weight, face.style, face.status]) };
  });
  assert.deepEqual(found.told, { 'editor.fontFamily': "'JetBrains Mono', monospace", 'editor.fontSize': 13, 'editor.lineHeight': 1.6923, 'terminal.integrated.fontSize': 13, 'terminal.integrated.lineHeight': 1.06, 'debug.console.fontSize': 13 }); assert.equal(Math.floor(17 * found.told['terminal.integrated.lineHeight']), 18);
  // Six tenths of the size for each letter.
  for (const info of [found.main, found.bold, found.other]) { assert.ok(Math.abs(info[0] - 7.8) < 0.02 && Math.abs(info[1] - 7.8) < 0.02, String(info)); assert.equal(info[2], true); }
  assert.ok(found.before.every(width => width !== 600), String(found.before)); assert.deepEqual(found.after, [600, 600]);
  assert.deepEqual(found.faces, [['400', 'normal', 'loaded'], ['700', 'normal', 'loaded'], ['400', 'italic', 'loaded'], ['700', 'italic', 'loaded']]); assert.deepEqual(errors, []);
});
