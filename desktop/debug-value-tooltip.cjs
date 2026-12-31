'use strict';

const crypto = require('node:crypto');

// Settings > Debugger > Data Views: whether the value of an expression is shown under the pointer, and after how long. Code OSS has a delay
// made of that of the other tooltips and no switch. When the tooltip is off, the value is there as long as Alt is held; when it is on, Alt
// shows the documentation in its place, which Code OSS does already.
const sourcePath = 'src/vs/workbench/contrib/debug/browser/debugEditorContribution.ts';
const sourceSha256 = '0200717c01475beb6ed50df4612ebe448a1f4c0f0fe78e1d2539170d9b583a1d';

const edits = [
  ['\t\tconst baseDelay = this.editorHoverOptions?.delay || 0;\n',
    `\t\tconst ownDelay = this.configurationService.getValue<number>('rocketbrain.debug.valueTooltipDelay');
\t\tif (typeof ownDelay === 'number' && ownDelay >= 0) {
\t\t\treturn ownDelay;
\t\t}
\t\tconst baseDelay = this.editorHoverOptions?.delay || 0;\n`],
  ['\t\t\tif (this.hoverPosition && !this.altPressed) {\n', '\t\t\tif (this.hoverPosition && this.altPressed === this.showsValueByAlt) {\n'],
  ['\tprivate get hoverDelay() {\n', `\tprivate get showsValueByAlt(): boolean {
\t\treturn this.configurationService.getValue('rocketbrain.debug.valueTooltip') === false;
\t}

\t// The value under the pointer for as long as the key is down. Away from the text the other tooltips are free, and nothing is shown.
\tprivate showValueByAlt(ownerDocument: Document): void {
\t\tif (this.altPressed) {
\t\t\treturn;
\t\t}
\t\tthis.altPressed = true;
\t\tif (this.hoverPosition && this.defaultHoverLockout.value) {
\t\t\tthis.showHover(this.hoverPosition.position, false, this.hoverPosition.event);
\t\t}
\t\tconst onKeyUp = new DomEmitter(ownerDocument, 'keyup');
\t\tconst listener = Event.any<KeyboardEvent | boolean>(this.hostService.onDidChangeFocus, onKeyUp.event)(event => {
\t\t\tif (!isKeyboardEvent(event) || new StandardKeyboardEvent(event).keyCode === KeyCode.Alt) {
\t\t\t\tthis.altPressed = false;
\t\t\t\tthis.showHoverScheduler.cancel();
\t\t\t\tthis.hoverWidget.hide();
\t\t\t\tlistener.dispose();
\t\t\t\tonKeyUp.dispose();
\t\t\t}
\t\t});
\t}

\tprivate get hoverDelay() {\n`],
  ['\t\t\tif (standardKeyboardEvent.keyCode === KeyCode.Alt) {\n\t\t\t\tthis.altPressed = true;\n',
    `\t\t\tif (standardKeyboardEvent.keyCode === KeyCode.Alt && this.showsValueByAlt) {
\t\t\t\tthis.showValueByAlt(ownerDocument);
\t\t\t} else if (standardKeyboardEvent.keyCode === KeyCode.Alt) {
\t\t\t\tthis.altPressed = true;\n`]
];

function patchText(source) {
  return edits.reduce((text, [from, to]) => {
    if (text.split(from).length !== 2) throw new Error('A pinned place of the value tooltip is missing or repeated.');
    return text.replace(from, () => to);
  }, source);
}
function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n'), received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, patchText, patchSource };
