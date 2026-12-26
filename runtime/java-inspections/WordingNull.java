import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Calls that only guard against null where nothing can be null: Objects.equals(a, b), and x.toString() where a text is made anyway. */
final class WordingNull {
  private final Report r; private final WordingFlow flow; private final boolean equals, texts, unsure;
  WordingNull(Report report, WordingFlow flow) { r = report; this.flow = flow; equals = r.on("ObjectsEqualsCanBeSimplified"); texts = r.on("UnnecessaryToStringCall"); unsure = r.on("UnnecessaryToStringCall.!notNullQualifierOnly"); }

  void call(MethodInvocation n) {
    String name = n.getName().getIdentifier(); int count = n.arguments().size();
    if (equals && count == 2 && name.equals("equals") && Code.calls(n, "java.util.Objects", "equals")) equal(n, (Expression) n.arguments().get(0), (Expression) n.arguments().get(1)); else if (texts && count == 0 && name.equals("toString")) text(n);
  }

  // ---- Objects.equals

  private void equal(MethodInvocation n, Expression a, Expression b) {
    ITypeBinding x = Code.type(a), y = Code.type(b); if (x == null || y == null || x.isNullType() || x.isArray()) return; String kept = comments(n, a, b);
    if (x.isPrimitive()) {
      if (!x.isEqualTo(y) || Code.isFloating(x)) return; String text = (WordingOperators.rank(Code.bare(a)) > EQUALITY && a == Code.bare(a) ? "(" + r.text(a) + ")" : r.text(a)) + " == " + (WordingOperators.rank(b) >= EQUALITY ? "(" + r.text(b) + ")" : r.text(b));
      r.add("ObjectsEqualsCanBeSimplified", n.getName(), "'==' compares two numbers or booleans").fix("Replace 'Objects.equals()' with '=='", n, kept + (isTight(n) ? "(" + text + ")" : text)); return;
    }
    if (!isThere(a) || isNeverRun(n)) return; r.add("ObjectsEqualsCanBeSimplified", n.getName(), "What is compared here is never null: its own 'equals()' is enough").fix("Replace 'Objects.equals()' with 'equals()'", n, kept + (WordingOperators.rank(a) > 0 ? "(" + r.text(a) + ")" : r.text(a)) + ".equals(" + r.text(b) + ")");
  }
  /** Whether a comparison with null on the way to a place always goes the other way. */
  private boolean isNeverRun(Expression n) {
    return flow.told(n, null, (test, holds) -> Code.bare(test) instanceof InfixExpression x && !x.hasExtendedOperands() && (Code.isNull(x.getLeftOperand()) || Code.isNull(x.getRightOperand())) && x.getOperator() == (holds ? InfixExpression.Operator.EQUALS : InfixExpression.Operator.NOT_EQUALS)
      && isThere(Code.isNull(x.getLeftOperand()) ? x.getRightOperand() : x.getLeftOperand()) ? true : null) != null;
  }
  private static final int EQUALITY = 8;
  private String comments(MethodInvocation n, Expression a, Expression b) { StringBuilder all = new StringBuilder(); String line = r.line(n.getStartPosition()); WordingChecks.keep(all, r.text(n.getStartPosition(), a.getStartPosition()) + r.text(Code.end(a), b.getStartPosition()) + r.text(Code.end(b), Code.end(n)), line, " "); return all.toString(); }
  /** Whether what stands around a call would take only a part of "a == b". */
  private static boolean isTight(MethodInvocation n) {
    ASTNode up = n.getParent(); return up instanceof PrefixExpression || up instanceof CastExpression || up instanceof InfixExpression x && (WordingOperators.rank(x) < EQUALITY || WordingOperators.rank(x) == EQUALITY && x.getLeftOperand() != n);
  }

  // ---- toString

  private void text(MethodInvocation n) {
    Expression on = n.getExpression(); if (!isTextAnyway(n) || on != null && (Code.type(on) == null || Code.type(on).isArray() || !unsure && !isThere(on)) || isNeverRun(n)) return; Report.Problem p = r.add("UnnecessaryToStringCall", n.getName(), "The text is made here without 'toString()' too");
    if (on == null) { p.fix("Replace with 'this'", n, "this"); return; }
    StringBuilder kept = new StringBuilder(); WordingChecks.keep(kept, r.text(Code.end(on), Code.end(n)), r.line(n.getStartPosition()), " "); p.fix("Remove redundant 'toString()' call", Code.end(on), Code.end(n), kept.isEmpty() ? "" : " " + kept.toString().stripTrailing());
  }
  /** Whether the place makes a text of any object by itself. */
  private static boolean isTextAnyway(MethodInvocation n) {
    Expression at = (Expression) Code.outmost(n); ASTNode up = at.getParent(); boolean isCast = up instanceof CastExpression c && Code.is(c.getType().resolveBinding(), "java.lang.Object"); if (isCast) { at = (Expression) Code.outmost((Expression) up); up = at.getParent(); }
    if (!isCast && up instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.PLUS) {
      List<Expression> all = Common.operands(WordingOperators.whole(x)); int i = all.indexOf(at); if (i == 0) return Code.isString(all.get(1)); for (int k = 0; k < i; k++) if (Code.isString(all.get(k))) return true; return false;
    }
    if (!(up instanceof MethodInvocation m) || isCast && !m.getName().getIdentifier().matches("format|printf") || at.getLocationInParent() != MethodInvocation.ARGUMENTS_PROPERTY || m.resolveMethodBinding() == null) return false;
    IMethodBinding own = m.resolveMethodBinding(); ITypeBinding in = own.getDeclaringClass(); int i = m.arguments().indexOf(at), count = m.arguments().size();
    return switch (own.getName()) {
      case "print", "println" -> count == 1 && (Code.isA(in, "java.io.PrintStream") || Code.isA(in, "java.io.PrintWriter"));
      case "append" -> count == 1 && Code.is(in, "java.lang.StringBuilder", "java.lang.StringBuffer"); case "insert" -> count == 2 && i == 1 && Code.is(in, "java.lang.StringBuilder", "java.lang.StringBuffer");
      case "format", "printf" -> own.isVarargs() && i >= own.getParameterTypes().length - 1 && (Code.is(in, "java.lang.String", "java.util.Formatter", "java.io.Console") || Code.isA(in, "java.io.PrintStream") || Code.isA(in, "java.io.PrintWriter"));
      default -> false; };
  }

  // ---- What is never null

  /** Methods of the JDK that always give something. A name without a package stands for a class of java.lang, "x." for javax. */
  private static final Map<String, Set<String>> GIVING = methods("""
    String: trim substring toLowerCase toUpperCase replace replaceAll replaceFirst concat strip stripLeading stripTrailing repeat intern chars lines format join formatted toString
    Enum: name getDeclaringClass valueOf
    Class: getName getSimpleName getTypeName
    Object: getClass
    Integer: toString toHexString toOctalString toBinaryString
    Long: toString toHexString toOctalString toBinaryString
    Boolean: toString
    Character: toString
    StringBuilder: append insert reverse toString delete deleteCharAt replace
    StringBuffer: append insert reverse toString delete deleteCharAt replace
    Thread: currentThread getState
    util.Optional: of empty ofNullable get orElseThrow map filter flatMap or
    util.Objects: requireNonNull requireNonNullElse requireNonNullElseGet
    util.List: of copyOf stream iterator subList listIterator
    util.Set: of copyOf stream iterator
    util.Map: of ofEntries entry copyOf keySet values entrySet
    util.Collection: stream iterator parallelStream
    util.ArrayList: iterator subList listIterator
    util.Arrays: asList stream
    util.Collections: emptyList emptyMap emptySet unmodifiableList unmodifiableSet unmodifiableMap unmodifiableCollection singletonList singletonMap singleton synchronizedList synchronizedMap synchronizedSet
    util.stream.Stream: of filter toList findFirst findAny empty
    util.UUID: randomUUID
    util.regex.Pattern: compile matcher
    util.StringJoiner: add
    io.File: getName getPath getAbsolutePath getAbsoluteFile toPath toURI
    io.StringWriter: getBuffer
    nio.file.Path: of resolve toAbsolutePath toString toFile normalize
    nio.file.Paths: get
    nio.file.Files: readAllLines readString list newInputStream
    nio.charset.Charset: defaultCharset
    net.URI: create
    math.BigDecimal: valueOf add
    time.LocalDate: now plusDays
    x.lang.model.element.Element: getSimpleName
    x.lang.model.element.TypeElement: getSimpleName getQualifiedName
    x.lang.model.element.ExecutableElement: getSimpleName getReturnType
    x.lang.model.element.PackageElement: getSimpleName getQualifiedName
    """);
  /** Methods of the JDK that only answer. */
  private static final Map<String, Set<String>> PLAIN = methods("""
    Object: getClass equals hashCode
    String: trim substring toLowerCase toUpperCase replace chars format valueOf toString length isEmpty isBlank charAt indexOf lastIndexOf equalsIgnoreCase compareTo startsWith endsWith contains matches
    Class: getName getSimpleName isInterface isArray
    Enum: name ordinal
    Boolean: toString
    Integer: parseInt
    Math: abs max min
    AbstractStringBuilder: length charAt
    StringBuilder: toString length charAt
    Thread: currentThread
    util.Optional: of empty ofNullable isPresent isEmpty
    util.Collection: stream size isEmpty contains
    util.List: of get
    util.Set: of
    util.Map: of keySet values entrySet size isEmpty containsKey
    util.Iterator: hasNext
    util.Objects: equals
    util.Arrays: asList
    util.Collections: emptyList emptyMap emptySet unmodifiableList unmodifiableSet unmodifiableMap
    io.File: getName getPath toPath
    nio.file.Path: of toString normalize
    """);
  private static Map<String, Set<String>> methods(String table) {
    Map<String, Set<String>> all = new HashMap<>();
    for (String line : table.strip().split("\n")) { String[] parts = line.strip().split("[: ]+"); all.put((parts[0].startsWith("x.") ? "java" : parts[0].contains(".") ? "java." : "java.lang.") + parts[0], Set.of(parts).stream().filter(one -> !one.equals(parts[0])).collect(java.util.stream.Collectors.toSet())); } return all;
  }
  private final Set<IBinding> asked = new HashSet<>();

  /** Whether an expression certainly gives an object and does nothing else. */
  boolean isAlwaysThere(Expression e) { return isThere(e) && isPlain(e); }
  /** Whether nothing happens in an expression or in the body of a method but finding its result. */
  boolean isPlain(ASTNode at) {
    boolean[] plain = { true };
    at.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) {
        if (n instanceof MethodInvocation m) plain[0] &= isPlain(m); else if (n instanceof ClassInstanceCreation c) plain[0] &= isEmpty(c.getType().resolveBinding()); else if (n instanceof Assignment a) plain[0] &= Code.bare(a.getLeftHandSide()) instanceof ArrayAccess; else if (n instanceof ThrowStatement || n instanceof SuperMethodInvocation) plain[0] = false;
        else if (n instanceof PostfixExpression x) plain[0] &= isOwn(x.getOperand()); else if (n instanceof PrefixExpression x && x.getOperator().toString().length() == 2) plain[0] &= isOwn(x.getOperand()); return plain[0] && !(n instanceof LambdaExpression);
      }
    });
    return plain[0];
  }
  private static boolean isOwn(Expression e) { return Code.variable(Code.bare(e)) instanceof IVariableBinding v && !v.isField(); }
  private boolean isPlain(MethodInvocation m) {
    IMethodBinding own = m.resolveMethodBinding(); if (own == null || own.getDeclaringClass() == null) return false; own = own.getMethodDeclaration(); ITypeBinding in = own.getDeclaringClass().getErasure(); if (!in.isFromSource()) return isPlain(in, own.getName());
    if (!(r.unit.findDeclaringNode(own) instanceof MethodDeclaration made) || made.getBody() == null || !asked.add(own)) return false; try { return isPlain(made.getBody()); } finally { asked.remove(own); }
  }
  private static boolean isPlain(ITypeBinding in, String method) {
    if (in == null) return false; if (PLAIN.getOrDefault(in.getErasure().getQualifiedName(), Set.of()).contains(method) || isPlain(in.getSuperclass(), method)) return true; for (ITypeBinding up : in.getInterfaces()) if (isPlain(up, method)) return true; return in.isInterface() && PLAIN.get("java.lang.Object").contains(method);
  }
  /** Whether nothing happens when an object of a class is made. */
  private boolean isEmpty(ITypeBinding t) {
    if (t == null) return false; if (Code.is(t, "java.lang.Object")) return true; if (!(r.unit.findDeclaringNode(t.getErasure()) instanceof TypeDeclaration made) || made.getSuperclassType() != null) return false;
    for (Object item : made.bodyDeclarations()) if (item instanceof Initializer || item instanceof MethodDeclaration m && m.isConstructor() || item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers()) && f.fragments().stream().anyMatch(one -> ((VariableDeclarationFragment) one).getInitializer() != null)) return false; return true;
  }

  /** Whether an expression certainly gives an object. */
  boolean isThere(Expression e) {
    e = Code.bare(e); if (Code.type(e) != null && Code.type(e).isPrimitive() || e instanceof StringLiteral || e instanceof TextBlock || e instanceof TypeLiteral || e instanceof ThisExpression || e instanceof ClassInstanceCreation || e instanceof ArrayCreation || e instanceof LambdaExpression || e instanceof MethodReference) return true;
    if (e instanceof InfixExpression x) return Code.isString(x); if (e instanceof ConditionalExpression c) return isThere(c.getThenExpression()) && isThere(c.getElseExpression()); if (e instanceof CastExpression c) return isThere(c.getExpression());
    if (e instanceof Assignment a) return a.getOperator() == Assignment.Operator.ASSIGN ? isThere(a.getRightHandSide()) : Code.isString(a); if (e instanceof MethodInvocation m) return isGiven(m);
    return (e instanceof Name || e instanceof FieldAccess) && Code.variable(e) instanceof IVariableBinding v && isThere(e, v.getVariableDeclaration());
  }
  private boolean isThere(Expression e, IVariableBinding v) {
    if (v.isEnumConstant() || v.getConstantValue() != null) return true; if (v.getType() == null || v.getType().isPrimitive()) return false; ASTNode declared = r.unit.findDeclaringNode(v);
    if (v.isField()) {
      if (Modifier.isFinal(v.getModifiers())) {
        if (declared == null && Modifier.isStatic(v.getModifiers()) && !v.getDeclaringClass().isFromSource()) return !Code.is(v.getDeclaringClass(), "java.lang.System"); if (!asked.add(v)) return false;
        try { if (isMade(v, flow.writes(v))) return true; } finally { asked.remove(v); }
      }
      return (e instanceof SimpleName || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression) && (flow.told(e, v, (test, holds) -> said(test, holds, v)) != null);
    }
    if (declared instanceof SingleVariableDeclaration d) { if ((d.getParent() instanceof TypePattern p && !(p.getParent() instanceof RecordPattern) || d.getParent() instanceof CatchClause c && !((TryStatement) c.getParent()).getBody().statements().isEmpty()) && flow.writes(v).isEmpty()) return true; for (Object item : d.modifiers()) if (item instanceof Annotation a && a.resolveTypeBinding() != null && a.resolveTypeBinding().getQualifiedName().equals("org.jetbrains.annotations.NotNull")) return true; }
    if (flow.written(e, v) instanceof ASTNode last && given(last) instanceof Expression from && isThere(from)) return true; if (flow.told(e, v, (test, holds) -> said(test, holds, v)) != null) return true;
    ASTNode body = Code.body(e); if (body == null) return false; int at = e.getStartPosition();
    for (ASTNode one : used(v)) if (Code.end(one) <= at && WordingFlow.isCertain(one, e) && flow.writes(v).stream().noneMatch(w -> Code.end(w) > one.getStartPosition() && w.getStartPosition() < at) && flow.isSteady(v, one, e)) return true;
    return isFilled(e, v);
  }
  /** Whether a final field has an object from the beginning. While a constructor calls other code, that code may still see the field empty. */
  private boolean isMade(IVariableBinding v, List<ASTNode> writes) {
    ITypeBinding in = v.getDeclaringClass(); boolean isStatic = Modifier.isStatic(v.getModifiers()); if (writes.isEmpty() || in.isAnonymous() || !isCalmAbove(in) || isStatic && isUsedEarly(in)) return false;
    for (ASTNode one : writes) {
      Expression from = given(one); if (from == null || Code.bare(from) instanceof ThisExpression || Code.calls(Code.bare(from), "java.util.Objects", "requireNonNull") || Code.variable(from) instanceof IVariableBinding other && other.isField() && !other.isEnumConstant() && other.getConstantValue() == null || !isThere(from)) return false;
      if (!(one instanceof VariableDeclarationFragment) && Code.bare(from) instanceof MethodInvocation m && (m.resolveMethodBinding() == null || m.resolveMethodBinding().getDeclaringClass().isFromSource())) return false;
    }
    if (writes.get(0) instanceof VariableDeclarationFragment) return true; if (!(r.unit.findDeclaringNode(in) instanceof AbstractTypeDeclaration t)) return false;
    for (Object item : t.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() && !isCalm(m)) return false; return isStatic || writes.stream().allMatch(one -> !(Code.body(one) instanceof MethodDeclaration m) || isCalm(m));
  }
  /** Classes of the JDK whose constructors call nothing that a class below them could have changed. */
  private static final Set<String> CALM = Set.of(("java.lang.Object java.lang.Record java.lang.Enum java.lang.Number java.lang.ClassLoader java.lang.ThreadLocal java.lang.InheritableThreadLocal java.lang.ref.WeakReference java.lang.ref.SoftReference java.lang.ref.PhantomReference "
    + "java.util.HashMap java.util.LinkedHashMap java.util.AbstractList java.util.AbstractSet java.util.AbstractMap java.util.AbstractCollection java.util.AbstractQueue java.util.AbstractSequentialList java.util.TimerTask java.util.ResourceBundle java.util.ListResourceBundle java.util.EventObject java.util.Observable java.util.Calendar java.util.BitSet java.util.Spliterators.AbstractSpliterator "
    + "java.io.InputStream java.io.OutputStream java.io.Reader java.io.Writer java.io.FilterInputStream java.io.FilterOutputStream java.io.FilterReader java.io.FilterWriter java.io.BufferedReader java.io.BufferedWriter java.io.ByteArrayOutputStream java.io.ByteArrayInputStream java.io.StringWriter java.util.zip.InflaterInputStream "
    + "java.net.URLClassLoader java.net.URLConnection java.net.URLStreamHandler java.net.SocketImpl java.net.Authenticator java.nio.file.SimpleFileVisitor java.nio.file.FileSystem java.nio.file.spi.FileSystemProvider java.nio.channels.spi.AbstractInterruptibleChannel java.nio.charset.Charset java.nio.charset.CharsetEncoder java.nio.charset.CharsetDecoder "
    + "java.security.Permission java.security.BasicPermission java.security.MessageDigestSpi java.security.MessageDigest java.security.SecureRandomSpi java.security.KeyPairGeneratorSpi java.security.SignatureSpi java.text.Format java.text.NumberFormat java.text.DateFormat java.util.logging.Formatter java.util.logging.Logger java.util.logging.Level "
    + "java.util.concurrent.RecursiveTask java.util.concurrent.RecursiveAction java.util.concurrent.ForkJoinTask java.util.concurrent.CountedCompleter java.util.concurrent.FutureTask java.util.concurrent.CompletableFuture java.util.concurrent.ThreadPoolExecutor java.util.concurrent.AbstractExecutorService java.util.concurrent.locks.AbstractQueuedSynchronizer java.util.concurrent.locks.AbstractOwnableSynchronizer java.util.concurrent.locks.ReentrantLock java.util.concurrent.atomic.AtomicReference "
    + "java.awt.Component java.awt.Container java.awt.AWTEvent java.awt.event.MouseAdapter java.awt.event.KeyAdapter java.awt.event.WindowAdapter java.awt.event.ComponentAdapter java.awt.event.FocusAdapter javax.swing.AbstractListModel javax.swing.DefaultListModel javax.swing.table.AbstractTableModel javax.swing.filechooser.FileFilter java.beans.PropertyChangeSupport java.beans.SimpleBeanInfo org.xml.sax.helpers.DefaultHandler javax.annotation.processing.AbstractProcessor").split(" "));
  /** Whether no constructor of a class above calls code that this class may have changed. Classes of the JDK that are not known, and those of other files, may do so. */
  private boolean isCalmAbove(ITypeBinding in) {
    for (ITypeBinding up = in.getSuperclass(); up != null; up = up.getSuperclass()) {
      if (!up.isFromSource()) return CALM.contains(up.getErasure().getQualifiedName()); if (!(r.unit.findDeclaringNode(up.getErasure()) instanceof AbstractTypeDeclaration t)) return false; for (Object item : t.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() && !isFirm(m)) return false;
    }
    return true;
  }
  /** Whether a constructor only calls what no other class can change. */
  private static boolean isFirm(MethodDeclaration made) {
    boolean[] firm = { true }; made.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation n) { IMethodBinding own = n.resolveMethodBinding(); firm[0] &= own != null && ((own.getModifiers() & (Modifier.STATIC | Modifier.FINAL | Modifier.PRIVATE)) != 0 || Modifier.isFinal(own.getDeclaringClass().getModifiers())); return firm[0]; } }); return firm[0];
  }
  /** Whether a class makes an object of itself while its static fields still get their values: the code of that object may see them empty. */
  private final Map<IBinding, Boolean> early = new HashMap<>();
  private boolean isUsedEarly(ITypeBinding in) {
    Boolean known = early.get(in); if (known != null) return known; boolean[] found = { false }; early.put(in, false); if (!(r.unit.findDeclaringNode(in) instanceof AbstractTypeDeclaration t)) return false; Set<IBinding> seen = new HashSet<>();
    ASTVisitor search = new ASTVisitor() {
      @Override public boolean visit(ClassInstanceCreation n) { found[0] |= n.getType().resolveBinding() instanceof ITypeBinding made && made.getErasure().isEqualTo(in.getErasure()); return !found[0]; }
      @Override public boolean visit(MethodInvocation n) { if (n.resolveMethodBinding() instanceof IMethodBinding own && own.getDeclaringClass() != null && own.getDeclaringClass().getErasure().isEqualTo(in.getErasure()) && seen.add(own.getMethodDeclaration()) && r.unit.findDeclaringNode(own.getMethodDeclaration()) instanceof MethodDeclaration made && made.getBody() != null) made.getBody().accept(this); return !found[0]; }
      @Override public boolean visit(LambdaExpression n) { return false; }
    };
    for (Object item : t.bodyDeclarations()) if (Modifier.isStatic(((BodyDeclaration) item).getModifiers()) && (item instanceof FieldDeclaration || item instanceof Initializer)) ((ASTNode) item).accept(search); early.put(in, found[0]); return found[0];
  }
  private static boolean isCalm(ASTNode body) {
    boolean[] calm = { true };
    body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { calm[0] &= !(n instanceof MethodInvocation && !Code.calls(n, "java.util.Objects", "requireNonNull") || n instanceof SuperMethodInvocation || n instanceof ConstructorInvocation || n instanceof AnonymousClassDeclaration); } }); return calm[0];
  }
  private static Expression given(ASTNode write) { return write instanceof VariableDeclarationFragment d ? d.getInitializer() : write instanceof Assignment a && (a.getOperator() == Assignment.Operator.ASSIGN || Code.isString(a)) ? a.getRightHandSide() : null; }
  /** if (x == null) x = "a"; */
  private boolean isFilled(Expression e, IVariableBinding v) {
    for (ASTNode n = e; n.getParent() != null && !(n instanceof BodyDeclaration); n = n.getParent()) if (n.getParent() instanceof Block b) for (int i = b.statements().indexOf(n) - 1; i >= 0; i--) {
      if (!(b.statements().get(i) instanceof IfStatement s) || s.getElseStatement() != null || said(s.getExpression(), false, v) == null || Code.list(s.getThenStatement()).isEmpty()) continue; List<ASTNode> all = flow.writes(v); int from = s.getStartPosition(), at = e.getStartPosition(); List<ASTNode> behind = all.stream().filter(one -> one.getStartPosition() >= from && Code.end(one) <= at).toList();
      return behind.size() == 1 && Code.end(behind.get(0)) <= Code.end(s) && Code.list(s.getThenStatement()).contains(behind.get(0).getParent()) && isThere(given(behind.get(0))) && flow.isSteady(v, s, e);
    }
    return false;
  }

  /** What a condition says: Boolean.TRUE when it needs an object in the variable. */
  private Boolean said(Expression test, boolean holds, IVariableBinding v) {
    test = Code.bare(test); if (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return said(p.getOperand(), !holds, v);
    if (test instanceof InstanceofExpression i) return holds && is(i.getLeftOperand(), v) ? true : null; if (test instanceof PatternInstanceofExpression i) return holds && is(i.getLeftOperand(), v) ? true : null;
    if (test instanceof MethodInvocation m && holds && (Code.calls(m, "java.lang.String", "equals") || Code.calls(m, "java.lang.String", "equalsIgnoreCase"))) return is((Expression) m.arguments().get(0), v) ? true : null; if (!(test instanceof InfixExpression x)) return null;
    if (x.getOperator() == (holds ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR)) { for (Expression one : Common.operands(x)) if (said(one, holds, v) != null) return true; return null; }
    return !x.hasExtendedOperands() && x.getOperator() == (holds ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && (Code.isNull(x.getLeftOperand()) && is(x.getRightOperand(), v) || Code.isNull(x.getRightOperand()) && is(x.getLeftOperand(), v)) ? true : null;
  }
  private static boolean is(Expression e, IVariableBinding v) { return Code.variable(Code.bare(e)) instanceof IVariableBinding b && b.getVariableDeclaration().isEqualTo(v) && (!v.isField() || Code.bare(e) instanceof SimpleName || Code.bare(e) instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression); }

  /** The places that would have failed with null in a local variable. */
  private Map<IVariableBinding, List<ASTNode>> uses;
  private List<ASTNode> used(IVariableBinding v) {
    if (uses == null) {
      uses = new HashMap<>();
      r.unit.accept(new ASTVisitor() {
        private void use(Expression e) { e = Code.bare(e); while (e instanceof CastExpression c) e = Code.bare(c.getExpression()); if (e instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding own && !own.isField()) uses.computeIfAbsent(own.getVariableDeclaration(), one -> new ArrayList<>()).add(e); }
        @Override public boolean visit(SimpleName n) { if (n.resolveUnboxing()) use(n); return true; }
        @Override public boolean visit(MethodInvocation n) { if (n.getExpression() != null) use(n.getExpression()); if (Code.calls(n, "java.util.Objects", "requireNonNull")) use((Expression) n.arguments().get(0)); return true; }
        @Override public boolean visit(FieldAccess n) { use(n.getExpression()); return true; } @Override public boolean visit(QualifiedName n) { if (n.resolveBinding() instanceof IVariableBinding) use(n.getQualifier()); return true; }
        @Override public boolean visit(ArrayAccess n) { use(n.getArray()); return true; } @Override public boolean visit(EnhancedForStatement n) { use(n.getExpression()); return true; } @Override public boolean visit(SynchronizedStatement n) { use(n.getExpression()); return true; }
        @Override public boolean visit(SwitchStatement n) { if (n.statements().stream().noneMatch(item -> item instanceof SwitchCase c && c.expressions().stream().anyMatch(one -> one instanceof NullLiteral))) use(n.getExpression()); return true; }
      });
    }
    return uses.getOrDefault(v, List.of());
  }
  /** Whether a method always gives an object: one of the JDK, or one of this file that nobody can override. */
  private boolean isGiven(MethodInvocation m) {
    IMethodBinding own = m.resolveMethodBinding(); if (own == null || own.getDeclaringClass() == null) return false; own = own.getMethodDeclaration(); ITypeBinding in = own.getDeclaringClass().getErasure(); String name = own.getName();
    if (!in.isFromSource()) { if (Code.is(in, "java.lang.String") && name.equals("valueOf")) return Code.isPrimitive(own.getParameterTypes()[0], "int"); if (Code.is(in, "java.util.Optional") && name.equals("orElse")) return isThere((Expression) m.arguments().get(0)); return GIVING.getOrDefault(in.getQualifiedName(), Set.of()).contains(name); }
    if (in.isEnum() && name.equals("valueOf")) return true; if (!Modifier.isStatic(own.getModifiers()) && !Modifier.isPrivate(own.getModifiers()) && !Modifier.isFinal(own.getModifiers()) && !Modifier.isFinal(in.getModifiers())) return false;
    if (!(r.unit.findDeclaringNode(own) instanceof MethodDeclaration made) || made.getBody() == null || !asked.add(own)) return false; List<Expression> all = new ArrayList<>();
    made.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { all.add(n.getExpression()); return true; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } });
    try { return !all.isEmpty() && all.stream().allMatch(one -> one != null && isThere(one)); } finally { asked.remove(own); }
  }
}
