'use strict';

const TOTAL_KEYS = ['estimated_total_cost', 'query_cost', 'prefix_cost', 'cost', 'sort_cost', 'read_cost', 'eval_cost'];
const STARTUP_KEYS = ['estimated_first_row_cost'];
const MAX_GRAPH_NODES = 400;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function costMetric(node, mode) {
  const keys = mode === 'startup' ? STARTUP_KEYS : TOTAL_KEYS;
  const metrics = Array.isArray(node?.costs) ? node.costs : [];
  for (const key of keys) {
    const metric = metrics.find(item => item?.key === key);
    if (!metric || typeof metric.value !== 'string') continue;
    const value = Number(metric.value);
    if (Number.isFinite(value) && value >= 0) return {key,label:metric.label || key,value,raw:metric.value};
  }
  return null;
}

function flameSegments(nodes, mode) {
  if (!['total','startup'].includes(mode)) throw Error('Choose Total Cost or Startup Cost.');
  if (!Array.isArray(nodes) || nodes.length > MAX_GRAPH_NODES) throw Error('Choose a bounded query plan.');
  const entries = [], byId = new Map(), roots = [];
  for (const source of nodes) {
    if (!source || typeof source.id !== 'string' || !source.id || byId.has(source.id)) continue;
    const parent = typeof source.parentId === 'string' ? byId.get(source.parentId) : undefined;
    const entry = {id:source.id,name:String(source.name || 'Operator').slice(0,200),
      depth:Math.min(36,Math.max(0,Number(source.depth) || 0)),metric:costMetric(source,mode),children:[],parent};
    entries.push(entry); byId.set(entry.id,entry);
    if (parent) parent.children.push(entry); else roots.push(entry);
  }
  const maximum = Math.max(0,...entries.map(item => item.metric?.value || 0));
  if (!maximum) return {mode,segments:[],hasMetric:entries.some(item => item.metric !== null),maximum:0};
  function weight(entry) {
    const children = entry.children.reduce((sum,child) => sum + weight(child),0);
    entry.weight = Math.max((entry.metric?.value || 0) / maximum,children);
    return entry.weight;
  }
  const total = roots.reduce((sum,root) => sum + weight(root),0);
  if (!Number.isFinite(total) || total <= 0) return {mode,segments:[],hasMetric:true,maximum};
  const segments = [];
  function place(entry,x,width) {
    if (width <= 0) return;
    segments.push({id:entry.id,name:entry.name,depth:entry.depth,x,width,
      value:entry.metric?.raw ?? null,label:entry.metric?.label ?? null});
    let offset = x;
    for (const child of entry.children) {
      const childWidth = width * child.weight / entry.weight;
      place(child,offset,childWidth);
      offset += childWidth;
    }
  }
  let cursor = 0;
  for (const root of roots) {
    const width = root.weight / total;
    place(root,cursor,width);
    cursor += width;
  }
  return {mode,segments,hasMetric:true,maximum};
}

function planDiagramHtml(plan, nonce) {
  const nodes = Array.isArray(plan?.nodes) ? plan.nodes.slice(0,MAX_GRAPH_NODES) : [];
  const byId = new Map();
  const rendered = [];
  let maxDepth = 0;
  for (const node of nodes) {
    if (!node || typeof node.id !== 'string' || byId.has(node.id)) continue;
    const depth = Math.min(36,Math.max(0,Number(node.depth) || 0));
    maxDepth = Math.max(maxDepth,depth);
    const entry = {id:node.id,node,depth,row:rendered.length};
    rendered.push(entry); byId.set(entry.id,entry);
  }
  const width = 220 + maxDepth * 220, height = Math.max(100,40 + rendered.length * 54);
  const lines = [], boxes = [];
  for (const {node,depth,row} of rendered) {
    const x = 20 + depth * 220, y = 20 + row * 54;
    const parent = byId.get(node.parentId);
    if (parent) {
      const px = 20 + parent.depth * 220 + 180, py = 20 + parent.row * 54 + 18;
      lines.push(`<path d="M${px} ${py} H${x-12} V${y+18} H${x}"/>`);
    }
    const details = [...(Array.isArray(node.costs) ? node.costs : []),
      ...(Array.isArray(node.rows) ? node.rows : []),...(Array.isArray(node.actual) ? node.actual : [])]
      .slice(0,8).map(metric => `${metric.label}: ${metric.value}`).join(' · ');
    boxes.push(`<g><title>${escapeHtml([node.name || 'Operator',details].filter(Boolean).join(' · '))}</title>`+
      `<rect x="${x}" y="${y}" width="180" height="36" rx="4"/>`+
      `<text x="${x+8}" y="${y+23}">${escapeHtml(String(node.name || 'Operator').slice(0,27))}</text></g>`);
  }
  const source = `${plan?.measured ? 'Explain Analyse' : 'Explain Plan'} · ${plan?.clientLabel || 'SQL console'}`;
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8">`+
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${escapeHtml(nonce)}';">`+
    `<title>Query Plan Diagram</title><style nonce="${escapeHtml(nonce)}">`+
    `body{margin:0;background:var(--vscode-editor-background);color:var(--vscode-foreground);font:12px var(--vscode-font-family);}`+
    `header{padding:10px 14px;border-bottom:1px solid var(--vscode-panel-border);}`+
    `main{overflow:auto;height:calc(100vh - 42px);}svg{display:block;min-width:100%;}`+
    `path{fill:none;stroke:var(--vscode-descriptionForeground);stroke-width:1.5}`+
    `rect{fill:var(--vscode-sideBar-background);stroke:var(--vscode-focusBorder)}`+
    `text{fill:var(--vscode-foreground);font:12px var(--vscode-editor-font-family,monospace)}`+
    `</style></head><body><header>${escapeHtml(source)} · ${rendered.length} operators</header>`+
    `<main>${rendered.length ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Query plan operator diagram">${lines.join('')}${boxes.join('')}</svg>` : '<p>No decoded operators are available. Open the Raw plan.</p>'}</main></body></html>`;
}

module.exports = {costMetric,flameSegments,planDiagramHtml};
