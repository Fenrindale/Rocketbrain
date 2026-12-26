'use strict';

// Editor > General > Console > Default Encoding: in which encoding a program that is started here writes and reads its console.
// Only encodings that can be read and written here are offered, by the names of Java. Java makes System.out before it has loaded the
// others it knows (EUC-KR, EUC-JP, Big5, GB2312 and a few more) and writes UTF-8 instead of them, so they aren't offered.

const encodings = new Map([['GB18030', 'gb18030'], ['GBK', 'gbk'], ['IBM866', 'ibm866'],
  ['ISO-8859-1', 'windows-1252'], ['ISO-8859-13', 'iso-8859-13'], ['ISO-8859-15', 'iso-8859-15'], ['ISO-8859-16', 'iso-8859-16'], ...[2, 4, 5, 7].map(part => [`ISO-8859-${part}`, `iso-8859-${part}`]), ['ISO-8859-9', 'windows-1254'],
  ['KOI8-R', 'koi8-r'], ['KOI8-U', 'koi8-u'], ['Shift_JIS', 'shift_jis'], ['US-ASCII', 'windows-1252'],
  // Java writes the mark of the byte order and then the higher byte first.
  ['UTF-16', 'utf-16be'], ['UTF-16BE', 'utf-16be'], ['UTF-16LE', 'utf-16le'], ['UTF-8', 'utf-8'],
  ...[1250, 1251, 1252, 1253, 1254, 1255, 1256, 1257, 1258].map(page => [`windows-${page}`, `windows-${page}`]), ['windows-31j', 'shift_jis'], ['x-windows-874', 'windows-874'], ['x-windows-949', 'windows-949'], ['x-windows-950', 'big5']]);

/** The encoding of the setting; the usual one, `system`, is UTF-8. */
function consoleEncoding(vscode) {
  const name = vscode.workspace.getConfiguration?.('rocketbrain.editor')?.get?.('consoleEncoding');
  return encodings.has(name) ? name : 'UTF-8';
}

// TextDecoder reads only the 2350 syllables of EUC-KR. The others have the free places before them, in the order of Unicode.
let korean;
function koreanPairs() {
  if (korean) return korean;
  const read = new TextDecoder('euc-kr'), pairs = new Map([[0xa2e6, '€'], [0xa2e7, '®'], [0xa2e8, '㉾']]), known = new Set(), free = [];
  for (let lead = 0xa1; lead < 0xff; lead++) for (let trail = 0xa1; trail < 0xff; trail++) { const text = read.decode(Uint8Array.of(lead, trail)); if (text.length === 1 && text !== '\ufffd') { pairs.set(lead << 8 | trail, text); known.add(text); } }
  for (let lead = 0x81; lead < 0xc7; lead++) for (const [first, last] of [[0x41, 0x5a], [0x61, 0x7a], [0x81, lead < 0xa1 ? 0xfe : 0xa0]]) for (let trail = first; trail <= last; trail++) free.push(lead << 8 | trail);
  for (let code = 0xac00, at = 0; code < 0xd7a4; code++) { const syllable = String.fromCharCode(code); if (!known.has(syllable)) pairs.set(free[at++], syllable); }
  return korean = pairs;
}
class KoreanDecoder {
  constructor() { this.encoding = 'windows-949'; this.lead = 0; }
  decode(bytes = [], { stream = false } = {}) {
    const pairs = koreanPairs(); let text = '';
    for (const byte of bytes) {
      const { lead } = this; this.lead = 0;
      if (!lead) { if (byte < 0x80) text += String.fromCharCode(byte); else if (byte > 0x80 && byte < 0xff) this.lead = byte; else text += '\ufffd'; continue; }
      const letter = pairs.get(lead << 8 | byte); text += letter ?? (byte < 0x80 ? `\ufffd${String.fromCharCode(byte)}` : '\ufffd');
    }
    if (!stream && this.lead) { this.lead = 0; text += '\ufffd'; }
    return text;
  }
}
function consoleDecoder(name) {
  const label = encodings.get(name); if (label === 'windows-949') return new KoreanDecoder();
  try { return new TextDecoder(label ?? (name || 'utf-8')); } catch { return new TextDecoder('utf-8'); }
}

// The bytes of each character, found by reading all of them once. A lead byte alone is an error.
const tables = new Map();
function bytesOf(label) {
  let table = tables.get(label); if (table) return table;
  table = new Map(); tables.set(label, table);
  if (label === 'windows-949') { for (const [pair, text] of koreanPairs()) table.set(text, [pair >> 8, pair & 0xff]); for (let byte = 0; byte < 0x80; byte++) table.set(String.fromCharCode(byte), [byte]); return table; }
  const decode = new TextDecoder(label, { ignoreBOM: true }), leads = [];
  const add = bytes => { const text = decode.decode(Uint8Array.from(bytes)); if (text === '\ufffd' || [...text].length !== 1) return false; if (!table.has(text)) table.set(text, bytes); return true; };
  // Java has no single byte for the euro sign in the Chinese ones.
  for (let byte = 0; byte < 256; byte++) if (label.startsWith('gb') && byte === 0x80 || !add([byte])) leads.push(byte);
  if (/^(?:big5|gb|shift)/u.test(label)) {
    for (const lead of leads) for (let trail = 0x30; trail < 0xff; trail++) add([lead, trail]);
    if (label === 'gb18030') for (let first = 0x81; first < 0x85; first++) for (let second = 0x30; second < 0x3a; second++) for (let third = 0x81; third < 0xff; third++) for (let fourth = 0x30; fourth < 0x3a; fourth++) add([first, second, third, fourth]);
  }
  return table;
}
/** Text for the standard input of a program. What the encoding doesn't have becomes a question mark, as in Java. */
function consoleBytes(name, text) {
  const label = encodings.get(name) ?? 'utf-8';
  if (label === 'utf-8') return Buffer.from(text, 'utf8');
  if (label.startsWith('utf-16')) { const bytes = Buffer.from(text, 'utf16le'); return label === 'utf-16be' ? bytes.swap16() : bytes; }
  // Line ends, commands and the like need no table.
  if (/^[\x00-\x7f]*$/u.test(text)) return Buffer.from(text, 'latin1');
  if (name === 'ISO-8859-1' || name === 'US-ASCII') { const most = name === 'US-ASCII' ? 0x7f : 0xff; return Buffer.from(Array.from(text, letter => letter.codePointAt(0) > most ? 0x3f : letter.charCodeAt(0))); }
  const table = bytesOf(label), bytes = [];
  for (const letter of text) {
    const code = letter.codePointAt(0);
    // The characters above U+FFFF follow each other in GB18030.
    if (label === 'gb18030' && code > 0xffff) { const at = code - 0x10000; bytes.push(0x90 + Math.floor(at / 12600), 0x30 + Math.floor(at / 1260) % 10, 0x81 + Math.floor(at / 10) % 126, 0x30 + at % 10); }
    else bytes.push(...table.get(letter) ?? [0x3f]);
  }
  return Buffer.from(bytes);
}

module.exports = { consoleBytes, consoleDecoder, consoleEncoding, consoleEncodings: [...encodings.keys()] };
