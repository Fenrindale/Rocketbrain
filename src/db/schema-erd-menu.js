'use strict';

// The context menus of a diagram: of its canvas, of the box of a table or a view and of a line, in the order, with the names and the keys DataGrip 2026.3 has them
// (observed 2027-01-01, docs/desktop-05920-virtual-objects.md). A column has none of its own there: its menu is that of its box. The page (schema-erd-view.js) draws them,
// the host (schema-erd-vscode.js) does what they ask for. The menu of the box of a view was not observed: it is that of a table with the names of a view.
//
// A row is { t: title, k: key, s: rows below it, c: what it does, on: what its mark says }, '-' a line between groups. A row without c is there but off, as nothing does it here.
// c: 'page.<what>' is done by the page alone and always there, 'row.<what>' by a command of Database Explorer on the row of the box or of the schema, which is on where offered() has
// it, and 'edge.remove' takes a line away.

const row = (t, c, k) => ({ t, ...(k && { k }), ...(c && { c }) }), sub = (t, s) => ({ t, s }), off = (...titles) => titles.map(title => row(title)), marked = (t, on) => ({ t, c: `page.${on}`, on });

const graph = [sub('Analyze Graph', off('Show Graph Characteristics…', 'Focus On Selected Nodes', 'Focus On Node Neighborhood…', 'Focus On Paths Between Two Nodes…', 'Focus On Cycles…', 'Measure Centrality…', 'Automatic Clustering…'))];
const layout = [sub('Layout', [sub('Orthogonal', off('Compact', 'Hierarchic Groups', 'Hierarchic', 'Orthogonal Groups', 'Series Parallel', 'Channel')), sub('Tree', off('Compact', 'Balloons', 'Edge Bundled Balloons', 'Family', 'Generic', 'Wide')),
  sub('Radial', off('Circular', 'Edge Bundled Circular', 'Radial', 'Edge Bundled Radial', 'Single Cycle')), sub('Nets', off('Organic', 'Edge Bundled Organic', 'Random')), row('Diagram Specific')]),
sub('Orientation', off('↑ Bottom to Top', '↓ Top to Bottom', '→ Left to Right', '← Right to Left')), row('Apply Current Layout', 'page.layout', 'Shift+F5'), row('Auto Route Edges', undefined, 'F5')];
const looks = [sub('Appearance', [marked('Show Grid', 'grid'), marked('Show Edge Labels', 'labels'), row('Show Bridges'), sub('Merge Edges', off('By Sources', 'By Targets')), sub('Edge Shape', off('Arc', 'Bezier', 'Quad Curve', 'Spline', 'Straight Polyline', 'Smoothed Polyline'))]), '-',
  sub('Behaviour', [row('Snap to Grid'), marked('Fit Content After Layout', 'fitAfter'), row('Show Structure View for Selected Node')])];
const out = [...off('Copy Diagram to Clipboard', 'Copy Selection to Clipboard'), sub('Export Diagram', [sub('Open in Web Editor', off('yEd Live', 'JGraph diagrams.net', 'Graphviz Online', 'Graphviz Online with Positions', 'Mermaid Live', 'PlantUML Web Server')),
  sub('Copy to Clipboard', off('as Mermaid', 'as PlantUML', 'as Graphviz DOT', 'as Graphviz DOT with Positions')), sub('Export to File', off('YEd .graphml', 'JGraph .drawio', 'Graphviz .dot', 'Graphviz .dot with Positions', 'Mermaid .md', 'PlantUML', 'IDEA .uml')),
  row('Export to Image…', 'page.image'), row('Print…')])];
const categories = sub('Show Categories', [marked('Key columns', 'keys'), marked('Columns', 'columns'), marked('Virtual foreign keys', 'virtual'), row('Comments')]);
const notes = off('Note', 'Note with element docs');

/** The rows of a menu. `at`: 'canvas', 'line', 'table' or 'view'. */
function diagramMenu(at) {
  const isBox = at === 'table' || at === 'view', word = at === 'view' ? 'View' : 'Table';
  const modify = row(`Modify ${word}…`, 'row.modify', 'Ctrl+F6');
  const element = [sub('Selected Element Actions', [row('Copy', undefined, 'Ctrl+C'), row('Copy Reference', 'row.copyReference', 'Ctrl+Alt+Shift+C'), '-', row('Find Usages', 'row.findUsages', 'Alt+F7'),
    sub('Show', [row('Quick Definition', undefined, 'Ctrl+Shift+I'), row('Quick Type Definition'), row('Quick Documentation', 'row.documentation', 'Ctrl+Q')]),
    sub('Go To', [row('Data', 'row.editData', 'F4'), row('Go to DDL', 'row.goToDdl', 'Ctrl+B'), row('Database Explorer', 'row.reveal', 'Alt+Shift+B')]), '-', modify])];
  const content = sub('Content', [sub('New', isBox ? [row('Column', 'row.newColumn'), row('Unique Key', 'row.newKey'), row('Foreign Key', 'row.newForeignKey'), row('Index', 'row.newIndex'), row('Check', 'row.newCheck'), '-', ...notes]
    : [row('Table', 'row.newTable'), row('Materialized View', 'row.newMaterializedView'), row('View', 'row.newView'), '-', row('Virtual View', 'row.newVirtualView'), ...notes]), categories]);
  const refactor = sub('Refactor', isBox ? [row('Rename…', 'row.rename', 'Shift+F6'), modify, '-', row('Introduce Variable…', undefined, 'Ctrl+Alt+V'), '-', row('Inline…', undefined, 'Ctrl+Alt+N'), '-', row('Move…', undefined, 'F6'), row('Copy…', undefined, 'F5'), row('Safe Delete…', undefined, 'Alt+Delete')]
    : [row('Rename…', undefined, 'Shift+F6'), row('Modify Schema…', undefined, 'Ctrl+F6'), '-', row('Copy…', undefined, 'F5')]);
  // Delete takes a box out of the picture and nothing off the server, as there. On a line nothing could be seen there; here it removes a virtual foreign key of the file.
  const remove = isBox ? [row('Delete', 'page.hide', 'Delete'), '-'] : at === 'line' ? [row('Delete', 'edge.remove', 'Delete'), '-'] : [];
  return [...isBox ? element : [], content, '-', ...remove, ...graph, refactor, '-', ...layout, '-', ...looks, '-', ...out];
}

/**
 * What 'row.<what>' is on for a row of Database Explorer. `value` is its place as its own menu there knows it: placeValue() of tree-place.js, without a value for a row that is not there,
 * with .guarded behind it for a source that is read-only by its options. The conditions are those of desktop/workbench/rocketbrainDatabaseTreeMenu.ts.
 */
function offered(value) {
  const [, family, place, engine] = /^rocketbrain\.tree\.(\w+)\.(schema|table|view)\b(?:\.(postgresql|oracle|sqlserver|h2)\b)?/u.exec(value ?? '') ?? []; if (!family) return [];
  const isKept = !/\.fixed\b/u.test(value), isFree = isKept && !/\.guarded\b/u.test(value), isTold = family !== 'jdbc' || engine === 'postgresql', writes = isFree && isTold, isMany = family === 'mysql' || engine !== undefined;
  if (place === 'schema') return [...writes ? ['newTable', 'newView'] : [], ...writes && engine === 'postgresql' ? ['newMaterializedView'] : [], 'newVirtualView'];
  const isView = place === 'view', noText = isView && /\.noViewDdl\b/u.test(value);
  return ['copyReference', 'findUsages', ...value.includes('.noDocumentation') ? [] : ['documentation'], 'editData', ...noText ? [] : ['goToDdl'], 'reveal',
    ...writes ? ['modify'] : [], ...isView || !writes ? [] : isMany ? ['newColumn', 'newKey', 'newForeignKey', 'newIndex', 'newCheck'] : ['newColumn', 'newIndex'],
    ...isKept && (!isView || (isMany ? engine !== 'oracle' : isTold)) ? ['rename'] : []];
}

module.exports = { diagramMenu, offered };
