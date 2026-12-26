import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What the fields of a class hold when it is made: what its initializers and constructors give them. Code of other files has no bindings, there only names count. */
final class ValueBorn {
  private final CompilationUnit unit; private final ValueKnown known; private final Map<IVariableBinding, ValueFact> fields = new HashMap<>(); private final Map<IVariableBinding, ValueFact.There> made = new HashMap<>(); private final Map<AbstractTypeDeclaration, Boolean> busy = new HashMap<>();
  ValueBorn(CompilationUnit unit, ValueKnown known) { this.unit = unit; this.known = known; }

  /** What is known about a field before anything happens to it. isEarly: some constructor could still be at work. owner: the class whose code looks at it. */
  ValueFact field(IVariableBinding v, boolean isEarly, ITypeBinding owner) {
    v = v.getVariableDeclaration(); ValueFact f = fields.get(v); if (f == null) { fields.put(v, ValueFact.of(v.getType())); f = first(v); fields.put(v, f); }
    if (Modifier.isStatic(v.getModifiers()) && !v.isEnumConstant() && v.getConstantValue() == null && !f.isNull() && isLooped(v.getDeclaringClass(), owner)) f = said(v);
    if (isEarly || f.there != ValueFact.There.OPEN || v.getType().isPrimitive() || !Modifier.isFinal(v.getModifiers())) return f; ValueFact.There there = made.get(v); if (there == null) { made.put(v, ValueFact.There.OPEN); there = made(v); made.put(v, there); } return f.there(there);
  }
  /** What is known of the field of an object that nobody knows more of: only what stands at the field. */
  ValueFact any(IVariableBinding v, boolean isEarly, ITypeBinding owner) { return Modifier.isStatic(v.getModifiers()) || v.getConstantValue() != null ? field(v, isEarly, owner) : said(v.getVariableDeclaration()); }
  private VariableDeclarationFragment declaration(IVariableBinding v) { return unit.findDeclaringNode(v) instanceof VariableDeclarationFragment d ? d : ValueSources.field(v); }
  private ValueFact first(IVariableBinding v) {
    if (v.isEnumConstant()) return ValueFact.constant(v.getKey()); if (v.getConstantValue() != null && !Code.isPrimitive(v.getType(), "boolean")) return ValueFact.ofConstant(v.getConstantValue()); if (Code.is(v.getDeclaringClass(), "java.lang.Boolean")) return ValueFact.of(v.getName().equals("TRUE")); if (Code.is(v.getDeclaringClass(), "java.util.Collections")) return ValueFact.SOME.sized(ValueRange.NO).frozen(true);
    ValueFact any = said(v); if (!Modifier.isFinal(v.getModifiers()) || v.getType().isPrimitive() || v.getDeclaringClass() == null || !isSafe(v.getDeclaringClass()) || !(declaration(v) instanceof VariableDeclarationFragment f)) return any;
    Expression e = Code.bare(f.getInitializer()); if (e == null) return any; if (e instanceof NullLiteral) return ValueFact.NOTHING; if (isFull(e) && any.there == ValueFact.There.OPEN) any = any.there(ValueFact.There.YES); return Modifier.isStatic(v.getModifiers()) && (e instanceof ArrayCreation || e instanceof ArrayInitializer) ? any.sized(ValueKnown.length(e)) : any;
  }

  private final Map<ITypeBinding, Boolean> safe = new HashMap<>();
  /** Whether nobody can look at the final fields of an object before they have their values: a class above could call its methods while it is made. A class without a name counts when it stands in a method. */
  private boolean isSafe(ITypeBinding t) {
    ITypeBinding above = t.getSuperclass(); if (!t.isAnonymous()) return safe.computeIfAbsent(t, k -> isSilent(above)); ASTNode up = unit.findDeclaringNode(t); up = up == null ? null : up.getParent(); while (up != null && !(up instanceof BodyDeclaration)) up = up.getParent();
    return up instanceof MethodDeclaration && (above == null || Code.is(above, "java.lang.Object") || above.isFromSource() && isSilent(above));
  }
  /** Whether the constructors of a class, and of those above it, call no method of the object. */
  private boolean isSilent(ITypeBinding t) {
    if (t == null || Code.is(t, "java.lang.Object", "java.lang.Enum", "java.lang.Record")) return true; ITypeBinding own = t.getTypeDeclaration(); if (!own.isFromSource()) return Arrays.stream(own.getDeclaredMethods()).anyMatch(m -> m.isConstructor() && known.isPure(m));
    AbstractTypeDeclaration d = unit.findDeclaringNode(own) instanceof AbstractTypeDeclaration here ? here : ValueSources.type(own); if (d == null) return false; boolean[] calls = { false };
    for (Object o : d.bodyDeclarations()) if (o instanceof MethodDeclaration m && m.isConstructor()) m.accept(new ASTVisitor() {
      @Override public boolean visit(MethodInvocation n) { if (n.getExpression() == null || Code.bare(n.getExpression()) instanceof ThisExpression) for (ITypeBinding up = own; up != null; up = up.getSuperclass()) calls[0] |= Arrays.stream(up.getDeclaredMethods()).anyMatch(k -> !Modifier.isStatic(k.getModifiers()) && k.getName().equals(n.getName().getIdentifier())); return true; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    });
    return !calls[0] && isSilent(own.getSuperclass());
  }

  /** What only the declaration of a field says. */
  private static ValueFact said(IVariableBinding v) {
    ValueFact any = ValueFact.of(v.getType()); ValueFact.There said = ValueKnown.said(v, v.getType()); return said != ValueFact.There.OPEN ? any.there(said) : ValueLibrary.isThere(v) ? any.there(ValueFact.There.YES) : any;
  }
  /** Whether a field gets something with this initializer. Those that hand on what they get don't say it, and neither do "{ a, b }" and "A.class". */
  private boolean isFull(Expression e) {
    e = Code.bare(e); if (e instanceof CastExpression c && !(c.getType() instanceof PrimitiveType)) return isFull(c.getExpression()); if (e instanceof MethodInvocation c) return c.resolveMethodBinding() != null && !c.getName().getIdentifier().equals("requireNonNull") && known.gives(c.resolveMethodBinding()) == ValueFact.There.YES;
    return !(e instanceof ArrayInitializer) && !(e instanceof TypeLiteral) && !(e instanceof ThisExpression) && ValueKnown.isThere(e);
  }

  // ---- code that can run before all fields have got their values: static members, and classes whose constructors call something
  boolean isEarly(ASTNode at) {
    for (ASTNode up = at; up != null; up = up.getParent()) if (up instanceof BodyDeclaration d && !(up instanceof AbstractTypeDeclaration)) {
      if (Modifier.isStatic(d.getModifiers()) || d instanceof Initializer || d instanceof FieldDeclaration || d instanceof MethodDeclaration m && m.isConstructor()) return true;
      if (d.getParent() instanceof AbstractTypeDeclaration t) return busy.computeIfAbsent(t, ValueBorn::isBusy);
    }
    return false;
  }
  private final Map<ITypeBinding, Boolean> looped = new HashMap<>();
  /** Whether the code of a class could run before the class has got its static fields: static code makes an object of it. The body of an enum constant always runs so early. */
  private boolean isLooped(ITypeBinding t, ITypeBinding owner) {
    if (t == null || owner == null) return false; if (owner.isAnonymous() && t.isEnum()) return owner.getSuperclass() != null && owner.getSuperclass().isEqualTo(t); if (!owner.getTypeDeclaration().isEqualTo(t.getTypeDeclaration()) || !(unit.findDeclaringNode(t.getTypeDeclaration()) instanceof AbstractTypeDeclaration d)) return false;
    return looped.computeIfAbsent(t.getTypeDeclaration(), key -> { boolean[] makes = { false }; d.accept(new ASTVisitor() {
      private boolean made(ITypeBinding of, ASTNode n) { if (of == null || !of.getTypeDeclaration().isEqualTo(key)) return true; for (ASTNode up = n; up != d; up = up.getParent()) if (up instanceof AbstractTypeDeclaration x ? x.resolveBinding() != null && Modifier.isStatic(x.resolveBinding().getModifiers()) : up instanceof BodyDeclaration b && Modifier.isStatic(b.getModifiers())) makes[0] = true; return true; }
      @Override public boolean visit(ClassInstanceCreation n) { return n.getAnonymousClassDeclaration() != null || made(Code.type(n), n); } @Override public boolean visit(ArrayCreation n) { return made(Code.type(n) == null ? null : Code.type(n).getElementType(), n); }
    }); return makes[0]; });
  }
  private static boolean isBusy(AbstractTypeDeclaration t) {
    boolean[] calls = { false }; for (Object o : t.bodyDeclarations()) if (o instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null) m.getBody().accept(new ASTVisitor() {
      private boolean found() { calls[0] = true; return false; }
      @Override public boolean visit(MethodInvocation n) { return Code.is(Code.method(n) == null ? null : Code.method(n).getDeclaringClass(), "java.util.Objects") && n.getName().getIdentifier().startsWith("require") || found(); } @Override public boolean visit(SuperMethodInvocation n) { return found(); }
    });
    return calls[0];
  }

  // ---- constructors
  /** What the constructors or initializers of a class give to a field. */
  private ValueFact.There made(IVariableBinding v) {
    VariableDeclarationFragment f = declaration(v); if (f == null || f.getInitializer() != null || !isSafe(v.getDeclaringClass()) || !(f.getParent().getParent() instanceof AbstractTypeDeclaration t)) return ValueFact.There.OPEN; boolean isStatic = Modifier.isStatic(v.getModifiers()), isMade = false, isOpen = false;
    for (Object o : t.bodyDeclarations()) {
      Block body = o instanceof MethodDeclaration m && m.isConstructor() && !isStatic ? m.getBody() : o instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic ? i.getBody() : null; if (body == null) continue; Birth at = new Birth(body); List<Expression> values = at.values(v.getName(), true);
      if (values.stream().anyMatch(ValueBorn::isNull)) return ValueFact.There.MAYBE; isOpen |= !body.statements().isEmpty() && (body.statements().get(0) instanceof ConstructorInvocation || body.statements().get(0) instanceof SuperConstructorInvocation); if (values.isEmpty()) continue; isMade = true; isOpen |= at.isLeaked(values.get(values.size() - 1)) || !values.stream().allMatch(at::isThere);
    }
    return isMade && !isOpen ? ValueFact.There.YES : ValueFact.There.OPEN;
  }
  private static boolean isNull(Expression e) { e = Code.bare(e); return e instanceof NullLiteral || e instanceof CastExpression c && isNull(c.getExpression()) || e instanceof ConditionalExpression c && isNull(c.getThenExpression()) && isNull(c.getElseExpression()); }
  /** "x == null ? other : x": the test before a branch says that it gives something. */
  static boolean isAsked(ConditionalExpression c, boolean isThen) { return Code.bare(c.getExpression()) instanceof InfixExpression i && Code.bare(i.getRightOperand()) instanceof NullLiteral && i.getOperator() == (isThen ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) && Code.same(i.getLeftOperand(), isThen ? c.getThenExpression() : c.getElseExpression()); }
  /** The code of one constructor or initializer, seen by its form alone. */
  private final class Birth {
    private final Block body; private final List<SingleVariableDeclaration> parameters = new ArrayList<>(); private final Set<String> names = new HashSet<>();
    Birth(Block body) { this.body = body; body.getParent().accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration d) names.add(d.getName().getIdentifier()); } }); if (body.getParent() instanceof MethodDeclaration m) for (Object p : m.parameters()) parameters.add((SingleVariableDeclaration) p); }
    /** The name of a parameter or variable of this code. */
    private String local(Expression e) { return Code.bare(e) instanceof SimpleName n && names.contains(n.getIdentifier()) ? n.getIdentifier() : null; }
    private String field(Expression e) { e = Code.bare(e); return e instanceof SimpleName n && !names.contains(n.getIdentifier()) ? n.getIdentifier() : e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression ? f.getName().getIdentifier() : null; }
    /** Everything that a name gets here. */
    List<Expression> values(String name, boolean isField) { List<Expression> all = new ArrayList<>(); body.accept(new ASTVisitor() { @Override public boolean visit(Assignment a) { if (name.equals(isField ? field(a.getLeftHandSide()) : local(a.getLeftHandSide()))) all.add(a.getRightHandSide()); return true; } @Override public boolean visit(VariableDeclarationFragment d) { if (!isField && d.getInitializer() != null && name.equals(d.getName().getIdentifier())) all.add(d.getInitializer()); return true; } }); return all; }
    /** Whether others can see the object before a field has its value: a method of the class ran, or it gave itself away. */
    boolean isLeaked(Expression value) {
      boolean isInner = body.getParent().getParent() instanceof TypeDeclaration t && !t.isInterface() && t.getParent() instanceof TypeDeclaration out && !out.isInterface() && !Modifier.isStatic(t.getModifiers()); int end = Code.end(value); boolean[] found = { false };
      body.accept(new ASTVisitor() {
        @Override public boolean preVisit2(ASTNode n) { return !found[0] && n.getStartPosition() < end; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(ExpressionMethodReference n) { return false; }
        @Override public boolean visit(MethodInvocation n) { found[0] |= n.getExpression() == null; return true; }
        @Override public boolean visit(ThisExpression n) { ASTNode up = Code.above(n); if (n.getQualifier() == null && !(up instanceof FieldAccess) && !(up instanceof MethodInvocation c && Code.bare(c.getExpression()) == n)) found[0] |= isInner || up instanceof Assignment a && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding v && v.isField() && Modifier.isStatic(v.getModifiers()); return false; }
        @Override public boolean visit(ClassInstanceCreation n) { found[0] |= isInner && n.getExpression() == null && Code.type(n) instanceof ITypeBinding made && made.isMember() && !Modifier.isStatic(made.getModifiers()) && ((AbstractTypeDeclaration) body.getParent().getParent()).resolveBinding() instanceof ITypeBinding own && own.isEqualTo(made.getDeclaringClass().getTypeDeclaration()); return true; }
      });
      return found[0];
    }
    /** Whether an expression surely gives something. */
    boolean isThere(Expression e) {
      e = Code.bare(e); if (ValueKnown.isThere(e)) return true; if (e instanceof ConditionalExpression c) return (ValueBorn.isAsked(c, true) || isThere(c.getThenExpression())) && (ValueBorn.isAsked(c, false) || isThere(c.getElseExpression()));
      if (e instanceof MethodInvocation c) return c.resolveMethodBinding() != null ? known.source(c.resolveMethodBinding()).gives == ValueFact.There.OPEN && known.gives(c.resolveMethodBinding()) == ValueFact.There.YES : c.getExpression() instanceof SimpleName q && !names.contains(q.getIdentifier()) && Character.isUpperCase(q.getIdentifier().charAt(0)) && ValueLibrary.gives(q.getIdentifier(), c.getName().getIdentifier(), c.arguments().size()) == ValueFact.There.YES;
      String name = local(e); if (name == null) return false; List<Expression> values = values(name, false);
      for (int i = 0; i < parameters.size(); i++) if (parameters.get(i).getName().getIdentifier().equals(name)) return isAsked(e, name, values) || values.isEmpty() && (parameters.get(i).getType().isPrimitiveType() || ValueKnown.said(parameters.get(i)) == ValueFact.There.YES || known.source((MethodDeclaration) body.getParent()).first.contains(i));
      return !values.isEmpty() && values.stream().allMatch(x -> !uses(x, name) && isThere(x));
    }
    private static boolean uses(Expression e, String name) { boolean[] found = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= n.getIdentifier().equals(name); return false; } }); return found[0]; }
    /** Whether the code stops before a place when a parameter is null, or gives it another value. */
    private boolean isAsked(Expression at, String name, List<Expression> values) {
      if (values.size() > 1) return false; for (Object o : body.statements()) { if (Code.end((Statement) o) >= at.getStartPosition()) return false; if (o instanceof IfStatement i && Code.bare(i.getExpression()) instanceof InfixExpression x && x.getOperator() == InfixExpression.Operator.EQUALS && Code.bare(x.getRightOperand()) instanceof NullLiteral && name.equals(local(x.getLeftOperand())) && Code.only(i.getThenStatement()) instanceof Statement then && (values.isEmpty() ? then instanceof ThrowStatement : Code.outmost(values.get(0)).getParent().getParent() == then && isThere(values.get(0)))) return true; } return false;
    }
  }
}
