'use strict';
const fs = require('node:fs');
const path = require('node:path');
/** Edge sometimes stays after it was closed: its last thread waits inside Windows, where nothing can end it, and a test file waits for it
 *  for ever. After `patience` ms nothing waits any longer for the process that this launch started. */
function endingBrowsers(chromium, executablePath, patience = 8000) {
  const started = () => process._getActiveHandles().filter(handle => handle?.spawnfile === executablePath);
  let turn = Promise.resolve();
  return Object.create(chromium, { launch: { value: options => {
    // One start at a time, so that the new process is the one of this launch.
    const made = turn.then(async () => {
      const before = new Set(started()), browser = await chromium.launch(options), own = started().filter(handle => !before.has(handle)), close = browser.close.bind(browser);
      browser.close = async (...values) => {
        let timer; const late = new Promise(resolve => { timer = setTimeout(() => {
          for (const child of own) { child.kill('SIGKILL'); child.unref(); for (const pipe of child.stdio) pipe?.destroy(); }
          resolve();
        }, patience); });
        try { await Promise.race([close(...values), late]); } finally { clearTimeout(timer); }
      };
      return browser;
    });
    turn = made.catch(() => {}); return made;
  } } });
}
function browserRuntime() {
  for (const candidate of [process.env.ROCKETBRAIN_PLAYWRIGHT_PATH, 'playwright', process.env.USERPROFILE && path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean)) {
    try {
      const chromium = require(candidate).chromium;
      const executablePath = [process.env.ROCKETBRAIN_BROWSER_PATH, chromium.executablePath(), process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
        process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe')].find(value => value && fs.existsSync(value));
      if (executablePath) return { chromium: endingBrowsers(chromium, executablePath), executablePath };
    } catch { /* Try an available local test runtime. */ }
  }
  return { skip: 'A local Playwright/Chromium runtime is required for the browser integration test.' };
}
module.exports = { browserRuntime, endingBrowsers };
