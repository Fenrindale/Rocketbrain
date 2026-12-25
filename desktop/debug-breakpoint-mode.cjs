'use strict';

const crypto = require('node:crypto');

// What a breakpoint does at a hit goes to the Java debugger in the field `mode` (rocketbrainBreakpointLook.ts). Code OSS sends that field
// with the breakpoints of lines only, so the method breakpoints and field watchpoints send it here as well. A condition or a count that is
// taken away from one of these two stayed in force: an update without a text was no change.
const sourcePath = 'src/vs/workbench/contrib/debug/common/debugModel.ts';
const sourceSha256 = '56f1445388d4477f30c28832355e41423cda6176aa0fbff4708856575e788e78';

const update = (kind, type) => [
  `\tupdate${type}(id: string, update: { ${kind === 'functionBreakpoint' ? 'name?: string; ' : ''}hitCondition?: string; condition?: string }): void {`,
  `\tupdate${type}(id: string, update: { ${kind === 'functionBreakpoint' ? 'name?: string; ' : ''}hitCondition?: string; condition?: string; mode?: string }): void {`
];
const taken = kind => [
  `\t\t\tif (typeof update.condition === 'string') {\n\t\t\t\t${kind}.condition = update.condition;\n\t\t\t}\n\t\t\tif (typeof update.hitCondition === 'string') {\n\t\t\t\t${kind}.hitCondition = update.hitCondition;\n\t\t\t}`,
  `\t\t\tif ('condition' in update) {\n\t\t\t\t${kind}.condition = update.condition;\n\t\t\t}\n\t\t\tif ('hitCondition' in update) {\n\t\t\t\t${kind}.hitCondition = update.hitCondition;\n\t\t\t}\n\t\t\tif ('mode' in update) {\n\t\t\t\t${kind}.mode = update.mode;\n\t\t\t}`
];
const edits = [
  update('functionBreakpoint', 'FunctionBreakpoint'), taken('functionBreakpoint'), update('dataBreakpoint', 'DataBreakpoint'), taken('dataBreakpoint'),
  ['\t\t\tname: this.name,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t};',
    '\t\t\tname: this.name,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t\tmode: this.mode,\n\t\t} as DebugProtocol.FunctionBreakpoint;'],
  ['\t\t\taccessType: this.accessType,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t};',
    '\t\t\taccessType: this.accessType,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t\tmode: this.mode,\n\t\t} as DebugProtocol.DataBreakpoint;']
];

function patchText(source) {
  return edits.reduce((text, [from, to]) => {
    if (text.split(from).length !== 2) throw new Error('A pinned place of the breakpoint model is missing or repeated.');
    return text.replace(from, () => to);
  }, source);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, patchText, patchSource };
