import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Type arguments that Java finds by itself. */
final class LanguageGenerics extends ASTVisitor {
  private static final String WRITTEN = "RedundantTypeArguments", DIAMOND = "Convert2Diamond";
  private final Report r; private final LanguageText text; private final LanguageOverloads calls;
  LanguageGenerics(Report report, LanguageText t) { r = report; text = t; calls = new LanguageOverloads(new LanguagePairs(report)); }

  @Override public boolean visit(MethodInvocation n) { written(n, n.typeArguments(), n.getName().getStartPosition()); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { written(n, n.typeArguments(), n.getName().getStartPosition()); return true; }
  @Override public boolean visit(ConstructorInvocation n) { written(n, n.typeArguments(), Code.end(n)); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { written(n, n.typeArguments(), Code.end(n)); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { written(n, n.typeArguments(), n.getType().getStartPosition()); if (r.on(DIAMOND) && r.level >= 7 && n.getExpression() == null && n.typeArguments().isEmpty() && n.getType() instanceof ParameterizedType t && !t.typeArguments().isEmpty()) made(n, t); return true; }
  @Override public boolean visit(ExpressionMethodReference n) { named(n, n.typeArguments(), n.getName()); return true; }
  @SuppressWarnings("unchecked") @Override public boolean visit(TypeMethodReference n) { if (n.getType() instanceof ParameterizedType t && n.typeArguments().isEmpty() && !t.typeArguments().isEmpty() && r.on(WRITTEN) && isAsked(n, true)) told((List<Type>) t.typeArguments(), Code.end(t) + 1); if (!n.getType().isParameterizedType()) named(n, n.typeArguments(), n.getName()); return true; }
  @Override public boolean visit(SuperMethodReference n) { named(n, n.typeArguments(), n.getName()); return true; }
  @Override public boolean visit(CreationReference n) { if (r.on(WRITTEN) && n.getType() instanceof ParameterizedType t && !t.typeArguments().isEmpty() && isAsked(n, false)) named(n, t); return true; }

  // ---- in front of a method
  @SuppressWarnings("unchecked") private void written(ASTNode call, List<?> types, int end) {
    if (types.isEmpty() || !r.on(WRITTEN)) return; IMethodBinding now = LanguageOverloads.resolved(call); if (now == null || !Modifier.isStatic(now.getModifiers()) && now.getDeclaringClass().isRawType()) return; ITypeBinding[] variables = now.getMethodDeclaration().getTypeParameters(); if (variables.length > 0 && variables.length != types.size()) return;
    if (variables.length > 0) {
      ITypeBinding given = now.getMethodDeclaration().getReturnType(); boolean own = !now.isConstructor() && given.isTypeVariable() && Arrays.stream(variables).anyMatch(given::isEqualTo); if (own && isPlain(call) || Arrays.stream(variables).anyMatch(v -> v.getTypeBounds().length > 1) || isChained(call)) return;
      List<Expression> arguments = Common.arguments(call); ITypeBinding target = call instanceof Expression e ? calls.target(e) : null; if (calls.isUnclear() || !isOnly(call, now, arguments) || call instanceof Expression e && !isClear(e)) return;
      LanguageInference f = new LanguageInference(calls.pairs, variables); calls.infer(f, new LanguageOverloads.Taken(now.getMethodDeclaration(), LanguageOverloads.isSpread(now, arguments)), arguments, -1, now.isConstructor() ? null : given, target); if (!isSame(f, variables, types)) return;
    }
    told((List<Type>) types, end);
  }
  private void told(List<Type> types, int end) { int from = types.get(0).getStartPosition(), to = text.find(">", Code.end(types.get(types.size() - 1)), end); while (from > 0 && r.text.charAt(from) != '<') from--; if (to >= 0) r.add(WRITTEN, from, to + 1, "Java finds these type arguments by itself").fix("Remove type arguments", from, to + 1, ""); }
  private static boolean isSame(LanguageInference f, ITypeBinding[] variables, List<?> types) { for (int i = 0; i < variables.length; i++) { ITypeBinding own = ((Type) types.get(i)).resolveBinding(); if (own == null || !own.getKey().equals(f.solve(variables[i]))) return false; } return true; }
  /** Whether a value goes where a number, a truth value or an object for one is asked for. */
  private boolean isPlain(ASTNode call) {
    ASTNode at = Code.outmost(call), up = at.getParent(); if (up instanceof IfStatement || up instanceof WhileStatement || up instanceof DoStatement || up instanceof ForStatement || up instanceof PrefixExpression || up instanceof ConditionalExpression c && c.getExpression() == at) return true;
    ITypeBinding target = call instanceof Expression e ? calls.target(e) : null; return target != null && (target.isPrimitive() || Code.isBox(target));
  }
  /** Whether another method with type variables of its own is called on the value: what that one stands for hangs together with this. */
  private static boolean isChained(ASTNode call) { return Code.outmost(call).getParent() instanceof MethodInvocation m && m.getExpression() == Code.outmost(call) && !m.arguments().isEmpty() && m.resolveMethodBinding() != null && m.resolveMethodBinding().getMethodDeclaration().getTypeParameters().length > 0; }
  /** Whether the call takes the same method without them. */
  private boolean isOnly(ASTNode call, IMethodBinding now, List<Expression> arguments) {
    // A class method that hides one of a superclass has two to choose from.
    if (Modifier.isStatic(now.getModifiers())) for (ITypeBinding up = now.getDeclaringClass().getSuperclass(); up != null; up = up.getSuperclass()) for (IMethodBinding m : up.getErasure().getDeclaredMethods()) if (m.getName().equals(now.getName()) && LanguageOverloads.shape(m).equals(LanguageOverloads.shape(now.getMethodDeclaration()))) return false;
    LanguageOverloads.Taken own = calls.choose(calls.candidates(call, LanguageOverloads.receiver(call), now), arguments); return own != null && LanguageCasts.isTaken(own, now);
  }

  private void named(MethodReference n, List<?> types, SimpleName name) {
    if (types.isEmpty() || !r.on(WRITTEN)) return; IMethodBinding now = n.resolveMethodBinding(), asked = Code.single(n.resolveTypeBinding()); if (now == null || asked == null) return; IMethodBinding open = now.getMethodDeclaration(); ITypeBinding[] variables = open.getTypeParameters(), own = open.getParameterTypes(), given = asked.getParameterTypes();
    if (variables.length > 0) { if (variables.length != types.size()) return; LanguageInference f = new LanguageInference(calls.pairs, variables); f.gives(open.getReturnType(), asked.getReturnType()); for (int i = 0; i < own.length && given.length >= own.length; i++) f.takes(own[i], given[i + given.length - own.length]); if (!isSame(f, variables, types)) return; }
    @SuppressWarnings("unchecked") List<Type> all = (List<Type>) types; told(all, name.getStartPosition());
  }
  /** Whether the call around a named method knows without it what the function takes, or gives. */
  private boolean isAsked(MethodReference n, boolean takes) {
    Expression at = (Expression) Code.outmost(n); List<Expression> all = Common.arguments(at.getParent()); int place = all.indexOf(at); IMethodBinding now = place < 0 ? null : LanguageOverloads.resolved(at.getParent()); if (now == null) return Code.single(n.resolveTypeBinding()) != null; IMethodBinding open = now.getMethodDeclaration(); LanguageOverloads.Taken own = new LanguageOverloads.Taken(open, LanguageOverloads.isSpread(now, all));
    ITypeBinding asked = own.parameter(place); IMethodBinding function = asked == null ? null : Code.single(asked.getTypeDeclaration()); if (function == null) return false; ITypeBinding[] of = asked.getTypeDeclaration().getTypeParameters(), given = asked.getTypeArguments(), variables = open.getTypeParameters(); LanguageInference f = new LanguageInference(calls.pairs, variables);
    calls.infer(f, own, all, place, now.isConstructor() ? null : open.getReturnType(), at.getParent() instanceof Expression up ? calls.target(up) : null);
    for (int i = 0; i < of.length && i < given.length; i++) {
      LanguageInference part = new LanguageInference(calls.pairs, of[i]); boolean used = takes ? Arrays.stream(function.getParameterTypes()).anyMatch(part::names) : part.names(function.getReturnType()); if (!used) continue;
      for (ITypeBinding v : variables) if (new LanguageInference(calls.pairs, v).names(given[i]) && (takes || !f.isKnown(v) && (v.getTypeBounds().length == 0 || f.names(v.getTypeBounds()[0])))) return false;
    }
    return true;
  }
  @SuppressWarnings("unchecked") private void named(CreationReference n, ParameterizedType t) {
    IMethodBinding now = n.resolveMethodBinding(), asked = Code.single(n.resolveTypeBinding()); ITypeBinding made = t.resolveBinding(); if (asked == null || made == null || made.isRecovered()) return; ITypeBinding open = made.getTypeDeclaration(); ITypeBinding[] own = now == null ? new ITypeBinding[0] : now.getMethodDeclaration().getParameterTypes(), given = asked.getParameterTypes();
    LanguageInference f = new LanguageInference(calls.pairs, open.getTypeParameters()); f.gives(open, asked.getReturnType()); for (int i = 0; i < own.length && i < given.length; i++) f.takes(own[i], given[i]); if (isSame(f, open.getTypeParameters(), t.typeArguments())) told((List<Type>) t.typeArguments(), Code.end(t) + 1);
  }

  // ---- behind "new"
  private void made(ClassInstanceCreation n, ParameterizedType t) {
    ITypeBinding made = t.resolveBinding(); IMethodBinding now = n.resolveConstructorBinding(); if (made == null || made.isRecovered() || now == null) return; if (n.getAnonymousClassDeclaration() != null && (r.level < 9 || !isClosed(n.getAnonymousClassDeclaration()))) return;
    ITypeBinding open = made.getTypeDeclaration(); IMethodBinding constructor = null; for (IMethodBinding m : made.getDeclaredMethods()) if (m.isConstructor() && (m.getMethodDeclaration().isEqualTo(now.getMethodDeclaration()) || LanguageOverloads.shape(m).equals(LanguageOverloads.shape(now)))) constructor = m.getMethodDeclaration(); if (constructor == null && !made.isInterface()) return;
    // The original asks a class without a constructor of its own only where its object goes at once, and leaves annotated types alone.
    if (constructor != null && (constructor.isDefaultConstructor() || constructor.isSyntheticRecordMethod()) && !isPlaced(n) || isAnnotated(t) || !isClear(n)) return;
    List<ITypeBinding> variables = new ArrayList<>(List.of(open.getTypeParameters())); int count = variables.size(); if (count != t.typeArguments().size()) return; if (constructor != null) variables.addAll(List.of(constructor.getTypeParameters())); List<Expression> arguments = Common.arguments(n);
    ITypeBinding target = calls.target(n); if (calls.isUnclear()) return; LanguageInference f = new LanguageInference(calls.pairs, variables.toArray(new ITypeBinding[0])); if (constructor == null) f.gives(open, target); else calls.infer(f, new LanguageOverloads.Taken(constructor, LanguageOverloads.isSpread(now, arguments)), arguments, -1, open, target); if (!isSame(f, open.getTypeParameters(), t.typeArguments())) return;
    int from = text.find("<", Code.end(t.getType()), Code.end(t)), to = text.find(">", Code.end((ASTNode) t.typeArguments().get(count - 1)), Code.end(n)); if (from >= 0 && to >= 0) r.add(DIAMOND, from + 1, to, "Java finds the type arguments of '" + r.text(t.getType()) + "' by itself").fix("Replace with <>", from + 1, to, "");
  }
  private static boolean isPlaced(ClassInstanceCreation n) {
    ASTNode at = Code.outmost(n), up = at.getParent(); if (up instanceof ReturnStatement) return Code.body(up) instanceof MethodDeclaration; if (up instanceof VariableDeclaration v) return !(v.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar());
    return up instanceof ArrayInitializer || up instanceof Assignment a && a.getRightHandSide() == at || Common.arguments(up).contains(at);
  }
  private static boolean isAnnotated(ParameterizedType t) { boolean[] found = { false }; for (Object one : t.typeArguments()) ((ASTNode) one).accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof Annotation; } }); return found[0]; }
  /** Whether no other method of that name could take the object once its type arguments are open. */
  private boolean isClear(Expression n) {
    ASTNode at = Code.outmost(n), up = at.getParent(); List<Expression> all = Common.arguments(up); int place = all.indexOf(at); IMethodBinding now = place < 0 || !Common.arguments(n).isEmpty() ? null : LanguageOverloads.resolved(up); if (now == null) return true; ITypeBinding own = new LanguageOverloads.Taken(now, LanguageOverloads.isSpread(now, all)).parameter(place);
    for (LanguageOverloads.Taken one : calls.fitting(calls.candidates(up, LanguageOverloads.receiver(up), now), all)) if (!one.method().getMethodDeclaration().isEqualTo(now.getMethodDeclaration()) && one.parameter(place) instanceof ITypeBinding other && other.isParameterizedType() && one.method().getTypeParameters().length == 0 && !own.isSubTypeCompatible(other)) return false; return true;
  }
  /** A class without a name can leave its type out when it has no methods of its own that others could call. */
  private static boolean isClosed(AnonymousClassDeclaration n) { for (Object one : n.bodyDeclarations()) if (one instanceof MethodDeclaration m && !Modifier.isPrivate(m.getModifiers()) && Code.overridden(m.resolveBinding()) == null) return false; return true; }
}
