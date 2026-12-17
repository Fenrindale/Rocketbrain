'use strict';

// Reads the JSON files that Postman exports (collection format 2.x, https://schema.postman.com) into a .http file and an environment.

const NAMES = { $guid: '$uuid', $randomUUID: '$random.uuid', $randomEmail: '$random.email', $randomFirstName: '$random.name.firstName', $randomLastName: '$random.name.lastName', $randomFullName: '$random.name.fullName', $randomCity: '$random.address.city', $randomCountry: '$random.address.country', $randomIP: '$random.internet.ipV4Address', $randomWord: '$random.lorem.word' };
const names = text => String(text ?? '').replace(/\{\{\s*(\$\w+)\s*\}\}/gu, (whole, name) => Object.hasOwn(NAMES, name) ? `{{${NAMES[name]}}}` : whole);
const used = rows => (Array.isArray(rows) ? rows : []).filter(row => row && !row.disabled && row.enabled !== false && row.key);
const line = text => String(text ?? '').replace(/\s+/gu, ' ').trim();

function addressOf(url) {
  if (typeof url === 'string' || !url) return names(url); if (url.raw) return names(url.raw);
  const host = Array.isArray(url.host) ? url.host.join('.') : url.host ?? '', way = Array.isArray(url.path) ? url.path.map(part => typeof part === 'string' ? part : part?.value ?? '').join('/') : url.path ?? '', query = used(url.query).map(item => `${item.key}=${item.value ?? ''}`).join('&');
  return names(`${url.protocol ? `${url.protocol}://` : ''}${host}${url.port ? `:${url.port}` : ''}${way ? `/${way.replace(/^\//u, '')}` : ''}${query ? `?${query}` : ''}`);
}
// `:id` in an address takes its value from the list of the request.
const filled = (address, url) => used(url?.variable).reduce((text, item) => text.replace(new RegExp(`/:${item.key.replace(/[^\w]/gu, '\\$&')}(?=[/?#]|$)`, 'u'), () => `/${names(item.value)}`), address);

function authorization(auth) {
  if (!auth || auth.type === 'noauth') return []; const given = auth[auth.type], of = key => names(Array.isArray(given) ? given.find(item => item.key === key)?.value : given?.[key]);
  if (auth.type === 'basic' || auth.type === 'digest') return [['Authorization', `${auth.type === 'basic' ? 'Basic' : 'Digest'} ${of('username')} ${of('password')}`.trimEnd()]];
  if (auth.type === 'bearer') return [['Authorization', `Bearer ${of('token')}`]]; if (auth.type === 'apikey' && of('in') !== 'query') return [[of('key') || 'X-Api-Key', of('value')]]; return [];
}
function bodyOf(body, headers) {
  const typed = value => { if (!headers.some(([name]) => name.toLowerCase() === 'content-type')) headers.push(['Content-Type', value]); };
  if (!body || body.disabled) return []; if (body.mode === 'raw') { const kinds = { json: 'application/json', xml: 'application/xml', html: 'text/html', javascript: 'application/javascript', text: 'text/plain' }, kind = kinds[body.options?.raw?.language]; if (body.raw && kind) typed(kind); return body.raw ? [names(body.raw).replace(/\r\n/gu, '\n')] : []; }
  if (body.mode === 'urlencoded') { typed('application/x-www-form-urlencoded'); return [used(body.urlencoded).map(item => `${names(item.key)} = ${names(item.value)}`).join(' &\n')]; }
  if (body.mode === 'formdata') {
    typed('multipart/form-data; boundary=border'); const parts = used(body.formdata).flatMap(item => { const files = item.type === 'file' ? [item.src].flat().filter(Boolean) : undefined; return files ? files.map(file => ({ item, file })) : [{ item }]; });
    return [...parts.flatMap(({ item, file }) => ['--border', `Content-Disposition: form-data; name="${names(item.key)}"${file === undefined ? '' : `; filename="${file.split(/[\\/]/u).pop()}"`}`, ...item.contentType ? [`Content-Type: ${item.contentType}`] : [], '', file === undefined ? names(item.value) : `< ${file}`]), '--border--'];
  }
  if (body.mode === 'file') return body.file?.src ? [`< ${body.file.src}`] : []; if (body.mode === 'graphql') return [names(body.graphql?.query), ...body.graphql?.variables ? ['', names(typeof body.graphql.variables === 'string' ? body.graphql.variables : JSON.stringify(body.graphql.variables, undefined, 2))] : []]; return [];
}

/** A collection as the text of a .http file; `name` is the one it has in Postman. */
function fromCollection(text) {
  let source; try { source = JSON.parse(text.replace(/^\uFEFF/u, '')); } catch (error) { throw Error(`The collection is no valid JSON: ${error.message}`, { cause: error }); }
  source = source?.collection ?? source; if (!Array.isArray(source?.item)) throw Error('This file is no Postman collection'); const blocks = []; let scripts = 0;
  const walk = (items, folders, above, depth) => { if (depth > 30) return; for (const item of items) {
    const auth = item?.auth ?? above; if (Array.isArray(item?.item)) { walk(item.item, [...folders, line(item.name)], auth, depth + 1); continue; } if (!item?.request) continue;
    const request = typeof item.request === 'string' ? { url: item.request } : item.request, headers = used(request.header).map(one => [names(one.key), names(one.value)]), graph = request.body?.mode === 'graphql'; if (!headers.some(([name]) => name.toLowerCase() === 'authorization')) headers.push(...authorization(request.auth ?? auth));
    const body = bodyOf(request.body, headers), own = [...item.event ?? []].filter(event => [event?.script?.exec].flat().some(one => typeof one === 'string' && one.trim())).length; scripts += own; const about = typeof request.description === 'string' ? request.description : request.description?.content, notes = [...about ? about.trim().split(/\r?\n/u).map(one => `# ${one}`.trimEnd()) : [], ...own ? ['# The scripts this request has in Postman were not taken over.'] : []];
    blocks.push([`### ${[...folders, line(item.name) || 'Request'].join(' / ')}`, ...notes, `${graph ? 'GRAPHQL' : (request.method ?? 'GET').toUpperCase()} ${filled(addressOf(request.url), request.url)}`, ...headers.map(([name, value]) => `${name}: ${line(value)}`), ...body.length ? ['', ...body] : []].join('\n'));
  } };
  walk(source.item, [], source.auth, 0); const variables = used(source.variable).map(item => `@${line(item.key).replace(/\s/gu, '_')} = ${line(names(item.value))}`);
  return { name: line(source.info?.name) || 'collection', requests: blocks.length, scripts, text: `${[variables.join('\n'), ...blocks].filter(Boolean).join('\n\n')}\n` };
}
/** An exported environment: its name and its values. */
function fromEnvironment(text) {
  let source; try { source = JSON.parse(text.replace(/^\uFEFF/u, '')); } catch (error) { throw Error(`The environment is no valid JSON: ${error.message}`, { cause: error }); }
  if (!Array.isArray(source?.values)) throw Error('This file is no Postman environment'); return { name: line(source.name) || 'postman', values: Object.fromEntries(used(source.values).filter(item => item.type !== 'secret').map(item => [item.key, names(item.value)])), secrets: Object.fromEntries(used(source.values).filter(item => item.type === 'secret').map(item => [item.key, names(item.value)])) };
}

module.exports = { fromCollection, fromEnvironment };
