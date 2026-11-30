'use strict';

const root = 'com/microsoft/java/debug/core/';
const forceExecutionSites = Object.freeze([
  {name:'EventHub.java',entry:root+'EventHub.java',sha256:'5be52ba1dc625918db47cd7b8d53f1c659e2d5357c689f740c8b931dc9962d12'},
  {name:'MethodBreakpoint.java',entry:root+'MethodBreakpoint.java',sha256:'47078c52b41d1a54a24d380edd410b90a1abea1b0197d2f89f94eb13318b2bc8'},
  {name:'Watchpoint.java',entry:root+'Watchpoint.java',sha256:'59485baacef8c0689f67a81cbf13a7b072207b3241edec7954eb5196ed5e1c4a'}
]);
const replace = (source,before,after,count = 1) => {
  if (source.split(before).length !== count + 1) throw Error('Unexpected pinned Java force-execution source: ' + before.trim());
  return source.replaceAll(before,after);
};

function patchForceExecution(name,source) {
  if (name === 'EventHub.java') {
    source = replace(source,'    private boolean isClosed = false;',[
      '    private boolean isClosed = false;',
      '    private final ForcedExecution forcedExecution = new ForcedExecution();',
      '',
      '    public ForcedExecution forcedExecution() {',
      '        return forcedExecution;',
      '    }'
    ].join('\n'));
    source = replace(source,'                    boolean shouldResume = true;\n                    for (Event event : set) {',[
      '                    boolean shouldResume = true;',
      '                    boolean muted = forcedExecution.mutingBreakpoints();',
      '                    for (Event event : set) {',
      '                        forcedExecution.observeThreadDeath(event);',
      '                        if (!ForcedExecution.publishes(event, muted)) {',
      '                            continue;',
      '                        }'
    ].join('\n'));
    source = replace(source,'                        subject.onNext(dbgEvent);',[
      '                        if (!ForcedExecution.dispatchOwnedCursor(dbgEvent)) {',
      '                            subject.onNext(dbgEvent);',
      '                        }'
    ].join('\n'));
    source = replace(source,'                    subject.onComplete();\n                    return;\n                } catch (VMDisconnectedException e) {',
      '                    forcedExecution.cancel();\n                    subject.onComplete();\n                    return;\n                } catch (VMDisconnectedException e) {');
    source = replace(source,'                    subject.onError(e);','                    forcedExecution.cancel();\n                    subject.onError(e);');
    return replace(source,'        workingThread.interrupt();','        forcedExecution.cancel();\n        workingThread.interrupt();');
  }
  const hitCounts = {
    'Breakpoint.java':[
      '                request.addCountFilter(hitCount);\n                request.disable();\n                request.enable();',
      '                if (hitCount > 0) {\n                    request.addCountFilter(hitCount);\n                }'
    ],
    'MethodBreakpoint.java':[
      '                    request.addCountFilter(hitCount);\n                    request.enable();',
      '            if (hitCount > 0) {\n                request.addCountFilter(hitCount);\n            }'
    ],
    'Watchpoint.java':[
      '                request.addCountFilter(hitCount);\n                request.enable();',
      '            if (hitCount > 0) {\n                request.addCountFilter(hitCount);\n            }'
    ]
  }[name];
  if (!hitCounts) throw Error('Unknown Java force-execution site: ' + name);
  for (const before of hitCounts) {
    source = replace(source,before,before.match(/^ +/u)[0] + 'ForcedExecution.configureHitCount(request, hitCount);');
  }
  return source;
}

function patchForceStepOver(source) {
  source = replace(source,'import com.microsoft.java.debug.core.DebugUtility;',
    'import com.microsoft.java.debug.core.DebugUtility;\nimport com.microsoft.java.debug.core.ForcedExecution;');
  source = replace(source,'        if (thread != null) {\n            JdiExceptionReference',[
    '        boolean forced = stepArguments instanceof ForceStepOverArguments;',
    '        if (forced && (thread == null || !thread.isSuspended())) {',
    '            return AdapterUtils.createAsyncErrorResponse(response, ErrorCode.STEP_FAILURE, "The selected Java thread is no longer paused.");',
    '        }',
    '        if (thread != null) {',
    '            ThreadState threadState = new ThreadState();',
    '            ForcedExecution force = forced ? ForcedExecution.of(context) : null;',
    '            JdiExceptionReference'
  ].join('\n'));
  source = replace(source,'                ThreadState threadState = new ThreadState();\n','');
  source = replace(source,'                context.getThreadCache().removeEventThread(thread.uniqueID());',[
    '                if (force != null) {',
    '                    EventRequestManager manager = context.getDebugSession().getVM().eventRequestManager();',
    '                    threadState.forceCleanup = () -> threadState.cleanupForcedStep(manager);',
    '                    force.begin(threadId, threadState.forceCleanup);',
    '                }',
    '                context.getThreadCache().removeEventThread(thread.uniqueID());'
  ].join('\n'));
  source = replace(source,'                // Roll back the Exception info if stepping fails.',[
    '                if (force != null && !force.finish(threadState.forceCleanup)) {',
    '                    threadState.cleanupForcedStep(context.getDebugSession().getVM().eventRequestManager());',
    '                }',
    '                // Roll back the Exception info if stepping fails.'
  ].join('\n'),3);
  source = replace(source,'            context.getThreadCache().addEventThread(thread, "step");',[
    '            ForcedExecution force = ForcedExecution.of(context);',
    '            if (threadState.forceCleanup != null && force != null && !force.finish(threadState.forceCleanup)) {',
    '                return;',
    '            }',
    '            context.getThreadCache().addEventThread(thread, "step");'
  ].join('\n'));
  source = replace(source,'    class ThreadState {',[
    '    public static final class ForceStepOverArguments extends StepArguments { }',
    '',
    '    class ThreadState {',
    '        Runnable forceCleanup;'
  ].join('\n'));
  return replace(source,'        public void deleteMethodExitRequest(EventRequestManager manager) {',[
    '        private void cleanupForcedStep(EventRequestManager manager) {',
    '            if (pendingStepRequest != null) {',
    '                deleteStepRequest(manager);',
    '            }',
    '            if (pendingMethodExitRequest != null) {',
    '                deleteMethodExitRequest(manager);',
    '            }',
    '            if (eventSubscription != null) {',
    '                eventSubscription.dispose();',
    '            }',
    '        }',
    '',
    '        public void deleteMethodExitRequest(EventRequestManager manager) {'
  ].join('\n'));
}

module.exports = { forceExecutionSites,patchForceExecution,patchForceStepOver };
