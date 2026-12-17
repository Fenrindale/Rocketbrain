'use strict';

const { PROCESS_TYPE } = require('./run-process');
const { springMarker } = require('./spring-launch');
const { localActuatorPid, springServiceSummary, validPid } = require('./spring-services');

const SERVICE = 'rocketbrain.java.springService', CHANGED = 'rocketbrain.desktop.debug.actuator';

// What the Actuator tab of a Spring Boot program shows. The management address that was connected belongs to the program
// whose process listens there: it is asked only for that one, and only while it runs.
function registerSpringServices(vscode, { springRuntime, getMode = () => 'intellij', resolveActuatorPid = localActuatorPid } = {}) {
  const records = new Map();
  let link, epoch = 0, disposed = false;
  const tell = id => { if (!disposed) void Promise.resolve(vscode.commands.executeCommand(CHANGED, id)).catch(() => {}); };
  const connected = snapshot => snapshot && ['connected', 'partial'].includes(snapshot.state) && snapshot.baseUrl;

  async function relink(snapshot = springRuntime?.snapshot?.()) {
    const turn = ++epoch, before = link?.id;
    link = undefined;
    const found = await owner(snapshot);
    if (disposed || turn !== epoch) return;
    if (found) link = found;
    for (const id of new Set([before, found?.id])) if (id) tell(id);
  }
  async function owner(snapshot) {
    if (!connected(snapshot) || getMode() !== 'intellij' || !vscode.workspace.isTrusted || ![...records.values()].some(record => record.pid)) return undefined;
    const pid = await Promise.resolve(resolveActuatorPid(snapshot.baseUrl)).catch(() => undefined), now = springRuntime.snapshot();
    if (!validPid(pid) || !connected(now) || now.baseUrl !== snapshot.baseUrl || now.fetchedAt !== snapshot.fetchedAt) return undefined;
    // What was read before the process began belongs to an earlier one of the same number.
    const read = Date.parse(now.fetchedAt), [id, more] = [...records].filter(([, record]) => record.pid === pid && read >= record.since).map(([key]) => key);
    return id && !more ? { id, summary: springServiceSummary(now, pid) } : undefined;
  }

  const end = id => { if (records.delete(id) && link?.id === id) { epoch++; link = undefined; tell(id); } };
  function track(session) {
    if (session.configuration?.[springMarker] !== true || typeof session.configuration.debugServer === 'number') return undefined;
    const record = { pid: null, since: 0 };
    records.set(session.id, record);
    return {
      onDidSendMessage(message) {
        if (message.type !== 'event') return;
        if (message.event === 'process' && validPid(message.body?.systemProcessId)) {
          Object.assign(record, { pid: message.body.systemProcessId, since: Date.now() });
          tell(session.id); void relink();
        } else if (['exited', 'terminated'].includes(message.event)) end(session.id);
      },
      onError() { end(session.id); }, onExit() { end(session.id); }
    };
  }
  async function service({ session, action = 'state' } = {}) {
    const record = records.get(session), linked = link?.id === session;
    if (action === 'connect' && record) await vscode.commands.executeCommand('rocketbrain.spring.connectRuntime');
    else if (linked && action === 'refresh') await vscode.commands.executeCommand('rocketbrain.spring.refreshRuntime');
    else if (linked && action === 'health') await vscode.commands.executeCommand('rocketbrain.spring.runtimeHealth');
    return link?.id === session ? { linked: true, ...link.summary } : { linked: false, pid: records.get(session)?.pid ?? null };
  }

  const subscriptions = [...['rocketbrain-java', PROCESS_TYPE].map(type => vscode.debug.registerDebugAdapterTrackerFactory(type, { createDebugAdapterTracker: track })),
    vscode.debug.onDidTerminateDebugSession(session => end(session.id)), vscode.commands.registerCommand(SERVICE, service),
    ...springRuntime?.onDidChange ? [springRuntime.onDidChange(snapshot => { void relink(snapshot); })] : []];
  return { service, dispose() { disposed = true; for (const item of subscriptions) item.dispose(); records.clear(); } };
}

module.exports = { CHANGED, SERVICE, registerSpringServices };
