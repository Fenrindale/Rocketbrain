'use strict';

// Version Control > Issue Navigation as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-issue-navigation-0268.png
// and .json, orig-dg the same page; the Add… menu in -add-0268, its dialogs in -link-0268, -youtrack-0268 and -jira-0268).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const key = 'rocketbrain.vcs.issueNavigation';
const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainIssueNavigationPage.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN ISSUE NAVIGATION PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN ISSUE NAVIGATION PAGE/m.exec(source)[1];
const page = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { issueLinks, issuePattern, issueTarget, trackerAddress, trackerPattern };`)();

const open = async (mode, stored) => {
  const writes = [], values = new Map(stored ? [[key, stored]] : []);
  const known = new Map([[key, []]]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: name => ({ defaultValue: known.get(name), userValue: values.get(name), value: values.has(name) ? values.get(name) : known.get(name) }),
    getValue: name => values.has(name) ? values.get(name) : known.get(name),
    async updateValue(name, value) {
      writes.push([name, value === undefined ? undefined : JSON.parse(JSON.stringify(value))]);
      if (value === undefined) values.delete(name); else values.set(name, value);
    },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'vcs-issue-navigation' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const everywhere = () => descendants(workbench.root);
  const rows = () => all().filter(element => element.className === 'rb-issue-row').map(row => row.children.map(cell => cell.textContent));
  const row = index => all().filter(element => element.className === 'rb-issue-row')[index];
  const tool = name => all().find(element => element.tag === 'button' && element.attributes.get('aria-label') === name);
  const tools = () => ['Add…', 'Edit', 'Remove'].map(name => tool(name).disabled ? 'off' : 'on');
  const menu = () => everywhere().filter(element => element.className.startsWith('rb-issue-menu-item')).map(item => item.textContent);
  const pick = text => everywhere().find(element => element.className.startsWith('rb-issue-menu-item') && element.textContent === text).click();
  const dialog = () => everywhere().find(element => element.className.startsWith('rb-clone-dialog rb-issue-dialog'));
  const field = name => descendants(dialog()).find(element => element.tag === 'input' && element.attributes.get('aria-label') === name);
  const type = (name, text) => { const input = field(name); input.value = text; input.listeners.get('input')?.(); };
  const press = text => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === text).click();
  const status = () => descendants(dialog()).find(element => element.className.includes('rb-issue-status')).textContent;
  const escape = () => dialog().listeners.get('keydown')({ key: 'Escape', target: dialog(), preventDefault() {}, stopPropagation() {} });
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, rows, row, tool, tools, menu, pick, dialog, field, type, press, status, escape, button, apply, writes };
};

test('issue links read only well formed rows, fill $0 to $9 and keep tracker addresses to http and https', () => {
  assert.deepEqual(page.issueLinks([{ issueRegexp: 'RB-(\\d+)', linkRegexp: 'https://t.example/$1', extra: 1 }, { issueRegexp: 'A' }, null, 3]),
    [{ issueRegexp: 'RB-(\\d+)', linkRegexp: 'https://t.example/$1' }]);
  assert.deepEqual(page.issueLinks({}), []);
  assert.equal(page.issuePattern('('), undefined);
  assert.equal(page.issuePattern(''), undefined);
  assert.equal(page.issuePattern('x'.repeat(501)), undefined);
  assert.equal(page.issueTarget({ issueRegexp: '([A-Z]+)-(\\d+)', linkRegexp: 'https://t.example/$1/$2?all=$0&none=$3' }, 'see AB-12'),
    'https://t.example/AB/12?all=AB-12&none=');
  assert.equal(page.issueTarget({ issueRegexp: 'RB-\\d+', linkRegexp: 'https://t.example/$0' }, 'nothing'), undefined);
  assert.equal(page.trackerAddress(' https://jira.example.com/ '), 'https://jira.example.com');
  assert.equal(page.trackerAddress('http://yt.example.com/youtrack//'), 'http://yt.example.com/youtrack');
  assert.equal(page.trackerAddress('ftp://jira.example.com'), undefined);
  assert.equal(page.trackerAddress('jira.example.com'), undefined);
  assert.ok(new RegExp(page.trackerPattern).test('PROJ_2-41'));
  assert.ok(!new RegExp(page.trackerPattern).test('proj-41'));
});

test('Issue Navigation starts with an empty Issue | Link table, Add… on and Edit and Remove off, in both modes', async () => {
  for (const [mode, shown] of [['intellij', 'java'], ['datagrip', 'database']]) {
    const page = await open(mode);
    assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Version Control › Issue Navigation');
    assert.deepEqual(page.all().filter(element => element.className === 'rb-issue-column').map(item => item.textContent), ['Issue', 'Link']);
    assert.deepEqual(page.rows(), []);
    assert.equal(page.all().find(element => element.className === 'rb-issue-empty').textContent, 'No patterns added');
    assert.deepEqual(page.tools(), ['on', 'off', 'off']);
    assert.equal(page.all().find(element => element.className === 'rb-issue-page').dataset.mode, shown);
  }
});

test('Add Issue Navigation Link shows the link for a sample ID, checks the pattern and adds the row Apply writes', async () => {
  const page = await open('intellij');
  page.tool('Add…').click();
  assert.deepEqual(page.menu(), ['Add YouTrack Pattern', 'Add JIRA Pattern', 'Add Issue Navigation Link']);
  page.pick('Add Issue Navigation Link');
  assert.deepEqual(page.menu(), []);
  assert.equal(page.dialog().attributes.get('aria-label'), 'Add Issue Navigation Link');
  assert.equal(page.field('Issue link:').value, 'https://issues.example.com/RB-128');
  assert.equal(page.field('Issue link:').readOnly, true);
  // The installed 0.270.0 showed the disabled Help button as an empty box: the icon now sits in its own element.
  const help = page.dialog().children.find(element => element.attributes.get('aria-label') === 'Help');
  assert.equal(help.disabled, true);
  assert.deepEqual(help.children.map(element => element.className), ['codicon codicon-question']);
  assert.equal(page.dialog().children.find(element => element.textContent === 'Issue link (replacement expression):').title, 'Issue link (replacement expression):');
  page.type('Issue ID (regular expression):', 'GH-(\\d+)');
  page.type('Issue link (replacement expression):', 'https://code.example.com/o/r/issues/$1');
  page.type('Issue ID:', 'GH-5');
  assert.equal(page.field('Issue link:').value, 'https://code.example.com/o/r/issues/5');
  page.type('Issue ID (regular expression):', '(');
  assert.equal(page.field('Issue link:').value, '');
  page.press('OK');
  assert.match(page.status(), /valid regular expression/);
  page.type('Issue ID (regular expression):', 'GH-(\\d+)');
  page.press('OK');
  assert.equal(page.dialog(), undefined);
  assert.deepEqual(page.rows(), [['GH-(\\d+)', 'https://code.example.com/o/r/issues/$1']]);
  assert.equal(page.row(0).attributes.get('aria-selected'), 'true');
  assert.deepEqual(page.tools(), ['on', 'on', 'on']);
  await page.apply();
  assert.deepEqual(page.writes, [[key, [{ issueRegexp: 'GH-(\\d+)', linkRegexp: 'https://code.example.com/o/r/issues/$1' }]]]);
});

test('Add JIRA Pattern and Add YouTrack Pattern ask for the address and add the project key pattern; Escape adds nothing', async () => {
  const page = await open('datagrip');
  page.tool('Add…').click(); page.pick('Add JIRA Pattern');
  assert.equal(page.dialog().attributes.get('aria-label'), 'Add JIRA Issue Navigation Pattern');
  assert.ok(page.field('Enter JIRA installation URL:'));
  page.type('Enter JIRA installation URL:', 'ftp://jira.example.com');
  page.press('OK');
  assert.match(page.status(), /http or https address/);
  page.type('Enter JIRA installation URL:', 'https://jira.example.com/');
  page.press('OK');
  page.tool('Add…').click(); page.pick('Add YouTrack Pattern');
  assert.equal(page.dialog().attributes.get('aria-label'), 'Add YouTrack Issue Navigation Pattern');
  page.type('Enter YouTrack installation URL:', 'https://yt.example.com/youtrack');
  page.press('OK');
  page.tool('Add…').click(); page.pick('Add YouTrack Pattern');
  page.type('Enter YouTrack installation URL:', 'https://other.example.com');
  page.escape();
  assert.equal(page.dialog(), undefined);
  page.tool('Add…').click(); page.pick('Add Issue Navigation Link'); page.press('Cancel');
  assert.equal(page.dialog(), undefined);
  assert.deepEqual(page.rows(), [['\\b[A-Z][A-Z0-9_]+-\\d+\\b', 'https://jira.example.com/browse/$0'],
    ['\\b[A-Z][A-Z0-9_]+-\\d+\\b', 'https://yt.example.com/youtrack/issue/$0']]);
  assert.equal(page.row(1).attributes.get('aria-selected'), 'true');
});

test('Edit changes the selected row, Remove takes it away and Apply writes what is left', async () => {
  const stored = [{ issueRegexp: 'RB-(\\d+)', linkRegexp: 'https://issues.example.com/RB-$1' },
    { issueRegexp: 'GH-(\\d+)', linkRegexp: 'https://code.example.com/issues/$1' }];
  const page = await open('intellij', stored);
  assert.deepEqual(page.rows(), stored.map(item => [item.issueRegexp, item.linkRegexp]));
  assert.deepEqual(page.tools(), ['on', 'off', 'off']);
  page.row(1).listeners.get('mousedown')();
  assert.deepEqual(page.tools(), ['on', 'on', 'on']);
  page.tool('Edit').click();
  assert.equal(page.dialog().attributes.get('aria-label'), 'Edit Issue Navigation Link');
  assert.equal(page.field('Issue ID (regular expression):').value, 'GH-(\\d+)');
  assert.equal(page.field('Issue link (replacement expression):').value, 'https://code.example.com/issues/$1');
  page.type('Issue link (replacement expression):', 'https://code.example.com/r/issues/$1');
  page.press('OK');
  assert.deepEqual(page.rows()[1], ['GH-(\\d+)', 'https://code.example.com/r/issues/$1']);
  page.row(0).listeners.get('mousedown')();
  page.tool('Remove').click();
  assert.deepEqual(page.rows(), [['GH-(\\d+)', 'https://code.example.com/r/issues/$1']]);
  await page.apply();
  assert.deepEqual(page.writes, [[key, [{ issueRegexp: 'GH-(\\d+)', linkRegexp: 'https://code.example.com/r/issues/$1' }]]]);
});
