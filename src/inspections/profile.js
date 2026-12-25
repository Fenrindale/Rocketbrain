'use strict';

// An inspection profile in the files IntelliJ IDEA and DataGrip keep in a project (.idea/inspectionProfiles): what differs from the
// defaults of catalog.json, one inspection_tool element for each inspection. What Rocketbrain does not know is kept as it stands in the file,
// and so are the options of an inspection, which options.js reads and writes.

const CATALOG = require('./catalog.json');

const LIMIT = 4 * 1024 * 1024;
const PROJECT_DEFAULT = 'Project Default';
const IDE_DEFAULT = 'Default';
// The severities of the original's list, strongest first, with the letter catalog.json uses and what an editor of Code OSS can show.
const SEVERITIES = Object.freeze([
  ['ERROR', 'E', 'error'], ['WARNING', 'W', 'warning'], ['DEBUGGER_SUGGESTION', 'D', 'info'], ['WEAK WARNING', 'w', 'info'],
  ['SERVER PROBLEM', 'P', 'warning'], ['GRAMMAR_ERROR', 'G', 'info'], ['TYPO', 'Y', 'info'], ['STYLE_SUGGESTION', 'S', 'info'],
  ['TEXT ATTRIBUTES', 'T', 'info'], ['INFORMATION', 'N', 'none'], ['INFO', 'I', 'info'],
]);
const LEVEL_OF = Object.freeze(Object.fromEntries(SEVERITIES.map(([name, letter]) => [letter, name])));
const SHOWN_AS = Object.freeze(Object.fromEntries(SEVERITIES.map(([name, , shown]) => [name, shown])));
const HIGHLIGHTS = Object.freeze({ u: 'NOT_USED_ELEMENT_ATTRIBUTES', d: 'DEPRECATED_ATTRIBUTES', i: 'INFO_ATTRIBUTES', r: 'REASSIGNED_LOCAL_VARIABLE_ATTRIBUTES' });

const parsed = new Map();
// The inspections of a mode: { group, name, id, on, level, highlight, cleanup, language }.
function inspections(mode) {
  const kind = mode === 'database' ? 'database' : 'java';
  if (!parsed.has(kind)) {
    const rows = [];
    let group = '';
    for (const line of CATALOG[kind]) {
      if (line.startsWith('# ')) { group = line.slice(2); continue; }
      const [name, id, marks, language = ''] = line.split('|');
      const [, off, letter, attribute, cleanup] = /^(-?)([A-Za-z])([udir]?)(c?)$/.exec(marks);
      rows.push(Object.freeze({ group, name, id, on: !off, level: LEVEL_OF[letter], highlight: HIGHLIGHTS[attribute] || '', cleanup: Boolean(cleanup),
        language: language === '?' ? '' : language }));
    }
    parsed.set(kind, rows);
  }
  return parsed.get(kind);
}
const SQL = new Set(['MySQL', 'Oracle', 'PostgreSQL', 'SQL', 'SQL server']);
let withSql;
/** Those that a mode looks for and its Inspections page shows. The list of IntelliJ IDEA was recorded without SQL. As Rocketbrain inspects SQL files there too, its groups stand among the others, by name. */
function shownInspections(mode) {
  if (mode === 'database') return inspections(mode); if (withSql) return withSql;
  const groups = Object.entries(Object.groupBy(inspections('database').filter(row => SQL.has(row.group)), row => row.group)); withSql = [...inspections(mode)];
  const home = row => row.group.split(' > ')[0].toLowerCase();
  for (const [name, rows] of groups) { const at = withSql.findIndex(row => home(row) > name.toLowerCase()); withSql.splice(at < 0 ? withSql.length : at, 0, ...rows); }
  return withSql;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = text => text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/giu, (all, decimal, hex, name) => {
  if (name) return ENTITIES[name] ?? all;
  const code = decimal ? parseInt(decimal, 10) : parseInt(hex, 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const encode = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[\r\n\t]/g, character => `&#${character.charCodeAt(0)};`);

// Elements with their attributes and the text they came from.
function readXml(text) {
  if (typeof text !== 'string' || text.length > LIMIT) throw Error('The inspection profile is too large.');
  if (/<!(?:DOCTYPE|ENTITY)/iu.test(text)) throw Error('An inspection profile has no DOCTYPE.');
  const root = { name: '', attributes: {}, children: [], from: 0 }, open = [root];
  const part = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|</gu;
  for (let match; (match = part.exec(text));) {
    const [all, closing, name, attributes, empty] = match;
    if (all === '<') throw Error('The inspection profile is not well formed.');
    if (!name) continue;
    if (closing) {
      const element = open.pop();
      if (!open.length || element.name !== name) throw Error('The inspection profile is not well formed.');
      element.source = text.slice(element.from, part.lastIndex);
      continue;
    }
    if (open.length > 64) throw Error('The inspection profile is nested too deeply.');
    const element = { name, attributes: {}, children: [], from: match.index };
    for (const [, key, quoted] of attributes.matchAll(/([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/gu)) element.attributes[key] = decode(quoted.slice(1, -1));
    open.at(-1).children.push(element);
    if (empty) element.source = all; else open.push(element);
  }
  if (open.length !== 1) throw Error('The inspection profile is not well formed.');
  return root;
}
const child = (element, name) => element?.children.find(item => item.name === name);
const option = (element, name) => element?.children.find(item => item.name === 'option' && item.attributes.name === name);

// A level an older or newer version names is kept; one Rocketbrain does not know shows like a warning.
const levelOf = value => typeof value === 'string' && value.length <= 80 && value ? value : 'WARNING';
// Some inspections keep options beside the state, as attributes of the same element.
const STATE = new Set(['class', 'name', 'level', 'enabled', 'enabled_by_default', 'editorAttributes']);
const moreOf = ({ attributes }) => { const more = Object.entries(attributes).filter(([name]) => !STATE.has(name)); return more.length ? { more: Object.fromEntries(more) } : {}; };
const readTool = element => {
  const { attributes } = element;
  return {
    ...moreOf(element),
    on: attributes.enabled !== 'false',
    level: levelOf(attributes.level),
    highlight: attributes.editorAttributes || '',
    // The state of everything that is in none of the scopes.
    rest: attributes.enabled_by_default === undefined ? attributes.enabled !== 'false' : attributes.enabled_by_default !== 'false',
    scopes: element.children.filter(item => item.name === 'scope' && item.attributes.name).map(scope => ({ name: scope.attributes.name,
      on: scope.attributes.enabled !== 'false', level: levelOf(scope.attributes.level), highlight: scope.attributes.editorAttributes || '', ...moreOf(scope),
      kept: scope.children.map(item => item.source) })),
    kept: element.children.filter(item => item.name !== 'scope').map(item => item.source),
  };
};

function readProfile(text) {
  const root = readXml(text), component = child(root, 'component');
  const element = child(component, 'profile') || child(root, 'profile') || child(root, 'inspections');
  if (!element) throw Error('The file has no inspection profile.');
  const name = option(element, 'myName')?.attributes.value ?? element.attributes.profile_name ?? '';
  const tools = {};
  for (const item of element.children) {
    if (item.name === 'inspection_tool' && item.attributes.class) tools[item.attributes.class] = readTool(item);
  }
  return {
    name: name.trim().slice(0, 200), description: option(element, 'myDescription')?.attributes.value ?? '',
    order: (child(option(element, 'scopesOrder'), 'list')?.children ?? []).map(item => item.attributes.value).filter(Boolean),
    tools,
    attributes: Object.fromEntries(Object.entries(element.attributes).filter(([key]) => key !== 'version' && key !== 'profile_name')),
    kept: element.children.filter(item => item.name !== 'inspection_tool' && !['myName', 'myDescription', 'scopesOrder'].includes(item.attributes.name)).map(item => item.source),
  };
}

// Kept elements stand in the file with the indentation they had; theirs is put under the new place.
const indented = (source, depth) => {
  const lines = source.split(/\r?\n/u), rest = lines.slice(1).filter(line => line.trim());
  const strip = Math.min(...rest.map(line => /^\s*/u.exec(line)[0].length));
  const own = lines.slice(1).map(line => line.trim() ? '  '.repeat(depth) + line.slice(Number.isFinite(strip) ? strip : 0) : line);
  return '  '.repeat(depth) + [lines[0], ...own].join('\n');
};
const written = attributes => Object.entries(attributes || {}).map(([name, value]) => ` ${name}="${encode(value)}"`).join('');
const attributesOf = ({ level, on, highlight, more }) => ` level="${encode(level)}" enabled="${on}"${highlight ? ` editorAttributes="${encode(highlight)}"` : ''}${written(more)}`;

function writeProfile(profile, { project = true } = {}) {
  const base = project ? 2 : 1, pad = depth => '  '.repeat(depth), lines = [];
  if (project) lines.push('<component name="InspectionProjectProfileManager">');
  lines.push(`${pad(base - 1)}<profile version="1.0"${written(profile.attributes)}>`);
  lines.push(`${pad(base)}<option name="myName" value="${encode(profile.name)}" />`);
  if (profile.description) lines.push(`${pad(base)}<option name="myDescription" value="${encode(profile.description)}" />`);
  if (profile.order?.length) {
    lines.push(`${pad(base)}<option name="scopesOrder">`, `${pad(base + 1)}<list>`, ...profile.order.map(name => `${pad(base + 2)}<option value="${encode(name)}" />`),
      `${pad(base + 1)}</list>`, `${pad(base)}</option>`);
  }
  for (const source of profile.kept || []) lines.push(indented(source, base));
  for (const id of Object.keys(profile.tools).sort()) {
    const tool = profile.tools[id];
    const head = `${pad(base)}<inspection_tool class="${encode(id)}" enabled="${tool.on}" level="${encode(tool.level)}" enabled_by_default="${tool.scopes.length ? tool.rest : tool.on}"` +
      (tool.highlight ? ` editorAttributes="${encode(tool.highlight)}"` : '') + written(tool.more);
    if (!tool.scopes.length && !tool.kept?.length) { lines.push(`${head} />`); continue; }
    lines.push(`${head}>`);
    for (const scope of tool.scopes) {
      const start = `${pad(base + 1)}<scope name="${encode(scope.name)}"${attributesOf(scope)}`;
      if (scope.kept?.length) lines.push(`${start}>`, ...scope.kept.map(source => indented(source, base + 2)), `${pad(base + 1)}</scope>`);
      else lines.push(`${start} />`);
    }
    for (const source of tool.kept || []) lines.push(indented(source, base + 1));
    lines.push(`${pad(base)}</inspection_tool>`);
  }
  lines.push(`${pad(base - 1)}</profile>`);
  if (project) lines.push('</component>');
  return lines.join('\n');
}

const newProfile = name => ({ name, description: '', order: [], tools: {}, attributes: {}, kept: [] });
// The state of an inspection in a profile, whether the profile names it or not.
function toolState(profile, row) {
  const own = profile?.tools[row.id];
  return own || { on: row.on, level: row.level, highlight: '', rest: row.on, scopes: [], kept: [] };
}
const sameAsDefault = (row, tool) => tool.on === row.on && tool.level === row.level && !tool.scopes.length && !tool.kept?.length && !tool.more && (!tool.highlight || tool.highlight === row.highlight);

const text = (value, limit) => typeof value === 'string' && value.length <= limit && !/[\0-\x08\x0b\x0c\x0e-\x1f]/u.test(value);
// What the page sends back, checked before anything is written. What the file had and the page does not show comes from before.
function checkedProfile(value, before) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  if (!name || !text(name, 200) || /[\r\n]/u.test(name)) throw Error('An inspection profile needs a name.');
  if (!text(value.description ?? '', 10000)) throw Error('The description of the profile is too long.');
  const order = Array.isArray(value.order) ? value.order : [];
  if (order.length > 200 || order.some(item => !text(item, 200) || !item)) throw Error('The order of the scopes cannot be saved.');
  const tools = {};
  const entries = Object.entries(value.tools && typeof value.tools === 'object' ? value.tools : {});
  if (entries.length > 10000) throw Error('The profile names too many inspections.');
  const state = item => {
    if (!text(item?.level, 80) || !item.level || !text(item.highlight ?? '', 200)) throw Error('A severity of the profile cannot be saved.');
    return { on: item.on === true, level: item.level, highlight: item.highlight || '' };
  };
  for (const [id, tool] of entries) {
    if (!/^[\w.$ -]{1,200}$/u.test(id)) throw Error('An inspection of the profile cannot be saved.');
    const scopes = Array.isArray(tool?.scopes) ? tool.scopes : [];
    if (scopes.length > 200 || scopes.some(scope => !text(scope?.name, 200) || !scope.name)) throw Error('A scope of the profile cannot be saved.');
    const old = before?.tools[id], more = item => item?.more ? { more: item.more } : {};
    tools[id] = { ...state(tool), ...more(old), rest: scopes.length ? tool.rest === true : tool.on === true, kept: old?.kept || [],
      scopes: scopes.map(scope => { const own = old?.scopes.find(item => item.name === scope.name); return { name: scope.name, ...state(scope), ...more(own), kept: own?.kept || [] }; }) };
  }
  return { name, description: value.description ?? '', order, tools, attributes: before?.attributes || {}, kept: before?.kept || [] };
}

// Which profile a project uses: its own one by name, or the one chosen for the whole IDE.
function readProfilesSettings(source) {
  const settings = child(child(readXml(source), 'component'), 'settings');
  return { name: option(settings, 'PROJECT_PROFILE')?.attributes.value || PROJECT_DEFAULT, project: option(settings, 'USE_PROJECT_PROFILE')?.attributes.value !== 'false',
    kept: (settings?.children ?? []).filter(item => item.name !== 'version' && !['PROJECT_PROFILE', 'USE_PROJECT_PROFILE'].includes(item.attributes.name)).map(item => item.source) };
}
function writeProfilesSettings({ name, project, kept = [] }) {
  return ['<component name="InspectionProjectProfileManager">', '  <settings>', ...kept.map(source => indented(source, 2)),
    ...name && name !== PROJECT_DEFAULT ? [`    <option name="PROJECT_PROFILE" value="${encode(name)}" />`] : [],
    ...project ? [] : ['    <option name="USE_PROJECT_PROFILE" value="false" />'], '    <version value="1.0" />', '  </settings>', '</component>'].join('\n');
}

// The file of a profile, named after it as the original does: what a file name cannot hold becomes an underscore.
const profileFileName = name => `${name.replace(/[^\p{L}\p{N}.-]+/gu, '_').replace(/^\.+/u, '_').slice(0, 100) || '_'}.xml`;

module.exports = { PROJECT_DEFAULT, IDE_DEFAULT, SEVERITIES, SHOWN_AS, encode, inspections, shownInspections, readXml, readProfile, writeProfile, newProfile, toolState, sameAsDefault, checkedProfile,
  readProfilesSettings, writeProfilesSettings, profileFileName };
