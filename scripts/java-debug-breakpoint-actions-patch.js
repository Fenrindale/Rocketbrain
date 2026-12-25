'use strict';

// Lets BreakpointActions see each request and each event of the adapter: what a breakpoint stops and logs is decided there.
const replace = (source,before,after,count = 1) => {
  if (source.split(before).length !== count + 1) throw Error('Unexpected pinned Java breakpoint action source: ' + before.trim());
  return source.replaceAll(before,() => after);
};

function patchBreakpointActions(name,source) {
  if (name === 'DebugAdapter.java') {
    source = replace(source,'this.debugContext = new DebugAdapterContext(server, providerContext);',
      'this.debugContext = BreakpointActions.context(server, providerContext);');
    return replace(source,'    public CompletableFuture<Messages.Response> dispatchRequest(Messages.Request request) {\n',[
      '    public CompletableFuture<Messages.Response> dispatchRequest(Messages.Request request) {',
      '        return BreakpointActions.of(debugContext).around(request, this::handleRequest);',
      '    }',
      '',
      '    private CompletableFuture<Messages.Response> handleRequest(Messages.Request request) {',
      ''
    ].join('\n'));
  }
  if (name === 'SetBreakpointsRequestHandler.java') {
    source = replace(source,'import com.microsoft.java.debug.core.adapter.AdapterUtils;',
      'import com.microsoft.java.debug.core.adapter.AdapterUtils;\nimport com.microsoft.java.debug.core.adapter.BreakpointActions;');
    source = replace(source,'            // See the VSCode bug https://github.com/Microsoft/vscode/issues/36471.',[
      '            for (int i = 0; i < toAdds.length; i++) {',
      '                BreakpointActions.of(context).tell(toAdds[i], i);',
      '            }',
      '            // See the VSCode bug https://github.com/Microsoft/vscode/issues/36471.'
    ].join('\n'));
    source = replace(source,'                added[i].setAsync(context.asyncJDWP());',
      '                BreakpointActions.carry(toAdds[i], added[i]);\n                added[i].setAsync(context.asyncJDWP());');
    // One without a class will never be hit; the others only wait for theirs.
    return replace(source,'                res.add(this.convertDebuggerBreakpointToClient(added[i], context));',[
      '                Types.Breakpoint known = this.convertDebuggerBreakpointToClient(added[i], context);',
      '                if (added[i].className() == null && sourcePath.endsWith(".java")) {',
      '                    known.message = "No executable code found at this line";',
      '                }',
      '                res.add(known);'
    ].join('\n'));
  }
  const kind = {'Breakpoint.java':'BreakpointRequest','Watchpoint.java':'WatchpointRequest','MethodBreakpoint.java':'EventRequest'}[name];
  if (kind) {
    // A request is enabled before its breakpoint keeps it: a hit in between has to find its breakpoint, too.
    const policy = 'request.setSuspendPolicy(' + kind + '.SUSPEND_EVENT_THREAD);';
    return replace(source,policy,policy + ' com.microsoft.java.debug.core.adapter.BreakpointActions.own(request, this);');
  }
  if (name === 'JavaHotCodeReplaceProvider.java') {
    // It drops the frames of every thread that stands, and now that are all threads of the program.
    source = replace(source,'import com.microsoft.java.debug.core.adapter.AdapterUtils;',
      'import com.microsoft.java.debug.core.adapter.AdapterUtils;\nimport com.microsoft.java.debug.core.adapter.BreakpointActions;');
    return replace(source,'currentDebugSession.getAllThreads()','BreakpointActions.of(context).replaceable(currentDebugSession.getAllThreads())',3);
  }
  if (name === 'JavaDebugServer.java') {
    source = replace(source,'import com.microsoft.java.debug.core.adapter.ProtocolServer;',
      'import com.microsoft.java.debug.core.adapter.BreakpointActions;\nimport com.microsoft.java.debug.core.adapter.ProtocolServer;');
    // The server of the engine answers one request after the other, also when an expression never comes to its end.
    return replace(source,'new ProtocolServer(','new BreakpointActions.Server(');
  }
  if (name === 'StepRequestHandler.java') {
    source = replace(source,'import com.microsoft.java.debug.core.adapter.AdapterUtils;',
      'import com.microsoft.java.debug.core.adapter.AdapterUtils;\nimport com.microsoft.java.debug.core.adapter.BreakpointActions;');
    // A step into one of several methods let every thread go on that hit a breakpoint meanwhile, also after its stop was told.
    source = replace(source,[
      '            // if we have a pending target step in then ignore and continue.',
      '            if (threadState.targetStepIn != null) {',
      '                debugEvent.shouldResume = true;',
      '                return;',
      '            }',
      '',
      ''
    ].join('\n'),'');
    source = replace(source,'                context.getThreadCache().removeEventThread(thread.uniqueID());\n                DebugUtility.resumeThread(thread);',[
      '                BreakpointActions.of(context).stepping(threadId, () -> {',
      '                    if (force == null || !force.finish(threadState.forceCleanup)) {',
      '                        threadState.cleanupForcedStep(context.getDebugSession().getVM().eventRequestManager());',
      '                    }',
      '                });',
      '                context.getThreadCache().removeEventThread(thread.uniqueID());',
      '                DebugUtility.resumeThread(thread);'
    ].join('\n'));
    // A step that would go on from here ends when a breakpoint stops the thread at the same place.
    return replace(source,'            if (isStepFiltersConfigured(threadState.stepFilters) || threadState.targetStepIn != null) {',[
      '            if (!BreakpointActions.of(context).stopsAt(threadId)',
      '                    && (isStepFiltersConfigured(threadState.stepFilters) || threadState.targetStepIn != null)) {'
    ].join('\n'));
  }
  if (name !== 'EventHub.java') throw Error('Unknown Java breakpoint action site: ' + name);
  source = replace(source,'import java.util.logging.Logger;','import java.util.ArrayList;\nimport java.util.List;\nimport java.util.logging.Logger;');
  source = replace(source,'import com.sun.jdi.VMDisconnectedException;',
    'import com.microsoft.java.debug.core.adapter.BreakpointActions;\nimport com.sun.jdi.VMDisconnectedException;');
  source = replace(source,'    private boolean isClosed = false;',[
    '    private boolean isClosed = false;',
    '    private volatile BreakpointActions actions;',
    '',
    '    public void actions(BreakpointActions actions) {',
    '        this.actions = actions;',
    '    }',
    '',
    '    // Events whose expressions were evaluated first come from another thread than the others.',
    '    private void tell(EventSet set, List<DebugEvent> events) {',
    '        boolean shouldResume = true;',
    '        synchronized (subject) {',
    '            for (DebugEvent event : events) {',
    '                if (!ForcedExecution.dispatchOwnedCursor(event)) {',
    '                    subject.onNext(event);',
    '                }',
    '                shouldResume &= event.shouldResume;',
    '            }',
    '        }',
    '        if (shouldResume) {',
    '            set.resume();',
    '        }',
    '    }'
  ].join('\n'));
  source = replace(source,'                    boolean shouldResume = true;\n                    boolean muted','                    List<DebugEvent> events = new ArrayList<>();\n                    boolean muted');
  source = replace(source,[
    '                        if (!ForcedExecution.dispatchOwnedCursor(dbgEvent)) {',
    '                            subject.onNext(dbgEvent);',
    '                        }',
    '                        shouldResume &= dbgEvent.shouldResume;',
    ''
  ].join('\n'),'                        events.add(dbgEvent);\n');
  return replace(source,[
    '                    if (shouldResume) {',
    '                        set.resume();',
    '                    }',
    '                } catch (InterruptedException e) {'
  ].join('\n'),[
    '                    BreakpointActions taker = actions;',
    '                    if (taker == null || !taker.take(events, () -> tell(set, events))) {',
    '                        tell(set, events);',
    '                    }',
    '                } catch (InterruptedException e) {'
  ].join('\n'));
}

module.exports = { patchBreakpointActions };
