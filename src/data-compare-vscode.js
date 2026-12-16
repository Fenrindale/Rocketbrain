'use strict';

// Compare Data: the list of open grids and the editor tab that shows two of them side by side. One tab serves every comparison.

const { randomBytes } = require('node:crypto');
const { compareData } = require('./db/data-compare');

const icon = path => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
function page(csp, script, style, nonce) {
  const button = (id, label, path, more = '') => `<button id="${id}" type="button" title="${label}" aria-label="${label}"${more}>${icon(path)}</button>`;
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp} 'unsafe-inline'; script-src 'nonce-${nonce}'"><link rel="stylesheet" href="${style}"><title>Compare Data</title></head><body>
<div id="toolbar" role="toolbar" aria-label="Compare Data">${button('previous', 'Previous Difference (Shift+F7)', 'M8 13V3M4 7l4-4 4 4', ' disabled')}${button('next', 'Next Difference (F7)', 'M8 3v10M4 9l4 4 4-4', ' disabled')}<span class="line"></span>${button('source', 'Jump to Source', 'M3 13l1-3 7-7 2 2-7 7z', ' disabled')}<span class="line"></span>
<label><input id="detect" type="checkbox" checked>Detect column insertion</label><label>Tolerance: <input id="tolerance" type="number" min="0" max="999" step="1" value="0"></label>${button('settings', 'Settings', 'M8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M12.4 3.6l-1.3 1.3M4.9 11.1l-1.3 1.3', ' aria-haspopup="menu"')}</div>
<div id="names" hidden><span id="name-left"></span><span id="name-right"></span></div><p id="status">Comparing…</p>
<div id="sides" hidden><div id="left" class="side left"></div><div id="band" aria-hidden="true"><svg></svg></div><div id="right" class="side other"></div></div>
<div id="menu" role="menu" hidden><button id="separate" type="button" role="menuitem">Show Diff in Separate Window</button></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
}

/** `grids()` gives the open grids, the one in front first: [{ id, name, read() → { columns, rows, numeric: [column] } }]. */
function createDataCompare(vscode, { extensionUri, grids }) {
  let tab;
  const options = { detect: true, tolerance: 0 };
  function show(left, right) {
    const sides = [left, right].map(({ name, read }) => { const { columns, rows, numeric = [] } = read(); return { name, columns, rows, right: columns.map((_name, at) => numeric.includes(at)) }; }), title = `${left.name} vs ${right.name}`;
    if (!tab) {
      const root = vscode.Uri.joinPath(extensionUri, 'dist'), panel = vscode.window.createWebviewPanel('rocketbrain.dataCompare', title, { viewColumn: vscode.ViewColumn.Active, preserveFocus: false }, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [root] });
      const made = tab = { panel, ready: false };
      panel.iconPath = new vscode.ThemeIcon('diff');
      panel.onDidDispose(() => { if (tab === made) tab = undefined; });
      panel.webview.onDidReceiveMessage(async message => {
        if (message?.type === 'ready') { made.ready = true; made.post(); } else if (message?.type === 'separate') await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
        else if (message?.type === 'compare') {
          Object.assign(options, { detect: message.detect === true, tolerance: Number.isSafeInteger(message.tolerance) && message.tolerance > 0 ? message.tolerance : 0 });
          await panel.webview.postMessage({ type: 'told', turn: message.turn, told: compareData(...made.sides, options) });
        }
      });
      const uri = name => panel.webview.asWebviewUri(vscode.Uri.joinPath(root, name));
      made.post = () => panel.webview.postMessage({ type: 'grids', sides: made.sides, told: compareData(...made.sides, options), ...options });
      panel.webview.html = page(panel.webview.cspSource, uri('data-compare.js'), uri('data-compare.css'), randomBytes(18).toString('base64'));
    }
    tab.sides = sides; tab.panel.title = title;
    if (tab.ready) { tab.panel.reveal(undefined, false); void tab.post(); }
    return tab.panel;
  }
  /** Asks which grid the given one is compared with. The first row of the list is the grid itself, as in DataGrip. */
  async function compare(id) {
    const open = grids(id), own = open.find(grid => grid.id === id) ?? open[0];
    const items = open.length > 1 ? [own, ...open.filter(grid => grid !== own)].map(grid => ({ label: `${grid === own ? '*' : ''}${grid.name}`, grid })) : [];
    const chosen = await vscode.window.showQuickPick(items, { title: 'Data Grids', placeHolder: items.length ? undefined : 'Nothing here' });
    return chosen && own && show(own, chosen.grid);
  }
  return { compare, show, dispose: () => tab?.panel.dispose() };
}

module.exports = { createDataCompare };
