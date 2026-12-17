'use strict';

const path = require('node:path');

// Inspection results as files: a page for a browser, the XML files IntelliJ IDEA writes and reads again (View Offline Inspection
// Results…), and SARIF 2.1.0 for other tools.
// A report here is { title, profile, root: the folder of the project, inspections: { id: { name, group, help, language } },
// problems: [{ id, level, message, file, module?, package?, owner?: { kind, name }, line, column, endLine, endColumn, start, end, text }] }.

const encode = text => String(text ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10ffff}]/gu, '').replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
const slashed = file => file.replaceAll('\\', '/');
const within = (root, file) => { const own = root && path.relative(root, file); return own && !own.startsWith('..') && !path.isAbsolute(own) ? slashed(own) : undefined; };
const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const grouped = (list, of) => { const groups = new Map(); for (const item of list) { const name = of(item); if (!groups.has(name)) groups.set(name, []); groups.get(name).push(item); } return [...groups].sort(([a], [b]) => byName(a, b)); };

function exportHtml(report) {
  const { inspections, problems, root } = report, name = file => within(root, file) ?? slashed(file), level = { ERROR: 'error', WARNING: 'warning' };
  const inspection = ([id, list]) => `<details><summary>${encode(inspections[id]?.name ?? id)} <span>${list.length}</span></summary>\n${inspections[id]?.help ? `<p>${encode(inspections[id].help)}</p>\n` : ''}${grouped(list, item => item.file).map(([file, own]) => `<h3>${encode(name(file))}</h3>\n<ul>\n${own
    .map(item => `<li class="${level[item.level] ?? 'info'}"><code>${item.line}:${item.column}</code> ${encode(item.message)}</li>`).join('\n')}\n</ul>`).join('\n')}\n</details>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width">
<title>${encode(report.title)}</title>
<style>
:root { color-scheme: light dark; font: 14px/1.5 system-ui, sans-serif; }
body { max-width: 70em; margin: 2em auto; padding: 0 1em; }
h1 { font-size: 1.4em; } h2 { margin: 1.5em 0 .3em; font-size: 1.1em; } h3 { margin: .8em 0 .2em; font-size: 1em; font-weight: 600; }
summary { cursor: pointer; } summary span, p { opacity: .7; } details { margin: .3em 0 .3em 1em; }
ul { margin: 0; padding: 0; list-style: none; } li { padding: .1em .6em; border-left: 3px solid #888; } li.warning { border-color: #c90; } li.error { border-color: #d33; }
code { display: inline-block; min-width: 5em; opacity: .7; }
</style>
</head>
<body>
<h1>${encode(report.title)}</h1>
<p>Profile: ${encode(report.profile)}. Problems: ${problems.length}.</p>
${grouped(problems, item => inspections[item.id]?.group ?? 'General').map(([group, list]) => `<h2>${encode(group)} <span>${list.length}</span></h2>\n${grouped(list, item => item.id).sort(([a], [b]) => byName(inspections[a]?.name ?? a, inspections[b]?.name ?? b)).map(inspection).join('\n')}`).join('\n')}
</body>
</html>
`;
}

/** The files by name: one for each inspection, and one with the descriptions. */
function exportXml({ inspections, problems, profile, root }) {
  const files = new Map(), address = file => { const own = within(root, file); return own === undefined ? `file://${file.startsWith('/') ? '' : '/'}${slashed(file)}` : `file://$PROJECT_DIR$/${own}`; };
  for (const [id, list] of grouped(problems, item => item.id)) {
    const about = inspections[id] ?? { name: id }, rows = list.map(item => ['<problem>', `  <file>${encode(address(item.file))}</file>`, `  <line>${item.line}</line>`, ...item.module ? [`  <module>${encode(item.module)}</module>`] : [], ...item.package === undefined ? [] : [`  <package>${encode(item.package || '<default>')}</package>`],
      `  <entry_point TYPE="${item.owner ? encode(item.owner.kind) : 'file'}" FQNAME="${encode(item.owner ? item.owner.name : address(item.file))}" />`, `  <problem_class id="${encode(id)}" severity="${encode(item.level)}" attribute_key="${{ ERROR: 'ERRORS_ATTRIBUTES', WARNING: 'WARNING_ATTRIBUTES' }[item.level] ?? 'INFO_ATTRIBUTES'}">${encode(about.name)}</problem_class>`,
      `  <description>${encode(item.message)}</description>`, `  <highlighted_element>${encode(item.text)}</highlighted_element>`, ...about.language ? [`  <language>${encode(about.language)}</language>`] : [], `  <offset>${item.column - 1}</offset>`, `  <length>${item.end - item.start}</length>`, '</problem>'].join('\n'));
    files.set(`${id.replace(/[^\w.-]/gu, '_')}.xml`, `<problems is_local_tool="true">\n${rows.join('\n')}\n</problems>\n`);
  }
  const used = Object.entries(inspections).filter(([id]) => problems.some(item => item.id === id));
  files.set('.descriptions.xml', `<inspections profile="${encode(profile)}">\n${grouped(used, ([, about]) => about.group ?? 'General').map(([group, list]) => { const parts = group.split(' > '), last = parts.pop(); return `  <group name="${encode(last)}" path="${encode(parts.join(','))}">\n${list
    .map(([id, about]) => `    <inspection shortName="${encode(id)}" displayName="${encode(about.name)}"${about.language ? ` language="${encode(about.language)}"` : ''} enabled="true">${encode(about.help)}</inspection>`).join('\n')}\n  </group>`; }).join('\n')}\n</inspections>\n`);
  return files;
}

function exportSarif({ inspections, problems, root, version }) {
  const ids = [...new Set(problems.map(item => item.id))].sort(byName), level = { ERROR: 'error', WARNING: 'warning' };
  return `${JSON.stringify({ $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: [{
    tool: { driver: { name: 'Rocketbrain', ...version ? { version } : {}, rules: ids.map(id => ({ id, shortDescription: { text: inspections[id]?.name ?? id }, ...inspections[id]?.help ? { fullDescription: { text: inspections[id].help } } : {}, properties: { group: inspections[id]?.group ?? 'General' } })) } },
    columnKind: 'utf16CodeUnits',
    results: problems.map(item => { const own = within(root, item.file); return { ruleId: item.id, ruleIndex: ids.indexOf(item.id), level: level[item.level] ?? 'note', message: { text: item.message }, locations: [{ physicalLocation: {
      artifactLocation: own === undefined ? { uri: encodeURI(`file://${item.file.startsWith('/') ? '' : '/'}${slashed(item.file)}`) } : { uri: encodeURI(own), uriBaseId: 'SRCROOT' },
      region: { startLine: item.line, startColumn: item.column, endLine: item.endLine, endColumn: item.endColumn, charOffset: item.start, charLength: item.end - item.start } } }] }; }) }] }, undefined, 2)}\n`;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = text => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/giu, (all, plain, decimal, hex, name) => plain !== undefined ? plain : name ? ENTITIES[name] ?? all : String.fromCodePoint(Math.min(0x10ffff, decimal ? parseInt(decimal, 10) : parseInt(hex, 16))));
/** Reads the XML files of an earlier inspection: { name: text } of one folder. */
function readOffline(files, { root } = {}) {
  const problems = [], inspections = {}; let profile = '';
  const about = Object.entries(files).find(([name]) => name === '.descriptions.xml')?.[1];
  if (about) {
    profile = decode(/<inspections\b[^>]*\bprofile="([^"]*)"/u.exec(about)?.[1] ?? '');
    for (const [, head, body] of about.matchAll(/<group\b([^>]*)>([\s\S]*?)<\/group>/gu)) {
      const of = (text, name) => decode(new RegExp(`\\b${name}="([^"]*)"`, 'u').exec(text)?.[1] ?? ''), group = [...of(head, 'path').split(',').map(item => item.trim()).filter(Boolean), of(head, 'name')].join(' > ');
      for (const [, own, words] of body.matchAll(/<inspection\b([^>]*?)(?:\/>|>([\s\S]*?)<\/inspection>)/gu)) inspections[of(own, 'shortName')] = { name: of(own, 'displayName') || of(own, 'shortName'), group, language: of(own, 'language'), help: decode(words ?? '').replace(/<[^>]*>/gu, ' ').replace(/\s+/gu, ' ').trim() };
    }
  }
  for (const [name, text] of Object.entries(files)) {
    if (name.startsWith('.') || !/<problems\b/u.test(text)) continue;
    for (const [, body] of text.matchAll(/<problem>([\s\S]*?)<\/problem>/gu)) {
      const part = tag => { const found = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'u').exec(body)?.[1]; return found === undefined ? undefined : decode(found); };
      const address = part('file'), line = Number(part('line')), message = part('description')?.replace(/<\/?(?:html|body|code|b|i|tt|pre|span|br)\b[^>]*>/giu, '').replace(/\s+#loc\b/gu, ''); if (!address || message === undefined) continue;
      const [, head = ''] = /<problem_class\b([^>]*)>/u.exec(body) ?? [], id = decode(/\bid="([^"]*)"/u.exec(head)?.[1] ?? '') || name.replace(/\.xml$/iu, ''), level = decode(/\bseverity="([^"]*)"/u.exec(head)?.[1] ?? 'WARNING');
      const [, entry = ''] = /<entry_point\b([^>]*)>/u.exec(body) ?? [], own = address.replace(/^file:\/\//u, ''), file = own.startsWith('$PROJECT_DIR$') ? path.join(root ?? '', own.slice(13)) : path.normalize(/^\/[a-z]:/iu.test(own) ? own.slice(1) : own);
      inspections[id] ??= { name: part('problem_class') || id, group: 'General' };
      problems.push({ id, level, message, file, line: Number.isInteger(line) && line > 0 ? line : 1, column: Math.max(0, Number(part('offset')) || 0) + 1, length: Math.max(0, Number(part('length')) || 0), module: part('module'), package: part('package'), owner: { kind: decode(/\bTYPE="([^"]*)"/u.exec(entry)?.[1] ?? ''), name: decode(/\bFQNAME="([^"]*)"/u.exec(entry)?.[1] ?? '') } });
    }
  }
  return { profile, inspections, problems };
}

module.exports = { exportHtml, exportSarif, exportXml, readOffline };
