package com.microsoft.java.debug.core;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

import com.microsoft.java.debug.core.adapter.AdapterUtils;
import com.microsoft.java.debug.core.adapter.ErrorCode;
import com.microsoft.java.debug.core.adapter.IDebugAdapterContext;
import com.microsoft.java.debug.core.adapter.ISourceLookUpProvider;
import com.microsoft.java.debug.core.adapter.Source;
import com.microsoft.java.debug.core.adapter.SourceType;
import com.microsoft.java.debug.core.adapter.handler.ThreadsRequestHandler;
import com.microsoft.java.debug.core.protocol.Events;
import com.microsoft.java.debug.core.protocol.JsonUtils;
import com.microsoft.java.debug.core.protocol.Messages;
import com.microsoft.java.debug.core.protocol.Requests;
import com.microsoft.java.debug.core.protocol.Types;
import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.Location;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.VMDisconnectedException;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.ExceptionEvent;
import com.sun.jdi.event.ThreadDeathEvent;
import com.sun.jdi.request.BreakpointRequest;
import com.sun.jdi.request.EventRequest;
import com.sun.jdi.request.EventRequestManager;

public final class ForcedExecution {
    public static final String RUN_TO_CURSOR = "rocketbrain/forceRunToCursor";
    private static final Object HIT_STATE = new Object();
    private static final Object CURSOR_HANDLER = new Object();
    private static final int MAX_LOCATIONS = 128;
    private static final Set<String> INTERRUPTING_REQUESTS = Set.of("pause", "pauseAll", "pauseOthers", "continue",
            "continueAll", "continueOthers", "stepIn", "stepOut", "next", "rocketbrain/forceStepInto", "restart",
            "restartFrame", "terminate", "disconnect", "redefineClasses");

    private volatile Operation active;

    private static final class Operation {
        final long threadId;
        final Runnable cleanup;

        Operation(long threadId, Runnable cleanup) {
            this.threadId = threadId;
            this.cleanup = cleanup;
        }
    }

    public static final class CursorArguments extends Requests.Arguments {
        public long threadId;
        public String uri;
        public int line;
    }

    public static ForcedExecution of(IDebugAdapterContext context) {
        IDebugSession session = context.getDebugSession();
        return session != null && session.getEventHub() instanceof EventHub
                ? ((EventHub) session.getEventHub()).forcedExecution() : null;
    }

    public static void beforeRequest(IDebugAdapterContext context, String command) {
        if (command != null && INTERRUPTING_REQUESTS.contains(command)) {
            ForcedExecution execution = of(context);
            if (execution != null) {
                execution.cancel();
            }
        }
    }

    public synchronized void begin(long threadId, Runnable cleanup) {
        if (active != null) {
            throw new IllegalStateException("Another forced execution is already running in this Java session.");
        }
        active = new Operation(threadId, cleanup);
    }

    private synchronized Operation detach(Runnable expected) {
        Operation current = active;
        if (current != null && (expected == null || current.cleanup == expected)) {
            active = null;
            return current;
        }
        return null;
    }

    public boolean finish(Runnable expected) {
        if (expected == null) {
            return false;
        }
        return complete(detach(expected));
    }

    public void cancel() {
        complete(detach(null));
    }

    private static boolean complete(Operation operation) {
        if (operation == null) {
            return false;
        }
        try {
            operation.cleanup.run();
        } catch (VMDisconnectedException ignored) {
            // The VM disposed its own requests.
        }
        return true;
    }

    public boolean mutingBreakpoints() {
        return active != null;
    }

    public void observeThreadDeath(Event event) {
        Operation operation = active;
        if (operation != null && event instanceof ThreadDeathEvent
                && ((ThreadDeathEvent) event).thread().uniqueID() == operation.threadId) {
            finish(operation.cleanup);
        }
    }

    public static void configureHitCount(EventRequest request, int count) {
        request.putProperty(HIT_STATE, new AtomicInteger(count > 0 ? count : -1));
    }

    public static boolean publishes(Event event, boolean muted) {
        EventRequest request = event.request();
        AtomicInteger count = request == null ? null : (AtomicInteger) request.getProperty(HIT_STATE);
        if (event instanceof ExceptionEvent) {
            return !muted;
        }
        if (count == null) {
            return true;
        }
        if (muted) {
            return false;
        }
        int remaining = count.get();
        return remaining == -1 || remaining > 0 && count.getAndDecrement() == 1;
    }

    @SuppressWarnings("unchecked")
    public static boolean dispatchOwnedCursor(DebugEvent event) {
        EventRequest request = event.event.request();
        Object handler = request == null ? null : request.getProperty(CURSOR_HANDLER);
        if (handler == null) {
            return false;
        }
        ((Consumer<DebugEvent>) handler).accept(event);
        return true;
    }

    public static CompletableFuture<Messages.Response> runToCursor(Messages.Request request, Messages.Response response,
            IDebugAdapterContext context) {
        ForcedExecution execution = of(context);
        if (execution == null) {
            return AdapterUtils.createAsyncErrorResponse(response, ErrorCode.EMPTY_DEBUG_SESSION, "Pause a Java debug session.");
        }
        try {
            CursorArguments args = JsonUtils.fromJson(request.arguments, CursorArguments.class);
            if (args == null || args.threadId <= 0 || args.line <= 0 || args.uri == null || args.uri.length() > 8192) {
                throw new IllegalArgumentException("Select an executable Java cursor line in the paused session.");
            }
            Path file = Paths.get(URI.create(args.uri)).toRealPath();
            if (!Files.isRegularFile(file) || !file.getFileName().toString().endsWith(".java")) {
                throw new IllegalArgumentException("Select a saved local Java source file.");
            }
            ThreadReference thread = context.getThreadCache().getThread(args.threadId);
            if (thread == null) {
                thread = DebugUtility.getThread(context.getDebugSession(), args.threadId);
            }
            if (thread == null || !thread.isSuspended() || thread.frameCount() <= 0) {
                throw new IllegalArgumentException("The selected Java thread is no longer paused.");
            }
            Set<Location> locations = cursorLocations(context, file, args.line);
            if (locations.isEmpty()) {
                throw new IllegalArgumentException("The cursor line has no executable location in a loaded Java type.");
            }
            Location start = thread.frame(0).location();
            if (locations.stream().anyMatch(location -> location.declaringType().equals(start.declaringType())
                    && location.lineNumber() == start.lineNumber())) {
                throw new IllegalArgumentException("The Java thread is already paused at this cursor line.");
            }
            return resumeTo(context, response, execution, thread, locations);
        } catch (Exception failure) {
            return AdapterUtils.createAsyncErrorResponse(response, ErrorCode.STEP_FAILURE,
                    "Force run to cursor: " + failure.getMessage());
        }
    }

    private static Set<Location> cursorLocations(IDebugAdapterContext context, Path file, int line) throws DebugException {
        ISourceLookUpProvider provider = context.getProvider(ISourceLookUpProvider.class);
        Types.SourceBreakpoint sourceBreakpoint = new Types.SourceBreakpoint(line, -1);
        JavaBreakpointLocation[] points = provider.getBreakpointLocations(file.toUri().toString(),
                new Types.SourceBreakpoint[] { sourceBreakpoint });
        Set<Location> locations = new LinkedHashSet<>();
        if (points == null) {
            return locations;
        }
        for (JavaBreakpointLocation point : points) {
            if (point == null || point.className() == null || point.lineNumberInSourceFile() != line) {
                continue;
            }
            for (ReferenceType type : context.getDebugSession().getVM().classesByName(point.className())) {
                if (!type.isPrepared()) {
                    continue;
                }
                try {
                    for (Location location : type.locationsOfLine(point.lineNumber())) {
                        if (location.method().isObsolete() || !matchesSource(provider, location, file)) {
                            continue;
                        }
                        locations.add(location);
                        if (locations.size() > MAX_LOCATIONS) {
                            throw new IllegalArgumentException("The cursor line resolves to too many JVM locations.");
                        }
                    }
                } catch (AbsentInformationException ignored) {
                    // Other loaded class loaders can still have debug information.
                }
            }
        }
        return locations;
    }

    private static boolean matchesSource(ISourceLookUpProvider provider, Location location, Path file) {
        try {
            Source source = provider.getSource(location.declaringType().name(), location.sourcePath());
            return source != null && source.type == SourceType.LOCAL && source.uri != null
                    && file.equals(Paths.get(URI.create(source.uri)).toRealPath());
        } catch (java.io.IOException | IllegalArgumentException | AbsentInformationException invalid) {
            return false;
        }
    }

    private static CompletableFuture<Messages.Response> resumeTo(IDebugAdapterContext context, Messages.Response response,
            ForcedExecution execution, ThreadReference thread, Set<Location> locations) {
        IDebugSession session = context.getDebugSession();
        EventRequestManager manager = session.getVM().eventRequestManager();
        List<BreakpointRequest> targets = new ArrayList<>();
        Runnable cleanup = () -> manager.deleteEventRequests(targets);
        long threadId = thread.uniqueID();
        Consumer<DebugEvent> reached = event -> {
            if (execution.finish(cleanup)) {
                event.shouldResume = false;
                context.getThreadCache().addEventThread(thread, "goto");
                context.getProtocolServer().sendEvent(new Events.StoppedEvent("goto", threadId));
            }
        };
        execution.begin(threadId, cleanup);
        try {
            for (Location location : locations) {
                BreakpointRequest target = manager.createBreakpointRequest(location);
                targets.add(target);
                target.addThreadFilter(thread);
                target.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
                target.putProperty(CURSOR_HANDLER, reached);
            }
            for (BreakpointRequest target : targets) {
                target.enable();
            }
            Requests.ContinueArguments args = new Requests.ContinueArguments();
            args.threadId = threadId;
            return new ThreadsRequestHandler().handle(Requests.Command.CONTINUE, args, response, context)
                    .whenComplete((reply, error) -> {
                        if (error != null || !reply.success) {
                            execution.finish(cleanup);
                        }
                    });
        } catch (RuntimeException failure) {
            execution.finish(cleanup);
            throw failure;
        }
    }
}
