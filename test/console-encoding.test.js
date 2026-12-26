'use strict';

// The encoding of the console of a program that is started here (src/java/console-encoding.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { consoleBytes, consoleDecoder, consoleEncoding, consoleEncodings } = require('../src/java/console-encoding');

const stored = value => ({ workspace: { getConfiguration: section => ({ get: key => section === 'rocketbrain.editor' && key === 'consoleEncoding' ? value : undefined }) } });

test('the setting names an encoding, and everything else is UTF-8', () => {
  assert.equal(consoleEncoding(stored('x-windows-949')), 'x-windows-949');
  for (const value of ['system', undefined, 'IBM437', '', 7]) assert.equal(consoleEncoding(stored(value)), 'UTF-8', String(value));
  assert.equal(consoleEncoding({ workspace: {} }), 'UTF-8');
});

test('text goes to the program and comes back in each encoding', () => {
  const samples = { 'x-windows-949': '물 뷁', 'windows-31j': '水①ﾐｽﾞ', Shift_JIS: '水を', 'x-windows-950': '水流', GBK: '水流', GB18030: '水流 ü 물 😀', 'windows-1251': 'вода', IBM866: 'вода', 'KOI8-R': 'вода', 'KOI8-U': 'вода',
    'ISO-8859-5': 'вода', 'windows-1252': '“eau” é €', 'ISO-8859-1': 'é ÿ', 'ISO-8859-15': '€ é', 'windows-1253': 'νερό', 'ISO-8859-7': 'νερό', 'x-windows-874': 'น้ำ', 'UTF-16': '물 😀', 'UTF-16BE': '물 😀', 'UTF-16LE': '물 😀', 'UTF-8': '물 😀' };
  for (const [name, text] of Object.entries(samples)) { assert.ok(consoleEncodings.includes(name), name); assert.equal(consoleDecoder(name).decode(consoleBytes(name, `${text}\n`)), `${text}\n`, name); }
  for (const name of consoleEncodings) assert.equal(consoleDecoder(name).decode(consoleBytes(name, 'water 7\r\n')), 'water 7\r\n', name);
  // TextDecoder knows only some of the syllables of Korean; all of them go both ways.
  const syllables = Array.from({ length: 11172 }, (_, index) => String.fromCharCode(0xac00 + index)).join(''); assert.equal(consoleDecoder('x-windows-949').decode(consoleBytes('x-windows-949', syllables)), syllables);
  assert.equal(consoleBytes('x-windows-949', '갂뷁힣').toString('hex'), '814194eec652');
  // The very bytes, once.
  assert.deepEqual([...consoleBytes('x-windows-949', '물\n')], [0xb9, 0xb0, 0x0a]); assert.deepEqual([...consoleBytes('UTF-16', '물')], [0xbb, 0x3c]); assert.deepEqual([...consoleBytes('ISO-8859-1', '\u0085')], [0x85]);
});

test('a program gets and writes its text in the encoding, and Maven and Gradle are told of it', async () => {
  const { ProgramProcess } = require('../src/java/debug-process'), Commands = require('../src/java/run-commands');
  const script = "process.stdin.once('data',bytes=>{process.stdout.write(bytes.toString('hex')+' ');process.stdout.write(Buffer.from([0x94,0xee,0xb9,0xb0]));process.exit(0)})";
  const text = await new Promise((resolve, reject) => { let all = ''; const program = new ProgramProcess({ args: [process.execPath, '-e', script], encoding: 'x-windows-949' }, { output: (_, piece) => { all += piece; }, closed: (code, error) => error ? reject(error) : resolve(all) }); program.input('뷁\n'); });
  assert.equal(text, '94ee0a 뷁물');
  const fs = require('node:fs'), path = require('node:path'), root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'rb-encoding-'));
  try {
    for (const jar of [['.mvn', 'wrapper', 'maven-wrapper.jar'], ['gradle', 'wrapper', 'gradle-wrapper.jar']]) { fs.mkdirSync(path.join(root, ...jar.slice(0, -1)), { recursive: true }); fs.writeFileSync(path.join(root, ...jar), ''); }
    for (const name of ['maven', 'gradle']) {
      const line = encoding => Commands[name]({ workingDirectory: root, command: 'verify', vmArgs: '' }, { javaHome: root, encoding }).args.filter(item => item.startsWith('-Dstdout.encoding'));
      assert.deepEqual([line('GBK'), line()], [['-Dstdout.encoding=GBK'], ['-Dstdout.encoding=UTF-8']], name);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a character the encoding lacks becomes a question mark, and bytes may come in pieces', () => {
  assert.equal(consoleBytes('US-ASCII', 'é물').toString('latin1'), '??'); assert.equal(consoleBytes('x-windows-949', 'a😀b').toString('latin1'), 'a?b'); assert.equal(consoleBytes('ISO-8859-1', '물é').toString('latin1'), '?é');
  const read = consoleDecoder('x-windows-949'), [first, second] = consoleBytes('x-windows-949', '물'); assert.equal(read.decode(Uint8Array.of(first), { stream: true }) + read.decode(Uint8Array.of(second), { stream: true }), '물');
  // A configuration may name its encoding by itself; one that nobody knows is read as before.
  assert.equal(consoleDecoder('koi8-r').encoding, 'koi8-r'); assert.equal(consoleDecoder('nothing').encoding, 'utf-8'); assert.equal(consoleDecoder().encoding, 'utf-8');
});
