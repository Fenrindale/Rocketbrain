'use strict';

// The Actuator tab of a Spring Boot program: which program the connected management address belongs to, and what its buttons do.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { CHANGED, SERVICE, registerSpringServices } = require('../src/java/spring-services-vscode');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');

function fixture(t) {
  const calls = [], commands = new Map(), state = { pid: 4312, mode: 'intellij', snapshot: { state: 'disconnected', baseUrl: null } };
  let factory, changed, ended;
  const vscode = { workspace: { isTrusted: true },
    commands: { async executeCommand(...args) { calls.push(args); }, registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; } },
    debug: { registerDebugAdapterTrackerFactory(_type, value) { factory ??= value; return { dispose() {} }; }, onDidTerminateDebugSession(listener) { ended = listener; return { dispose() {} }; } } };
  const service = registerSpringServices(vscode, { getMode: () => state.mode, resolveActuatorPid: async () => state.pid,
    springRuntime: { snapshot: () => state.snapshot, onDidChange(listener) { changed = listener; return { dispose() {} }; } } });
  t.after(() => service.dispose());
  return { state, calls, ask: request => commands.get(SERVICE)(request), end: id => ended({ id }),
    async start(id, pid, spring = true) {
      const tracker = factory.createDebugAdapterTracker({ id, configuration: { __rocketbrainSpringBootLaunch: spring } });
      tracker?.onDidSendMessage({ type: 'event', event: 'process', body: { systemProcessId: pid } }); await tick(); return tracker;
    },
    async told(ahead, more = {}) {
      state.snapshot = { state: 'connected', baseUrl: 'http://127.0.0.1:9090/actuator', fetchedAt: new Date(Date.now() + ahead).toISOString(), counts: { beans: 1, mappings: 1, propertyKeys: 1 },
        contexts: [{ id: 'app', beans: [{ name: 'service', type: 'demo.Service' }] }], mappings: [{ methods: ['GET'], paths: ['/ready'], handlerMethod: 'ready' }], environment: { sources: [{ name: 'system', keys: ['APP_MODE'] }] }, ...more };
      changed(state.snapshot); await tick(); await tick();
    } };
}

test('the connected address is shown at the program whose process listens there, and at no other', async t => {
  const host = fixture(t);
  assert.deepEqual(await host.ask({ session: 'one' }), { linked: false, pid: null });
  await host.start('one', 4312); await host.start('two', 500); await host.start('plain', 4312, false);
  assert.deepEqual(await host.ask({ session: 'one' }), { linked: false, pid: 4312 });
  await host.told(-60000);
  assert.equal((await host.ask({ session: 'one' })).linked, false, 'what was read before the program started is of another one');
  await host.told(1000);
  const one = await host.ask({ session: 'one' });
  assert.deepEqual([one.linked, one.pid, one.counts.beans, one.beans, one.mappings], [true, 4312, 1, ['service · demo.Service'], ['GET /ready · ready']]);
  assert.deepEqual([(await host.ask({ session: 'two' })).linked, (await host.ask({ session: 'plain' })).pid], [false, null]);
  assert.deepEqual(host.calls.at(-1), [CHANGED, 'one'], 'the workbench hears which tab changed');
  host.state.pid = 9000; await host.told(2000);
  assert.equal((await host.ask({ session: 'one' })).linked, false);
  host.state.pid = 4312; await host.told(3000); host.state.mode = 'datagrip'; await host.told(4000);
  assert.equal((await host.ask({ session: 'one' })).linked, false, 'the Database mode has no Java programs');
});

test('Connect belongs to a running program, Refresh and Health to the connected one, and the end of the program takes all away', async t => {
  const host = fixture(t), used = () => host.calls.map(call => call[0]).filter(id => id.startsWith('rocketbrain.spring.'));
  await host.ask({ session: 'one', action: 'connect' }); await host.start('one', 4312);
  await host.ask({ session: 'one', action: 'refresh' }); assert.deepEqual(used(), []);
  await host.ask({ session: 'one', action: 'connect' }); await host.told(1000);
  await host.ask({ session: 'one', action: 'refresh' }); await host.ask({ session: 'one', action: 'health' });
  assert.deepEqual(used(), ['rocketbrain.spring.connectRuntime', 'rocketbrain.spring.refreshRuntime', 'rocketbrain.spring.runtimeHealth']);
  host.end('one'); await tick();
  assert.deepEqual(await host.ask({ session: 'one' }), { linked: false, pid: null });
});

test('the desktop app has a Services view of its own that the workbench fills, and the plain extension has none', () => {
  const manifest = require('../package.json'), desktop = applyDesktopExtensionProfile(structuredClone(manifest)), id = 'rocketbrain-java-services';
  assert.equal(manifest.contributes.views[id], undefined);
  assert.ok(desktop.contributes.viewsContainers.panel.some(item => item.id === id));
  assert.deepEqual(desktop.contributes.views[id], [{ id: 'rocketbrain.java.servicesTool', name: 'Services', when: 'rocketbrain.workspaceMode == intellij' }]);
});
