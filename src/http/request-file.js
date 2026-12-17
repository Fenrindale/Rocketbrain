'use strict';

// Reads a file of HTTP requests as IntelliJ IDEA's editor reads it (_local/qa-0329/observed.md): requests stand between lines of
// three number signs, an indented line after the request line goes on with the address, the first blank line ends the headers,
// and only comments that stand before the first line of a body are comments there.

const REQUEST_WORDS = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'CONNECT', 'PATCH', 'OPTIONS', 'TRACE', 'GRAPHQL', 'WEBSOCKET', 'GRPC'];
const comment = text => text.startsWith('#') && !text.startsWith('###') || text.startsWith('//');

function linesOf(text) {
  const lines = []; let start = 0;
  for (let line = 0; start <= text.length; line++) {
    let end = text.indexOf('\n', start); if (end < 0) end = text.length;
    const last = end > start && text[end - 1] === '\r' ? end - 1 : end;
    lines.push({ line, start, end: last, next: Math.min(end + 1, text.length), text: text.slice(start, last) });
    if (end === text.length) break;
    start = end + 1;
  }
  return lines;
}

// `@name value`, `@name = value` and the tags without a value in a comment before a request.
function tagOf(line) {
  const found = /^(#|\/\/)\s*@([\w-]+)(\s*=\s*|\s+)?(.*)$/u.exec(line.text); if (!found) return undefined;
  const value = found[4].trimEnd(), at = line.start + line.text.length - found[4].length;
  return { tag: found[2].toLowerCase(), value, start: line.start + line.text.indexOf('@'), valueStart: at, valueEnd: at + value.length };
}

// A length of time of a tag, in milliseconds; seconds when it names no unit.
function timeOf(value) {
  const found = /^(\d+(?:\.\d+)?)\s*(ms|s|m)?$/u.exec(value.trim());
  return found ? Math.round(Number(found[1]) * { ms: 1, s: 1000, m: 60000 }[found[2] ?? 's']) : undefined;
}

function parseRequestFile(text) {
  const lines = linesOf(text), issues = [], variables = [], imports = [], common = [], entries = [];
  const issue = (start, end, kind, message) => issues.push({ start, end: Math.max(end, start), kind, message });
  let at = 0, count = 0, title, tags = [], before, blockStart = 0;

  const fresh = () => { tags = []; before = undefined; };
  // A script between {% and %}, which may go on over many lines; `offset` is where the opening sign stands.
  const script = offset => {
    const open = offset + 2, close = text.indexOf('%}', open), end = close < 0 ? text.length : close;
    if (close < 0) issue(offset, offset + 2, 'script', 'This script has no end');
    while (at < lines.length && lines[at].end < (close < 0 ? text.length : close + 2)) at++;
    const last = lines[Math.min(at, lines.length - 1)];
    at++;
    return { script: text.slice(open, end), start: offset, open, close: end, end: close < 0 ? text.length : close + 2, line: lineAt(open), rest: text.slice(close < 0 ? text.length : close + 2, last.end) };
  };
  const lineAt = offset => { let low = 0, high = lines.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (lines[middle].start <= offset) low = middle; else high = middle - 1; } return low; };
  // `< file`, `> file`: the path after the sign.
  const pathAfter = (line, sign) => { const value = line.text.slice(sign).trim(), start = line.start + sign + (line.text.slice(sign).length - line.text.slice(sign).trimStart().length); return { path: value, start, end: start + value.length, line: line.line }; };
  const variable = line => {
    const found = /^@(\s*)([^\s=]*)(\s*)(=?)(\s*)(.*)$/u.exec(line.text), nameStart = line.start + 1 + found[1].length, valueStart = line.end - found[6].length, value = found[6].trimEnd();
    if (!found[2] || !found[4]) issue(line.start, line.end, 'variable', 'A variable needs a name, = and a value');
    if (found[2]) variables.push({ name: found[2], nameStart, nameEnd: nameStart + found[2].length, value, valueStart, valueEnd: valueStart + value.length, line: line.line });
  };
  // `run file`, `run #name` and `import file`, with values for variables in brackets.
  const directive = line => {
    const [, word, gap, rest] = /^(run|import)(\s+)(.*)$/u.exec(line.text), given = word === 'run' ? /^(.*?)\s*\((.*)\)\s*$/u.exec(rest) : null, target = (given ? given[1] : rest).trim();
    const start = line.start + word.length + gap.length, entry = { target, targetStart: start, targetEnd: start + target.length, start: line.start, end: line.end, line: line.line };
    if (!target) issue(line.start, line.end, 'target', word === 'run' ? 'Name a request or a file to run' : 'Name a file to import');
    if (word === 'import') { imports.push({ ...entry, path: target }); return; }
    const values = {};
    if (given) for (const part of given[2].split(/,(?=\s*@)/u)) {
      const found = /^\s*@([^\s=]+)\s*=\s*(.*?)\s*$/u.exec(part);
      if (found) values[found[1]] = found[2]; else if (part.trim()) issue(line.start, line.end, 'variable', 'Give a value as @name=value');
    }
    entries.push({ kind: 'run', ...entry, ...(target.startsWith('#') ? { name: target.slice(1) } : { path: target }), values, blockStart });
    fresh();
  };

  // The request line, with the lines that go on with the address.
  const address = line => {
    const word = /^([A-Z][A-Z\d_-]*)(?:[ \t]+|$)/u.exec(line.text), from = word ? word[0].length : 0;
    let rest = line.text.slice(from).trimEnd(); const version = /(?:^|\s)(HTTP\/\d(?:\.\d)?(?: \(Prior Knowledge\))?)$/u.exec(rest);
    const request = { kind: 'request', index: ++count, method: word?.[1] ?? '', start: line.start, line: line.line, blockStart, tags };
    if (version) { request.version = version[1]; request.versionStart = line.start + from + rest.length - version[1].length; request.versionEnd = request.versionStart + version[1].length; rest = rest.slice(0, version.index).trimEnd(); }
    const pieces = [{ text: rest, start: line.start + from, end: line.start + from + rest.length }];
    at++;
    while (at < lines.length && /^[ \t]+\S/u.test(lines[at].text)) {
      const piece = lines[at], value = piece.text.trim(), start = piece.start + piece.text.length - piece.text.trimStart().length, tail = !version && /\s(HTTP\/\d(?:\.\d)?(?: \(Prior Knowledge\))?)$/u.exec(value);
      if (tail && !request.version) { request.version = tail[1]; request.versionStart = start + value.length - tail[1].length; request.versionEnd = start + value.length; }
      const kept = tail ? value.slice(0, tail.index).trimEnd() : value; pieces.push({ text: kept, start, end: start + kept.length }); at++;
    }
    request.url = { text: pieces.map(piece => piece.text).join(''), pieces, start: pieces[0].start, end: pieces.at(-1).end };
    if (!request.url.text) issue(line.start, line.end, 'address', 'The request has no address');
    return request;
  };
  const headersOf = request => {
    request.headers = [];
    while (at < lines.length) {
      const line = lines[at]; if (!line.text.trim() || line.text.startsWith('###')) break;
      if (/^[<>](?:[>\s]|$)/u.test(line.text)) break;
      at++;
      if (comment(line.text)) continue;
      const colon = line.text.indexOf(':'), name = (colon < 0 ? line.text : line.text.slice(0, colon)).trim(), nameStart = line.start + line.text.indexOf(name), raw = colon < 0 ? '' : line.text.slice(colon + 1), value = raw.trim();
      const valueStart = colon < 0 ? line.end : line.start + colon + 1 + raw.length - raw.trimStart().length;
      request.headers.push({ name, nameStart, nameEnd: nameStart + name.length, value, valueStart: value ? valueStart : line.end, valueEnd: value ? valueStart + value.length : line.end, line: line.line, plain: colon < 0 });
    }
  };
  const bodyOf = request => {
    while (at < lines.length && (!lines[at].text.trim() || comment(lines[at].text))) at++;
    const parts = []; let open;
    const shut = () => { if (open) parts.push({ text: text.slice(open.start, open.end), start: open.start, end: open.end }); open = undefined; };
    while (at < lines.length) {
      const line = lines[at];
      if (line.text.startsWith('###') || /^(?:>>!?\s|>\s|<>\s)/u.test(line.text)) break;
      at++;
      if (/^<\s+\S/u.test(line.text)) { shut(); const file = pathAfter(line, 1); parts.push({ file: file.path, start: line.start, end: line.end, pathStart: file.start, pathEnd: file.end, line: line.line }); continue; }
      open ??= { start: line.start, end: line.end }; open.end = line.end;
    }
    shut();
    // Blank lines at the end belong to the file, not to the body.
    const last = parts.at(-1);
    if (last?.text !== undefined) { const kept = last.text.replace(/\s+$/u, ''); last.end = last.start + kept.length; last.text = kept; if (!kept) parts.pop(); }
    if (parts.length) request.body = { parts, start: parts[0].start, end: parts.at(-1).end };
  };
  const afterOf = request => {
    request.redirects = []; request.responses = [];
    while (at < lines.length) {
      const line = lines[at]; if (line.text.startsWith('###')) break;
      if (!line.text.trim() || comment(line.text)) { at++; continue; }
      const open = /^>\s+\{%/u.exec(line.text), to = /^(>>!?)\s/u.exec(line.text);
      if (open) { const found = script(line.start + open[0].length - 2); if (request.handler) issue(line.start, line.start + 1, 'handler', 'A request has one response handler'); else request.handler = found; }
      else if (to) { at++; const found = pathAfter(line, to[1].length); request.redirects.push({ ...found, force: to[1] === '>>!' }); if (!found.path) issue(line.start, line.end, 'target', 'Name a file for the response'); }
      else if (/^<>\s/u.test(line.text)) { at++; request.responses.push(pathAfter(line, 2)); }
      else if (/^>\s+\S/u.test(line.text)) { at++; const found = pathAfter(line, 1); if (request.handler) issue(line.start, line.start + 1, 'handler', 'A request has one response handler'); else request.handler = found; }
      else { at++; issue(line.start, line.end, 'text', 'This text belongs to no request'); }
    }
  };

  while (at < lines.length) {
    const line = lines[at], value = line.text;
    if (value.startsWith('###')) {
      const name = value.slice(3).replace(/^#*/u, '').trim(), start = name ? line.start + value.lastIndexOf(name) : line.end;
      title = name ? { name, start, end: start + name.length } : undefined; fresh(); blockStart = line.start; at++; continue;
    }
    if (!value.trim()) { at++; continue; }
    if (comment(value)) { const tag = tagOf(line); if (tag) tags.push(tag); at++; continue; }
    if (value.startsWith('@')) { variable(line); at++; continue; }
    if (value.startsWith('={%')) { common.push(script(line.start + 1)); continue; }
    const open = /^<\s+\{%/u.exec(value);
    if (open) { const found = script(line.start + open[0].length - 2); if (before) issue(line.start, line.start + 1, 'before', 'A request has one script before it'); else before = found; continue; }
    if (/^<\s+\S/u.test(value)) { at++; const found = pathAfter(line, 1); if (before) issue(line.start, line.start + 1, 'before', 'A request has one script before it'); else before = found; continue; }
    if (/^(?:run|import)\s/u.test(value)) { directive(line); at++; continue; }
    if (/^<>\s/u.test(value)) { at++; continue; }
    if (/^>/u.test(value)) { at++; issue(line.start, line.end, 'text', 'This text belongs to no request'); continue; }
    const request = address(line);
    if (before) request.before = before;
    const named = tags.find(tag => tag.tag === 'name' && tag.value);
    if (named) request.named = { name: named.value, start: named.valueStart, end: named.valueEnd }; else if (title) request.named = title;
    request.options = { redirect: !tags.some(tag => tag.tag === 'no-redirect'), cookies: !tags.some(tag => tag.tag === 'no-cookie-jar'), log: !tags.some(tag => tag.tag === 'no-log'), encode: !tags.some(tag => tag.tag === 'no-auto-encoding') };
    for (const [tag, key] of [['timeout', 'timeout'], ['connection-timeout', 'connectionTimeout']]) {
      const found = tags.find(item => item.tag === tag); if (!found) continue;
      const time = timeOf(found.value); if (time === undefined) issue(found.start, found.valueEnd, 'time', 'Give a time such as 5 s, 100 ms or 2 m'); else request.options[key] = time;
    }
    headersOf(request); bodyOf(request); afterOf(request);
    request.end = at < lines.length ? lines[at].start : text.length;
    entries.push(request); title = undefined; fresh();
  }
  const requests = entries.filter(entry => entry.kind === 'request');
  // A name that several requests have gets the place of the request behind it.
  const uses = new Map(); for (const request of requests) if (request.named) uses.set(request.named.name, (uses.get(request.named.name) ?? 0) + 1);
  for (const request of requests) request.name = !request.named ? `#${request.index}` : uses.get(request.named.name) > 1 ? `${request.named.name} #${request.index}` : request.named.name;
  return { variables, imports, common, entries, requests, issues };
}

// The entry whose block holds a place in the text.
function entryAt(file, offset) {
  let found;
  for (const entry of file.entries) if (entry.blockStart <= offset && (entry.kind === 'run' ? offset <= entry.end || !found : true)) found = entry;
  return found;
}

module.exports = { REQUEST_WORDS, entryAt, parseRequestFile, timeOf };
