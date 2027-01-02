'use strict';

// The rows of the TODO tool window's tree, as IntelliJ IDEA and DataGrip lay it out (orig-idea/todo-toolwindow-0281.png,
// todo-current-file-0282.png): Project and Scope Based start with a row that counts the items and files and holds the rest;
// Current File starts with the open file. A file row holds its items, each its line number and the trimmed source line.
// Group By (todo-view-options-0282.png) has two checks of its own: Modules puts each project root above its files, and Packages
// (checked at first) puts each file under the folders between its root and itself. Flatten View, which needs Packages, shows
// those folders as one row each. Without folders a file is named by its whole path.

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function summaryLabel(items, files) {
  return `Found ${plural(items, 'TODO item')} in ${plural(files, 'file')}`;
}

// files: [{ id, name, path, state, root: { id, label }, folders: string[], items: [{ index, line, source, column, length }] }], where state is
// what Git tells of the file. Returns every row in order with its depth and whether its parent rows are unfolded; collapsed has the ids of
// folded rows.
function todoTreeRows(files, { tab = 'project', modules = false, packages = true, flatten = false, collapsed = new Set(), summary } = {}) {
  const rows = [];
  const add = (row, parentShown) => { rows.push({ ...row, shown: parentShown }); return parentShown && !collapsed.has(row.id); };
  const fileRows = (file, depth, shown) => {
    const open = add({ id: `file:${file.id}`, kind: 'file', depth, label: tab === 'current' || packages ? file.name : file.path ?? file.name, ...file.state ? { state: file.state } : {}, detail: plural(file.items.length, 'item'),
      leaf: file.items.length === 0, expanded: !collapsed.has(`file:${file.id}`), file: file.id }, shown);
    for (const item of file.items) {
      const trimmed = item.source.trimStart(), lead = item.source.length - trimmed.length;
      add({ id: `item:${item.index}`, kind: 'item', depth: depth + 1, line: item.line, label: trimmed.trimEnd(),
        start: Math.max(0, item.column - 1 - lead), length: item.length, ...item.style && { style: item.style }, leaf: true, item: item.index, file: file.id }, open);
    }
  };
  if (tab === 'current') {
    for (const file of files) fileRows(file, 1, true);
    return rows;
  }
  const count = files.reduce((sum, file) => sum + file.items.length, 0);
  const counted = files.filter(file => file.items.length).length;
  const top = add({ id: 'summary', kind: 'summary', depth: 1, label: summary ?? summaryLabel(count, counted),
    leaf: files.length === 0, expanded: !collapsed.has('summary') }, true);
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);
  const place = (group, depth, shown, prefix) => {
    if (packages && flatten) {
      const folders = new Map();
      for (const file of group) {
        const key = file.folders.join('/');
        if (!folders.has(key)) folders.set(key, []);
        folders.get(key).push(file);
      }
      for (const key of [...folders.keys()].filter(Boolean).sort(byName)) {
        const id = `folder:${prefix}:${key}`;
        const open = add({ id, kind: 'folder', depth, label: key, leaf: false, expanded: !collapsed.has(id) }, shown);
        for (const file of folders.get(key).sort((a, b) => byName(a.name, b.name))) fileRows(file, depth + 1, open);
      }
      for (const file of (folders.get('') || []).sort((a, b) => byName(a.name, b.name))) fileRows(file, depth, shown);
      return;
    }
    if (packages) {
      const nest = (list, level, depthNow, shownNow, path) => {
        const below = new Map(), here = [];
        for (const file of list) {
          if (file.folders.length > level) {
            const name = file.folders[level];
            if (!below.has(name)) below.set(name, []);
            below.get(name).push(file);
          } else here.push(file);
        }
        for (const name of [...below.keys()].sort(byName)) {
          const next = [...path, name], id = `folder:${prefix}:${next.join('/')}`;
          const open = add({ id, kind: 'folder', depth: depthNow, label: name, leaf: false, expanded: !collapsed.has(id) }, shownNow);
          nest(below.get(name), level + 1, depthNow + 1, open, next);
        }
        for (const file of here.sort((a, b) => byName(a.name, b.name))) fileRows(file, depthNow, shownNow);
      };
      nest(group, 0, depth, shown, []);
      return;
    }
    for (const file of [...group].sort((a, b) => byName(a.folders.concat(a.name).join('/'), b.folders.concat(b.name).join('/')))) {
      fileRows(file, depth, shown);
    }
  };
  if (modules) {
    const roots = new Map();
    for (const file of files) {
      if (!roots.has(file.root.id)) roots.set(file.root.id, { root: file.root, files: [] });
      roots.get(file.root.id).files.push(file);
    }
    for (const { root, files: group } of [...roots.values()].sort((a, b) => byName(a.root.label, b.root.label))) {
      const id = `root:${root.id}`;
      const open = add({ id, kind: 'root', depth: 2, label: root.label, leaf: false, expanded: !collapsed.has(id) }, top);
      place(group, 3, open, root.id);
    }
  } else place(files, 2, top, '');
  return rows;
}

module.exports = { summaryLabel, todoTreeRows };
