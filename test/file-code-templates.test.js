'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BUILTIN, TemplateError, keyOf, listTemplates, normalizeStored, predefinedVariables, renderTemplate, unknownVariables } = require('../src/file-code-templates');

const find = (name, mode) => listTemplates([], mode).find(row => row.name === name && row.group === 'files');
const values = predefinedVariables({ name: 'Order', packageName: 'shop.core', projectName: 'shop', fileName: 'Order.java', user: 'me', now: new Date(2026, 11, 14, 9, 5) });
const render = (text, extra = {}, includes = []) => renderTemplate({ text, ...extra }, values, includes);

test('every built-in template renders and has a name of its own', () => {
  assert.equal(new Set(BUILTIN.map(keyOf)).size, BUILTIN.length);
  const includes = BUILTIN.filter(row => row.group === 'includes');
  for (const template of BUILTIN) assert.equal(typeof renderTemplate(template, values, includes).text, 'string', template.name);
  assert.ok(listTemplates([], 'database').length < listTemplates([]).length, 'DataGrip lists fewer templates');
});

test('the Class template writes its package, and none for the default package', () => {
  const includes = BUILTIN.filter(row => row.group === 'includes');
  assert.equal(renderTemplate(find('Class'), values, includes).text, 'package shop.core;\n\npublic class Order {\n}\n');
  assert.equal(renderTemplate(find('Class'), { ...values, PACKAGE_NAME: '' }, includes).text, 'public class Order {\n}\n');
  assert.match(renderTemplate(find('Class'), values, [{ ...includes[0], text: '// ${USER}, ${YEAR}' }]).text, /\/\/ me, 2026\npublic class/);
});

test('directives, escapes and unknown names follow the template language', () => {
  assert.equal(render('#if ($PACKAGE_NAME && $PACKAGE_NAME != "")yes#{else}no#end').text, 'yes');
  assert.equal(render('#set ($N = "a")${N}b $UNKNOWN ## note').text.trimEnd(), 'ab $UNKNOWN');
  assert.equal(render('#[[${NAME} $x]]#').text, '${NAME} $x');
  assert.throws(() => render('#if ($NAME) x'), TemplateError);
  assert.throws(() => render('#parse("Missing.java")'), TemplateError);
  const loop = { name: 'Loop', extension: 'txt', group: 'includes', text: '#parse("Loop.txt")' };
  assert.throws(() => render('#parse("Loop.txt")', {}, [loop]), TemplateError);
  assert.deepEqual(unknownVariables({ text: '#set ($LOCAL = "x")${NAME} ${OWNER} ${LOCAL} ${OWNER}' }, Object.keys(values)), ['OWNER']);
});

test('live template fields become a snippet; a lone $END$ only places the caret', () => {
  const live = render('a #[[$one$]]# {$} #[[$one$]]# #[[$END$]]#z', { live: true });
  assert.equal(live.snippet, 'a ${1} {\\$\\} $1 $0z');
  assert.equal(live.text, 'a  {$}  z');
  assert.deepEqual(render('ab\n#[[$END$]]#c', { live: true }), { text: 'ab\nc', caret: 3 });
  assert.deepEqual(render('ab #[[$END$]]#'), { text: 'ab $END$' });
});

test('stored templates replace built-in texts or add rows, and bad ones are left out', () => {
  const stored = [{ name: 'Class', extension: 'java', text: 'class ${NAME} {}', group: 'files' }, { name: 'Note', extension: 'txt', text: 'n', group: 'files' },
    { name: 'Note', extension: 'txt', text: 'again' }, { name: 'a/b', extension: 'txt', text: '' }, { name: 'Code', extension: 'java', text: '', group: 'code' }, null];
  assert.deepEqual(normalizeStored(stored).map(row => row.name), ['Class', 'Note']);
  const rows = listTemplates(stored), changed = rows.find(row => row.name === 'Class' && row.group === 'files');
  assert.equal(changed.changed, true); assert.equal(changed.builtin, true); assert.match(changed.original, /PACKAGE_NAME/);
  assert.deepEqual(rows.filter(row => !row.builtin).map(row => row.name), ['Note']);
  assert.deepEqual(normalizeStored('x'), []);
});
