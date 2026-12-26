import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Functions that are written only to be called at the same place. */
final class RedundancyTrivial {
  private final Report r; private final RedundancyCode code; private final RedundancyPurity purity; private static final String ID = "TrivialFunctionalExpressionUsage";
  RedundancyTrivial(RedundancyCode code, RedundancyPurity purity) { this.code = code; this.purity = purity; r = code.r; }

  void call(MethodInvocation n) {
    if (!r.on(ID) || n.getExpression() == null) return; if (Code.bare(n.getExpression()) instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() != null) { anonymous(n, c); return; }
    if (!(Code.bare(n.getExpression()) instanceof CastExpression cast)) return; Expression function = Code.bare(cast.getExpression()); IMethodBinding single = Code.single(Code.type(cast)), called = n.resolveMethodBinding(); if (single == null || called == null || !single.getMethodDeclaration().isEqualTo(called.getMethodDeclaration()) && !single.getName().equals(called.getName())) return; if (single.getParameterTypes().length != n.arguments().size() || !Modifier.isAbstract(called.getModifiers())) return;
    if (function instanceof MethodReference ref) {
      Report.Problem problem = r.add(ID, n.getName(), "The method can be called directly"); String text = direct(n, ref, single); if (text != null && !(Code.outmost(n).getParent() instanceof ExpressionStatement && ref instanceof CreationReference c && c.getType().isArrayType())) code.swap(problem, "Replace method call on method reference with corresponding method call", n, text, kept(n, ref)); return;
    }
    if (!(function instanceof LambdaExpression l) || l.parameters().size() != n.arguments().size()) return; Map<IVariableBinding, Expression> values = new HashMap<>(); for (int i = 0; i < l.parameters().size(); i++) values.put(((VariableDeclaration) l.parameters().get(i)).resolveBinding(), (Expression) n.arguments().get(i)); if (values.containsKey(null)) return;
    if (l.getBody() instanceof Expression e) { value(n, tell(n), INTO, e, values); return; } Block body = (Block) l.getBody(); List<?> all = body.statements(); if (all.size() == 1 && !(all.get(0) instanceof ReturnStatement back && back.getExpression() != null)) return;
    boolean[] bad = { false }; body.accept(new Inside() {
      @Override public boolean visit(ReturnStatement s) { bad[0] |= s.getParent() != body; return true; }
      @Override public boolean visit(SimpleName s) { bad[0] |= Code.isWritten(s) && values.containsKey(s.resolveBinding()); return true; }
    }); if (bad[0]) return;
    if (all.isEmpty()) { Report.Problem problem = tell(n); if (Code.outmost(n).getParent() instanceof ExpressionStatement s && s.getParent() instanceof Block) code.remove(problem, INTO, s.getStartPosition(), Code.end(s)); return; }
    if (all.size() == 1) { value(n, tell(n), INTO, ((ReturnStatement) all.get(0)).getExpression(), values); return; } if (isPlace(n)) statements(n, tell(n), INTO, body, values);
  }
  private static final String INTO = "Replace method call on lambda with lambda body";
  private Report.Problem tell(MethodInvocation n) { return r.add(ID, n.getName(), "The code of the lambda can stand here itself"); }
  /** The code of a body, without that of the functions and classes in it. */
  private abstract static class Inside extends ASTVisitor { @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } }

  /** Whether statements can run before the statement a call is part of, or instead of one side of it. */
  private static boolean isPlace(MethodInvocation n) {
    for (ASTNode e = Code.outmost(n), up = e.getParent(); ; e = up, up = up.getParent()) {
      if (up instanceof InfixExpression i && e != i.getLeftOperand() && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) { ASTNode at = Code.outmost(i).getParent(); return at instanceof ReturnStatement || i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND && (at instanceof IfStatement s && s.getElseStatement() == null || at instanceof WhileStatement); }
      if (up instanceof ConditionalExpression c && e != c.getExpression()) { ASTNode at = Code.outmost(c).getParent(); return at instanceof ReturnStatement || at instanceof VariableDeclarationFragment || at instanceof Assignment a && a.getParent() instanceof ExpressionStatement; }
      if (up instanceof VariableDeclarationFragment d) { if (d.getParent() instanceof VariableDeclarationStatement s) return s.fragments().get(0) == d; if (d.getParent() instanceof VariableDeclarationExpression s && s.getParent() instanceof ForStatement) return s.fragments().get(0) == d; return true; }
      if (up instanceof LambdaExpression || up instanceof BodyDeclaration || up == null) return true; if (up instanceof ForStatement || up instanceof SwitchExpression || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation) return false;
      if (up instanceof Statement) return !(up instanceof DoStatement || up instanceof SynchronizedStatement || up instanceof AssertStatement || up instanceof SwitchStatement);
    }
  }

  private void value(MethodInvocation n, Report.Problem problem, String title, Expression body, Map<IVariableBinding, Expression> values) {
    if (Code.outmost(n).getParent() instanceof ExpressionStatement s && !isStatement(body)) { if (s.getParent() instanceof Block && purity.isPure(body) && n.arguments().stream().allMatch(e -> purity.isPure((Expression) e))) code.remove(problem, title, s.getStartPosition(), Code.end(s)); return; }
    String text = written(n, body, values); if (text != null) code.swap(problem, title, n, text, kept(n, body));
  }
  private static boolean isStatement(Expression e) { e = Code.bare(e); return e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ClassInstanceCreation || e instanceof Assignment || e instanceof PostfixExpression || e instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); }
  private static ASTNode[] kept(MethodInvocation n, ASTNode part) { List<ASTNode> all = new ArrayList<>(List.of(part)); for (Object item : n.arguments()) all.add((ASTNode) item); return all.toArray(new ASTNode[0]); }
  /** A value in the place of a call, or null where the call gives it a type that it doesn't have there. */
  private String written(MethodInvocation n, Expression body, Map<IVariableBinding, Expression> values) {
    body = Code.bare(body); ITypeBinding own = Code.type(body), wanted = Code.type(n); ASTNode at = Code.outmost(n), up = at.getParent(); boolean open = body instanceof LambdaExpression || body instanceof MethodReference || own == null || wanted == null || own.isPrimitive() != wanted.isPrimitive() || !own.isPrimitive() && !own.isAssignmentCompatible(wanted);
    // Without arguments, "List.of()" gets its type from the place it stands at.
    if (Code.type(body) != null && Code.type(body).isParameterizedType() && (body instanceof MethodInvocation m && m.arguments().isEmpty() && m.typeArguments().isEmpty() && m.resolveMethodBinding() != null && m.resolveMethodBinding().getMethodDeclaration().isGenericMethod() || body instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty()) && (up instanceof EnhancedForStatement || at.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY && !(Code.type((Expression) up) != null && Code.type((Expression) up).isPrimitive()))) return null;
    if (open && (at.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY || at.getLocationInParent() == FieldAccess.EXPRESSION_PROPERTY || up instanceof CastExpression || (body instanceof LambdaExpression || body instanceof MethodReference) && Code.single(RedundancyFunctions.place(n)) == null || up instanceof MethodInvocation m && Code.isOverloaded(m.resolveMethodBinding()))) return null;
    String text = filled(body, body.getStartPosition(), Code.end(body), values); return text == null ? null : body instanceof InfixExpression ? RedundancyCode.wrapped(n, RedundancyCode.rank(body), text).equals(text) || code.in(n, body).startsWith("(") ? RedundancyCode.wrapped(n, RedundancyCode.rank(body), text) : text : RedundancyCode.wrapped(n, RedundancyCode.rank(body), text);
  }
  /** The text of a body with the arguments in the place of the parameters; null when that would change what happens. */
  private String filled(ASTNode body, int from, int to, Map<IVariableBinding, Expression> values) {
    TreeMap<Integer, SimpleName> uses = new TreeMap<>(); for (Map.Entry<IVariableBinding, Expression> one : values.entrySet()) { List<SimpleName> all = Code.uses(body, one.getKey()); if (all.stream().anyMatch(Code::isWritten) || !(purity.isPure(one.getValue()) && (isFixed(one.getValue()) || purity.isPure(body, true))) && !(all.size() == 1 && values.size() == 1 && isFirst(all.get(0), body))) return null; for (SimpleName use : all) uses.put(use.getStartPosition(), use); }
    StringBuilder out = new StringBuilder(); int at = from; for (SimpleName use : uses.values()) {
      if (use.getStartPosition() < from || Code.end(use) > to) continue; IVariableBinding param = (IVariableBinding) use.resolveBinding(); Expression value = Code.bare(values.get(param)); for (ASTNode up = use; up != null && up != body; up = up.getParent()) if ((up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) && !isSteady(value)) return null;
      ITypeBinding type = param.getType(), given = Code.type(value); String text = r.text(value); int rank = RedundancyCode.rank(value); ASTNode place = Code.outmost(use), around = place.getParent(); boolean whole = place == body || around instanceof Assignment || around instanceof VariableDeclarationFragment || around instanceof ReturnStatement || around instanceof MethodInvocation m && place.getLocationInParent() == MethodInvocation.ARGUMENTS_PROPERTY && !Code.isOverloaded(m.resolveMethodBinding());
      if (!whole && given != null && !given.isEqualTo(type) && !given.isNullType()) { String name = shown(type, use); if (name == null) return null; text = "(" + name + ") " + code.text(value, RedundancyCode.CAST); rank = RedundancyCode.CAST; }
      out.append(r.text(at, use.getStartPosition())); text = RedundancyCode.wrapped(use, rank, text); if (!out.isEmpty() && "+-".indexOf(text.charAt(0)) >= 0 && out.charAt(out.length() - 1) == text.charAt(0)) out.append(' '); out.append(text); at = Code.end(use);
    } return out.append(r.text(at, to)).toString();
  }
  /** Whether an expression gives the same value whatever a function does before: it can change fields, but no variable of the method around it. */
  private static boolean isFixed(Expression e) {
    boolean[] fixed = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v) fixed[0] &= !v.isField() || Modifier.isFinal(v.getModifiers()); return true; } @Override public boolean visit(ArrayAccess n) { fixed[0] = false; return false; } @Override public boolean visit(MethodInvocation n) { fixed[0] &= Code.is(RedundancyCode.owner(n), "java.lang.String", "java.lang.Math"); return true; } }); return fixed[0];
  }
  /** Whether nothing runs before the only use of a parameter. */
  private static boolean isFirst(SimpleName use, ASTNode body) { boolean[] before = { false }; for (ASTNode up = use; up != body.getParent(); up = up.getParent()) if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof ConditionalExpression || up instanceof Statement && up != body && !(up instanceof ExpressionStatement)) return false; body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { before[0] |= Code.end(n) <= use.getStartPosition() && (n instanceof Statement || n instanceof Expression e && !(e instanceof ThisExpression) && e.resolveConstantExpressionValue() == null); } }); return !before[0]; }
  private static boolean isSteady(Expression e) { if (e.resolveConstantExpressionValue() != null) return true; IVariableBinding v = Code.variable(e); return v != null && (v.isEffectivelyFinal() || Modifier.isFinal(v.getModifiers())); }
  /** A type as the code around it can write it: only names it has written already. */
  private String shown(ITypeBinding t, ASTNode at) {
    String name = Types.name(t); if (t.isPrimitive()) return name; CastExpression cast = null; for (ASTNode up = at; up != null && cast == null; up = up.getParent()) if (up.getParent() instanceof LambdaExpression l && Code.outmost(l).getParent() instanceof CastExpression c) cast = c; else if (up instanceof AnonymousClassDeclaration) break;
    for (String word : name.split("[^\\w$]+")) if (!word.isEmpty() && !word.equals("extends") && !word.equals("super") && !Code.name(t).equals("java.lang." + word) && !word.equals("String") && !word.equals("Object") && (cast == null || !r.text(cast.getType()).matches("(?s).*\\b" + word + "\\b.*"))) return null; return t.isCapture() || name.contains("&") ? null : name;
  }

  /** Statements that come in the place of the statement a call is, or before the one it is part of. */
  private void statements(MethodInvocation n, Report.Problem problem, String title, Block body, Map<IVariableBinding, Expression> values) {
    ASTNode at = n; while (!(at instanceof Statement) && !(at instanceof LambdaExpression) && !(at instanceof BodyDeclaration)) at = at.getParent(); boolean alone = Code.outmost(n).getParent() == at; if (!(at instanceof Statement) || at instanceof WhileStatement || !alone && !isFirstIn(n, at)) return;
    boolean[] bad = { false }; body.accept(new Inside() { @Override public boolean visit(VariableDeclarationFragment d) { bad[0] |= Code.isTaken(n, d.getName().getIdentifier()); return true; } @Override public boolean visit(SingleVariableDeclaration d) { bad[0] |= Code.isTaken(n, d.getName().getIdentifier()); return true; } @Override public boolean visit(TypeDeclarationStatement d) { bad[0] = true; return false; } @Override public boolean visit(ReturnStatement s) { bad[0] |= s.getParent() != body; return true; } });
    List<?> all = body.statements(); Statement last = (Statement) all.get(all.size() - 1); ReturnStatement back = last instanceof ReturnStatement s ? s : null; if (bad[0] || !alone && back == null) return; int from = body.getStartPosition() + 1, to = back == null ? Code.end(body) - 1 : back.getStartPosition(); Expression value = back == null ? null : back.getExpression();
    String text = filled(body, from, to, values), end = r.line(at.getStartPosition()), rest = value == null ? null : filled(body, value.getStartPosition(), Code.end(value), values); if (text == null || value != null && rest == null) return; if (back != null) { String more = r.text(Code.end(back), Code.end(body) - 1).strip(); if (!more.isEmpty()) text = text.strip() + end + more; } text = shifted(text.strip(), (ASTNode) all.get(0), at); boolean block = at.getParent() instanceof Block || at.getParent() instanceof SwitchStatement;
    if (alone && at instanceof ExpressionStatement) { if (value != null && isStatement(value)) text += end + rest + ";"; code.swap(problem, title, at, block || all.size() == 1 && text.endsWith(";") ? text : "{" + end + text + end + "}", kept(n, body)); return; } if (value == null || !block || written(n, value, values) == null) return;
    problem.fix(title, at.getStartPosition(), at.getStartPosition(), text + end); code.swap(problem, title, n, written(n, value, values), kept(n, body));
  }
  /** Whether nothing of a statement runs before a call in it. */
  private static boolean isFirstIn(MethodInvocation n, ASTNode at) {
    boolean[] first = { true }; at.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode e) { if (e == n) return false; if (Code.end(e) <= n.getStartPosition() && (e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ClassInstanceCreation || e instanceof Assignment || e instanceof PostfixExpression || e instanceof PrefixExpression || e instanceof SimpleName s && !s.isDeclaration() && !Code.isSet(s) && s.resolveBinding() instanceof IVariableBinding v && !Modifier.isFinal(v.getModifiers()) && !v.isEffectivelyFinal())) first[0] = false; return true; } });
    ASTNode from = n; for (ASTNode up = n.getParent(); up != at; from = up, up = up.getParent()) if (up instanceof ConditionalExpression c && from != c.getExpression() || up instanceof SwitchExpression || up instanceof InfixExpression i && from != i.getLeftOperand() && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) return false; return first[0];
  }
  private String shifted(String text, ASTNode from, ASTNode to) { String old = r.line(from.getStartPosition()), wanted = r.line(to.getStartPosition()); return old.length() <= wanted.length() ? text : text.replace(old, wanted); }

  /** new Runnable() { … }.run() */
  private void anonymous(MethodInvocation n, ClassInstanceCreation c) {
    if (!isWhole(Code.outmost(n))) return; ITypeBinding type = Code.type(c), up = Code.type(c) == null || type.getInterfaces().length == 0 ? null : type.getInterfaces()[0]; List<?> all = c.getAnonymousClassDeclaration().bodyDeclarations(); if (up == null || all.size() != 1 || !(all.get(0) instanceof MethodDeclaration m) || m.getBody() == null || m.resolveBinding() == null || !m.resolveBinding().isEqualTo(n.resolveMethodBinding()) || m.isVarargs() || Modifier.isSynchronized(m.getModifiers()) || m.parameters().size() != n.arguments().size()) return;
    boolean[] bad = { false }; int[] values = { 0 }; m.getBody().accept(new Inside() {
      @Override public boolean visit(ReturnStatement s) { if (s.getExpression() != null) values[0]++; return true; }
      @Override public boolean visit(ThisExpression e) { bad[0] |= e.getQualifier() == null; return true; } @Override public boolean visit(SuperMethodInvocation e) { bad[0] = true; return true; }
      @Override public boolean visit(MethodInvocation e) { ITypeBinding in = RedundancyCode.owner(e); if (e.getExpression() == null && in != null && !Modifier.isStatic(e.resolveMethodBinding().getModifiers())) bad[0] |= in.getErasure().isEqualTo(type.getErasure()) || Code.isA(type, Code.name(in)); return true; }
    }); if (bad[0] || values[0] > 1) return;
    Report.Problem problem = r.add(ID, n.getName(), "The code of the method can stand here itself"); Map<IVariableBinding, Expression> given = new HashMap<>(); for (int i = 0; i < m.parameters().size(); i++) given.put(((VariableDeclaration) m.parameters().get(i)).resolveBinding(), (Expression) n.arguments().get(i)); String title = "Replace call with method body"; ASTNode at = Code.outmost(n).getParent(); List<?> body = m.getBody().statements();
    if (body.size() == 1 && body.get(0) instanceof ReturnStatement back && back.getExpression() != null) value(n, problem, title, back.getExpression(), given); else if (body.isEmpty()) { if (at.getParent() instanceof Block) code.remove(problem, title, at.getStartPosition(), Code.end(at)); } else statements(n, problem, title, m.getBody(), given);
  }

  /** Whether a call is all that a statement or a variable of a method gets. */
  private static boolean isWhole(ASTNode n) { ASTNode up = n.getParent(); return up instanceof ExpressionStatement || up instanceof ReturnStatement || up instanceof ThrowStatement || up instanceof IfStatement || up instanceof VariableDeclarationFragment f && !(f.getParent() instanceof FieldDeclaration); }

  /** What calls the method of a reference: "String::trim" with a text is text.trim(). */
  private String direct(MethodInvocation n, MethodReference ref, IMethodBinding single) {
    IMethodBinding m = ref.resolveMethodBinding(); List<Expression> all = RedundancyCode.arguments(n); if (!ref.typeArguments().isEmpty()) return null; StringBuilder list = new StringBuilder(); int skip = 0; String to;
    if (ref instanceof CreationReference c) {
      ITypeBinding made = c.getType().resolveBinding(); if (made == null) return null; if (made.isArray()) { int dims = made.getDimensions(); String text = r.text(c.getType()); return all.size() != 1 ? null : "new " + text.substring(0, text.indexOf('[')) + "[" + r.text(all.get(0)) + "]" + "[]".repeat(dims - 1); }
      ITypeBinding whole = m == null ? null : m.getDeclaringClass(); boolean raw = c.getType() instanceof SimpleType && (made.isRawType() || made.isGenericType() || made.isParameterizedType()); String types = ""; if (raw) { if (whole == null || !whole.isParameterizedType()) types = "<>"; else { List<String> names = new ArrayList<>(); for (ITypeBinding t : whole.getTypeArguments()) names.add(t.isCapture() || t.isWildcardType() || shownIn(t, n) == null ? null : Types.name(t)); types = names.contains(null) ? "<>" : "<" + String.join(", ", names) + ">"; } } to = "new " + r.text(c.getType()) + types;
    } else if (m == null) return null; else if (ref instanceof SuperMethodReference s) to = (s.getQualifier() == null ? "" : r.text(s.getQualifier()) + ".") + "super." + m.getName();
    else if (Modifier.isStatic(m.getModifiers())) { if (!(ref instanceof ExpressionMethodReference e)) return null; AbstractTypeDeclaration in = Code.around(n, AbstractTypeDeclaration.class); to = (in != null && in.resolveBinding() != null && in.resolveBinding().isEqualTo(m.getDeclaringClass()) ? "" : r.text(e.getExpression()) + ".") + m.getName(); }
    else if (ref instanceof TypeMethodReference || ref instanceof ExpressionMethodReference e && Code.bare(e.getExpression()) instanceof Name name && name.resolveBinding() instanceof ITypeBinding) {
      if (all.isEmpty()) return null; ITypeBinding wanted = single.getParameterTypes()[0], given = Code.type(all.get(0)); if (given == null || given.isNullType()) return null; String first = code.text(all.get(0), 1); if (!given.isEqualTo(wanted)) { String name = shownIn(wanted, n); if (name == null) return null; first = "((" + name + ") " + code.text(all.get(0), RedundancyCode.CAST) + ")"; } to = first + "." + m.getName(); skip = 1;
    } else { Expression on = ((ExpressionMethodReference) ref).getExpression(); to = Code.bare(on) instanceof ThisExpression t && t.getQualifier() == null ? m.getName() : code.text(on, 1) + "." + m.getName(); }
    for (Expression e : all.subList(skip, all.size())) list.append(list.isEmpty() ? "" : ", ").append(r.text(e)); return to + "(" + list + ")";
  }
  /** A type as the cast of the call has written it. */
  private String shownIn(ITypeBinding t, MethodInvocation n) { String name = Types.name(t), cast = r.text(((CastExpression) Code.bare(n.getExpression())).getType()); if (t.isPrimitive()) return name; for (String word : name.split("[^\\w$]+")) if (!word.isEmpty() && !cast.matches("(?s).*\\b" + word + "\\b.*")) return null; return name; }
}
