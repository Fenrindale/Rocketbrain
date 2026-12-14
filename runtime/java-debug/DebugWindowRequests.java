package com.microsoft.java.debug.core.adapter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.microsoft.java.debug.core.adapter.variables.StackFrameReference;
import com.microsoft.java.debug.core.protocol.Messages;
import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.BooleanType;
import com.sun.jdi.BooleanValue;
import com.sun.jdi.ByteType;
import com.sun.jdi.CharType;
import com.sun.jdi.CharValue;
import com.sun.jdi.ClassNotLoadedException;
import com.sun.jdi.DoubleType;
import com.sun.jdi.Field;
import com.sun.jdi.FloatType;
import com.sun.jdi.IncompatibleThreadStateException;
import com.sun.jdi.IntegerType;
import com.sun.jdi.InvalidTypeException;
import com.sun.jdi.LocalVariable;
import com.sun.jdi.Location;
import com.sun.jdi.LongType;
import com.sun.jdi.Method;
import com.sun.jdi.ObjectCollectedException;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.PrimitiveType;
import com.sun.jdi.PrimitiveValue;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.ShortType;
import com.sun.jdi.StackFrame;
import com.sun.jdi.ThreadGroupReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.Type;
import com.sun.jdi.Value;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.VoidType;

/** What the Debug tool window shows of a Java program beside the standard answers of the adapter. */
final class DebugWindowRequests {
    static final String COMMAND = "rocketbrain/debugWindow";
    private static final int MAX_THREADS = 1024;
    private static final int MAX_FRAMES = 1024;
    private static final int MAX_FIELDS = 512;

    private DebugWindowRequests() { }

    static CompletableFuture<Messages.Response> dispatch(Messages.Request request, Messages.Response response, IDebugAdapterContext context) {
        if (!COMMAND.equals(request.command)) {
            return null;
        }
        if (context.isVmTerminated() || context.getLaunchMode() != LaunchMode.DEBUG || context.getDebugSession() == null || request.arguments == null) {
            return error(response, "The Java program is not being debugged.");
        }
        JsonObject args = request.arguments;
        String action = text(args, "action");
        return CompletableFuture.supplyAsync(() -> {
            try {
                VirtualMachine vm = context.getDebugSession().getVM();
                switch (action == null ? "" : action) {
                    case "threads":
                        response.body = Map.of("threads", threads(vm, false));
                        return response;
                    case "dump":
                        // The threads of one moment: what runs waits until the frames are read.
                        vm.suspend();
                        try {
                            response.body = Map.of("threads", threads(vm, true));
                        } finally {
                            vm.resume();
                        }
                        return response;
                    case "frames":
                        response.body = Map.of("frames", frames(thread(vm, number(args, "threadId"))));
                        return response;
                    case "frame":
                        response.body = frame(context, reference(args, context));
                        return response;
                    case "forceReturn":
                        forceReturn(context, reference(args, context), text(args, "expression"));
                        response.body = Map.of();
                        return response;
                    case "throw":
                        throwing(context, reference(args, context), text(args, "expression"));
                        response.body = Map.of();
                        return response;
                    default:
                        return failed(response, "Unknown request of the Debug window.");
                }
            } catch (ExecutionException failure) {
                return failed(response, reason(failure.getCause() == null ? failure : failure.getCause()));
            } catch (InterruptedException failure) {
                Thread.currentThread().interrupt();
                return failed(response, "The request was interrupted.");
            } catch (Exception failure) {
                return failed(response, reason(failure));
            }
        });
    }

    private static List<Map<String, Object>> threads(VirtualMachine vm, boolean stacks) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (ThreadReference thread : vm.allThreads()) {
            if (result.size() >= MAX_THREADS) {
                break;
            }
            try {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("id", thread.uniqueID());
                item.put("name", thread.name());
                ThreadGroupReference group = thread.threadGroup();
                item.put("group", group == null ? "" : group.name());
                item.put("state", state(thread.status()));
                Value daemon = field(thread, "daemon");
                item.put("daemon", daemon instanceof BooleanValue && ((BooleanValue) daemon).value());
                if (stacks) {
                    item.put("priority", count(field(thread, "priority")));
                    item.put("number", count(field(thread, "tid")));
                    item.put("frames", frames(thread));
                }
                result.add(item);
            } catch (ObjectCollectedException gone) {
                // The thread ended while the list was read.
            }
        }
        return result;
    }

    private static String state(int status) {
        switch (status) {
            case ThreadReference.THREAD_STATUS_RUNNING: return "RUNNING";
            case ThreadReference.THREAD_STATUS_SLEEPING: return "SLEEPING";
            case ThreadReference.THREAD_STATUS_MONITOR: return "MONITOR";
            case ThreadReference.THREAD_STATUS_WAIT: return "WAIT";
            case ThreadReference.THREAD_STATUS_NOT_STARTED: return "NOT_STARTED";
            case ThreadReference.THREAD_STATUS_ZOMBIE: return "ZOMBIE";
            default: return "UNKNOWN";
        }
    }

    private static long count(Value value) {
        return value instanceof PrimitiveValue ? ((PrimitiveValue) value).longValue() : 0;
    }

    private static Value field(ThreadReference thread, String name) {
        // Since JDK 19 a holder has most of what a thread had itself.
        ObjectReference owner = thread;
        Field field = owner.referenceType().fieldByName(name);
        if (field == null) {
            Field holder = owner.referenceType().fieldByName("holder");
            Value value = holder == null || holder.isStatic() ? null : owner.getValue(holder);
            if (!(value instanceof ObjectReference)) {
                return null;
            }
            owner = (ObjectReference) value;
            field = owner.referenceType().fieldByName(name);
        }
        return field == null || field.isStatic() ? null : owner.getValue(field);
    }

    private static List<Map<String, Object>> frames(ThreadReference thread) {
        List<Map<String, Object>> result = new ArrayList<>();
        if (thread == null || !thread.isSuspended()) {
            return result;
        }
        try {
            for (StackFrame frame : thread.frames(0, Math.min(MAX_FRAMES, thread.frameCount()))) {
                Location location = frame.location();
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("type", location.declaringType().name());
                item.put("method", location.method().name());
                item.put("line", location.lineNumber());
                item.put("native", location.method().isNative());
                try {
                    item.put("file", location.sourceName());
                } catch (AbsentInformationException unknown) {
                    item.put("file", "");
                }
                result.add(item);
            }
        } catch (IncompatibleThreadStateException | IndexOutOfBoundsException running) {
            return result;
        }
        return result;
    }

    private static Map<String, Object> frame(IDebugAdapterContext context, StackFrameReference reference) throws IncompatibleThreadStateException {
        StackFrame frame = reference.getThread().frame(reference.getDepth());
        Method method = frame.location().method();
        ReferenceType type = frame.location().declaringType();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("type", type.name());
        result.put("method", method.name());
        result.put("static", method.isStatic());
        result.put("returns", method.returnTypeName());
        result.put("depth", reference.getDepth());
        result.put("last", reference.getDepth() + 1 >= reference.getThread().frameCount());
        result.put("canReturn", reference.getDepth() == 0 && !method.isNative() && context.getDebugSession().getVM().canForceEarlyReturn());
        List<String> parameters = new ArrayList<>();
        try {
            for (LocalVariable parameter : method.arguments()) {
                parameters.add(parameter.name());
            }
        } catch (AbsentInformationException compiledWithoutNames) {
            parameters.clear();
        }
        result.put("parameters", parameters);
        int first = Integer.MAX_VALUE;
        int last = -1;
        try {
            for (Location location : method.allLineLocations()) {
                first = Math.min(first, location.lineNumber());
                last = Math.max(last, location.lineNumber());
            }
        } catch (AbsentInformationException compiledWithoutLines) {
            last = -1;
        }
        result.put("first", last < 0 ? -1 : first);
        result.put("end", last);
        List<Map<String, Object>> fields = new ArrayList<>();
        for (Field field : type.visibleFields()) {
            if (field.isSynthetic() || fields.size() >= MAX_FIELDS) {
                continue;
            }
            fields.add(Map.of("name", field.name(), "static", field.isStatic(), "own", field.declaringType().equals(type)));
        }
        result.put("fields", fields);
        return result;
    }

    private static void forceReturn(IDebugAdapterContext context, StackFrameReference reference, String expression) throws Exception {
        ThreadReference thread = reference.getThread();
        if (reference.getDepth() != 0) {
            throw new IllegalArgumentException("Only the method on top of the stack can return.");
        }
        Method method = thread.frame(0).location().method();
        VirtualMachine vm = thread.virtualMachine();
        Value value;
        if ("void".equals(method.returnTypeName())) {
            value = vm.mirrorOfVoid();
        } else {
            if (expression == null || expression.trim().isEmpty()) {
                throw new IllegalArgumentException("Enter the value to return.");
            }
            value = convert(vm, evaluate(context, reference, expression), returnType(method));
        }
        try {
            thread.forceEarlyReturn(value);
        } catch (InvalidTypeException wrong) {
            throw new IllegalArgumentException("The method returns " + method.returnTypeName() + ".");
        }
    }

    private static Type returnType(Method method) {
        try {
            return method.returnType();
        } catch (ClassNotLoadedException unknown) {
            return null;
        }
    }

    private static Value convert(VirtualMachine vm, Value value, Type type) {
        if (type instanceof VoidType || !(type instanceof PrimitiveType) || value == null || value.type().equals(type)) {
            return value;
        }
        Value plain = value;
        if (plain instanceof ObjectReference) {
            // A boxed value gives what it holds.
            Field held = ((ObjectReference) plain).referenceType().fieldByName("value");
            plain = held == null || held.isStatic() ? null : ((ObjectReference) plain).getValue(held);
        }
        if (!(plain instanceof PrimitiveValue) || (type instanceof BooleanType) != (plain instanceof BooleanValue)) {
            throw new IllegalArgumentException("The method returns " + type.name() + ".");
        }
        PrimitiveValue number = (PrimitiveValue) plain;
        if (type instanceof BooleanType) {
            return plain;
        } else if (type instanceof IntegerType) {
            return vm.mirrorOf(number.intValue());
        } else if (type instanceof LongType) {
            return vm.mirrorOf(number.longValue());
        } else if (type instanceof DoubleType) {
            return vm.mirrorOf(number.doubleValue());
        } else if (type instanceof FloatType) {
            return vm.mirrorOf(number.floatValue());
        } else if (type instanceof ShortType) {
            return vm.mirrorOf(number.shortValue());
        } else if (type instanceof ByteType) {
            return vm.mirrorOf(number.byteValue());
        } else if (type instanceof CharType) {
            return plain instanceof CharValue ? plain : vm.mirrorOf(number.charValue());
        }
        return plain;
    }

    private static void throwing(IDebugAdapterContext context, StackFrameReference reference, String expression) throws Exception {
        if (expression == null || expression.trim().isEmpty()) {
            throw new IllegalArgumentException("Enter the exception to throw.");
        }
        Value value = evaluate(context, reference, expression);
        if (!(value instanceof ObjectReference) || !isThrowable((ObjectReference) value)) {
            throw new IllegalArgumentException("The expression does not give an exception.");
        }
        reference.getThread().stop((ObjectReference) value);
    }

    private static boolean isThrowable(ObjectReference value) {
        ReferenceType type = value.referenceType();
        if (!(type instanceof com.sun.jdi.ClassType)) {
            return false;
        }
        for (com.sun.jdi.ClassType current = (com.sun.jdi.ClassType) type; current != null; current = current.superclass()) {
            if ("java.lang.Throwable".equals(current.name())) {
                return true;
            }
        }
        return false;
    }

    private static Value evaluate(IDebugAdapterContext context, StackFrameReference reference, String expression) throws Exception {
        IEvaluationProvider engine = context.getProvider(IEvaluationProvider.class);
        Value value = engine.evaluate(expression, reference.getThread(), reference.getDepth()).get();
        if (value instanceof ObjectReference) {
            // Kept alive until the method returns it or throws it.
            try {
                ((ObjectReference) value).disableCollection();
            } catch (ObjectCollectedException gone) {
                throw new IllegalArgumentException("The value is gone. Try again.");
            }
        }
        // The evaluation let the thread run, so the frames are read again.
        context.getStackFrameManager().reloadStackFrames(reference.getThread());
        return value;
    }

    private static StackFrameReference reference(JsonObject args, IDebugAdapterContext context) {
        Long id = number(args, "frameId");
        Object found = id == null ? null : context.getRecyclableIdPool().getObjectById(id.intValue());
        if (!(found instanceof StackFrameReference) || !((StackFrameReference) found).getThread().isSuspended()) {
            throw new IllegalArgumentException("The program moved on. Choose the frame again.");
        }
        return (StackFrameReference) found;
    }

    private static ThreadReference thread(VirtualMachine vm, Long id) {
        if (id != null) {
            for (ThreadReference thread : vm.allThreads()) {
                if (thread.uniqueID() == id) {
                    return thread;
                }
            }
        }
        return null;
    }

    private static String text(JsonObject args, String key) {
        JsonElement node = args.get(key);
        return node != null && node.isJsonPrimitive() && node.getAsJsonPrimitive().isString() ? node.getAsString() : null;
    }

    private static Long number(JsonObject args, String key) {
        JsonElement node = args.get(key);
        return node != null && node.isJsonPrimitive() && node.getAsJsonPrimitive().isNumber() ? node.getAsLong() : null;
    }

    private static String reason(Throwable failure) {
        String message = failure.getMessage();
        return message == null || message.isEmpty() ? failure.getClass().getSimpleName() : message;
    }

    private static Messages.Response failed(Messages.Response response, String message) {
        AdapterUtils.setErrorResponse(response, ErrorCode.UNKNOWN_FAILURE, message);
        return response;
    }

    private static CompletableFuture<Messages.Response> error(Messages.Response response, String message) {
        return CompletableFuture.completedFuture(failed(response, message));
    }
}
