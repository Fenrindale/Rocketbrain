'use strict';

// The class and the method a place of a Java file stands in, as the results of Find Usages are grouped: a class without a name and a
// class inside a method don't have a row of their own, what they use belongs to the named class or the method around them.

const { classesOf, source } = require('./class-members');

const INSIDE = new Set(['method', 'initializer', 'field', 'constant', 'lambda', 'creation', 'local-class']);

function ownerKind({ node, modifiers }) {
  if (node.word !== 'class') return node.word === '@interface' ? 'annotation' : node.word;
  return modifiers.includes('abstract') ? 'abstract' : 'class';
}
/** Answers for an offset the rows that stand above it: the class, and the method of it. */
function usageOwners(text) {
  const file = source(text), rows = new Map();
  const named = classesOf(file).filter(item => { for (let node = item.node.parent; node; node = node.parent) if (INSIDE.has(node.type)) return false; return true; });
  const top = named.filter(item => !item.node.parent).sort((a, b) => a.at - b.at)[0];
  const classRow = item => ({ name: item.path, kind: ownerKind(item), access: item.visibility ?? 'package' });
  const methodRow = member => ({ name: `${member.name}(${member.parameters.map(item => item.type).join(', ')})`, kind: member.kind, access: member.visibility });
  const kept = (item, make) => { if (!rows.has(item)) rows.set(item, make(item)); return rows.get(item); };
  return offset => {
    const own = named.filter(item => item.at <= offset && offset < item.end).sort((a, b) => a.end - a.at - (b.end - b.at))[0];
    if (!own) return top ? [kept(top, classRow)] : [];
    const member = own.members.find(item => ['method', 'constructor'].includes(item.kind) && item.at <= offset && offset < item.end);
    return [kept(own, classRow), ...member ? [kept(member, methodRow)] : []];
  };
}

module.exports = { ownerKind, usageOwners };
