import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** lookup().findVirtual(Sample.class, "name", methodType(…)) and its sisters: whether the class has such a member of this very type. */
final class ClassHandles extends ASTVisitor {
  private static final String ID = "JavaLangInvokeHandleSignature"; private final Report r;
  ClassHandles(Report report) { r = report; }

  @Override public boolean visit(MethodInvocation n) {
    if (!r.on(ID)) return true; String how = n.getName().getIdentifier(); if (!how.startsWith("find")) { new ClassHandleCalls(r).look(n); return true; } if (n.arguments().size() < 2) return true; IMethodBinding m = n.resolveMethodBinding(); if (m == null || !Code.is(m.getDeclaringClass(), "java.lang.invoke.MethodHandles.Lookup")) return true;
    if (how.equals("findSpecial") && n.arguments().size() == 4 && Code.string((Expression) n.arguments().get(1)) != null) called((Expression) n.arguments().get(0), (Expression) n.arguments().get(3)); ITypeBinding in = ClassMirrors.named((Expression) n.arguments().get(0)); if (in == null || in.isPrimitive() || in.isArray() || in.isRecovered()) return true; in = in.getErasure(); if (how.equals("findConstructor")) { if (n.arguments().size() == 2) makes((Expression) n.arguments().get(1), in); return true; } if (n.arguments().size() < 3) return true;
    Expression name = Code.bare((Expression) n.arguments().get(1)), type = Code.bare((Expression) n.arguments().get(2)); if (Code.string(name) == null || Code.string(name).isEmpty()) return true; switch (how) { case "findVirtual", "findStatic", "findSpecial" -> method(n, in, name, type); case "findGetter", "findSetter", "findStaticGetter", "findStaticSetter", "findVarHandle", "findStaticVarHandle" -> field(n, in, name, type); default -> { } } return true;
  }
  /** The class that calls a method "like super" has to be the class of the method or one below it. */
  private void called(Expression above, Expression caller) {
    ITypeBinding in = ClassMirrors.named(above, true), own = ClassMirrors.named(caller); if (in == null || own == null || in.isPrimitive() || in.isArray() || own.isPrimitive() || own.isArray() || in.isRecovered() || own.isRecovered() || Code.isA(own, in.getErasure().getQualifiedName()) || Code.is(in, "java.lang.Object")) return;
    r.add(ID, caller, "Only '" + in.getErasure().getName() + "' and the classes below it may call this, not '" + own.getErasure().getName() + "'");
  }
  private void method(MethodInvocation n, ITypeBinding in, Expression at, Expression type) {
    String how = n.getName().getIdentifier(), name = Code.string(at); boolean isStatic = how.equals("findStatic"); List<IMethodBinding> all = ClassMirrors.methods(in, name, n.getAST()), own = all.stream().filter(m -> Modifier.isStatic(m.getModifiers()) == isStatic).toList(); if (all.isEmpty()) { r.add(ID, at, "'" + in.getName() + "' has no method '" + name + "()'"); return; }
    if (own.isEmpty()) { Report.Problem problem = r.add(ID, n.getName(), "'" + name + "()' is " + (isStatic ? "a method of an object" : "'static'") + ", which '" + how + "()' doesn't find"); if (!how.equals("findSpecial")) { String other = isStatic ? "findVirtual" : "findStatic"; problem.fix("Replace with '" + other + "'", n.getName(), other); } return; }
    Signature wanted = signature(type); if (wanted == null) return; IMethodBinding found = own.stream().filter(m -> wanted.result.getErasure().isEqualTo(m.getReturnType().getErasure()) && ClassMirrors.fits(m.getParameterTypes(), wanted.parameters)).findFirst().orElse(null);
    if (found != null) { if (how.equals("findSpecial") && Modifier.isAbstract(found.getModifiers())) r.add(ID, at, "'" + name + "()' is 'abstract' in '" + in.getName() + "': there is nothing to call"); return; }
    Report.Problem problem = r.add(ID, type, "'" + in.getName() + "' has no method '" + shown(wanted, name) + "'"); if (own.size() == 1) problem.fix("Use method '" + shown(new Signature(own.get(0).getReturnType(), List.of(own.get(0).getParameterTypes())), name) + "'", type, written(own.get(0).getReturnType(), own.get(0), type));
  }
  private void makes(Expression type, ITypeBinding in) {
    type = Code.bare(type); List<IMethodBinding> all = new ArrayList<>(); for (IMethodBinding m : in.getDeclaredMethods()) if (m.isConstructor()) all.add(m); if (all.isEmpty() || in.isEnum()) return; Signature wanted = signature(type); if (wanted == null) return; boolean isPlain = Code.isPrimitive(wanted.result, "void");
    if (isPlain && all.stream().anyMatch(m -> ClassMirrors.fits(m.getParameterTypes(), wanted.parameters))) return; ITypeBinding none = type.getAST().resolveWellKnownType("void");
    Report.Problem problem = r.add(ID, type, isPlain ? "There is no constructor '" + in.getName() + "(" + shown(wanted.parameters) + ")'" : "The type of a constructor has to give 'void', not '" + plain(wanted.result) + "'"); if (all.size() == 1) problem.fix("Use constructor '" + in.getName() + "(" + shown(List.of(all.get(0).getParameterTypes())) + ")'", type, written(none, all.get(0), type));
  }
  private void field(MethodInvocation n, ITypeBinding in, Expression at, Expression type) {
    String how = n.getName().getIdentifier(), name = Code.string(at); IVariableBinding f = ClassMirrors.field(in, name); if (f == null) { r.add(ID, at, "'" + in.getName() + "' has no field '" + name + "'"); return; } boolean isStatic = how.startsWith("findStatic");
    if (Modifier.isStatic(f.getModifiers()) != isStatic) { String other = isStatic ? how.replace("Static", "") : how.replace("find", "findStatic"); r.add(ID, n.getName(), "'" + name + "' is " + (isStatic ? "a field of an object" : "'static'") + ", which '" + how + "()' doesn't find").fix("Replace with '" + other + "'", n.getName(), other); return; }
    ITypeBinding wanted = ClassMirrors.named(type, true), own = f.getVariableDeclaration().getType(); if (wanted == null || own == null || own.isRecovered() || wanted.isRecovered() || own.getErasure().isEqualTo(wanted.getErasure())) return; r.add(ID, type, "'" + name + "' is a field of the type '" + own.getErasure().getName() + "'").fix("Change type to '" + own.getErasure().getQualifiedName() + "'", type, written(own, type));
  }

  // ---- MethodType.methodType(…)
  record Signature(ITypeBinding result, List<ITypeBinding> parameters) {}
  /** Null when one of the types can't be told. */
  static Signature signature(Expression e) {
    if (!(ClassMirrors.value(e) instanceof MethodInvocation m) || m.resolveMethodBinding() == null || !Code.is(m.resolveMethodBinding().getDeclaringClass(), "java.lang.invoke.MethodType") || m.arguments().isEmpty()) return null; Expression first = (Expression) m.arguments().get(0); List<ITypeBinding> all;
    if (m.getName().getIdentifier().equals("genericMethodType")) { Long count = Code.whole(first); Boolean isOpen = m.arguments().size() < 2 ? Boolean.FALSE : Code.truth((Expression) m.arguments().get(1)); if (count == null || count < 0 || count > 255 || isOpen == null) return null; ITypeBinding any = e.getAST().resolveWellKnownType("java.lang.Object"); all = new ArrayList<>(java.util.Collections.nCopies(count.intValue(), any)); if (isOpen) all.add(any.createArrayType(1)); return new Signature(any, all); }
    if (!m.getName().getIdentifier().equals("methodType")) return null; ITypeBinding result = ClassMirrors.named(first, true);
    // The parameters may come from another type of a method.
    if (m.arguments().size() == 2 && Code.is(Code.type((Expression) m.arguments().get(1)), "java.lang.invoke.MethodType")) { Signature other = signature((Expression) m.arguments().get(1)); return result == null || other == null ? null : new Signature(result, other.parameters); } all = ClassMirrors.named(m.arguments(), 1); return result == null || all == null || all.contains(null) ? null : new Signature(result, all);
  }
  private static String shown(Signature s, String name) { return plain(s.result) + " " + name + "(" + shown(s.parameters) + ")"; }
  private static String shown(List<ITypeBinding> all) { return String.join(", ", all.stream().map(ClassHandles::plain).toList()); }
  private static String plain(ITypeBinding t) { return t.getErasure().getName(); }
  /** The call that gives the type of a method, written like the one that stands there. */
  private String written(ITypeBinding result, IMethodBinding m, Expression old) {
    List<ITypeBinding> all = new ArrayList<>(); all.add(result); all.addAll(List.of(m.getParameterTypes())); List<String> texts = all.stream().map(t -> written(t, old)).toList(); if (texts.contains(null)) return null; String call = isImported() ? "methodType" : "~java.lang.invoke.MethodType.methodType"; return call + "(" + String.join(", ", texts) + ")";
  }
  /** Whether "methodType" alone is known. */
  private boolean isImported() { for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && i.isStatic() && i.getName().getFullyQualifiedName().equals(i.isOnDemand() ? "java.lang.invoke.MethodType" : "java.lang.invoke.MethodType.methodType")) return true; return false; }
  /** "List.class", with the class around it where the short name alone isn't known. Null for a class that has no name to write. */
  private static String written(ITypeBinding t, ASTNode place) {
    t = t.getErasure(); String dims = "[]".repeat(t.getDimensions()); if (t.isArray()) t = t.getElementType().getErasure(); if (t.isPrimitive()) return t.getName() + dims + ".class"; if (t.isLocal() || t.isAnonymous() || t.isRecovered()) return null;
    StringBuilder name = new StringBuilder(t.getName()); while (t.isMember() && !isKnown(t, place)) { t = t.getDeclaringClass().getErasure(); name.insert(0, t.getName() + "."); } if (t.isMember() || t.getPackage() == null || t.getPackage().isUnnamed() || t.getPackage().getName().equals("java.lang")) return name + dims + ".class"; return "~" + t.getPackage().getName() + "." + name + dims + ".class";
  }
  private static boolean isKnown(ITypeBinding t, ASTNode place) { for (ASTNode up = place; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d) for (ITypeBinding in = d.resolveBinding(); in != null; in = in.getSuperclass()) if (in.getErasure().isEqualTo(t.getDeclaringClass().getErasure())) return true; return false; }
}
