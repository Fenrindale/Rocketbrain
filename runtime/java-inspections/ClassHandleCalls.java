import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What the call of a method handle or a variable handle is given, and what its result is taken for. */
final class ClassHandleCalls {
  private static final String ID = "JavaLangInvokeHandleSignature"; private final Report r;
  ClassHandleCalls(Report report) { r = report; }

  /** What a handle takes and gives. The first value may be the object that it works on. */
  private record Handle(List<ITypeBinding> takes, ITypeBinding gives, boolean isOnObject, boolean isOfArray) {
    Handle(List<ITypeBinding> takes, ITypeBinding gives, boolean isOnObject) { this(takes, gives, isOnObject, false); }
  }

  void look(MethodInvocation n) {
    if (n.getExpression() == null) return; String how = n.getName().getIdentifier(); boolean isMethod = how.startsWith("invoke"); if (!isMethod && !how.startsWith("get") && !how.startsWith("set") && !how.startsWith("compareAnd") && !how.startsWith("weakCompareAnd")) return; IMethodBinding m = n.resolveMethodBinding(); if (m == null || !Code.is(m.getDeclaringClass(), isMethod ? "java.lang.invoke.MethodHandle" : "java.lang.invoke.VarHandle") || !(ClassMirrors.value(n.getExpression()) instanceof MethodInvocation from) || from.resolveMethodBinding() == null) return;
    Handle h = isMethod ? method(from) : variable(from, how); if (h == null) return; List<?> given = n.arguments(); boolean isExact = how.equals("invokeExact"); if (how.equals("invokeWithArguments") && given.size() == 1 && !(Code.type((Expression) given.get(0)) instanceof ITypeBinding t && t.isPrimitive())) return;
    int open = new DeclarationEdits(r).next(Code.end(n.getName())), count = h.takes.size(); if (given.isEmpty() && isMethod && h.isOnObject && !from.getName().getIdentifier().endsWith("etter")) return;
    // The values behind the last parameter may be the elements of its array.
    ITypeBinding last = isMethod && !isExact && count > 0 && h.takes.get(count - 1).isArray() ? h.takes.get(count - 1).getComponentType() : null; boolean isMany = last != null && given.size() >= count - 1, isEach = isMany && !(given.size() == count && Code.type((Expression) given.get(count - 1)) instanceof ITypeBinding t && (t.isNullType() || related(t, h.takes.get(count - 1))));
    if (h.isOnObject && !given.isEmpty() && Code.type((Expression) given.get(0)) instanceof ITypeBinding on && !on.isRecovered() && !(given.size() == 1 && count != 1 && on.isArray()) && (on.isNullType() || !related(on, h.takes.get(0)))) r.add(ID, (Expression) given.get(0), "The handle works on an object of '" + h.takes.get(0).getErasure().getName() + "', not on this");
    if (given.size() != count && !isMany) { r.add(ID, open, Code.end(n), "The handle takes " + (count == 0 ? "no values" : count == 1 ? "one value" : count + " values")); return; }
    for (int i = h.isOfArray ? 2 : h.isOnObject ? 1 : 0; i < given.size(); i++) {
      Expression e = (Expression) given.get(i); ITypeBinding wanted = isEach && i >= count - 1 ? last : h.takes.get(i); if (!isExact) while (Code.bare(e) instanceof CastExpression c && Code.type(c) instanceof ITypeBinding to && !to.isPrimitive() && !(Code.bare(c.getExpression()) instanceof LambdaExpression) && !(Code.bare(c.getExpression()) instanceof MethodReference)) e = c.getExpression(); ITypeBinding own = Code.type(e); if (own == null || own.isRecovered() || wanted.isRecovered()) continue; String name = "'" + wanted.getErasure().getName() + "'";
      if (isExact ? own.isNullType() || !own.getErasure().isEqualTo(wanted.getErasure()) : own.isNullType() ? wanted.isPrimitive() : !related(own, wanted)) r.add(ID, e, isExact ? "'invokeExact()' wants exactly the type " + name + " here" : "This value can't be " + name);
    }
    result(n, h.gives, isExact);
  }
  /** Whether a value of the one type may be one of the other. */
  private static boolean related(ITypeBinding own, ITypeBinding wanted) { ITypeBinding a = own.getErasure(), b = wanted.getErasure(); return own.isPrimitive() || wanted.isPrimitive() ? own.isCastCompatible(wanted) || own.isAssignmentCompatible(wanted) : a.isAssignmentCompatible(b) || b.isAssignmentCompatible(a); }
  /** The result is looked at where it is cast or kept in a variable. */
  private void result(MethodInvocation n, ITypeBinding gives, boolean isExact) {
    ASTNode up = n.getParent(); if (gives == null || gives.isRecovered()) return; boolean isNone = Code.isPrimitive(gives, "void");
    if (up instanceof CastExpression c) { ITypeBinding taken = c.getType().resolveBinding(); if (taken != null && !taken.isRecovered() && (isNone ? !Code.is(taken, "java.lang.Void") : isExact ? !taken.getErasure().isEqualTo(gives.getErasure()) : !related(gives, taken))) r.add(ID, c.getType(), "The handle gives " + (isNone ? "nothing" : "'" + gives.getErasure().getName() + "'")); }
    else if ((isExact || isNone) && (up instanceof Assignment || up instanceof VariableDeclaration)) r.add(ID, n.getStartPosition(), Code.end(n.getName()), isNone ? "The handle gives nothing" : "'invokeExact()' wants a cast to '" + gives.getErasure().getName() + "' here");
  }

  /** The handle that a call of find…() makes. */
  private static Handle method(MethodInvocation n) {
    String how = n.getName().getIdentifier(); List<?> all = n.arguments(); if (all.size() < 2 || !isLookup(n)) return null; ITypeBinding in = ClassMirrors.named((Expression) all.get(0)); if (in == null) return null; if (how.equals("findConstructor")) return ClassHandles.signature((Expression) all.get(1)) instanceof ClassHandles.Signature s ? new Handle(s.parameters(), in, false) : null; if (all.size() < 3) return null;
    if (how.equals("findStatic") || how.equals("findVirtual") || how.equals("findSpecial")) { if (how.equals("findSpecial")) in = all.size() == 4 ? ClassMirrors.named((Expression) all.get(3)) : null; return in != null && ClassHandles.signature((Expression) all.get(2)) instanceof ClassHandles.Signature s ? how.equals("findStatic") ? new Handle(s.parameters(), s.result(), false) : new Handle(with(List.of(in), s.parameters()), s.result(), true) : null; }
    if (!how.matches("find(Static)?[GS]etter")) return null; ITypeBinding type = ClassMirrors.named((Expression) all.get(2)); if (type == null) return null; boolean isStatic = how.startsWith("findStatic"), isSet = how.endsWith("Setter"); List<ITypeBinding> on = isStatic ? List.of() : List.of(in); return new Handle(isSet ? with(on, List.of(type)) : on, isSet ? n.getAST().resolveWellKnownType("void") : type, !isStatic);
  }
  /** The same for a variable: what a way to use it takes. */
  private static Handle variable(MethodInvocation n, String how) {
    String made = n.getName().getIdentifier(); List<?> all = n.arguments(); List<ITypeBinding> on; ITypeBinding type;
    if (made.equals("arrayElementVarHandle") && all.size() == 1 && Code.is(n.resolveMethodBinding().getDeclaringClass(), "java.lang.invoke.MethodHandles")) { ITypeBinding array = ClassMirrors.named((Expression) all.get(0)); if (array == null || !array.isArray()) return null; type = array.getComponentType(); on = List.of(array, n.getAST().resolveWellKnownType("int")); }
    else { boolean isStatic = made.equals("findStaticVarHandle"); if (!isStatic && !made.equals("findVarHandle") || all.size() != 3 || !isLookup(n)) return null; ITypeBinding in = ClassMirrors.named((Expression) all.get(0)); type = ClassMirrors.named((Expression) all.get(2)); if (in == null || type == null) return null; on = isStatic ? List.of() : List.of(in); }
    boolean isOnObject = !on.isEmpty(), isOfArray = on.size() == 2; if (how.matches("get(Volatile|Opaque|Acquire)?")) return new Handle(on, type, isOnObject, isOfArray); if (how.matches("set(Volatile|Opaque|Release)?")) return new Handle(with(on, List.of(type)), n.getAST().resolveWellKnownType("void"), isOnObject, isOfArray);
    if (how.startsWith("getAnd")) return new Handle(with(on, List.of(type)), type, isOnObject, isOfArray); return how.startsWith("compareAnd") || how.startsWith("weakCompareAnd") ? new Handle(with(on, List.of(type, type)), how.startsWith("compareAndExchange") ? type : null, isOnObject, isOfArray) : null;
  }
  private static boolean isLookup(MethodInvocation n) { return Code.is(n.resolveMethodBinding().getDeclaringClass(), "java.lang.invoke.MethodHandles.Lookup"); }
  private static List<ITypeBinding> with(List<ITypeBinding> first, List<ITypeBinding> more) { List<ITypeBinding> all = new ArrayList<>(first); all.addAll(more); return all; }
}
