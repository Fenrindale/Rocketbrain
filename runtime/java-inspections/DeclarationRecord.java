import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Classes that only hold values and could be records. */
final class DeclarationRecord {
  // A component can't have the name of a method that every object has.
  private static final Set<String> OBJECT = Set.of("clone", "finalize", "getClass", "hashCode", "notify", "notifyAll", "toString", "wait");
  private DeclarationRecord() {}

  /** Null for no record. True when nothing becomes easier to reach by it, so that the change can be recommended. */
  static boolean[] of(TypeDeclaration n, ITypeBinding own) {
    if (!Code.is(own.getSuperclass(), "java.lang.Object") || Modifier.isAbstract(n.getModifiers()) || own.isMember() && !Modifier.isStatic(own.getModifiers()) && !own.getDeclaringClass().isInterface()) return null;
    Map<String, IVariableBinding> fields = new HashMap<>(); List<IVariableBinding> order = new ArrayList<>(); List<MethodDeclaration> makers = new ArrayList<>();
    for (Object item : n.bodyDeclarations()) {
      if (item instanceof Initializer i && !Modifier.isStatic(i.getModifiers()) || item instanceof MethodDeclaration c && Modifier.isNative(c.getModifiers())) return null;
      if (item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) { if (!Modifier.isFinal(f.getModifiers()) || Modifier.isTransient(f.getModifiers())) return null; for (Object v : f.fragments()) { if (((VariableDeclarationFragment) v).getInitializer() != null || !(((VariableDeclarationFragment) v).resolveBinding() instanceof IVariableBinding b) || OBJECT.contains(b.getName())) return null; fields.put(b.getName(), b); order.add(b); } }
      if (item instanceof MethodDeclaration c && c.isConstructor() && c.resolveBinding() != null) { if (!c.thrownExceptionTypes().isEmpty()) return null; makers.add(c); }
    }
    // One constructor takes the values in the order of the fields. Without it the record gets one, and the others call that.
    if (fields.isEmpty() || makers.isEmpty() || isUp(n) || own.isLocal() && DeclarationInner.isTied(n, own)) return null; MethodDeclaration maker = null; for (MethodDeclaration c : makers) if (takes(c, order)) maker = c; if (maker == null && makers.size() == 1 && (makers.get(0).isVarargs() || makers.get(0).parameters().size() != order.size())) return null;
    Set<String> odd = new HashSet<>(); for (MethodDeclaration c : makers) { Map<IVariableBinding, IVariableBinding> uses = served(c, fields); if (uses == null || !(c == maker ? isMain(c, fields, uses) : isPassing(c, fields)) || maker == null && !isClose(uses, odd)) return null; }
    int most = own.isMember() && own.getDeclaringClass().isInterface() ? 3 : Common.reach(own.getModifiers()); boolean isOpen = maker == null || Common.reach(maker.getModifiers()) >= most;
    for (IVariableBinding v : order) {
      IMethodBinding reader = null; String end = Character.toUpperCase(v.getName().charAt(0)) + v.getName().substring(1);
      for (IMethodBinding c : own.getDeclaredMethods()) { if (c.getParameterTypes().length > 0 || c.isConstructor()) continue; boolean isPlain = c.getName().equals(v.getName()), isSame = c.getReturnType().isEqualTo(v.getType()) && !Modifier.isStatic(c.getModifiers()); if (isPlain && !isSame) return null; if (isSame && (isPlain || c.getName().equals("get" + end) || c.getName().equals("is" + end) && Code.isPrimitive(v.getType(), "boolean"))) { if (reader != null) return null; reader = c; } }
      isOpen &= Common.reach(reader != null ? reader.getModifiers() : v.getModifiers()) >= most;
    }
    return new boolean[] { isOpen };
  }

  private static boolean takes(MethodDeclaration maker, List<IVariableBinding> fields) {
    ITypeBinding[] given = maker.resolveBinding().getParameterTypes(); if (given.length != fields.size() || !maker.getBody().statements().isEmpty() && maker.getBody().statements().get(0) instanceof ConstructorInvocation) return false; for (int i = 0; i < given.length; i++) if (!given[i].isAssignmentCompatible(fields.get(i).getType())) return false; return true;
  }
  /** Which field every parameter serves, as told by the statements that only set a field; null when one serves two of them. */
  private static Map<IVariableBinding, IVariableBinding> served(MethodDeclaration maker, Map<String, IVariableBinding> fields) {
    Map<IVariableBinding, IVariableBinding> uses = new HashMap<>(); boolean[] isShared = { false };
    for (Object item : maker.getBody().statements()) if (set(item, fields) instanceof IVariableBinding field) ((Assignment) ((ExpressionStatement) item).getExpression()).getRightHandSide().accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName s) { isShared[0] |= s.resolveBinding() instanceof IVariableBinding v && v.isParameter() && !field.isEqualTo(uses.computeIfAbsent(v, key -> field)); return true; }
    });
    return isShared[0] ? null : uses;
  }
  /** The field that a statement sets, if it does nothing else. */
  private static IVariableBinding set(Object statement, Map<String, IVariableBinding> fields) { return statement instanceof ExpressionStatement s && s.getExpression() instanceof Assignment a && !(a.getLeftHandSide() instanceof ParenthesizedExpression) && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding v && v.isEqualTo(fields.get(v.getName())) ? v : null; }
  /** Whether every parameter of the main constructor is one of the components, by its name or by the field it is for. */
  private static boolean isMain(MethodDeclaration maker, Map<String, IVariableBinding> fields, Map<IVariableBinding, IVariableBinding> uses) {
    Set<IVariableBinding> met = new HashSet<>(); for (Object item : maker.parameters()) { IVariableBinding v = ((SingleVariableDeclaration) item).resolveBinding(); if (v == null || !fields.containsKey(v.getName()) && (uses.get(v) == null || !met.add(uses.get(v)))) return false; } return true;
  }
  /** Whether the parameters can be made into the fields without a main constructor: none is only wider than its field, and no two of them need a way of their own to the same field. */
  private static boolean isClose(Map<IVariableBinding, IVariableBinding> uses, Set<String> odd) {
    Set<String> own = new HashSet<>(); for (Map.Entry<IVariableBinding, IVariableBinding> use : uses.entrySet()) { ITypeBinding from = use.getKey().getType(), to = use.getValue().getType(); if (from.isAssignmentCompatible(to)) continue; if (!from.getErasure().isAssignmentCompatible(to.getErasure()) && to.getErasure().isAssignmentCompatible(from.getErasure())) return false; own.add(use.getValue().getName()); }
    return own.stream().allMatch(odd::add);
  }
  /** Whether a class needs what every object says about itself: a record says something else. */
  private static boolean isUp(TypeDeclaration n) {
    boolean[] found = { false }; for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m) m.accept(new ASTVisitor() {
      @Override public boolean visit(SuperMethodInvocation s) { String name = s.getName().getIdentifier(); found[0] |= name.equals("toString") || (name.equals("hashCode") || name.equals("equals")) && !m.getName().getIdentifier().equals(name); return true; } @Override public boolean visit(AnonymousClassDeclaration a) { return false; } @Override public boolean visit(TypeDeclarationStatement t) { return false; }
    }); return found[0];
  }
  /** Whether the work of a constructor can become a call of the main one: nobody needs the object before, nothing else happens between the fields, and a call takes the values as they are (a constant 0 is no char there). */
  private static boolean isPassing(MethodDeclaration maker, Map<String, IVariableBinding> fields) {
    boolean[] isGone = { false }; boolean isBegun = false, isBroken = false;
    for (Object item : maker.getBody().statements()) {
      if (item instanceof SuperConstructorInvocation) return false; if (!(item instanceof ExpressionStatement s)) continue; if (set(s, fields) instanceof IVariableBinding field) { ITypeBinding value = ((Assignment) s.getExpression()).getRightHandSide().resolveTypeBinding(); if (isBroken || isGone[0] || value != null && !value.isAssignmentCompatible(field.getType())) return false; isBegun = true; continue; } isBroken |= isBegun;
      s.accept(new ASTVisitor() {
        @Override public boolean visit(ThisExpression t) { isGone[0] |= !(t.getParent() instanceof FieldAccess); return true; }
        @Override public boolean visit(MethodInvocation m) { isGone[0] |= m.getExpression() == null && m.resolveMethodBinding() != null && !Modifier.isStatic(m.resolveMethodBinding().getModifiers()); return true; }
      });
    }
    return true;
  }
}
