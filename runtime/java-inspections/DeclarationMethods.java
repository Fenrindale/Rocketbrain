import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Methods, constructors and values that are there without being written. */
final class DeclarationMethods {
  private final Report r; private final DeclarationEdits edits;
  DeclarationMethods(Report report, DeclarationEdits edits) { r = report; this.edits = edits; }

  // ---- exceptions
  void thrown(MethodDeclaration n) {
    if (n.thrownExceptionTypes().size() < 2 || !r.on("DuplicateThrows")) return; List<Type> all = new ArrayList<>(); for (Object item : n.thrownExceptionTypes()) all.add((Type) item);
    for (int i = 0; i < all.size(); i++) {
      ITypeBinding own = all.get(i).resolveBinding(), other = null; if (own == null || own.isRecovered()) continue; boolean isTwice = false;
      for (int j = 0; j < all.size() && other == null; j++) { ITypeBinding wider = all.get(j).resolveBinding(); if (i == j || wider == null || wider.isRecovered()) continue; if (wider.isEqualTo(own)) { if (i < j) { other = wider; isTwice = true; } } else if (!r.on("DuplicateThrows.ignoreSubclassing") && isBelow(own, wider)) other = wider; }
      if (other == null || !isTwice && isTold(n.getJavadoc(), own) && isTold(n.getJavadoc(), other)) continue;
      leave(r, r.add("DuplicateThrows", all.get(i), isTwice ? "The exception '" + own.getName() + "' stands here twice" : "'" + other.getName() + "' stands here too, and covers '" + own.getName() + "'"), "Fix throws list", all, i);
    }
  }
  /** Takes one of several types and its comma out of a "throws", but no comment. */
  static void leave(Report r, Report.Problem problem, String title, List<Type> all, int i) {
    boolean isLast = i == all.size() - 1; int from = isLast ? Code.end(all.get(i - 1)) : all.get(i).getStartPosition(), to = all.get(isLast ? i : i + 1).getStartPosition(), comma = r.text.indexOf(',', isLast ? from : Code.end(all.get(i)));
    if (!isLast) { if (comma < 0 || comma >= to || r.text(comma + 1, to).isBlank()) problem.fix(title, from, to, ""); else problem.fix(title, from, comma + 1, ""); } else if (comma >= 0 && comma < to) { if (r.text(comma + 1, to).isBlank()) problem.fix(title, comma, Code.end(all.get(i)), ""); else problem.fix(title, comma, comma + 1, "").fix(title, all.get(i), ""); }
  }
  /** Whether the Javadoc says when the exception comes: then it stands there on purpose. */
  private static boolean isTold(Javadoc doc, ITypeBinding t) { if (doc != null) for (Object item : doc.tags()) if (item instanceof TagElement tag && TagElement.TAG_THROWS.equals(tag.getTagName()) && !tag.fragments().isEmpty() && tag.fragments().get(0) instanceof Name name && name.resolveBinding() instanceof ITypeBinding own && own.isEqualTo(t)) return true; return false; }
  private static boolean isBelow(ITypeBinding t, ITypeBinding wider) { for (ITypeBinding up = t; up != null; up = up.getSuperclass()) { if (up.isEqualTo(wider)) return true; for (ITypeBinding bound : up.isTypeVariable() ? up.getTypeBounds() : new ITypeBinding[0]) if (isBelow(bound, wider)) return true; } return false; }

  // ---- methods that repeat the one above
  void same(MethodDeclaration n) {
    if (!r.on("RedundantMethodOverride")) return; IMethodBinding up = Code.overridden(n.resolveBinding()); if (up == null || Modifier.isAbstract(up.getModifiers()) || Modifier.isFinal(n.getModifiers()) || !isClear(n.resolveBinding())) return;
    if (r.unit.findDeclaringNode(up) instanceof MethodDeclaration other ? DeclarationShape.isSame(DeclarationShape.of(n, r.text), DeclarationShape.of(other, r.text)) : isIdentity(n, up)) override(r, r.add("RedundantMethodOverride", n.getName(), "'" + n.getName() + "()' does the same as the method it overrides"), n, through(n.resolveBinding(), up));
  }
  /** Whether a class without this method would have one all the same, and no doubt which. An interface that only asks for it brings one more. */
  static boolean isClear(IMethodBinding own) {
    ITypeBinding in = own.getDeclaringClass(); java.util.Set<String> all = new java.util.HashSet<>(); for (ITypeBinding face : in.getInterfaces()) { IMethodBinding up = nearest(own, face); if (up != null && Modifier.isAbstract(up.getModifiers())) return false; if (up != null) all.add(up.getKey()); }
    IMethodBinding up = in.getSuperclass() == null ? null : nearest(own, in.getSuperclass()); if (up != null && !up.getDeclaringClass().isInterface()) return true; if (up != null) all.add(up.getKey()); return all.size() < 2;
  }
  private static IMethodBinding nearest(IMethodBinding own, ITypeBinding t) {
    for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals(own.getName()) && own.overrides(m)) return m.getMethodDeclaration(); IMethodBinding up = t.getSuperclass() == null ? null : nearest(own, t.getSuperclass()); if (up != null) return up; for (ITypeBinding face : t.getInterfaces()) if ((up = nearest(own, face)) != null) return up; return null;
  }
  /** The interface whose name a call of the method above needs, or nothing when "super" alone will do. A minus goes before it when the method above takes wider types. */
  static String through(IMethodBinding own, IMethodBinding up) {
    ITypeBinding in = own.getDeclaringClass(), far = up.getDeclaringClass().getErasure(); String sign = ""; for (int i = 0; i < own.getParameterTypes().length; i++) if (!own.getParameterTypes()[i].getErasure().isEqualTo(up.getParameterTypes()[i].getErasure())) sign = "-"; if (!far.isInterface() || in.getSuperclass() != null && in.getSuperclass().getErasure().isSubTypeCompatible(far)) return sign;
    for (ITypeBinding one : in.getInterfaces()) if (one.getErasure().isSubTypeCompatible(far)) far = one.getErasure(); return sign + far.getName();
  }
  /** Every object already compares itself like this. */
  private static boolean isIdentity(MethodDeclaration n, IMethodBinding up) {
    if (!up.getName().equals("equals") || !Code.is(up.getDeclaringClass(), "java.lang.Object") || !(DeclarationShape.of(n, null) instanceof String shape) || !shape.endsWith("\n")) return false; Expression value = n.getBody().statements().size() == 1 && n.getBody().statements().get(0) instanceof ReturnStatement s ? Code.bare(s.getExpression()) : null; if (!(value instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.EQUALS || i.hasExtendedOperands()) return false;
    Expression left = Code.bare(i.getLeftOperand()), right = Code.bare(i.getRightOperand()); return left instanceof ThisExpression && right instanceof SimpleName || right instanceof ThisExpression && left instanceof SimpleName;
  }
  /** in: what through() says. */
  static void override(Report r, Report.Problem problem, MethodDeclaration n, String face) {
    // Without the method, a call that knows only the wider types would no longer be checked: then it can only pass the values on.
    if (!face.startsWith("-")) { new DeclarationEdits(r).line(problem, "Remove redundant method", n); problem = problem.other(); } String in = face.replace("-", ""); StringBuilder call = new StringBuilder(in.isEmpty() ? "super." : in + ".super.").append(n.getName()).append('(');
    for (Object item : n.parameters()) call.append(call.charAt(call.length() - 1) == '(' ? "" : ", ").append(((SingleVariableDeclaration) item).getName()); String line = r.line(n.getStartPosition());
    problem.fix("Replace method with delegate to super", n.getBody(), "{" + line + "    " + (n.getReturnType2() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.VOID ? "" : "return ") + call + ");" + line + "}");
  }

  // ---- constructors of records
  void constructor(RecordDeclaration n) {
    if (!r.on("RedundantRecordConstructor")) return; List<?> parts = n.recordComponents(); if (parts.stream().anyMatch(item -> isNoted(((SingleVariableDeclaration) item).modifiers()))) return;
    for (Object item : n.bodyDeclarations()) {
      if (!(item instanceof MethodDeclaration m) || !m.isConstructor() || m.getBody() == null || m.getJavadoc() != null || isNoted(m.modifiers())) continue; List<Statement> all = Code.list(m.getBody()); String title = "Remove constructor";
      if (m.isCompactConstructor()) { if (all.isEmpty()) edits.code(r.add("RedundantRecordConstructor", m.getName(), "The record '" + n.getName() + "' has this constructor by itself"), title, m); continue; }
      if (!isCanonical(m, parts) || all.size() < parts.size()) continue; int first = all.size() - parts.size(); java.util.Set<String> given = new java.util.HashSet<>(); for (Statement s : all.subList(first, all.size())) { String name = passed(s, m); if (name != null) given.add(name); } if (given.size() != parts.size()) continue;
      if (first == 0) { edits.code(r.add("RedundantRecordConstructor", m.getName(), "The record '" + n.getName() + "' has this constructor by itself"), title, m); continue; } boolean[] odd = { false };
      for (Statement s : all.subList(0, first)) s.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement one) { odd[0] = true; return false; } @Override public boolean visit(LambdaExpression one) { return false; } @Override public boolean visit(AnonymousClassDeclaration one) { return false; } @Override public boolean visit(ConstructorInvocation one) { odd[0] = true; return false; } @Override public boolean visit(FieldAccess one) { odd[0] |= one.getExpression() instanceof ThisExpression; return true; } });
      if (odd[0]) continue; int open = r.text.indexOf('(', Code.end(m.getName())), close = r.text.indexOf(')', parts.isEmpty() ? open : Code.end((ASTNode) m.parameters().get(parts.size() - 1))) + 1; if (open < 0 || close <= open) continue; title = "Convert canonical constructor to compact form";
      Report.Problem problem = r.add("RedundantRecordConstructor", open, close, "The record gives these values itself: the constructor can do without them").fix(title, Code.end(m.getName()), close, ""); for (Statement s : all.subList(first, all.size())) edits.line(problem, title, s);
    }
  }
  private static boolean isNoted(List<?> modifiers) { return modifiers.stream().anyMatch(item -> item instanceof Annotation); }
  private static boolean isCanonical(MethodDeclaration m, List<?> parts) {
    if (m.parameters().size() != parts.size() || !m.thrownExceptionTypes().isEmpty()) return false;
    for (int i = 0; i < parts.size(); i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) m.parameters().get(i), c = (SingleVariableDeclaration) parts.get(i); if (isNoted(p.modifiers()) || !p.getName().getIdentifier().equals(c.getName().getIdentifier()) || p.resolveBinding() == null || c.resolveBinding() == null || !p.resolveBinding().getType().isEqualTo(c.resolveBinding().getType())) return false; }
    return true;
  }
  /** The name in "this.name = name;". */
  private static String passed(Statement s, MethodDeclaration m) { return Code.expression(s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression && Code.bare(a.getRightHandSide()) instanceof SimpleName n && n.resolveBinding() instanceof IVariableBinding v && v.isParameter() && n.getIdentifier().equals(f.getName().getIdentifier()) ? n.getIdentifier() : null; }

  // ---- annotations
  /** all: the pairs of the annotation, or its only value. */
  void usual(IMethodBinding m, ASTNode at, Expression value, List<?> all) {
    if (m == null || !r.on("DefaultAnnotationParam") || !isUsual(m, value)) return; Report.Problem problem = r.add("DefaultAnnotationParam", value, "'" + m.getName() + "' has this value by itself"); String title = "Remove redundant parameter"; int index = all.indexOf(at);
    if (index > 0) problem.fix(title, Code.end((ASTNode) all.get(index - 1)), Code.end(at), ""); else problem.fix(title, at.getStartPosition(), all.size() > 1 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(at), "");
  }
  private boolean isUsual(IMethodBinding m, Expression value) {
    Object usual = m.getDefaultValue(); if (usual == null) return false; boolean isList = usual instanceof Object[]; if (r.unit.findDeclaringNode(m.getMethodDeclaration()) instanceof AnnotationTypeMemberDeclaration own && own.getDefault() != null) isList = own.getDefault() instanceof ArrayInitializer;
    if (!(value instanceof ArrayInitializer list)) return !isList && isEqual(usual instanceof Object[] one ? one.length == 1 ? one[0] : null : usual, value); if (!isList || !(usual instanceof Object[] all) || all.length != list.expressions().size()) return false;
    for (int i = 0; i < all.length; i++) if (!isEqual(all[i], (Expression) list.expressions().get(i))) return false; return true;
  }
  private static boolean isEqual(Object usual, Expression value) {
    if (usual instanceof ITypeBinding t) return Code.bare(value) instanceof TypeLiteral l && l.getType().resolveBinding() != null && l.getType().resolveBinding().isEqualTo(t); Object own = value.resolveConstantExpressionValue(); if (own == null || usual == null) return false;
    return own.equals(usual) || own instanceof Integer i && (usual instanceof Byte || usual instanceof Short) && ((Number) usual).intValue() == i;
  }
}
