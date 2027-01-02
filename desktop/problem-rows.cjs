'use strict';

// Problems of Code OSS puts the problems of a file by their severity, always. Here somebody else may say how they are ordered and which of them
// stand together below the name of their inspection (Sort By and Group by Inspection in View Options; desktop/workbench/
// rocketbrainInspectionProblems.ts says it). As long as nobody does, the tree is as it was.
const folder = 'src/vs/workbench/contrib/markers/browser/';
module.exports = { files: [{
  sourcePath: `${folder}markersModel.ts`,
  sourceSha256: 'd25619e3c7dec2cbf18db94b2351307e83f8cbf0548863301ccc515e98afb6ac',
  edits: [
    ['export type MarkerElement = ResourceMarkers | Marker | RelatedInformation;\n',
      'export type MarkerElement = ResourceMarkers | Marker | RelatedInformation;\n\n' +
      '/** Rocketbrain: the order of the problems of a file and the name of the group that one stands in. turn: goes up with every change of the two. */\n' +
      'export const problemRows: { turn: number; compare?(a: IMarker, b: IMarker): number; groupOf?(marker: IMarker): string | undefined } = { turn: 0 };\n' +
      'const mostSevere = (row: ResourceMarkers) => row.markers.reduce((most, item) => Math.max(most, item.marker.severity), 0);\n'],
    ['\t\tres = MarkerSeverity.compare(firstMarkerOfA.marker.severity, firstMarkerOfB.marker.severity);\n', '\t\tres = MarkerSeverity.compare(mostSevere(a), mostSevere(b));\n'],
    ['\tprivate _cachedMarkers: Marker[] | undefined;\n', '\tprivate _cachedMarkers: Marker[] | undefined;\n\tprivate _turn = 0;\n\tprivate readonly _groups = new Map<string, ProblemGroup>();\n'],
    ['\t\tif (!this._cachedMarkers) {\n', '\t\tif (!this._cachedMarkers || this._turn !== problemRows.turn) {\n\t\t\tthis._turn = problemRows.turn;\n'],
    ['\thas(uri: URI) {\n',
      '\t/** Those without a group first, then the groups by name. A group stays the same object, so that an open one stays open. */\n' +
      '\tget rows(): readonly (Marker | ProblemGroup)[] {\n\t\tif (!problemRows.groupOf) {\n\t\t\treturn this.markers;\n\t\t}\n\t\tconst single: Marker[] = [], found = new Map<string, Marker[]>();\n' +
      '\t\tfor (const marker of this.markers) {\n\t\t\tconst name = problemRows.groupOf(marker.marker);\n\t\t\tif (!name) {\n\t\t\t\tsingle.push(marker);\n\t\t\t} else {\n\t\t\t\tfound.set(name, [...found.get(name) ?? [], marker]);\n\t\t\t}\n\t\t}\n' +
      '\t\treturn [...single, ...[...found].sort(([a], [b]) => a.localeCompare(b)).map(([name, markers]) => {\n\t\t\tconst group = this._groups.get(name) ?? new ProblemGroup(`${this.id}:${name}`, name, markers);\n\t\t\tgroup.markers = markers;\n\t\t\tthis._groups.set(name, group);\n\t\t\treturn group;\n\t\t})];\n\t}\n\n' +
      '\thas(uri: URI) {\n'],
    ['\t\treturn MarkerSeverity.compare(a.marker.severity, b.marker.severity)\n', '\t\treturn (problemRows.compare ? problemRows.compare(a.marker, b.marker) : MarkerSeverity.compare(a.marker.severity, b.marker.severity))\n'],
    ['export interface MarkerChangesEvent {\n',
      '/** Rocketbrain: the problems that one inspection found in a file. */\n' +
      'export class ProblemGroup extends RelatedInformation {\n\tconstructor(id: string, readonly name: string, public markers: Marker[]) {\n\t\tsuper(id, markers[0].marker, { resource: markers[0].resource, message: name, startLineNumber: 0, startColumn: 0, endLineNumber: 0, endColumn: 0 });\n\t}\n}\n\n' +
      'export interface MarkerChangesEvent {\n'],
  ],
}, {
  sourcePath: `${folder}markersTreeViewer.ts`,
  sourceSha256: '671ab982fe86e5f9cc37b53cb9b0c8615ccfef91c4da68e85cd1ce9230a6f9e4',
  edits: [
    ["import { ResourceMarkers, Marker, RelatedInformation, MarkerElement, MarkerTableItem } from './markersModel.js';\n", "import { ResourceMarkers, Marker, RelatedInformation, MarkerElement, MarkerTableItem, ProblemGroup } from './markersModel.js';\n"],
    ['\t\tif (element instanceof RelatedInformation) {\n\t\t\treturn Messages', '\t\tif (element instanceof ProblemGroup) {\n\t\t\treturn element.name;\n\t\t}\n\t\tif (element instanceof RelatedInformation) {\n\t\t\treturn Messages'],
    ['node.children.reduce((r, n) => r + (n.visible ? 1 : 0), 0)', 'node.children.reduce((r, n) => r + (!n.visible ? 0 : n.element as unknown instanceof ProblemGroup ? n.children.filter(item => item.visible).length : 1), 0)'],
    ['\t\tconst relatedInformation = node.element.raw;\n',
      '\t\tconst relatedInformation = node.element.raw, isGroup = node.element instanceof ProblemGroup;\n\t\ttemplateData.lnCol.parentElement?.classList.toggle(\'rb-problem-group\', isGroup);\n' +
      '\t\tif (isGroup) {\n\t\t\ttemplateData.resourceLabel.set(\'\');\n\t\t\ttemplateData.lnCol.textContent = \'\';\n\t\t\ttemplateData.description.set(relatedInformation.message);\n\t\t\treturn;\n\t\t}\n'],
    ['\t\t\treturn this.filterMarker(element, parentVisibility);\n\t\t} else {\n',
      '\t\t\treturn this.filterMarker(element, parentVisibility);\n\t\t} else if (element instanceof ProblemGroup) {\n\t\t\treturn element.markers.some(marker => this.filterMarker(marker, parentVisibility) !== false) ? parentVisibility : false;\n\t\t} else {\n'],
  ],
}, {
  sourcePath: `${folder}markersView.ts`,
  sourceSha256: 'f7db413f12fcde3f895b630ac79f93b9c8d975ce05f66b7e842a905113713f1f',
  edits: [
    ["import { ITreeContextMenuEvent, ITreeElement, ITreeEvent, ITreeNode, ITreeRenderer } from '../../../../base/browser/ui/tree/tree.js';\n", "import { IObjectTreeElement, ITreeContextMenuEvent, ITreeEvent, ITreeNode, ITreeRenderer, ObjectTreeElementCollapseState } from '../../../../base/browser/ui/tree/tree.js';\n"],
    ['MarkersModel, MarkerTableItem, RelatedInformation, ResourceMarkers } from', 'MarkersModel, MarkerTableItem, ProblemGroup, RelatedInformation, ResourceMarkers } from'],
    ['function createResourceMarkersIterator(resourceMarkers: ResourceMarkers): Iterable<ITreeElement<MarkerElement>> {\n\treturn Iterable.map(resourceMarkers.markers, m => {\n',
      'function createResourceMarkersIterator(resourceMarkers: { readonly rows: readonly (Marker | ProblemGroup)[] }): Iterable<IObjectTreeElement<MarkerElement>> {\n\treturn Iterable.map(resourceMarkers.rows, m => {\n' +
      '\t\tif (m instanceof ProblemGroup) {\n\t\t\treturn { element: m, children: createResourceMarkersIterator({ rows: m.markers }), collapsed: ObjectTreeElementCollapseState.PreserveOrCollapsed };\n\t\t}\n'],
    ['\t\tconst { resource, selection } = element instanceof Marker ?', '\t\tconst { resource, selection } = element instanceof ProblemGroup ? { resource: null, selection: null } : element instanceof Marker ?'],
    ['\t\t\t\tif (resourceMarkerNode.visible && markerNode.visible) {\n\t\t\t\t\tfiltered++;\n',
      '\t\t\t\tif (resourceMarkerNode.visible && markerNode.visible) {\n\t\t\t\t\tfiltered += markerNode.element instanceof ProblemGroup ? markerNode.children.filter(item => item.visible).length : 1;\n'],
    ['\t\t\tfor (const markerNode of resourceNode.children) {\n', '\t\t\tfor (const markerNode of resourceNode.children.flatMap(item => item.element instanceof ProblemGroup ? item.children : [item])) {\n'],
  ],
}] };
