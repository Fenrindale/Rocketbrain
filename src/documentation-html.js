'use strict';

// Draws the pages of a Documentation tool window: a Java page (src/java/documentation-page.js) and the page of a data source, a table or
// a column (docs/desktop-04540-java-documentation-page.md). Every text is escaped. A link holds nothing but its number in the page.

const escapeHtml = value => String(value).replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

/** The letter of a small round sign before a name; a package, a module and a library have a small folder. */
const SIGNS = { __proto__: null, class: 'C', interface: 'I', enum: 'E', annotation: '@', package: '', module: '', library: '' };
const SIMPLE = new Set(['p', 'b', 'i', 'u', 's', 'code', 'sub', 'sup', 'small', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'pre', 'span']);
const sign = kind => `<i class="sign" data-kind="${escapeHtml(kind)}">${SIGNS[kind] ?? 'C'}</i>`;
function nodeHtml(item) {
  if (typeof item === 'string') return escapeHtml(item);
  const inside = () => item.c.map(nodeHtml).join(''), kind = item.k ? ` data-kind="${escapeHtml(item.k)}"` : '';
  if (item.t === 'br' || item.t === 'hr') return `<${item.t}>`;
  if (item.t === 'icon') return sign(item.k);
  if (item.t === 'block') return `<pre class="block">${inside()}</pre>`;
  if (item.t === 'a') return Number.isSafeInteger(item.to) ? `<a href="#" data-link="${item.to}"${kind}>${inside()}</a>` : /^https?:\/\//iu.test(item.href ?? '') ? `<a href="${escapeHtml(item.href)}"${kind}>${inside()}</a>` : `<span${kind}>${inside()}</span>`;
  return SIMPLE.has(item.t) ? `<${item.t}${kind}>${inside()}</${item.t}>` : inside();
}
const html = nodes => nodes.map(nodeHtml).join('');
function pageHtml({ owner, definition, content, sections, place, isPlain }) {
  const name = owner && `<code>${escapeHtml(owner.text)}</code>`;
  return [owner ? `<div class="owner">${sign(owner.icon)} ${owner.to === undefined ? name : `<a href="#" data-link="${owner.to}">${name}</a>`}</div>` : '',
    definition.length ? `<pre class="definition">${html(definition)}</pre>` : '', definition.length && content.length && !isPlain ? '<hr>' : '',
    content.length ? `<div class="content">${html(content)}</div>` : '',
    sections.length ? `<table class="sections"><tbody>${sections.map(({ label, items }) => `<tr><td class="label">${escapeHtml(label)}</td><td>${items.map(item => `<div>${html(item)}</div>`).join('')}</td></tr>`).join('')}</tbody></table>` : '',
    place ? `<footer>${sign(place.icon)} ${escapeHtml(place.text)}</footer>` : ''].join('');
}

const isText = (value, limit = 24000) => typeof value === 'string' && value.length <= limit;
/** The same for what the popup of Database Explorer shows. Undefined when it is not such a page. */
function sourceHtml(found) {
  const pair = value => Array.isArray(value) && value.length === 2 && value.every(item => isText(item)), list = value => value === undefined || Array.isArray(value) && value.length <= 2000 && value.every(item => isText(item));
  if (!found || typeof found !== 'object' || !Array.isArray(found.rows) || found.rows.length > 2000 || !found.rows.every(item => item === null || pair(item)) || !list(found.contents) || !list(found.lines) || found.heading !== undefined && !pair(found.heading) || found.code !== undefined && !isText(found.code)) return undefined;
  const line = inside => `<div class="line">${inside}</div>`, label = value => `<b>${escapeHtml(value)}</b>`;
  return [found.heading ? line(`${escapeHtml(found.heading[0])} ${label(found.heading[1])}`) : '', ...found.rows.map(item => line(item ? `${label(item[0])}: ${escapeHtml(item[1])}` : '&nbsp;')),
    ...(found.lines ?? []).map(item => line('&nbsp;') + line(escapeHtml(item))), found.contents?.length ? line('&nbsp;') + line(label('Contents:')) + `<ul>${found.contents.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '',
    found.code !== undefined ? line('&nbsp;') + `<pre class="block">${escapeHtml(found.code)}</pre>` : ''].join('');
}

const PAGE_STYLE = '.page{max-width:none;margin:0;padding:10px 14px;line-height:1.5385}.page pre,.page code{font-family:var(--vscode-editor-font-family,monospace)}.page a{color:var(--vscode-textLink-foreground);text-decoration:none}.page a:hover{text-decoration:underline}' +
  '.page hr{border:0;border-top:1px solid var(--vscode-widget-border,var(--vscode-panel-border));margin:10px 0}.page p{margin:0 0 10px}.page .owner{margin-bottom:8px}.page .definition,.page pre{margin:0;padding:0;border:0;background:none;overflow-x:auto;white-space:pre-wrap}' +
  '.page .content>:last-child{margin-bottom:0}.page .content pre{margin:10px 0;white-space:pre}.page pre.block{padding:8px 12px;border-radius:6px;background:var(--vscode-textCodeBlock-background);white-space:pre}.page blockquote{margin:10px 0 10px 20px;padding:0;border:0;background:none}' +
  '.page ul,.page ol{margin:8px 0;padding-left:26px}.page h1,.page h2,.page h3,.page h4,.page h5,.page h6{margin:12px 0 6px;font-weight:600}.page h1{font-size:1.4em}.page h2{font-size:1.25em}.page h3{font-size:1.1em}.page h4,.page h5,.page h6{font-size:1em}' +
  '.page .sections{border-collapse:collapse;margin-top:8px}.page .sections>tbody>tr>td{border:0;padding:3px 12px 3px 0;text-align:left;vertical-align:top}.page .sections .label{color:var(--vscode-descriptionForeground);white-space:pre}.page .sections p{margin:0 0 6px}.page .sections div>p:last-child{margin:0}' +
  '.page footer{margin-top:12px}.page .content :not(pre)>code,.page .sections code{padding:1px 5px;border-radius:4px;background:var(--vscode-textCodeBlock-background)}.page .line{min-height:1.5385em}' +
  '.page .sign{display:inline-block;box-sizing:border-box;width:1.15em;height:1.15em;border:1px solid currentColor;border-radius:50%;font-family:var(--vscode-font-family);font-size:.75em;font-style:normal;font-weight:600;line-height:1.05em;text-align:center;vertical-align:.1em;color:var(--vscode-symbolIcon-classForeground)}.page .sign:is([data-kind="package"],[data-kind="module"],[data-kind="library"]){position:relative;width:1.3em;height:.95em;border-radius:0 2px 2px 2px;vertical-align:0;color:var(--vscode-icon-foreground)}.page .sign:is([data-kind="package"],[data-kind="module"],[data-kind="library"])::before{content:"";position:absolute;box-sizing:border-box;left:-1px;top:-.3em;width:.62em;height:.3em;border:1px solid currentColor;border-bottom:0;border-radius:2px 2px 0 0}.page .sign[data-kind="interface"],.page .sign[data-kind="annotation"]{color:var(--vscode-symbolIcon-interfaceForeground)}' +
  '.page [data-kind="keyword"]{color:#b6a5e8}.page [data-kind="method"],.page [data-kind="field"]{color:#a8c4e8}.page [data-kind="parameter"]{color:#8ec6c0}.page [data-kind="annotation"]:not(.sign),.page [data-kind="number"]{color:#d6b58a}.page [data-kind="string"]{color:#a8c58d}.page [data-kind="comment"]{color:var(--vscode-descriptionForeground)}.page a[data-kind="type"]{color:inherit}' +
  '.vscode-light .page [data-kind="keyword"]{color:#0033b3}.vscode-light .page [data-kind="method"]{color:#00627a}.vscode-light .page [data-kind="field"]{color:#871094}.vscode-light .page [data-kind="parameter"]{color:#007e8a}.vscode-light .page [data-kind="annotation"]:not(.sign){color:#9e880d}.vscode-light .page [data-kind="number"]{color:#1750eb}.vscode-light .page [data-kind="string"]{color:#067d17}';
/** A press on a link tells its number. */
const PAGE_SCRIPT = "document.addEventListener('click',event=>{const link=event.target.closest('a[data-link]');if(!link)return;event.preventDefault();vscode.postMessage({action:'link',link:Number(link.dataset.link)});});";

module.exports = { pageHtml, sourceHtml, PAGE_SCRIPT, PAGE_STYLE };
