'use strict';

const entities = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"' };

// Only ordinary element content is eligible. Nothing in a DTD is interpreted or resolved.
function xmlFolds(text, { xmlEntities = true, xmlTags = false } = {}) {
  if (text.length > 512 * 1024) return [];
  const folds = [], tags = [], ranges = [];
  let line = 0, lineStart = 0, nextLine = text.indexOf('\n');
  const advance = offset => {
    while (nextLine >= 0 && nextLine < offset) {
      line++;
      lineStart = nextLine + 1;
      nextLine = text.indexOf('\n', lineStart);
    }
  };
  for (let at = 0; at < text.length;) {
    if (text[at] !== '<') {
      let end = text.indexOf('<', at);
      if (end === -1) end = text.length;
      if (tags.length && xmlEntities && folds.length < 2000) {
        for (const match of text.slice(at, end).matchAll(/&(?:lt|gt|amp|quot);/g)) {
          const offset = at + match.index;
          advance(offset);
          const start = offset - lineStart;
          folds.push({ kind: 'xmlEntities', startLine: line, endLine: line, startCharacter: start, endCharacter: start + match[0].length, placeholder: entities[match[0]] });
          if (folds.length === 2000) break;
        }
      }
      at = end;
      continue;
    }
    const terminator = text.startsWith('<!--', at) ? '-->' : text.startsWith('<![CDATA[', at) ? ']]>' : text.startsWith('<?', at) ? '?>' : '';
    if (terminator) {
      const end = text.indexOf(terminator, at + 2);
      if (end < 0) break;
      at = end + terminator.length;
      continue;
    }
    // A custom entity can have a different meaning. Leave documents with declarations untouched.
    if (text.startsWith('<!', at)) return [];
    const left = at, closing = text[++at] === '/';
    if (closing) at++;
    const start = at;
    while (at < text.length && !/[\s/<>]/.test(text[at])) at++;
    const name = text.slice(start, at);
    if (!name) break;
    while (at < text.length && text[at] !== '>') {
      if (text[at] === '"' || text[at] === "'") {
        const end = text.indexOf(text[at], at + 1);
        if (end < 0) return folds;
        at = end;
      } else if (text[at] === '<') return folds;
      at++;
    }
    if (at === text.length) break;
    advance(left);
    const alone = xmlTags && !text.slice(lineStart, left).trim() &&
      (nextLine < 0 || at < nextLine) && !text.slice(at + 1, nextLine < 0 ? text.length : nextLine).trim();
    if (closing) {
      const open = tags.pop();
      if (open?.name !== name) return folds;
      if (open.alone && alone && open.line < line && ranges.length < 2000) ranges.push({ kind: 'xmlTags', startLine: open.line, endLine: line });
    } else if (text[at - 1] !== '/') {
      if (tags.length >= 256) return folds;
      tags.push({ name, line, alone });
    }
    at++;
  }
  return tags.length || !ranges.length ? folds : [...folds, ...ranges].sort((a, b) => a.startLine - b.startLine);
}

module.exports = { xmlFolds };
