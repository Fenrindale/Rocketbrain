'use strict';

// What a cell of a grid has to do with files: one that is loaded into it, and two cells side by side in the diff editor.
const MOST_TEXT = 900000, MOST_BYTES = 450000, SCHEME = 'rocketbrain-cell';
const size = bytes => bytes < 1000 ? bytes + ' B' : (bytes / 1000).toFixed(1) + ' kB';

/** The text that a file puts into a cell: its words, or its bytes as 0x… in a column of bytes. */
function cellText(bytes, isBinary, name = 'The file') {
  const most = isBinary ? MOST_BYTES : MOST_TEXT;
  if (bytes.length > most) throw Error(`${name} has ${size(bytes.length)}. The changes of a grid take a file of at most ${size(most)}.`);
  if (isBinary) return '0x' + Buffer.from(bytes).toString('hex');
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  let text;
  try { text = new TextDecoder(mark, { fatal: true }).decode(bytes); } catch { throw Error(`${name} is not a text in UTF-8 or UTF-16.`); }
  if (text.includes('\0')) throw Error(`${name} is not a text.`);
  return text;
}
/** Load File…: asks for a file and gives its text, or nothing where none was chosen. */
async function pickCellFile(vscode, column) {
  const [uri] = await vscode.window.showOpenDialog({ title: `Load File into ${column.name}`, openLabel: 'Load', canSelectMany: false }) ?? [];
  if (!uri) return undefined;
  const name = uri.fsPath.split(/[\\/]/u).at(-1), isBinary = column.kind === 'binary', { size: length } = await vscode.workspace.fs.stat(uri);
  // A file that is too large is not read at all.
  if (length > MOST_TEXT) cellText({ length }, isBinary, name);
  return cellText(await vscode.workspace.fs.readFile(uri), isBinary, name);
}

const providers = new WeakMap();
let count = 0;
/** Compare Cells: two values in the diff editor. `cells`: [{ name, text }, { name, text }]. */
async function compareCells(vscode, cells) {
  let texts = providers.get(vscode);
  if (!texts) {
    providers.set(vscode, texts = new Map());
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: uri => texts.get(uri.query) ?? '' });
  }
  const uris = cells.map(({ name, text }) => {
    const id = String(++count);
    texts.set(id, text);
    return vscode.Uri.from({ scheme: SCHEME, path: '/' + name.replace(/[\\/?#%]/gu, '_'), query: id });
  });
  // The editors of older ones have their text by now.
  for (const id of [...texts.keys()].slice(0, -20)) texts.delete(id);
  await vscode.commands.executeCommand('vscode.diff', ...uris, `${cells[0].name} ↔ ${cells[1].name}`, { preview: true });
}

module.exports = { cellText, compareCells, pickCellFile };