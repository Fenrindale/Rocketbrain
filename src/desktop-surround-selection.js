'use strict';

// Surround With (Ctrl+Alt+T) of IntelliJ IDEA and DataGrip 2026.3: a popup at the caret lists what can go around the chosen code, each row
// with a number or a letter that takes it at once, then the live templates that go around code. Which rows a language has and what they
// write stands in java/surround-forms.js and db/surround-forms.js. Here are the two comments both languages share, the signs of the rows,
// and the editor.

const { JAVA_LABELS, javaForm, javaPlace, javaRows } = require('./java/surround-forms');
const { SQL_LABELS, sqlForm, sqlPlace } = require('./db/surround-forms');
const { writeStep } = require('./one-step-edit');

const LONGEST = 512 * 1024, SIGNS = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ', FAMILIES = { java: 'java', sql: 'sql' };
const LABELS = { ...JAVA_LABELS, ...SQL_LABELS, fold: '<editor-fold...> Comments', region: 'region...endregion Comments' };
/** How a comment of one line begins in each language. */
const COMMENT = { java: '//', sql: '-- ' };

/**
 * The two comments that fold the code between them, around the whole lines of a place: { edits, select }. They stand as deep as the
 * first of the lines, which stay as they are, and the word that says what the code is can be typed over.
 */
function foldForm(text, { start, end }, id, mark) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', first = text.lastIndexOf('\n', start - 1) + 1, next = text.indexOf('\n', end), last = next < 0 ? text.length : text[next - 1] === '\r' ? next - 1 : next;
  const indent = /^[ \t]*/u.exec(text.slice(first))[0], [open, shut, close] = id === 'fold' ? ['<editor-fold desc="', '">', '</editor-fold>'] : ['region ', '', 'endregion'], name = 'Description', at = first + indent.length + mark.length + open.length;
  return { edits: [[first, first, `${indent}${mark}${open}${name}${shut}${eol}`], [last, last, `${eol}${indent}${mark}${close}`]], select: [at, at + name.length] };
}

/**
 * The rows of the popup in their order: { label, sign, key, head, line } with what the row stands for as id, template or isSettings.
 * A form has a number or a letter in front that takes it. The live templates follow under a head of their own, each taken by the first
 * letter of its abbreviation unless a row above has that letter already, and the last row opens their settings.
 */
function surroundRows(ids, templates = []) {
  const taken = new Set(), rows = ids.map((id, index) => { const key = SIGNS[index]; taken.add(key); return { id, label: LABELS[id], ...key ? { sign: `${key}.`, key } : {} }; });
  templates.forEach(({ key: template, abbreviation, description }, index) => {
    const key = abbreviation[0].toUpperCase(), isFree = !taken.has(key); taken.add(key);
    rows.push({ template, abbreviation, label: description, sign: isFree ? `${abbreviation}.` : `${abbreviation} .`, ...isFree ? { key } : {}, ...index ? {} : { line: true, head: 'Live Templates' } });
  });
  if (templates.length) rows.push({ isSettings: true, label: 'Configure Live Templates…', line: true });
  return rows;
}

/**
 * Surround With for the editor that has the keys. Answers the command: nothing happens where nothing can go around the code.
 * dialectOf: the SQL dialect of a document, which says what begins a comment and what a quote. Without one it is read as MySQL.
 */
function registerDesktopSurround(vscode, dialectOf = () => undefined) {
  const execute = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args));
  return async function surround() {
    const editor = vscode.window.activeTextEditor, document = editor?.document, family = FAMILIES[document?.languageId];
    if (!family || editor.selections.length !== 1 || document.isClosed || vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === false) return undefined;
    const text = document.getText(), { selection } = editor, { version } = document; if (text.length > LONGEST) return undefined;
    const isSame = () => vscode.window.activeTextEditor === editor && !document.isClosed && document.version === version && editor.selections.length === 1 && editor.selection.isEqual(selection);
    const place = family === 'java' ? javaPlace(text, document.offsetAt(selection.start), document.offsetAt(selection.end)) : sqlPlace(text, document.offsetAt(selection.start), document.offsetAt(selection.end), { dialect: dialectOf(document) });
    if (!place) return undefined; const { start, end } = place; let ids = place.rows, templates = [];
    if (family === 'java') {
      let type;
      if (place.kind === 'expression') {
        // The engine is asked at a letter inside the expression: at a sign it may answer for the code in front of it.
        const inside = text.slice(start, end).search(/[\p{L}\p{N}_$]/u), found = await execute('rocketbrain.java.expressionTypes', document.uri, text, start + Math.max(inside, 0)).catch(() => undefined);
        type = Array.isArray(found) ? found.find(item => item?.start === start && item.end === end)?.type : undefined;
      }
      ids = [...javaRows(place, type), 'fold', 'region'];
      const listed = await execute('rocketbrain.liveTemplates.list', { uri: document.uri.toString(), offset: end, selection: [start, end], surround: true }).catch(() => undefined);
      templates = (Array.isArray(listed?.rows) ? listed.rows : []).filter(row => typeof row?.key === 'string' && typeof row.abbreviation === 'string' && row.abbreviation && typeof row.description === 'string');
      if (!isSame()) return undefined;
    }
    const rows = surroundRows(ids, templates), chosen = await execute('rocketbrain.desktop.chooseUnwrap', { name: 'Surround With', choices: rows.map(({ label, sign, key, head, line }) => ({ label, sign, key, head, line })) });
    const row = rows[chosen]; if (!row || !isSame()) return undefined;
    if (row.isSettings) return execute('rocketbrain.desktop.settingsDialog', { page: 'editor-live-templates' });
    const point = offset => document.positionAt(offset);
    /** Changes the code and chooses something in it. Whoever goes on typing first keeps the code as it was. */
    const write = async (edits, [from, to]) => { const within = [editor.selection.start, editor.selection.end].map(place => document.offsetAt(place)); if (!await writeStep(vscode, editor, edits.map(([start, end, text]) => ({ start, end, text })), [from, to], { within })) return false; editor.revealRange?.(new vscode.Range(point(from), point(to))); return true; };
    if (row.template) {
      // The workbench writes the template around the code and leads through its variables. It is told which code that is, so the caret stays
      // where Undo is to bring it back. Where the workbench starts nothing, the template is written as the editor writes a snippet, around
      // what is selected.
      if (await execute('rocketbrain.desktop.liveTemplates.expand', { key: row.template, selection: [start, end] }).catch(() => false)) return true;
      if (!isSame()) return undefined;
      return await write([], [end, start]) ? execute('rocketbrain.liveTemplates.insert', { prefix: row.abbreviation }) : undefined;
    }
    const size = Number(editor.options.indentSize) || Number(editor.options.tabSize) || 4, step = editor.options.insertSpaces === false ? '\t' : ' '.repeat(Math.max(1, Math.min(8, size)));
    const made = row.id === 'fold' || row.id === 'region' ? foldForm(text, place, row.id, COMMENT[family]) : family === 'java' ? javaForm(text, place, row.id, { step }) : sqlForm(text, place, row.id);
    // One change, which one Undo takes back.
    if (!await write(made.edits, made.select)) return false;
    // The new Runnable gets its name where it stands, as it does in command completion.
    if (made.isNamed && await write([], [made.select[1], made.select[1]])) await execute('rocketbrain.refactoring.rename');
    return true;
  };
}

module.exports = { foldForm, registerDesktopSurround, surroundRows };
