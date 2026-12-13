'use strict';

function runToolsClient() {
  const host = acquireVsCodeApi();
  const sessions = document.getElementById('sessions');
  const configurations = document.getElementById('configurations');
  const tasks = document.getElementById('background-tasks');
  const output = document.getElementById('session-output');
  const status = document.getElementById('run-status');
  const stop = document.getElementById('stop-session');
  const rerun = document.getElementById('rerun-session');
  const run = document.getElementById('run-configuration');
  const debug = document.getElementById('debug-configuration');
  const spring = document.getElementById('spring-service');
  const springStatus = document.getElementById('spring-status');
  const springDetails = document.getElementById('spring-details');
  let state;
  let selected;
  let springCategory = 'Beans';

  function showSpring(active) {
    if (!spring) return;
    spring.hidden = !active?.spring;
    springDetails.hidden = !active?.spring?.linked;
    if (!active?.spring) return;
    const observed = active.spring;
    springStatus.textContent = observed.linked
      ? `Actuator belongs to PID ${observed.pid} · ${observed.state} · ${observed.baseUrl}`
      : observed.pid ? `PID ${observed.pid} · Actuator is not linked to this Java process.`
        : 'Waiting for the Java process ID before linking Actuator.';
    spring.querySelector('#spring-connect').disabled = !active.canStop;
    spring.querySelector('#spring-refresh').disabled = !observed.linked;
    spring.querySelector('#spring-beans').disabled = !observed.linked;
    spring.querySelector('#spring-health').disabled = !observed.linked;
    for (const button of spring.querySelectorAll('[data-spring-category]')) {
      button.disabled = !observed.linked;
      button.setAttribute('aria-pressed', String(button.dataset.springCategory === springCategory));
    }
    if (!observed.linked) return;
    const rows = springCategory === 'Beans' ? observed.beans :
      springCategory === 'Mappings' ? observed.mappings :
      springCategory === 'Environment' ? observed.environment : [];
    const total = springCategory === 'Beans' ? observed.counts.beans :
      springCategory === 'Mappings' ? observed.counts.mappings :
      springCategory === 'Environment' ? observed.counts.propertyKeys : 0;
    springDetails.querySelector('h2').textContent = `${springCategory} · ${total}`;
    const list = springDetails.querySelector('ul');
    list.replaceChildren(...rows.map(value => {
      const item = document.createElement('li');
      item.textContent = value;
      return item;
    }));
    if (!rows.length) {
      const item = document.createElement('li');
      item.textContent = springCategory === 'Health' ? 'Open Health to inspect the current endpoint.' :
        'No values were exposed by this Actuator endpoint.';
      list.append(item);
    }
  }

  function list(select, rows, text, preferred) {
    const before = select.value;
    select.replaceChildren(...rows.map(row => new Option(text(row), row.id)));
    select.value = rows.some(row => row.id === preferred) ? preferred :
      rows.some(row => row.id === before) ? before : rows[0]?.id ?? '';
  }
  function selectSession() {
    const active = state?.sessions.find(session => session.id === sessions.value);
    status.textContent = active ? active.label + ' · ' + active.state : 'No Java session selected';
    const follow = selected !== active?.id || output.scrollHeight - output.scrollTop - output.clientHeight < 3;
    selected = active?.id;
    output.textContent = active?.output || '';
    if (follow) output.scrollTop = output.scrollHeight;
    stop.disabled = !active?.canStop;
    rerun.disabled = !active?.canRerun;
    showSpring(active);
  }
  function selectConfiguration() { if (configurations) run.disabled = debug.disabled = !configurations.value; }
  sessions.addEventListener('change', selectSession);
  configurations?.addEventListener('change', selectConfiguration);
  stop.addEventListener('click', () => host.postMessage({ action: 'stop', id: sessions.value }));
  rerun.addEventListener('click', () => host.postMessage({ action: 'rerun', id: sessions.value }));
  run?.addEventListener('click', () => host.postMessage({ action: 'run', id: configurations.value }));
  debug?.addEventListener('click', () => host.postMessage({ action: 'debug', id: configurations.value }));
  document.getElementById('focus-console')?.addEventListener('click', () => output.focus());
  spring?.querySelector('#spring-connect').addEventListener('click', () => host.postMessage({ action: 'spring-connect', id: sessions.value }));
  spring?.querySelector('#spring-refresh').addEventListener('click', () => host.postMessage({ action: 'spring-refresh', id: sessions.value }));
  spring?.querySelector('#spring-health').addEventListener('click', () => host.postMessage({ action: 'spring-health', id: sessions.value }));
  spring?.querySelector('#spring-beans').addEventListener('click', () => host.postMessage({ action: 'spring-beans', id: sessions.value }));
  spring?.querySelectorAll('[data-spring-category]').forEach(button => button.addEventListener('click', () => {
    springCategory = button.dataset.springCategory;
    showSpring(state?.sessions.find(session => session.id === sessions.value));
  }));
  document.getElementById('refresh-services')?.addEventListener('click', () => host.postMessage({ action: 'ready' }));
  document.getElementById('add-configuration')?.addEventListener('click', () => host.postMessage({ action: 'configure' }));
  document.getElementById('stop-background')?.addEventListener('click', () => host.postMessage({ action: 'stop-background' }));
  window.addEventListener('message', event => {
    if (event.data?.type !== 'java-run-tools-state') return;
    const previous = state?.preferred;
    state = event.data;
    output.classList.toggle('soft-wrap', state.softWrap === true);
    list(sessions, state.sessions, row => row.label + ' · ' + row.state, previous === state.preferred ? undefined : state.preferred);
    if (configurations) {
      list(configurations, state.configurations, row => (row.springBoot ? 'Spring Boot · ' : '') + row.label + ' · ' + row.mainClass);
      tasks.replaceChildren(...state.tasks.map(row => {
        const item = document.createElement('li');
        item.textContent = row.label + ' · ' + row.state;
        return item;
      }));
      document.getElementById('stop-background').disabled = state.tasks.length === 0;
      selectConfiguration();
    }
    selectSession();
  });
  host.postMessage({ action: 'ready' });
}

function runToolsHtml(kind, nonce) {
  const services = kind === 'services';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{margin:0;padding:12px;font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-panel-background)}
main{display:grid;grid-template-columns:minmax(160px,30%) minmax(0,1fr);gap:16px}
section{min-width:0}h2{font-size:1em;margin:0 0 8px}label{display:block;margin:8px 0 5px}
select,button{font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-button-border,transparent);padding:4px 8px}
select{width:100%;background:var(--vscode-input-background);color:var(--vscode-input-foreground)}
button{margin:4px 6px 5px 0;cursor:pointer}button:disabled{opacity:.55;cursor:default}
pre{margin:4px 0;min-height:6em;max-height:42vh;overflow:auto;white-space:pre;padding:8px;background:var(--vscode-editor-background);font-family:var(--vscode-editor-font-family)}
pre.soft-wrap{white-space:pre-wrap;overflow-wrap:anywhere}
ul{padding-inline-start:20px}#run-status,#spring-status{color:var(--vscode-descriptionForeground)}
#spring-service{border-top:1px solid var(--vscode-panel-border);margin-top:10px;padding-top:10px}
#spring-service[hidden],#spring-details[hidden]{display:none}
@media(max-width:430px){main{grid-template-columns:1fr}}
</style></head><body><main data-run-tool="${kind}">
<section aria-label="${services ? 'Java Services' : 'Run sessions'}">
${services ? `<h2>Java Services</h2><button id="refresh-services">Refresh</button>
<label for="configurations">Saved run configurations</label><select id="configurations" size="4"></select>
<button id="run-configuration" disabled>Run</button><button id="debug-configuration" disabled>Debug</button>
<button id="add-configuration">Add Run Configuration</button>
<h2>Background tasks</h2><ul id="background-tasks" aria-label="Background tasks"></ul>
<button id="stop-background" disabled>Stop Background Processes</button>` : '<h2>Run sessions</h2>'}
<label for="sessions">${services ? 'Java sessions' : 'Applications'}</label><select id="sessions" size="5"></select>
<button id="stop-session" disabled>Stop session</button><button id="rerun-session" disabled>Rerun</button>
${services ? `<div id="spring-service" hidden><h2>Spring Boot</h2><div id="spring-status" role="status"></div>
<button id="spring-connect">Connect Actuator</button><button id="spring-refresh" disabled>Refresh Actuator</button>
<div role="group" aria-label="Spring service details"><button data-spring-category="Beans" disabled>Beans</button>
<button data-spring-category="Health" disabled>Health</button><button data-spring-category="Mappings" disabled>Mappings</button>
<button data-spring-category="Environment" disabled>Environment</button></div>
<button id="spring-beans" disabled>Open Bean Source</button><button id="spring-health" disabled>Open Health</button></div>` : ''}
</section><section aria-label="Application output"><h2>Output</h2><div id="run-status" role="status">No Java session selected</div>
<button id="focus-console">Console</button><pre id="session-output" aria-label="Application output" tabindex="0"></pre>
${services ? '<div id="spring-details" hidden><h2>Beans</h2><ul aria-label="Spring observations"></ul></div>' : ''}</section>
</main><script nonce="${nonce}">(${runToolsClient.toString()})();</script></body></html>`;
}

module.exports = { runToolsHtml };
