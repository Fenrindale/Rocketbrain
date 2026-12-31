'use strict';

// Introspection Level in the rows of Database Explorer (src/db/introspection-levels.js). The extension writes the level of a row behind its context value, as in
// 'rocketbrain.tree.mysql.schema#2.0.2': what was set there, what it gets without that, and what the row shows. The menus get the first part as viewItem and
// the second as rocketbrain.introspectionLevel, for the marks of the submenu. With '!' at the end the row shows the level before its name, as View Options wants it.
// Runs after the other patches of treeView.ts.

function replaceOne(source, before, after) {
  const start = source.indexOf(before);
  if (start < 0 || source.indexOf(before, start + before.length) >= 0) throw new Error('The pinned tree level insertion point was not unique.');
  return source.slice(0, start) + after + source.slice(start + before.length);
}

const overlay = "\t\treturn new Map([\n\t\t\t['view', this.id],\n\t\t\t['viewItem', element.contextValue]\n\t\t]);";
const field = '\treadonly schemaCount: HTMLButtonElement;\n';
const made = "\t\tconst icon = DOM.prepend(resourceLabel.element, DOM.$('.custom-view-tree-node-item-icon'));\n";
const returned = '\t\treturn { resourceLabel, icon, checkboxContainer, actionBar, schemaCount, container };';
const drawn = "\t\ttemplateData.resourceLabel.element.classList.toggle('rb-data-source-row',";
const anchors = [overlay, field, made, returned, drawn];

function patchLevelRows(source) {
  source = replaceOne(source, overlay, [
    "\t\tconst [row, level] = (element.contextValue ?? '').split('#');",
    '\t\treturn new Map<string, unknown>([',
    "\t\t\t['view', this.id],",
    "\t\t\t['viewItem', element.contextValue === undefined ? undefined : row],",
    "\t\t\t...(level === undefined ? [] : [['rocketbrain.introspectionLevel', level.replace('!', '')] as [string, unknown]])",
    '\t\t]);'].join('\n'));
  source = replaceOne(source, field, `${field}\treadonly introspectionLevel: HTMLElement;\n`);
  source = replaceOne(source, made, `${made}\t\tconst introspectionLevel = DOM.$('span.rb-introspection-level');\n\t\tintrospectionLevel.hidden = true;\n\t\ticon.after(introspectionLevel);\n`);
  source = replaceOne(source, returned, returned.replace('schemaCount, container', 'schemaCount, introspectionLevel, container'));
  source = replaceOne(source, drawn, [
    "\t\tconst rowLevel = this.treeViewId === 'rocketbrain.databases' ? /#(\\d)\\.\\d\\.([123])!$/.exec(node.contextValue ?? '') : null;",
    '\t\ttemplateData.introspectionLevel.hidden = !rowLevel;',
    "\t\ttemplateData.introspectionLevel.className = rowLevel ? `rb-introspection-level rb-level-${rowLevel[2]}${rowLevel[1] === '0' ? '' : ' rb-level-own'}` : 'rb-introspection-level';",
    "\t\ttemplateData.introspectionLevel.title = rowLevel ? `Introspection Level ${rowLevel[2]}${rowLevel[1] === '0' ? '' : ', set here'}` : '';",
    drawn].join('\n'));
  // The other tests of the renderer are about the row alone.
  return source.replaceAll("$/.test(node.contextValue ?? '')", "$/.test((node.contextValue ?? '').split('#')[0])");
}

module.exports = { patchLevelRows, anchors };
