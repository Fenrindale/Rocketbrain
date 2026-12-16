'use strict';

// The choices of Unwrap/Remove… at a place of a Java file, from the inside outwards, and what each leaves.

const { javaParts, partsAround } = require('./java-syntax');

const SIMPLE = new Set(['declaration', 'expression', 'return', 'throw', 'yield']);
const TO_THE_STATEMENT = new Set([...SIMPLE, 'if', 'for', 'while', 'do', 'try', 'synchronized', 'switch', 'assert', 'labeled', 'block', 'empty', 'jump', 'local-class', 'class-body']);
const oneLine = text => text.replace(/\s+/gu, ' ');
const cut = text => oneLine(text.length > 20 ? `${text.slice(0, 17)}...` : text);

function unwrapChoices(source, offset) {
  const text = String(source), eol = /\r\n|\n/u.exec(text)?.[0] ?? '\n', parts = javaParts(text), choices = [];
  const around = partsAround(parts, offset), holds = part => part && part.start <= offset && offset < part.end;
  const lineStart = at => text.lastIndexOf('\n', at - 1) + 1;
  const indentAt = at => /^[ \t]*/u.exec(text.slice(lineStart(at), at))[0];

  /** Without the empty space at both ends. Nothing when only that is there. */
  const trimmed = (start, end) => {
    while (start < end && /\s/u.test(text[start])) start++;
    while (end > start && /\s/u.test(text[end - 1])) end--;
    return start < end ? { start, end } : undefined;
  };
  /** A comment that stands behind a statement on its line belongs to it. */
  const withNote = (end, limit) => end + (/^[ \t]*(?:\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/(?=[ \t]*(?:\r?\n|$)))/u.exec(text.slice(end, limit))?.[0].length ?? 0);
  const content = statement => statement.type === 'block' ? trimmed(statement.start + 1, statement.end - 1)
    : statement.type === 'empty' ? undefined : { start: statement.start, end: statement.end };

  /** The kept pieces one below the other at a new indentation, and where their characters went. */
  function laidOut(pieces, indent) {
    let result = '', caret;
    for (const piece of pieces) {
      if (result) result += eol + indent;
      const own = /^[ \t]*$/u.test(text.slice(lineStart(piece.start), piece.start)) ? indentAt(piece.start) : undefined;
      const lines = text.slice(piece.start, piece.end).split(/(?<=\n)/u);
      const least = own ?? lines.slice(1).filter(line => line.trim()).map(line => /^[ \t]*/u.exec(line)[0]).sort((a, b) => a.length - b.length)[0] ?? '';
      let at = piece.start;
      lines.forEach((line, index) => {
        let taken = 0;
        if (index) {
          while (taken < least.length && line[taken] === least[taken]) taken++;
          if (line.trim()) result += indent;
        }
        if (offset >= at && offset < at + line.length) caret = result.length + Math.max(0, offset - at - taken);
        result += line.slice(taken);
        at += line.length;
      });
      if (piece.after) result += piece.after;
    }
    return { result, caret };
  }
  const add = (label, start, end, inserted, keep, caret) => {
    const gone = [];
    let at = start;
    for (const piece of keep) { if (at < piece.start) gone.push([at, piece.start]); at = piece.end; }
    if (at < end) gone.push([at, end]);
    choices.push({ label, start, end, text: inserted, caret: start + (caret ?? inserted.length), keep: keep.map(piece => [piece.start, piece.end]), gone });
  };
  const statement = (label, node, kept) => {
    const pieces = kept.filter(Boolean);
    let { start, end } = node;
    if (!pieces.length) {
      const isInList = ['block', 'case'].includes(node.parent?.type), line = lineStart(start), rest = /^[ \t]*(?:\r?\n|$)/u.exec(text.slice(end));
      if (!isInList) return add(label, start, end, node.parent?.type === 'labeled' || node.parent ? ';' : '', []);
      if (rest && !text.slice(line, start).trim()) { start = line; end += rest[0].length; return add(label, start, end, '', [], /^[ \t]*/u.exec(text.slice(end))[0].length); }
      return add(label, start, end, '', []);
    }
    const { result, caret } = laidOut(pieces, indentAt(start));
    return add(label, start, end, result, pieces, caret);
  };
  const value = (label, node, kept) => add(label, node.start, node.end, text.slice(kept.start, kept.end), [kept], holds(kept) ? offset - kept.start : undefined);
  const without = (label, start, end) => add(label, start, end, '', []);

  /** The closest simple statement or field around a part. */
  const carrier = part => {
    for (let node = part.parent; node; node = node.parent) {
      if (SIMPLE.has(node.type) || node.type === 'field') return node;
      if (TO_THE_STATEMENT.has(node.type)) return undefined;
    }
    return undefined;
  };

  function argument(node) {
    const call = node.parent;
    if (['call', 'creation'].includes(call?.type) && call.args.includes(node)) value(`Unwrap '${cut(text.slice(node.start, node.end))}'`, call, node);
    else if (call?.type === 'chain' && call.operands.includes(node)) value(`Unwrap '${oneLine(text.slice(node.start, node.end))}'`, call, node);
  }
  function elseRows(holder, branch) {
    let whole = holder;
    while (whole.parent?.type === 'if' && whole.parent.otherwise === whole) whole = whole.parent;
    statement("Unwrap 'else...'", whole, [content(branch.type === 'if' ? branch.then : branch)]);
    without("Remove 'else...'", holder.then.end, branch.type === 'if' && branch.otherwise ? branch.then.end : branch.end);
  }
  /** The statements that run from a case on, up to the one that leaves the switch. */
  function caseContent(node) {
    const { cases } = node.parent;
    if (node.arrow) {
      const { body } = node;
      return [node.isStatement ? content(body) : { start: body.start, end: body.end, after: ';' }];
    }
    const pieces = [];
    for (const each of cases.slice(cases.indexOf(node))) {
      let run, from = each.bodyStart;
      const close = () => { if (run) pieces.push(run); run = undefined; };
      for (const own of each.statements) {
        const last = own.type === 'block' ? own.statements.at(-1) : own;
        const leaves = last?.type === 'jump' || ['return', 'throw'].includes(last?.type);
        const isBreak = last?.type === 'jump' && /^break\s*;$/u.test(text.slice(last.start, last.end));
        if (own.type === 'block') {
          close();
          pieces.push(isBreak ? trimmed(own.start + 1, last.start) : content(own));
        } else if (!isBreak) {
          const start = run?.start ?? trimmed(from, own.end).start;
          run = { start, end: withNote(own.end, each.end) };
        }
        from = withNote(own.end, each.end);
        if (leaves) { close(); return pieces; }
      }
      close();
    }
    return pieces;
  }

  for (const node of around) {
    const { parent } = node;
    if (node.type === 'if') {
      const inElse = node.otherwise && offset >= node.elseStart;
      if (inElse) { if (node.otherwise.type !== 'if' || offset < node.otherwise.start) elseRows(node, node.otherwise); }
      else if (parent?.type === 'if' && parent.otherwise === node) elseRows(parent, node);
      else statement("Unwrap 'if...'", node, [content(node.then)]);
    } else if (node.type === 'for') {
      statement("Unwrap 'for...'", node, [node.init && { start: node.init[0], end: node.init[1], after: ';' }, content(node.body)]);
    } else if (node.type === 'while' || node.type === 'do') statement("Unwrap 'while...'", node, [content(node.body)]);
    else if (node.type === 'synchronized') statement("Unwrap 'synchronized...'", node, [content(node.body)]);
    else if (node.type === 'block' && (parent?.type === 'block' || parent?.type === 'case' && !parent.arrow)) {
      const kept = content(node);
      // Behind the label of a case the content goes to a line of its own.
      if (kept && parent.type === 'case' && text.slice(lineStart(node.start), node.start).trim() && /\n/u.test(text.slice(node.start, kept.start))) {
        add('Unwrap braces', parent.bodyStart, node.end, eol + indentAt(kept.start) + text.slice(kept.start, kept.end), [kept],
          holds(kept) ? eol.length + indentAt(kept.start).length + offset - kept.start : undefined);
      } else statement('Unwrap braces', node, [kept]);
    }
    else if (node.type === 'try') {
      statement("Unwrap 'try...'", node, [...node.resources.map(([start, end]) => ({ start, end, after: ';' })), content(node.body), node.always && content(node.always)]);
    } else if (node.type === 'catch' && parent?.type === 'try' && (parent.catches.length > 1 || parent.resources.length)) {
      const at = parent.catches.indexOf(node), next = parent.catches[at + 1];
      if (next) without("Remove 'catch...'", node.start, next.start);
      else without("Remove 'catch...'", (parent.catches[at - 1] ?? parent.body).end, node.end);
    } else if (node.type === 'case' && parent?.type === 'switch') {
      if (!parent.isExpression) statement("Unwrap 'switch' statement", parent, caseContent(node));
      else if (node.arrow && !node.isStatement) value("Unwrap 'switch' expression", parent, node.body);
    } else if (node.type === 'ternary') {
      value("Unwrap 'f ? a : b'", node, holds(node.otherwise) ? node.otherwise : node.then);
    } else if (node.type === 'class-body' && parent?.type === 'creation') {
      const methods = node.members.filter(member => member.type === 'method' && member.body), home = carrier(parent);
      if (methods.length === 1 && home && home.type !== 'field') statement("Unwrap 'anonymous…'", home, [content(methods[0].body)]);
    } else if ((node.type === 'call' || node.type === 'creation') && node.args.length === 1 && offset >= node.name[0] && offset < node.name[1]) {
      value(`Unwrap '${oneLine(text.slice(...node.name))}'`, node, node.args[0]);
    }
    argument(node);
    if (node.type === 'lambda') {
      const home = carrier(node), { body } = node;
      if (!home) continue;
      const declared = ['declaration', 'field'].includes(home.type) ? home.values?.find(holds) : undefined;
      if (body.type === 'block') { if (home.type !== 'field') statement("Unwrap 'lambda...'", home, [content(body)]); }
      else if (declared) value("Unwrap 'lambda...'", declared, body);
      else if (home.type !== 'field') statement("Unwrap 'lambda...'", home, [{ start: body.start, end: body.end, after: ';' }]);
    }
  }
  return choices;
}

module.exports = { unwrapChoices };
