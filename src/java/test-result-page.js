'use strict';

const { rootName } = require('./test-result-file');

// A finished test run as a web page of its own: the counts, the tree with the times, and what each test wrote. It loads nothing and runs no script.

const plain = text => String(text ?? '').replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/[\0-\u0008\u000b\u000c\u000e-\u001f]/gu, '�');
const time = ms => ms < 1000 ? `${Math.round(ms)} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1).replace(/\.0$/u, '')} s` : `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} s`;
const WORDS = { passed: 'passed', failed: 'failed', skipped: 'ignored', terminated: 'not run' };

const STYLE = `:root{color-scheme:light dark;--line:#8884;--dim:#767676;--passed:#2e8b45;--failed:#d64545;--skipped:#b7860b;--terminated:#767676}
body{margin:0 auto;max-width:1080px;padding:28px 24px 60px;font:14px/1.5 system-ui,sans-serif}
h1{margin:0 0 4px;font-size:20px}header p{margin:0 0 14px;color:var(--dim)}
.bar{display:flex;height:6px;border-radius:3px;overflow:hidden;margin-bottom:10px;background:var(--line)}.bar i{display:block}
.counts{display:flex;gap:18px;margin:0 0 20px;padding:0;list-style:none}.counts b{margin-right:4px}
details,.leaf{border-top:1px solid var(--line)}details details,details .leaf{margin-left:22px}
summary,.leaf{display:flex;align-items:baseline;gap:8px;padding:5px 2px}summary{cursor:pointer}
summary::before{content:'▸';width:10px;color:var(--dim)}details[open]>summary::before{content:'▾'}.leaf::before{content:'';width:10px}
.state{font-size:12px;min-width:52px}.name{flex:1;overflow-wrap:anywhere}.time{color:var(--dim);font-size:12px}
pre{margin:0 0 10px 22px;padding:8px 10px;border-radius:6px;background:#8881;overflow:auto;font:12px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap}
table{margin:0 0 8px 22px;border-spacing:0}td{padding:1px 14px 1px 0;font-family:ui-monospace,Consolas,monospace;font-size:12px;white-space:pre-wrap}
.passed{color:var(--passed)}.failed{color:var(--failed)}.skipped{color:var(--skipped)}.terminated{color:var(--terminated)}footer{margin-top:24px;color:var(--dim);font-size:12px}`;

function testRunPage(run, { by = 'Rocketbrain', language = 'en' } = {}) {
  const below = new Map(), engine = node => /^\[engine:[^\]/]+\]$/u.test(node.testId ?? ''); for (const node of run.nodes) if (node.parentId) below.set(node.parentId, [...below.get(node.parentId) ?? [], node]);
  const under = id => (below.get(id) ?? []).sort((a, b) => a.order - b.order).flatMap(node => engine(node) ? under(node.id) : [node]);
  const took = node => { const list = under(node.id); return list.length ? list.reduce((sum, item) => sum + took(item), 0) : node.durationMs ?? 0; };
  const row = (node, name) => `<span class="state ${node.status}">${WORDS[node.status] ?? ''}</span><span class="name">${plain(name)}</span><span class="time">${time(took(node))}</span>`;
  const said = node => { const error = node.failure, text = `${node.output ?? ''}${node.reason ? `${node.reason}\n` : ''}`;
    return `${error && typeof error.expected === 'string' && typeof error.actual === 'string' ? `<table><tr><td>Expected</td><td>${plain(error.expected)}</td></tr><tr><td>Actual</td><td>${plain(error.actual)}</td></tr></table>` : ''}${text.trim() ? `<pre>${plain(text.trimEnd())}</pre>` : ''}${error ? `<pre class="failed">${plain((error.stack || error.message || '').trimEnd())}</pre>` : ''}`; };
  const draw = (node, name = node.label) => { const list = under(node.id), text = said(node), content = `${text}${list.map(item => draw(item)).join('\n')}`;
    return content ? `<details${node.status === 'failed' || node.kind === 'project' ? ' open' : ''}><summary>${row(node, name)}</summary>${content}</details>` : `<div class="leaf">${row(node, name)}</div>`; };
  const tests = run.nodes.filter(node => node.kind === 'test'), count = state => tests.filter(node => node.status === state).length, states = ['failed', 'passed', 'skipped', 'terminated'].map(state => [state, count(state)]).filter(([, number]) => number);
  const roots = run.nodes.filter(node => node.kind === 'project');
  return `<!doctype html>
<html lang="${plain(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${plain(run.title)}</title><style>${STYLE}</style></head>
<body><header><h1>${plain(run.title)}</h1><p>${plain(new Date(run.startedAt).toLocaleString())} · ${time(Math.max(0, (run.endedAt ?? run.startedAt) - run.startedAt))}</p></header>
<div class="bar">${states.map(([state, number]) => `<i style="flex:${number};background:var(--${state})"></i>`).join('')}</div>
<ul class="counts"><li><b>${tests.length}</b>${tests.length === 1 ? 'test' : 'tests'}</li>${states.map(([state, number]) => `<li class="${state}"><b>${number}</b>${WORDS[state]}</li>`).join('')}</ul>
<main>${roots.map(node => draw(node, roots.length === 1 ? rootName(run.title) : node.label)).join('\n')}</main>
<footer>Written by ${plain(by)}</footer></body></html>
`;
}

module.exports = { testRunPage };
