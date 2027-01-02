'use strict';

/**
 * The link in a cell, as { kind: 'https' | 'http' | 'file', href }. Without a protocol a text is one only when `assumeHttp` is set and it begins with
 * www. or goes on behind the name of a server, so that a name of a file is none. The page has the same function (src/ui/results.js).
 */
function cellLink(value, assumeHttp) {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  const text = value.trim(), isBare = assumeHttp && /^(?:www\.(?:[\p{L}\d-]+\.)+\p{L}{2,}(?=[:/?#]|$)|(?:[\p{L}\d-]+\.)+\p{L}{2,}(?=:\d+(?:[/?#]|$)|[/?]))[^\s@]*$/iu.test(text);
  try {
    const url = new URL(isBare ? 'http://' + text : text);
    if (url.username || url.password) return undefined;
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname) return { kind: url.protocol.slice(0, -1), href: url.href };
    if (url.protocol === 'file:' && !url.hostname && /^\/[A-Za-z]:\//u.test(url.pathname) && !url.search && !url.hash && !/%00/iu.test(url.pathname)) return { kind: 'file', href: url.href };
  } catch { /* A plain value. */ }
  return undefined;
}

module.exports = { cellLink };
