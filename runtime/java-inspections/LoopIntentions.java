import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Loops, and statements that could be one. */
final class LoopIntentions {
  private final Intentions i; private final String end;
  LoopIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    EnhancedForStatement each = i.header(EnhancedForStatement.class); if (each != null) { stream(each); entries(each); if (i.onWord(each, "for")) indexed(each); }
    ForStatement n = i.header(ForStatement.class); if (n != null && i.onWord(n, "for")) { range(n); whileLoop(n); reverse(n); unroll(n); }
    WhileStatement w = i.header(WhileStatement.class); if (w != null && i.onWord(w, "while")) { condition(w); moved(w); doLoop(w); }
    for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) if (up instanceof DoStatement d && (i.onWord(d, "do") || i.on(i.text.indexOf("while", Code.end(d.getBody())), 5))) { whileLoop(d); break; }
    if (i.statement() instanceof ExpressionStatement s) { collapse(s); choice(s); }
  }

  /** The name of one item of a collection. */
  static String one(Intentions i, Expression all, ITypeBinding type, ASTNode place) {
    String name = Code.bare(all) instanceof Name n ? n.isQualifiedName() ? ((QualifiedName) n).getName().getIdentifier() : n.getFullyQualifiedName() : Code.bare(all) instanceof FieldAccess f ? f.getName().getIdentifier() : "";
    String single = name.endsWith("ies") && name.length() > 4 ? name.substring(0, name.length() - 3) + "y" : name.matches(".*[a-rt-z]s") && name.length() > 2 && !name.endsWith("us") && !name.endsWith("is") ? name.substring(0, name.length() - 1) : null; return Intentions.free(place, single != null ? single : named(type));
  }
  /** The name of a value of a type. */
  static String named(ITypeBinding t) {
    if (t == null) return "item"; if (t.isPrimitive()) return switch (t.getName()) { case "boolean" -> "b"; case "char" -> "c"; case "long" -> "l"; case "double" -> "v"; case "float" -> "v"; case "byte" -> "b"; default -> "i"; }; if (t.isArray()) return "items"; String name = t.getErasure().getName(); if (name.equals("String")) return "s"; if (name.equals("Object") || t.isTypeVariable()) return "o";
    if (Code.isBox(t)) return name.substring(0, 1).toLowerCase(); int at = 0; while (at + 1 < name.length() && Character.isUpperCase(name.charAt(at + 1)) && Character.isUpperCase(name.charAt(at))) at++; return name.substring(0, Math.max(1, at)).toLowerCase() + name.substring(Math.max(1, at));
  }
  private static boolean has(ASTNode body, Class<?>... kinds) { boolean[] found = { false }; body.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { if (n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration || n instanceof AbstractTypeDeclaration) return false; for (Class<?> kind : kinds) found[0] |= kind.isInstance(n); return !found[0]; } }); return found[0]; }
  private static boolean declares(Statement body) { return Code.list(body).stream().anyMatch(s -> s instanceof VariableDeclarationStatement || s instanceof TypeDeclarationStatement); }
  /** Several statements where one stood. */
  private String several(Statement s, List<String> all) { String in = i.indent(s); return s.getParent() instanceof Block || s.getParent() instanceof SwitchStatement ? String.join(end + in, all) : i.block(String.join(end + in + i.step(), all.stream().map(x -> Intentions.moved(x, in, in + i.step())).toList()), in); }

  // ---- streams
  /** Whether code could stand in a lambda: no jumps out of it, no changed or changing variables of the method, no checked exceptions. */
  boolean isClosed(ASTNode body, IVariableBinding... own) {
    if (has(body, BreakStatement.class, ContinueStatement.class, ReturnStatement.class, YieldStatement.class)) return false; boolean[] closed = { true };
    body.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) {
        if (n.isDeclaration() || !(n.resolveBinding() instanceof IVariableBinding v) || v.isField()) return true; ASTNode at = i.unit.findDeclaringNode(v.getVariableDeclaration()); if (at != null && at.getStartPosition() >= body.getStartPosition() && at.getStartPosition() < Code.end(body)) return true;
        for (IVariableBinding item : own) if (item != null && item.isEqualTo(v)) { if (Code.isWritten(n)) closed[0] = false; return true; } if (Code.isWritten(n) || !v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers())) closed[0] = false; return true;
      }
      private void thrown(IMethodBinding m) { if (m != null) for (ITypeBinding t : m.getExceptionTypes()) if (!Code.isA(t, "java.lang.RuntimeException") && !Code.isA(t, "java.lang.Error")) closed[0] = false; }
      @Override public boolean visit(MethodInvocation n) { thrown(n.resolveMethodBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { thrown(n.resolveMethodBinding()); return true; } @Override public boolean visit(ClassInstanceCreation n) { thrown(n.resolveConstructorBinding()); return true; } @Override public boolean visit(ThrowStatement n) { ITypeBinding t = Code.type(n.getExpression()); if (!Code.isA(t, "java.lang.RuntimeException") && !Code.isA(t, "java.lang.Error")) closed[0] = false; return true; }
      @Override public boolean visit(LambdaExpression n) { return true; }
    }); return closed[0];
  }
  private String action(Statement body, IVariableBinding v, String in) {
    Statement only = Code.only(body); String name = v.getName();
    if (Code.expression(only) instanceof MethodInvocation m && m.typeArguments().isEmpty()) {
      boolean given = m.arguments().size() == 1 && Code.bare((Expression) m.arguments().get(0)) instanceof SimpleName s && v.isEqualTo(Code.own(s)), itself = m.arguments().isEmpty() && Code.own(m.getExpression()) != null && v.isEqualTo(Code.own(m.getExpression())); IMethodBinding b = Code.method(m);
      if (given && (m.getExpression() == null || Code.uses(m.getExpression(), v).isEmpty())) { String named = through(m, b); if (named != null) return named; }
      if (itself && b != null && !v.getType().isPrimitive()) return i.type(v.getType().getErasure()) + "::" + b.getName();
    }
    if (only instanceof ExpressionStatement e) return name + " -> " + Intentions.moved(i.text(e.getExpression()), i.indent(e), in); return name + " -> " + i.block(body, in);
  }
  /** A call with one argument as the name of its method. */
  private String through(MethodInvocation m, IMethodBinding b) {
    if (b == null || b.isVarargs()) return null; if (Modifier.isStatic(b.getModifiers())) return i.type(b.getDeclaringClass().getErasure()) + "::" + b.getName(); if (m.getExpression() == null) return "this::" + b.getName();
    return has(m.getExpression(), MethodInvocation.class, ClassInstanceCreation.class) ? null : i.text(m.getExpression()) + "::" + b.getName();
  }
  private void stream(EnhancedForStatement n) {
    IVariableBinding v = n.getParameter().resolveBinding(); ITypeBinding from = Code.type(n.getExpression()); if (v == null || from == null || !isClosed(n.getBody(), v)) return; String in = i.indent(n), all = i.in(n.getExpression(), 16), title = "Collapse loop with stream 'forEach";
    Statement only = Code.only(n.getBody()), body = n.getBody(); String test = ""; if (only instanceof IfStatement c && c.getElseStatement() == null && !Intentions.leans(c.getThenStatement(), c.getExpression())) { test = ".filter(" + v.getName() + " -> " + i.bare(c.getExpression()) + ")"; body = c.getThenStatement(); } String does = action(body, v, in);
    if (from.isArray()) { String start = "~java.util.Arrays.stream(" + i.bare(n.getExpression()) + ")" + test; if (from.getComponentType().isPrimitive() && !from.getComponentType().getName().matches("int|long|double")) return; i.offer(title + "()'", n, start + ".forEach(" + does + ");"); i.offer(title + "Ordered()'", n, start + ".forEachOrdered(" + does + ");"); }
    else if (Code.isA(from, "java.util.Collection")) i.offer(title + "()'", n, all + (test.isEmpty() ? "" : ".stream()" + test) + ".forEach(" + does + ");");
  }
  /** for (Map.Entry<K, V> entry : map.entrySet()) → map.forEach((key, value) -> …) */
  private void entries(EnhancedForStatement n) {
    IVariableBinding v = n.getParameter().resolveBinding(); if (v == null || !(Code.bare(n.getExpression()) instanceof MethodInvocation m) || !Code.calls(m, "java.util.Map", "entrySet") || m.getExpression() == null || !isClosed(n.getBody(), v)) return; List<ASTNode> calls = new ArrayList<>();
    for (SimpleName use : Code.uses(n.getBody(), v)) { if (!(use.getParent() instanceof MethodInvocation c) || c.getExpression() != use || !c.arguments().isEmpty() || !c.getName().getIdentifier().matches("getKey|getValue")) return; calls.add(c); }
    String key = Intentions.free(n, "key"), value = Intentions.free(n, "value"), in = i.indent(n); if (isNamed(n.getBody(), key) || isNamed(n.getBody(), value)) return; java.util.function.Function<ASTNode, String> word = c -> ((MethodInvocation) c).getName().getIdentifier().equals("getKey") ? key : value; Statement only = Code.only(n.getBody());
    String code = only instanceof ExpressionStatement e ? Intentions.moved(i.with(e.getExpression(), calls, word), i.indent(e), in) : Intentions.moved(i.with(n.getBody() instanceof Block ? n.getBody() : only, calls, word), i.indent(n.getBody()), in); if (!(only instanceof ExpressionStatement) && !(n.getBody() instanceof Block)) return;
    i.offer("Replace with 'Map.forEach()'", n, i.in(m.getExpression(), 16) + ".forEach((" + key + ", " + value + ") -> " + code + ");");
  }
  private static boolean isNamed(ASTNode in, String name) { boolean[] found = { false }; in.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.isDeclaration() && n.getIdentifier().equals(name)) found[0] = true; return true; } }); return found[0]; }
  /** for (int x = from; x < to; x++) */
  private record Count(IVariableBinding v, Expression from, Operator to, Expression last, int step) {}
  private Count count(ForStatement n) {
    if (n.initializers().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || n.updaters().size() != 1 || !(Code.bare(n.getExpression()) instanceof InfixExpression e) || e.hasExtendedOperands()) return null; VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); IVariableBinding v = f.resolveBinding(); Expression by = (Expression) n.updaters().get(0);
    if (v == null || f.getInitializer() == null || !Code.isWhole(v.getType()) || !v.isEqualTo(Code.own(e.getLeftOperand())) || !Code.uses(e.getRightOperand(), v).isEmpty()) return null; Expression changed = by instanceof PostfixExpression p ? p.getOperand() : by instanceof PrefixExpression q ? q.getOperand() : null; if (changed == null || !v.isEqualTo(Code.own(changed))) return null; int step = i.text(by).contains("++") ? 1 : -1; Operator o = e.getOperator();
    if (step > 0 ? o != Operator.LESS && o != Operator.LESS_EQUALS && o != Operator.NOT_EQUALS : o != Operator.GREATER && o != Operator.GREATER_EQUALS && o != Operator.NOT_EQUALS) return null; for (SimpleName use : Code.uses(n.getBody(), v)) if (Code.isWritten(use)) return null; return new Count(v, f.getInitializer(), o, e.getRightOperand(), step);
  }
  private void range(ForStatement n) {
    Count c = count(n); if (c == null || c.step < 0 || !Code.isPrimitive(c.v.getType(), "int") || !isClosed(n.getBody(), c.v)) return; String in = i.indent(n), title = "Collapse loop with stream 'forEach"; if (items(n, c, title, in)) return; String start = "~java.util.stream.IntStream." + (c.to == Operator.LESS_EQUALS ? "rangeClosed(" : "range(") + i.bare(c.from) + ", " + i.bare(c.last) + ")"; Statement only = Code.only(n.getBody()), body = n.getBody();
    if (only instanceof IfStatement t && t.getElseStatement() == null && !Intentions.leans(t.getThenStatement(), t.getExpression())) { start += ".filter(" + c.v.getName() + " -> " + i.bare(t.getExpression()) + ")"; body = t.getThenStatement(); } String does = action(body, c.v, in); i.offer(title + "()'", n, start + ".forEach(" + does + ");"); i.offer(title + "Ordered()'", n, start + ".forEachOrdered(" + does + ");");
  }

  /** for (int i = 0; i < all.length; i++) use(all[i]): nothing but the items is needed. */
  private boolean items(ForStatement n, Count c, String title, String in) {
    if (c.to != Operator.LESS || !Code.isWholeValue(Code.bare(c.from), 0) || !(Code.bare(c.last) instanceof QualifiedName length) || !length.getName().getIdentifier().equals("length") || !(length.getQualifier().resolveBinding() instanceof IVariableBinding all) || all.getType() == null || !all.getType().isArray()) return false;
    ITypeBinding type = all.getType().getComponentType(); if (type.isPrimitive() && !type.getName().matches("int|long|double")) return false; List<ASTNode> items = new ArrayList<>();
    for (SimpleName use : Code.uses(n.getBody(), c.v)) { if (!(use.getParent() instanceof ArrayAccess a) || a.getIndex() != use || !(a.getArray() instanceof Name name) || !all.isEqualTo(name.resolveBinding()) || Code.above(a) instanceof PostfixExpression || Code.above(a) instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT) || Code.above(a) instanceof Assignment s && Code.bare(s.getLeftHandSide()) == a) return false; items.add(a); } if (items.isEmpty()) return false;
    Statement only = Code.only(n.getBody()), body = n.getBody(); String item = one(i, length.getQualifier(), type, n), start = "~java.util.Arrays.stream(" + i.text(length.getQualifier()) + ")", does = null;
    if (only instanceof IfStatement t && t.getElseStatement() == null && !Intentions.leans(t.getThenStatement(), t.getExpression())) { start += ".filter(" + item + " -> " + i.with(Code.bare(t.getExpression()), in(items, t.getExpression()), x -> item) + ")"; body = t.getThenStatement(); only = Code.only(body); }
    if (Code.expression(only) instanceof MethodInvocation m && m.typeArguments().isEmpty() && m.arguments().size() == 1 && in(items, body).size() == 1 && Code.bare((Expression) m.arguments().get(0)) == in(items, body).get(0)) does = through(m, Code.method(m));
    if (does == null) does = item + " -> " + (only instanceof ExpressionStatement e ? Intentions.moved(i.with(e.getExpression(), in(items, e), x -> item), i.indent(e), in) : body instanceof Block ? Intentions.moved(i.with(body, in(items, body), x -> item), i.indent(body), in) : i.block(Intentions.moved(i.with(body, in(items, body), x -> item), i.indent(body), in + i.step()), in));
    i.offer(title + "()'", n, start + ".forEach(" + does + ");"); i.offer(title + "Ordered()'", n, start + ".forEachOrdered(" + does + ");"); return true;
  }
  private static List<ASTNode> in(List<ASTNode> items, ASTNode part) { return items.stream().filter(x -> x.getStartPosition() >= part.getStartPosition() && Code.end(x) <= Code.end(part)).toList(); }

  // ---- one kind of loop for another
  private void indexed(EnhancedForStatement n) {
    ITypeBinding from = Code.type(n.getExpression()); if (from == null) return; String in = i.indent(n), deeper = in + i.step(), all = i.in(n.getExpression(), 16), declared = i.text(n.getParameter()), title = "Replace for-each loop with "; boolean array = from.isArray(), list = Code.isA(from, "java.util.List"); boolean simple = Code.bare(n.getExpression()) instanceof Name || Code.bare(n.getExpression()) instanceof FieldAccess; String at = Intentions.free(n.getBody(), Code.isTaken(n, "i") ? "j" : "i"), name = Code.bare(n.getExpression()) instanceof SimpleName s ? s.getIdentifier() : "items"; String inner = i.inside(n.getBody(), deeper);
    if ((array || list) && simple) {
      String size = array ? ".length" : ".size()", value = array ? "[" + at + "]" : ".get(" + at + ")", first = declared + " = " + all + value + ";", body = i.block(first + (inner.isEmpty() ? "" : end + deeper + inner), in), length = Intentions.free(n, name + (array ? "Length" : "Size"));
      i.offer(title + "indexed 'for' loop", n, "for (int " + at + " = 0; " + at + " < " + all + size + "; " + at + "++) " + body); i.offer(title + "optimized indexed 'for' loop", n, "for (int " + at + " = 0, " + length + " = " + all + size + "; " + at + " < " + length + "; " + at + "++) " + body);
    }
    if (!array) { ITypeBinding item = n.getParameter().resolveBinding() == null ? null : n.getParameter().resolveBinding().getType(); if (item == null) return; ITypeBinding held = iterated(from); String type = held != null && held.isCapture() ? i.wild(held.getWildcard()) : held != null && held.isWildcardType() ? i.wild(held) : i.type(held != null ? held : item), it = Intentions.free(n, "iterator"); i.offer(title + "iterator 'for' loop", n, "for (~java.util.Iterator<" + (item.isPrimitive() && held == null ? "Object" : type) + "> " + it + " = " + all + ".iterator(); " + it + ".hasNext(); ) " + i.block(declared + " = " + it + ".next();" + (inner.isEmpty() ? "" : end + deeper + inner), in)); }
  }
  private static ITypeBinding iterated(ITypeBinding t) { if (t == null) return null; if (Code.is(t, "java.lang.Iterable")) return t.getTypeArguments().length == 1 ? t.getTypeArguments()[0] : null; for (ITypeBinding up : t.getInterfaces()) { ITypeBinding found = iterated(up); if (found != null) return found; } return iterated(t.getSuperclass()); }
  private void whileLoop(ForStatement n) {
    if (has(n.getBody(), ContinueStatement.class) && !n.updaters().isEmpty() || n.getParent() instanceof LabeledStatement) return; String in = i.indent(n), deeper = in + i.step(), inner = i.inside(n.getBody(), deeper); for (Object u : n.updaters()) inner += (inner.isEmpty() ? "" : end + deeper) + i.text((ASTNode) u) + ";";
    String loop = "while (" + (n.getExpression() == null ? "true" : i.bare(n.getExpression())) + ") " + i.block(inner, in); if (n.initializers().isEmpty()) { i.offer("Replace with 'while'", n, loop); return; } List<String> all = new ArrayList<>(); for (Object item : n.initializers()) all.add(i.text((ASTNode) item) + ";"); all.add(loop);
    boolean taken = false; if (n.initializers().get(0) instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) { String name = ((VariableDeclaration) f).getName().getIdentifier(); boolean[] other = { false }; n.getParent().accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode x) { if (x instanceof VariableDeclaration v && v.getName().getIdentifier().equals(name) && v != f) other[0] = true; return x != n; } }); taken |= other[0]; }
    i.offer("Replace with 'while'", n, taken ? i.block(String.join(end + deeper, all.stream().map(x -> Intentions.moved(x, in, deeper)).toList()), in) : several(n, all));
  }
  private void reverse(ForStatement n) {
    Count c = count(n); if (c == null || c.to == Operator.NOT_EQUALS) return; String name = c.v.getName(); boolean up = c.step > 0, closed = c.to == Operator.LESS_EQUALS || c.to == Operator.GREATER_EQUALS; String start, test;
    if (closed) start = i.bare(c.last); else start = up ? less(c.last) : more(c.last); if (!up && Code.bare(c.from) instanceof InfixExpression e && e.getOperator() == Operator.MINUS && !e.hasExtendedOperands() && Code.isWholeValue(e.getRightOperand(), 1)) test = name + " < " + i.text(e.getLeftOperand()); else test = name + (up ? " >= " : " <= ") + i.in(c.from, 11);
    VariableDeclarationExpression d = (VariableDeclarationExpression) n.initializers().get(0); VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); i.offer("Reverse direction of for loop", p -> { p.fix("", f.getInitializer(), start); p.fix("", n.getExpression(), test); p.fix("", (ASTNode) n.updaters().get(0), i.text((ASTNode) n.updaters().get(0)).replace(up ? "++" : "--", up ? "--" : "++")); });
  }
  private String less(Expression e) { Long value = Code.bare(e) instanceof NumberLiteral ? Code.whole(e) : null; return value != null ? String.valueOf(value - 1) : Code.bare(e) instanceof InfixExpression x && x.getOperator() == Operator.PLUS && !x.hasExtendedOperands() && Code.isWholeValue(x.getRightOperand(), 1) ? i.text(x.getLeftOperand()) : i.in(e, 12) + " - 1"; }
  private String more(Expression e) { Long value = Code.bare(e) instanceof NumberLiteral ? Code.whole(e) : null; return value != null ? String.valueOf(value + 1) : i.in(e, 12) + " + 1"; }
  /** How many items an array has that is never another one. */
  private Long length(Expression e) {
    if (!(Code.bare(e) instanceof QualifiedName q) || !q.getName().getIdentifier().equals("length") || !(q.getQualifier().resolveBinding() instanceof IVariableBinding v) || v.isField() || !v.isEffectivelyFinal() && !Modifier.isFinal(v.getModifiers()) || !(i.unit.findDeclaringNode(v.getVariableDeclaration()) instanceof VariableDeclaration d) || d.getInitializer() == null) return null;
    Expression made = Code.bare(d.getInitializer()); if (made instanceof ArrayCreation c) { if (c.getInitializer() == null) return c.dimensions().isEmpty() ? null : Code.whole((Expression) c.dimensions().get(0)); made = c.getInitializer(); } return made instanceof ArrayInitializer a ? (long) a.expressions().size() : null;
  }
  private void unroll(ForStatement n) {
    Count c = count(n); if (c == null || c.to == Operator.NOT_EQUALS || has(n.getBody(), BreakStatement.class, ContinueStatement.class) || n.getParent() instanceof LabeledStatement) return; Long a = Code.whole(c.from), b = Code.whole(c.last); if (b == null) b = length(c.last); if (a == null || b == null || Code.list(n.getBody()).isEmpty()) return; boolean closed = c.to == Operator.LESS_EQUALS || c.to == Operator.GREATER_EQUALS; long times = (c.step > 0 ? b - a : a - b) + (closed ? 1 : 0); if (times < 1 || times > 50) return;
    String in = i.indent(n); List<String> all = new ArrayList<>(); List<SimpleName> uses = Code.uses(n.getBody(), c.v); boolean own = declares(n.getBody());
    for (long k = 0; k < times; k++) { String value = String.valueOf(a + k * c.step); if (own) { String code = i.with(n.getBody(), uses, x -> value); all.add(Intentions.moved(code, i.indent(n.getBody()), in)); } else for (Statement s : Code.list(n.getBody())) all.add(Intentions.moved(i.with(s, uses.stream().filter(u -> u.getStartPosition() >= s.getStartPosition() && u.getStartPosition() < Code.end(s)).toList(), x -> value), i.indent(s), in)); }
    i.offer("Unroll loop", n, several(n, all));
  }
  private void condition(WhileStatement n) {
    if (Boolean.TRUE.equals(Code.truth(n.getExpression()))) return; String in = i.indent(n), deeper = in + i.step(), inner = i.inside(n.getBody(), deeper); i.offer("Extract condition to internal 'if' statement", n, "while (true) " + i.block("if (" + i.not(n.getExpression()) + ") break;" + (inner.isEmpty() ? "" : end + deeper + inner), in));
  }
  /** while (true) { if (done) break; … } → while (!done) { … } */
  private void moved(WhileStatement n) {
    if (!Boolean.TRUE.equals(Code.truth(n.getExpression())) || !(n.getBody() instanceof Block b)) return; List<Statement> all = Code.list(b); if (all.isEmpty() || !(all.get(0) instanceof IfStatement s) || s.getElseStatement() != null || !(Code.only(s.getThenStatement()) instanceof BreakStatement x) || x.getLabel() != null || !Intentions.binds(s.getExpression()).isEmpty()) return;
    int from = s.getStartPosition(), to = all.size() > 1 ? all.get(1).getStartPosition() : Code.end(s); if (i.hasComment(from, to)) return; i.offer("Move condition to loop", p -> { p.fix("", n.getExpression(), i.not(s.getExpression())); if (all.size() > 1) p.fix("", from, to, ""); else p.fix("", b, "{" + end + i.indent(n) + "}"); });
  }
  private void doLoop(WhileStatement n) {
    String in = i.indent(n), test = i.bare(n.getExpression()), title = "Replace 'while' with 'do while'"; if (Boolean.TRUE.equals(Code.truth(n.getExpression()))) { i.offer(title, n, "do " + i.block(n.getBody(), in) + " while (true);"); return; } if (n.getParent() instanceof LabeledStatement || !Intentions.binds(n.getExpression()).isEmpty()) return;
    String deeper = in + i.step(); i.offer(title, n, "if (" + test + ") " + i.block("do " + i.block(n.getBody(), deeper) + " while (" + test + ");", in));
  }
  private void whileLoop(DoStatement n) {
    String in = i.indent(n), title = "Replace 'do while' loop with 'while' loop", loop = "while (" + i.bare(n.getExpression()) + ") " + i.block(n.getBody(), in); if (Boolean.TRUE.equals(Code.truth(n.getExpression()))) { i.offer(title, n, loop); return; } if (has(n.getBody(), BreakStatement.class, ContinueStatement.class) || n.getParent() instanceof LabeledStatement) return;
    List<String> all = new ArrayList<>(); if (declares(n.getBody())) all.add(i.block(n.getBody(), in)); else if (!Code.list(n.getBody()).isEmpty()) all.add(i.inside(n.getBody(), in)); all.add(loop); i.offer(title, n, several(n, all));
  }

  /** value; → switch (value) { } */
  private void choice(ExpressionStatement s) {
    ITypeBinding t = Code.type(s.getExpression()); if (t == null || s.getExpression() instanceof Assignment || !t.isEnum() && !Code.is(t, "java.lang.String", "java.lang.Integer", "java.lang.Character", "java.lang.Short", "java.lang.Byte") && !(Code.isWhole(t) && !t.getName().equals("long"))) return; String in = i.indent(s); i.offer("Create switch statement", s, "switch (" + i.bare(s.getExpression()) + ") {" + end + in + "}");
  }

  // ---- statements that differ in one value
  void collapse(Statement n) {
    if (!(n.getParent() instanceof Block)) return; List<Statement> all = new ArrayList<>(List.of(n)); List<Expression> values = new ArrayList<>(); Expression place = null;
    for (Statement next = Code.after(n); next != null; next = Code.after(next)) { List<Expression[]> other = new ArrayList<>(); if (!differ(n, next, other) || other.size() != 1 || place != null && other.get(0)[0] != place) break; place = other.get(0)[0]; if (values.isEmpty()) values.add(place); values.add(other.get(0)[1]); all.add(next); }
    if (place == null) return; ITypeBinding t = Code.type(place); if (t == null || Code.outmost(place).getParent() instanceof Assignment a && a.getLeftHandSide() == Code.outmost(place)) return; for (Expression v : values) if (Code.type(v) == null || !Code.type(v).isEqualTo(t)) return;
    String in = i.indent(n), deeper = in + i.step(), name = Intentions.free(n, named(t)); Expression at = place; String body = Intentions.moved(i.with(n, List.of(at), x -> name), in, deeper), head; boolean counted = t.isPrimitive() && t.getName().equals("int"); for (int k = 0; k < values.size(); k++) counted &= Code.whole(values.get(k)) != null && Code.whole(values.get(k)) == Code.whole(values.get(0)) + k;
    List<String> texts = values.stream().map(i::bare).toList(); if (counted) head = "int " + name + " = " + texts.get(0) + "; " + name + " < " + (Code.whole(values.get(0)) + values.size()) + "; " + name + "++"; else if (t.isPrimitive()) head = t.getName() + " " + name + " : new " + t.getName() + "[]{" + String.join(", ", texts) + "}"; else head = i.type(t) + " " + name + " : " + "~java.util.Arrays.asList(" + String.join(", ", texts) + ")";
    i.offer("Collapse into loop", p -> p.fix("", n.getStartPosition(), Code.end(all.get(all.size() - 1)), "for (" + head + ") " + i.block(body, in)));
  }
  /** Collects the values in which two pieces of code differ. False when something else is different. */
  private static boolean differ(ASTNode a, ASTNode b, List<Expression[]> found) {
    if (Code.same(a, b)) return true; boolean value = a instanceof Expression x && b instanceof Expression y && x.resolveTypeBinding() != null && y.resolveTypeBinding() != null && !(a.getLocationInParent() == MethodInvocation.NAME_PROPERTY) && !(a.getParent() instanceof QualifiedName) && !(a.getLocationInParent() == FieldAccess.NAME_PROPERTY) && !(a instanceof Name n && n.resolveBinding() instanceof ITypeBinding) && !(a instanceof SimpleName s && s.isDeclaration()) && !(a.getParent() instanceof ExpressionStatement) && !(a instanceof LambdaExpression) && !(a instanceof MethodReference);
    if (a.getNodeType() != b.getNodeType()) { if (value) found.add(new Expression[] { (Expression) a, (Expression) b }); return value; } int before = found.size(); boolean same = true;
    for (Object item : a.structuralPropertiesForType()) {
      StructuralPropertyDescriptor d = (StructuralPropertyDescriptor) item; Object x = a.getStructuralProperty(d), y = b.getStructuralProperty(d);
      if (d.isSimpleProperty()) same &= java.util.Objects.equals(x, y); else if (d.isChildProperty()) same &= x == null ? y == null : y != null && differ((ASTNode) x, (ASTNode) y, found); else { List<?> p = (List<?>) x, q = (List<?>) y; if (p.size() != q.size()) same = false; else for (int k = 0; k < p.size() && same; k++) same &= differ((ASTNode) p.get(k), (ASTNode) q.get(k), found); }
      if (!same) break;
    }
    if (same) return true; while (found.size() > before) found.remove(found.size() - 1); if (value) found.add(new Expression[] { (Expression) a, (Expression) b }); return value;
  }
}
