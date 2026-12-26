'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { writeTestRun, readTestRun, fileName, timeIn } = require('./test-result-file');

// The last test runs of a project, each in a file of its own, so that Test History still has them after a restart.

const MOST = 10;

function createTestHistoryFiles(folder, { report = () => undefined } = {}) {
  let rows = [], work = Promise.resolve();
  const inOrder = task => { const now = work.then(task); work = now.catch(error => { report(error); }); return now; };
  const titleIn = async file => {
    const handle = await fs.promises.open(file), room = Buffer.alloc(4096);
    try { const { bytesRead } = await handle.read(room, 0, room.length, 0); const head = /<testrun\b[^>]*?\sname="([^"]*)"/u.exec(room.toString('utf8', 0, bytesRead)); return head?.[1].replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"').replace(/&amp;/gu, '&'); } finally { await handle.close(); }
  };
  const ready = inOrder(async () => {
    const found = await fs.promises.readdir(folder).catch(() => []), known = [];
    for (const name of found) { const when = timeIn(name); if (when === undefined) continue; const title = await titleIn(path.join(folder, name)).catch(() => undefined); if (title) known.push({ name, title, startedAt: when }); }
    rows = [...rows, ...known].sort((a, b) => b.startedAt - a.startedAt);
  });
  return {
    ready,
    /** The newest first: `{name, title, startedAt, run}`; `run` is the id of the run while its window is still there. */
    list: () => rows.slice(0, MOST),
    read: async name => { const row = rows.find(item => item.name === name); if (!row) throw Error('This test run is no longer kept.'); return readTestRun(await fs.promises.readFile(path.join(folder, name), 'utf8'), { when: row.startedAt }); },
    save: run => inOrder(async () => {
      await fs.promises.mkdir(folder, { recursive: true }); const first = fileName(run.title, new Date(run.startedAt)); let name = first;
      for (let at = 2; rows.some(item => item.name === name); at += 1) name = first.replace(/\.xml$/u, ` ${at}.xml`);
      await fs.promises.writeFile(path.join(folder, name), writeTestRun(run, { isKept: true })); rows = [{ name, title: run.title, startedAt: run.startedAt, run: run.id }, ...rows].sort((a, b) => b.startedAt - a.startedAt);
      for (const old of rows.splice(MOST)) await fs.promises.rm(path.join(folder, old.name), { force: true });
    }),
  };
}

module.exports = { createTestHistoryFiles, MOST };
