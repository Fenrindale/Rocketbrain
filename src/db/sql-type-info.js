'use strict';

const { sourceLayout } = require('./sql-analysis');

const KNOWN_FAMILIES = new Set(['integer', 'decimal', 'floating', 'string', 'binary',
  'temporal', 'json', 'boolean', 'null']);

function displayType(type) {
  if (!type || !KNOWN_FAMILIES.has(type.family)) return null;
  const name = typeof type.dbType === 'string' && type.dbType.length <= 128
    ? type.dbType : type.family;
  return name + (type.nullable === true && type.family !== 'null' ? ' (nullable)' : '');
}

function tokenAt(tokens, offset) {
  const current = tokens.find(token => token.start <= offset && offset < token.end);
  return current?.kind !== 'symbol' ? current :
    tokens.findLast(token => token.end === offset && token.start < token.end &&
      token.kind !== 'symbol') || current;
}

// The SQL binder knows concrete column references and selected projection results.
// Do not infer a nested expression's type from its enclosing projection.
function typeInfoAt(model, offset) {
  if (!model || typeof model.text !== 'string' || !Number.isSafeInteger(offset) ||
      offset < 0 || offset > model.text.length) return null;
  let layout;
  try { layout = sourceLayout(model.text); } catch { return null; }
  const token = tokenAt(layout.tokens, offset);
  if (layout.nonCode.some(part => part.start <= offset && offset < part.end) &&
      !(token?.kind === 'string' && token.start <= offset && offset < token.end)) return null;
  if (!token || token.kind === 'symbol') return null;

  const reference = model.references?.find(item => item.start === token.start &&
    item.end === token.end && item.kind === 'column' && displayType(item.type));
  if (reference) return { text: displayType(reference.type), kind: 'column',
    name: reference.name, provenance: reference.type.dbType ? 'catalog' : 'static' };

  if (token.kind === 'number') return { text: /[.eE]/u.test(token.value) ? 'decimal' : 'integer',
    kind: 'literal', provenance: 'static' };
  if (token.kind === 'string') return { text: 'string', kind: 'literal', provenance: 'static' };
  if (token.kind === 'word' && ['TRUE', 'FALSE', 'NULL'].includes(token.upper))
    return { text: token.upper === 'NULL' ? 'null' : 'boolean', kind: 'literal', provenance: 'static' };

  // A function name is the head of a selected expression. The projection's
  // result type is available, but its argument types are intentionally separate.
  if (token.kind === 'word' && model.text.slice(token.end).trimStart().startsWith('(')) {
    const projection = model.projections?.find(item => item.start === token.start &&
      item.end > token.end && displayType(item.type));
    if (projection) return { text: displayType(projection.type), kind: 'projection',
      name: projection.name, provenance: 'static' };
  }
  return null;
}

module.exports = { displayType, typeInfoAt };
