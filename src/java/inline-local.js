'use strict';

const {singleEdit} = require('./extract-value');
const {validIdentifier} = require('./file-templates');

const validSpan = (range, length) => Number.isSafeInteger(range?.start) && Number.isSafeInteger(range?.end) &&
  range.start >= 0 && range.end > range.start && range.end <= length;
const supportedType = type => typeof type === 'string' && type.length <= 512 &&
  /^[\p{ID_Start}$_][\p{ID_Continue}$_.]*(?:\[\])*$/u.test(type);

function declarationRemoval(before, declaration) {
  const lineStart = before.lastIndexOf('\n', declaration.start - 1) + 1;
  const newline = before.indexOf('\n', declaration.end);
  const lineEnd = newline < 0 ? before.length : newline;
  if (/^[ \t]*$/.test(before.slice(lineStart, declaration.start)) && /^[ \t\r]*$/.test(before.slice(declaration.end, lineEnd))) {
    return { start: lineStart, end: newline < 0 ? lineEnd : newline + 1 };
  }
  return declaration;
}

function buildLocalInline(before, proof) {
  if (proof?.error) throw Error(proof.error);
  const { name, type, declaration, initializer, uses } = proof || {};
  const valid = range => validSpan(range, before.length);
  if (!validIdentifier(name) || !supportedType(type) || !valid(declaration) || !valid(initializer) ||
      initializer.start <= declaration.start || initializer.end >= declaration.end || !uses?.length) {
    throw Error('Javac did not provide an exact Java local declaration and its uses.');
  }
  if (/\/[/*]/.test(before.slice(declaration.start, initializer.start) + before.slice(initializer.end, declaration.end))) {
    throw Error('Move comments outside the declaration before inlining this Java local.');
  }
  const replacement = '((' + type + ')(' + before.slice(initializer.start, initializer.end) + '))';
  const removal = declarationRemoval(before, declaration);
  const ranges = [], edits = [{ ...removal, text: '' }];
  let after = before.slice(0, removal.start);
  let previousEnd = removal.end;
  if (uses.length * replacement.length > 128 * 1024) throw Error('The Java inline replacement exceeds the review limit.');
  for (const { range } of uses) {
    if (!valid(range) || range.start < previousEnd || before.slice(range.start, range.end) !== name) {
      throw Error('Javac returned an unexpected Java local usage span.');
    }
    after += before.slice(previousEnd, range.start);
    ranges.push({ start: after.length, end: after.length + replacement.length });
    after += replacement;
    edits.push({ ...range, text: replacement });
    previousEnd = range.end;
  }
  after += before.slice(previousEnd);
  return { after, ranges, edits, edit: singleEdit(before, after) };
}

function buildVariableInline(before, proof) {
  if (!proof?.variant) return buildLocalInline(before, proof);
  const {variant, name, type, bindingRange, initializer, literal, uses} = proof;
  const valid = range => validSpan(range, before.length);
  const pattern = variant === 'pattern';
  if (!validIdentifier(name) || !supportedType(type) || !uses?.length || uses.length > 100 ||
      (pattern ? !valid(bindingRange) || before.slice(bindingRange.start, bindingRange.end).trimStart() !== name ||
        !valid(initializer) || initializer.end >= bindingRange.start :
        variant !== 'constant' || typeof literal !== 'string' || !literal || literal.length > 8192)) {
    throw Error('Javac did not provide an exact Java pattern binding or constant.');
  }
  const replacement = '((' + type + ')(' + (pattern ? before.slice(initializer.start, initializer.end) : literal) + '))';
  if (uses.length * replacement.length > 128 * 1024) throw Error('The Java inline replacement exceeds the review limit.');
  const edits = pattern ? [{...bindingRange,text:''}] : [];
  const ranges = [];
  let offset = 0;
  for (const {range, spelling} of uses) {
    if (!valid(range) || range.start < (edits.at(-1)?.end ?? 0) || before.slice(range.start, range.end) !== spelling) {
      throw Error('Javac returned an unexpected Java pattern or constant usage span.');
    }
    edits.push({...range,text:replacement});
  }
  let after = '';
  for (const {start,end,text} of edits) {
    after += before.slice(offset,start);
    if (text) ranges.push({start:after.length,end:after.length + text.length});
    after += text;
    offset = end;
  }
  after += before.slice(offset);
  return {after,ranges,edits,edit:singleEdit(before,after)};
}

function mappedStart(start, edits) {
  let shift = 0;
  for (const edit of edits) {
    if (start < edit.start) break;
    if (start < edit.end) throw Error('A Java binding overlaps the edited declaration or use.');
    shift += edit.text.length - (edit.end - edit.start);
  }
  return start + shift;
}

function verifyLocalInline(proof, draft, verified) {
  if (verified?.error) throw Error(verified.error);
  const mapBinding = binding => binding && { ...binding, start: mappedStart(binding.start, draft.edits) };
  const expression = { ...proof.expression, bindings: proof.expression.bindings.map(mapBinding) };
  if (verified?.checked?.length !== proof.uses.length || verified.checked.some((item, index) => {
    const context = proof.uses[index].context.map(part => ({ ...part, binding: mapBinding(part.binding) }));
    return item.type !== proof.type || JSON.stringify(item.expression) !== JSON.stringify(expression) ||
      JSON.stringify(item.context) !== JSON.stringify(context);
  })) {
    throw Error('The proposed inline edit changed a Java binding, expression type or surrounding operation.');
  }
}

module.exports = {buildLocalInline, buildVariableInline, verifyLocalInline};
