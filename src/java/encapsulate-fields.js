'use strict';

const { inspectClass, directMethods, emitMembers, materializeMembers } = require('./member-generation');
const { lexJava, rangeAt } = require('../spring/java');

const FIELD_VISIBILITY = new Set(['private', 'protected', 'package', 'as-is']);
const ACCESSOR_VISIBILITY = new Set(['public', 'protected', 'package', 'private']);

function inspectEncapsulatableClass(text, offset) {
  const model = inspectClass(text, offset);
  const fields = model.fields.filter(field => {
    if (!Number.isInteger(field.nameStart) || !Number.isInteger(field.nameEnd) ||
        !Number.isInteger(field.declarationEnd) || field.nameEnd > field.declarationEnd ||
        text.slice(field.nameStart, field.nameEnd) !== field.name) return false;
    return Number.isInteger(field.typeStart) && field.typeStart >= field.offset &&
      field.typeStart < field.nameStart;
  });
  if (!fields.length) throw Error('Select a simple instance field in a top-level Java class.');
  return { ...model, fields };
}

function accessorDispatchSafety(text, model) {
  const { tokens } = lexJava(text);
  const at = tokens.findIndex(token => token.start === model.start && token.text === 'class');
  const opening = tokens.findIndex((token, index) => index > at && token.text === '{');
  if (at < 1 || opening < 0) throw Error('Review a complete top-level Java class.');
  const header = tokens.slice(at + 2, opening);
  return {
    finalOwner: tokens[at - 1].text === 'final',
    inheritedContract: header.some(token => ['extends', 'implements'].includes(token.text))
  };
}

function append(edits, uri, source, start, end, newText, reason) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start ||
      end > source.length || typeof newText !== 'string') throw Error('Invalid reviewed Java field edit.');
  const row = edits.get(uri) || [];
  row.push({ start, end, newText, reason });
  edits.set(uri, row);
}

function accessorName(field, kind) {
  const cap = field.name[0].toUpperCase() + field.name.slice(1);
  return kind === 'get' ? (field.type === 'boolean' ? 'is' : 'get') + cap : 'set' + cap;
}

function fieldVisibilityEdit(field, visibility) {
  if (visibility === 'as-is') return null;
  if (field.visibility) {
    return { start: field.visibility.start, end: field.visibility.end,
      newText: visibility === 'package' ? '' : visibility };
  }
  if (visibility === 'package') return null;
  return { start: field.typeStart, end: field.typeStart, newText: visibility + ' ' };
}

function rewriteReference(source, reference, field, { getter, setter }, ownerUri, model,
  useAccessorsWhenAccessible) {
  const { start, end, uri } = reference;
  if (!Number.isInteger(start) || !Number.isInteger(end) || source.slice(start, end) !== field.name ||
      end - start !== field.name.length) throw Error('JDT returned a field reference outside its exact name.');
  if (uri === ownerUri && start === field.nameStart) return null;
  if (!useAccessorsWhenAccessible && uri === ownerUri && start >= model.start && start < model.closing) return null;
  const before = source.slice(Math.max(0, start - 2), start);
  const after = source.slice(end);
  if (/(?:\+\+|--)$/u.test(before) || /^(?:\+\+|--|(?:[+\-*/%&|^]|<<|>>|>>>)=)/u.test(after.trimStart())) {
    throw Error('Increment and compound field writes need a separate semantic rewrite.');
  }
  if (/^\s*=(?!=)/u.test(after)) {
    if (!setter) throw Error('A selected field write requires a setter.');
    const lineStart = source.lastIndexOf('\n', start - 1) + 1;
    const lineEndAt = source.indexOf('\n', end);
    const lineEnd = lineEndAt < 0 ? source.length : lineEndAt;
    const left = source.slice(lineStart, start);
    const leftMatch = /^([ \t]*)((?:[\p{L}_$][\p{L}\p{N}_$]*\.)?)$/u.exec(left);
    const right = source.slice(end, lineEnd);
    const rightMatch = /^\s*=\s*(.+?)\s*;([ \t]*(?:\/\/[^\r]*)?)(\r?)$/u.exec(right);
    if (!leftMatch || !rightMatch || !rightMatch[1].trim()) {
      throw Error('Only a complete, single-line field assignment can be rewritten safely.');
    }
    return { start: lineStart, end: lineEnd,
      newText: leftMatch[1] + leftMatch[2] + setter + '(' + rightMatch[1].trim() + ');' +
        rightMatch[2] + rightMatch[3] };
  }
  if (!getter) throw Error('A selected field read requires a getter.');
  return { start, end, newText: getter + '()' };
}

function checkAndMaterialize(source, edits) {
  const ordered = [...edits].sort((a, b) => b.start - a.start || b.end - a.end);
  let last = source.length + 1;
  for (const entry of ordered) {
    if (entry.end > last || entry.start > entry.end) throw Error('Field edits overlap or are out of order.');
    last = entry.start;
  }
  let text = source;
  for (const entry of ordered) text = text.slice(0, entry.start) + entry.newText + text.slice(entry.end);
  return { text, edits: ordered.map(entry => ({ range: rangeAt(source, entry.start, entry.end), newText: entry.newText })) };
}

function buildFieldEncapsulation({ ownerUri, ownerText, offset, sources, selected, references,
  methods = [], fieldVisibility = 'private', accessorVisibility = 'public',
  useAccessorsWhenAccessible = false, indent = '    ' }) {
  if (typeof ownerUri !== 'string' || typeof ownerText !== 'string' || !Array.isArray(sources) ||
      !sources.some(source => source.uri === ownerUri && source.text === ownerText) ||
      !Array.isArray(selected) || selected.length < 1 || selected.length > 20 ||
      !FIELD_VISIBILITY.has(fieldVisibility) || !ACCESSOR_VISIBILITY.has(accessorVisibility) ||
      typeof useAccessorsWhenAccessible !== 'boolean' || !/^(?: {1,8}|\t)$/u.test(indent)) {
    throw Error('Select bounded Java fields and valid accessor options.');
  }
  if (fieldVisibility !== 'private' && !useAccessorsWhenAccessible) {
    throw Error('This bounded visibility choice requires replacing every bound field reference.');
  }
  const model = inspectEncapsulatableClass(ownerText, offset);
  const dispatch = accessorDispatchSafety(ownerText, model);
  if (dispatch.inheritedContract && accessorVisibility !== 'private') {
    throw Error('Inherited methods can change dispatch after accessor generation. Review this class separately.');
  }
  const keys = new Set(), generated = [], planned = new Map(), accessorByField = new Map();
  const available = new Map(model.fields.map(field => [field.name, field]));
  const sourceByUri = new Map(sources.map(source => [source.uri, source.text]));
  if (sourceByUri.size !== sources.length || sources.some(source => !source?.uri || typeof source.text !== 'string')) {
    throw Error('The Java source review contains duplicate or invalid files.');
  }
  for (const option of selected) {
    const field = available.get(option?.name);
    if (!field || keys.has(field.name) || typeof option.getter !== 'boolean' ||
        typeof option.setter !== 'boolean' || !option.getter && !option.setter || field.final && option.setter) {
      throw Error('Select distinct eligible fields and supported getter/setter choices.');
    }
    keys.add(field.name);
    const accessor = option.getter && option.setter ? 'both' : option.getter ? 'get' : 'set';
    const ownerMethods = directMethods({ methods }, model.owner);
    const members = emitMembers(model, { kind: 'accessors', fields: [field.name], accessor }, ownerMethods);
    for (const member of members) {
      if (generated.some(candidate => candidate.name === member.name && candidate.params === member.params)) {
        throw Error('Selected fields would generate colliding accessor methods.');
      }
      generated.push({ ...member,
        declaration: member.declaration.replace(/^public /u,
          accessorVisibility === 'package' ? '' : accessorVisibility + ' ') });
    }
    accessorByField.set(field.name, {
      getter: option.getter ? accessorName(field, 'get') : null,
      setter: option.setter ? accessorName(field, 'set') : null
    });
    const modifier = fieldVisibilityEdit(field, fieldVisibility);
    if (modifier) append(planned, ownerUri, ownerText, modifier.start, modifier.end, modifier.newText, 'visibility');
  }
  const addition = materializeMembers(ownerText, model, generated, indent);
  append(planned, ownerUri, ownerText, addition.offset, addition.offset, addition.insertion, 'accessors');
  let referenceCount = 0, rewrittenUsages = 0;
  for (const name of keys) {
    const field = available.get(name), locations = references?.[name];
    if (!Array.isArray(locations) || (referenceCount += locations.length) > 500) {
      throw Error('The Java engine returned an incomplete or excessive field reference list.');
    }
    const seen = new Set();
    for (const ref of locations) {
      const source = sourceByUri.get(ref?.uri);
      if (source === undefined || !Number.isInteger(ref.start) || !Number.isInteger(ref.end)) {
        throw Error('A field reference lies outside the reviewed Java source project.');
      }
      const key = ref.uri + '\0' + ref.start + '\0' + ref.end;
      if (seen.has(key)) throw Error('The Java engine returned a duplicate field reference.');
      seen.add(key);
      const replacement = rewriteReference(source, ref, field, accessorByField.get(name), ownerUri, model,
        useAccessorsWhenAccessible);
      if (replacement) {
        append(planned, ref.uri, source, replacement.start, replacement.end, replacement.newText, 'usage');
        rewrittenUsages++;
      }
    }
  }
  if (rewrittenUsages && (!dispatch.finalOwner || dispatch.inheritedContract)) {
    throw Error('Rewriting field usages requires a final class without an extends or implements contract.');
  }
  const updates = [];
  for (const [uri, edits] of planned) {
    const before = sourceByUri.get(uri), after = checkAndMaterialize(before, edits);
    if (after.text === before) continue;
    if (Buffer.byteLength(after.text) > 512 * 1024) throw Error('The Java field result exceeds the file size limit.');
    updates.push({ uri, before, after: after.text, edits: after.edits });
  }
  if (!updates.length || updates.length > 30) throw Error('No bounded Java field edits were produced.');
  return { model, selected: selected.map(option => ({ ...option })), updates,
    referenceCount, fieldVisibility, accessorVisibility, useAccessorsWhenAccessible };
}

module.exports = { inspectEncapsulatableClass, buildFieldEncapsulation };
