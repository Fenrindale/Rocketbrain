'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');
const {BreakpointReservations} = require('./debug-breakpoint-reservations');

const TEMPORARY_BREAKPOINT_REQUEST = 'rocketbrain/toggleTemporaryLineBreakpoint';
const REMOVE_TEMPORARY_REQUEST = 'rocketbrain/removeTemporaryLineBreakpoint';
const INSTALL_RESERVATIONS = Symbol('installReservedTemporaryBreakpoints');
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

function sourceKey(source) {
  if (!source || typeof source.path !== 'string' || source.sourceReference) return undefined;
  try {
    const local = source.path.startsWith('file:') ? fileURLToPath(source.path) : source.path;
    if (!path.isAbsolute(local) || !/\.java$/i.test(local)) return undefined;
    const normalized = path.normalize(local);
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  } catch { return undefined; }
}

function linesFor(arguments_) {
  if (Array.isArray(arguments_.breakpoints)) return arguments_.breakpoints;
  return Array.isArray(arguments_.lines) ? arguments_.lines.map(line => ({ line })) : [];
}

function createTemporaryBreakpointTools(vscode, { sessions, ensureTrusted, output, workspaceState, getProjects = () => [] }) {
  const visual = vscode.window.createTextEditorDecorationType({
    after: { contentText: 'One-shot breakpoint', margin: '0 0 0 1em', color: new vscode.ThemeColor('debugIcon.breakpointForeground') }
  });
  let disposed = false;
  const reservations = new BreakpointReservations(workspaceState,refresh);
  const active = () => {
    const session = vscode.debug.activeDebugSession;
    return session?.type === 'rocketbrain-java' && !session.configuration?.noDebug ? sessions.get(session.id) : undefined;
  };
  function refresh() {
    if (disposed) return;
    const info = active();
    const items = info?.state === 'terminated' ? [] : info?.adapter?.temporaryBreakpoints.entries() || [];
    for (const editor of vscode.window.visibleTextEditors || []) {
      const file = vscode.workspace.isTrusted && editor.document.uri.scheme === 'file' && !editor.document.isDirty &&
        sourceKey({ path: editor.document.uri.fsPath });
      const pending = file ? reservations.entries(editor.document.uri.fsPath) : [];
      editor.setDecorations(visual, file ? [...items.filter(item => sourceKey(item) === file),
        ...pending.map(item=>({...item,queued:true}))].filter(item => item.line <= editor.document.lineCount)
        .map(item => ({
          range: editor.document.lineAt(item.line - 1).range,
          hoverMessage: item.queued ? 'One-shot breakpoint reserved for a matching Java debug launch' :
            'One-shot breakpoint in the active Java debug session'
        })) : []);
    }
  }
  const subscriptions = [
    vscode.window.onDidChangeVisibleTextEditors(refresh),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (!vscode.workspace.isTrusted || !event.contentChanges.length || event.document.uri.scheme !== 'file') return;
      const file = sourceKey({ path: event.document.uri.fsPath });
      if (!file) return;
      void reservations.invalidate(event.document.uri.fsPath).catch(error=>output.appendLine(`Clear outdated one-shot breakpoint: ${error.message}`));
      for (const info of sessions.values()) {
        for (const item of info.adapter?.temporaryBreakpoints.entries().filter(value => sourceKey(value) === file) || []) {
          void info.session.customRequest(REMOVE_TEMPORARY_REQUEST, { source: { path: item.path }, line: item.line })
            .catch(error => output.appendLine(`Remove one-shot Java breakpoint: ${error.message}`));
        }
      }
      refresh();
    })
  ];
  async function toggle({ document, position } = {}) {
    ensureTrusted();
    const info = active();
    const uri = document?.uri;
    const file = uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && sourceKey({ path: uri.fsPath });
    const folder = file && vscode.workspace.getWorkspaceFolder(uri);
    if (!folder || document.isClosed || document.isDirty ||
        document.languageId !== 'java' || !Number.isSafeInteger(position?.line) || position.line < 0 || position.line >= document.lineCount) {
      throw Error('Place the cursor on a saved Java line in the workspace.');
    }
    if (!info || info.state === 'terminated') {
      const pending = reservations.entries(uri.fsPath).some(item=>item.line===position.line + 1);
      if (!pending && vscode.debug.breakpoints?.some(item=>item.enabled && item.location?.range?.start?.line === position.line &&
          sourceKey({path:item.location?.uri?.fsPath}) === file)) throw Error('A normal breakpoint already exists on this Java line.');
      const version = document.version;
      return reservations.toggle(uri.fsPath,folder.uri.fsPath,position.line + 1,()=>!disposed && vscode.workspace.isTrusted &&
        !document.isClosed && !document.isDirty && version===document.version);
    }
    const adapter = info.adapter?.temporaryBreakpoints;
    if (!adapter?.ready) throw Error('Wait for the active Java debug session to finish starting.');
    if (info.session.workspaceFolder && folder.uri.toString() !== info.session.workspaceFolder.uri.toString()) {
      throw Error('Choose source from the active Java debug session’s workspace folder.');
    }
    const lease = adapter.reservationAt(file,position.line + 1);
    const result = await info.session.customRequest(TEMPORARY_BREAKPOINT_REQUEST, {
      source: { name: path.basename(uri.fsPath), path: uri.fsPath }, line: position.line + 1
    });
    if (lease && result?.armed === false) await reservations.consume(lease);
    refresh();
    return result;
  }
  refresh();
  return {refresh,toggle,
    async prepare(session,adapter) {
      if (!reservations.hasPending()) return;
      const leases = await reservations.claim(session,getProjects(),()=>!disposed && vscode.workspace.isTrusted);
      adapter.stage(leases,{current:lease=>!disposed && vscode.workspace.isTrusted && reservations.current(lease),
        consume:lease=>reservations.consume(lease)});
    },
    release:session=>reservations.release(session),dispose() {
    disposed = true;
    for (const subscription of subscriptions) subscription.dispose();
    visual.dispose();
  } };
}

// The editor's breakpoint list is shared by all sessions. These extra DAP line
// requests belong only to this adapter, and are never stored in that public list.
class TemporarySourceBreakpoints {
  constructor({ write, publish, onChange }) {
    this.write = write;
    this.publish = publish;
    this.onChange = onChange;
    this.sources = new Map();
    this.inFlight = new Map();
    this.changed = new Map();
    this.eventVersion = 0;
    this.nextInternalSequence = 0x7fff_ffff;
    this.ready = false;
    this.disposed = false;
  }

  stage(leases,callbacks) {
    if (leases.length) this.startup = {leases,callbacks};
  }

  reservationAt(key,line) {
    return this.sources.get(key)?.reserved.get(line)?.lease;
  }

  startReservations(configurationRequest) {
    const {leases,callbacks} = this.startup;
    this.startup = undefined;
    const sources = new Map();
    for (const lease of leases) {
      const key = sourceKey({path:lease.record.file});
      if (!key) continue;
      const entries = sources.get(key) || [];
      entries.push(lease);
      sources.set(key,entries);
    }
    this.startupDrain = {configurationRequest,remaining:sources.size,
      timer:setTimeout(()=>this.finishStartup(true),15000)};
    if (!sources.size) return this.finishStartup(true);
    for (const entries of sources.values()) {
      const file = entries[0].record.file;
      this.request({type:'request',seq:this.nextInternalSequence--,command:INSTALL_RESERVATIONS,
        arguments:{source:{name:path.basename(file),path:file},entries,callbacks}});
    }
  }

  finishStartup(force = false) {
    const draining = this.startupDrain;
    if (!draining || (!force && --draining.remaining > 0)) return;
    this.startupDrain = undefined;
    clearTimeout(draining.timer);
    if (!this.disposed) this.write(draining.configurationRequest);
  }

  entries() {
    return [...this.sources.values()].flatMap(state => [...state.temporary].map(line => ({
      path: state.native.source.path, line
    })));
  }

  request(message) {
    if (message.type !== 'request') return false;
    if (message.command === 'configurationDone' && this.startup) {
      this.startReservations(message);
      return true;
    }
    const startup = message.command === INSTALL_RESERVATIONS;
    const temporary = [TEMPORARY_BREAKPOINT_REQUEST, REMOVE_TEMPORARY_REQUEST].includes(message.command);
    if (!startup && !temporary && message.command !== 'setBreakpoints') return false;
    const args = message.arguments || {};
    const key = sourceKey(args.source);
    if (!key) {
      if (temporary) this.reject(message, 'Choose a local Java source file.');
      return temporary;
    }
    if (temporary && (!this.ready || !positiveInteger(args.line))) {
      this.reject(message, 'Start a Rocketbrain Java debug session and select a saved source line.');
      return true;
    }
    const state = this.sources.get(key) || {
      native: { source: args.source, breakpoints: [], sourceModified: false },
      baseLines: [], temporary: new Set(), confirmed: new Map(), reserved: new Map(), queue: []
    };
    this.sources.set(key, state);
    state.queue.push(message);
    this.pump(state);
    return true;
  }

  reject(request, message) {
    this.publish({ type: 'response', seq: 0, request_seq: request.seq, command: request.command, success: false, message });
  }

  pump(state) {
    if (state.pending || this.disposed || !state.queue.length) return;
    const request = state.queue.shift();
    const native = request.command === 'setBreakpoints';
    const startup = request.command === INSTALL_RESERVATIONS;
    const line = native ? undefined : request.arguments.line;
    const previous = new Set(state.temporary);
    const previouslyReserved = new Map(state.reserved);
    if (startup) {
      const { entries,callbacks } = request.arguments;
      for (const lease of entries) {
        const target = lease.record.line;
        if (state.native.sourceModified || linesFor(state.native).some(breakpoint=>breakpoint.line===target) ||
            state.temporary.has(target) || !callbacks.current(lease)) continue;
        state.temporary.add(target);
        state.reserved.set(target,{lease,...callbacks});
      }
      if (state.temporary.size === previous.size) {
        this.finishStartup();
        this.pump(state);
        return;
      }
    } else if (native) {
      state.native = request.arguments;
      for (const breakpoint of linesFor(state.native)) {
        // A user breakpoint created later takes precedence over any one-shot.
        state.temporary.delete(breakpoint.line);
        state.reserved.delete(breakpoint.line);
      }
    } else if (request.command === REMOVE_TEMPORARY_REQUEST || state.temporary.has(line)) {
      state.temporary.delete(line);
      state.reserved.delete(line);
    } else if (state.native.sourceModified || linesFor(state.native).some(breakpoint => breakpoint.line === line)) {
      this.reject(request, state.native.sourceModified ?
        'The debugger has a modified copy of this source. Save it and refresh the debug session.' :
        'A normal breakpoint already exists on this Java line.');
      this.pump(state);
      return;
    } else {
      state.temporary.add(line);
    }
    state.confirmed = new Map();
    const originals = linesFor(state.native);
    const added = state.native.sourceModified ? [] : [...state.temporary];
    const outgoing = originals.concat(added.map(line => ({ line, hitCondition: '1' })));
    const args = added.length || !native ? { ...state.native, breakpoints: outgoing,
      ...(Array.isArray(state.native.lines) && { lines: outgoing.map(item => item.line) }) } : state.native;
    const flight = {state,request,native,startup,line,previous,previouslyReserved,originals,added,eventVersion:this.eventVersion};
    state.pending = flight;
    this.inFlight.set(request.seq, flight);
    this.write({ ...request, command: 'setBreakpoints', arguments: args });
  }

  transform(message) {
    if (message.type === 'response') {
      if (['attach', 'launch', 'configurationDone'].includes(message.command) && message.success) this.ready = true;
      const pending = this.inFlight.get(message.request_seq);
      if (pending) return this.response(message, pending);
    }
    if (message.type === 'event' && message.event === 'breakpoint' && positiveInteger(message.body?.breakpoint?.id)) {
      const update = message.body.breakpoint;
      if (this.changed.size >= 1024) this.changed.delete(this.changed.keys().next().value);
      this.changed.set(update.id, { update, version: ++this.eventVersion });
      for (const state of this.sources.values()) {
        for (const [line, entry] of state.confirmed) {
          if (entry.id === update.id) {
            state.confirmed.set(line, { ...entry, ...update });
            return undefined;
          }
        }
      }
    }
    return message;
  }

  response(message, flight) {
    const {state,request,native,startup,line,previous,previouslyReserved,originals,added,eventVersion} = flight;
    this.inFlight.delete(request.seq);
    state.pending = undefined;
    const returned = message.body?.breakpoints;
    const complete = message.success && Array.isArray(returned) && returned.length === originals.length + added.length;
    if (complete) {
      state.baseLines = originals.map((item, index) => ({ requested: item.line, line: returned[index]?.line }));
      state.confirmed = new Map(added.flatMap((line, index) => {
        const entry = returned[originals.length + index];
        if (!entry || !positiveInteger(entry.id) || !positiveInteger(entry.line)) return [];
        const change = this.changed.get(entry.id);
        return [[line, change?.version > eventVersion ? { ...entry, ...change.update } : entry]];
      }));
    } else if (!native) {
      state.temporary = previous;
      state.reserved = previouslyReserved;
    }
    const result = native ? (Array.isArray(returned) && added.length ? { ...message,
      body: { ...message.body, breakpoints: returned.slice(0, originals.length) } } : message) :
      { ...message, command: request.command, success: Boolean(complete),
        ...(!complete && { message: message.message || 'The Java adapter did not verify the breakpoint update.' }), body: complete ?
        { armed: state.temporary.has(line), verified: state.confirmed.get(line)?.verified === true } : undefined };
    this.onChange();
    this.pump(state);
    if (startup) {
      this.finishStartup();
      return undefined;
    }
    return result;
  }

  async stopped(body, { request, current }) {
    if (body?.reason !== 'breakpoint' || !positiveInteger(body.threadId) || !current()) return;
    const possible = [...this.sources].flatMap(([key, state]) => [...state.confirmed].map(([line, hit]) =>
      ({ key, state, line, hit }))).filter(item => item.hit.verified === true && item.state.temporary.has(item.line));
    if (!possible.length) return;
    const ids = body.hitBreakpointIds;
    let matching;
    if (Array.isArray(ids) && ids.length) {
      matching = possible.filter(item => ids.includes(item.hit.id));
    } else {
      const stack = await request('stackTrace', { threadId: body.threadId, startFrame: 0, levels: 1 });
      const frame = stack?.stackFrames?.[0];
      const key = sourceKey(frame?.source);
      if (!key || !positiveInteger(frame.line)) return;
      matching = possible.filter(item => item.key === key && item.hit.line === frame.line &&
        item.line === frame.line && !item.state.baseLines.some(base => base.requested === frame.line || base.line === frame.line));
    }
    if (!current() || matching.length !== 1) return;
    const [{ state, line, hit }] = matching;
    if (state.confirmed.get(line) !== hit || !state.temporary.has(line)) return;
    // Invalidate first so two rapid stopped events cannot consume the same marker.
    state.confirmed.delete(line);
    const reserved = state.reserved.get(line);
    const persist = reserved?.consume(reserved.lease);
    // Reservation persistence and removal from this session can finish independently.
    if (persist) await Promise.all([persist,request(REMOVE_TEMPORARY_REQUEST,{source:state.native.source,line})]);
    else await request(REMOVE_TEMPORARY_REQUEST, { source: state.native.source, line });
  }

  dispose() {
    this.disposed = true;
    this.ready = false;
    this.startup = undefined;
    this.finishStartup(true);
    this.sources.clear();
    this.inFlight.clear();
    this.changed.clear();
    this.onChange();
  }
}

module.exports = { TemporarySourceBreakpoints, createTemporaryBreakpointTools, TEMPORARY_BREAKPOINT_REQUEST, sourceKey };
