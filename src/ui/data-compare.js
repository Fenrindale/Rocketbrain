'use strict';

// The tab of Compare Data: two grids side by side with a band between them that joins what differs. The extension compares them
// (src/db/data-compare.js); this draws only the rows in view.
(() => {
  const vscode = acquireVsCodeApi(), $ = id => document.getElementById(id), ROW = 27, sides = [$('left'), $('right')];
  let data, told, at = -1, chosen, lead = 0, held = 0, turn = 0;
  const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const kindOf = ({ from, to, left, right }) => from === to ? 'inserted' : left === right ? 'deleted' : 'modified';
  const shown = value => value === null || value === undefined ? '<null>' : typeof value === 'object' ? typeof value.hex === 'string' ? `0x${value.hex}` : JSON.stringify(value) : String(value).replace(/\r\n?|\n/gu, '↵');
  const places = side => side ? ['left', 'right'] : ['from', 'to'];
  /** The block a row of a side stands in. */
  const blockOf = (side, row) => { const [from, to] = places(side); return told.blocks.find(block => row >= block[from] && row < block[to]); };

  function widths({ columns, rows }) {
    const pen = document.createElement('canvas').getContext('2d'), style = getComputedStyle(sides[0]); pen.font = `${style.fontSize} ${style.fontFamily}`;
    return columns.map((name, column) => { let most = pen.measureText(name).width + 12; for (const row of rows.slice(0, 200)) most = Math.max(most, pen.measureText(shown(row[column]).slice(0, 60)).width); return Math.round(Math.min(360, Math.max(60, most + 14))); });
  }
  function build() {
    for (const [side, node] of sides.entries()) {
      const { columns, rows } = data[side], grid = make('div', 'grid'), head = make('div', 'row head'), size = data[side].widths = widths(data[side]), number = make('div', 'number');
      head.setAttribute('role', 'row'); head.style.position = 'sticky';
      const cells = columns.map((name, column) => { const cell = make('div', 'cell', name); cell.style.width = `${size[column]}px`; cell.setAttribute('role', 'columnheader'); cell.title = name; return cell; });
      head.append(...side ? [number, ...cells] : [...cells, number]);
      const body = make('div'); body.style.height = `${rows.length * ROW}px`; body.style.position = 'relative';
      grid.style.width = `max(100%, ${size.reduce((sum, width) => sum + width, 44)}px)`;
      node.setAttribute('role', 'grid'); node.setAttribute('aria-label', data[side].name); node.setAttribute('aria-rowcount', rows.length); node.tabIndex = 0;
      grid.append(head, body); node.replaceChildren(grid); data[side].body = body; data[side].head = head;
    }
    $('name-left').textContent = data[0].name; $('name-right').textContent = data[1].name;
  }
  function draw() {
    const changed = [new Map(told.cells.map(([x, , pairs]) => [x, new Set(pairs.map(pair => told.pairs[pair][0]))])), new Map(told.cells.map(([, y, pairs]) => [y, new Set(pairs.map(pair => told.pairs[pair][1]))]))];
    for (const [side, node] of sides.entries()) {
      const { columns, rows, right, widths: size, body, head } = data[side], extra = new Set(told.extra[side ? 'right' : 'left']), first = Math.max(0, Math.floor(node.scrollTop / ROW) - 5), last = Math.min(rows.length, Math.ceil((node.scrollTop + node.clientHeight) / ROW) + 5), drawn = [];
      for (const [column, cell] of [...head.children].filter(cell => cell.classList.contains('cell')).entries()) cell.classList.toggle('extra', extra.has(column));
      for (let row = first; row < last; row++) {
        const block = blockOf(side, row), differs = changed[side].get(row), line = make('div', `row ${block ? kindOf(block) : differs ? 'same' : ''}`), number = make('div', 'number', row + 1);
        line.style.top = `${row * ROW}px`; line.style.minWidth = '100%'; line.setAttribute('role', 'row'); line.setAttribute('aria-rowindex', row + 1); line.dataset.row = row;
        const cells = columns.map((_name, column) => {
          const value = rows[row][column], cell = make('div', ['cell', right[column] && 'right', value === null && 'none', extra.has(column) && 'extra', differs?.has(column) && 'changed', chosen?.side === side && chosen.row === row && chosen.column === column && 'chosen'].filter(Boolean).join(' '), shown(value).slice(0, 500));
          cell.style.width = `${size[column]}px`; cell.setAttribute('role', 'gridcell'); cell.dataset.column = column; return cell;
        });
        line.append(...side ? [number, ...cells] : [...cells, number]); drawn.push(line);
      }
      // Where the other side has rows that this one lacks.
      const [from, to] = places(side);
      for (const block of told.blocks) if (block[from] === block[to]) { const rule = make('div', `rule ${kindOf(block)}`); rule.style.top = `${Math.max(0, block[from] * ROW - 1)}px`; drawn.push(rule); }
      body.replaceChildren(...drawn);
    }
    band();
  }
  function band() {
    const svg = $('band').firstElementChild, top = node => node.scrollTop, y = (side, row) => row * ROW + ROW - top(sides[side]), parts = [];
    const shape = (a, b, c, d, kind) => {
      if (Math.max(b, d) < ROW || Math.min(a, c) > svg.clientHeight) return;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('class', kind);
      path.setAttribute('d', `M0 ${a} C12 ${a} 12 ${c} 24 ${c} L24 ${Math.max(d, c + 1)} C12 ${Math.max(d, c + 1)} 12 ${Math.max(b, a + 1)} 0 ${Math.max(b, a + 1)} Z`); parts.push(path);
    };
    for (const block of told.blocks) shape(y(0, block.from), y(0, block.to), y(1, block.left), y(1, block.right), kindOf(block));
    for (const [left, right] of told.cells) shape(y(0, left), y(0, left + 1), y(1, right), y(1, right + 1), 'same');
    svg.replaceChildren(...parts);
  }
  /** The row of the other side that belongs to a place of this one. */
  function across(side, row) {
    const [from, to] = places(side), [otherFrom, otherTo] = places(1 - side); let shift = 0;
    for (const block of told.blocks) {
      if (row < block[from]) break;
      if (row < block[to]) return block[otherFrom] + (row - block[from]) / (block[to] - block[from]) * (block[otherTo] - block[otherFrom]);
      shift = block[otherTo] - block[to];
    }
    return row + shift;
  }
  function scrolled(side) {
    // The side that follows tells of its own move too.
    if (lead !== side && performance.now() < held) { draw(); return; }
    lead = side; held = performance.now() + 120;
    const node = sides[side], other = sides[1 - side], middle = node.clientHeight / 3, row = (node.scrollTop + middle) / ROW;
    other.scrollTop = node.scrollTop === 0 ? 0 : across(side, row) * ROW - middle; other.scrollLeft = node.scrollLeft;
    draw();
  }
  function choose(side, row, column) {
    const { columns, rows } = data[side]; if (!rows.length || !columns.length) return;
    chosen = { side, row: Math.min(rows.length - 1, Math.max(0, row)), column: Math.min(columns.length - 1, Math.max(0, column)) };
    const node = sides[side], top = chosen.row * ROW, start = data[side].widths.slice(0, chosen.column).reduce((sum, width) => sum + width, 0), gutter = 44;
    if (top < node.scrollTop) node.scrollTop = top; else if (top + 2 * ROW > node.scrollTop + node.clientHeight) node.scrollTop = top + 2 * ROW - node.clientHeight;
    if (start < node.scrollLeft) node.scrollLeft = start; else if (start + data[side].widths[chosen.column] + gutter > node.scrollLeft + node.clientWidth) node.scrollLeft = start + data[side].widths[chosen.column] + gutter - node.clientWidth;
    const here = told.blocks.findIndex(block => { const [from, to] = places(side); return chosen.row >= block[from] && chosen.row < block[to]; }); if (here >= 0) at = here;
    draw(); tools();
  }
  const tools = () => { $('previous').disabled = !told?.blocks.length || at <= 0; $('next').disabled = !told?.blocks.length || at >= told.blocks.length - 1; };
  function step(by) {
    const block = told?.blocks[at + by]; if (!block) return;
    at += by;
    // The grid that was used last shows the change; a side without rows of it has nothing to choose.
    const side = [lead, 1 - lead].find(one => { const [from, to] = places(one); return block[to] > block[from]; }), kept = at;
    sides[side].focus({ preventScroll: true }); lead = side; held = 0; choose(side, block[places(side)[0]], 0); at = kept; scrolled(side); tools();
  }
  function ask() { const tolerance = Math.min(999, Math.max(0, Math.trunc(Number($('tolerance').value) || 0))); vscode.postMessage({ type: 'compare', turn: ++turn, detect: $('detect').checked, tolerance }); }

  for (const [side, node] of sides.entries()) {
    node.addEventListener('scroll', () => { if (told) scrolled(side); }, { passive: true });
    node.addEventListener('mousedown', event => { const cell = event.target.closest('[data-column]'); if (!cell) return; lead = side; held = 0; choose(side, Number(cell.parentElement.dataset.row), Number(cell.dataset.column)); });
    node.addEventListener('keydown', event => {
      if (event.altKey || event.shiftKey || event.ctrlKey && !['Home', 'End'].includes(event.key)) return;
      const { row, column } = chosen?.side === side ? chosen : { row: 0, column: 0 }, page = Math.max(1, Math.floor(node.clientHeight / ROW) - 2), ends = [0, data[side].rows.length - 1, data[side].columns.length - 1];
      const next = { ArrowUp: [row - 1, column], ArrowDown: [row + 1, column], ArrowLeft: [row, column - 1], ArrowRight: [row, column + 1], PageUp: [row - page, column], PageDown: [row + page, column],
        Home: event.ctrlKey ? [0, column] : [row, 0], End: event.ctrlKey ? [ends[1], column] : [row, ends[2]] }[event.key];
      if (next) { event.preventDefault(); lead = side; held = 0; choose(side, ...chosen?.side === side ? next : [0, 0]); }
    });
  }
  document.addEventListener('copy', event => {
    if (!chosen || event.target instanceof HTMLInputElement) return;
    const value = data[chosen.side].rows[chosen.row][chosen.column];
    event.clipboardData.setData('text/plain', value === null ? '' : typeof value === 'object' ? shown(value) : String(value)); event.preventDefault();
  });
  $('previous').onclick = () => step(-1); $('next').onclick = () => step(1); $('detect').onchange = ask; $('tolerance').onchange = ask; $('tolerance').oninput = ask;
  document.addEventListener('keydown', event => { if (event.key === 'F7' && !event.ctrlKey && !event.altKey) { event.preventDefault(); step(event.shiftKey ? -1 : 1); } });
  const closeMenu = focus => { if ($('menu').hidden) return; $('menu').hidden = true; if (focus) $('settings').focus(); };
  $('settings').onclick = event => { event.stopPropagation(); if (!$('menu').hidden) { closeMenu(); return; } const { left, bottom } = $('settings').getBoundingClientRect(); Object.assign($('menu').style, { left: `${left}px`, top: `${bottom + 4}px` }); $('menu').hidden = false; $('separate').focus(); };
  $('separate').onclick = () => { closeMenu(); vscode.postMessage({ type: 'separate' }); };
  document.addEventListener('mousedown', event => { if (!$('menu').contains(event.target) && !$('settings').contains(event.target)) closeMenu(); });
  $('menu').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeMenu(true); } });
  // A press or a key beside this page is not told to it. The focus is somewhere else by then and stays there.
  window.addEventListener('blur', () => closeMenu());
  window.addEventListener('blur', () => closeMenu()); window.addEventListener('resize', () => { if (told) draw(); });
  window.addEventListener('message', ({ data: message }) => {
    if (message?.type === 'grids') { data = message.sides; told = message.told; chosen = undefined; at = -1; turn++; $('detect').checked = message.detect; $('tolerance').value = message.tolerance; $('sides').hidden = $('names').hidden = false; $('status').hidden = true; build(); for (const node of sides) node.scrollTop = node.scrollLeft = 0; draw(); tools(); sides[0].focus({ preventScroll: true }); }
    else if (message?.type === 'told' && message.turn === turn) { told = message.told; at = Math.min(at, told.blocks.length - 1); if (chosen) at = told.blocks.findIndex(block => { const [from, to] = places(chosen.side); return chosen.row >= block[from] && chosen.row < block[to]; }); draw(); tools(); }
  });
  vscode.postMessage({ type: 'ready' });
})();
