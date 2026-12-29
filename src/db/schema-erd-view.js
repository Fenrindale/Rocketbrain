'use strict';

const { card, maxPosition, nodeSize, edgeRoute, labelPlace } = require('./schema-erd');

// The diagram editor as DataGrip 2026.3 lays it out (observed 2026-12-20, docs/desktop-04310-diagram-editor.md): a row of icon
// buttons over a canvas with a grid. A node shows its table name, the columns that are not in the primary key, a line, and the key
// columns. A foreign key is a line that ends in an arrow at the referenced table and carries "<columns>:<referenced columns>".
function diagramClient({ card, maxPosition, nodeSize, edgeRoute, labelPlace }) {
  const vscode = acquireVsCodeApi();
  const byId = id => document.getElementById(id);
  const canvas = byId('diagram'), context = canvas.getContext('2d'), viewport = byId('viewport');
  const status = byId('status'), notice = byId('notice'), exportMenu = byId('export-menu');
  const shown = { keys: true, columns: true, virtual: true };
  const family = getComputedStyle(document.body).fontFamily || 'system-ui';
  let current, layout, selected = null, drag, zoom = 1, positioned = new Map(), sizes = new Map(), extent = { width: 1, height: 1 };

  function send(type, more = {}) {
    if (current) vscode.postMessage({ type, token: current.token, ...more });
  }

  function colors() {
    const styles = getComputedStyle(document.body);
    const css = (name, fallback) => styles.getPropertyValue('--vscode-' + name).trim() || fallback;
    return { canvas: css('editor-background', '#1e1f22'), grid: css('editorIndentGuide-background', '#393b40'),
      node: css('editorWidget-background', '#2b2d30'), border: css('widget-border', '#4e5157'),
      text: css('foreground', '#dfe1e5'), muted: css('descriptionForeground', '#868a91'),
      line: css('editorLineNumber-foreground', '#a8adb5'), key: css('charts-yellow', '#d9a343'),
      virtual: css('charts-purple', '#a571e6'), current: css('focusBorder', '#3574f0') };
  }

  function caption(target, text, x, y, maxWidth) {
    if (maxWidth <= 0) return;
    if (target.measureText(text).width <= maxWidth) { target.fillText(text, x, y); return; }
    const characters = [...text];
    while (characters.length && target.measureText(characters.join('') + '…').width > maxWidth) characters.pop();
    target.fillText(characters.join('') + '…', x, y);
  }

  const groups = node => ({
    plain: shown.columns ? node.columns.filter(column => !column.primaryKey) : [],
    keyed: shown.keys ? node.columns.filter(column => column.primaryKey) : []
  });
  const rect = name => {
    const at = positioned.get(name), size = sizes.get(name);
    return at && size ? { x: at.x, y: at.y, width: size.width, height: size.height } : undefined;
  };

  // Small glyphs of our own for a table, a column and a key column.
  function tableGlyph(target, x, y, color) {
    target.strokeStyle = color; target.lineWidth = 1;
    target.strokeRect(x + 0.5, y + 0.5, 12, 11);
    target.beginPath(); target.moveTo(x + 0.5, y + 4.5); target.lineTo(x + 12.5, y + 4.5); target.moveTo(x + 6.5, y + 4.5); target.lineTo(x + 6.5, y + 11.5);
    target.stroke();
  }
  function columnGlyph(target, x, y, color, key, keyColor) {
    target.strokeStyle = color; target.lineWidth = 1;
    target.strokeRect(x + 0.5, y + 0.5, 12, 10);
    target.beginPath(); target.moveTo(x + 4.5, y + 0.5); target.lineTo(x + 4.5, y + 10.5); target.stroke();
    if (!key) return;
    target.strokeStyle = keyColor;
    target.beginPath(); target.arc(x + 9.5, y + 9.5, 2.2, 0, Math.PI * 2);
    target.moveTo(x + 9.5, y + 11.7); target.lineTo(x + 9.5, y + 14.5); target.stroke();
  }

  function drawNode(target, node, palette, scale) {
    const box = rect(node.name), active = node.name === selected;
    if (!box) return;
    target.fillStyle = palette.node;
    target.strokeStyle = active ? palette.current : palette.border;
    target.lineWidth = (active ? 2 : 1) / scale;
    target.fillRect(box.x, box.y, box.width, box.height);
    target.strokeRect(box.x, box.y, box.width, box.height);
    // At a small scale the original draws the boxes without their text.
    if (scale < 0.35) return;
    target.textBaseline = 'middle';
    target.font = `600 13px ${family}`;
    const nameWidth = Math.min(target.measureText(node.name).width, box.width - 34), start = box.x + Math.max(8, (box.width - nameWidth - 18) / 2);
    tableGlyph(target, start, box.y + 9, palette.muted);
    target.fillStyle = palette.text;
    caption(target, node.name, start + 18, box.y + card.header / 2, box.width - (start - box.x) - 26);
    const { plain, keyed } = groups(node);
    if (!plain.length && !keyed.length) return;
    target.strokeStyle = palette.border; target.lineWidth = 1 / scale;
    target.beginPath(); target.moveTo(box.x, box.y + card.header); target.lineTo(box.x + box.width, box.y + card.header); target.stroke();
    let top = box.y + card.header + 3;
    const row = (column, key) => {
      columnGlyph(target, box.x + 8, top + 5, palette.muted, key, palette.key);
      target.font = `12px ${family}`;
      const type = column.type || '', typeWidth = Math.min(target.measureText(type).width, box.width / 2);
      target.fillStyle = palette.muted; target.textAlign = 'right';
      caption(target, type, box.x + box.width - 8, top + card.row / 2, box.width / 2);
      target.textAlign = 'left'; target.fillStyle = palette.text; target.font = `500 13px ${family}`;
      caption(target, column.name, box.x + 28, top + card.row / 2, box.width - 28 - typeWidth - 16);
      top += card.row;
    };
    for (const column of plain) row(column, false);
    if (plain.length && keyed.length) {
      target.strokeStyle = palette.border; target.lineWidth = 1 / scale;
      target.beginPath(); target.moveTo(box.x, top + 2.5); target.lineTo(box.x + box.width, top + 2.5); target.stroke();
      top += card.split;
    }
    for (const column of keyed) row(column, true);
  }

  // The points of an edge and of its label (edgeRoute in schema-erd.js), going round the other nodes in its way.
  function route(edge, spread) {
    const from = rect(edge.child), to = rect(edge.parent);
    if (!from || !to) return undefined;
    const others = current.diagram.nodes.filter(node => node.name !== edge.child && node.name !== edge.parent).map(node => rect(node.name)).filter(Boolean);
    return edgeRoute(from, to, spread, others, edge.child === edge.parent);
  }

  // Draws the line and its arrow, and gives back what draws its label, which comes after the nodes so that none covers it.
  // The label keeps clear of the other lines and the nodes (labelPlace in schema-erd.js).
  function drawEdge(target, edge, path, palette, scale, others) {
    const active = selected && (edge.child === selected || edge.parent === selected);
    const color = edge.kind === 'logical' ? palette.virtual : active ? palette.current : palette.line;
    target.strokeStyle = color; target.fillStyle = color;
    target.lineWidth = (active ? 2 : 1) / scale;
    target.setLineDash(edge.kind === 'logical' ? [6, 4] : []);
    const points = path.points;
    target.beginPath(); target.moveTo(...points[0]);
    for (let at = 1; at < points.length - 1; at++) target.arcTo(...points[at], ...points[at + 1], 8);
    target.lineTo(...points[points.length - 1]);
    target.stroke(); target.setLineDash([]);
    const [ex, ey] = points[points.length - 1], [px, py] = points[points.length - 2];
    const angle = Math.atan2(ey - py, ex - px);
    target.beginPath(); target.moveTo(ex, ey);
    target.lineTo(ex - 9 * Math.cos(angle - 0.4), ey - 9 * Math.sin(angle - 0.4));
    target.lineTo(ex - 9 * Math.cos(angle + 0.4), ey - 9 * Math.sin(angle + 0.4));
    target.closePath(); target.fill();
    if (scale < 0.35) return undefined;
    return () => {
      const text = edge.pairs.map(pair => pair.child).join(', ') + ':' + edge.pairs.map(pair => pair.parent).join(', ');
      target.font = `11px ${family}`; target.fillStyle = palette.muted; target.textBaseline = 'middle';
      const { lines, boxes } = others(), place = labelPlace(path, target.measureText(text).width, lines, boxes);
      target.textAlign = place.align;
      target.fillText(text, ...place.label);
      target.textAlign = 'left';
    };
  }

  function measure() {
    positioned = new Map(layout.positions.map(position => [position.name, position]));
    sizes = new Map(current.diagram.nodes.map(node => [node.name, nodeSize(node, shown)]));
    extent = { width: 1, height: 1 };
    for (const [name, size] of sizes) {
      const at = positioned.get(name);
      if (!at) continue;
      extent.width = Math.max(extent.width, at.x + size.width + card.margin + 40);
      extent.height = Math.max(extent.height, at.y + size.height + card.margin);
    }
  }

  function edgesShown() {
    const edges = current.diagram.edges.filter(edge => edge.childInDiagram && edge.parentInDiagram && (shown.virtual || edge.kind !== 'logical'));
    const out = new Map(), into = new Map();
    for (const edge of edges) {
      out.set(edge.child, [...out.get(edge.child) || [], edge]);
      into.set(edge.parent, [...into.get(edge.parent) || [], edge]);
    }
    return edges.map(edge => ({ edge, spread: { count: out.get(edge.child).length, at: out.get(edge.child).indexOf(edge),
      inCount: into.get(edge.parent).length, inAt: into.get(edge.parent).indexOf(edge) } }));
  }

  function paint(target, scale, width, height, palette, grid) {
    target.fillStyle = palette.canvas;
    target.fillRect(0, 0, width, height);
    const step = 20 * scale;
    if (grid && step >= 5) {
      target.strokeStyle = palette.grid; target.lineWidth = 1; target.beginPath();
      for (let x = 0.5; x < width; x += step) { target.moveTo(Math.round(x) + 0.5, 0); target.lineTo(Math.round(x) + 0.5, height); }
      for (let y = 0.5; y < height; y += step) { target.moveTo(0, Math.round(y) + 0.5); target.lineTo(width, Math.round(y) + 0.5); }
      target.stroke();
    }
    target.save(); target.scale(scale, scale);
    const routed = edgesShown().map(item => ({ ...item, path: route(item.edge, item.spread) })).filter(item => item.path);
    const boxes = current.diagram.nodes.map(node => rect(node.name)).filter(Boolean);
    const labels = routed.map(({ edge, path }, index) => drawEdge(target, edge, path, palette, scale,
      () => ({ lines: routed.filter((_, other) => other !== index).map(item => item.path.points), boxes }))).filter(Boolean);
    for (const node of current.diagram.nodes) drawNode(target, node, palette, scale);
    for (const label of labels) label();
    target.restore();
  }

  function draw() {
    if (!current) return;
    measure();
    const width = Math.max(viewport.clientWidth, Math.ceil(extent.width * zoom));
    const height = Math.max(viewport.clientHeight, Math.ceil(extent.height * zoom));
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    paint(context, zoom, width, height, colors(), true);
    canvas.dataset.zoom = String(Math.round(zoom * 1000) / 1000);
    canvas.dataset.selected = selected || '';
    byId('actual-size').setAttribute('aria-pressed', String(Math.abs(zoom - 1) < 0.001));
  }

  // Zoom around the middle of what is in view, or around a point of the canvas.
  function zoomTo(next, around) {
    next = Math.max(0.05, Math.min(4, next));
    const cx = around?.x ?? (viewport.scrollLeft + viewport.clientWidth / 2) / zoom;
    const cy = around?.y ?? (viewport.scrollTop + viewport.clientHeight / 2) / zoom;
    zoom = next; draw();
    viewport.scrollLeft = cx * zoom - viewport.clientWidth / 2;
    viewport.scrollTop = cy * zoom - viewport.clientHeight / 2;
  }
  function fit() {
    if (!current) return;
    measure();
    const across = (viewport.clientWidth - 16) / extent.width, down = (viewport.clientHeight - 16) / extent.height;
    zoom = Math.max(0.05, Math.min(2, across, down));
    draw();
    viewport.scrollLeft = 0; viewport.scrollTop = 0;
  }

  const point = event => {
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / zoom, y: (event.clientY - bounds.top) / zoom };
  };
  const hit = ({ x, y }) => [...layout.positions].reverse().find(item => {
    const box = rect(item.name);
    return box && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  });

  function setPosition(name, x, y) {
    const position = layout.positions.find(item => item.name === name);
    if (!position) return;
    position.x = Math.max(card.margin, Math.min(maxPosition, Math.round(x)));
    position.y = Math.max(card.top, Math.min(maxPosition, Math.round(y)));
    draw();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!current || event.button !== 0) return;
    viewport.focus();
    const at = point(event), found = hit(at);
    selected = found?.name || null;
    draw();
    if (!found || current.popup) return;
    drag = { name: found.name, dx: at.x - found.x, dy: at.y - found.y, x: at.x, y: at.y };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    const { x, y } = point(event);
    if (drag.moved || Math.abs(x - drag.x) + Math.abs(y - drag.y) >= 4) {
      drag.moved = true;
      setPosition(drag.name, x - drag.dx, y - drag.dy);
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { drag = undefined; });
  // My own choice: a double click on a table opens it, as the side panel's Open Table Preview did before.
  canvas.addEventListener('dblclick', event => {
    const found = current && hit(point(event));
    if (found && current.diagram.nodes.find(node => node.name === found.name)?.kind === 'table') send('openTable', { name: found.name });
  });

  // ----- Toolbar
  const toggles = { 'key-columns': 'keys', columns: 'columns', 'virtual-keys': 'virtual' };
  for (const [id, key] of Object.entries(toggles)) byId(id).addEventListener('click', () => {
    shown[key] = !shown[key];
    byId(id).setAttribute('aria-pressed', String(shown[key]));
    draw();
  });
  byId('zoom-in').addEventListener('click', () => zoomTo(zoom * 1.25));
  byId('zoom-out').addEventListener('click', () => zoomTo(zoom / 1.25));
  byId('actual-size').addEventListener('click', () => zoomTo(1));
  byId('fit-content').addEventListener('click', fit);
  function applyLayout() {
    if (!current || current.popup) return;
    layout = structuredClone(current.defaultLayout);
    draw();
  }
  byId('apply-layout').addEventListener('click', applyLayout);
  byId('refresh').addEventListener('click', () => send('refresh'));

  // Export Diagram opens a list under its button, as in the original. Only Export to Image… does something here.
  function closeExport(focusButton) {
    if (exportMenu.hidden) return;
    exportMenu.hidden = true;
    byId('export').setAttribute('aria-expanded', 'false');
    if (focusButton) byId('export').focus();
  }
  const exportRows = () => [...exportMenu.querySelectorAll('[role=menuitem]:not([aria-disabled=true])')];
  byId('export').addEventListener('click', () => {
    if (!exportMenu.hidden) { closeExport(true); return; }
    const button = byId('export').getBoundingClientRect();
    exportMenu.style.left = Math.max(0, Math.min(button.left, window.innerWidth - 200)) + 'px';
    exportMenu.style.top = button.bottom + 2 + 'px';
    exportMenu.hidden = false;
    byId('export').setAttribute('aria-expanded', 'true');
    exportRows()[0]?.focus();
  });
  exportMenu.addEventListener('keydown', event => {
    const rows = exportRows(), at = rows.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
    } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeExport(true); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); document.activeElement?.click(); }
  });
  document.addEventListener('pointerdown', event => {
    if (!exportMenu.hidden && !exportMenu.contains(event.target) && !byId('export').contains(event.target)) closeExport(false);
  });
  // A press or a key beside this page is not told to it. The focus is somewhere else by then and stays there.
  window.addEventListener('blur', () => closeExport(false));
  byId('export-image').addEventListener('click', () => {
    closeExport(true);
    if (!current) return;
    const token = current.token, image = document.createElement('canvas');
    measure();
    image.width = Math.ceil(extent.width); image.height = Math.ceil(extent.height);
    paint(image.getContext('2d'), 1, image.width, image.height, colors(), false);
    image.toBlob(blob => {
      if (!blob || blob.type !== 'image/png' || token !== current?.token) return;
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        const data = String(reader.result);
        if (token === current?.token && data.startsWith('data:image/png;base64,')) send('exportPng', { image: data.slice(22) });
      });
      reader.readAsDataURL(blob);
    }, 'image/png');
  });

  // The keys of the original's diagram keymap: = and - zoom, Shift+F5 applies the layout.
  viewport.addEventListener('keydown', event => {
    if (!current) return;
    if ((event.key === '=' || event.key === '+') && !event.ctrlKey && !event.altKey) { event.preventDefault(); zoomTo(zoom * 1.25); }
    else if (event.key === '-' && !event.ctrlKey && !event.altKey) { event.preventDefault(); zoomTo(zoom / 1.25); }
    else if (event.key === 'F5' && event.shiftKey) { event.preventDefault(); applyLayout(); }
  });
  window.addEventListener('keydown', event => {
    if (current?.popup && event.key === 'Escape' && exportMenu.hidden) {
      event.preventDefault();
      send('closePopup');
    }
  });

  window.addEventListener('message', event => {
    const message = event.data;
    if (message?.type === 'diagram') {
      const focusPreview = message.popup && !current && document.activeElement === document.body;
      const preserve = message.keepPositions && layout?.diagram === message.diagram.identity;
      const previous = preserve ? selected : null;
      current = message;
      if (!preserve) layout = structuredClone(message.layout);
      selected = previous && message.diagram.nodes.some(node => node.name === previous) ? previous : null;
      notice.hidden = true;
      const saved = byId('last-known');
      saved.hidden = !message.diagram.lastKnown;
      saved.textContent = message.diagram.partial ? 'Last known · Some columns or relationships are unavailable' : 'Last known';
      byId('toolbar').classList.remove('stale');
      status.textContent = message.popup ? 'Preview. Escape closes it.' : '';
      // When the preview opens beside the editor, Escape must reach the
      // webview before the first click. Leave toolbar focus alone on updates.
      if (focusPreview) viewport.focus({ preventScroll: true });
      if (preserve) draw(); else requestAnimationFrame(fit);
    } else if (message?.token === current?.token && message.type === 'layout') {
      layout = structuredClone(message.layout);
      draw(); status.textContent = 'Layout imported';
    } else if (current && message?.token === current.token && (message.type === 'status' || message.type === 'error')) {
      status.textContent = message.text;
      notice.hidden = message.type !== 'error';
      if (!notice.hidden) notice.textContent = message.text;
    }
    else if (message?.type === 'stale') {
      current = undefined;
      byId('last-known').hidden = true;
      byId('toolbar').classList.add('stale');
      notice.textContent = message.text;
      notice.hidden = false;
    }
  });
  new ResizeObserver(() => draw()).observe(viewport);
  new MutationObserver(() => draw()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  vscode.postMessage({ type: 'ready' });
}

// Icons of our own, 16 by 16, drawn with the button's text colour.
const icon = body => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">${body}</svg>`;
const icons = {
  keys: icon('<rect x="2.5" y="3.5" width="11" height="9"/><circle cx="10" cy="10" r="1.6"/><path d="M10 11.6v2.4M5.5 3.5v9"/>'),
  columns: icon('<rect x="2.5" y="2.5" width="11" height="11"/><path d="M2.5 6.5h11M2.5 10h11"/>'),
  virtual: icon('<path d="M2 12l9-8" stroke-dasharray="2 1.6"/><path d="M8 3.5h3.5V7"/>'),
  comments: icon('<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/>'),
  zoomIn: icon('<circle cx="7" cy="7" r="4.5"/><path d="M10.3 10.3L14 14M5 7h4M7 5v4"/>'),
  zoomOut: icon('<circle cx="7" cy="7" r="4.5"/><path d="M10.3 10.3L14 14M5 7h4"/>'),
  fit: icon('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
  layout: icon('<rect x="6" y="2" width="4" height="3"/><rect x="2" y="11" width="4" height="3"/><rect x="10" y="11" width="4" height="3"/><path d="M8 5v3M4 11V8h8v3"/>'),
  route: icon('<path d="M2.5 13.5V8h8V3.5"/><path d="M8.5 5.5l2-2 2 2"/>'),
  copy: icon('<rect x="5.5" y="5.5" width="8" height="8"/><path d="M3.5 10.5h-1v-8h8v1"/>'),
  copySelection: icon('<rect x="5.5" y="5.5" width="8" height="8" stroke-dasharray="2 1.5"/><path d="M3.5 10.5h-1v-8h8v1"/>'),
  export: icon('<path d="M8 2v8M5 5l3-3 3 3M3 9.5v4h10v-4"/>'),
  refresh: icon('<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M12 2v3h-3"/>'),
  settings: icon('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4"/>'),
  help: icon('<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.3-.8.6-.8 1.2v.4M8 11.6v.4"/>')
};
const button = (id, name, glyph, { pressed, disabled } = {}) =>
  `<button id="${id}" type="button" title="${name}" aria-label="${name}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}${disabled ? ' disabled' : ''}>${glyph}</button>`;

function diagramHtml(nonce) {
  return `<!doctype html><html lang="en"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>Diagram</title>
<style nonce="${nonce}">
*{box-sizing:border-box}html,body{height:100%;margin:0;overflow:hidden}body{display:flex;flex-direction:column;color:var(--vscode-foreground,#dfe1e5);background:var(--vscode-editor-background,#1e1f22);font:13px var(--vscode-font-family,system-ui)}
#toolbar{display:flex;align-items:center;gap:0;height:27px;padding:1px 4px;flex:none;border-bottom:1px solid var(--vscode-widget-border,#393b40)}
#toolbar button{display:inline-flex;align-items:center;justify-content:center;width:26px;height:24px;padding:0;border:0;border-radius:4px;color:var(--vscode-icon-foreground,#ced0d6);background:transparent}
#toolbar button:enabled{cursor:pointer}#toolbar button:enabled:hover{background:var(--vscode-toolbar-hoverBackground,#393b40)}
#toolbar button[aria-pressed=true]{background:var(--vscode-inputOption-activeBackground,#43454a)}
#toolbar button:disabled{opacity:.4}#toolbar.stale button{opacity:.4;pointer-events:none}
#toolbar button:focus-visible{outline:1px solid var(--vscode-focusBorder,#3574f0);outline-offset:-1px}
#actual-size span{font-size:11px;font-weight:600;letter-spacing:-.3px}
.separator{width:1px;height:16px;margin:0 3px;background:var(--vscode-widget-border,#43454a)}
#viewport{flex:1;min-height:0;overflow:auto;position:relative;outline:none}canvas{display:block;touch-action:none}
#notice{position:absolute;inset:40px 0 auto;text-align:center;color:var(--vscode-descriptionForeground,#868a91)}
#last-known{position:absolute;bottom:6px;right:10px;margin:0;padding:3px 6px;pointer-events:none;background:var(--vscode-editorWidget-background);color:var(--vscode-descriptionForeground)}
#export-menu{position:fixed;z-index:5;min-width:190px;padding:4px;border:1px solid var(--vscode-menu-border,var(--vscode-widget-border,#43454a));border-radius:6px;background:var(--vscode-menu-background,#2b2d30);color:var(--vscode-menu-foreground,#dfe1e5);box-shadow:0 4px 14px rgba(0,0,0,.35)}
#export-menu[hidden]{display:none}
#export-menu [role=menuitem]{display:flex;align-items:center;gap:8px;width:100%;height:24px;padding:0 8px;border:0;border-radius:4px;color:inherit;background:transparent;font:inherit;text-align:left}
#export-menu [role=menuitem] .label{flex:1}#export-menu [aria-disabled=true]{opacity:.45}
#export-menu [role=menuitem]:not([aria-disabled=true]):focus,#export-menu [role=menuitem]:not([aria-disabled=true]):hover{outline:none;background:var(--vscode-menu-selectionBackground,#2e436e)}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
</style>
<div id="toolbar" role="toolbar" aria-label="Diagram">
${button('key-columns', 'Key columns', icons.keys, { pressed: true })}${button('columns', 'Columns', icons.columns, { pressed: true })}${button('virtual-keys', 'Virtual foreign keys', icons.virtual, { pressed: true })}${button('comments', 'Comments', icons.comments, { disabled: true })}
<span class="separator"></span>
${button('zoom-in', 'Zoom In', icons.zoomIn)}${button('zoom-out', 'Zoom Out', icons.zoomOut)}${button('actual-size', 'Actual Size', '<span aria-hidden="true">1:1</span>', { pressed: false })}${button('fit-content', 'Fit Content', icons.fit)}
<span class="separator"></span>
${button('apply-layout', 'Apply Current Layout', icons.layout)}${button('auto-route', 'Auto Route Edges', icons.route, { disabled: true })}
<span class="separator"></span>
${button('copy-diagram', 'Copy Diagram to Clipboard', icons.copy, { disabled: true })}${button('copy-selection', 'Copy Selection to Clipboard', icons.copySelection, { disabled: true })}<button id="export" type="button" title="Export Diagram" aria-label="Export Diagram" aria-haspopup="menu" aria-expanded="false">${icons.export}</button>
<span class="separator"></span>
${button('refresh', 'Refresh Data Model', icons.refresh)}${button('diagram-settings', 'Open Diagrams Settings', icons.settings, { disabled: true })}${button('help', 'Help', icons.help, { disabled: true })}
</div>
<div id="export-menu" role="menu" aria-label="Export Diagram" hidden>
<button type="button" role="menuitem" aria-disabled="true" tabindex="-1"><span class="label">Open in Web Editor</span><span aria-hidden="true">›</span></button>
<button type="button" role="menuitem" aria-disabled="true" tabindex="-1"><span class="label">Copy to Clipboard</span><span aria-hidden="true">›</span></button>
<button type="button" role="menuitem" aria-disabled="true" tabindex="-1"><span class="label">Export to File</span><span aria-hidden="true">›</span></button>
<button id="export-image" type="button" role="menuitem" tabindex="-1"><span class="label">Export to Image…</span></button>
<button type="button" role="menuitem" aria-disabled="true" tabindex="-1"><span class="label">Print…</span></button>
</div>
<div id="viewport" tabindex="0" aria-label="Diagram canvas"><canvas id="diagram" aria-hidden="true"></canvas><p id="notice" hidden></p><p id="last-known" hidden></p></div>
<p id="status" class="visually-hidden" role="status" aria-live="polite"></p>
<script nonce="${nonce}">const card = ${JSON.stringify(card)}, maxPosition = ${maxPosition};
const nodeSize = ${nodeSize.toString()};
const edgeRoute = ${edgeRoute.toString()};
const labelPlace = ${labelPlace.toString()};
(${diagramClient.toString()})({ card, maxPosition, nodeSize, edgeRoute, labelPlace });</script></html>`;
}

module.exports = { diagramHtml };
