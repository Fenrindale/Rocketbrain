'use strict';

// Editor > General > Editor Tabs > Database: what the tabs of tables, views and routines say. The name alone (`stock`); with its
// schema (`inventory.stock`) when that is asked for or two open objects of one source have one name; the data source behind it
// (`stock [Books]`) when the project has more than one. Long names lose their middle.

const NAME = 20, PART = 18, QUALIFIED = 36, SOURCE = 25;

/** At most `most` characters: the middle becomes one character. */
function shortened(text, most) {
  const letters = [...String(text)];
  if (letters.length <= most) return String(text);
  const end = Math.floor(most / 2);
  return letters.slice(0, most - end - 1).join('') + '…' + letters.slice(-end).join('');
}

/** `objects`: { source, schema, name, mark } in any order, where mark stands behind the name (` (DDL)`). Answers their texts. */
function objectTabNames(objects, { qualified = false, short = true, sources = 1 } = {}) {
  const schemas = new Map(), key = object => JSON.stringify([object.source, object.name]);
  for (const object of objects) schemas.set(key(object), (schemas.get(key(object)) ?? new Set()).add(object.schema ?? ''));
  return objects.map(object => {
    const name = String(object.name), schema = object.schema ? String(object.schema) : '';
    let text = short ? shortened(name, NAME) : name;
    if (schema && (qualified || schemas.get(key(object)).size > 1)) {
      text = `${schema}.${name}`;
      if (short && [...text].length > QUALIFIED) text = `${shortened(schema, PART)}.${shortened(name, PART)}`;
    }
    text += object.mark ?? '';
    return sources > 1 && object.source ? `${text} [${short ? shortened(object.source, SOURCE) : object.source}]` : text;
  });
}

/** The object of a definition by its address: /Database/<source>/<schema>/<folder>/<name>?rbDdlProfile=<source>. */
function definitionObject(uri) {
  if (!['rocketbrain-object-source', 'rocketbrain-object-edit'].includes(uri?.scheme) || !uri.query?.startsWith('rbDdlProfile=')) return undefined;
  const parts = /^\/Database\/[^/]+\/([^/]+)\/(tables|views|triggers|routines|sequences|types|synonyms|constants|packages|rules|users)\/([^/]+)$/u.exec(uri.path);
  return parts ? { source: uri.query.slice('rbDdlProfile='.length), schema: parts[2] === 'users' ? '' : parts[1], name: parts[3], mark: ['views', 'routines'].includes(parts[2]) || parts[2] === 'triggers' && uri.scheme === 'rocketbrain-object-edit' ? '' : ' (DDL)' } : undefined;
}

const settingKeys = { qualified: 'editorTabs.qualifiedNames', short: 'editorTabs.shortenNames' };
/** The two settings, read from `rocketbrain.database`. */
function objectTabSettings(vscode) {
  const settings = vscode.workspace?.getConfiguration?.('rocketbrain.database');
  return { qualified: settings?.get?.(settingKeys.qualified, false) === true, short: settings?.get?.(settingKeys.short, true) !== false };
}

module.exports = { SOURCE, definitionObject, objectTabNames, objectTabSettings, shortened };
