package com.microsoft.java.debug.core.adapter;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.Function;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.microsoft.java.debug.core.DebugEvent;
import com.microsoft.java.debug.core.DebugException;
import com.microsoft.java.debug.core.DebugUtility;
import com.microsoft.java.debug.core.EventHub;
import com.microsoft.java.debug.core.IBreakpoint;
import com.microsoft.java.debug.core.IEvaluatableBreakpoint;
import com.microsoft.java.debug.core.IMethodBreakpoint;
import com.microsoft.java.debug.core.IWatchpoint;
import com.microsoft.java.debug.core.adapter.handler.SetBreakpointsRequestHandler;
import com.microsoft.java.debug.core.protocol.Events;
import com.microsoft.java.debug.core.protocol.IProtocolServer;
import com.microsoft.java.debug.core.protocol.JsonUtils;
import com.microsoft.java.debug.core.protocol.Messages;
import com.microsoft.java.debug.core.protocol.Responses;
import com.microsoft.java.debug.core.protocol.Types;
import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.ClassType;
import com.sun.jdi.Field;
import com.sun.jdi.IncompatibleThreadStateException;
import com.sun.jdi.Location;
import com.sun.jdi.ObjectCollectedException;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.StackFrame;
import com.sun.jdi.StringReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.VMDisconnectedException;
import com.sun.jdi.Value;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.VoidValue;
import com.sun.jdi.event.BreakpointEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.ExceptionEvent;
import com.sun.jdi.event.LocatableEvent;
import com.sun.jdi.event.MethodEntryEvent;
import com.sun.jdi.event.ThreadDeathEvent;
import com.sun.jdi.event.WatchpointEvent;

/**
 * What a breakpoint does when it is hit: whether the program stops, all of it or only the thread, and what is logged. The client
 * tells it in the field "mode" of a breakpoint. The adapter itself suspends the one thread of an event; the others are stopped
 * here with the virtual machine and go on when the program is resumed or a step begins.
 */
public final class BreakpointActions {
    static final String EXCEPTIONS = "rocketbrain/exceptionActions";
    private static final String MODE = "rocketbrain:";
    private static final Object ACTION = new Object();
    private static final int MAX_FRAMES = 1024;
    private static final int STEP_MILLIS = 1000;
    private static final int PAUSE_MILLIS = 20;
    private static final int PAUSE_TRIES = 50;
    private static final Set<String> STEPS = Set.of("next", "stepIn", "stepOut", "rocketbrain/forceStepInto",
            "rocketbrain/forceStepOver", "rocketbrain/forceRunToCursor");
    private static final Set<String> STEP_REASONS = Set.of("step", "goto", "entry", "restartframe");

    private final IDebugAdapterContext context;
    private final IProtocolServer server;
    private EventHub hub;
    private Action[] lines = new Action[0];
    private volatile Map<String, Action> fields = Map.of();
    private volatile Map<String, Action> methods = Map.of();
    private volatile Map<String, Action> exceptions = Map.of();

    // The stops that the client knows, and those that came while the whole program stood already or was making a step.
    private final Map<Long, Stop> stops = new LinkedHashMap<>();
    private final List<Stop> held = new ArrayList<>();
    private Step running;
    // Whether the breakpoint that a thread has hit, or the stop that its step began at, is one of the whole program.
    private final Map<Long, Boolean> hits = new HashMap<>();
    private final Map<Long, Boolean> steps = new HashMap<>();
    private boolean standing;
    // How many stops the client was told of, and with which of them which thread has stopped the whole program.
    private int told;
    private int cause;
    private long stopper;
    private boolean over;
    // Threads that are to pause while they pass breakpoints which do not stop, and those that such a breakpoint stops for it.
    private final Set<Long> pausing = new java.util.HashSet<>();
    private final Set<Long> halted = new java.util.HashSet<>();
    // Threads that are working out the expression of a breakpoint.
    private final Set<Long> evaluating = ConcurrentHashMap.newKeySet();
    private final Set<Loan> loans = new java.util.HashSet<>();

    private BreakpointActions(IDebugAdapterContext context, IProtocolServer server) {
        this.context = context;
        this.server = server;
    }

    static IDebugAdapterContext context(IProtocolServer server, IProviderContext providers) {
        Watched watched = new Watched(server);
        IDebugAdapterContext context = new DebugAdapterContext(watched, providers);
        watched.actions = new BreakpointActions(context, server);
        return context;
    }

    public static BreakpointActions of(IDebugAdapterContext context) {
        return ((Watched) context.getProtocolServer()).actions;
    }

    /** Every event goes through here, so that no kind of stop is missed. */
    private static final class Watched implements IProtocolServer {
        private final IProtocolServer server;
        private BreakpointActions actions;

        Watched(IProtocolServer server) {
            this.server = server;
        }

        @Override
        public CompletableFuture<Messages.Response> sendRequest(Messages.Request request) {
            return server.sendRequest(request);
        }

        @Override
        public CompletableFuture<Messages.Response> sendRequest(Messages.Request request, long timeout) {
            return server.sendRequest(request, timeout);
        }

        @Override
        public void sendEvent(Events.DebugEvent event) {
            if (event instanceof Events.StoppedEvent) {
                actions.stopped((Events.StoppedEvent) event);
                return;
            }
            if (event instanceof Events.TerminatedEvent) {
                actions.end();
            }
            server.sendEvent(event);
        }

        @Override
        public void sendResponse(Messages.Response response) {
            server.sendResponse(response);
        }
    }

    // What the client asks for.

    private static final class Action {
        final String told;
        final boolean stops;
        final boolean all;
        final boolean hit;
        final boolean stack;
        final boolean once;
        final Rule condition;
        final Rule log;
        final String plain;
        volatile boolean spent;

        private Action(String told, JsonObject mode, String condition, String message) {
            this.told = told;
            String suspend = mode == null ? message == null ? "all" : "none" : text(mode, "suspend");
            this.stops = !"none".equals(suspend);
            this.all = !"thread".equals(suspend);
            this.hit = flag(mode, "hit");
            this.stack = flag(mode, "stack");
            this.once = flag(mode, "once");
            this.condition = condition == null ? null : new Rule(condition, null);
            // A message of another client can name expressions in braces; one without them needs no evaluation.
            boolean template = mode == null && message != null;
            this.plain = template && message.indexOf('{') < 0 && message.indexOf('\\') < 0 && message.indexOf('"') < 0 ? message : null;
            String log = mode == null ? null : text(mode, "log");
            this.log = template && plain == null ? new Rule(null, message) : log == null ? null : new Rule(log, null);
        }

        static Action read(JsonObject point) {
            if (point == null) {
                return null;
            }
            String mode = text(point, "mode");
            String condition = text(point, "condition");
            String message = text(point, "logMessage");
            JsonObject own = null;
            if (mode != null && mode.startsWith(MODE)) {
                try {
                    own = JsonUtils.fromJson(mode.substring(MODE.length()), JsonObject.class);
                } catch (JsonParseException unknown) {
                    own = null;
                }
            }
            if (own == null && condition == null && message == null) {
                return null;
            }
            for (String name : new String[] { "mode", "condition", "logMessage" }) {
                point.remove(name);
            }
            return new Action(own + "\n" + condition + "\n" + message, own, condition, message);
        }

        boolean evaluates() {
            return condition != null || log != null && log.broken == null;
        }

        void forget(long thread) {
            for (Rule rule : new Rule[] { condition, log }) {
                if (rule != null) {
                    rule.compiled.remove(thread);
                }
            }
        }
    }

    /** One expression in the way the evaluation takes those of breakpoints: compiled once for each thread. */
    private static class Rule implements IEvaluatableBreakpoint {
        final String expression;
        final String template;
        final Map<Long, Object> compiled = new ConcurrentHashMap<>();
        // As it stands instead of as text: what gives no value, or several statements.
        volatile boolean bare;
        volatile String broken;

        Rule(String expression, String template) {
            this.expression = expression;
            this.template = template;
        }

        @Override public boolean containsEvaluatableExpression() { return true; }
        @Override public boolean containsConditionalExpression() { return template == null; }
        @Override public boolean containsLogpointExpression() { return template != null; }
        @Override public String getCondition() { return expression; }
        @Override public void setCondition(String condition) { }
        @Override public String getLogMessage() { return template; }
        @Override public void setLogMessage(String logMessage) { }
        @Override public void setCompiledConditionalExpression(Object expression) { }
        @Override public Object getCompiledConditionalExpression() { return null; }
        @Override public void setCompiledLogpointExpression(Object expression) { }
        @Override public Object getCompiledLogpointExpression() { return null; }
        @Override public void setCompiledExpression(long thread, Object expression) { compiled.put(thread, expression); }
        @Override public Object getCompiledExpression(long thread) { return compiled.get(thread); }
    }

    private static String text(JsonObject from, String name) {
        JsonElement value = from == null ? null : from.get(name);
        String text = value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isString() ? value.getAsString() : null;
        return text == null || text.trim().isEmpty() ? null : text;
    }

    private static boolean flag(JsonObject from, String name) {
        JsonElement value = from == null ? null : from.get(name);
        return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isBoolean() && value.getAsBoolean();
    }

    private static List<JsonObject> points(JsonObject from) {
        JsonElement list = from == null ? null : from.get("breakpoints");
        List<JsonObject> points = new ArrayList<>();
        if (list != null && list.isJsonArray()) {
            for (JsonElement item : (JsonArray) list) {
                points.add(item.isJsonObject() ? item.getAsJsonObject() : null);
            }
        }
        return points;
    }

    // Known before the request is handled: a breakpoint can be hit as soon as it is set.
    private void read(String command, JsonObject arguments) {
        if ("setBreakpoints".equals(command)) {
            lines = points(arguments).stream().map(Action::read).toArray(Action[]::new);
        } else if ("setDataBreakpoints".equals(command)) {
            fields = named(points(arguments), "dataId", fields);
        } else if ("setFunctionBreakpoints".equals(command)) {
            methods = named(points(arguments), "name", methods);
        } else if ("setExceptionBreakpoints".equals(command) && arguments != null && arguments.has("rocketbrainActions")) {
            readExceptions(arguments.get("rocketbrainActions"));
        }
    }

    private static Map<String, Action> named(List<JsonObject> points, String key, Map<String, Action> before) {
        Map<String, Action> result = new HashMap<>();
        for (JsonObject point : points) {
            String name = text(point, key);
            Action action = Action.read(point);
            if (name != null && action != null) {
                result.put(name, same(before.get(name), action));
            }
        }
        return result;
    }

    private void readExceptions(JsonElement told) {
        Map<String, Action> result = new HashMap<>();
        if (told != null && told.isJsonObject()) {
            for (Map.Entry<String, JsonElement> item : told.getAsJsonObject().entrySet()) {
                Action action = item.getValue().isJsonObject() ? Action.read(item.getValue().getAsJsonObject()) : null;
                if (action != null) {
                    result.put(item.getKey(), same(exceptions.get(item.getKey()), action));
                }
            }
        }
        exceptions = result;
    }

    // An unchanged one keeps what was compiled for it.
    private static Action same(Action before, Action now) {
        return before != null && now != null && before.told.equals(now.told) ? before : now;
    }

    public void tell(IBreakpoint point, int index) {
        point.putProperty(ACTION, index < lines.length ? lines[index] : null);
    }

    public static void carry(IBreakpoint from, IBreakpoint to) {
        if (from != to) {
            to.putProperty(ACTION, same((Action) to.getProperty(ACTION), (Action) from.getProperty(ACTION)));
        }
    }

    // The hits, before the handlers of the adapter hear of them.

    private static final class Hit {
        final DebugEvent event;
        final ThreadReference thread;
        final Action action;
        final Object point;

        Hit(DebugEvent event, Action action, Object point) {
            this.event = event;
            this.thread = ((LocatableEvent) event.event).thread();
            this.action = action;
            this.point = point;
        }
    }

    /**
     * Takes those events away that stop nothing. Answers true when an expression has to be evaluated first; the events that are
     * left are told then.
     */
    public boolean take(List<DebugEvent> events, Runnable tell) {
        List<List<Hit>> slow = new ArrayList<>();
        Set<Long> seen = new java.util.HashSet<>();
        for (Iterator<DebugEvent> all = events.iterator(); all.hasNext();) {
            DebugEvent event = all.next();
            if (event.event instanceof ThreadDeathEvent) {
                forget(((ThreadDeathEvent) event.event).thread().uniqueID());
            }
            if (!(event.event instanceof LocatableEvent)) {
                continue;
            }
            if (event.event.request() == null) {
                // Its breakpoint or step was removed while the thread came to it: nobody waits for it any more.
                all.remove();
                continue;
            }
            List<Hit> found = hits(event);
            if (found.isEmpty()) {
                continue;
            }
            if (context.getProvider(IEvaluationProvider.class).isInEvaluation(found.get(0).thread)) {
                all.remove();
                continue;
            }
            if (found.stream().anyMatch(hit -> hit.action != null && hit.action.evaluates())) {
                if (judges(found.get(0))) {
                    slow.add(found);
                } else {
                    all.remove();
                }
                continue;
            }
            boolean stays = false;
            for (Hit hit : found) {
                if (hit.action == null || !hit.action.spent && logged(hit, null)) {
                    note(hit, seen);
                    stays = true;
                }
            }
            if (!stays && !pauses(found.get(0))) {
                all.remove();
            }
        }
        if (slow.isEmpty()) {
            return false;
        }
        CompletableFuture<Void> turn = CompletableFuture.completedFuture(null);
        for (List<Hit> found : slow) {
            turn = turn.thenComposeAsync(before -> judged(found, seen)).thenAccept(stays -> {
                if (!stays && !pauses(found.get(0))) {
                    events.remove(found.get(0).event);
                }
            });
        }
        turn.whenComplete((done, failure) -> {
            slow.forEach(found -> evaluating.remove(found.get(0).thread.uniqueID()));
            try {
                tell.run();
            } catch (VMDisconnectedException ended) {
                // Nothing is left to stop or to resume.
            }
        });
        return true;
    }

    private synchronized void note(Hit hit, Set<Long> seen) {
        long id = hit.thread.uniqueID();
        boolean all = hit.action == null || hit.action.all;
        hits.put(id, seen.add(id) ? all : all | hits.getOrDefault(id, false));
    }

    /** Whether a breakpoint that stops was hit by this thread, and the client has not been told yet. */
    public synchronized boolean stopsAt(long thread) {
        return hits.containsKey(thread);
    }

    // Paused in the moment of the hit, a thread stands there already, and nothing can be evaluated in one that was suspended twice.
    private synchronized boolean judges(Hit hit) {
        long id = hit.thread.uniqueID();
        Stop before = stops.get(id);
        if (before != null && "pause".equals(before.event.reason)) {
            return false;
        }
        evaluating.add(id);
        return true;
    }

    // A thread that is to pause stands well at a breakpoint, also at one that does not stop.
    private synchronized boolean pauses(Hit hit) {
        return pausing.remove(hit.thread.uniqueID()) && halted.add(hit.thread.uniqueID());
    }

    /** The next stop of this thread is one of the thread alone. */
    static void alone(IDebugAdapterContext context, ThreadReference thread) {
        BreakpointActions actions = of(context);
        synchronized (actions) {
            actions.hits.put(thread.uniqueID(), false);
        }
    }

    private void forget(long thread) {
        for (IBreakpoint point : context.getBreakpointManager().getBreakpoints()) {
            Action action = (Action) point.getProperty(ACTION);
            if (action != null) {
                action.forget(thread);
            }
        }
        for (Map<String, Action> actions : List.of(fields, methods, exceptions)) {
            actions.values().forEach(action -> action.forget(thread));
        }
        synchronized (this) {
            hits.remove(thread);
            steps.remove(thread);
            stops.remove(thread);
            pausing.remove(thread);
            halted.remove(thread);
        }
    }

    // One exception can be meant by several breakpoints: those of its class, of a base class and of any exception.
    private List<Hit> hits(DebugEvent told) {
        if (!(told.event instanceof ExceptionEvent)) {
            Hit hit = hit(told);
            return hit == null ? Collections.emptyList() : Collections.singletonList(hit);
        }
        List<Hit> found = new ArrayList<>();
        for (Action action : exceptions(((ExceptionEvent) told.event).exception())) {
            found.add(new Hit(told, action, null));
        }
        return found.isEmpty() ? Collections.singletonList(new Hit(told, null, null)) : found;
    }

    // The breakpoint of the user behind an event; the adapter has requests of its own too.
    private Hit hit(DebugEvent told) {
        Event event = told.event;
        if (event instanceof BreakpointEvent) {
            Object known = event.request().getProperty(ACTION);
            for (IBreakpoint point : known == null ? context.getBreakpointManager().getBreakpoints() : new IBreakpoint[] { (IBreakpoint) known }) {
                if (known != null || point.requests().contains(event.request())) {
                    event.request().putProperty(ACTION, point);
                    return new Hit(told, (Action) point.getProperty(ACTION), point.getProperty("id"));
                }
            }
            return new Hit(told, null, null);
        }
        if (event instanceof WatchpointEvent) {
            for (IWatchpoint point : context.getBreakpointManager().getWatchpoints()) {
                if (point.requests().contains(event.request())) {
                    return new Hit(told, fields.get(point.className() + "#" + point.fieldName()), point.getProperty("id"));
                }
            }
            return new Hit(told, null, null);
        }
        if (event instanceof MethodEntryEvent) {
            MethodEntryEvent entered = (MethodEntryEvent) event;
            for (IMethodBreakpoint point : context.getBreakpointManager().getMethodBreakpoints()) {
                if (point.requests().contains(event.request()) && point.methodName().equals(entered.method().name())
                        && point.className().equals(entered.location().declaringType().name())) {
                    return new Hit(told, methods.get(point.className() + "#" + point.methodName()), point.getProperty("id"));
                }
            }
        }
        return null;
    }

    private List<Action> exceptions(ObjectReference thrown) {
        Map<String, Action> known = exceptions;
        List<Action> found = new ArrayList<>();
        ReferenceType type = known.isEmpty() || thrown == null ? null : thrown.referenceType();
        while (type instanceof ClassType) {
            if (known.containsKey(type.name())) {
                found.add(known.get(type.name()));
            }
            type = ((ClassType) type).superclass();
        }
        if (known.containsKey("")) {
            found.add(known.get(""));
        }
        return found;
    }

    // The program stops when one of them says so.
    private CompletableFuture<Boolean> judged(List<Hit> found, Set<Long> seen) {
        CompletableFuture<Boolean> result = CompletableFuture.completedFuture(false);
        for (Hit hit : found) {
            result = result.thenCompose(before -> judged(hit).thenApply(stays -> {
                if (stays) {
                    note(hit, seen);
                }
                return before || stays;
            }));
        }
        return result;
    }

    private CompletableFuture<Boolean> judged(Hit hit) {
        if (hit.action.spent) {
            return CompletableFuture.completedFuture(false);
        }
        Rule condition = hit.action.condition;
        CompletableFuture<Boolean> met = condition == null ? CompletableFuture.completedFuture(true)
                : evaluated(condition, hit.thread, (value, failure) ->
                        !SetBreakpointsRequestHandler.handleEvaluationResult(context, hit.thread, condition, value, failure));
        return met.thenCompose(holds -> {
            if (!holds) {
                return CompletableFuture.completedFuture(false);
            }
            Rule log = hit.action.log;
            return (log == null || log.broken != null ? CompletableFuture.<String>completedFuture(null) : value(log, hit.thread))
                    .thenApply(text -> logged(hit, text));
        });
    }

    private interface Reading<T> {
        T read(Value value, Throwable failure);
    }

    private <T> CompletableFuture<T> evaluated(Rule asked, ThreadReference thread, Reading<T> reading) {
        IEvaluationProvider engine = context.getProvider(IEvaluationProvider.class);
        return engine.evaluateForBreakpoint(asked, thread).handle((value, failure) -> {
            try {
                return reading.read(value, failure instanceof java.util.concurrent.CompletionException && failure.getCause() != null
                        ? failure.getCause() : failure);
            } finally {
                engine.clearState(thread);
            }
        });
    }

    /** What an expression gives, as text. One that cannot be compiled is told once and left alone after that. */
    private CompletableFuture<String> value(Rule rule, ThreadReference thread) {
        Rule asked = rule.template != null || rule.bare ? rule : new Rule("\"\" + (" + rule.expression + "\n)", null) {
            @Override public void setCompiledExpression(long id, Object expression) { rule.compiled.put(id, expression); }
            @Override public Object getCompiledExpression(long id) { return rule.compiled.get(id); }
        };
        return evaluated(asked, thread, (value, failure) -> {
            if (failure == null) {
                return asked == rule ? shown(value) : value instanceof StringReference ? ((StringReference) value).value() : thrown(value);
            }
            if (failure instanceof VMDisconnectedException || failure.getCause() instanceof VMDisconnectedException) {
                return "";
            }
            boolean compiling = failure instanceof DebugException
                    && ((DebugException) failure).getErrorCode() == ErrorCode.EVALUATION_COMPILE_ERROR.getId();
            String reason = failure.getMessage() == null ? failure.getClass().getSimpleName() : failure.getMessage();
            if (compiling && asked != rule) {
                rule.compiled.clear();
                rule.bare = true;
                return null;
            }
            if (compiling) {
                rule.broken = reason;
            }
            return "Unable to evaluate " + (rule.template == null ? rule.expression : rule.template) + ": " + reason;
        }).thenCompose(text -> text == null ? value(rule, thread) : CompletableFuture.completedFuture(text));
    }

    private static String shown(Value value) {
        return value instanceof StringReference ? ((StringReference) value).value() : value instanceof VoidValue ? "" : String.valueOf(value);
    }

    // The evaluation answers with the exception that the expression has thrown.
    private static String thrown(Value value) {
        if (!(value instanceof ObjectReference)) {
            return String.valueOf(value);
        }
        ObjectReference exception = (ObjectReference) value;
        Field message = exception.referenceType().fieldByName("detailMessage");
        Value text = message == null ? null : exception.getValue(message);
        return exception.referenceType().name() + (text instanceof StringReference ? ": " + ((StringReference) text).value() : "");
    }

    /** Writes what the breakpoint logs and tells whether the program stops there. */
    private boolean logged(Hit hit, String value) {
        Action action = hit.action;
        StringBuilder text = new StringBuilder();
        String end = System.lineSeparator();
        if (action.hit) {
            text.append("Breakpoint reached at ").append(place(((LocatableEvent) hit.event.event).location())).append(end);
        }
        if (action.stack) {
            if (!action.hit) {
                text.append("Breakpoint reached").append(end);
            }
            for (String frame : frames(hit.thread)) {
                text.append("\tat ").append(frame).append(end);
            }
        }
        if (action.plain != null) {
            text.append(action.plain).append(end);
        }
        if (value != null && !value.isEmpty()) {
            text.append(value).append(end);
        }
        if (text.length() > 0) {
            server.sendEvent(Events.OutputEvent.createConsoleOutput(text.toString()));
        }
        if (action.once && !action.spent) {
            action.spent = true;
            if (hit.point instanceof Integer) {
                server.sendEvent(new Events.BreakpointEvent("removed", new Types.Breakpoint((Integer) hit.point, true)));
            }
        }
        return action.stops;
    }

    private static String place(Location location) {
        String source;
        try {
            source = location.sourceName();
        } catch (AbsentInformationException unknown) {
            source = null;
        }
        String where = location.method().isNative() ? "Native Method" : source == null ? "Unknown Source"
                : location.lineNumber() > 0 ? source + ":" + location.lineNumber() : source;
        return location.declaringType().name() + "." + location.method().name() + "(" + where + ")";
    }

    private static List<String> frames(ThreadReference thread) {
        List<String> result = new ArrayList<>();
        try {
            for (StackFrame frame : thread.frames(0, Math.min(MAX_FRAMES, thread.frameCount()))) {
                result.add(place(frame.location()));
            }
        } catch (IncompatibleThreadStateException | IndexOutOfBoundsException running) {
            return Collections.emptyList();
        }
        return result;
    }

    /**
     * The threads whose frames a change of their code may drop: those that were hit or stepped. The others stand only because the
     * whole program does, and what they have done of a method must not be done twice.
     */
    public synchronized List<ThreadReference> replaceable(List<ThreadReference> all) {
        if (stops.isEmpty()) {
            return all;
        }
        List<ThreadReference> own = new ArrayList<>();
        stops.values().forEach(stop -> own.add(stop.thread));
        held.forEach(stop -> own.add(stop.thread));
        return own;
    }

    // The stops. A thread that stands has a suspend count of one: expressions can be evaluated only in such a thread.

    private static final class Stop {
        final Events.StoppedEvent event;
        final ThreadReference thread;
        final boolean all;

        Stop(Events.StoppedEvent event, ThreadReference thread, boolean all) {
            this.event = event;
            this.thread = thread;
            this.all = all;
        }
    }

    private synchronized void stopped(Events.StoppedEvent event) {
        ThreadReference thread = event.allThreadsStopped ? null : thread(event.threadId);
        boolean paused = thread != null && "pause".equals(event.reason);
        if (paused && (halted.contains(event.threadId) || pausing.contains(event.threadId) && evaluating.contains(event.threadId))) {
            // It stands at a breakpoint already, and is told with that one, after its expression.
            release(thread);
            return;
        }
        paused |= halted.remove(event.threadId);
        pausing.remove(event.threadId);
        if (over) {
            return;
        }
        if (thread != null && goesOn(thread)) {
            // A request has let it go on from there before this stop was told.
            hits.remove(event.threadId);
            context.getThreadCache().removeEventThread(event.threadId);
            return;
        }
        if (paused && thread != null && (standing || stops.containsKey(event.threadId))) {
            // Something else has stopped it in the same moment.
            release(thread);
            return;
        }
        if (paused) {
            event.reason = "pause";
        }
        // Forced to the cursor, a thread passes the breakpoints of the user: what it has hit is the one that was set for it there.
        Boolean hit = "goto".equals(event.reason) ? null : hits.get(event.threadId);
        Boolean step = steps.remove(event.threadId);
        hits.remove(event.threadId);
        boolean stepped = STEP_REASONS.contains(String.valueOf(event.reason));
        if (running != null && (event.allThreadsStopped || running.thread == event.threadId)) {
            running.end();
        }
        if (thread == null) {
            // The adapter has suspended the whole program itself.
            if (event.allThreadsStopped && (!standing || !loans.isEmpty())) {
                stand(event.threadId);
                loans.clear();
                lowerStops();
            }
            tell(event);
            return;
        }
        // A frame that was dropped, or left by a change of its code, begins again without a request to step: it stands as it stood.
        // So does a thread that has hit several breakpoints at one place: all of them were noted for its first stop.
        Stop waiting = held(event.threadId);
        Stop before = waiting == null ? stops.get(event.threadId) : waiting;
        boolean all = stepped ? Boolean.TRUE.equals(hit) || (step == null ? before == null || before.all : step)
                : hit == null && before != null ? before.all : !Boolean.FALSE.equals(hit);
        Stop stop = new Stop(event, thread, all);
        boolean again = stepped && step == null && before != null && (standing || waiting == null && !all);
        try {
            if (again) {
                // The user waits for this one, and it stops nothing that does not stand yet.
                tell(stop);
            } else if (waiting != null || running != null && hit != null) {
                hold(stop);
            } else {
                show(stop);
            }
        } catch (ObjectCollectedException | IllegalThreadStateException gone) {
            tell(event);
        } catch (VMDisconnectedException ended) {
            // The end of the program is told on its own.
        }
        if (!standing && running == null) {
            showHeld();
        }
    }

    private static boolean goesOn(ThreadReference thread) {
        try {
            return thread.suspendCount() == 0;
        } catch (ObjectCollectedException | IllegalThreadStateException | VMDisconnectedException gone) {
            return false;
        }
    }

    private void show(Stop stop) {
        if (standing && !stops.containsKey(stop.event.threadId) && (!loans.isEmpty() || stop.thread.suspendCount() > 1)) {
            // It was hit while the program was being stopped; the client hears of it when the program goes on.
            hold(stop);
        } else {
            tell(stop);
        }
    }

    private void tell(Stop stop) {
        held.removeIf(before -> before.event.threadId == stop.event.threadId);
        if (stops.put(stop.event.threadId, stop) != null) {
            // It was stopped twice in one moment.
            lower(stop.thread);
        }
        if (stop.all && !standing) {
            machine().suspend();
            stand(stop.event.threadId);
            lowerStops();
            if (running != null) {
                running.end();
            }
        }
        stop.event.allThreadsStopped = standing;
        tell(stop.event);
    }

    private void tell(Events.StoppedEvent event) {
        told++;
        server.sendEvent(event);
    }

    // The stop of this thread, which is told next, is one of the whole program.
    private void stand(long thread) {
        standing = true;
        stopper = thread;
        cause = told + 1;
    }

    private Stop held(long thread) {
        return held.stream().filter(stop -> stop.event.threadId == thread).findFirst().orElse(null);
    }

    // A thread is here once and not among those that were told, as it is raised and lowered once for each stop.
    private void hold(Stop stop) {
        lower(stop.thread);
        stops.remove(stop.event.threadId);
        held.removeIf(before -> before.event.threadId == stop.event.threadId);
        held.add(stop);
    }

    private void showHeld() {
        List<Stop> waiting = new ArrayList<>(held);
        held.clear();
        for (Stop stop : waiting) {
            try {
                // The first one can stop the program again.
                if (standing) {
                    hold(stop);
                } else {
                    show(stop);
                }
            } catch (ObjectCollectedException | IllegalThreadStateException | VMDisconnectedException gone) {
                // The thread has ended.
            }
        }
    }

    /**
     * A step that the whole program makes. It ends in the thread it began in, and the steps after it go on there: what another
     * thread hits meanwhile is told when the program is resumed. A step that takes long may wait for that very thread, or it
     * never ends, so such a stop is told after a moment.
     */
    private final class Step implements Runnable {
        final long thread;
        private final ScheduledFuture<?> clock = CLOCK.schedule(this, STEP_MILLIS, TimeUnit.MILLISECONDS);

        Step(long thread) {
            this.thread = thread;
        }

        @Override
        public void run() {
            synchronized (BreakpointActions.this) {
                if (running == this) {
                    running = null;
                    showHeld();
                }
            }
        }

        void end() {
            clock.cancel(false);
            running = null;
        }
    }

    private static void lower(ThreadReference thread) {
        try {
            for (int count = thread.suspendCount(); count > 1; count--) {
                thread.resume();
            }
        } catch (ObjectCollectedException | IllegalThreadStateException gone) {
            // The thread has ended.
        }
    }

    private static void release(ThreadReference thread) {
        try {
            thread.resume();
        } catch (ObjectCollectedException | IllegalThreadStateException gone) {
            // The thread has ended.
        }
    }

    private static void raise(ThreadReference thread) {
        try {
            thread.suspend();
        } catch (ObjectCollectedException | IllegalThreadStateException gone) {
            // The thread has ended.
        }
    }

    // After the whole program was suspended: once for each, as a thread that evaluates an expression has to go on until that has ended.
    private void lowerStops() {
        stops.values().forEach(stop -> release(stop.thread));
        held.forEach(stop -> release(stop.thread));
    }

    // Before the whole program goes on: the threads that were hit stay as they are.
    private void raiseStops() {
        stops.values().forEach(stop -> raise(stop.thread));
        held.forEach(stop -> raise(stop.thread));
    }

    private static final ScheduledExecutorService CLOCK = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "Breakpoint actions");
        thread.setDaemon(true);
        return thread;
    });

    /**
     * An expression, or the text of a value, can need a thread that stands: for a lock that it holds, or for its answer. When a
     * request is still running code of the program after a moment, the other threads go on until it has come to its end.
     */
    private final class Loan implements Runnable {
        private final ScheduledFuture<?> clock = CLOCK.scheduleWithFixedDelay(this, 300, 300, TimeUnit.MILLISECONDS);
        private boolean over;

        @Override
        public void run() {
            synchronized (BreakpointActions.this) {
                if (over || !standing || loans.contains(this) || !(evaluates(stops.values()) || evaluates(held))) {
                    return;
                }
                if (loans.isEmpty()) {
                    raiseStops();
                    machine().resume();
                }
                loans.add(this);
            }
        }

        void end() {
            clock.cancel(false);
            synchronized (BreakpointActions.this) {
                over = true;
                if (loans.remove(this) && loans.isEmpty()) {
                    takeBack();
                }
            }
        }
    }

    // A thread that was hit runs only while something is evaluated in it.
    private static boolean evaluates(java.util.Collection<Stop> stops) {
        for (Stop stop : stops) {
            try {
                if (stop.thread.suspendCount() == 0) {
                    return true;
                }
            } catch (ObjectCollectedException | IllegalThreadStateException gone) {
                // The thread has ended.
            }
        }
        return false;
    }

    private void takeBack() {
        loans.clear();
        try {
            machine().suspend();
            lowerStops();
        } catch (VMDisconnectedException ended) {
            // Nothing is left to stop.
        }
    }

    private CompletableFuture<Messages.Response> lending(Messages.Request request,
            Function<Messages.Request, CompletableFuture<Messages.Response>> next) {
        // Also while the program runs: another thread can stop it before the answer is there.
        Loan loan = new Loan();
        try {
            return next.apply(request).whenComplete((response, failure) -> loan.end());
        } catch (RuntimeException failure) {
            loan.end();
            throw failure;
        }
    }

    private VirtualMachine machine() {
        return context.getDebugSession().getVM();
    }

    private ThreadReference thread(long id) {
        ThreadReference thread = context.getThreadCache().getThread(id);
        return thread != null || context.getDebugSession() == null ? thread : DebugUtility.getThread(context.getDebugSession(), id);
    }

    CompletableFuture<Messages.Response> around(Messages.Request request,
            Function<Messages.Request, CompletableFuture<Messages.Response>> next) {
        connect();
        String command = request.command == null ? "" : request.command;
        if (EXCEPTIONS.equals(command)) {
            readExceptions(request.arguments);
            return CompletableFuture.completedFuture(response(request));
        }
        read(command, request.arguments);
        boolean resumes = "continue".equals(command);
        if ("continueAll".equals(command)) {
            forgetStops();
        }
        if (context.getDebugSession() == null || context.isVmTerminated()) {
            return next.apply(request);
        }
        long id = number(request.arguments, "threadId", 0);
        if ("pause".equals(command)) {
            return paused(id, request, next);
        }
        if (!resumes && !STEPS.contains(command)) {
            return lending(request, next);
        }
        ThreadReference thread = thread(id);
        if (thread == null) {
            if (resumes) {
                forgetStops();
            }
            return next.apply(request);
        }
        Turn turn;
        synchronized (this) {
            Stop before = stops.get(id);
            // What another thread has stopped since the key was pressed keeps standing: the client says how many stops it knew then.
            boolean late = standing && stopper != id && number(request.arguments, "rocketbrainStops", told) < cause;
            // Without a stop that was told it is on its way, also when it stands for a moment at a breakpoint that does not stop.
            if (before == null && (late || !standing)) {
                return unasked(request, resumes, thread);
            }
            boolean all = standing && !late;
            // A thread that is still on its way refuses a second step, which must not take the place of the first.
            turn = new Turn(id, thread, resumes, before, all, late, !resumes && !steps.containsKey(id));
            if (all) {
                leave(id, thread);
            } else {
                stops.remove(id);
            }
            if (!resumes) {
                begin(turn, all);
            }
        }
        CompletableFuture<Messages.Response> answer;
        try {
            answer = next.apply(request);
        } catch (RuntimeException failure) {
            stay(turn);
            throw failure;
        }
        return answer.whenComplete((response, failure) -> {
            if (failure != null || !response.success) {
                stay(turn);
            } else {
                left(turn, response);
            }
        });
    }

    /** One request to go on: how its thread stood before, and what was begun for it. */
    private static final class Turn {
        final long id;
        final ThreadReference thread;
        final boolean resumes;
        final Stop before;
        final boolean all;
        final boolean late;
        final boolean first;
        Step step;

        Turn(long id, ThreadReference thread, boolean resumes, Stop before, boolean all, boolean late, boolean first) {
            this.id = id;
            this.thread = thread;
            this.resumes = resumes;
            this.before = before;
            this.all = all;
            this.late = late;
            this.first = first;
        }
    }

    private void begin(Turn turn, boolean all) {
        if (all) {
            steps.put(turn.id, true);
            turn.step = new Step(turn.id);
            running = turn.step;
        } else {
            steps.putIfAbsent(turn.id, false);
        }
    }

    private static long number(JsonObject from, String name, long none) {
        JsonElement value = from == null ? null : from.get(name);
        return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isNumber() ? value.getAsLong() : none;
    }

    private static Messages.Response response(Messages.Request request) {
        Messages.Response response = new Messages.Response();
        response.request_seq = request.seq;
        response.command = request.command;
        response.success = true;
        return response;
    }

    // The thread was running when the key was pressed. It stays as it is, also when another one has stopped the program since.
    private CompletableFuture<Messages.Response> unasked(Messages.Request request, boolean resumes, ThreadReference thread) {
        Messages.Response response = response(request);
        if (resumes) {
            response.body = new Responses.ContinueResponseBody(false);
            tellAgain();
            return CompletableFuture.completedFuture(response);
        }
        return AdapterUtils.createAsyncErrorResponse(response, ErrorCode.STEP_FAILURE,
                String.format("Failed to step because the thread '%s' was not suspended.", thread.name()));
    }

    /**
     * The adapter does nothing for a thread that stands, and one that passes breakpoints which do not stop stands most of the
     * time. So it is asked again until the thread has stopped, there or on its way.
     */
    private CompletableFuture<Messages.Response> paused(long id, Messages.Request request,
            Function<Messages.Request, CompletableFuture<Messages.Response>> next) {
        ThreadReference thread = thread(id);
        synchronized (this) {
            if (thread != null && !standing && !stops.containsKey(id) && held(id) == null) {
                pausing.add(id);
            }
        }
        if (evaluating.contains(id)) {
            pauseSoon(id, request, next, PAUSE_TRIES);
            return CompletableFuture.completedFuture(response(request));
        }
        return next.apply(request).whenComplete((response, failure) -> pauseSoon(id, request, next, PAUSE_TRIES));
    }

    private void pauseSoon(long id, Messages.Request request,
            Function<Messages.Request, CompletableFuture<Messages.Response>> next, int tries) {
        CLOCK.schedule(() -> {
            synchronized (this) {
                if (!pausing.contains(id)) {
                    return;
                }
                if (tries == 1) {
                    pausing.remove(id);
                }
            }
            // The expression of a breakpoint comes to its end first, if it does.
            if (tries == 1 || !evaluating.contains(id)) {
                next.apply(request);
            }
            if (tries > 1) {
                pauseSoon(id, request, next, tries - 1);
            }
        }, PAUSE_MILLIS, TimeUnit.MILLISECONDS);
    }

    // Nothing is told of a program that has ended.
    private synchronized void end() {
        over = true;
        forgetStops();
    }

    private synchronized void forgetStops() {
        pausing.clear();
        halted.clear();
        stops.clear();
        held.clear();
        hits.clear();
        steps.clear();
        loans.clear();
        standing = false;
        if (running != null) {
            running.end();
        }
    }

    // The other threads go on before the one of the request, which the adapter resumes itself.
    private void leave(long id, ThreadReference thread) {
        stops.remove(id);
        if (!standing) {
            return;
        }
        if (!loans.isEmpty()) {
            takeBack();
        }
        held.removeIf(stop -> stop.event.threadId == id);
        for (Iterator<Stop> all = stops.values().iterator(); all.hasNext();) {
            Stop stop = all.next();
            if (stop.all) {
                all.remove();
                context.getThreadCache().removeEventThread(stop.event.threadId);
                context.getThreadCache().clearThreadStoppedState(stop.event.threadId);
            }
        }
        raise(thread);
        raiseStops();
        machine().resume();
        standing = false;
        context.getStackFrameManager().clearStackFrames();
    }

    private synchronized void left(Turn turn, Messages.Response response) {
        boolean all = turn.all;
        try {
            boolean goesOn = !turn.thread.isSuspended();
            if (goesOn && stops.containsKey(turn.id)) {
                // It had come to its next stop before the request came to it, and goes on from there.
                all = standing && stopper == turn.id;
                if (all) {
                    leave(turn.id, turn.thread);
                } else {
                    stops.remove(turn.id);
                }
                if (!turn.resumes) {
                    begin(turn, all);
                }
            }
            // It can stand already at the next breakpoint, which may let it go on.
            if (standing && (goesOn || turn.late && !stops.containsKey(turn.id) && held(turn.id) == null)) {
                // Another thread has stopped the program, and this one with it.
                raise(turn.thread);
                if (turn.late) {
                    tellAgain();
                }
            }
        } catch (ObjectCollectedException | IllegalThreadStateException gone) {
            // The thread has ended.
        } catch (VMDisconnectedException ended) {
            return;
        }
        if (turn.resumes && all) {
            if (response.body instanceof Responses.ContinueResponseBody) {
                ((Responses.ContinueResponseBody) response.body).allThreadsContinued = true;
            }
            if (!standing && !stops.isEmpty()) {
                // Threads that were stopped on their own before stay where they are.
                server.sendEvent(new Events.ContinuedEvent(turn.id, true));
                stops.values().forEach(stop -> {
                    stop.event.allThreadsStopped = false;
                    tell(stop.event);
                });
            }
            showHeld();
        }
    }

    // The client takes the thread of its request for a running one, and hears again that all stand.
    private void tellAgain() {
        Stop stop = standing ? stops.get(stopper) : null;
        if (stop != null) {
            tell(stop.event);
        }
    }

    // The request has failed, so everything stands, or goes on, as before.
    private synchronized void stay(Turn turn) {
        if (turn.first) {
            steps.remove(turn.id);
        }
        if (running != null && running == turn.step) {
            running.end();
        }
        try {
            if (turn.all && !standing) {
                machine().suspend();
                standing = true;
                lower(turn.thread);
                lowerStops();
            }
        } catch (VMDisconnectedException ended) {
            return;
        }
        if (turn.before != null) {
            stops.put(turn.id, turn.before);
        }
    }

    private void connect() {
        if (hub == null && context.getDebugSession() != null && context.getDebugSession().getEventHub() instanceof EventHub) {
            hub = (EventHub) context.getDebugSession().getEventHub();
            hub.actions(this);
        }
    }
}
