package com.microsoft.java.debug.core;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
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
import com.sun.jdi.event.ClassPrepareEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.ExceptionEvent;
import com.sun.jdi.event.ThreadDeathEvent;
import com.sun.jdi.request.BreakpointRequest;
import com.sun.jdi.request.ClassPrepareRequest;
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
            ISourceLookUpProvider provider = context.getProvider(ISourceLookUpProvider.class);
            JavaBreakpointLocation cursor = cursorLocation(provider, file, args.line);
            return new CursorOperation(execution, context, provider, thread, file, cursor).run(response);
        } catch (Exception failure) {
            return AdapterUtils.createAsyncErrorResponse(response, ErrorCode.STEP_FAILURE,
                    "Force run to cursor: " + failure.getMessage());
        }
    }

    private static JavaBreakpointLocation cursorLocation(ISourceLookUpProvider provider, Path file, int line) throws DebugException {
        Types.SourceBreakpoint sourceBreakpoint = new Types.SourceBreakpoint(line, -1);
        JavaBreakpointLocation[] points = provider.getBreakpointLocations(file.toUri().toString(),
                new Types.SourceBreakpoint[] { sourceBreakpoint });
        if (points != null && points.length == 1 && points[0] != null && points[0].className() != null
                && points[0].lineNumberInSourceFile() == line && points[0].lineNumber() > 0) {
            return points[0];
        }
        throw new IllegalArgumentException("The cursor line has no executable location in the Java source index.");
    }

    private static Set<Location> locationsInType(ISourceLookUpProvider provider, JavaBreakpointLocation cursor,
            Path file, ReferenceType type) {
        Set<Location> locations = new LinkedHashSet<>();
        try {
            for (Location location : type.locationsOfLine(cursor.lineNumber())) {
                if (location.method().isObsolete() || !matchesSource(provider, location, file)) {
                    continue;
                }
                locations.add(location);
                if (locations.size() > MAX_LOCATIONS) {
                    throw new IllegalArgumentException("The cursor line resolves to too many JVM locations.");
                }
            }
        } catch (AbsentInformationException ignored) {
            // Other class loaders can still have debug information.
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

    private static final class CursorOperation {
        private final ForcedExecution execution;
        private final IDebugAdapterContext context;
        private final ISourceLookUpProvider provider;
        private final ThreadReference thread;
        private final long threadId;
        private final Path file;
        private final JavaBreakpointLocation cursor;
        private final EventRequestManager manager;
        private final Runnable cleanup = this::close;
        private final List<EventRequest> requests = new ArrayList<>();
        private final Set<Location> armed = new LinkedHashSet<>();
        private boolean closed;

        CursorOperation(ForcedExecution execution, IDebugAdapterContext context, ISourceLookUpProvider provider,
                ThreadReference thread, Path file, JavaBreakpointLocation cursor) {
            this.execution = execution;
            this.context = context;
            this.provider = provider;
            this.thread = thread;
            this.threadId = thread.uniqueID();
            this.file = file;
            this.cursor = cursor;
            this.manager = context.getDebugSession().getVM().eventRequestManager();
        }

        CompletableFuture<Messages.Response> run(Messages.Response response) throws Exception {
            Location start = thread.frame(0).location();
            Set<Location> locations = loadedLocations();
            if (locations.stream().anyMatch(location -> location.declaringType().equals(start.declaringType())
                    && location.lineNumber() == start.lineNumber())) {
                throw new IllegalArgumentException("The Java thread is already paused at this cursor line.");
            }
            execution.begin(threadId, cleanup);
            try {
                if (locations.isEmpty()) {
                    watchClassPreparation();
                    // A different running thread may have prepared the class while the request was installed.
                    locations = loadedLocations();
                }
                arm(locations);
                boolean pendingClassPreparation = locations.isEmpty();
                Requests.ContinueArguments args = new Requests.ContinueArguments();
                args.threadId = threadId;
                return new ThreadsRequestHandler().handle(Requests.Command.CONTINUE, args, response, context)
                        .whenComplete((reply, error) -> {
                            if (error != null || !reply.success) {
                                execution.finish(cleanup);
                            } else {
                                reply.body = Map.of("pendingClassPreparation", pendingClassPreparation);
                            }
                        });
            } catch (RuntimeException failure) {
                execution.finish(cleanup);
                throw failure;
            }
        }

        private Set<Location> loadedLocations() {
            List<ReferenceType> loaded = context.getDebugSession().getVM().classesByName(cursor.className());
            Set<Location> locations = new LinkedHashSet<>();
            boolean loadedType = false;
            for (ReferenceType type : loaded) {
                if (type.isPrepared()) {
                    loadedType = true;
                    locations.addAll(locationsInType(provider, cursor, file, type));
                }
            }
            if (loadedType && locations.isEmpty()) {
                throw new IllegalArgumentException("The cursor line has no executable location in the loaded Java type.");
            }
            return locations;
        }

        private synchronized void close() {
            if (!closed) {
                closed = true;
                manager.deleteEventRequests(requests);
            }
        }

        private synchronized void watchClassPreparation() {
            if (closed) {
                return;
            }
            ClassPrepareRequest target = manager.createClassPrepareRequest();
            requests.add(target);
            target.addClassFilter(cursor.className());
            target.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
            target.putProperty(CURSOR_HANDLER, (Consumer<DebugEvent>) this::prepare);
            target.enable();
        }

        private void prepare(DebugEvent event) {
            try {
                ReferenceType type = ((ClassPrepareEvent) event.event).referenceType();
                arm(locationsInType(provider, cursor, file, type));
            } catch (VMDisconnectedException ignored) {
                execution.finish(cleanup);
            } catch (RuntimeException failure) {
                execution.finish(cleanup);
                context.getProtocolServer().sendEvent(Events.OutputEvent.createStderrOutput(
                        "Force run to cursor could not resolve executable JVM code at the selected line.\n"));
            }
        }

        private synchronized void arm(Set<Location> locations) {
            if (closed) {
                return;
            }
            locations.removeAll(armed);
            if (requests.size() + locations.size() > MAX_LOCATIONS) {
                throw new IllegalArgumentException("The cursor line resolves to too many JVM locations.");
            }
            for (Location location : locations) {
                BreakpointRequest target = manager.createBreakpointRequest(location);
                requests.add(target);
                target.addThreadFilter(thread);
                target.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
                target.putProperty(CURSOR_HANDLER, (Consumer<DebugEvent>) this::reached);
                target.enable();
                armed.add(location);
            }
        }

        private void reached(DebugEvent event) {
            if (execution.finish(cleanup)) {
                event.shouldResume = false;
                context.getThreadCache().addEventThread(thread, "goto");
                context.getProtocolServer().sendEvent(new Events.StoppedEvent("goto", threadId));
            }
        }
    }
}
