import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** 'var' and the types it stands for, and the patterns that take a record apart. */
final class LevelTypes {
  private final Report r;
  LevelTypes(Report report) { r = report; }

  // ---- how a type is written
  /** The type as a word that only equal types share. What a wildcard was found to be counts as the wildcard; by itself it is its bound. */
  static String shape(ITypeBinding t) {
    if (t == null) return ""; if (t.isCapture()) return shape(above(t)); if (t.isArray()) return shape(t.getComponentType()) + "[]"; if (t.isTypeVariable() || t.isLocal() || t.isAnonymous()) return t.getKey();
    ITypeBinding[] given = t.isParameterizedType() ? t.getTypeArguments() : t.isGenericType() ? t.getTypeParameters() : new ITypeBinding[0]; StringBuilder out = new StringBuilder(t.getErasure().getQualifiedName()); if (t.isRawType()) out.append("<>"); if (t.getDeclaringClass() != null && t.getDeclaringClass().isParameterizedType()) out.append(" of ").append(shape(t.getDeclaringClass()));
    for (int i = 0; i < given.length; i++) out.append(i == 0 ? "<" : ",").append(part(given[i])); return given.length == 0 ? out.toString() : out.append(">").toString();
  }
  private static String part(ITypeBinding t) { if (t.isCapture()) t = t.getWildcard(); if (!t.isWildcardType()) return shape(t); ITypeBinding bound = t.getBound(); return bound == null || t.isUpperbound() && Code.is(bound, "java.lang.Object") ? "?" : (t.isUpperbound() ? "? extends " : "? super ") + shape(bound); }
  private static ITypeBinding above(ITypeBinding t) { ITypeBinding wild = t.getWildcard(); if (wild != null && wild.getBound() != null && wild.isUpperbound()) return wild.getBound(); return t.getErasure(); }
  /** The type as code at a place writes it, or null for one that has no name. */
  static String written(ITypeBinding t, ASTNode at) {
    if (t == null || t.isRecovered() || t.isNullType() || t.isAnonymous() || t.isIntersectionType()) return null; if (t.isPrimitive()) return t.getName(); if (t.isCapture()) return written(above(t), at); if (t.isTypeVariable()) return t.getName(); if (t.isArray()) { String of = written(t.getComponentType(), at); return of == null ? null : of + "[]"; }
    ITypeBinding own = t.getErasure(), in = t.getDeclaringClass(); if (own.isIntersectionType()) return null; StringBuilder out = new StringBuilder(); if (t.isLocal()) out.append(own.getName()); else if (in != null && !(in.isParameterizedType() && !Modifier.isStatic(own.getModifiers())) && isNear(own, at)) out.append(own.getName()); else if (in != null) { boolean inner = in.isParameterizedType() && !Modifier.isStatic(own.getModifiers()); String of = written(inner ? in : in.getErasure(), at); if (of == null) return null; out.append(of).append(".").append(own.getName()); } else out.append(own.getPackage() != null && own.getPackage().getName().equals("java.lang") ? own.getName() : own.getQualifiedName().contains(".") ? "~" + own.getQualifiedName() : own.getQualifiedName());
    String given = given(t, at); return given == null ? null : out + given;
  }
  /** The types in the brackets behind the name of a class. */
  private static String given(ITypeBinding t, ASTNode at) {
    if (!t.isParameterizedType()) return ""; List<String> parts = new ArrayList<>(); for (ITypeBinding item : t.getTypeArguments()) { if (item.isCapture()) item = item.getWildcard(); String part = !item.isWildcardType() ? written(item, at) : item.getBound() == null ? "?" : item.getBound().isCapture() ? null : written(item.getBound(), at); if (part == null) return null; parts.add(item.isWildcardType() && item.getBound() != null ? item.isUpperbound() && Code.is(item.getBound(), "java.lang.Object") ? "?" : (item.isUpperbound() ? "? extends " : "? super ") + part : part); } return parts.isEmpty() ? "" : "<" + String.join(", ", parts) + ">";
  }

  /** Whether the type of a value is known. In code with mistakes in it the compiler takes Object where it finds none. */
  static boolean isClear(Expression e) { ITypeBinding t = found(e); return t != null && !t.isRecovered(); }
  private static ITypeBinding found(Expression e) {
    if (Code.own(e) instanceof IVariableBinding v && v.getType() != null && Code.is(v.getType(), "java.lang.Object") && LevelHelp.declared(v, e) instanceof VariableDeclaration d && (d.getParent() instanceof VariableDeclarationStatement s && s.getType().isVar() ? d.getInitializer() : d.getParent() instanceof EnhancedForStatement f && f.getParameter().getType().isVar() ? f.getExpression() : null) instanceof Expression from && Code.type(from) == null) return null; return Code.type(e);
  }
  /** Whether a call gives its method what it asks for. In code with mistakes in it the compiler names the nearest method. */
  static boolean fits(IMethodBinding m, List<?> given) {
    if (m == null) return false; ITypeBinding[] asked = m.getParameterTypes(); int sure = m.isVarargs() ? asked.length - 1 : asked.length; if (given.size() < sure || !m.isVarargs() && given.size() > sure) return false;
    for (int i = 0; i < sure; i++) { ITypeBinding t = found((Expression) given.get(i)); if (t == null || !(t.isRecovered() ? Code.is(asked[i], "java.lang.Object") : t.isAssignmentCompatible(asked[i]))) return false; } return true;
  }
  static boolean fits(Expression call) { return Code.bare(call) instanceof MethodInvocation m && fits(m.resolveMethodBinding(), m.arguments()); }
  /** Whether the short name of a nested class is known: from the classes around a place, or by an import. */
  static boolean isNear(ITypeBinding nested, ASTNode at) {
    for (ASTNode up = at; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration d) { for (ITypeBinding own = d.resolveBinding(); own != null; own = own.getSuperclass()) { if (own.getErasure().isEqualTo(nested)) return true; for (ITypeBinding item : own.getErasure().getTypeDeclaration().getDeclaredTypes()) if (item.isEqualTo(nested)) return true; } }
    if (at.getRoot() instanceof CompilationUnit unit) for (Object item : unit.imports()) if (((ImportDeclaration) item).getName().getFullyQualifiedName().equals(nested.getQualifiedName())) return true; return false;
  }

  // ---- var and the type it stands for
  private static final String EXPLICIT = "Replace 'var' with explicit type";
  void declaration(Type type, List<?> fragments, List<?> modifiers) {
    if (!r.on("VariableTypeCanBeExplicit", "RedundantExplicitVariableType") || r.level < 10 || fragments.size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) fragments.get(0); IVariableBinding v = f.resolveBinding(); if (v == null) return;
    if (type.isVar()) { if (!isClear(f.getInitializer()) || isUnnamed(Code.type(f.getInitializer()))) return; Report.Problem p = explicit(type, v.getType()); if (p != null && Code.bare(f.getInitializer()) instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && c.getType() instanceof ParameterizedType t && !t.typeArguments().isEmpty()) p.fix(EXPLICIT, Code.end(t.getType()), Code.end(t), "<>"); } else if (f.getInitializer() != null && f.extraDimensions().isEmpty() && r.on("RedundantExplicitVariableType") && isOwn(f.getInitializer(), v.getType(), true)) redundant(type, v, f.getInitializer());
  }
  void each(EnhancedForStatement n) {
    if (!r.on("VariableTypeCanBeExplicit", "RedundantExplicitVariableType") || r.level < 10) return; SingleVariableDeclaration d = n.getParameter(); IVariableBinding v = d.resolveBinding(); if (v == null) return; ITypeBinding all = Code.type(n.getExpression()), item = all == null ? null : all.isArray() ? all.getComponentType() : argument(all, "java.lang.Iterable", 0); if (item == null && Code.isA(all, "java.lang.Iterable")) item = n.getAST().resolveWellKnownType("java.lang.Object"); if (d.getType().isVar()) { if (item != null && !item.isRecovered() && !isUnnamed(item)) explicit(d.getType(), v.getType()); return; } if (!d.extraDimensions().isEmpty()) return;
    if (item != null && shape(item).equals(shape(v.getType())) && !isGiven(n.getExpression(), n.getParent())) redundant(d.getType(), v, null);
  }
  /** Whether the type of the values comes from a variable in the header right around the loop. for (var one : all) for (String s : one) says the type only once, and there it stays. */
  private static boolean isGiven(Expression e, ASTNode header) {
    e = Code.bare(e); if (e instanceof MethodInvocation m) return m.getExpression() != null && isGiven(m.getExpression(), header) || Code.method(m) != null && Code.method(m).getMethodDeclaration().isGenericMethod() && isGiven(m.arguments(), header); if (e instanceof ClassInstanceCreation c) return c.getType() instanceof ParameterizedType t && t.typeArguments().isEmpty() && isGiven(c.arguments(), header);
    if (e instanceof ArrayAccess a) return isGiven(a.getArray(), header); if (e instanceof FieldAccess f) return isGiven(f.getExpression(), header); if (e instanceof ConditionalExpression c) return isGiven(c.getThenExpression(), header) || isGiven(c.getElseExpression(), header); while (e instanceof QualifiedName q) e = q.getQualifier();
    if (!(e instanceof SimpleName s) || !(s.resolveBinding() instanceof IVariableBinding v) || v.isField() || !(LevelHelp.declared(v, e) instanceof VariableDeclaration d)) return false; for (ASTNode up = d; up != null && !(up instanceof Block); up = up.getParent()) if (up == header) return !(header instanceof SwitchStatement); return false;
  }
  private static boolean isGiven(List<?> all, ASTNode header) { for (Object item : all) if (isGiven((Expression) item, header)) return true; return false; }
  void parameters(LambdaExpression n) { if (r.on("VariableTypeCanBeExplicit")) for (Object item : n.parameters()) if (item instanceof SingleVariableDeclaration d && d.getType().isVar() && d.resolveBinding() != null) { Report.Problem p = add(d.getType(), d.resolveBinding().getType()); if (p != null) for (Object other : n.parameters()) if (other instanceof SingleVariableDeclaration o && o.getType().isVar() && o.resolveBinding() != null) p.fix(EXPLICIT, o.getType(), written(o.resolveBinding().getType(), n)); } }
  void patterns(RecordPattern n) {
    if (!r.on("VariableTypeCanBeExplicit", "RedundantExplicitVariableType")) return; ITypeBinding record = n.getPatternType() == null ? null : n.getPatternType().resolveBinding(); List<ITypeBinding> parts = new ArrayList<>(); if (record != null && !record.isRawType()) for (IVariableBinding f : LevelRecords.parts(record)) parts.add(f.getType());
    for (int i = 0; i < n.patterns().size(); i++) if (n.patterns().get(i) instanceof TypePattern t && t.getPatternVariable2() instanceof SingleVariableDeclaration d && d.resolveBinding() != null) { if (d.getType().isVar()) explicit(d.getType(), d.resolveBinding().getType()); else if (parts.size() == n.patterns().size() && shape(parts.get(i)).equals(shape(d.resolveBinding().getType()))) redundant(d.getType(), d.resolveBinding(), null); }
  }
  /** Whether a type has a part that is only known as some type between two others: Set<Entry<?, ?>> for the entries of a Map<?, ?>. */
  private static boolean isUnnamed(ITypeBinding t) { if (t != null) for (ITypeBinding part : t.getTypeArguments()) if (!part.isCapture() && !part.isWildcardType() && holds(part)) return true; return false; }
  private static boolean holds(ITypeBinding t) { if (t.isCapture()) return true; if (t.isArray()) return holds(t.getElementType()); for (ITypeBinding part : t.getTypeArguments()) if (holds(part)) return true; return false; }
  /** Whether a value of this type has a part of that kind, once it is the value of an expression. */
  static boolean isLoose(ITypeBinding t) { if (t != null) for (ITypeBinding part : t.getTypeArguments()) if (part.isCapture() || part.isWildcardType()) return true; return false; }
  private Report.Problem explicit(Type at, ITypeBinding type) { Report.Problem p = add(at, type); return p == null ? null : p.fix(EXPLICIT, at, written(type, at)); }
  private Report.Problem add(Type at, ITypeBinding type) { return written(type, at) == null ? null : r.add("VariableTypeCanBeExplicit", at, "'var' stands for '" + Types.name(type) + "' here"); }
  private void redundant(Type type, IVariableBinding v, Expression value) {
    if (r.on("RedundantExplicitVariableType.suggestForLiteralsAndNewExpressions") && value != null && !(Code.bare(value) instanceof ClassInstanceCreation || Code.bare(value) instanceof CastExpression || value.resolveConstantExpressionValue() != null && Code.variable(value) == null)) return; String title = "Replace explicit type with 'var'";
    Report.Problem p = r.add("RedundantExplicitVariableType", type, "The value of '" + v.getName() + "' already says its type"); if (Code.bare(value) instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() != null && isHidden(v, type)) return; p.fix(title, type, "var"); if (Code.bare(value) instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType t && t.typeArguments().isEmpty()) p.fix(title, Code.end(t.getType()), Code.end(t), given(t.resolveBinding(), t));
  }

  /** Whether something private is asked of a variable: a class without a name inherits none of that. */
  private static boolean isHidden(IVariableBinding v, ASTNode at) {
    for (SimpleName use : Code.uses(Code.body(at), v)) { ASTNode up = Code.outmost(use).getParent(); IBinding part = up instanceof QualifiedName q && q.getQualifier() == use ? q.resolveBinding() : up instanceof FieldAccess f ? f.resolveFieldBinding() : up instanceof MethodInvocation m && m.getExpression() == Code.outmost(use) ? m.resolveMethodBinding() : null; if (part != null && Modifier.isPrivate(part.getModifiers())) return true; } return false;
  }

  /** Whether an expression has its type by itself: with no variable that asks for one it would be the same. wanted: the type it has to have, or null for any. */
  private boolean isOwn(Expression e, ITypeBinding wanted, boolean first) {
    e = Code.bare(e); if (e == null || e instanceof NullLiteral || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof ArrayInitializer) return false; ITypeBinding t = Code.type(e); if (t == null || t.isRecovered()) return false;
    List<Expression> parts = new ArrayList<>(); parts(e, parts); if (parts.get(0) != e) return common(parts, wanted);
    if (e instanceof ClassInstanceCreation c) { if (c.getAnonymousClassDeclaration() != null) { ITypeBinding made = t.getInterfaces().length > 0 ? t.getInterfaces()[0] : t.getSuperclass(); return wanted == null || shape(made).equals(shape(wanted)); } if (c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty() && !first) return false; }
    if (wanted != null && !shape(t).equals(shape(wanted)) || isLoose(t) && Code.variable(e) != null && isCaught(e)) return false; IMethodBinding m = e instanceof MethodInvocation i ? i.typeArguments().isEmpty() ? i.resolveMethodBinding() : null : e instanceof SuperMethodInvocation i ? i.typeArguments().isEmpty() ? i.resolveMethodBinding() : null : null;
    return m == null || isKnown(m, e instanceof MethodInvocation i ? i.arguments() : ((SuperMethodInvocation) e).arguments(), null);
  }
  /** Whether a field has a loose type because the object it is asked of has one. Where more is known of the variable, the type is another one than the declaration can say. */
  private static boolean isCaught(Expression e) { Expression of = e instanceof FieldAccess f ? f.getExpression() : e instanceof QualifiedName q ? q.getQualifier() : null; return of != null && isLoose(Code.type(of)) && Intentions.open(Code.variable(e).getVariableDeclaration().getType()).stream().anyMatch(t -> t.getTypeBounds().length > 0); }
  private static boolean isNumber(Expression e) { ITypeBinding t = Code.type(e); return t != null && (t.isPrimitive() || Code.isBox(t)); }
  /** The values that a choice ends with. One inside another one has no type to go by: it takes that of the variable. */
  private static void parts(Expression e, List<Expression> all) {
    e = Code.bare(e); if (e instanceof ConditionalExpression c && !(isNumber(c.getThenExpression()) && isNumber(c.getElseExpression()))) { parts(c.getThenExpression(), all); parts(c.getElseExpression(), all); } else if (e instanceof SwitchExpression s && !results(s).isEmpty()) for (Expression one : results(s)) parts(one, all); else all.add(e);
  }
  static List<Expression> results(SwitchExpression s) {
    List<Expression> all = new ArrayList<>(); s.accept(new ASTVisitor() { @Override public boolean visit(YieldStatement y) { all.add(y.getExpression()); return false; } @Override public boolean visit(LambdaExpression y) { return false; } @Override public boolean visit(SwitchExpression y) { return y == s; } @Override public boolean visit(ExpressionStatement x) { if (x.getParent() == s) all.add(x.getExpression()); return false; } }); return all;
  }
  /** The type that several values have together: that of one of them when the others fit in, else what is above them. */
  private boolean common(List<Expression> all, ITypeBinding wanted) {
    ITypeBinding most = null; for (Expression e : all) if (!Code.isNull(e)) { if (!isOwn(e, null, false)) return false; ITypeBinding t = Code.type(e); if (most == null || most.isAssignmentCompatible(t) && !t.isAssignmentCompatible(most) || most.isPrimitive() && !t.isPrimitive()) most = t; }
    if (most == null) return false; if (most.isPrimitive() && all.stream().anyMatch(Code::isNull)) most = all.get(0).getAST().resolveWellKnownType("java.lang." + Code.boxed(most)); for (Expression e : all) if (!Code.isNull(e) && !Code.type(e).isAssignmentCompatible(most) && (most = shared(most, Code.type(e), e.getAST())) == null) return false; return wanted == null || shape(most).equals(shape(wanted));
  }
  /** The one type above two others, or null when there are several. */
  private static ITypeBinding shared(ITypeBinding a, ITypeBinding b, AST ast) {
    if (a.isPrimitive() || b.isPrimitive()) return null; ITypeBinding top = null; for (ITypeBinding x = a; x != null && top == null; x = x.getSuperclass()) for (ITypeBinding y = b; y != null; y = y.getSuperclass()) if (x.getErasure().isEqualTo(y.getErasure())) { if (!shape(x).equals(shape(y))) return null; top = x; break; }
    if (top == null) top = ast.resolveWellKnownType("java.lang.Object"); java.util.Map<String, ITypeBinding> of = new java.util.HashMap<>(), both = new java.util.HashMap<>(); interfaces(a, of); interfaces(b, both); both.keySet().retainAll(of.keySet()); List<ITypeBinding> left = new ArrayList<>(); for (ITypeBinding item : both.values()) if (!top.isSubTypeCompatible(item)) { ITypeBinding own = item; if (both.values().stream().noneMatch(x -> x != own && x.isSubTypeCompatible(own))) left.add(own); }
    return left.isEmpty() ? top : left.size() == 1 && Code.is(top, "java.lang.Object") ? left.get(0) : null;
  }
  private static void interfaces(ITypeBinding t, java.util.Map<String, ITypeBinding> all) { if (t == null) return; if (t.isInterface()) all.put(Code.name(t), t); interfaces(t.getSuperclass(), all); for (ITypeBinding up : t.getInterfaces()) interfaces(up, all); }
  /** Whether the arguments of a call alone say what the type variables of its result are. into: the call itself, when it is the argument of another one: what is known of the object of that one counts too. */
  private boolean isKnown(IMethodBinding m, List<?> given, Expression into) {
    IMethodBinding own = m.getMethodDeclaration(); ITypeBinding[] open = own.getTypeParameters(), found = m.getTypeArguments(); if (open.length == 0) return true; if (found.length != open.length) return false; List<ITypeBinding> asked = Intentions.open(own.getReturnType());
    for (int i = 0; i < open.length; i++) {
      ITypeBinding variable = open[i]; boolean inside = !variable.isEqualTo(own.getReturnType()) && given.size() < 2; if (asked.stream().noneMatch(variable::isEqualTo)) continue; List<ITypeBinding> facts = new ArrayList<>(); ITypeBinding[] wanted = own.getParameterTypes(); boolean sure = true;
      for (int at = 0; at < given.size(); at++) { ITypeBinding type = own.isVarargs() && at >= wanted.length - 1 && !(given.size() == wanted.length && Code.type((Expression) given.get(at)) != null && Code.type((Expression) given.get(at)).getDimensions() == wanted[wanted.length - 1].getDimensions()) ? wanted[wanted.length - 1].getComponentType() : wanted[at]; if (Intentions.open(type).stream().anyMatch(variable::isEqualTo)) sure &= given((Expression) given.get(at), type, variable, found[i], facts, inside); }
      if (into != null) { List<ITypeBinding> more = new ArrayList<>(); facts(own.getReturnType(), parameter(into), variable, more, 0); for (ITypeBinding fact : more) facts.add(ofObject(fact, into)); } ITypeBinding value = found[i]; if (!sure || facts.stream().noneMatch(f -> shape(boxed(f)).equals(shape(value))) && !(facts.isEmpty() && !value.isTypeVariable() && Code.is(value, "java.lang.Object") && variable.getTypeBounds().length == 0)) return false;
    } return true;
  }
  private static ITypeBinding boxed(ITypeBinding t) { return t.isPrimitive() ? BOXED.get().resolveWellKnownType("java.lang." + Code.boxed(t)) : t; }
  // Only a syntax tree gives the binding of a class by its name.
  private static final ThreadLocal<AST> BOXED = new ThreadLocal<>();
  /** What one argument says about a type variable; false when it leaves that to others. inside: the variable is only a part of the result, which then can't have a loose type there. */
  private boolean given(Expression e, ITypeBinding type, ITypeBinding variable, ITypeBinding value, List<ITypeBinding> facts, boolean inside) {
    e = Code.bare(e); BOXED.set(e.getAST()); ITypeBinding own = Code.type(e); if (own == null) return false; IMethodBinding function = Code.single(type.getErasure().getTypeDeclaration());
    if (e instanceof NullLiteral) return true;
    if (e instanceof LambdaExpression l) {
      if (function == null) return false; ITypeBinding[] takes = slots(type, function); boolean typed = l.parameters().isEmpty() || l.parameters().get(0) instanceof SingleVariableDeclaration; for (int i = 0; i < takes.length - 1 && typed && i < l.parameters().size(); i++) if (is(takes[i], variable)) facts.add(((VariableDeclaration) l.parameters().get(i)).resolveBinding().getType());
      ITypeBinding back = takes[takes.length - 1]; if (back == null || Intentions.open(back).stream().noneMatch(variable::isEqualTo)) return true; List<Expression> results = new ArrayList<>(); if (l.getBody() instanceof Expression b) results.add(b); else l.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { if (s.getExpression() != null) results.add(s.getExpression()); return false; } @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; } });
      for (Expression result : results) { if (Code.isNull(result)) continue; if (Code.bare(result) instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty() || !isOwn(result, null, true) || inside && is(back, variable) && isLoose(Code.type(result))) return false; facts(back, Code.type(result), variable, facts, 0); } return true;
    }
    if (e instanceof MethodReference ref) {
      IMethodBinding named = ref.resolveMethodBinding(); if (function == null) return false; ITypeBinding[] takes = slots(type, function); ITypeBinding back = takes[takes.length - 1]; if (named == null) { if (e instanceof CreationReference c && c.getType().isArrayType()) { facts(back, c.getType().resolveBinding(), variable, facts, 0); return true; } return false; }
      if (e instanceof ExpressionMethodReference || e instanceof TypeMethodReference) { Expression on = e instanceof ExpressionMethodReference x ? x.getExpression() : null; ITypeBinding in = on == null ? ((TypeMethodReference) e).getType().resolveBinding() : on instanceof Name q && q.resolveBinding() instanceof ITypeBinding t ? t : null; if (in != null && !Modifier.isStatic(named.getModifiers()) && takes.length > 1 && is(takes[0], variable)) facts.add(in.isRawType() || in.isGenericType() ? value : in); }
      int shift = takes.length - 1 - named.getParameterTypes().length; for (int i = 0; i < named.getParameterTypes().length && !Code.isOverloaded(named.getMethodDeclaration()); i++) if (i + shift >= 0 && i + shift < takes.length - 1 && is(takes[i + shift], variable)) facts.add(named.getParameterTypes()[i]);
      if (inside && is(back, variable) && isLoose(named.getReturnType())) return false; if (back != null) facts(back, named.isConstructor() ? named.getDeclaringClass() : named.getReturnType(), variable, facts, 0); return true;
    }
    if (e instanceof MethodInvocation i && i.typeArguments().isEmpty() && i.resolveMethodBinding() != null && i.resolveMethodBinding().getMethodDeclaration().getTypeParameters().length > 0) { if (!isKnown(i.resolveMethodBinding(), i.arguments(), e)) return false; }
    else if (!isOwn(e, null, false)) return false; if (inside && is(type, variable) && isLoose(own)) return false; facts(type, own, variable, facts, 0); return true;
  }
  private static boolean is(ITypeBinding slot, ITypeBinding variable) { return slot != null && (slot.isEqualTo(variable) || slot.isWildcardType() && slot.getBound() != null && slot.getBound().isEqualTo(variable)); }
  /** What the call around an expression takes for it, as the method was declared. */
  private static ITypeBinding parameter(Expression e) {
    ASTNode call = Code.above(e); ASTNode at = Code.outmost(e); IMethodBinding m = Code.method(call); List<?> all = call instanceof MethodInvocation i ? i.arguments() : call instanceof SuperMethodInvocation i ? i.arguments() : List.of(); int index = all.indexOf(at); if (m == null || index < 0) return null; ITypeBinding[] types = m.getMethodDeclaration().getParameterTypes(); return index < types.length ? types[index] : null;
  }
  /** The T of a Stream<T> as the object has it that the call is made on. */
  private static ITypeBinding ofObject(ITypeBinding fact, Expression argument) {
    if (!fact.isTypeVariable() || fact.getDeclaringClass() == null || !(Code.above(argument) instanceof MethodInvocation call)) return fact; ITypeBinding[] names = fact.getDeclaringClass().getErasure().getTypeDeclaration().getTypeParameters();
    for (int i = 0; i < names.length; i++) if (names[i].isEqualTo(fact)) { ITypeBinding part = argument(Code.type(call.getExpression()), Code.name(fact.getDeclaringClass()), i); if (part != null && part.isCapture()) part = above(part); return part == null || part.isWildcardType() ? fact : part; } return fact;
  }
  /** What a functional interface takes and, last, gives, in the words of the type arguments it is written with. */
  private static ITypeBinding[] slots(ITypeBinding type, IMethodBinding function) {
    ITypeBinding[] names = type.getErasure().getTypeDeclaration().getTypeParameters(), given = type.getTypeArguments(), out = new ITypeBinding[function.getParameterTypes().length + 1];
    for (int i = 0; i < out.length; i++) { ITypeBinding t = i < out.length - 1 ? function.getParameterTypes()[i] : function.getReturnType(); out[i] = t; for (int at = 0; at < names.length && at < given.length; at++) if (names[at].isEqualTo(t)) out[i] = given[at]; } return out;
  }
  /** Collects what the variable of a declared type is when the declared type is an actual one. */
  private static void facts(ITypeBinding declared, ITypeBinding actual, ITypeBinding variable, List<ITypeBinding> facts, int depth) {
    if (declared == null || actual == null || depth > 6 || actual.isNullType()) return; if (declared.isWildcardType()) { facts(declared.getBound(), actual, variable, facts, depth + 1); return; } if (actual.isWildcardType()) actual = actual.getBound(); if (actual == null) return; if (declared.isEqualTo(variable)) { facts.add(actual); return; }
    if (declared.isArray()) { if (actual.isArray()) facts(declared.getComponentType(), actual.getComponentType(), variable, facts, depth + 1); return; } if (!declared.isParameterizedType()) return;
    ITypeBinding[] parts = declared.getTypeArguments(); for (int i = 0; i < parts.length; i++) { ITypeBinding part = argument(actual, Code.name(declared), i); if (part == null) part = argument(declared, Code.name(actual), i) == null ? null : actual.getTypeArguments().length > i ? actual.getTypeArguments()[i] : null; if (part != null) facts(parts[i], part, variable, facts, depth + 1); }
  }
  /** The type argument that a type gives a class or interface above it. */
  static ITypeBinding argument(ITypeBinding t, String of, int at) {
    if (t == null) return null; if (Code.name(t).equals(of) && !t.isTypeVariable() && !t.isCapture()) return t.isParameterizedType() && at < t.getTypeArguments().length ? t.getTypeArguments()[at] : t.isGenericType() && at < t.getTypeParameters().length ? t.getTypeParameters()[at] : null;
    if (t.isTypeVariable() || t.isCapture()) for (ITypeBinding up : t.getTypeBounds()) { ITypeBinding found = argument(up, of, at); if (found != null) return found; } if (t.isCapture()) return t.getWildcard() == null || t.getWildcard().getBound() == null || !t.getWildcard().isUpperbound() ? null : argument(t.getWildcard().getBound(), of, at);
    for (ITypeBinding up : t.getInterfaces()) { ITypeBinding found = argument(up, of, at); if (found != null) return found; } return argument(t.getSuperclass(), of, at);
  }
}
