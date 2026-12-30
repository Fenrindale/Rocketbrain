import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Fields that never change, that only one method needs, or that several threads change at once. */
final class DeclarationFields {
  private final Report r; private final DeclarationEdits edits; private Map<IBinding, List<SimpleName>> uses;
  DeclarationFields(Report report, DeclarationEdits edits) { r = report; this.edits = edits; }

  /** Where the file uses a field. All fields are looked up in one walk. */
  List<SimpleName> uses(IVariableBinding v) {
    if (uses == null) { uses = new HashMap<>(); r.unit.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && n.resolveBinding() instanceof IVariableBinding b && b.isField()) uses.computeIfAbsent(b.getVariableDeclaration(), key -> new ArrayList<>()).add(n); return false; } }); }
    return uses.getOrDefault(v, List.of());
  }

  void type(ASTNode owner, ITypeBinding own, List<?> members) {
    if (!r.on("FieldMayBeFinal", "FieldCanBeLocal", "NonAtomicOperationOnVolatileField", "NonFinalFieldInEnum")) return; boolean isHidden = false, isEnum = owner instanceof EnumDeclaration; for (ITypeBinding in = own; in != null; in = in.getDeclaringClass()) isHidden |= in.isAnonymous() || in.isLocal();
    for (Object member : members) if (member instanceof FieldDeclaration n && !own.isInterface() && !own.isAnnotation()) for (Object item : n.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding v = f.resolveBinding(); if (v == null || r.isMade(f)) continue; int modifiers = v.getModifiers(); boolean isPrivate = Modifier.isPrivate(modifiers);
      if (!Modifier.isFinal(modifiers) && (isPrivate || isHidden || isEnum) && r.on("FieldMayBeFinal", "NonFinalFieldInEnum")) {
        boolean isSet = !LombokUses.isWritten(v, f.getInitializer() != null) && canBeFinal(members, f, v, uses(v)); if (isSet && (isPrivate || isHidden)) edits.makeFinal(r.add("FieldMayBeFinal", f.getName(), "The field '" + v.getName() + "' may be 'final'"), n, f);
        if (isEnum && isSet && isNear(v)) edits.makeFinal(r.add("NonFinalFieldInEnum", f.getName(), loose(v.getName(), own.getName())), n, f); else if (isEnum && !isSet && r.on("NonFinalFieldInEnum.!onlyWarnWhenQuickFix")) r.add("NonFinalFieldInEnum", f.getName(), "The field '" + v.getName() + "' of the enum '" + own.getName() + "' can change");
      }
      if (isPrivate && !Modifier.isVolatile(modifiers) && !(Modifier.isStatic(modifiers) && Modifier.isFinal(modifiers)) && r.on("FieldCanBeLocal") && !LombokUses.isRead(v, f.getInitializer() != null)) local(n, f, v);
    }
  }

  // ---- fields that could be final
  static String loose(String name, String of) { return "The field '" + name + "' of the enum '" + of + "' is not 'final'"; }
  /** Whether no other file can reach a field. What the others do with it, Usage knows. */
  static boolean isNear(IVariableBinding v) { boolean isNear = Modifier.isPrivate(v.getModifiers()); for (ITypeBinding in = v.getDeclaringClass(); in != null; in = in.getDeclaringClass()) isNear |= Modifier.isPrivate(in.getModifiers()) || in.isAnonymous() || in.isLocal(); return isNear; }
  /** Whether the class gives a field one value while it is made, and nothing changes it later. */
  static boolean canBeFinal(List<?> members, VariableDeclarationFragment f, IVariableBinding v, List<SimpleName> uses) {
    List<SimpleName> writes = uses.stream().filter(Code::isWritten).toList(); boolean isStatic = Modifier.isStatic(v.getModifiers()); if (f.getInitializer() != null) return writes.isEmpty(); List<MethodDeclaration> makers = new ArrayList<>();
    for (Object item : members) if (item instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null) makers.add(m);
    for (SimpleName use : writes) { ASTNode body = Code.body(use); if (!isPlain(use) || !(members.contains(body) && (body instanceof MethodDeclaration m && !isStatic && makers.contains(m) || body instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic || body instanceof FieldDeclaration o && Modifier.isStatic(o.getModifiers()) == isStatic))) return false; }
    DeclarationFlow.State state = DeclarationFlow.FREE;
    for (Object item : members) {
      DeclarationFlow flow = new DeclarationFlow(v, state, true); if (item instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic) state = flow.run(i.getBody());
      else if (item instanceof FieldDeclaration o && Modifier.isStatic(o.getModifiers()) == isStatic) for (Object one : o.fragments()) state = flow.value(((VariableDeclarationFragment) one).getInitializer()); if (!flow.right) return false;
    }
    if (isStatic || makers.isEmpty()) return state.set();
    for (MethodDeclaration m : makers) { boolean isPassed = !m.getBody().statements().isEmpty() && m.getBody().statements().get(0) instanceof ConstructorInvocation; if (isPassed && writes.stream().noneMatch(use -> Code.body(use) == m)) continue; DeclarationFlow flow = new DeclarationFlow(v, state, true); if (!flow.run(m.getBody()).set() || !flow.right || isPassed) return false; }
    return true;
  }

  // ---- fields that could be variables
  private void local(FieldDeclaration n, VariableDeclarationFragment f, IVariableBinding v) {
    List<SimpleName> all = uses(v); if (all.isEmpty()) return; Map<ASTNode, List<SimpleName>> bodies = new java.util.LinkedHashMap<>();
    for (SimpleName use : all) { ASTNode in = holder(use); if (in == null || !isPlain(use) || Code.reference(use) instanceof FieldAccess a && !(a.getExpression() instanceof ThisExpression)) return; bodies.computeIfAbsent(in, key -> new ArrayList<>()).add(use); }
    if (bodies.size() > 1 && !r.on("FieldCanBeLocal.!IGNORE_FIELDS_USED_IN_MULTIPLE_METHODS")) return; boolean isMixed = false;
    for (Map.Entry<ASTNode, List<SimpleName>> one : bodies.entrySet()) {
      ASTNode in = one.getKey(), body = in instanceof MethodDeclaration m ? m.getBody() : in instanceof Initializer i ? i.getBody() : ((LambdaExpression) in).getBody(); boolean isMaker = in instanceof Initializer || in instanceof MethodDeclaration m && m.isConstructor(), isWritten = one.getValue().stream().anyMatch(Code::isWritten);
      if (f.getInitializer() != null && !isWritten) { if (one.getValue().stream().anyMatch(use -> Code.body(use) instanceof LambdaExpression) || !isMaker && f.getInitializer().resolveConstantExpressionValue() == null) return; continue; }
      DeclarationFlow flow = new DeclarationFlow(v, DeclarationFlow.FREE, false); if (body instanceof Block b) flow.run(b); else flow.value((Expression) body); if (!flow.right) return;
      // A lambda or class can only read a variable from outside of it, and only one that never changes: nothing is offered then.
      Set<ASTNode> inside = new HashSet<>(); for (SimpleName use : one.getValue()) inside.add(Code.body(use)); isMixed |= inside.size() > 1 && (one.getValue().stream().filter(Code::isWritten).count() > 1 || Code.body(one.getValue().stream().filter(Code::isWritten).findFirst().orElseThrow()) != in);
    }
    Report.Problem problem = r.add("FieldCanBeLocal", f.getName(), "Only one method needs the field '" + v.getName() + "': it can be a local variable"); if (bodies.size() == 1 && !isMixed) for (Map.Entry<ASTNode, List<SimpleName>> one : bodies.entrySet()) convert(problem, n, f, v, one.getKey(), one.getValue());
  }
  /** The method or initializer that uses a field, or a lambda that a field of the class gets. Null when a class of its own has the code. */
  private static ASTNode holder(SimpleName use) {
    ASTNode in = Code.body(use); LambdaExpression around = null; while (in instanceof LambdaExpression l) { around = l; in = Code.body(l); } if (in instanceof MethodDeclaration || in instanceof Initializer) return in; if (!(in instanceof FieldDeclaration)) return null;
    ASTNode type = in.getParent(), up = type instanceof AnonymousClassDeclaration || type.getParent() instanceof TypeDeclarationStatement ? Code.body(type) : null; if (up == null) return around; if (around != null) return null; return up instanceof MethodDeclaration || up instanceof Initializer ? up : null;
  }
  private void convert(Report.Problem problem, FieldDeclaration n, VariableDeclarationFragment f, IVariableBinding v, ASTNode in, List<SimpleName> all) {
    String title = "Convert field to local variable" + (in instanceof Initializer ? " in initializer section" : in instanceof MethodDeclaration m ? m.isConstructor() ? " in constructor" : " in method '" + m.getName() + "'" : ""), name = v.getName(); boolean isWritten = all.stream().anyMatch(Code::isWritten);
    // The smallest block around all uses, and the first statement in it that has one.
    ASTNode around = all.get(0); while (around != null && !((around instanceof Block || around instanceof SwitchStatement) && holds(around, all))) around = around.getParent(); if (!(around instanceof Block) && !(around instanceof SwitchStatement)) return; Statement first = null; for (Object s : around instanceof Block b ? b.statements() : ((SwitchStatement) around).statements()) if (first == null && Code.end((Statement) s) > all.get(0).getStartPosition()) first = (Statement) s; if (first instanceof SwitchCase) return; if (first == null) return;
    String type = r.text(n.getType().getStartPosition(), edits.end(n.getType(), ((VariableDeclarationFragment) n.fragments().get(0)).getName())) + "[]".repeat(f.extraDimensions().size()); IVariableBinding given = Code.expression(first) instanceof Assignment a && Code.isSet(all.get(0)) && isIt(a.getLeftHandSide(), v) && Code.bare(a.getRightHandSide()) instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding p && !p.isField() && p.getType().isPrimitive() == v.getType().isPrimitive() && p.getType().isAssignmentCompatible(v.getType()) ? p : null;
    List<String> names = given == null ? List.of() : all.stream().skip(1).map(use -> instead(use, v.getType(), type, given)).filter(java.util.Objects::nonNull).toList();
    boolean isSame = given != null && names.size() == all.size() - 1 && all.stream().skip(1).noneMatch(Code::isWritten) && Code.uses(in, given).stream().noneMatch(Code::isWritten); String local = name; for (int i = 1; !isSame && Code.isTaken(first, local); i++) local = name + i;
    List<?> group = n.fragments(); int index = group.indexOf(f); boolean isAlone = group.size() == 1, isLast = index == group.size() - 1; List<ASTNode> above = isAlone ? edits.above(n) : List.of(), beside = isLast ? edits.beside(n) : List.of(); StringBuilder said = new StringBuilder(); List<ASTNode> told = new ArrayList<>(above);
    if (isAlone) for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= n.getStartPosition() && Code.end(c) <= Code.end(n) && !(f.getInitializer() != null && c.getStartPosition() >= f.getInitializer().getStartPosition() && Code.end(c) <= Code.end(f.getInitializer()))) told.add(c); }
    told.addAll(beside); for (ASTNode c : told) said.append(r.text(c)).append(r.line(first.getStartPosition()));
    if (isSame) { if (said.isEmpty()) edits.line(problem, title, first); else problem.fix(title, first, said.toString().stripTrailing()); for (int i = 1; i < all.size(); i++) problem.fix(title, Code.reference(all.get(i)), names.get(i - 1)); }
    else {
      boolean isFirst = Code.expression(first) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && a.getLeftHandSide() instanceof Name | a.getLeftHandSide() instanceof FieldAccess && isIt(a.getLeftHandSide(), v); int at = first.getStartPosition(); String line = r.line(at);
      problem.fix(title, at, at, said + (isFirst ? type + " " : type + " " + local + (isWritten || f.getInitializer() == null ? "" : " = " + r.text(f.getInitializer())) + ";" + line)); for (SimpleName use : all) if (Code.reference(use) != use || !local.equals(name)) problem.fix(title, Code.reference(use), local);
    }
    int end = beside.isEmpty() ? Code.end(n) : Code.end(beside.get(beside.size() - 1)); if (isAlone) { edits.line(problem, title, above.isEmpty() ? n.getStartPosition() : above.get(0).getStartPosition(), end); return; }
    int start = ((ASTNode) group.get(0)).getStartPosition(), stop = Code.end((ASTNode) group.get(group.size() - 1)); boolean hasComment = r.unit.getCommentList().stream().anyMatch(c -> ((ASTNode) c).getStartPosition() >= start && Code.end((ASTNode) c) <= stop);
    // What is left of three or more gets a declaration for each.
    if (!hasComment && group.size() > 2) {
      List<ASTNode> left = new ArrayList<>(); for (Object one : group) if (one != f) left.add((ASTNode) one); String before = ";" + r.line(n.getStartPosition()) + r.text(n.modifiers().isEmpty() ? n.getType().getStartPosition() : ((ASTNode) n.modifiers().get(0)).getStartPosition(), start);
      if (index == 0) problem.fix(title, start, left.get(0).getStartPosition(), ""); for (int i = 1; i < left.size(); i++) problem.fix(title, Code.end(left.get(i - 1)), left.get(i).getStartPosition(), before); if (isLast) problem.fix(title, Code.end(left.get(left.size() - 1)), end, ";"); return;
    }
    if (index == 0) { int next = ((ASTNode) group.get(1)).getStartPosition(); String kept = r.text(Code.end(f), next).replaceFirst(",", "").strip(); problem.fix(title, f.getStartPosition(), next, ""); if (!kept.isEmpty()) problem.fix(title, n.getStartPosition(), n.getStartPosition(), kept + r.line(n.getStartPosition())); return; } int before = Code.end((ASTNode) group.get(index - 1)); String kept = r.text(before, f.getStartPosition()).replaceFirst(",", "").strip(); problem.fix(title, before, isLast ? end : Code.end(f), isLast ? ";" + (kept.isEmpty() ? "" : " " + kept) : "");
  }
  /** What takes the place of the field when a parameter has the same value: its name, with a cast where the type counts, or nothing where the code could mean something else. */
  private static String instead(SimpleName use, ITypeBinding type, String written, IVariableBinding given) {
    if (given.getType().isEqualTo(type)) return given.getName(); ASTNode at = Code.outmost(Code.reference(use)), up = at.getParent();
    if (up instanceof EnhancedForStatement || up instanceof ReturnStatement && Code.body(up) instanceof MethodDeclaration || up instanceof Assignment a && a.getRightHandSide() == at && a.getOperator() == Assignment.Operator.ASSIGN || up instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && !s.getType().isVar()) return given.getName();
    if (up instanceof InfixExpression n) return !type.isPrimitive() && n.getOperator() == InfixExpression.Operator.PLUS ? given.getName() : "(" + written + ") " + given.getName();
    return up instanceof MethodInvocation call && call.resolveMethodBinding() != null && (call.getExpression() == at ? isSameCall(call, type, given.getType()) : isSameCall(call, call.arguments().indexOf(at), type, given.getType())) ? given.getName() : null;
  }
  /** Whether an object of a narrower type gets the same call. */
  private static boolean isSameCall(MethodInvocation call, ITypeBinding wide, ITypeBinding narrow) {
    List<IMethodBinding> known = methods(wide, call.getName().getIdentifier()); return methods(narrow, call.getName().getIdentifier()).stream().allMatch(m -> known.stream().anyMatch(o -> o.isEqualTo(m) || m.isSubsignature(o) && m.getReturnType().isEqualTo(o.getReturnType())));
  }
  /** Whether a narrower value as an argument leaves the choice between the methods of the same name as it is. */
  private static boolean isSameCall(MethodInvocation call, int index, ITypeBinding wide, ITypeBinding narrow) {
    IMethodBinding used = call.resolveMethodBinding(); if (used.getMethodDeclaration().getTypeParameters().length > 0) return false; ITypeBinding in = call.getExpression() == null ? null : call.getExpression().resolveTypeBinding();
    for (ASTNode up = call; in == null && up != null; up = up.getParent()) if ((up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration c ? c.resolveBinding() : null) instanceof ITypeBinding t && !methods(t, used.getName()).isEmpty()) in = t; if (in == null) return false;
    for (IMethodBinding m : methods(in, used.getName())) { ITypeBinding[] all = m.getParameterTypes(); ITypeBinding last = m.isVarargs() && index >= all.length - 1 ? all[all.length - 1].getComponentType() : null; if (index < all.length && isFor(all[index], wide, narrow) || last != null && isFor(last, wide, narrow)) return false; } return true;
  }
  private static boolean isFor(ITypeBinding parameter, ITypeBinding wide, ITypeBinding narrow) { return narrow.isAssignmentCompatible(parameter) && !wide.isAssignmentCompatible(parameter); }
  private static List<IMethodBinding> methods(ITypeBinding in, String name) { List<IMethodBinding> all = new ArrayList<>(); for (IMethodBinding m : in.getDeclaredMethods()) if (m.getName().equals(name)) all.add(m); if (in.getSuperclass() != null) all.addAll(methods(in.getSuperclass(), name)); for (ITypeBinding up : in.getInterfaces()) all.addAll(methods(up, name)); return all; }
  /** Whether the field is written as its name or with "this." only. */
  private static boolean isPlain(SimpleName use) { Expression whole = Code.reference(use); return Code.own(whole) != null && !(Code.bare(whole) instanceof FieldAccess a && a.getExpression() instanceof ThisExpression t && t.getQualifier() != null); }
  private static boolean isIt(Expression e, IVariableBinding v) { return Code.own(e) != null && Code.own(e).isEqualTo(v); }
  private static boolean holds(ASTNode block, List<SimpleName> all) { return all.stream().allMatch(use -> use.getStartPosition() >= block.getStartPosition() && Code.end(use) <= Code.end(block)); }

  // ---- volatile fields
  /** A new value that is made from the old one: another thread can come between the two. */
  void change(Expression target, Expression value, boolean reads) {
    Expression at = Code.bare(target); SimpleName name = at instanceof SimpleName s ? s : at instanceof FieldAccess a ? a.getName() : at instanceof QualifiedName q ? q.getName() : at instanceof SuperFieldAccess u ? u.getName() : null;
    if (name == null || !(name.resolveBinding() instanceof IVariableBinding v) || !v.isField() || !Modifier.isVolatile(v.getModifiers()) || isLocked(at)) return; if (!reads) { boolean[] found = { false }; value.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { if (n instanceof Expression e && !(n instanceof SimpleName s && !(s.resolveBinding() instanceof IVariableBinding)) && !(n.getParent() instanceof FieldAccess f && f.getName() == n) && !(n.getParent() instanceof QualifiedName q && q.getName() == n)) found[0] |= isEqual(at, e); } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); if (!found[0]) return; }
    r.add("NonAtomicOperationOnVolatileField", name, "The volatile field '" + name + "' is read and written in two steps");
  }
  private static boolean isEqual(Expression a, Expression b) {
    if (Code.same(a, b) || Code.own(a) != null && Code.own(b) != null && Code.own(a).isEqualTo(Code.own(b))) return true;
    // A static field is the same one whatever stands before it.
    return a instanceof Name one && Code.bare(b) instanceof Name other && one.resolveBinding() instanceof IVariableBinding v && Modifier.isStatic(v.getModifiers()) && v.isEqualTo(other.resolveBinding());
  }
  private static boolean isLocked(ASTNode n) { for (ASTNode up = n.getParent(); up != null; up = up.getParent()) { if (up instanceof SynchronizedStatement s) return true; if (up instanceof MethodDeclaration m) return Modifier.isSynchronized(m.getModifiers()); if (up instanceof LambdaExpression || up instanceof BodyDeclaration || up instanceof AnonymousClassDeclaration) return false; } return false; }
}
