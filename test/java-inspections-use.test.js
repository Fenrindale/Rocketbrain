'use strict';

const { inspectionCases } = require('./helpers/java-inspection-cases');

/** One line of a method, with what stands around it. */
const line = (id, code, fixes, more = {}) => {
  const head = more.head ?? '', whole = text => `${head}class A {\n    ${more.members ? `${more.members}\n    ` : ''}void run(${more.given ?? ''}) throws Exception {\n        ${text}\n    }\n}\n`, { options } = more;
  return { id, name: code, code: whole(code), ...options ? { options } : {}, ...fixes ? { fixes: Object.fromEntries(Object.entries(fixes).map(([name, text]) => [name, whole(text)])) } : {} };
};
const list = 'import java.util.*;\n\n';

inspectionCases('calls that hardly do what they say', [
  line('ClassGetClass', 'Object name = type.«getClass»().getName();', { "Remove 'getClass()' call": 'Object name = type.getName();', "Replace with 'Class.class'": 'Object name = Class.class.getName();' }, { given: 'Class<?> type' }),
  line('ClassGetClass', 'Object name = type.getClass();', undefined, { given: 'Object type' }),
  line('NewStringBufferWithCharArgument', "Object text = new «StringBuilder»('x').append(1);", { 'Replace char argument with String literal': 'Object text = new StringBuilder("x").append(1);' }),
  line('NewStringBufferWithCharArgument', 'Object text = new StringBuilder("x").append(1);'),
  line('OptionalOfNullableMisuse', 'Object one = Optional.ofNullable(«"a"»);', { "Replace with '.of()'": 'Object one = Optional.of("a");' }, { head: list }),
  line('OptionalOfNullableMisuse', 'Object one = Optional.ofNullable(text);', undefined, { head: list, given: 'String text' }),
  line('OptionalOfNullableMisuse', 'Object one = Optional.ofNullable(«made()»);', { "Replace with '.of()'": 'Object one = Optional.of(made());' }, { head: list, members: 'private String made() { return "a"; }' }),
  line('OptionalOfNullableMisuse', 'Object one = Optional.ofNullable(made());', undefined, { head: list, members: 'String made() { return "a"; }' }),
  line('ScheduledThreadPoolExecutorWithZeroCoreThreads', 'Object pool = new ScheduledThreadPoolExecutor(«0»);', undefined, { head: 'import java.util.concurrent.*;\n\n' }),
  line('ScheduledThreadPoolExecutorWithZeroCoreThreads', 'Object pool = new ScheduledThreadPoolExecutor(1);', undefined, { head: 'import java.util.concurrent.*;\n\n' }),
  line('SortedCollectionWithNonComparableKeys', 'Set<Thread> all = «new TreeSet<>()»;', undefined, { head: list }),
  line('SortedCollectionWithNonComparableKeys', 'Set<String> all = new TreeSet<>();', undefined, { head: list }),
  line('StringConcatenationInFormatCall', 'String text = String.format(«"%d of " + name», 1);', undefined, { given: 'String name' }),
  line('StringConcatenationInFormatCall', 'String text = String.format("%d of " + "all", 1);'),
  line('StringConcatenationInMessageFormatCall', 'String text = java.text.MessageFormat.format(«"{0} of " + name», 1);', { 'Replace concatenation with separate argument': 'String text = java.text.MessageFormat.format("{0} of {1}", 1, name);' }, { given: 'String name' }),
  line('StringConcatenationInMessageFormatCall', 'String text = java.text.MessageFormat.format("{0} of {1}", 1, name);', undefined, { given: 'String name' }),
  line('StringEqualsCharSequence', 'boolean same = text.«equals»(built);', { "Replace with 'contentEquals()'": 'boolean same = text.contentEquals(built);' }, { given: 'String text, StringBuilder built' }),
  line('StringEqualsCharSequence', 'boolean same = text.equals(built);', undefined, { given: 'String text, Object built' }),
  line('SuspiciousArrayMethodCall', 'int at = Arrays.binarySearch(names, «1»);', undefined, { head: list, given: 'String[] names' }),
  line('SuspiciousArrayMethodCall', 'int at = Arrays.binarySearch(names, "a");', undefined, { head: list, given: 'String[] names' }),
  line('SuspiciousSystemArraycopy', 'System.arraycopy(«from», 0, to, 0, 1);', undefined, { given: 'String from, String[] to' }),
  line('SuspiciousSystemArraycopy', 'System.arraycopy(from, 0, to, 0, 1);', undefined, { given: 'String[] from, Object[] to' }),
  line('SuspiciousTernaryOperatorInVarargsCall', 'show(on ? «1» : numbers);', { "Replace with 'new Object[]{1}'": 'show(on ? new Object[]{1} : numbers);' }, { members: 'void show(Object... all) { }', given: 'boolean on, Object[] numbers' }),
  line('SuspiciousTernaryOperatorInVarargsCall', 'show(on ? 1 : 2);', undefined, { members: 'void show(Object... all) { }', given: 'boolean on' }),
  line('SuspiciousToArrayCall', 'Object[] all = numbers.toArray(«new String[0]»);', { "Replace with 'new Integer[0]'": 'Object[] all = numbers.toArray(new Integer[0]);' }, { head: list, given: 'List<Integer> numbers' }),
  line('SuspiciousToArrayCall', 'Object[] all = numbers.toArray(new Number[0]);', undefined, { head: list, given: 'List<Integer> numbers' }),
  line('SuspiciousDateFormat', 'Object form = new java.text.SimpleDateFormat("«YYYY»-MM-dd");', { "Replace 'YYYY' with 'yyyy'": 'Object form = new java.text.SimpleDateFormat("yyyy-MM-dd");' }),
  line('SuspiciousDateFormat', 'Object form = new java.text.SimpleDateFormat("yyyy-MM-dd");'),
]);

inspectionCases('statements that mislead', [
  line('SuspiciousIndentAfterControlStatement', 'if (on) one();\n«            »two();', undefined, { members: 'void one() { }\n    void two() { }', given: 'boolean on' }),
  line('SuspiciousIndentAfterControlStatement', 'if (on) one();\n        two();', undefined, { members: 'void one() { }\n    void two() { }', given: 'boolean on' }),
  { id: 'SuspiciousIndentAfterControlStatement', name: 'an if in the middle of a line says nothing about the next one', code: 'class A {\n    int run(int n, boolean on) {\n        switch (n) {\n        case 1: if (on) n++;\n                break;\n        }\n        return n;\n    }\n}\n' },
  line('SuspiciousIntegerDivAssignment', 'double share = 2; «share *= one / two»;', { 'Cast to double': 'double share = 2; share *= (double) one / two;' }, { given: 'int one, int two' }),
  line('SuspiciousIntegerDivAssignment', 'double share = 2; share *= one / 2.0;', undefined, { given: 'int one' }),
  line('SuspiciousListRemoveInLoop', 'for (int i = 0; i < all.size(); i++) if (all.get(i) == null) all.«remove»(i);', undefined, { head: list, given: 'List<String> all' }),
  line('SuspiciousListRemoveInLoop', 'for (int i = all.size() - 1; i >= 0; i--) if (all.get(i) == null) all.remove(i);', undefined, { head: list, given: 'List<String> all' }),
  { id: 'SuspiciousReturnByteInputStream', name: 'a byte below 0', code: 'class A extends java.io.InputStream {\n    byte[] all; int at;\n    @Override public int read() { return «all[at++]»; }\n}\n', fixes: { 'Convert to an unsigned byte': 'class A extends java.io.InputStream {\n    byte[] all; int at;\n    @Override public int read() { return all[at++] & 0xFF; }\n}\n' } },
  { id: 'SuspiciousReturnByteInputStream', name: 'the end of the stream stays -1', code: 'class A extends java.io.InputStream {\n    byte[] all; int at;\n    @Override public int read() { return «at == all.length ? -1 : all[at++]»; }\n}\n', fixes: { 'Convert to an unsigned byte': 'class A extends java.io.InputStream {\n    byte[] all; int at;\n    @Override public int read() { return at == all.length ? -1 : all[at++] & 0xFF; }\n}\n' } },
  { id: 'SuspiciousReturnByteInputStream', name: 'a byte without its sign', code: 'class A extends java.io.InputStream {\n    byte[] all; int at;\n    @Override public int read() { return at == all.length ? -1 : all[at++] & 255; }\n}\n' },
  line('TextLabelInSwitchStatement', 'switch (n) { case 1: n++; «case2»: n--; }', undefined, { given: 'int n' }),
  line('TextLabelInSwitchStatement', 'switch (n) { case 1: { far: n++; } }', undefined, { given: 'int n' }),
]);

inspectionCases('comparators and the handler of a proxy', [
  line('ComparatorMethodParameterNotUsed', 'names.sort((one, «two») -> one.compareTo("m"));', undefined, { head: list, given: 'List<String> names' }),
  line('ComparatorMethodParameterNotUsed', 'names.sort(«(one, two)» -> one.length() == two.length() ? 0 : 1);', undefined, { head: list, given: 'List<String> names' }),
  line('ComparatorMethodParameterNotUsed', 'names.sort((one, two) -> one.length() < two.length() ? -1 : «1»);', undefined, { head: list, given: 'List<String> names' }),
  line('ComparatorMethodParameterNotUsed', 'names.sort((one, two) -> one.length() < two.length() ? -1 : one.length() > two.length() ? 1 : 0);', undefined, { head: list, given: 'List<String> names' }),
  line('ComparatorMethodParameterNotUsed', 'names.sort((one, two) -> 0);', undefined, { head: list, given: 'List<String> names' }),
  line('ComparatorMethodParameterNotUsed', 'all.sort((one, two) -> one.getValue() < two.getValue() ? 1 : «-1»);', undefined, { head: list, given: 'List<Map.Entry<String, Integer>> all' }),
  line('ComparatorMethodParameterNotUsed', 'all.sort((one, two) -> «one.length() < two.length() ? 1 : -1»);', undefined, { head: list, given: 'List<java.io.File> all' }),
  { id: 'ComparatorMethodParameterNotUsed', name: 'compareTo of a class with an order', code: 'class A implements Comparable<A> {\n    int size;\n    public int compareTo(A other) {\n        int one = size, two = other.size;\n        if (one < two) return -1;\n        return «1»;\n    }\n}\n' },
  line('ComparatorResultComparison', 'boolean later = one.compareTo(two) «==» 1;', { "Replace with '> 0'": 'boolean later = one.compareTo(two) > 0;' }, { given: 'String one, String two' }),
  line('ComparatorResultComparison', 'boolean sooner = -1 «==» one.compareTo(two);', { "Replace with '0 >'": 'boolean sooner = 0 > one.compareTo(two);' }, { given: 'String one, String two' }),
  line('ComparatorResultComparison', 'int order = one.compareTo(two); if (order «<» -1) order = 0;', { "Replace with '< 0'": 'int order = one.compareTo(two); if (order < 0) order = 0;' }, { given: 'String one, String two' }),
  line('ComparatorResultComparison', 'boolean later = one.compareTo(two) >= 1;', undefined, { given: 'String one, String two' }),
  line('ComparatorResultComparison', 'int order = one.compareTo(two); order = 1; if (order == 1) order = 0;', undefined, { given: 'String one, String two' }),
  { id: 'SuspiciousInvocationHandlerImplementation', name: 'the method is never asked for', code: 'import java.lang.reflect.*;\n\nclass A {\n    InvocationHandler all = (proxy, «method», values) -> null;\n}\n' },
  { id: 'SuspiciousInvocationHandlerImplementation', name: 'a value of the wrong type', code: 'import java.lang.reflect.*;\n\nclass A implements InvocationHandler {\n    public Object invoke(Object proxy, Method method, Object[] values) {\n        if (method.getName().equals("hashCode")) return «"1"»;\n        if (method.getName().equals("equals")) return proxy == values[0];\n        return "A";\n    }\n}\n' },
  { id: 'SuspiciousInvocationHandlerImplementation', name: 'the values follow the type that is asked for', code: 'import java.lang.reflect.*;\n\nclass A {\n    InvocationHandler all = (proxy, method, values) -> {\n        if (method.getReturnType() == int.class) return 0;\n        if (method.getReturnType() == boolean.class) return false;\n        return null;\n    };\n}\n' },
  { id: 'SuspiciousInvocationHandlerImplementation', name: 'everything of Object is answered', code: 'import java.lang.reflect.*;\n\nclass A implements InvocationHandler {\n    public Object invoke(Object proxy, Method method, Object[] values) throws Throwable {\n        if (method.getDeclaringClass() == Object.class) return method.invoke(this, values);\n        return null;\n    }\n}\n' },
]);

inspectionCases('names, dropped exceptions and objects that nobody reads', [
  line('SuspiciousNameCombination', '«x» = y;', undefined, { members: 'int x, y;' }),
  line('SuspiciousNameCombination', 'move(«y», «x»);', undefined, { members: 'void move(int x, int y) { }', given: 'int x, int y' }),
  line('SuspiciousNameCombination', 'one.setLocation(«top», «left»);', undefined, { given: 'java.awt.Point one, int left, int top' }),
  line('SuspiciousNameCombination', 'on.fillRect(x, y, «height», «width»);', undefined, { given: 'java.awt.Graphics on, int x, int y, int width, int height' }),
  line('SuspiciousNameCombination', 'int far = Math.max(y, x); int xy = y; x = y + 1;', undefined, { given: 'int x, int y' }),
  { id: 'SuspiciousNameCombination', name: 'what a method returns', code: 'class A {\n    int width, maxHeight;\n    int getWidth() { return «maxHeight»; }\n    int getHeight() { return maxHeight; }\n}\n' },
  line('ThrowableNotThrown', 'if (on) { new «IllegalStateException»("a"); }', { "Insert 'throw '": 'if (on) { throw new IllegalStateException("a"); }' }, { given: 'boolean on' }),
  line('ThrowableNotThrown', 'if (on) { «made»(); }', { "Insert 'throw '": 'if (on) { throw made(); }' }, { members: 'RuntimeException made() { return new RuntimeException(); }', given: 'boolean on' }),
  line('ThrowableNotThrown', 'Exception kept = new «Exception»(); kept.toString();'),
  line('ThrowableNotThrown', 'Exception kept = new Exception(); kept.printStackTrace();'),
  line('ThrowableNotThrown', 'stop();', undefined, { members: 'private RuntimeException stop() { throw new IllegalStateException(); }' }),
  line('ThrowableNotThrown', 'error.getCause(); error.fillInStackTrace();', undefined, { given: 'Exception error' }),
  line('WriteOnlyObject', 'Spot «spot» = new Spot(); spot.x = 1; spot.setX(2);', undefined, { head: 'class Spot { int x; void setX(int x) { this.x = x; } }\n\n' }),
  line('WriteOnlyObject', 'java.util.Date «day» = new java.util.Date(); day.setTime(1);'),
  line('WriteOnlyObject', 'java.util.Date day = new java.util.Date(); day.setTime(1); long time = day.getTime();'),
  line('WriteOnlyObject', 'Spot spot = new Spot(); spot.x = 1;', undefined, { head: 'class Spot { int x; Spot() { System.out.println(); } }\n\n' }),
  line('WriteOnlyObject', 'Spot «spot» = new Spot(); spot.x = 1;', undefined, { head: 'class Spot { int x; Spot() { System.out.println(); } }\n\n', options: ['WriteOnlyObject.!ignoreImpureConstructors'] }),
  line('WriteOnlyObject', 'Spot spot = new Spot(); spot.x = 1;', undefined, { head: 'class Place { }\n\nclass Spot extends Place { int x; Spot() { x = 2; } }\n\n' }),
  { id: 'WriteOnlyObject', name: 'a private field', code: 'import java.util.BitSet;\n\nclass A {\n    private final BitSet «seen» = new BitSet(), read = new BitSet();\n    boolean see(int one) { seen.set(one); read.set(one); return read.get(1); }\n}\n' },
]);

inspectionCases('calls and statements: where a second look changes the answer', [
  line('SafeVarargsHasNoEffect', 'more("a");', undefined, { members: '@SafeVarargs static <E> void more(E... all) { «all» = null; }' }),
  line('SafeVarargsHasNoEffect', 'more("a");', undefined, { members: '@SafeVarargs static <E> void more(E... all) { E[] own = all; own = null; }' }),
  line('OptionalOfNullableMisuse', 'if (text == null) text = "a"; Object one = Optional.ofNullable(«text»);', { "Replace with '.of()'": 'if (text == null) text = "a"; Object one = Optional.of(text);' }, { head: list, given: 'String text' }),
  line('OptionalOfNullableMisuse', 'if (kept != null) { Optional.ofNullable(«kept»); clear(); Optional.ofNullable(kept); }', undefined, { head: list, members: 'String kept; void clear() { kept = null; }' }),
  line('OptionalOfNullableMisuse', 'if (other.kept != null) Optional.ofNullable(kept);', undefined, { head: list, members: 'String kept;', given: 'A other' }),
  line('OptionalOfNullableMisuse', 'if (one instanceof Spot(int x, String name)) Optional.ofNullable(name);', undefined, { head: list, members: 'record Spot(int x, String name) { }', given: 'Object one' }),
  line('OptionalOfNullableMisuse', 'Optional<Object> two = one.map(it -> Optional.ofNullable(«it»));', undefined, { head: list, given: 'Optional<String> one' }),
  line('OptionalOfNullableMisuse', 'switch (text) { case null: default: Optional.ofNullable(text); }', undefined, { head: list, given: 'String text' }),
  line('StringConcatenationInFormatCall', 'System.out.printf(«"a" + name», 1);', undefined, { given: 'String name' }),
  line('SuspiciousTernaryOperatorInVarargsCall', 'show(on ? 1 : names);', undefined, { members: 'void show(String... all) { } void show(Object one) { }', given: 'boolean on, String[] names' }),
  line('SuspiciousSystemArraycopy', 'System.arraycopy(from, 0, to, 0, 5);', undefined, { given: 'int[] from', members: 'final int[] to = new int[3];' }),
  line('SuspiciousListRemoveInLoop', 'for (int i = 0; i < all.size(); i++) synchronized (all) { all.remove(i); }', undefined, { head: list, given: 'List<String> all' }),
  line('SuspiciousListRemoveInLoop', 'out: for (int i = 0; i < all.size(); i++) { all.remove(i); break out; }', undefined, { head: list, given: 'List<String> all' }),
]);

inspectionCases('comparators and new objects: where a second look changes the answer', [
  ...[
    ['compare', 'return a.id < b.id ? «Integer.MIN_VALUE» : a.id > b.id ? 1 : 0;'],
    ['«compare»', 'return a.id < b.id ? 1 : a.id >= b.id ? 0 : -1;'],
    ['compare', 'int c = a.id - b.id; return c + 1;'],
    ['compare', 'return 0;'],
  ].map(([name, body]) => ({ id: 'ComparatorMethodParameterNotUsed', name: body, code: `class A implements java.util.Comparator<A> {\n    int id;\n    public int ${name}(A a, A b) { ${body} }\n}\n` })),
  { id: 'ComparatorResultComparison', name: 'super.compareTo', code: 'class Up implements Comparable<Up> { public int compareTo(Up o) { return 0; } }\n\nclass A extends Up {\n    boolean is(Up o) { return super.compareTo(o) «==» 1; }\n}\n' },
  line('WriteOnlyObject', 'Spot «spot» = new Spot(); spot.setX(1);', undefined, { head: 'class Spot { int x; int[] all = new int[1]; Spot() { } void setX(int x) { this.x = x; } }\n\n' }),
  line('WriteOnlyObject', 'Spot spot = new Spot(); spot.setX(1);', undefined, { head: 'class Spot { int x; int[] all = new int[1]; void setX(int x) { this.x = x; } }\n\n' }),
  line('WriteOnlyObject', 'Low low = new Low(); low.setX(1);', undefined, { head: 'class Spot { int x; int[] all = new int[1]; Spot() { } void setX(int x) { this.x = x; } }\n\nclass Low extends Spot { }\n\n' }),
  line('WriteOnlyObject', 'Spot spot = (Spot) new Spot(); spot.setX(1);', undefined, { head: 'class Spot { int x; void setX(int x) { this.x = x; } }\n\n' }),
  line('WriteOnlyObject', 'new «ArrayList<String>»().add("a"); new PriorityQueue<String>().add("a");', undefined, { head: list }),
  line('WriteOnlyObject', 'new «StringBuilder»().append(1); new StringBuilder().replace(0, 0, "a");'),
]);
