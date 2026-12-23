'use strict';

const crypto = require('node:crypto');

// A click on a name in an editor. The keymaps of IntelliJ IDEA and DataGrip 2026.3 have Go to Declaration or Usages on
// Ctrl+Click and on the middle button, Go to Type Declaration on Ctrl+Shift+Click, and IntelliJ IDEA has Go to
// Implementation on Ctrl+Alt+Click. Code OSS knows the click with Ctrl alone: Alt opens the declaration at the side, Shift
// changes nothing and the middle button waits for a setting. Here a click asks the workbench for the command of the key of
// the same action (rocketbrainEditKeys.ts); what the workbench does not take stays with Code OSS.
const gesturePath = 'src/vs/editor/contrib/gotoSymbol/browser/link/clickLinkGesture.ts';
const gestureSha256 = '382393020ac114bd001cb47b356751074a9ea3e19661d43ab2e237e15b2ca55a';
const definitionPath = 'src/vs/editor/contrib/gotoSymbol/browser/link/goToDefinitionAtPosition.ts';
const definitionSha256 = 'cbaefd41550a066fe7b88908bbbf855645290bd5cd4941f7790dc4cd3d43099f';
const clickCommand = 'rocketbrain.desktop.clickNavigation';

function replaceOnce(source, original, replacement) {
  const first = source.indexOf(original);
  if (first < 0 || source.indexOf(original, first + original.length) >= 0) throw new Error(`Pinned click anchor is missing or repeated: ${original.slice(0, 60)}`);
  return source.slice(0, first) + replacement + source.slice(first + original.length);
}

function pinned(source, sourcePath, sha256) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return normalized;
}

/** The gesture: the middle button alone counts as the click with the modifier, and the event says whether Shift was held. */
function patchClickGesture(source) {
  source = replaceOnce(source, '\tpublic readonly isNoneOrSingleMouseDown: boolean;\n',
    '\tpublic readonly isNoneOrSingleMouseDown: boolean;\n\tpublic readonly hasShiftModifier: boolean;\n');
  // With a key held the middle button belongs to the rectangular selection; the setting that opens links keeps its own way.
  source = replaceOnce(source, "if (this.isMiddleClick && opts.mouseMiddleClickAction === 'ctrlLeftClick') {",
    "if (this.isMiddleClick && (opts.mouseMiddleClickAction === 'ctrlLeftClick' || opts.mouseMiddleClickAction === 'default'\n" +
    '\t\t\t&& !source.event.ctrlKey && !source.event.shiftKey && !source.event.altKey && !source.event.metaKey)) {');
  return replaceOnce(source, 'this.isNoneOrSingleMouseDown = (source.event.detail <= 1);',
    'this.isNoneOrSingleMouseDown = (source.event.detail <= 1);\n\t\tthis.hasShiftModifier = source.event.shiftKey;');
}

/** The click itself: its kind goes to the workbench, and only a declaration that the workbench leaves is opened by Code OSS. */
function patchClickRoutes(source) {
  source = replaceOnce(source, "import { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation.js';\n",
    "import { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation.js';\n" +
    "import { ICommandService } from '../../../../../platform/commands/common/commands.js';\n");
  source = replaceOnce(source, 'this.gotoDefinition(mouseEvent.target.position!, mouseEvent.hasSideBySideModifier)', 'this.rocketbrainClick(mouseEvent)');
  return replaceOnce(source, '\tprivate async gotoDefinition(position: Position, openToSide: boolean): Promise<unknown> {\n',
    `\t// Shift asks for the type and the modifier of the side for the implementation. Both together belong to the rectangular
\t// selection. Before the workbench has its command, a click for the declaration is opened as Code OSS opens it.
\tprivate async rocketbrainClick(mouseEvent: ClickLinkMouseEvent): Promise<unknown> {
\t\tif (mouseEvent.hasShiftModifier && mouseEvent.hasSideBySideModifier) {
\t\t\treturn undefined;
\t\t}
\t\tconst position = mouseEvent.target.position!;
\t\tconst kind = mouseEvent.hasShiftModifier ? 'type' : mouseEvent.hasSideBySideModifier ? 'implementation' : 'declaration';
\t\tthis.editor.setPosition(position);
\t\tconst commands = this.editor.invokeWithinContext(accessor => accessor.get(ICommandService));
\t\tconst taken = await commands.executeCommand<boolean>('${clickCommand}', kind).then(undefined, () => false);
\t\treturn taken || kind !== 'declaration' ? undefined : this.gotoDefinition(position, false);
\t}

\tprivate async gotoDefinition(position: Position, openToSide: boolean): Promise<unknown> {
`);
}

const patchClickGestureSource = source => patchClickGesture(pinned(source, gesturePath, gestureSha256));
const patchClickRoutesSource = source => patchClickRoutes(pinned(source, definitionPath, definitionSha256));

module.exports = { gesturePath, gestureSha256, definitionPath, definitionSha256, clickCommand, patchClickGesture, patchClickRoutes,
  patchClickGestureSource, patchClickRoutesSource };
