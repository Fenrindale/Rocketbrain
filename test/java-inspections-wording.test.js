'use strict';

const { inspectionCases } = require('./helpers/java-inspection-cases');

/** A class A around some lines. */
const inA = (lines, imports = '') => `${imports && `${imports}\n\n`}class A {\n    ${lines.split('\n').join('\n    ')}\n}\n`;
const quotes = '"""';
/** The class of a record with one number, whose accessor an interface asks for. */
const written = `
import java.util.Objects;

interface B {
    int count();
}

final class A implements B {
    private final int count;

    A(int count) {
        this.count = count;
    }

    @Override
    public int count() {
        return count;
    }

    @Override
    public boolean equals(Object obj) {
        if (obj == this) return true;
        if (obj == null || obj.getClass() != this.getClass()) return false;
        var that = (A) obj;
        return this.count == that.count;
    }

    @Override
    public int hashCode() {
        return Objects.hash(count);
    }

    @Override
    public String toString() {
        return "A[" +
                "count=" + count + ']';
    }
}
`;
/** The class of a record without parts that can be written to a file. */
const numbered = `
import java.io.Serial;
import java.io.Serializable;

final class A implements Serializable {
    @Serial
    private static final long serialVersionUID = 0L;

    A() {
    }

    @Override
    public boolean equals(Object obj) {
        return obj == this || obj != null && obj.getClass() == this.getClass();
    }

    @Override
    public int hashCode() {
        return 1;
    }

    @Override
    public String toString() {
        return "A[]";
    }
}
`;

inspectionCases('parentheses, as the original marks and fixes them', [
  { id: 'UnnecessaryParentheses', name: 'nothing changes without them', code: inA('int a(int x, int y) { return «(x + y)»; }\nint b(int x, int y) { return x + «(y * 2)» - «(x)»; }\nboolean c(int x) { return «(x > 1)» && !«(isOn())»; }\nboolean isOn() { return true; }'), fixes: { 'Remove unnecessary parentheses': inA('int a(int x, int y) { return x + y; }\nint b(int x, int y) { return x + (y * 2) - (x); }\nboolean c(int x) { return (x > 1) && !(isOn()); }\nboolean isOn() { return true; }') } },
  { id: 'UnnecessaryParentheses', name: 'they are needed', code: inA('int a(int x, int y) { return (x + y) * 2 - (x - y); }\nString b(int x, int y) { return "" + (x + y); }\nint c(Object o) { return ((String) o).length(); }\nboolean d(boolean x, boolean y) { return !(x || y); }\ndouble e(double x, double y) { return x + (y + 1); }') },
  { id: 'UnnecessaryParentheses', name: 'the parameter of a lambda', code: inA('java.util.function.IntUnaryOperator a = «(x)» -> x + 1;\njava.util.function.IntBinaryOperator b = (x, y) -> x;\njava.util.function.IntUnaryOperator c = (int x) -> x;'), fixes: { 'Remove unnecessary parentheses': inA('java.util.function.IntUnaryOperator a = x -> x + 1;\njava.util.function.IntBinaryOperator b = (x, y) -> x;\njava.util.function.IntUnaryOperator c = (int x) -> x;') } },
  { id: 'UnnecessaryParentheses', name: 'those that only say what belongs together', options: ['UnnecessaryParentheses.ignoreClarifyingParentheses'], code: inA('int a(int x, int y) { return x + (y * 2) - «(x)»; }\nint b(int x) { return «(x * 2)»; }') },
  { id: 'UnclearBinaryExpression', name: 'operators of different strength', code: inA('int a(int x, int y) { return «x + y * 2»; }\nboolean b(boolean x, boolean y, int z) { return «x || y && z == 1»; }\nint c(boolean x, int y) { return «x ? y + 1 : 0»; }'), fixes: { 'Add clarifying parentheses': inA('int a(int x, int y) { return x + (y * 2); }\nboolean b(boolean x, boolean y, int z) { return x || y && z == 1; }\nint c(boolean x, int y) { return x ? y + 1 : 0; }') } },
  { id: 'UnclearBinaryExpression', name: 'nothing to make clear', code: inA('int a(int x, int y) { return x + (y * 2); }\nint b(int x, int y) { return x + y + 1; }\nint c(int x, int y) { return x - y; }\nint d(boolean x, int y) { return x ? y : 0; }') },
]);

inspectionCases('modifiers and annotations, as the original marks and fixes them', [
  { id: 'MissortedModifiers', name: 'another order', code: inA('«final static» int a = 1;\n«static synchronized public» void b() { }\n«static @Deprecated» void c() { }'), fixes: { 'Sort modifiers': inA('static final int a = 1;\nstatic synchronized public void b() { }\nstatic @Deprecated void c() { }') } },
  { id: 'MissortedModifiers', name: 'the usual order', code: inA('@Deprecated public static final int a = 1;\nprotected static synchronized void b() { }') },
  { id: 'MissortedModifiers', name: 'annotations anywhere', options: ['MissortedModifiers.!m_requireAnnotationsFirst'], code: inA('final @Deprecated int a = 1;\n«final static» int b = 1;') },
  { id: 'SingleElementAnnotation', name: 'the name is left out', code: inA('@SuppressWarnings(«"a"») void a() { }\n@SuppressWarnings(value = "a") void b() { }\n@Deprecated(since = "1") void c() { }\n@Deprecated void d() { }'), fixes: { "Add 'value='": inA('@SuppressWarnings(value = "a") void a() { }\n@SuppressWarnings(value = "a") void b() { }\n@Deprecated(since = "1") void c() { }\n@Deprecated void d() { }') } },
  { id: 'SimplifiableAnnotation', name: 'nothing between the parentheses', code: inA('«@Deprecated()» void a() { }\n@Deprecated void b() { }\n@Deprecated(since = "1") void c() { }'), fixes: { 'Simplify annotation': inA('@Deprecated void a() { }\n@Deprecated void b() { }\n@Deprecated(since = "1") void c() { }') } },
  { id: 'SimplifiableAnnotation', name: 'braces around one value', code: inA('«@SuppressWarnings({"a"})» void a() { }\n@SuppressWarnings({"a", "b"}) void b() { }\n@SuppressWarnings("a") void c() { }'), fixes: { 'Simplify annotation': inA('@SuppressWarnings("a") void a() { }\n@SuppressWarnings({"a", "b"}) void b() { }\n@SuppressWarnings("a") void c() { }') } },
  { id: 'SimplifiableAnnotation', name: 'white space around the name, but no comment', code: inA('«@SuppressWarnings ("a")» void a() { }\n«@ SuppressWarnings("a")» void b() { }\n@SuppressWarnings/* c */("a") void c() { }'), fixes: { 'Simplify annotation': inA('@SuppressWarnings("a") void a() { }\n@ SuppressWarnings("a") void b() { }\n@SuppressWarnings/* c */("a") void c() { }') } },
  { id: 'SimplifiableAnnotation', name: 'an annotation inside of another one', code: inA('@interface B { String[] value(); }\n@interface C { B value(); }\n«@C(value = «@B({"a"})»)» void a() { }'), fixes: { 'Simplify annotation': inA('@interface B { String[] value(); }\n@interface C { B value(); }\n@C(@B("a")) void a() { }') } },
]);

inspectionCases('text blocks and escapes, as the original marks and fixes them', [
  { id: 'EscapedSpace', name: 'a space does the same', code: inA('String a = "a«\\s»b";\nchar b = \'«\\s»\';\nString c = "a b\\\\s";'), fixes: { "Replace '\\s' sequences with spaces": inA('String a = "a b";\nchar b = \'\\s\';\nString c = "a b\\\\s";') } },
  { id: 'EscapedSpace', name: 'only the end of a line needs it', code: inA(`String a = ${quotes}\n        a«\\s»b\n        c\\s\n        ${quotes};`) },
  { id: 'TrailingWhitespacesInTextBlock', name: 'spaces that the compiler takes away; the closing line stays as it is', code: inA(`String a = ${quotes}\n        a«  »\n        b\n        ${quotes};`), fixes: { 'Remove trailing whitespace characters': inA(`String a = ${quotes}\n        a\n        b\n        ${quotes};`), 'Escape trailing whitespace characters': inA(`String a = ${quotes}\n        a \\s\n        b\n        ${quotes};`) } },
  { id: 'TrailingWhitespacesInTextBlock', name: 'nothing at the end of a line', code: inA(`String a = ${quotes}\n        a b\n        c \\s\n        ${quotes};\nString d = "a  ";`) },
]);

inspectionCases('classes, as the original marks and fixes them', [
  { id: 'ArrayCanBeReplacedWithEnumValues', name: 'all of them in their order', code: inA('enum B { ONE, TWO }\nB[] all = «{B.ONE, B.TWO}»;\nB[] made = «new B[]{B.ONE, B.TWO}»;\nB[] turned = {B.TWO, B.ONE};\nB[] some = {B.ONE};'), fixes: { 'Replace array with B.values()': inA('enum B { ONE, TWO }\nB[] all = B.values();\nB[] made = new B[]{B.ONE, B.TWO};\nB[] turned = {B.TWO, B.ONE};\nB[] some = {B.ONE};') } },
  { id: 'FillPermitsList', name: 'a subclass is missing', code: 'sealed interface «A» permits A.B {\n    record B() implements A { }\n    record C() implements A { }\n}\n', fixes: { 'Add missing subclasses to the permits clause': 'sealed interface A permits A.B, A.C {\n    record B() implements A { }\n    record C() implements A { }\n}\n' } },
  { id: 'FillPermitsList', name: 'all are there', code: 'sealed interface A permits A.B {\n    record B() implements A { }\n}\n' },
  { id: 'FillPermitsList', name: 'a class inside of a method cannot be permitted', code: 'sealed interface A permits A.B {\n    record B() implements A { }\n    record C() implements A { }\n    default void m() { record D() implements A { } }\n}\n' },
  { id: 'RecordCanBeClass', name: 'every record', code: '\ninterface B {\n    int count();\n}\n\n«record A(int count) implements B {» }\n', fixes: { 'Convert record to class': written } },
  { id: 'RecordCanBeClass', name: 'no record', code: 'final class A {\n    private int count;\n}\n' },
  { id: 'RecordCanBeClass', name: 'the version number of a serializable one', code: '\nimport java.io.Serializable;\n\n«record A() implements Serializable {» }\n', fixes: { 'Convert record to class': numbered } },
  { id: 'DiamondCanBeReplacedWithExplicitTypeArguments', name: 'the types can be written', code: inA('List<String> a = new ArrayList«<>»();\nList<String> b = new ArrayList<String>();\nObject c = new Object();', 'import java.util.*;'), fixes: { "Replace '<>' with explicit type arguments": inA('List<String> a = new ArrayList<String>();\nList<String> b = new ArrayList<String>();\nObject c = new Object();', 'import java.util.*;') } },
  { id: 'PatternVariablesCanBeReplacedWithCast', name: 'a cast takes the place of the variable', code: inA('int a(Object o) {\n    if («o instanceof String s») return s.length();\n    return o instanceof Integer ? 1 : 0;\n}'), fixes: { "Replace 'String s' with casts": inA('int a(Object o) {\n    if (o instanceof String) {\n        String s = (String) o;\n        return s.length();\n    }\n    return o instanceof Integer ? 1 : 0;\n}') } },
  { id: 'PatternVariablesCanBeReplacedWithCast', name: 'no cast to the type it has already', code: inA('boolean a(String o) { return «o instanceof String s» && s.isEmpty(); }'), fixes: { "Replace 'String s' with casts": inA('boolean a(String o) { return o instanceof String && o.isEmpty(); }') } },
  { id: 'PatternVariablesCanBeReplacedWithCast', name: 'a variable that nobody reads goes', options: ['PatternVariablesCanBeReplacedWithCast.!tryToPreserveUnusedVariables'], code: inA('void a(Object o) {\n    if («o instanceof String s») { }\n}'), fixes: { "Replace 'String s' with casts": inA('void a(Object o) {\n    if (o instanceof String) { }\n}') } },
]);

inspectionCases('names, as the original marks and fixes them', [
  { id: 'UnnecessaryFullyQualifiedName', name: 'the import is there', offered: true, code: inA('«java.util.List<String>» a;\nList<String> b;', 'import java.util.List;'), fixes: { 'Remove unnecessary qualification': inA('List<String> a;\nList<String> b;', 'import java.util.List;') } },
  { id: 'UnnecessaryFullyQualifiedName', name: 'an import would do', offered: true, code: inA('«java.util.Map<String, String>» a;', 'import java.util.List;'), fixes: { 'Replace qualified name with import': inA('Map<String, String> a;', 'import java.util.List;\nimport java.util.Map;') } },
  { id: 'UnnecessaryFullyQualifiedName', name: 'the short name is another class', code: 'class A {\n    java.util.List<String> a;\n    static class List { }\n}\n' },
  { id: 'UnnecessaryFullyQualifiedName', name: 'the comment of a class sees the classes in it', code: '\nimport java.util.List;\n\n/** {@link java.util.List} */\nclass A {\n    List<String> a;\n    static class List<T> { }\n}\n' },
  { id: 'UnnecessarilyQualifiedInnerClassAccess', name: 'inside of the class', code: inA('«A».B a;\nB b;\nstatic class B { }'), fixes: { 'Remove qualifier': inA('B a;\nB b;\nstatic class B { }') } },
  { id: 'UnnecessarilyQualifiedInnerClassAccess', name: 'with an import', code: inA('«Map».Entry<String, String> a;', 'import java.util.Map;'), fixes: { 'Remove qualifier': inA('Entry<String, String> a;', 'import java.util.Map;\nimport java.util.Map.Entry;') } },
  { id: 'UnnecessarilyQualifiedInnerClassAccess', name: 'not with an import', options: ['UnnecessarilyQualifiedInnerClassAccess.ignoreReferencesNeedingImport'], code: inA('Map.Entry<String, String> a;\n«A».B b;\nstatic class B { }', 'import java.util.Map;') },
  { id: 'UnnecessarilyQualifiedInnerClassAccess', name: 'the short name is another class', code: inA('Map.Entry<String, String> a;\nstatic class Entry { }', 'import java.util.Map;') },
]);

inspectionCases('values that are known, as the original marks and fixes them', [
  { id: 'ConstantExpression', name: 'sums, texts and constants', code: inA('static final int SIZE = «2 * 3»;\nint a(int x) { return x + «SIZE»; }\nString b(int x) { return "a" + x; }\nint c = 1;'), fixes: { "Compute constant value of '2 * 3'": inA('static final int SIZE = 6;\nint a(int x) { return x + SIZE; }\nString b(int x) { return "a" + x; }\nint c = 1;') } },
  { id: 'ConstantExpression', name: 'a variable that has one value', code: inA('int a() {\n    int x = 1;\n    return «x + 2»;\n}\nint b(int y) {\n    if (y == 3) return «y»;\n    return y;\n}\nint c(int z) {\n    int x = 1;\n    if (z > 1) x = z;\n    return x;\n}\nint d(int n) {\n    int x = 0;\n    for (int i = 0; i < n; i++) x += i;\n    return x;\n}'), fixes: { "Compute constant value of 'x + 2'": inA('int a() {\n    int x = 1;\n    return 3;\n}\nint b(int y) {\n    if (y == 3) return y;\n    return y;\n}\nint c(int z) {\n    int x = 1;\n    if (z > 1) x = z;\n    return x;\n}\nint d(int n) {\n    int x = 0;\n    for (int i = 0; i < n; i++) x += i;\n    return x;\n}') } },
  { id: 'ConstantExpression', name: 'calls whose result is known', code: inA('int a() { return «"abc".length()»; }\nint b() { return «Math.max(1, 2)»; }\nint c(String s) { return s.length(); }\nint d() { return "abc".indexOf("b"); }'), fixes: { "Compute constant value of '\"abc\".length()'": inA('int a() { return 3; }\nint b() { return Math.max(1, 2); }\nint c(String s) { return s.length(); }\nint d() { return "abc".indexOf("b"); }') } },
  { id: 'ConstantExpression', name: 'constants of an enum, null, and what gives a variable a value', code: inA('enum K { A, B }\nK a(K k) { return k == K.B ? «k» : K.A; }\nString b(String s) { return s == null ? «"a" + s» : s; }\nint c(int x) { return (x = 1) + 1; }'), fixes: { "Compute constant value of 'k'": inA('enum K { A, B }\nK a(K k) { return k == K.B ? K.B : K.A; }\nString b(String s) { return s == null ? "a" + s : s; }\nint c(int x) { return (x = 1) + 1; }') } },
  { id: 'ConstantExpression', name: 'one operand decides, but not a switch of the program and not when the other one does something', code: inA('static final int SIZE = 1;\nstatic final boolean ON = true;\nint n;\nboolean a(boolean x) { return «x || SIZE == 1»; }\nint b(int x) { return «x * 0»; }\nboolean c(boolean x) { return «ON» || x; }\nboolean d() { return n++ > 0 || «SIZE == 1»; }\nboolean e(int x) { return x > 9 || x < 0; }'), fixes: { "Compute constant value of 'x || SIZE == 1'": inA('static final int SIZE = 1;\nstatic final boolean ON = true;\nint n;\nboolean a(boolean x) { return true; }\nint b(int x) { return x * 0; }\nboolean c(boolean x) { return ON || x; }\nboolean d() { return n++ > 0 || SIZE == 1; }\nboolean e(int x) { return x > 9 || x < 0; }') } },
  { id: 'ConstantExpression', name: 'null and calls that do nothing else', code: inA('static int made;\nprivate static Object plain() { return new Object(); }\nprivate static Object counted() { made++; return new Object(); }\nboolean a() { return «plain() != null»; }\nboolean b() { return counted() != null; }\nboolean c(String s) { return «s.trim() == null»; }') },
  { id: 'ConstantExpression', name: 'code that never runs says nothing about its variables', code: inA('void a(boolean x) {\n    if (x) {\n        if («!x») use(x);\n        else use(«x»);\n    }\n}\nvoid use(boolean x) { }') },
  { id: 'ConstantExpression', name: 'both sides of & are true, and a loop ends when its condition is false', code: inA('void a(boolean x, boolean y) {\n    if (x & y) use(«x»);\n    while (y) use(«y»);\n    use(«y»);\n}\nvoid use(boolean x) { }') },
  { id: 'ConstantExpression', name: 'a constant of an enum itself', code: 'enum A {\n    ONE {\n        @Override A same() { return «this»; }\n        @Override void run() { super.run(); this.count = 2; Runnable later = () -> use(this); }\n    };\n    int count;\n    A same() { return this; }\n    void run() { }\n    static void use(A a) { }\n}\n', fixes: { "Compute constant value of 'this'": 'enum A {\n    ONE {\n        @Override A same() { return A.ONE; }\n        @Override void run() { super.run(); this.count = 2; Runnable later = () -> use(this); }\n    };\n    int count;\n    A same() { return this; }\n    void run() { }\n    static void use(A a) { }\n}\n' } },
  { id: 'ConstantExpression', name: 'no names', options: ['ConstantExpression.skipIfContainsReferenceExpression'], code: inA('static final int SIZE = «2 * 3»;\nint a() { return SIZE + 1; }\nint b() { return «"abc".length()»; }') },
  { id: 'ConstantExpression', name: 'only what the compiler computes', options: ['ConstantExpression.reportOnlyCompileTimeConstants'], code: inA('static final int SIZE = «2 * 3»;\nint a() { return «SIZE + 1»; }\nint b() { return "abc".length(); }') },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'what is compared is there', code: inA('boolean a(String x) { return Objects.«equals»("a", x); }\nboolean b(String x, String y) { return Objects.equals(x, y); }\nboolean c(String x, String y) { return x != null && Objects.«equals»(x, y); }', 'import java.util.Objects;'), fixes: { "Replace 'Objects.equals()' with 'equals()'": inA('boolean a(String x) { return "a".equals(x); }\nboolean b(String x, String y) { return Objects.equals(x, y); }\nboolean c(String x, String y) { return x != null && Objects.equals(x, y); }', 'import java.util.Objects;') } },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'a field that is set from the beginning', code: inA('private final Object x = new Object();\nprivate Object y = new Object();\nboolean a(Object z) { return Objects.«equals»(x, z) || Objects.equals(y, z); }', 'import java.util.Objects;') },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'a static field, and one of a class that makes an object of itself meanwhile', code: inA('static final Object FIRST = new Object();\nboolean a(Object z) { return Objects.«equals»(FIRST, z); }\nstatic class B {\n    static final B ONE = new B();\n    boolean b(Object z) { return Objects.equals(ONE, z); }\n}', 'import java.util.Objects;') },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'the constructor of the class above calls what this class could change', code: 'import java.util.Objects;\n\nclass A extends B {\n    final Object x = new Object();\n    boolean a(Object z) { return Objects.equals(x, z); }\n}\nclass B {\n    B() { run(); }\n    void run() { }\n}\n' },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'the class above calls nothing', code: 'import java.util.Objects;\n\nclass A extends B {\n    final Object x = new Object();\n    static final Object y;\n    static { y = new Object(); }\n    boolean a(Object z) { return Objects.«equals»(x, z) || Objects.«equals»(y, z); }\n}\nclass B {\n    B() { run(); }\n    static void run() { }\n}\n' },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'behind an equal text, but not where the code never runs', code: inA('final Object x = new Object();\nboolean a(String y, Object z) { return "a".equals(y) ? Objects.«equals»(y, z) : Objects.equals(y, z); }\nboolean b(Object z) { return x != null || Objects.equals(x, z); }', 'import java.util.Objects;') },
  { id: 'ObjectsEqualsCanBeSimplified', name: 'two numbers', code: inA('boolean a(int x, int y) { return !Objects.«equals»(x, y); }\nboolean b(int x, long y) { return Objects.equals(x, y); }\nboolean c(double x, double y) { return Objects.equals(x, y); }', 'import java.util.Objects;'), fixes: { "Replace 'Objects.equals()' with '=='": inA('boolean a(int x, int y) { return !(x == y); }\nboolean b(int x, long y) { return Objects.equals(x, y); }\nboolean c(double x, double y) { return Objects.equals(x, y); }', 'import java.util.Objects;') } },
  { id: 'UnnecessaryToStringCall', name: 'a text is made anyway', code: inA('String a() { return "a" + new Object().«toString»(); }\nvoid b(StringBuilder x) { x.append(this.«toString»()); }\nString c(Object x) { return "a" + x.toString(); }\nString d() { return new Object().toString(); }'), fixes: { "Remove redundant 'toString()' call": inA('String a() { return "a" + new Object(); }\nvoid b(StringBuilder x) { x.append(this.toString()); }\nString c(Object x) { return "a" + x.toString(); }\nString d() { return new Object().toString(); }') } },
  { id: 'UnnecessaryToStringCall', name: 'the object itself', code: inA('void a() { System.out.println(«toString»()); }\nString b() { return toString(); }'), fixes: { "Replace with 'this'": inA('void a() { System.out.println(this); }\nString b() { return toString(); }') } },
  { id: 'UnnecessaryToStringCall', name: 'what a format gets, but not where only a text fits', code: inA('void a(java.io.Console x) { x.printf("%s", this.«toString»()); }\nString b() { return String.format("%s", (Object) this.«toString»()); }\nvoid c(java.io.StringWriter x) { x.write(this.toString()); }') },
  { id: 'UnnecessaryToStringCall', name: 'a class of the JDK above that calls other code first', code: 'class A extends Thread {\n    final Object x = new Object();\n    String a() { return "a" + x.toString(); }\n}\n' },
  { id: 'UnnecessaryToStringCall', name: 'also where null is possible', options: ['UnnecessaryToStringCall.!notNullQualifierOnly'], code: inA('String a(Object x) { return "a" + x.«toString»(); }') },
]);
