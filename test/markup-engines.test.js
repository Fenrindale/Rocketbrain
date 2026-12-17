'use strict';

// What reads XML, follows XPath and JSONPath, and writes schemas and sample documents (src/markup). The check of what was written with
// a real validator needs a JDK of version 17 or later in JAVA_HOME.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { evaluatePath, jsonPath } = require('../src/http/json-path');
const { checkMarkup, readFindings, transformMarkup } = require('../src/markup/check');
const { dtdFile, dtdLines, rncFile, rngFile, xsdFile } = require('../src/markup/schema-model');
const { parseXPath, selectXPath } = require('../src/markup/xpath');
const { placesIn, readXml } = require('../src/markup/xml-tree');
const { patternText, readSchema, sampleDocument, schemaElements } = require('../src/markup/xsd-sample');

const shelf = `<?xml version="1.0"?>
<shelf name="west" xmlns:p="urn:p">
  <box id="1" wood="oak">four</box>
  <box id="2" wood="ash">nine<p:lid/></box>
  <note lang="en">a &amp; b</note><!-- c -->
</shelf>`;

test('an XML text becomes nodes that know their places', () => {
  const document = readXml(shelf), { root } = document, boxes = root.children.filter(node => node.type === 'element' && node.name === 'box');
  assert.equal(root.name, 'shelf'); assert.deepEqual(boxes.map(box => shelf.slice(box.from, box.to)), ['<box id="1" wood="oak">four</box>', '<box id="2" wood="ash">nine<p:lid/></box>']);
  assert.deepEqual(boxes[1].attributes.map(item => [item.name, item.value, shelf.slice(item.from, item.to)]), [['id', '2', 'id="2"'], ['wood', 'ash', 'wood="ash"']]);
  const lid = boxes[1].children.at(-1); assert.deepEqual([lid.prefix, lid.local, lid.uri, lid.empty], ['p', 'lid', 'urn:p', true]);
  assert.deepEqual(placesIn(shelf)(boxes[1].from), { line: 4, column: 3 });
  const typed = readXml('<!DOCTYPE a [\n<!ELEMENT a ANY>\n]>\n<a>&#65;&lt;<![CDATA[<b>]]></a>'); assert.equal(typed.doctype.name, 'a'); assert.equal(typed.root.children.map(node => node.value).join(''), 'A<<b>');
});

test('a text that is not well-formed is named with its place', () => {
  for (const [text, at] of [['<a>', 0], ['<a></b>', 3], ['<a b=1/>', 5], ['<a b="1" b="2"/>', 9], ['<a>&</a>', 3], ['<a/><b/>', 4], ['<a><b></a>', 6], ['<a:b/>', 1], ['', 0], ['x<a/>', 0]])
    assert.throws(() => readXml(text), error => error.name === 'XmlProblem' && error.message.length > 8 && Math.abs(error.at - at) <= 3, text);
});

test('XPath names nodes and values', () => {
  const document = readXml(shelf), find = (expression, options) => { const found = selectXPath(document, expression, options); return Array.isArray(found) ? found.map(node => shelf.slice(node.from, node.to).slice(0, 12)) : found; };
  for (const [expression, expected] of [
    ['//box', ['<box id="1" ', '<box id="2" ']], ['/shelf/box[2]/@wood', ['wood="ash"']], ['count(//box)', 2], ['//box[@wood="ash"]', ['<box id="2" ']], ['//*[local-name()="lid"]', ['<p:lid/>']], ['//p:lid/..', ['<box id="2" ']],
    ['string(//note)', 'a & b'], ['//box[last()]', ['<box id="2" ']], ['//box[1]/following-sibling::*', ['<box id="2" ', '<note lang="']], ['sum(//box/@id) div 2', 1.5], ["//box[contains(., 'ou')]", ['<box id="1" ']], ['//comment()', ['<!-- c -->']],
    ['-(1 + 2) * 3', -9], ['//box | //note', ['<box id="1" ', '<box id="2" ', '<note lang="']], ['not(//x)', true], ['//note/preceding::box[1]', ['<box id="2" ']], ["translate('abc','ab','X')", 'Xc'], ['(//box)[1]', ['<box id="1" ']], ['//box[@id>1]', ['<box id="2" ']], ['//nothing', []]]) assert.deepEqual(find(expression), expected, expression);
  assert.deepEqual(find('box', { each: true }).length, 2); assert.deepEqual(find('shelf/box', { each: true }).length, 2); assert.deepEqual(find('box').length, 0);
  // A name without a prefix also finds elements of a default namespace.
  assert.equal(selectXPath(readXml('<a xmlns="urn:a"><b/></a>'), '//b').length, 1);
  for (const wrong of ['//box[', 'foo(1)', '//box//', '2 2', '//', 'a b', '@']) assert.throws(() => selectXPath(document, wrong), { name: 'XPathProblem' }, wrong);
  assert.throws(() => parseXPath(''), { name: 'XPathProblem' });
});

test('JSONPath answers values, places and what is missing', () => {
  const value = { shelf: { name: 'west', boxes: [{ id: 1, wood: 'oak' }, { id: 2 }, { id: 3, wood: 'ash' }] }, "it's": 1 }, ask = (wanted, options) => evaluatePath(value, wanted, options);
  assert.equal(ask('$.shelf.name'), 'west'); assert.deepEqual(ask('$.shelf.name', { list: true }), ['west']); assert.deepEqual(ask('$..wood'), ['oak', 'ash']);
  assert.deepEqual(ask('$..boxes[?(@.id > 1)]', { places: true }), ["$['shelf']['boxes'][1]", "$['shelf']['boxes'][2]"]); assert.deepEqual(ask("$['it\\'s']", { places: true }), ["$['it\\'s']"]); assert.deepEqual(ask('$', { places: true }), ['$']);
  assert.deepEqual(ask('$.shelf.boxes[*].wood', { leaf: true }), ['oak', null, 'ash']); assert.equal(ask('$.shelf.zzz', { leaf: true }), null); assert.equal(ask('$.shelf.zzz', { quiet: true }), null);
  assert.throws(() => ask('$.shelf.zzz'), { message: "Nothing stands at $['shelf']['zzz']" }); assert.throws(() => ask('$.shelf.boxes[*].wood', { strict: true }), { message: "Nothing stands at $['shelf']['boxes'][1]['wood']" });
  assert.deepEqual(ask('$..zzz'), []); assert.throws(() => ask('$.a[')); assert.equal(jsonPath(value, '$.shelf.zzz'), null);
});

const shop = `<shop open="true">
  <item id="1"><wood>oak</wood><price>4</price></item>
  <item id="2" sale="no"><wood>ash</wood></item>
  <order><a/><b/><c/></order><order><a/><c/></order><order><c/><a/></order>
  <mixed>text <b>bold</b> more</mixed>
  <list><x/><x/><x/></list><list><x/></list>
  <gap/><gap>word</gap>
  <day>2026-01-31</day>
</shop>`;

test('a document becomes a DTD, an XML Schema and RELAX NG', () => {
  const document = readXml(shop), lines = dtdLines(document).map(item => item.text + (item.more ? ` ${item.more.join(' ')}` : ''));
  assert.ok(lines.includes('<!ELEMENT shop (item|order|mixed|list|gap|day)*>')); assert.ok(lines.includes('<!ELEMENT wood (#PCDATA)>')); assert.ok(lines.includes('<!ELEMENT mixed (#PCDATA|b)*>'));
  assert.ok(lines.some(line => /^<!ATTLIST item id CDATA #REQUIRED\s+sale CDATA #IMPLIED>$/u.test(line)), lines.join('\n'));
  const types = xsdFile(document, { smart: true }); assert.match(types, /<xs:element name="price" type="xs:int" minOccurs="0"\/>/u); assert.match(types, /type="xs:date"/u); assert.match(types, /name="open" type="xs:boolean" use="required"/u);
  assert.doesNotMatch(xsdFile(document, { smart: false }), /xs:int|xs:date/u); assert.match(dtdFile(document, { indent: 2 }), /^<\?xml version="1\.0" encoding="UTF-8"\?>\n/u);
  assert.match(rngFile(document), /<element name="shop">/u); assert.match(rncFile(document), /element shop \{/u); for (const text of [rngFile(document), types]) readXml(text);
  // Texts that repeat are listed up to a limit.
  const woods = readXml(`<r>${'<w>oak</w><w>ash</w>'.repeat(3)}</r>`); assert.match(xsdFile(woods, { limit: 2 }), /<xs:enumeration value="oak"\/>/u); assert.doesNotMatch(xsdFile(woods, { limit: 1 }), /enumeration/u);
  assert.throws(() => xsdFile(document, { design: 'other' }));
});

const till = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:till" targetNamespace="urn:till" elementFormDefault="qualified">
  <xs:element name="till" type="t:tillType"/><xs:element name="coin" type="xs:decimal"/>
  <xs:complexType name="tillType"><xs:sequence>
    <xs:choice maxOccurs="3"><xs:element name="card" type="xs:string"/><xs:element ref="t:coin"/></xs:choice>
    <xs:element name="day" type="xs:date" minOccurs="2" maxOccurs="4"/><xs:element name="wood" type="t:wood"/><xs:element name="code" type="t:code"/><xs:element name="small" type="t:small"/><xs:element name="part" type="t:partType" minOccurs="0"/>
  </xs:sequence><xs:attribute name="kind" type="t:wood" use="required"/><xs:attribute name="none" use="prohibited"/></xs:complexType>
  <xs:complexType name="partType"><xs:sequence><xs:element name="part" type="t:partType" minOccurs="0"/></xs:sequence></xs:complexType>
  <xs:simpleType name="wood"><xs:restriction base="xs:string"><xs:enumeration value="oak"/><xs:enumeration value="ash"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="code"><xs:restriction base="xs:string"><xs:pattern value="[A-Z]{2}\\d{3}"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="small"><xs:restriction base="xs:int"><xs:minInclusive value="10"/></xs:restriction></xs:simpleType>
</xs:schema>`;

test('a schema becomes a document that fits it', () => {
  const schema = readSchema(till, { path: 'till.xsd' }); assert.deepEqual(schemaElements(schema), ['till', 'coin']);
  const text = sampleDocument(schema, 'till'), { root } = readXml(text); assert.equal(root.local, 'till'); assert.equal(root.uri, 'urn:till');
  assert.deepEqual(root.attributes.filter(item => item.name === 'kind').map(item => item.value), ['oak']); assert.ok(!root.attributes.some(item => item.name === 'none'));
  assert.deepEqual(root.children.filter(node => node.type === 'element').map(node => node.local), ['card', 'coin', 'day', 'day', 'wood', 'code', 'small', 'part']); assert.match(text, /<t:small>10<\/t:small>/u);
  for (const pattern of ['[A-Z]{2}\\d{3}', '(a|b)+x?', '[^a-z]', '\\+?\\d{1,3}-\\w+', 'x{3,}', '\\.[a-c]']) assert.match(patternText(pattern), new RegExp(`^(?:${pattern})$`, 'u'), pattern);
  // What a schema takes from another file is read with it.
  const parted = readSchema('<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:include schemaLocation="w.xsd"/><xs:element name="a" type="w"/></xs:schema>', { path: 'a.xsd',
    open: location => location === 'w.xsd' ? { path: 'w.xsd', text: '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:simpleType name="w"><xs:restriction base="xs:string"><xs:enumeration value="elm"/></xs:restriction></xs:simpleType></xs:schema>' } : undefined });
  assert.match(sampleDocument(parted, 'a'), /<a>elm<\/a>/u); assert.throws(() => readSchema('<a/>'), /not an XML Schema/u);
});

test('the lines of the checker are read', () => {
  const file = path.resolve('a b.xml'), address = require('node:url').pathToFileURL(file).href;
  assert.deepEqual(readFindings(`warning\t1\t2\t${address}\tA\tB\r\nerror\t0\t0\t\tC\nend\n`), [{ weight: 'warning', line: 1, column: 2, file, message: 'A\tB' }, { weight: 'error', line: 1, column: 1, file: undefined, message: 'C' }]);
  assert.throws(() => readFindings('error\t1\t1\t\tA\n'), /ended before/u);
  assert.equal(require('../src/markup/markup-check-source.json'), fs.readFileSync(path.join(__dirname, '../runtime/java-markup/MarkupCheck.java'), 'utf8'));
});

const home = [process.env.ROCKETBRAIN_JAVA_HOME, process.env.JAVA_HOME].find(folder => { try { return folder && Number(/version "(\d+)/u.exec(execFileSync(path.join(folder, 'bin', 'java'), ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || fs.readFileSync(path.join(folder, 'release'), 'utf8').replace('JAVA_VERSION=', 'version '))?.[1]) >= 17; } catch { return false; } });
test('what was written passes a validator', { skip: home ? false : 'no JDK', timeout: 300_000 }, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-markup-test-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const put = (name, text) => { const file = path.join(folder, name); fs.writeFileSync(file, text); return file; }, check = (kind, file) => checkMarkup(kind, file, { home }), document = readXml(shop);
  for (const design of ['types', 'nested', 'elements']) {
    const schema = put(`${design}.xsd`, xsdFile(document, { design, smart: true })); assert.deepEqual(await check('schema', schema), [], design);
    assert.deepEqual(await check('document', put(`${design}.xml`, shop.replace('<shop ', `<shop xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="${design}.xsd" `))), [], design);
  }
  put('shop.dtd', dtdFile(document)); assert.deepEqual(await check('document', put('typed.xml', `<!DOCTYPE shop SYSTEM "shop.dtd">\n${shop}`)), []);
  put('till.xsd', till); const sample = sampleDocument(readSchema(till, { path: 'till.xsd' }), 'till'); assert.deepEqual(await check('document', put('till.xml', sample.replace('<t:till ', '<t:till xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:till till.xsd" '))), [], sample);
  const wrong = await check('document', put('wrong.xml', '<!DOCTYPE a [\n<!ELEMENT a (b)>\n<!ELEMENT b EMPTY>\n]>\n<a>\n  <c/>\n</a>')); assert.ok(wrong.length >= 2); assert.deepEqual([wrong[0].weight, wrong[0].line, path.basename(wrong[0].file)], ['error', 6, 'wrong.xml']);
  // A template turns a document into another file, and says where it is wrong. It can't run code of its own.
  const sheet = body => `<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:output method="text"/>${body}</xsl:stylesheet>`, target = path.join(folder, 'made.txt');
  const source = put('run.xml', '<?xml version="1.1" encoding="UTF-8"?><testrun name="a é &#7;"><test/><test/></testrun>');
  await transformMarkup(source, put('good.xsl', sheet('\n<xsl:template match="/testrun"><xsl:value-of select="@name"/>:<xsl:value-of select="count(test)"/></xsl:template>')), target, { home }); assert.equal(fs.readFileSync(target, 'utf8'), 'a é \u0007:2');
  await assert.rejects(transformMarkup(source, put('wrong.xsl', sheet('\n\n<xsl:template match="/"><xsl:nothing/></xsl:template>')), path.join(folder, 'none.txt'), { home }), /nothing/u);
  await assert.rejects(transformMarkup(source, put('code.xsl', sheet('<xsl:template match="/"><xsl:value-of select="rt:getRuntime()" xmlns:rt="http://xml.apache.org/xalan/java/java.lang.Runtime"/></xsl:template>')), path.join(folder, 'none.txt'), { home })); assert.ok(!fs.existsSync(path.join(folder, 'none.txt')));
  // Nothing is fetched from elsewhere: the document is then checked for its form alone.
  const remote = await check('document', put('remote.xml', '<!DOCTYPE a SYSTEM "http://127.0.0.1:9/a.dtd">\n<a/>')); assert.deepEqual(remote.map(item => item.weight), ['warning']);
});
