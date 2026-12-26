import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Inspections of what calls do: a method that calls itself without an end, and an "assert" that changes something. */
final class StatementCalls {
  private final Report r; private final StatementEffects effects;
  StatementCalls(Report report, StatementEffects effects) { r = report; this.effects = effects; }

  // ---- a method that calls itself
  void look(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (n.getBody() == null || own == null || n.isConstructor() || !r.on("InfiniteRecursion")) return;
    if (!mayReturn(n.getBody(), own) && calls(n.getBody(), own)) r.add("InfiniteRecursion", n.getName(), "The method '" + n.getName() + "()' calls itself every time and can only end with an error");
  }
  /** Whether a "return" can come before the method calls itself. */
  private boolean mayReturn(Statement s, IMethodBinding own) {
    if (s instanceof ReturnStatement e) return !calls(e.getExpression(), own);
    if (s instanceof Block b) { for (Statement one : Code.list(b)) { if (mayReturn(one, own)) return true; if (calls(one, own)) return false; } return false; }
    if (s instanceof IfStatement i) return !calls(i.getExpression(), own) && (mayReturn(i.getThenStatement(), own) || i.getElseStatement() != null && mayReturn(i.getElseStatement(), own));
    if (s instanceof WhileStatement w) return !calls(w.getExpression(), own) && mayReturn(w.getBody(), own); if (s instanceof DoStatement d) return mayReturn(d.getBody(), own); if (s instanceof EnhancedForStatement f) return !calls(f.getExpression(), own) && mayReturn(f.getBody(), own);
    if (s instanceof ForStatement f) return !starts(f, own) && mayReturn(f.getBody(), own); if (s instanceof LabeledStatement l) return mayReturn(l.getBody(), own); if (s instanceof SynchronizedStatement y) return mayReturn(y.getBody(), own);
    if (s instanceof SwitchStatement w) return w.statements().stream().anyMatch(one -> mayReturn((Statement) one, own));
    return s instanceof TryStatement t && !(t.getFinally() != null && calls(t.getFinally(), own)) && (mayReturn(t.getBody(), own) || StatementTries.clauses(t).stream().anyMatch(c -> mayReturn(c.getBody(), own)) || t.getFinally() != null && mayReturn(t.getFinally(), own));
  }
  private boolean starts(ForStatement f, IMethodBinding own) { return f.initializers().stream().anyMatch(e -> calls((Expression) e, own)) || calls(f.getExpression(), own); }
  /** Whether a statement calls the method each time it runs. What a "switch" does is left open. */
  private boolean calls(Statement s, IMethodBinding own) {
    if (s instanceof ExpressionStatement e) return calls(e.getExpression(), own); if (s instanceof ReturnStatement e) return calls(e.getExpression(), own); if (s instanceof VariableDeclarationStatement d) return d.fragments().stream().anyMatch(f -> calls(((VariableDeclarationFragment) f).getInitializer(), own));
    if (s instanceof Block b) return Code.list(b).stream().anyMatch(one -> calls(one, own)); if (s instanceof IfStatement i) return calls(i.getExpression(), own) || i.getElseStatement() != null && calls(i.getThenStatement(), own) && calls(i.getElseStatement(), own);
    if (s instanceof WhileStatement w) return calls(w.getExpression(), own) || isTrue(w.getExpression()) && calls(w.getBody(), own); if (s instanceof DoStatement d) return calls(d.getBody(), own) || calls(d.getExpression(), own); if (s instanceof ForStatement f) return starts(f, own) || isTrue(f.getExpression()) && calls(f.getBody(), own);
    if (s instanceof EnhancedForStatement f) return calls(f.getExpression(), own); if (s instanceof LabeledStatement l) return calls(l.getBody(), own); if (s instanceof SynchronizedStatement y) return calls(y.getBody(), own); return s instanceof TryStatement t && (calls(t.getBody(), own) || t.getFinally() != null && calls(t.getFinally(), own));
  }
  private static boolean isTrue(Expression e) { return e != null && Boolean.TRUE.equals(Code.truth(e)); }
  private boolean calls(Expression e, IMethodBinding own) {
    if (e == null) return false; boolean[] found = { false };
    e.accept(new ASTVisitor() {
      @Override public boolean visit(MethodInvocation m) { Expression on = m.getExpression(); if (m.resolveMethodBinding() != null && own.isEqualTo(m.resolveMethodBinding().getMethodDeclaration()) && (on == null || on instanceof ThisExpression || Modifier.isStatic(own.getModifiers()))) found[0] = true; return !found[0]; }
      @Override public boolean visit(LambdaExpression m) { return false; } @Override public boolean visit(AnonymousClassDeclaration m) { return false; } @Override public boolean visit(SwitchExpression m) { return false; }
      @Override public boolean visit(ConditionalExpression m) { found[0] |= calls(m.getExpression(), own) || calls(m.getThenExpression(), own) && calls(m.getElseExpression(), own); return false; }
      @Override public boolean visit(InfixExpression m) { if (m.getOperator() != Operator.CONDITIONAL_AND && m.getOperator() != Operator.CONDITIONAL_OR) return true; m.getLeftOperand().accept(this); return false; }
    });
    return found[0];
  }

  // ---- assert
  // Methods of the library that change their object or something outside, and give an answer that an "assert" or a comparison may ask for.
  private static final Set<String> FILLS = Set.of("add", "addAll", "remove", "removeAll", "retainAll", "set", "removeFirst", "removeLast", "poll", "pollFirst", "pollLast", "offer"), MAPS = Set.of("put", "remove", "putIfAbsent", "computeIfAbsent", "computeIfPresent", "compute", "merge", "replace", "pollFirstEntry", "pollLastEntry"), READS = Set.of("read", "skip", "readAllBytes", "readNBytes", "transferTo", "readLine");
  private static final Map<String, Set<String>> CHANGES = Map.ofEntries(Map.entry("java.util.Collection", FILLS), Map.entry("java.util.Map", MAPS), Map.entry("java.util.Map.Entry", Set.of("setValue")), Map.entry("java.util.Collections", Set.of("addAll")), Map.entry("java.util.Iterator", Set.of("next")), Map.entry("java.util.Scanner", Set.of("next")), Map.entry("java.util.regex.Matcher", Set.of("matches", "find", "lookingAt", "reset", "replaceAll", "replaceFirst")),
    Map.entry("java.lang.StringBuilder", Set.of("append")), Map.entry("java.lang.StringBuffer", Set.of("append")), Map.entry("java.io.Writer", Set.of("append")), Map.entry("java.io.PrintStream", Set.of("append", "printf", "format")), Map.entry("java.io.InputStream", READS), Map.entry("java.io.Reader", READS), Map.entry("java.sql.ResultSet", Set.of("next")), Map.entry("java.nio.CharBuffer", Set.of("flip")));
  // These change files, whatever object they are asked of.
  private static final Map<String, Set<String>> WRITES = Map.of("java.io.File", Set.of("delete", "mkdir", "mkdirs", "createNewFile", "renameTo", "setReadOnly", "setLastModified", "setWritable", "setReadable", "setExecutable", "createTempFile"),
    "java.nio.file.Files", Set.of("deleteIfExists", "createFile", "createDirectory", "createDirectories", "createTempFile", "createTempDirectory", "createLink", "createSymbolicLink", "copy", "move", "write", "writeString", "setAttribute", "setLastModifiedTime", "setOwner", "setPosixFilePermissions"));
  void look(AssertStatement n) {
    if (!r.on("AssertWithSideEffects")) return; Expression e = Code.bare(n.getExpression()); boolean[] found = { false };
    // Of a condition that is one call only the method itself counts.
    if (e instanceof MethodInvocation m) found[0] = isChange(m); else e.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode x) { return !found[0]; }
      @Override public boolean visit(Assignment x) { found[0] = true; return false; }
      @Override public boolean visit(PostfixExpression x) { found[0] = true; return false; }
      @Override public boolean visit(PrefixExpression x) { return !(found[0] = x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT); }
      @Override public boolean visit(MethodInvocation x) { return !(found[0] = isChange(x)); }
    });
    if (found[0]) r.add("AssertWithSideEffects", n.getStartPosition(), n.getStartPosition() + 6, "The condition of 'assert' changes something, which only happens with assertions on");
  }
  private boolean isChange(MethodInvocation m) {
    IMethodBinding b = m.resolveMethodBinding(); if (b == null) return false; MethodDeclaration own = effects.declared(b); if (own != null) return own.getBody() != null && writes(own.getBody()); if (isWriting(b)) return true;
    // A new object that nobody else knows may change.
    Expression on = m.getExpression(); if (Modifier.isStatic(b.getModifiers()) && !m.arguments().isEmpty()) on = (Expression) m.arguments().get(0); on = Code.bare(on); if (on instanceof ClassInstanceCreation made && ((List<?>) made.arguments()).stream().noneMatch(a -> Code.isA(Code.type((Expression) a), "java.io.Reader") || Code.isA(Code.type((Expression) a), "java.io.InputStream")) || Code.calls(on, "java.util.regex.Pattern", "matcher") || Code.calls(on, "java.util.List", "of") || Code.calls(on, "java.util.Set", "of") || Code.calls(on, "java.util.Map", "of")) return false; return isChange(b);
  }
  private static boolean isWriting(IMethodBinding b) { return WRITES.getOrDefault(Code.name(b.getDeclaringClass()), Set.of()).contains(b.getName()); }
  /** Whether a method of the library changes its object or something outside. */
  static boolean isChange(IMethodBinding b) {
    String name = b.getName(); ITypeBinding in = b.getDeclaringClass(); if (in == null || !Code.name(in).startsWith("java.")) return false; if (isWriting(b)) return true;
    if (name.equals("poll") && b.getParameterTypes().length > 0 || name.equals("offer") && b.getParameterTypes().length > 1 || name.equals("next") && Code.is(in, "java.util.Scanner") && b.getParameterTypes().length > 0) return false;
    for (Map.Entry<String, Set<String>> one : CHANGES.entrySet()) if (one.getValue().contains(name) && (one.getKey().equals("java.util.Collections") ? Code.is(in, one.getKey()) : Code.isA(in, one.getKey()))) return true; return false;
  }
  /** Whether a method writes a field, also in a lambda or a class in it. What other methods do isn't followed. */
  private static boolean writes(Block b) {
    boolean[] found = { false }; b.accept(new ASTVisitor() {
      private void look(Expression set) { IVariableBinding v = Code.variable(set); found[0] |= v != null && v.isField(); }
      @Override public boolean visit(Assignment n) { look(n.getLeftHandSide()); return !found[0]; }
      @Override public boolean visit(PostfixExpression n) { look(n.getOperand()); return !found[0]; }
      @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) look(n.getOperand()); return !found[0]; }
    }); return found[0];
  }
}
