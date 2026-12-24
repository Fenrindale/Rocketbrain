'use strict';

const crypto = require('node:crypto');

// What the window shows after much has changed on the disk at once: the colours of files, a tab whose folder was away for a while, and a
// key pressed on a tree that is being read anew. Code OSS missed a part of each.
const readFolderBack = `
	/** A folder that comes back is told without the files in it. The file may be another one by now, so it is read like one that was added. */
	private async returnWithFolder(): Promise<void> {
		if (!await this.fileService.exists(this.resource) || this.isDisposed() || !this.inOrphanMode) {
			return;
		}
		if (this.dirty) {
			this.setOrphaned(false);
		} else {
			await this.resolve().catch(error => this.logService.error(error));
		}
	}
`;
const files = [
  {
    // Of more than 250 changed files one in each folder is told, up to 250 of them. The others kept the colour they were drawn with, or
    // had none. What was asked for before is drawn in some row, or colours a closed folder, and is told as well, and so is one file in each
    // folder that has a row.
    sourcePath: 'src/vs/workbench/api/common/extHostDecorations.ts',
    sourceSha256: 'dd5e702431d976a4f73596b04ba0dc32e56e1fc31d3c9a3510c70950c8233c00',
    edits: [
      ['\textensionDescription: IExtensionDescription;\n}\n', '\textensionDescription: IExtensionDescription;\n\t/** The files the window has asked for. A path may be written in another case there. */\n\tasked: Set<string>;\n}\n' +
        '\nconst toAskedKey = (uri: URI) => `${uri.scheme}://${uri.authority}${uri.path}`.toLowerCase();\n'],
      ['\t\tthis._provider.set(handle, { provider, extensionDescription });\n', '\t\tconst asked = new Set<string>();\n\t\tthis._provider.set(handle, { provider, extensionDescription, asked });\n'],
      ['\t\t\tif (!e) {\n\t\t\t\tthis._proxy.$onDidChange(handle, null);\n', '\t\t\tif (!e) {\n\t\t\t\tasked.clear();\n\t\t\t\tthis._proxy.$onDidChange(handle, null);\n'],
      ['\t\t\tthis._proxy.$onDidChange(handle, picked);\n', '\t\t\tconst folders = new Set<string>();\n\t\t\tconst drawn = array.filter(uri => {\n\t\t\t\tconst key = toAskedKey(uri);\n\t\t\t\tlet isAsked = asked.has(key);\n' +
        '\t\t\t\tfor (let at = key.lastIndexOf(\'/\'); at > 0 && !folders.has(key.slice(0, at)); at = key.lastIndexOf(\'/\', at - 1)) {\n\t\t\t\t\tfolders.add(key.slice(0, at));\n\t\t\t\t\tisAsked ||= asked.has(key.slice(0, at));\n\t\t\t\t}\n\t\t\t\treturn isAsked;\n\t\t\t});\n' +
        '\t\t\tthis._proxy.$onDidChange(handle, [...new Set([...picked, ...drawn])]);\n'],
      ['\t\tconst { provider, extensionDescription: extensionId } = this._provider.get(handle)!;\n',
        '\t\tconst { provider, extensionDescription: extensionId, asked } = this._provider.get(handle)!;\n\t\trequests.forEach(({ uri }) => asked.add(toAskedKey(URI.revive(uri))));\n'],
    ],
  },
  {
    // The tab of a file whose folder was moved away and back stayed struck through until somebody clicked it.
    sourcePath: 'src/vs/workbench/services/textfile/common/textFileEditorModel.ts',
    sourceSha256: 'a842b4305f07da7939ab3a633079a5f19f954bca205ff654eeb101f41cdafdea',
    edits: [
      ["import { extUri } from '../../../../base/common/resources.js';\n", "import { extUri, extUriBiasedIgnorePathCase } from '../../../../base/common/resources.js';\n"],
      ['\t\t\t\tnewInOrphanModeGuess = false;\n\t\t\t\tfileEventImpactsModel = true;\n\t\t\t}\n',
        '\t\t\t\tnewInOrphanModeGuess = false;\n\t\t\t\tfileEventImpactsModel = true;\n\t\t\t} else if (e.rawAdded.some(folder => extUriBiasedIgnorePathCase.isEqualOrParent(this.resource, folder))) {\n\t\t\t\treturn this.returnWithFolder();\n\t\t\t}\n'],
      ['\n\tprivate setOrphaned(orphaned: boolean): void {\n', readFolderBack + '\n\tprivate setOrphaned(orphaned: boolean): void {\n'],
    ],
  },
  {
    // Right on a row waits while the whole tree is being read. Each row has another element after that, so the old one found nothing, and
    // the press was lost. The row itself is kept. An element that is not known yet comes with the read.
    sourcePath: 'src/vs/base/browser/ui/tree/asyncDataTree.ts',
    sourceSha256: '30e4b3aee3cd65ee206409c10738375a2da5d97542de453c1b4550b77f72c604',
    edits: [
      ['\t\tif (this.root.refreshPromise) {\n\t\t\tawait this.root.refreshPromise;\n\t\t\tawait Event.toPromise(this._onDidRender.event);\n\t\t}\n\n\t\tconst node = this.getDataNode(element);\n\n\t\tif (this.tree.hasElement(node) && !this.tree.isCollapsible(node)) {\n\t\t\treturn false;\n',
        '\t\tconst known = this.nodes.get(element as T);\n\n\t\tif (this.root.refreshPromise) {\n\t\t\tawait this.root.refreshPromise;\n\t\t\tawait Event.toPromise(this._onDidRender.event);\n\n' +
        '\t\t\tif (known && this.nodes.get(known.element as T) !== known) {\n\t\t\t\treturn false; // The row is gone.\n\t\t\t}\n\t\t}\n\n\t\tconst node = known ?? this.getDataNode(element);\n\n' +
        '\t\tif (this.tree.hasElement(node) && !this.tree.isCollapsible(node)) {\n\t\t\treturn false;\n'],
    ],
  },
  {
    // On an open row the same key goes to the first row in it, which was looked for with the old element too.
    sourcePath: 'src/vs/workbench/browser/actions/listCommands.ts',
    sourceSha256: '2a2104daeb8f260b8014e4b7197a2ad2318c050c0f9b3074a07077e00c67edd8',
    edits: [
      ['\t\t\tconst focus = focusedElements[0];\n\t\t\twidget.expand(focus).then(didExpand => {\n\t\t\t\tif (focus && !didExpand) {\n\t\t\t\t\tconst child = widget.getFirstElementChild(focus);\n',
        '\t\t\tconst row = widget.getNode(focusedElements[0]);\n\t\t\twidget.expand(focusedElements[0]).then(didExpand => {\n\t\t\t\tconst focus = row.element;\n\t\t\t\tif (focus && !didExpand && widget.hasNode(focus)) {\n\t\t\t\t\tconst child = widget.getFirstElementChild(focus);\n'],
    ],
  },
];

function patchText(file, source) {
  return file.edits.reduce((text, [before, after]) => {
    const first = text.indexOf(before);
    if (first < 0 || text.indexOf(before, first + before.length) >= 0) throw new Error(`Pinned anchor is missing or repeated in ${file.sourcePath}.`);
    return text.slice(0, first) + after + text.slice(first + before.length);
  }, source);
}

function patchSource(file, source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== file.sourceSha256) throw new Error(`Unexpected original ${file.sourcePath} (SHA-256 ${received}).`);
  return patchText(file, normalized);
}

module.exports = { files, patchText, patchSource };
