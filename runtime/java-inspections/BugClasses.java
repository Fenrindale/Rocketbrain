import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Methods and records that miss what their name or form promises. */
final class BugClasses extends ASTVisitor {
  private final Report r; private final Set<IVariableBinding> toldNull = new HashSet<>();
  BugClasses(Report report) { r = report; }

  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding m = n.resolveBinding(); if (m == null) return true;
    if (n.isConstructor()) { if (r.on("CopyConstructorMissesField")) copies(n, m); return true; }
    String name = m.getName(); int count = n.parameters().size();
    if (name.equals("main") && r.on("ConfusingMainMethod")) main(n, m);
    if (name.equals("equals") && count == 1 && n.getBody() != null && r.on("EqualsWhichDoesntCheckParameterClass") && m.getParameterTypes()[0].getQualifiedName().equals("java.lang.Object") && Code.isPrimitive(m.getReturnType(), "boolean")) equal(n);
    if ((name.equals("hasNext") || name.equals("hasPrevious")) && count == 0 && n.getBody() != null && r.on("IteratorHasNextCallsIteratorNext") && Code.isA(m.getDeclaringClass(), "java.util.Iterator")) steps(n);
    return true;
  }

  // ---- main() that doesn't start the program
  private void main(MethodDeclaration n, IMethodBinding m) {
    ITypeBinding type = m.getDeclaringClass(); int flags = m.getModifiers(); if (n.getBody() == null && !Modifier.isNative(flags) || Code.overridden(m) != null) return;
    ITypeBinding[] p = m.getParameterTypes(); boolean fixed = Modifier.isStatic(flags), strings = p.length == 1 && p[0].isArray() && p[0].getDimensions() == 1 && Code.is(p[0].getComponentType(), "java.lang.String");
    boolean right = Code.isPrimitive(m.getReturnType(), "void") && (r.level >= 25 ? !Modifier.isPrivate(flags) && (strings || p.length == 0) && (fixed || isMade(type)) : Modifier.isPublic(flags) && fixed && strings);
    right &= !(type.isMember() && type.isClass() && !Modifier.isStatic(type.getModifiers())); if (right && !type.isLocal() && !type.isAnonymous()) return;
    r.add("ConfusingMainMethod", n.getName(), right ? "'main()' doesn't start a program here: its class has no name that a program could be started by" : "'main()' doesn't start a program: it has other modifiers, parameters or another result than it needs");
  }
  /** Whether an object of the class can be made without any argument. */
  private static boolean isMade(ITypeBinding type) {
    if (type.isEnum() || type.isInterface()) return true; boolean any = false;
    for (IMethodBinding c : type.getDeclaredMethods()) if (c.isConstructor()) { if (c.getParameterTypes().length == 0 && !Modifier.isPrivate(c.getModifiers())) return true; any = true; }
    return !any;
  }

  // ---- copies that leave something out
  private void copies(MethodDeclaration n, IMethodBinding m) {
    ITypeBinding type = m.getDeclaringClass(); if (type.isRecord() || n.parameters().size() != 1 || m.isVarargs() || n.getBody() == null || !m.getParameterTypes()[0].getErasure().isEqualTo(type.getErasure())) return;
    List<IVariableBinding> missing = new ArrayList<>();
    for (IVariableBinding f : type.getDeclaredFields()) if (!f.isEnumConstant() && !f.isSynthetic() && !Modifier.isStatic(f.getModifiers()) && !Modifier.isTransient(f.getModifiers()) && !(Modifier.isFinal(f.getModifiers()) && BugCode.declaration(r, f) != null && BugCode.declaration(r, f).getInitializer() != null)) missing.add(f.getVariableDeclaration());
    if (missing.isEmpty() || keeps(n, m)) return; missing.sort((a, b) -> Integer.compare(a.getVariableId(), b.getVariableId())); taken(n, missing, true, new HashSet<>()); if (missing.isEmpty()) return;
    List<String> names = missing.stream().map(f -> "'" + f.getName() + "'").toList();
    r.add("CopyConstructorMissesField", n.getName(), "The constructor copies another '" + type.getErasure().getName() + "' but leaves out " + (names.size() > 3 ? names.size() + " fields" : (names.size() == 1 ? "the field " : "the fields ") + (names.size() == 1 ? names.get(0) : String.join(", ", names.subList(0, names.size() - 1)) + " and " + names.get(names.size() - 1))));
  }
  /** A constructor that stores the other object itself, or any object of its class, is no copy but a link of a chain. One that hands the other object on leaves the copy to somebody else. */
  private static boolean keeps(MethodDeclaration n, IMethodBinding m) {
    IVariableBinding other = ((SingleVariableDeclaration) n.parameters().get(0)).resolveBinding(); boolean[] found = { false };
    n.getBody().accept(new ASTVisitor() {
      private boolean isOther(Object e) { return Code.bare((Expression) e) instanceof SimpleName s && other.isEqualTo(s.resolveBinding()); }
      @Override public boolean visit(Assignment a) { Expression to = a.getLeftHandSide(); IVariableBinding v = to instanceof SimpleName || to instanceof FieldAccess f && f.getExpression() instanceof ThisExpression ? Code.variable(to) : null; found[0] |= v != null && v.isField() && (isOther(a.getRightHandSide()) || v.getType().getErasure().isEqualTo(m.getDeclaringClass().getErasure())); return true; }
      @Override public boolean visit(ConstructorInvocation c) { for (Object argument : c.arguments()) found[0] |= isOther(argument); return true; }
    });
    return found[0];
  }
  /** Strikes out the fields that a piece of code sets or fills. What it calls counts too, one step deep. */
  private void taken(MethodDeclaration code, List<IVariableBinding> missing, boolean deeper, Set<MethodDeclaration> seen) {
    if (seen.add(code)) code.getBody().accept(new ASTVisitor() {
      private void take(Expression e) { e = Code.bare(e); if (e instanceof SimpleName || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression) { IVariableBinding v = Code.variable(e); if (v != null) missing.removeIf(v::isEqualTo); } }
      @Override public boolean visit(Assignment n) { take(n.getLeftHandSide()); return true; }
      @Override public boolean visit(MethodInvocation n) {
        Expression on = Code.bare(n.getExpression()); if (on != null && !(on instanceof ThisExpression)) { take(on); return true; }
        follow(n.resolveMethodBinding()); return true;
      }
      @Override public boolean visit(SuperMethodInvocation n) { follow(n.resolveMethodBinding()); return true; }
      @Override public boolean visit(ExpressionMethodReference n) { take(n.getExpression()); return true; }
      @Override public boolean visit(ConstructorInvocation n) { MethodDeclaration d = node(n.resolveConstructorBinding()); if (d != null && seen.contains(d)) missing.clear(); else if (deeper && d != null) taken(d, missing, true, seen); return true; } // one that calls itself is an error of another kind
      private MethodDeclaration node(IMethodBinding m) { return m != null && r.unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d && d.getBody() != null ? d : null; }
      private void follow(IMethodBinding m) {
        MethodDeclaration d = node(m); if (d == null) return; if (deeper) { taken(d, missing, false, seen); return; }
        if (d.parameters().size() == 1 && Code.expression(Code.only(d.getBody())) instanceof Assignment a && ((SingleVariableDeclaration) d.parameters().get(0)).resolveBinding() instanceof IVariableBinding p && p.isEqualTo(Code.variable(a.getRightHandSide()))) take(a.getLeftHandSide());
      }
    });
  }

  // ---- equals() that takes any object for one of its own
  private static final Set<String> BY_FIELDS = Set.of("org.apache.commons.lang.builder.EqualsBuilder", "org.apache.commons.lang3.builder.EqualsBuilder");
  private void equal(MethodDeclaration n) {
    IVariableBinding p = ((SingleVariableDeclaration) n.parameters().get(0)).resolveBinding(); if (p == null) return; List<Statement> all = Code.list(n.getBody()); if (all.isEmpty()) return;
    if (all.size() == 1) {
      if (!(all.get(0) instanceof ReturnStatement only) || only.getExpression() == null || Boolean.FALSE.equals(only.getExpression().resolveConstantExpressionValue())) return;
      if (only.getExpression() instanceof InfixExpression x && !x.hasExtendedOperands() && (x.getOperator() == InfixExpression.Operator.EQUALS || x.getOperator() == InfixExpression.Operator.NOT_EQUALS) && (isThis(x.getLeftOperand()) && p.isEqualTo(Code.variable(x.getRightOperand())) || isThis(x.getRightOperand()) && p.isEqualTo(Code.variable(x.getLeftOperand())))) return;
    }
    boolean[] checked = { false };
    n.getBody().accept(new ASTVisitor() {
      private boolean isIt(Object e) { return e instanceof Expression x && p.isEqualTo(Code.variable(x)); }
      private boolean seen(boolean now) { checked[0] |= now; return !checked[0]; }
      @Override public boolean visit(InstanceofExpression x) { return seen(isIt(x.getLeftOperand())); }
      @Override public boolean visit(PatternInstanceofExpression x) { return seen(isIt(x.getLeftOperand())); }
      @Override public boolean visit(MethodInvocation x) {
        String name = x.getName().getIdentifier(); IMethodBinding m = Code.method(x); if (m == null) return true;
        return seen(name.equals("getClass") && x.arguments().isEmpty() && x.getExpression() != null && isIt(x.getExpression()) || name.equals("isInstance") && x.arguments().size() == 1 && Code.is(m.getDeclaringClass(), "java.lang.Class") && isIt(x.arguments().get(0))
          || name.equals("reflectionEquals") && BY_FIELDS.contains(Code.name(m.getDeclaringClass())));
      }
      @Override public boolean visit(SuperMethodInvocation x) { return seen(x.getName().getIdentifier().equals("equals") && x.arguments().size() == 1 && isIt(x.arguments().get(0))); }
      @Override public boolean visit(SwitchStatement x) { return seen(isIt(x.getExpression()) && hasPattern(x.statements())); }
      @Override public boolean visit(SwitchExpression x) { return seen(isIt(x.getExpression()) && hasPattern(x.statements())); }
      private boolean hasPattern(List<?> statements) { for (Object s : statements) if (s instanceof SwitchCase c) for (Object label : c.expressions()) if (label instanceof Pattern) return true; return false; }
    });
    if (!checked[0]) r.add("EqualsWhichDoesntCheckParameterClass", n.getName(), "'equals()' never asks what class its parameter has");
  }
  private static boolean isThis(Expression e) { return Code.bare(e) instanceof ThisExpression t && t.getQualifier() == null; }

  // ---- hasNext() that already takes the next item
  private void steps(MethodDeclaration n) {
    SimpleName[] found = { null };
    n.getBody().accept(new ASTVisitor() {
      private boolean take(SimpleName name, List<?> arguments) { if (found[0] == null && (name.getIdentifier().equals("next") || name.getIdentifier().equals("previous")) && arguments.isEmpty()) found[0] = name; return found[0] == null; }
      @Override public boolean visit(MethodInvocation x) { return found[0] == null && (x.getExpression() != null && !(x.getExpression() instanceof ThisExpression) || take(x.getName(), x.arguments())); }
      @Override public boolean visit(SuperMethodInvocation x) { return found[0] == null && take(x.getName(), x.arguments()); }
    });
    if (found[0] != null) r.add("IteratorHasNextCallsIteratorNext", found[0], "'" + n.getName().getIdentifier() + "()' calls '" + found[0].getIdentifier() + "()', so that only asking already loses an item");
  }

  // ---- annotations that a record passes on to nothing
  @Override public boolean visit(RecordDeclaration n) {
    ITypeBinding type = n.resolveBinding(); if (type == null || !r.on("MeaninglessRecordAnnotationInspection")) return true;
    boolean maker = false; Set<String> getters = new HashSet<>();
    for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m) {
      if (m.isConstructor()) maker |= !m.isCompactConstructor() && isCanonical(m, n); else if (m.parameters().isEmpty()) getters.add(m.getName().getIdentifier());
    }
    for (Object item : n.recordComponents()) if (item instanceof SingleVariableDeclaration c) for (Object own : c.modifiers()) if (own instanceof Annotation a && a.resolveTypeBinding() != null) {
      Set<String> to = targets(a.resolveTypeBinding()); if (to == null || to.contains("FIELD") || to.contains("RECORD_COMPONENT") || to.contains("TYPE_USE")) continue;
      boolean method = to.contains("METHOD"), parameter = to.contains("PARAMETER"), getter = getters.contains(c.getName().getIdentifier()); if (!method && !parameter || method && !getter || parameter && !maker) continue;
      int end = Code.end(a); while (end < r.text.length() && Character.isWhitespace(r.text.charAt(end))) end++;
      r.add("MeaninglessRecordAnnotationInspection", a, "The annotation has no effect: it is made for " + (method && parameter ? "methods and parameters, and the record has its own accessor and constructor" : method ? "methods, and the record has its own accessor" : "parameters, and the record has its own constructor")).fix("Remove element", a.getStartPosition(), end, "");
    }
    return true;
  }
  private static boolean isCanonical(MethodDeclaration m, RecordDeclaration n) {
    if (m.parameters().size() != n.recordComponents().size() || m.resolveBinding() == null) return false; ITypeBinding[] own = m.resolveBinding().getParameterTypes();
    for (int i = 0; i < own.length; i++) { ITypeBinding wanted = ((SingleVariableDeclaration) n.recordComponents().get(i)).resolveBinding() == null ? null : ((SingleVariableDeclaration) n.recordComponents().get(i)).resolveBinding().getType(); if (wanted == null || !own[i].getErasure().isEqualTo(wanted.getErasure())) return false; }
    return true;
  }
  /** The kinds of declarations an annotation is made for, null when it doesn't say. */
  private static Set<String> targets(ITypeBinding annotation) {
    for (IAnnotationBinding a : annotation.getAnnotations()) if (Code.is(a.getAnnotationType(), "java.lang.annotation.Target")) for (IMemberValuePairBinding pair : a.getDeclaredMemberValuePairs()) {
      Set<String> names = new HashSet<>(); for (Object v : pair.getValue() instanceof Object[] many ? many : new Object[] { pair.getValue() }) if (v instanceof IVariableBinding one) names.add(one.getName()); return names;
    }
    return null;
  }

  // ---- null for a parameter that is never null
  @Override public boolean visit(MethodInvocation n) { nulls(n, Code.method(n)); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { if (n.getAnonymousClassDeclaration() == null) nulls(n, Code.method(n)); return true; }
  private static final Set<String> NEVER_NULL = Set.of("org.jetbrains.annotations.NotNull", "jakarta.annotation.Nonnull", "javax.annotation.Nonnull", "edu.umd.cs.findbugs.annotations.NonNull", "org.checkerframework.checker.nullness.qual.NonNull",
    "org.checkerframework.checker.nullness.compatqual.NonNullDecl", "org.checkerframework.checker.nullness.compatqual.NonNullType", "org.jspecify.annotations.NonNull", "lombok.NonNull", "org.eclipse.jdt.annotation.NonNull");
  /** The annotation that says a parameter is never null. */
  static Annotation neverNull(SingleVariableDeclaration p) {
    List<Object> all = new java.util.ArrayList<>(p.modifiers()); all.addAll(p.getType() instanceof ArrayType a ? ((Dimension) a.dimensions().get(0)).annotations() : p.getType() instanceof AnnotatableType t ? t.annotations() : List.of());
    for (Object item : all) if (item instanceof Annotation a && a.resolveTypeBinding() != null && NEVER_NULL.contains(a.resolveTypeBinding().getQualifiedName())) return a; return null;
  }
  private void nulls(ASTNode call, IMethodBinding m) {
    if (m == null || !r.on("NotNullParameterReceivesNull") || !m.getDeclaringClass().isFromSource()) return; List<Expression> arguments = BugCode.arguments(call); List<?> parameters = null;
    for (int i = 0; i < arguments.size(); i++) if (arguments.get(i) instanceof NullLiteral) {
      if (parameters == null) { ASTNode d = r.unit.findDeclaringNode(m); parameters = d instanceof MethodDeclaration own && !own.isCompactConstructor() ? own.parameters() : m.isConstructor() && r.unit.findDeclaringNode(m.getDeclaringClass()) instanceof RecordDeclaration own && own.recordComponents().size() == arguments.size() ? own.recordComponents() : List.of(); }
      if (i >= parameters.size() || !(parameters.get(i) instanceof SingleVariableDeclaration p) || p.isVarargs() || !toldNull.add(p.resolveBinding())) continue;
      Annotation told = neverNull(p); if (told != null) r.add("NotNullParameterReceivesNull", told, "The parameter is said to be never null, but a call in this file passes 'null'");
    }
  }
}
