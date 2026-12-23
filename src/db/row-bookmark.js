'use strict';

// A bookmark on a row of Database Explorer: what it keeps, how it is named and when it is still sound (docs/desktop-04920-explorer-row-keys.md).

const { ICONS } = require('./definition-popup-vscode');

/** The grey text of a bookmark: where the thing is, and its data source. */
const bookmarkPlace = ({ kind, schema, table, sourceName }) => kind === 'source' ? '' : `${kind === 'schema' ? sourceName : [schema, table].filter(Boolean).join('.')} [${sourceName}]`;
/** One row has one address, whatever it is shown as. */
const bookmarkUri = ({ source, kind, schema, table, name }) => `rocketbrain-db-row:/${[source, kind, schema ?? '', table ?? '', name].map(encodeURIComponent).join('/')}`;
const bookmarkIcon = kind => ICONS[kind] ?? 'bookmark';
const isShort = value => typeof value === 'string' && value.length <= 256;
const validBookmark = row => Boolean(row) && ['source', 'sourceName', 'kind', 'name'].every(name => isShort(row[name]) && row[name]) && ['schema', 'table', 'tableKind'].every(name => row[name] === undefined || isShort(row[name]));

module.exports = { bookmarkIcon, bookmarkPlace, bookmarkUri, validBookmark };
