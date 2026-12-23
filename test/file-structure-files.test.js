'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fileStructure, showFileStructure } = require('../src/java/file-structure-files');

const shown = rows => rows.map(row => `${'  '.repeat(row.depth)}${row.chip ? `[${row.chip}] ` : ''}${row.icon ? `${row.icon} ` : ''}${row.label}${row.detail ? ` | ${row.detail}` : ''}`);

test('a JSON file shows its names with objects and arrays as rows and plain values beside the name', () => {
  const text = '{\n  // a remark\n  "garden": { "beds": [ { "herb": "sage" }, 7, [ { "x": 1 } ] ], "wet": false, "note": "a \\"dry\\" one" },\n  "count": 12\n}\n';
  const { rows, box } = fileStructure({ languageId: 'json', name: 'plot.json', text });
  assert.equal(box, undefined);
  assert.deepEqual(shown(rows), ['object garden', '  array beds', '    object object', '      value herb | "sage"', '    array array', '      object object', '        value x | 1',
    '  value wet | false', '  value note | "a \\"dry\\" one"', 'value count | 12']);
  assert.equal(text.slice(rows[1].at, rows[1].at + 6), '"beds"', 'the caret goes to the name');
  // A text that breaks off shows what was read, and never hangs.
  assert.deepEqual(shown(fileStructure({ languageId: 'plaintext', name: 'cut.json', text: '{"a": [1, {"b": ' }).rows), ['array a', '  object object', '    value b']);
  assert.deepEqual(fileStructure({ languageId: 'json', name: 'empty.json', text: '' }).rows, []);
});

test('an XML tag shows its id or name before it and its first other attribute beside it', () => {
  const text = '<?xml version="1.0"?>\n<!-- <hidden/> -->\n<plot name="north">\n  <bed id="7" soil="clay" sun="full"/>\n  <path width=\'2\'>gravel</path>\n  <![CDATA[ <not a="tag"/> ]]>\n</plot>\n';
  const { rows } = fileStructure({ languageId: 'xml', name: 'plot.xml', text });
  assert.deepEqual(shown(rows), ['tag north:plot', '  tag 7:bed | soil="clay"', '  tag path | width="2"']);
  assert.equal(text.slice(rows[2].at, rows[2].at + 5), '<path');
});

test('an HTML tag shows the text that stands in it, and HTML5 Outline shows the headings', () => {
  const text = '<!DOCTYPE html>\n<html><head><style>p > b { color: red }</style></head><body>\n<h1>Plot</h1>\n<p class="lead">3 &lt; 4 &amp; &#233;t&#xe9; &copy; <br> done</p>\n<h2>Beds</h2><h3>Herbs</h3><h2>Paths</h2>\n<script>if (a < b) { }</script>\n</body></html>\n';
  const tags = fileStructure({ languageId: 'html', name: 'plot.html', text });
  assert.equal(tags.box, 'HTML5 Outline (Ctrl+F12)');
  assert.deepEqual(shown(tags.rows), ['tag html', '  tag head', '    tag style', '  tag body', '    tag h1 | Plot', '    tag p | 3 < 4 & été © done', '      tag br',
    '    tag h2 | Beds', '    tag h3 | Herbs', '    tag h2 | Paths', '    tag script']);
  assert.deepEqual(shown(fileStructure({ languageId: 'html', name: 'plot.html', text, outline: true }).rows), ['tag Plot', '  tag Beds', '    tag Herbs', '  tag Paths']);
});

test('HTML5 Outline shows the whole text of a heading, whatever tags it holds', () => {
  const outline = text => shown(fileStructure({ languageId: 'html', name: 'plot.html', text, outline: true }).rows);
  assert.deepEqual(outline('<h1>Garden</h1><h2><a href="#beds">All the beds</a></h2><h3><span>In <i>the</i> sun</span></h3><h2>Tools</h2>'), ['tag Garden', '  tag All the beds', '    tag In the sun', '  tag Tools']);
  assert.deepEqual(outline('<h1>Water <code>twice</code> a day</h1>\n<h2><b>Dry</b><br>places &amp; <em>pots</em></h2>'), ['tag Water twice a day', '  tag Dry places & pots']);
  // A heading without any words keeps its tag, one without its end tag ends where the next one starts, and a long one is cut.
  assert.deepEqual(outline('<h1><img src="plot.png"></h1><h2>Open <b>one<h2>Next</h2>'), ['tag h1', '  tag Open one', '  tag Next']);
  assert.deepEqual(outline(`<h1><b>${'x'.repeat(130)}</b></h1>`), [`tag ${'x'.repeat(120)}…`]);
  // The tree of the tags still shows with each tag what stands right in it.
  assert.deepEqual(shown(fileStructure({ languageId: 'html', name: 'plot.html', text: '<h1>Water <code>twice</code> a day</h1>' }).rows), ['tag h1 | Water a day', '  tag code | twice']);
});

test('an HTML tag whose end tag is not written ends where HTML ends it', () => {
  const tree = text => shown(fileStructure({ languageId: 'html', name: 'plot.html', text }).rows).map(row => row.replace('tag ', ''));
  assert.deepEqual(tree('<ul><li>Sow<li>Water<ul><li>beds<li>pots</ul><li>Reap</ul>'), ['ul', '  li | Sow', '  li | Water', '    ul', '      li | beds', '      li | pots', '  li | Reap']);
  assert.deepEqual(tree('<p>One<p>Two <a href="#">there</a><div>Three</div><p>Four<ul><li><p>Five<p>Six</ul>'),
    ['p | One', 'p | Two', '  a | there', 'div | Three', 'p | Four', 'ul', '  li', '    p | Five', '    p | Six']);
  assert.deepEqual(tree('<table><caption>Beds<thead><tr><th>Name<th>Soil<tbody><tr><td>North<td><table><tr><td>clay<td>sand</table><tr><td>South</table>'),
    ['table', '  caption | Beds', '  thead', '    tr', '      th | Name', '      th | Soil', '  tbody', '    tr', '      td | North', '      td', '        table', '          tr', '            td | clay', '            td | sand', '    tr', '      td | South']);
  assert.deepEqual(tree('<table><colgroup><col><colgroup><col><col><tr><td>North</table>'), ['table', '  colgroup', '    col', '  colgroup', '    col', '    col', '  tr', '    td | North']);
  assert.deepEqual(tree('<dl><dt>Fern<dt>Moss<dd>shade<dl><dt>inner<dd>one</dl><dt>Sage<dd>sun</dl>'), ['dl', '  dt | Fern', '  dt | Moss', '  dd | shade', '    dl', '      dt | inner', '      dd | one', '  dt | Sage', '  dd | sun']);
  assert.deepEqual(tree('<select><optgroup label="a"><option>1<option>2<optgroup label="b"><option>3</select>'), ['select', '  optgroup', '    option | 1', '    option | 2', '  optgroup', '    option | 3']);
  assert.deepEqual(tree('<html><head><title>Plot</title><body><h1>Beds</h1>'), ['html', '  head', '    title | Plot', '  body', '    h1 | Beds']);
  assert.deepEqual(tree('<head><meta charset="utf-8"><p>Beds'), ['head', '  meta', 'p | Beds']);
  // Tags that hold others of their kind, a paragraph around a button, and XML stay as they are written.
  assert.deepEqual(tree('<div>a<div>b</div></div><span><span>c</span></span><p>d <button><div>e</div></button></p>'), ['div | a', '  div | b', 'span', '  span | c', 'p | d', '  button', '    div | e']);
  assert.deepEqual(shown(fileStructure({ languageId: 'xml', name: 'plot.xml', text: '<p><p/><li><li/></li></p>' }).rows), ['tag p', '  tag p', '  tag li', '    tag li']);
});

test('a large HTML text without any end tag is read at once', () => {
  for (const [piece, count] of [['<li>x', 40000], ['<b>x', 40000], ['<div><p>x', 20000]]) {
    const begun = Date.now(), { rows } = fileStructure({ languageId: 'html', name: 'long.html', text: piece.repeat(count) + '</i>'.repeat(200) });
    assert.equal(rows.length, 40000); assert.ok(Date.now() - begun < 5000, piece);
  }
});

test('an HTTP request file shows each request with its method, its name or path, its host and what it sends', () => {
  const text = ['POST http://shop.test:8080/carts?x=1 HTTP/1.1', 'Content-Type: application/json; charset=utf-8', 'X-Trace: 1', '', '{ "a": 1 }', '', '### Read the cart',
    '# a remark', 'GET http://shop.test/carts/1', 'Accept: text/plain', '', '> {%', '  client.log("GET /hidden");', '%}', '', '###', '// @name ping', '@host = shop.test', '{{host}}/ping', '',
    '###', 'DELETE /carts/1', '', '<> saved.json'].join('\n');
  const { rows } = fileStructure({ languageId: 'http', name: 'shop.http', text });
  assert.deepEqual(shown(rows), ['[POST] /carts?x=1 | shop.test:8080', '  header Content-Type | application/json; charset=utf-8', '  header X-Trace | 1', '  body Body: application/json',
    '[GET] Read the cart | shop.test', '  header Accept | text/plain', '  handler Response handler', '[GET] ping | {{host}}', '[DELETE] /carts/1']);
  assert.equal(text.slice(rows[4].at, rows[4].at + 3), 'GET');
});

test('Ctrl+F12 shows the popup of the window, follows its check box and puts the caret on the chosen row', async () => {
  const asked = [], answers = [{ box: true }, { row: 1 }], opened = [];
  const text = '<h1>One</h1>\n<p>words</p>\n<h2>Two</h2>\n';
  const document = { languageId: 'html', version: 3, isClosed: false, uri: { path: '/site/page.html' }, getText: () => text,
    offsetAt: place => place.offset, positionAt: offset => ({ offset }) };
  const vscode = { Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    window: { activeTextEditor: { document, selection: { active: { offset: text.indexOf('words') } } }, showTextDocument: async (doc, options) => { opened.push(options); } },
    commands: { executeCommand: async (id, request) => { asked.push([id, request]); return id === 'rocketbrain.desktop.fileStructure' ? answers.shift() : []; } } };
  await showFileStructure(vscode);
  assert.deepEqual(asked.map(([id]) => id), ['rocketbrain.desktop.fileStructure', 'rocketbrain.desktop.fileStructure']);
  assert.deepEqual(asked[0][1], { title: 'page.html', box: { label: 'HTML5 Outline (Ctrl+F12)', checked: false }, selected: 1,
    rows: [{ depth: 0, label: 'h1', icon: 'tag', detail: 'One' }, { depth: 0, label: 'p', icon: 'tag', detail: 'words' }, { depth: 0, label: 'h2', icon: 'tag', detail: 'Two' }] });
  assert.deepEqual(asked[1][1].rows.map(row => row.label), ['One', 'Two']);
  assert.equal(asked[1][1].box.checked, true);
  assert.deepEqual(opened, [{ selection: new vscode.Range({ offset: text.indexOf('<h2>') }, { offset: text.indexOf('<h2>') }), preserveFocus: false }]);
  // A plain text has an empty tree, and a file of a language that knows its symbols shows those.
  document.languageId = 'plaintext'; document.uri = { path: '/site/words.txt' };
  answers.push(undefined);
  await showFileStructure(vscode);
  assert.deepEqual(asked.slice(2), [['vscode.executeDocumentSymbolProvider', document.uri], ['rocketbrain.desktop.fileStructure', { title: 'words.txt', rows: [], selected: 0 }]]);
  assert.equal(opened.length, 1);
  vscode.commands.executeCommand = async (id, request) => { asked.push([id, request]); return id === 'rocketbrain.desktop.fileStructure' ? undefined : [{ name: 'top', detail: 'd', selectionRange: { start: { offset: 2 } }, children: [{ name: 'inner', selectionRange: { start: { offset: 5 } } }] }]; };
  await showFileStructure(vscode);
  assert.deepEqual(asked.at(-1)[1].rows, [{ depth: 0, label: 'top', icon: 'symbol', detail: 'd' }, { depth: 1, label: 'inner', icon: 'symbol' }]);
});
