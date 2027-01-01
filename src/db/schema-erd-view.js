'use strict';

const { card, maxPosition, nodeSize, edgeRoute, labelPlace } = require('./schema-erd');
const { diagramMenu } = require('./schema-erd-menu');

// The diagram editor as DataGrip 2026.3 lays it out (observed 2026-12-20, docs/desktop-04310-diagram-editor.md): a row of icon
// buttons over a canvas with a grid. A node shows its table name, the columns that are not in the primary key, a line, and the key
// columns. A foreign key is a line that ends in an arrow at the referenced table and carries "<columns>:<referenced columns>".
// The context menus are those of schema-erd-menu.js. Drawing a virtual foreign key from column to column is ours, the original has none (docs/desktop-05920-virtual-objects.md).
function diagramClient({ card, maxPosition, nodeSize, edgeRoute, labelPlace, menus }) {
  const vscode = acquireVsCodeApi();
  const byId = id => document.getElementById(id);
  const canvas = byId('diagram'), context = canvas.getContext('2d'), viewport = byId('viewport');
  const status = byId('status'), notice = byId('notice'), exportMenu = byId('export-menu');
  const shown = { keys: true, columns: true, virtual: true, grid: true, labels: true, fitAfter: false };
  const family = getComputedStyle(document.body).fontFamily || 'system-ui';
  // picked: the id of the chosen line. hidden: the boxes Delete took out of the picture, until Refresh. can: what the menus can do with the rows of Database Explorer.
  let picked = null, hidden = new Set(), isRefreshed = false, can = {}, lines = [], link;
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
  const nodeOf = name => current.diagram.nodes.find(node => node.name === name);
  const nodesShown = () => current.diagram.nodes.filter(node => !hidden.has(node.name));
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

  // The rows of a box as drawNode puts them: { column, y } with the upper edge of each.
  function rowsOf(node) {
    const box = rect(node.name), { plain, keyed } = groups(node), start = box.y + card.header + 3, split = plain.length && keyed.length ? card.split : 0;
    return [...plain, ...keyed].map((column, at) => ({ column: column.name, y: start + at * card.row + (at < plain.length ? 0 : split) }));
  }
  const columnAt = (name, y) => rowsOf(nodeOf(name)).find(row => y >= row.y && y < row.y + card.row);

  // The points of an edge and of its label (edgeRoute in schema-erd.js), going round the other nodes in its way.
  function route(edge, spread) {
    const from = rect(edge.child), to = rect(edge.parent);
    if (!from || !to) return undefined;
    const others = nodesShown().filter(node => node.name !== edge.child && node.name !== edge.parent).map(node => rect(node.name)).filter(Boolean);
    return edgeRoute(from, to, spread, others, edge.child === edge.parent);
  }

  // Draws the line and its arrow, and gives back what draws its label, which comes after the nodes so that none covers it.
  // The label keeps clear of the other lines and the nodes (labelPlace in schema-erd.js).
  function drawEdge(target, edge, path, palette, scale, others) {
    const isPicked = edge.id === picked, active = isPicked || selected && (edge.child === selected || edge.parent === selected);
    const color = edge.kind === 'logical' ? palette.virtual : active ? palette.current : palette.line;
    target.strokeStyle = color; target.fillStyle = color;
    target.lineWidth = (isPicked ? 3 : active ? 2 : 1) / scale;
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
    if (scale < 0.35 || !shown.labels) return undefined;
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
    sizes = new Map(nodesShown().map(node => [node.name, nodeSize(node, shown)]));
    extent = { width: 1, height: 1 };
    for (const [name, size] of sizes) {
      const at = positioned.get(name);
      if (!at) continue;
      extent.width = Math.max(extent.width, at.x + size.width + card.margin + 40);
      extent.height = Math.max(extent.height, at.y + size.height + card.margin);
    }
  }

  function edgesShown() {
    const edges = current.diagram.edges.filter(edge => edge.childInDiagram && edge.parentInDiagram && !hidden.has(edge.child) && !hidden.has(edge.parent) && (shown.virtual || edge.kind === 'physical'));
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
    lines = routed.map(({ edge, path }) => ({ edge, points: path.points }));
    const boxes = nodesShown().map(node => rect(node.name)).filter(Boolean);
    const labels = routed.map(({ edge, path }, index) => drawEdge(target, edge, path, palette, scale,
      () => ({ lines: routed.filter((_, other) => other !== index).map(item => item.path.points), boxes }))).filter(Boolean);
    for (const node of nodesShown()) drawNode(target, node, palette, scale);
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
    paint(context, zoom, width, height, colors(), shown.grid);
    canvas.dataset.zoom = String(Math.round(zoom * 1000) / 1000);
    canvas.dataset.selected = selected || '';
    canvas.dataset.line = picked || '';
    showEnds();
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

  // The line at a place: the nearest one, at most 6 pixels away on the screen.
  function lineAt({ x, y }) {
    const away = ([ax, ay], [bx, by]) => { const length = (bx - ax) ** 2 + (by - ay) ** 2, share = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0; return Math.hypot(x - ax - share * (bx - ax), y - ay - share * (by - ay)); };
    let found, best = 6 / zoom;
    for (const { edge, points } of lines) for (let at = 1; at < points.length; at++) { const distance = away(points[at - 1], points[at]); if (distance <= best) { best = distance; found = edge; } }
    return found;
  }
  const pickedEdge = () => picked === null ? undefined : current?.diagram.edges.find(edge => edge.id === picked);
  function choose(at) {
    const found = hit(at);
    selected = found?.name || null; picked = found ? null : lineAt(at)?.id ?? null;
    return found;
  }

  // ----- A virtual foreign key is drawn from a point at the edge of the row under the pointer to another column
  const ends = [byId('end-left'), byId('end-right')], linkArea = byId('link'), linkLine = linkArea.firstElementChild, aim = byId('aim');
  let over;
  const inPixels = (element, { x, y, width, height }) => { const { style } = element; style.left = x * zoom + 'px'; style.top = y * zoom + 'px'; if (width !== undefined) { style.width = width * zoom + 'px'; style.height = height * zoom + 'px'; } };
  function showEnds() {
    const box = over && !drag && rect(over.name), row = box && rowsOf(nodeOf(over.name)).find(item => item.column === over.column);
    for (const [at, end] of ends.entries()) { end.hidden = !row; if (row) inPixels(end, { x: at ? box.x + box.width : box.x, y: row.y + card.row / 2 }); }
  }
  const canDraw = () => can.draw === true && !current.popup;
  /** The column whose row is at a place, and at which of its two points the place is, if at one. */
  function endAt(at) {
    const reach = 7 / zoom;
    for (const item of [...layout.positions].reverse()) {
      const box = rect(item.name); if (!box || at.x < box.x - reach || at.x > box.x + box.width + reach || at.y < box.y || at.y > box.y + box.height) continue;
      const row = columnAt(item.name, at.y); if (!row) return undefined;
      const side = Math.abs(at.x - box.x) <= reach ? box.x : Math.abs(at.x - box.x - box.width) <= reach ? box.x + box.width : undefined;
      return { name: item.name, column: row.column, ...(side !== undefined && { x: side, y: row.y + card.row / 2 }) };
    }
    return undefined;
  }
  function follow(at) {
    const found = current && layout && canDraw() && zoom >= 0.35 ? endAt(at) : undefined;
    canvas.style.cursor = found?.x === undefined ? '' : 'crosshair';
    if (found?.name === over?.name && found?.column === over?.column) return;
    over = found; showEnds();
  }
  function drawLink(at) {
    const box = hit(at), row = box && columnAt(box.name, at.y), isSame = row && box.name === link.name && row.column === link.column;
    link.to = row && !isSame ? { name: box.name, column: row.column } : undefined;
    linkArea.style.width = canvas.style.width; linkArea.style.height = canvas.style.height; linkArea.removeAttribute('hidden');
    for (const [name, value] of Object.entries({ x1: link.x, y1: link.y, x2: at.x, y2: at.y })) linkLine.setAttribute(name, String(value * zoom));
    aim.hidden = !link.to; if (link.to) { const frame = rect(box.name); inPixels(aim, { x: frame.x, y: row.y, width: frame.width, height: card.row }); }
  }
  function endLink() { link = undefined; linkArea.setAttribute('hidden', ''); aim.hidden = true; }

  function setPosition(name, x, y) {
    const position = layout.positions.find(item => item.name === name);
    if (!position) return;
    position.x = Math.max(card.margin, Math.min(maxPosition, Math.round(x)));
    position.y = Math.max(card.top, Math.min(maxPosition, Math.round(y)));
    draw();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!current || event.button !== 0) return;
    viewport.focus(); notice.hidden = true;
    const at = point(event), end = canDraw() && zoom >= 0.35 ? endAt(at) : undefined;
    if (end?.x !== undefined) { link = end; canvas.setPointerCapture(event.pointerId); return; }
    const found = choose(at);
    draw();
    if (!found || current.popup) return;
    drag = { name: found.name, dx: at.x - found.x, dy: at.y - found.y, x: at.x, y: at.y };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (link) { if (current) drawLink(point(event)); return; }
    if (!drag) { follow(point(event)); return; }
    const { x, y } = point(event);
    if (drag.moved || Math.abs(x - drag.x) + Math.abs(y - drag.y) >= 4) {
      drag.moved = true;
      setPosition(drag.name, x - drag.dx, y - drag.dy);
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => {
    drag = undefined;
    if (!link) return;
    const { name: child, column, to } = link; endLink();
    if (type === 'pointerup' && to) send('drawKey', { child, column, parent: to.name, target: to.column });
  });
  canvas.addEventListener('pointerleave', () => { if (!link && over) { over = undefined; showEnds(); } });
  // My own choice: a double click on a table opens it, as the side panel's Open Table Preview did before.
  canvas.addEventListener('dblclick', event => {
    const found = current && hit(point(event));
    if (found && current.diagram.nodes.find(node => node.name === found.name)?.kind === 'table') send('openTable', { name: found.name });
  });

  // ----- Toolbar
  const toggles = { 'key-columns': 'keys', columns: 'columns', 'virtual-keys': 'virtual' };
  function toggle(key) {
    shown[key] = !shown[key];
    const id = Object.keys(toggles).find(item => toggles[item] === key); if (id) byId(id).setAttribute('aria-pressed', String(shown[key]));
    if (key === 'virtual' && !shown.virtual && pickedEdge() && pickedEdge().kind !== 'physical') picked = null;
    draw();
  }
  for (const [id, key] of Object.entries(toggles)) byId(id).addEventListener('click', () => toggle(key));
  byId('zoom-in').addEventListener('click', () => zoomTo(zoom * 1.25));
  byId('zoom-out').addEventListener('click', () => zoomTo(zoom / 1.25));
  byId('actual-size').addEventListener('click', () => zoomTo(1));
  byId('fit-content').addEventListener('click', fit);
  function applyLayout() {
    if (!current || current.popup) return;
    layout = structuredClone(current.defaultLayout);
    if (shown.fitAfter) fit(); else draw();
  }
  byId('apply-layout').addEventListener('click', applyLayout);
  byId('refresh').addEventListener('click', () => { isRefreshed = true; send('refresh'); });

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
  function exportImage() {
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
  }
  byId('export-image').addEventListener('click', () => { closeExport(true); exportImage(); });

  // ----- The context menus of the canvas, a box and a line (schema-erd-menu.js)
  const levels = [];
  const placeNow = () => selected ? nodeOf(selected)?.kind === 'view' ? 'view' : 'table' : picked === null ? 'canvas' : 'line';
  /** A row can be off for this source, this box or this line. One that has rows below it opens all the same, as in the original. */
  const isOn = ({ c, s }) => Boolean(s) || Boolean(c) && (c === 'edge.remove' ? ['virtual', 'logical'].includes(pickedEdge()?.kind) : c.startsWith('page.') || (can[selected ? placeNow() : 'canvas'] || []).includes(c.slice(4)));
  function run(command) {
    if (!current) return;
    const what = command.slice(command.indexOf('.') + 1);
    if (command === 'edge.remove') send('removeKey', { id: picked });
    else if (command.startsWith('row.')) send('row', { act: what, ...(selected && { name: selected }) });
    else if (what === 'layout') applyLayout();
    else if (what === 'image') exportImage();
    else if (what === 'hide') { hidden.add(selected); selected = null; over = undefined; draw(); }
    else toggle(what);
  }
  function closeMenus(from = 0, takeFocus = false) {
    if (levels.length <= from) return;
    for (const { box, owner } of levels.splice(from)) { box.remove(); owner?.setAttribute('aria-expanded', 'false'); }
    if (takeFocus) viewport.focus({ preventScroll: true });
  }
  const usable = box => [...box.children].filter(item => item.dataset.on === 'true');
  function openMenu(rows, at, owner, name) {
    const depth = levels.length, box = document.createElement('div');
    box.className = 'rows'; box.tabIndex = -1; box.setAttribute('role', 'menu'); box.setAttribute('aria-label', name);
    for (const row of rows) {
      const item = document.createElement(row === '-' ? 'div' : 'button');
      box.append(item);
      if (row === '-') { item.className = 'line'; item.setAttribute('role', 'separator'); continue; }
      const on = isOn(row), isMarked = row.on !== undefined, below = () => openMenu(row.s, undefined, item, row.t);
      item.type = 'button'; item.tabIndex = -1; item.dataset.on = String(on); item.setAttribute('role', isMarked ? 'menuitemcheckbox' : 'menuitem');
      if (isMarked) item.setAttribute('aria-checked', String(shown[row.on]));
      if (!on) item.setAttribute('aria-disabled', 'true');
      if (row.s) { item.setAttribute('aria-haspopup', 'menu'); item.setAttribute('aria-expanded', 'false'); }
      for (const [part, text] of [['mark', isMarked && shown[row.on] ? '✓' : ''], ['label', row.t], ['key', row.k || ''], ['more', row.s ? '›' : '']]) { const span = document.createElement('span'); span.className = part; span.textContent = text; if (part !== 'label') span.setAttribute('aria-hidden', 'true'); item.append(span); }
      item.addEventListener('pointerenter', () => { closeMenus(depth + 1); if (on) item.focus({ preventScroll: true }); else box.focus({ preventScroll: true }); if (row.s) below(); });
      item.addEventListener('click', event => {
        if (row.s) { if (levels.length === depth + 1) below(); if (event.detail === 0) (usable(levels[depth + 1].box)[0] ?? levels[depth + 1].box).focus(); }
        else if (on) { closeMenus(0, true); run(row.c); }
      });
    }
    document.body.append(box); owner?.setAttribute('aria-expanded', 'true'); levels.push({ box, owner });
    const { width, height } = box.getBoundingClientRect(), from = owner?.getBoundingClientRect(), fits = value => Math.max(0, Math.min(value, window.innerHeight - height));
    box.style.left = Math.max(0, from ? from.right + width <= window.innerWidth ? from.right : from.left - width : Math.min(at.x, window.innerWidth - width)) + 'px';
    box.style.top = fits(from ? from.top - 5 : at.y) + 'px';
    box.addEventListener('keydown', event => {
      const items = usable(box), now = items.indexOf(document.activeElement); let isMine = true;
      // The keys of the window around the page go on to it.
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'ArrowDown') items[(now + 1) % items.length]?.focus();
      else if (event.key === 'ArrowUp') items[(now <= 0 ? items.length : now) - 1]?.focus();
      else if (event.key === 'ArrowRight') { if (items[now]?.getAttribute('aria-haspopup')) items[now].click(); }
      else if (event.key === 'ArrowLeft' || event.key === 'Escape') { if (owner) { closeMenus(depth); owner.focus(); } else if (event.key === 'Escape') closeMenus(0, true); }
      else if (event.key === 'Enter' || event.key === ' ') items[now]?.click();
      else isMine = event.key === 'Tab';
      if (isMine) { event.preventDefault(); event.stopPropagation(); }
    });
    return box;
  }
  function showMenu(at) {
    closeExport(false); closeMenus();
    if (!current || current.popup) return;
    openMenu(menus[placeNow()], at, undefined, 'Diagram').focus({ preventScroll: true });
  }
  // The frame of the workbench has a menu of its own for a page that does not answer.
  document.addEventListener('contextmenu', event => {
    event.preventDefault();
    if (!current || event.target !== canvas && event.target !== viewport || link) return;
    drag = undefined; choose(point(event)); draw();
    showMenu({ x: event.clientX, y: event.clientY });
  });
  document.addEventListener('pointerdown', event => { if (levels.length && !levels.some(({ box }) => box.contains(event.target))) closeMenus(); });
  window.addEventListener('blur', () => closeMenus());
  /** Where the menu of what is chosen opens for a key: at its box or in the middle of its line, else in the upper left corner of what is in view. */
  function menuPlace() {
    const area = viewport.getBoundingClientRect(), box = selected && rect(selected), points = lines.find(({ edge }) => edge.id === picked)?.points, half = points && points.length >> 1;
    const at = box ? { x: box.x + 20, y: box.y + card.header } : points && { x: (points[half - 1][0] + points[half][0]) / 2, y: (points[half - 1][1] + points[half][1]) / 2 };
    const inside = (value, low, length) => Math.max(low, Math.min(low + length - 20, value));
    return at ? { x: inside(area.left + at.x * zoom - viewport.scrollLeft, area.left, area.width), y: inside(area.top + at.y * zoom - viewport.scrollTop, area.top, area.height) } : { x: area.left + 20, y: area.top + 20 };
  }
  const flat = rows => rows.flatMap(row => row === '-' ? [] : row.s ? flat(row.s) : [row]);
  const keyName = ({ key, ctrlKey, altKey, shiftKey }) => [...ctrlKey ? ['Ctrl'] : [], ...altKey ? ['Alt'] : [], ...shiftKey ? ['Shift'] : [], key.length === 1 ? key.toUpperCase() : key].join('+');

  // The keys of the original's diagram keymap: = and - zoom, Shift+F5 applies the layout.
  viewport.addEventListener('keydown', event => {
    if (!current) return;
    if ((event.key === '=' || event.key === '+') && !event.ctrlKey && !event.altKey) { event.preventDefault(); zoomTo(zoom * 1.25); }
    else if (event.key === '-' && !event.ctrlKey && !event.altKey) { event.preventDefault(); zoomTo(zoom / 1.25); }
    else if (event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey) { event.preventDefault(); showMenu(menuPlace()); }
    else if (!event.repeat && !current.popup) {
      // The other keys are those the menu shows. The letter of a key does not depend on the language of the keyboard.
      const name = keyName({ key: /^Key[A-Z]$/.test(event.code) ? event.code.slice(3) : event.key, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey });
      const row = flat(menus[placeNow()]).find(item => item.k === name && isOn(item));
      if (row) { event.preventDefault(); run(row.c); }
    }
  });
  window.addEventListener('keydown', event => {
    if (link && event.key === 'Escape') { event.preventDefault(); endLink(); return; }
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
      const previous = preserve ? selected : null, line = preserve ? picked : null;
      if (!preserve || isRefreshed) hidden = new Set();
      if (!current || current.popup !== message.popup) can = {};
      isRefreshed = false; over = undefined; closeMenus(); endLink();
      current = message; picked = message.diagram.edges.some(edge => edge.id === line) ? line : null;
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
    } else if (current && message?.token === current.token && message.type === 'menu') {
      can = message.can;
      viewport.dataset.menu = 'ready';
    } else if (message?.token === current?.token && message.type === 'layout') {
      layout = structuredClone(message.layout);
      draw(); status.textContent = 'Layout imported';
    } else if (current && message?.token === current.token && (message.type === 'status' || message.type === 'error')) {
      status.textContent = message.text;
      notice.hidden = message.type !== 'error';
      if (!notice.hidden) notice.textContent = message.text;
    }
    else if (message?.type === 'stale') {
      current = undefined; over = undefined; closeMenus(); endLink(); showEnds();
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
.rows{position:fixed;z-index:6;min-width:190px;max-width:100vw;max-height:100vh;overflow:auto;padding:4px;border:1px solid var(--vscode-menu-border,var(--vscode-widget-border,#43454a));border-radius:6px;outline:none;background:var(--vscode-menu-background,#2b2d30);color:var(--vscode-menu-foreground,#dfe1e5);box-shadow:0 4px 14px rgba(0,0,0,.35)}
.rows button{display:flex;align-items:center;gap:8px;width:100%;height:24px;padding:0 8px 0 4px;border:0;border-radius:4px;color:inherit;background:transparent;font:inherit;text-align:left;white-space:nowrap}
.rows .mark{width:14px;text-align:center}.rows .label{flex:1}.rows .key{padding-left:18px;color:var(--vscode-descriptionForeground,#868a91)}.rows .more{width:8px;text-align:right}
.rows [aria-disabled=true]{opacity:.45}.rows button:focus,.rows button[aria-expanded=true]{outline:none;background:var(--vscode-menu-selectionBackground,#2e436e)}
.rows .line{height:1px;margin:4px 6px;background:var(--vscode-menu-separatorBackground,var(--vscode-widget-border,#43454a))}
.end{position:absolute;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border:1.5px solid var(--vscode-focusBorder,#3574f0);border-radius:50%;background:var(--vscode-editor-background,#1e1f22);pointer-events:none}
#aim{position:absolute;border:1.5px solid var(--vscode-focusBorder,#3574f0);border-radius:3px;pointer-events:none}.end[hidden],#aim[hidden],#link[hidden]{display:none}
#link{position:absolute;left:0;top:0;pointer-events:none}#link line{stroke:var(--vscode-focusBorder,#3574f0);stroke-width:2}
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
<div id="viewport" tabindex="0" aria-label="Diagram canvas"><canvas id="diagram" aria-hidden="true"></canvas><i id="end-left" class="end" hidden></i><i id="end-right" class="end" hidden></i><i id="aim" hidden></i><svg id="link" aria-hidden="true" hidden><line/></svg><p id="notice" hidden></p><p id="last-known" hidden></p></div>
<p id="status" class="visually-hidden" role="status" aria-live="polite"></p>
<script nonce="${nonce}">const card = ${JSON.stringify(card)}, maxPosition = ${maxPosition};
const nodeSize = ${nodeSize.toString()};
const edgeRoute = ${edgeRoute.toString()};
const labelPlace = ${labelPlace.toString()};
const menus = ${JSON.stringify(Object.fromEntries(['canvas', 'line', 'table', 'view'].map(at => [at, diagramMenu(at)])))};
(${diagramClient.toString()})({ card, maxPosition, nodeSize, edgeRoute, labelPlace, menus });</script></html>`;
}

module.exports = { diagramHtml };
