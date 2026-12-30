'use strict';

const { moveFiles, single } = require('./make-inner-class');
const { CHANGED, Hint } = require('./refactoring-flows');

// The current compiler review preserves a public declaration on a final class.
const visibility = [
  { id: 'escalate', label: 'Escalate' }, { id: 'private', label: 'Private', off: true },
  { id: 'package', label: 'Package local', off: true }, { id: 'protected', label: 'Protected', off: true },
  { id: 'public', label: 'Public', off: true }
];

async function expressions(session, method, inputs, classByName) {
  const { own, file, at } = session, result = new Map();
  const parameters = method.parameters.map(item => item.name && at.text.slice(...item.name));
  const first = method.parameters[0];
  const candidates = own.members.filter(item => item.kind === 'field' && item.isFinal && !item.isStatic &&
    item.visibility === 'private' && !parameters.includes(item.name)).map(item => ({ name: item.name, type: item.type, kind: 'field' }));
  if (parameters[0]) candidates.unshift({ name: parameters[0], type: first.type, kind: 'parameter' });
  if (candidates.length > 17) throw new Hint('Too many instance expressions for a verified move.');
  const used = new Set(file.tokens.filter(t => t.start > method.node.body.start && t.start < method.stop).map(t => t.value));
  for (const { name, type, kind } of candidates) {
    if (!used.has(name) || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(type) || type === own.name) continue;
    const full = `${file.package}.${type}`;
    const target = await classByName(session, full);
    if (!target || target.type.fullName !== full || !single(target.type)) continue;
    const row = await inputs.get(target.uri, target.type.file);
    const id = `${kind}:${name}`;
    result.set(id, { row, full, name, type, kind, option: { id, label: `${type} ${name}`, icon: `symbol-${kind}` } });
  }
  return result;
}

async function moveInstanceMethod(tools, session, method, classByName) {
  const { java, vscode } = tools, { at, file, own } = session;
  if (!method.node.body || !file.package || !single(own)) throw new Hint('Choose a concrete instance method of a top-level class in a named package.');
  const inputs = moveFiles(tools, at);
  await inputs.get(at.uri, file);
  const choices = await expressions(session, method, inputs, classByName);
  if (!choices.size) throw new Hint('Use a first parameter or a private final field of another class in the same package.');
  await inputs.verify();
  const options = Array.from(choices.values(), item => item.option);
  const check = values => ({ block: values.visibility !== 'escalate' || !choices.has(values.target) });
  const answer = await tools.ask({
    title: 'Move Instance Method', width: 440, height: 303, focus: 'target', preview: true,
    foot: { id: 'open', label: 'Open in editor' }, items: [
      { kind: 'label', text: 'Select an instance expression:' },
      { kind: 'row', gap: 12, items: [
        { kind: 'choices', id: 'target', label: 'Select an instance expression:', value: options[0].id, options, width: 267, height: 166 },
        { kind: 'group', title: 'Visibility', items: [{ kind: 'radio', id: 'visibility', value: 'escalate', options: visibility }] }
      ] }
    ]
  }, check);
  if (!answer) return;
  if (check(answer.values).block) throw new Hint(CHANGED);
  if (!java.memberMove?.prepareInstance || !java.refactoring?.apply) throw new Hint('Start the Java engine before moving an instance method.');
  const { row, full, name, type, kind } = choices.get(answer.values.target);
  const verify = async () => {
    const current = await classByName(session, full);
    if (current?.uri.toString() !== row.uri.toString()) throw new Hint(CHANGED);
    await inputs.verify();
  };
  const checked = async run => {
    try { return await run(); } catch (error) { throw new Hint(error.message); }
  };
  await verify();
  const target = await checked(() => vscode.workspace.openTextDocument(row.uri));
  if (target.uri.toString() !== row.uri.toString() || target.getText() !== row.before || target.isDirty || target.isClosed) throw new Hint(CHANGED);
  const [start, end] = method.nameAt.map(offset => at.document.positionAt(offset));
  const plan = await checked(() => java.memberMove.prepareInstance(at.document, { start, end }, target, {
    targetParameter: name, includeReferences: true
  }));
  await verify();
  const move = plan?.memberMove;
  if (!plan?.id || move?.kind !== 'instance-method' || move.member !== method.name || move.source !== own.fullName ||
      move.destination !== full || move.targetParameter !== name || move.receiverKind !== kind ||
      !plan.places?.length || plan.places.some(item => item.uri !== at.uri.toString())) throw new Hint(CHANGED);
  // A subset would bypass the proof of call order and receiver identity.
  const apply = async left => {
    if (left.length) throw new Hint('Keep all references when moving an instance method.');
    await verify();
    const result = await checked(() => java.refactoring.apply(plan.id));
    if (result?.state !== 'applied') throw new Hint('The method move could not be applied.');
    if (answer.values.open) await vscode.window.showTextDocument(row.uri, { preview: false });
  };
  if (answer.action !== 'preview') return apply([]);
  return tools.preview({ caption: 'Move Instance Method', name, icon: `symbol-${kind}`, also: [{ name: type, detail: `of ${file.package}` }],
    heading: 'References to be changed', places: plan.places.map(item => tools.pointOf(item)) }, apply);
}

module.exports = { moveInstanceMethod };
