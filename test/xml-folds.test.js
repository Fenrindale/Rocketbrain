'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { xmlFolds } = require('../src/java/xml-folds');
const { registerDefaultFolds } = require('../src/java/default-folds-vscode');

test('only the four observed XML entities fold, at their UTF-16 positions in element text', () => {
  const text = [
    '<?xml version="1.0"?>', '<!-- &lt; -->', '<books>', '<book title="One > &amp; Two" code=\'&gt;\'>',
    '<label>📚 &lt; A &gt; &amp; B &quot; &apos; &#65; &#x42;</label>',
    '<![CDATA[retain &amp;]]><?test &lt;?><x attr="&gt;"/>한&amp;lt;', '</book>', '</books>', '&amp;'
  ].join('\r\n');
  const rows = xmlFolds(text);
  assert.deepEqual(rows.map(r => [r.startLine, text.split('\r\n')[r.startLine].slice(r.startCharacter, r.endCharacter), r.placeholder]),
    [[4, '&lt;', '<'], [4, '&gt;', '>'], [4, '&amp;', '&'], [4, '&quot;', '"'], [5, '&amp;', '&']]);
  assert.equal(rows[0].startCharacter, 10);
  assert.ok(rows.every(r => r.kind === 'xmlEntities' && r.startLine === r.endLine));
});

test('declarations, unfinished markup, outside text and unknown spellings stay visible; work is bounded', () => {
  for (const text of ['<!DOCTYPE t [<!ENTITY e "hello">]><t>&lt;</t>', '<t><!-- &lt;', '<t><![CDATA[&lt;', '<t a=">&lt;', '<t><?i &lt;', '<t/> &gt;',
    '<t>&GT;&unknown;&apos;&#34;</t>', '<t></u>&gt;', '<t>&lt;' + 'x'.repeat(512 * 1024)]) assert.deepEqual(xmlFolds(text), []);
  assert.equal(xmlFolds(`<t>${'&gt;'.repeat(6000)}</t>`).length, 2000);
});

test('the document version travels with XML folds; turning them off avoids reading the XML', () => {
  let enabled = true, reads = 0;
  const doc = { uri: { toString: () => 'file:///items.xml' }, version: 12, languageId: 'xml', getText() { reads++; return '<x>&gt;</x>'; } };
  const workspace = { textDocuments: [doc], getConfiguration: section => ({ get: key => section === 'rocketbrain.editor.folding' && key === 'xmlEntities' ? enabled : undefined }) };
  const { answer } = registerDefaultFolds({ subscriptions: [] }, { workspace, commands: { registerCommand() {} } });
  assert.deepEqual(answer(doc.uri.toString()), { version: 12, folds: xmlFolds('<x>&gt;</x>') });
  enabled = false; doc.version++;
  assert.deepEqual(answer(doc.uri.toString()), { version: 13, folds: [] });
  assert.equal(reads, 1);
});

test('XML tags use both delimiter lines, ignore comments and preserve text beside a tag', () => {
  const text = ['<?xml version="1.0"?>', '<books>', '  <b:title q=">">', '    &quot;A&quot;', '  </b:title>', '  <!-- <t>', '  </t> -->', '  <y/>', '  <x>keep', '  </x>', '</books>'].join('\r\n');
  const options = { xmlEntities: false, xmlTags: true };
  assert.deepEqual(xmlFolds(text, options), [{ kind: 'xmlTags', startLine: 1, endLine: 10 }, { kind: 'xmlTags', startLine: 2, endLine: 4 }]);
  assert.deepEqual(xmlFolds(text.replace('</books>', '</other>'), options), []);
  assert.deepEqual(xmlFolds(text.replace('</books>', ''), options), []);
});
