'use strict';

// Settings > Version Control > Issue Navigation (rocketbrain.vcs.issueNavigation): text of a commit message that matches a pattern
// becomes a link, with $0 for the whole match and $1 to $9 for its groups in the link. Only http and https links are made.

const MAX_RULES = 50, MAX_PATTERN = 500, MAX_TEXT = 20000;

function issueRules(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_RULES).flatMap(item => {
    if (!item || typeof item.issueRegexp !== 'string' || typeof item.linkRegexp !== 'string') return [];
    if (!item.issueRegexp || item.issueRegexp.length > MAX_PATTERN || !item.linkRegexp.trim()) return [];
    try { return [{ pattern: new RegExp(item.issueRegexp, 'gu'), link: item.linkRegexp.trim() }]; } catch { return []; }
  });
}

function safeIssueUrl(text) {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && url.hostname ? url.href : undefined;
  } catch { return undefined; }
}

// The text in pieces, each with the link it leads to when a pattern matched it. Earlier matches win, then longer ones.
function issueSegments(text, rules) {
  const source = String(text ?? '');
  if (!rules?.length || source.length > MAX_TEXT) return [{ text: source }];
  const found = [];
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    for (const match of source.matchAll(rule.pattern)) {
      if (!match[0]) continue;
      const url = safeIssueUrl(rule.link.replace(/\$(\d)/g, (_, group) => match[Number(group)] ?? ''));
      if (url) found.push({ start: match.index, end: match.index + match[0].length, url });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const segments = [];
  let at = 0;
  for (const item of found) {
    if (item.start < at) continue;
    if (item.start > at) segments.push({ text: source.slice(at, item.start) });
    segments.push({ text: source.slice(item.start, item.end), url: item.url });
    at = item.end;
  }
  if (at < source.length || !segments.length) segments.push({ text: source.slice(at) });
  return segments;
}

module.exports = { issueRules, issueSegments, safeIssueUrl };
