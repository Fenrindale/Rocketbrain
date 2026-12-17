import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Lambdas, method references and chains of calls. */
final class FunctionIntentions {
  private final Intentions i; private final String end;
  FunctionIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    LambdaExpression n = lambda(); if (n != null && Code.single(n.resolveTypeBinding()) != null) { if (i.at <= n.getBody().getStartPosition() || n.getBody() instanceof Expression) { body(n); extract(n); } if (i.at <= n.getBody().getStartPosition()) { types(n); anonymous(n); } }
    if (n == null && i.statement() instanceof Statement s && s.getParent() instanceof Block b && b.statements().size() == 1 && b.getParent() instanceof LambdaExpression around && Code.single(around.resolveTypeBinding()) != null) extract(around);
    MethodReference r = i.expression(MethodReference.class); if (r != null) reference(r);
    MethodInvocation call = i.node instanceof MethodInvocation m ? m : i.node.getParent() instanceof MethodInvocation m && m.getName() == i.node ? m : null;
    each();
    filters(n, call); if (call != null) { arguments(call); chain(call); }
  }
  /** The lambda around the caret, not one around a class or another lambda in it. */
  private LambdaExpression lambda() { for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration) && !(up instanceof Statement); up = up.getParent()) if (up instanceof LambdaExpression n) return n; return null; }
  private static boolean isVoid(IMethodBinding m) { return Code.isPrimitive(m.getReturnType(), "void"); }
  private static IMethodBinding single(Expression n) { return n.resolveTypeBinding() == null ? null : Code.single(n.resolveTypeBinding()); }
  private static String name(Object parameter) { return ((VariableDeclaration) parameter).getName().getIdentifier(); }
  /** The types of the parameters as this place knows them. */
  private static List<ITypeBinding> parameters(LambdaExpression n) { List<ITypeBinding> all = new ArrayList<>(); for (Object p : n.parameters()) { IVariableBinding v = ((VariableDeclaration) p).resolveBinding(); all.add(v == null ? null : v.getType()); } return all; }
  private static String shown(String type) { return type.replaceAll("~(?:\\w+\\.)+(?=[A-Z])", ""); }

  private void body(LambdaExpression n) {
    if (n.getBody() instanceof Expression e) { String in = i.indent(n); i.offer("Expand lambda body to {...}", e, i.block((isVoid(Code.single(n.resolveTypeBinding())) ? "" : "return ") + Intentions.moved(i.bare(e), in, in + i.step()) + ";", in)); }
  }
  private void types(LambdaExpression n) {
    if (n.parameters().isEmpty() || !(n.parameters().get(0) instanceof VariableDeclarationFragment)) return; List<ITypeBinding> all = parameters(n); if (all.contains(null) || all.stream().anyMatch(t -> t.isCapture() || t.isWildcardType() || t.isAnonymous())) return;
    List<String> parts = new ArrayList<>(); for (int k = 0; k < all.size(); k++) parts.add(i.type(all.get(k)) + " " + name(n.parameters().get(k))); String code = "(" + String.join(", ", parts) + ")"; int arrow = arrow(n); i.offer("Expand parameter types to " + shown(code), p -> p.fix("", n.getStartPosition(), arrow, code + " "));
  }
  private int arrow(LambdaExpression n) { int from = n.parameters().isEmpty() ? n.getStartPosition() : Code.end((ASTNode) n.parameters().get(n.parameters().size() - 1)); return i.text.indexOf("->", from); }
  private void anonymous(LambdaExpression n) {
    ITypeBinding t = n.resolveTypeBinding(); IMethodBinding m = Code.single(t); List<ITypeBinding> own = parameters(n); if (own.contains(null) || t.isIntersectionType()) return; String in = i.indent(n), one = in + i.step(), two = one + i.step(); List<String> parts = new ArrayList<>(); for (int k = 0; k < own.size(); k++) parts.add(i.type(own.get(k)) + " " + name(n.parameters().get(k)));
    String result = isVoid(m) ? "void" : i.type(n.resolveMethodBinding() == null ? m.getReturnType() : n.resolveMethodBinding().getReturnType()), thrown = m.getExceptionTypes().length == 0 ? "" : " throws " + java.util.Arrays.stream(m.getExceptionTypes()).map(i::type).collect(Collectors.joining(", "));
    ITypeBinding outer = around(n); List<ThisExpression> selves = new ArrayList<>(); n.getBody().accept(new ASTVisitor() { @Override public boolean visit(ThisExpression x) { if (x.getQualifier() == null) selves.add(x); return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } @Override public boolean visit(TypeDeclaration x) { return false; } }); if (!selves.isEmpty() && (outer == null || outer.isAnonymous())) return;
    String code; if (n.getBody() instanceof Expression e) code = (isVoid(m) ? "" : "return ") + Intentions.moved(i.with(Code.bare(e), selves, x -> outer.getName() + ".this"), in, two) + ";";
    else { String all = i.with(n.getBody(), selves, x -> outer.getName() + ".this").strip(); all = all.substring(1, all.length() - 1); String inner = all.strip(); int first = n.getBody().getStartPosition() + 1; while (first < i.text.length() && Character.isWhitespace(i.text.charAt(first))) first++; code = inner.isEmpty() ? "" : Intentions.moved(inner, i.indent(first), two); }
    i.offer("Replace lambda with anonymous class", n, "new " + made(t) + "() {" + end + one + "@Override" + end + one + "public " + result + " " + m.getName() + "(" + String.join(", ", parts) + ")" + thrown + " " + i.block(code, one) + end + in + "}");
  }
  /** The type of a lambda for "new": Consumer<? super String> is made as Consumer<String>. */
  private String made(ITypeBinding t) {
    if (!t.isParameterizedType()) return i.type(t); StringBuilder out = new StringBuilder(i.type(t.getErasure())).append('<');
    for (ITypeBinding item : t.getTypeArguments()) out.append(out.charAt(out.length() - 1) == '<' ? "" : ", ").append(i.type(item.isWildcardType() ? item.getBound() : item)); return out.append('>').toString();
  }
  private static ITypeBinding around(ASTNode n) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d) return d.resolveBinding(); else if (up instanceof AnonymousClassDeclaration a) return a.resolveBinding(); return null; }

  /** The code of a lambda becomes a method of the class. */
  private void extract(LambdaExpression n) {
    BodyDeclaration member = null; ASTNode type = null; for (ASTNode up = n.getParent(); up != null; up = up.getParent()) { if (up instanceof BodyDeclaration b && !(b instanceof AbstractTypeDeclaration)) member = b; if (up instanceof AbstractTypeDeclaration || up instanceof AnonymousClassDeclaration) { type = up; break; } } if (member == null || type instanceof AnonymousClassDeclaration || !(type instanceof AbstractTypeDeclaration in)) return;
    if (Code.bare(n.getBody() instanceof Expression e ? e : n.getBody() instanceof Block b && Code.only(b) instanceof ReturnStatement s ? s.getExpression() : n.getBody() instanceof Block b ? Code.expression(Code.only(b)) : null) instanceof MethodInvocation m && isReference(m, n)) return; IMethodBinding single = n.resolveMethodBinding() == null ? Code.single(n.resolveTypeBinding()) : n.resolveMethodBinding(); List<ITypeBinding> own = parameters(n); if (own.contains(null) || Arrays.stream(single.getReturnType().getTypeArguments()).anyMatch(t -> t.isWildcardType() || t.isCapture())) return;
    boolean[] state = { false, false }; n.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName x) {
        IBinding b = x.resolveBinding(); if (b instanceof IVariableBinding v && !v.isField()) { ASTNode at = i.unit.findDeclaringNode(v); if (at == null || at.getStartPosition() < n.getStartPosition() || at.getStartPosition() >= Code.end(n)) state[0] = true; }
        else if (b != null && !x.isDeclaration() && !Modifier.isStatic(b.getModifiers()) && (b instanceof IVariableBinding v && !(x.getParent() instanceof QualifiedName q && q.getName() == x) && !(x.getParent() instanceof FieldAccess f && f.getName() == x) || b instanceof IMethodBinding && x.getParent() instanceof MethodInvocation m && m.getName() == x && m.getExpression() == null)) state[1] = true; return true;
      }
      @Override public boolean visit(ThisExpression x) { state[1] = true; return true; } @Override public boolean visit(SuperMethodInvocation x) { state[1] = true; return true; }
    }); if (state[0] || in.resolveBinding() == null) return;
    // What a type variable stands for is known only in the class or the method that has it.
    List<ITypeBinding> open = new ArrayList<>(Intentions.open(single.getReturnType())); for (ITypeBinding t : own) open.addAll(Intentions.open(t)); for (ITypeBinding t : open) if (t.getDeclaringMethod() != null) return; state[1] |= !open.isEmpty();
    boolean fixed = !state[1] || Modifier.isStatic(member.getModifiers()), inside = in instanceof TypeDeclaration t && t.isInterface(); String value = isVoid(single) ? "void" : i.type(single.getReturnType()), name = single.getName(); List<String> parts = new ArrayList<>(); for (int k = 0; k < own.size(); k++) parts.add(i.type(own.get(k)) + " " + name(n.parameters().get(k)));
    java.util.Set<String> taken = new java.util.HashSet<>(); for (IMethodBinding m : in.resolveBinding().getDeclaredMethods()) taken.add(m.getName()); String free = name; for (int k = 1; taken.contains(free); k++) free = name + k; String own2 = free, level = i.indent(member); ASTNode next = member; for (Object b : in.bodyDeclarations()) if (!(b instanceof FieldDeclaration)) { next = (ASTNode) b; break; } int at = i.unit.getExtendedStartPosition(next); // Behind the fields that stand first.
    String code = n.getBody() instanceof Expression e ? i.block((isVoid(single) ? "" : "return ") + Intentions.moved(i.bare(e), i.indent(n), level + i.step()) + ";", level) : Intentions.moved(i.text(n.getBody()), i.indent(n), level);
    i.offer("Extract to method reference", p -> { p.fix("", n, (fixed ? in.getName().getIdentifier() : "this") + "::" + own2); p.fix("", at, at, "private " + (fixed ? "static " : "") + value + " " + own2 + "(" + String.join(", ", parts) + ") " + code + end + end + level); if (inside) p.edits.clear(); });
  }
  /** x -> y.call(x): a reference says that without a new method. */
  private static boolean isReference(MethodInvocation m, LambdaExpression n) {
    List<?> given = m.arguments(), own = n.parameters(); boolean first = m.getExpression() instanceof SimpleName s && !own.isEmpty() && s.getIdentifier().equals(name(own.get(0))); int from = first ? 1 : 0; if (given.size() != own.size() - from) return false;
    for (int k = 0; k < given.size(); k++) if (!(given.get(k) instanceof SimpleName s) || !s.getIdentifier().equals(name(own.get(k + from)))) return false; return true;
  }

  private void reference(MethodReference r) {
    IMethodBinding single = single(r); if (single == null) return; String code = written(r, names(single, r)); if (code != null) i.offer("Replace method reference with lambda", r, i.wrapped(code, 2, r));
  }
  private List<String> names(IMethodBinding single, ASTNode at) {
    List<String> names = new ArrayList<>(); for (ITypeBinding t : single.getParameterTypes()) { String base = t.isPrimitive() || t.isArray() || t.isTypeVariable() || t.isCapture() || t.isWildcardType() ? t.isArray() ? "items" : "value" : t.getErasure().getName(); base = base.equals("String") || base.equals("Object") || Code.isBox(t) ? base.equals("String") ? "s" : base.equals("Object") ? "x" : base.substring(0, 1).toLowerCase() : Character.toLowerCase(base.charAt(0)) + base.substring(1); String name = base; for (int k = 1; names.contains(name) || Code.isTaken(at, name) || Intentions.isWord(name); k++) name = base + k; names.add(name); } return names;
  }
  /** The lambda that calls what a reference names. */
  private String written(MethodReference r, List<String> names) {
    String head = (names.size() == 1 ? names.get(0) : "(" + String.join(", ", names) + ")") + " -> ", body = called(r, names); return body == null ? null : head + body;
  }
  /** The loop a caret stands in, from the name of forEach to the end of what it does. */
  private void each() {
    for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration) && !(up instanceof AnonymousClassDeclaration); up = up.getParent()) if (up instanceof MethodInvocation m && Code.calls(m, "java.lang.Iterable", "forEach")) { if (i.at >= m.getName().getStartPosition()) loop(m); return; }
  }
  String called(MethodReference r, List<String> names) {
    String all = String.join(", ", names);
    if (r instanceof CreationReference c) return c.getType().isArrayType() ? "new " + i.text(((ArrayType) c.getType()).getElementType()) + "[" + all + "]" + "[]".repeat(((ArrayType) c.getType()).getDimensions() - 1) : "new " + i.text(c.getType()) + (c.getType().resolveBinding() != null && c.getType().resolveBinding().getErasure().getTypeDeclaration().getTypeParameters().length > 0 && !c.getType().isParameterizedType() ? "<>" : "") + "(" + all + ")";
    IMethodBinding m = r.resolveMethodBinding(); if (m == null) return null; String name = m.getName();
    if (r instanceof SuperMethodReference s) return (s.getQualifier() == null ? "" : i.text(s.getQualifier()) + ".") + "super." + name + "(" + all + ")";
    boolean type = r instanceof TypeMethodReference || r instanceof ExpressionMethodReference x && x.getExpression() instanceof Name n && n.resolveBinding() instanceof ITypeBinding; String before = r instanceof TypeMethodReference t ? i.text(t.getType()) : i.in(((ExpressionMethodReference) r).getExpression(), 16);
    if (type && !Modifier.isStatic(m.getModifiers())) return names.isEmpty() ? null : names.get(0) + "." + name + "(" + String.join(", ", names.subList(1, names.size())) + ")"; return (before.equals("this") ? "" : before + ".") + name + "(" + all + ")";
  }

  /** all.forEach(one -> …) → for (T one : all) … */
  private void loop(MethodInvocation n) {
    if (!Code.calls(n, "java.lang.Iterable", "forEach") || n.arguments().size() != 1 || n.getExpression() == null || !(n.getParent() instanceof ExpressionStatement s)) return; Expression f = Code.bare((Expression) n.arguments().get(0)); String in = i.indent(s), all = i.text(n.getExpression());
    ITypeBinding from = Code.type(n.getExpression()), t = f.resolveTypeBinding() != null && f.resolveTypeBinding().getTypeArguments().length == 1 ? f.resolveTypeBinding().getTypeArguments()[0] : null; if (f instanceof LambdaExpression l) t = parameters(l).get(0); if (t != null && t.isWildcardType()) t = t.getBound(); if (t == null || from == null) return; if (t.isCapture()) t = t.getErasure();
    if (f instanceof LambdaExpression l) { if (l.getBody() instanceof Block b) { boolean[] odd = { false }; b.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement x) { odd[0] = true; return false; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } }); String code = !odd[0] ? i.text(b) : returns(b); i.offer("Replace 'forEach()' call with loop", s, "for (" + i.type(t) + " " + name(l.parameters().get(0)) + " : " + all + ") " + Intentions.moved(code, i.indent(b), in)); } else i.offer("Replace 'forEach()' call with loop", s, "for (" + i.type(t) + " " + name(l.parameters().get(0)) + " : " + all + ") " + i.block(i.bare((Expression) l.getBody()) + ";", in)); }
    else if (f instanceof MethodReference r) { String name = LoopIntentions.one(i, n.getExpression(), t, n); String code = called(r, List.of(name)); if (code != null) i.offer("Replace 'forEach()' call with loop", s, "for (" + i.type(t) + " " + name + " : " + all + ") " + i.block(code + ";", in)); }
  }
  private String returns(Block b) { List<ASTNode> all = new ArrayList<>(); b.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement x) { all.add(x); return false; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } }); return i.with(b, all, x -> "continue;"); }

  private static boolean isFilter(ASTNode n) { return Code.calls(n, "java.util.stream.BaseStream", "filter") && ((MethodInvocation) n).arguments().size() == 1 && ((MethodInvocation) n).arguments().get(0) instanceof LambdaExpression l && l.getBody() instanceof Expression && l.parameters().size() == 1; }
  private void filters(LambdaExpression n, MethodInvocation call) {
    if (n != null && isFilter(n.getParent()) && Code.bare((Expression) (n.getBody() instanceof Expression e ? e : null)) instanceof InfixExpression e && e.getOperator() == Operator.CONDITIONAL_AND && i.node == e) {
      List<Expression> all = Intentions.operands(e); int cut = 1; while (cut < all.size() - 1 && i.at > all.get(cut).getStartPosition()) cut++; String head = i.r.text(n.getStartPosition(), n.getBody().getStartPosition()), first = cut == 1 ? i.bare(all.get(0)) : i.r.text(all.get(0).getStartPosition(), Code.end(all.get(cut - 1))), second = cut == all.size() - 1 ? i.bare(all.get(cut)) : i.r.text(all.get(cut).getStartPosition(), Code.end(all.get(all.size() - 1)));
      for (Expression x : all.subList(0, cut)) for (Expression y : all.subList(cut, all.size())) if (Intentions.leans(y, x)) return;
      i.offer("Split into filter chain", n, head + first + ").filter(" + head + second);
    }
    if (call == null || !isFilter(call)) return; MethodInvocation a = call.getParent() instanceof MethodInvocation up && up.getExpression() == call && isFilter(up) ? call : isFilter(call.getExpression()) ? (MethodInvocation) call.getExpression() : null; if (a == null) return; MethodInvocation b = (MethodInvocation) a.getParent(); LambdaExpression x = (LambdaExpression) a.arguments().get(0), y = (LambdaExpression) b.arguments().get(0);
    IVariableBinding v = ((VariableDeclaration) y.parameters().get(0)).resolveBinding(); String name = name(x.parameters().get(0)); Expression second = Code.bare((Expression) y.getBody()); String code = i.with(second, Code.uses(second, v), item -> name); if (Intentions.rank(second) < 5) code = "(" + code + ")"; String joined = code;
    i.offer("Merge filter chain", p -> p.fix("", x.getBody().getStartPosition(), Code.end(b), i.in((Expression) x.getBody(), 5) + " && " + joined + ")"));
  }

  private void arguments(MethodInvocation n) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null || !n.typeArguments().isEmpty() || m.getMethodDeclaration().getTypeParameters().length == 0 || m.getTypeArguments().length == 0 || !i.on(n.getName())) return; for (ITypeBinding t : m.getTypeArguments()) if (t.isCapture() || t.isWildcardType() || t.isNullType() || t.isAnonymous() || t.isIntersectionType()) return; for (Object item : n.arguments()) if (Code.type((Expression) item) != null) for (ITypeBinding t : Code.type((Expression) item).getTypeArguments()) if (t.isCapture() || t.isWildcardType()) return;
    String all = java.util.Arrays.stream(m.getTypeArguments()).map(i::type).collect(Collectors.joining(", ", "<", ">")), before = n.getExpression() != null ? "" : Modifier.isStatic(m.getModifiers()) ? i.type(m.getDeclaringClass().getErasure()) + "." : "this."; i.offer("Add explicit type arguments", p -> p.fix("", n.getName().getStartPosition(), n.getName().getStartPosition(), before + all));
  }

  /** out.append(a).append(b) and out.append(a); out.append(b); */
  private void chain(MethodInvocation n) {
    Statement s = Code.around(n, Statement.class); if (!(s instanceof ExpressionStatement e) || !(e.getExpression() instanceof MethodInvocation last) || !(s.getParent() instanceof Block) || Code.body(n) != Code.body(s)) return; String in = i.indent(s);
    List<MethodInvocation> all = new ArrayList<>(); Expression at = last; while (at instanceof MethodInvocation m) { all.add(0, m); at = m.getExpression(); } if (!all.contains(n)) return; ITypeBinding t = at == null ? null : Code.type(at); IVariableBinding v = Code.variable(at);
    boolean itself = v != null && t != null && all.stream().allMatch(m -> Code.method(m) != null && !Modifier.isStatic(Code.method(m).getModifiers()) && Code.type(m) != null && Code.is(Code.type(m), Code.name(t))) && isChained(t); Expression from = at;
    if (itself && all.size() > 1) i.offer("Expand method call chain into call sequence", s, all.stream().map(m -> i.text(from) + "." + i.r.text(m.getName().getStartPosition(), Code.end(m)) + ";").collect(Collectors.joining(end + in)));
    if (!itself) return; Statement first = s, other = Code.after(s); List<String> parts = new ArrayList<>(); if (!begins(other, from)) return; parts.add(i.text(last)); int stop = Code.end(s); while (begins(other, from)) { String code = i.text(Code.expression(other)); parts.add(code.substring(i.text(from).length())); stop = Code.end(other); other = Code.after(other); if (parts.size() == 2) break; }
    int to = stop; i.offer("Merge sequential method calls into call chain", p -> p.fix("", first.getStartPosition(), to, String.join("", parts) + ";"));
  }
  private static boolean begins(Statement s, Expression from) { if (!(Code.expression(s) instanceof MethodInvocation m)) return false; Expression at = m; while (at instanceof MethodInvocation up) { if (Code.type(up) == null || !Code.is(Code.type(up), Code.name(Code.type(from)))) return false; at = up.getExpression(); } return Code.same(at, from); }
  /** Types whose methods give the same object back. */
  private static boolean isChained(ITypeBinding t) { return Code.is(t, "java.lang.StringBuilder", "java.lang.StringBuffer", "java.io.PrintStream", "java.io.PrintWriter", "java.util.StringJoiner", "java.util.Locale.Builder") || t.getName().endsWith("Builder"); }
}
