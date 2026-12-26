import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import org.eclipse.jdt.core.dom.*;

/** What a method, a parameter or a field says about its values: by an annotation, by the library, or by the code of a method that no other class can replace. */
final class ValueKnown {
  /** What a method does when one parameter is of a kind. fails: it doesn't come back. isAlone: no other parameter is asked before. */
  record Rule(int parameter, Test when, Result then, boolean isAlone) { Rule(int parameter, Test when, Result then) { this(parameter, when, then, true); } }
  enum Test { NULL, THERE, TRUE, FALSE }
  enum Result { FAILS, NULL, THERE, TRUE, FALSE, SAME }
  /** What the code of a method says. */
  static final class Source { ValueFact.There gives = ValueFact.There.OPEN; boolean fails, isPure, isMade; final Set<Integer> wants = new HashSet<>(), first = new HashSet<>(); final List<Rule> rules = new ArrayList<>(); /** What it gives where no rule fits. */ Boolean rest; String field; int asks = -1; /** The parameter that is all that it gives, SELF for the object itself. */ int same = -1; }
  static final int SELF = -2;
  private static final Source NONE = new Source();
  private final CompilationUnit unit; private final Map<String, Source> known = new HashMap<>();
  final ValueBorn born;
  ValueKnown(CompilationUnit unit) { this.unit = unit; born = new ValueBorn(unit, this); arrays = new ValueArrays(unit); }
  final ValueArrays arrays;
  /** Whether a call gives a collection or an array without any null in it: "List.of(a, b)", "Arrays.asList("a", "b")". */
  static boolean isFull(Expression e) {
    if (!(Code.bare(e) instanceof MethodInvocation c) || !(Code.method(c) instanceof IMethodBinding m)) return false; String own = Code.name(m.getDeclaringClass()); if (own.matches("java.util.(List|Set)") && m.getName().matches("of|copyOf") || own.equals("java.lang.String") && m.getName().equals("split")) return true;
    return (own.equals("java.util.Arrays") && m.getName().equals("asList") || own.equals("java.util.Collections") && m.getName().startsWith("singleton")) && c.arguments().stream().allMatch(a -> isThere(Code.bare((Expression) a)));
  }

  // ---- annotations
  static final Set<String> MAYBE = Set.of("Nullable", "CheckForNull", "NullableDecl", "PossiblyNull"), NEVER = Set.of("NotNull", "Nonnull", "NonNull", "NonNullDecl");
  private static ValueFact.There said(IAnnotationBinding[] all) { for (IAnnotationBinding a : all) { if (MAYBE.contains(a.getName())) return ValueFact.There.MAYBE; if (NEVER.contains(a.getName())) return ValueFact.There.YES; } return ValueFact.There.OPEN; }
  static ValueFact.There said(ITypeBinding type) { return said(type.getTypeAnnotations()); }
  static ValueFact.There said(IBinding b, ITypeBinding type) { ValueFact.There own = said(b.getAnnotations()); return own != ValueFact.There.OPEN || type == null ? own : said(type); }
  static ValueFact.There said(SingleVariableDeclaration p) { for (Object o : p.modifiers()) if (o instanceof Annotation a) { String name = Common.last(a.getTypeName()); if (MAYBE.contains(name)) return ValueFact.There.MAYBE; if (NEVER.contains(name)) return ValueFact.There.YES; } return ValueFact.There.OPEN; }
  static ValueFact.There saidOf(IMethodBinding m, int i) { m = m.getMethodDeclaration(); ITypeBinding[] all = m.getParameterTypes(); if (all.length == 0) return ValueFact.There.OPEN; i = Math.min(i, all.length - 1); ValueFact.There own = said(m.getParameterAnnotations(i)); return own != ValueFact.There.OPEN ? own : said(all[i].getTypeAnnotations()); }

  // ---- methods
  /** What the type of an object says about results of a type that it leaves open: "List<@Nullable String>". */
  private static ValueFact.There said(IMethodBinding m) { ITypeBinding in = m.getDeclaringClass(), gives = m.getMethodDeclaration().getReturnType(); if (in == null || !in.isParameterizedType() || !gives.isTypeVariable()) return ValueFact.There.OPEN; ITypeBinding[] names = in.getTypeDeclaration().getTypeParameters(); for (int i = 0; i < names.length && i < in.getTypeArguments().length; i++) if (names[i].isEqualTo(gives)) return said(in.getTypeArguments()[i]); return ValueFact.There.OPEN; }
  /** What a method promises for its result: what it says, or else what the ones say that it overrides. Whose method nobody can override shows by its code what it gives. */
  static ValueFact.There promised(IMethodBinding m) { ValueFact.There own = said(m, m.getReturnType()); ITypeBinding in = m.getDeclaringClass(); return own != ValueFact.There.OPEN || in == null || Modifier.isFinal(m.getModifiers()) || Modifier.isFinal(in.getModifiers()) && !in.isAnonymous() ? own : above(m); }
  private static ValueFact.There above(IMethodBinding m) {
    for (IMethodBinding o : ValueMarkChecks.above(m)) { ValueFact.There said = said(o.getMethodDeclaration(), o.getMethodDeclaration().getReturnType()); if (said == ValueFact.There.OPEN) said = !o.getDeclaringClass().isFromSource() && ValueLibrary.promises(o) ? ValueFact.There.YES : above(o); if (said != ValueFact.There.OPEN) return said; }
    return ValueFact.There.OPEN;
  }
  /** The method above that says that a parameter can be null; that it cannot be null has to be said again. */
  static IMethodBinding loose(IMethodBinding m, int i) { for (IMethodBinding o : ValueMarkChecks.above(m)) { ValueFact.There said = saidOf(o, i); if (said != ValueFact.There.OPEN) return said == ValueFact.There.MAYBE ? o : null; if (loose(o, i) instanceof IMethodBinding found) return found; } return null; }
  ValueFact.There gives(IMethodBinding m) {
    if (m.isConstructor()) return ValueFact.There.YES; ValueFact.There own = promised(m.getMethodDeclaration()); if (own == ValueFact.There.OPEN) own = said(m.getReturnType()); if (own == ValueFact.There.OPEN) own = said(m); if (own != ValueFact.There.OPEN) return own; if (m.getDeclaringClass() != null && m.getDeclaringClass().isEnum() && (m.getName().equals("values") || m.getName().equals("valueOf"))) return ValueFact.There.YES;
    own = ValueLibrary.gives(m); return own != ValueFact.There.OPEN ? own : source(m).gives;
  }
  /** Whether the code of a method fails for null, also when another class can give it other code. */
  boolean needs(IMethodBinding m, int i) { ITypeBinding in = m.getDeclaringClass(); while (in != null && !in.isLocal() && !in.isAnonymous()) in = in.getDeclaringClass(); return code(m).wants.contains(i) && (in == null || !(Code.around(unit.findDeclaringNode(in), Block.class) instanceof Block)); }
  boolean isPure(IMethodBinding m) { if (ValueContracts.isSaid(m)) return ValueContracts.isPure(m); return ValueLibrary.isPure(m) || isPlain(m) && (m.isDefaultConstructor() ? isBare(m.getDeclaringClass().getSuperclass()) : source(m).isPure) || m.getDeclaringClass() != null && (m.getDeclaringClass().isRecord() && m.getParameterTypes().length == 0 && unit.findDeclaringNode(m.getMethodDeclaration()) == null || m.getDeclaringClass().isEnum() && Set.of("values", "valueOf", "ordinal", "name").contains(m.getName())); }
  /** Whether a call changes nothing, though it may give a new object each time. */
  boolean isCalm(IMethodBinding m) { return isPure(m) || !m.isConstructor() && source(m).isMade; }
  /** Whether nothing else happens when a class is made without arguments. */
  private boolean isBare(ITypeBinding t) { if (t == null || Code.is(t, "java.lang.Object", "java.lang.Record", "java.lang.Enum")) return true; for (IMethodBinding m : t.getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == 0) return isPure(m); return false; }
  /** A constructor also runs what its class gives to its fields. */
  private boolean isPlain(IMethodBinding m) {
    if (!m.isConstructor()) return true; ASTNode n = m.getDeclaringClass().isAnonymous() ? null : unit.findDeclaringNode(m.getDeclaringClass().getTypeDeclaration()); if (!(n instanceof AbstractTypeDeclaration t)) return n == null; Boolean is = plain.get(t); if (is == null) { plain.put(t, false); plain.put(t, is = isPlain(t)); } return is;
  }
  private final Map<ASTNode, Boolean> plain = new HashMap<>();
  private boolean isPlain(AbstractTypeDeclaration t) {
    for (Object o : t.bodyDeclarations()) { if (o instanceof Initializer i && !Modifier.isStatic(i.getModifiers())) return false; if (o instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) for (Object g : f.fragments()) if (!isClean(((VariableDeclaration) g).getInitializer())) return false; } return true;
  }
  private boolean isClean(Expression e) { if (e == null) return true; boolean[] clean = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(ThisExpression n) { return clean[0] = false; } @Override public boolean visit(MethodInvocation n) { if (n.resolveMethodBinding() == null || !isPure(n.resolveMethodBinding())) clean[0] = false; return true; } @Override public boolean visit(ClassInstanceCreation n) { if (n.resolveConstructorBinding() == null || !isPure(n.resolveConstructorBinding())) clean[0] = false; return true; } @Override public boolean visit(LambdaExpression n) { return false; } }); return clean[0]; }
  boolean wants(IMethodBinding m, int i) { ValueFact.There own = saidOf(m, i); return own == ValueFact.There.YES || own == ValueFact.There.OPEN && (ValueLibrary.wants(m, i) || code(m).wants.contains(i)); }
  private static final List<Rule> NEEDS = List.of(new Rule(0, Test.NULL, Result.FAILS)), IS_NULL = List.of(new Rule(0, Test.NULL, Result.TRUE), new Rule(0, Test.THERE, Result.FALSE)), IS_THERE = List.of(new Rule(0, Test.NULL, Result.FALSE), new Rule(0, Test.THERE, Result.TRUE)), REFUSES = List.of(new Rule(0, Test.NULL, Result.FALSE));
  List<Rule> rules(IMethodBinding m) { if (m.getParameterTypes().length == 1 && (m.getName().equals("equals") && !m.getParameterTypes()[0].isPrimitive() || m.getName().equals("equalsIgnoreCase") && Code.is(m.getDeclaringClass(), "java.lang.String") || m.getName().equals("isInstance") && Code.is(m.getDeclaringClass(), "java.lang.Class"))) return REFUSES; List<Rule> told = ValueContracts.rules(m); return !told.isEmpty() ? told : !Code.is(m.getDeclaringClass(), "java.util.Objects") ? source(m).rules : switch (m.getName()) { case "requireNonNull" -> NEEDS; case "isNull" -> IS_NULL; case "nonNull" -> IS_THERE; default -> List.of(); }; }
  static boolean isFinal(IMethodBinding m) { return m.isConstructor() || Modifier.isStatic(m.getModifiers()) || Modifier.isPrivate(m.getModifiers()) || Modifier.isFinal(m.getModifiers()) || m.getDeclaringClass() != null && (Modifier.isFinal(m.getDeclaringClass().getModifiers()) || m.getDeclaringClass().isAnonymous() || m.getDeclaringClass().isRecord()); }

  /** "private boolean isOpen() { return state == OPEN; }": the expression that a call of such a method stands for. */
  Expression simple(IMethodBinding m) {
    if (Modifier.isStatic(m.getModifiers()) || m.isConstructor() || m.getParameterTypes().length > 0 || !isFinal(m.getMethodDeclaration()) || !(unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration d) || d.getBody() == null || !(Code.only(d.getBody()) instanceof ReturnStatement x) || x.getExpression() == null || Code.bare(x.getExpression()) instanceof NullLiteral || x.getExpression().resolveConstantExpressionValue() != null) return null; boolean[] simple = { true };
    x.getExpression().accept(new ASTVisitor() { private boolean not() { return simple[0] = false; } @Override public boolean visit(MethodInvocation n) { return not(); } @Override public boolean visit(SuperMethodInvocation n) { return not(); } @Override public boolean visit(ClassInstanceCreation n) { return not(); } @Override public boolean visit(LambdaExpression n) { return not(); } }); return simple[0] && Code.isEffectFree(x.getExpression()) ? x.getExpression() : null;
  }
  /** The methods that give the parts of a record, in their order. None when its code is out of reach. */
  List<IMethodBinding> parts(ITypeBinding record) {
    if (record == null || !record.isRecord()) return List.of(); ASTNode d = unit.findDeclaringNode(record.getTypeDeclaration()); if (d == null) d = ValueSources.type(record); if (!(d instanceof RecordDeclaration own)) return List.of(); List<IMethodBinding> out = new ArrayList<>();
    for (Object o : own.recordComponents()) for (IMethodBinding m : record.getDeclaredMethods()) if (m.getParameterTypes().length == 0 && m.getName().equals(((VariableDeclaration) o).getName().getIdentifier())) out.add(m); return out.size() == own.recordComponents().size() ? out : List.of();
  }
  /** The field behind a method of a record that nobody wrote, or that only gives the field: both are one value. */
  IVariableBinding component(IMethodBinding m) {
    ITypeBinding in = m.getDeclaringClass(); if (in == null || !in.isRecord() || m.getParameterTypes().length > 0 || (unit.findDeclaringNode(m.getMethodDeclaration()) != null || ValueSources.method(m) != null) && !m.getName().equals(source(m).field)) return null;
    for (IVariableBinding v : in.getTypeDeclaration().getDeclaredFields()) if (!Modifier.isStatic(v.getModifiers()) && v.getName().equals(m.getName()) && v.getType().isEqualTo(m.getReturnType())) return v; return null;
  }
  /** "int size() { return size; }" */
  boolean isGetter(IMethodBinding m) { return code(m).field != null; }
  /** "getName()" or "isOld()" that only gives a field. Nobody expects more of it, also where another class could give it other code. */
  boolean isProperty(IMethodBinding m) { return !Modifier.isStatic(m.getModifiers()) && m.getParameterTypes().length == 0 && m.getName().matches(Code.isPrimitive(m.getReturnType(), "boolean") ? "(is|get)[^a-z].*" : "get[^a-z].*") && isGetter(m); }
  /** What the code of a method says, when it is in reach and the only one that can run. */
  Source source(IMethodBinding m) { return isFinal(m.getMethodDeclaration()) ? code(m) : NONE; }
  private Source code(IMethodBinding m) {
    m = m.getMethodDeclaration(); String key = m.getKey(); Source found = known.get(key); if (found != null) return found; known.put(key, NONE); MethodDeclaration own = unit.findDeclaringNode(m) instanceof MethodDeclaration d ? d : ValueSources.method(m); if (own != null) known.put(key, source(own)); return known.get(key);
  }
  /** The same for code of other files, which is kept as long as they are. */
  private static final Map<MethodDeclaration, Source> READ = Collections.synchronizedMap(new WeakHashMap<>());
  Source source(MethodDeclaration m) {
    if (m.getBody() == null) return NONE; boolean isOwn = m.getRoot() == unit; Map<MethodDeclaration, Source> all = isOwn ? own : READ; Source found = all.get(m); if (found != null) return found; all.put(m, NONE); found = new Reader(m, isOwn).read(); all.put(m, found); return found;
  }
  private final Map<MethodDeclaration, Source> own = new HashMap<>();

  /** Reads the code of one method from its beginning, as far as its parameters alone decide. Code of another file has no bindings: there only names count. */
  private final class Reader {
    private final MethodDeclaration m; private final boolean isBound; private final List<String> names = new ArrayList<>(); private final Source out = new Source(); private final List<Statement> code; private final Set<String> changed = new HashSet<>(), locals = new HashSet<>();
    Reader(MethodDeclaration m, boolean isBound) {
      this.m = m; this.isBound = isBound; for (Object p : m.parameters()) names.add(((SingleVariableDeclaration) p).getName().getIdentifier()); locals.addAll(names); code = new ArrayList<>(); for (Object s : m.getBody().statements()) code.add((Statement) s);
      m.getBody().accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v) locals.add(v.getName().getIdentifier()); } @Override public boolean visit(SimpleName n) { if (names.contains(n.getIdentifier()) && Code.isWritten(n)) changed.add(n.getIdentifier()); return false; } });
    }
    /** What a call stands for, as far as that is known. */
    private final class Called {
      final IMethodBinding m; Source s = NONE; String owner, name; int count;
      Called(ASTNode n) {
        m = isBound ? Code.method(n) : null; if (m != null || isBound) return; if (!(n instanceof MethodInvocation c)) return; name = c.getName().getIdentifier(); count = c.arguments().size(); String from = c.getExpression() instanceof SimpleName q ? q.getIdentifier() : null; if (c.getExpression() != null && from == null && !(c.getExpression() instanceof ThisExpression)) return;
        for (ASTNode up = Reader.this.m.getParent(); up instanceof AbstractTypeDeclaration t; up = up.getParent()) { if (from != null && !t.getName().getIdentifier().equals(from)) continue; MethodDeclaration one = null; int n2 = 0; for (Object o : t.bodyDeclarations()) if (o instanceof MethodDeclaration d && d.getName().getIdentifier().equals(name) && d.parameters().size() == c.arguments().size()) { one = d; n2++; } if (n2 == 1) { int how = one.getModifiers() | t.getModifiers() & Modifier.FINAL; if (Modifier.isStatic(how) || Modifier.isPrivate(how) || Modifier.isFinal(how)) s = source(one); return; } if (n2 > 1) return; }
        if (from != null && !locals.contains(from) && Character.isUpperCase(from.charAt(0))) owner = from;
      }
      ValueFact.There gives() { return m != null ? ValueKnown.this.gives(m) : owner != null ? ValueLibrary.gives(owner, name, count) : s.gives; }
      boolean isPure() { return m != null ? ValueKnown.this.isPure(m) : owner != null ? ValueLibrary.isPure(owner, name, count) : s.isPure; }
      int same() { return m != null ? ValueLibrary.isSelf(m) ? SELF : Code.is(m.getDeclaringClass(), "java.util.Objects") && m.getName().equals("requireNonNull") ? 0 : source(m).same : owner != null ? owner.equals("Objects") && name.equals("requireNonNull") ? 0 : -1 : s.same; }
      boolean fails() { return m != null ? ValueKnown.this.fails(m) : s.fails; }
      int asks() { return m != null ? ValueNulls.asks(m, ValueKnown.this) : owner != null ? ValueNulls.asks(owner, name, count) : s.asks; }
      List<Rule> rules() { return m != null ? ValueKnown.this.rules(m) : "Objects".equals(owner) && name.equals("requireNonNull") ? NEEDS : s.rules; }
    }
    private boolean isParameter(Expression e) { return Code.bare(e) instanceof SimpleName n && names.contains(n.getIdentifier()); }
    private boolean gives(PrimitiveType.Code type) { return m.getReturnType2() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == type; }
    private final boolean isValue() { return m.getReturnType2() != null && !(m.getReturnType2() instanceof PrimitiveType) && !m.isConstructor(); }

    Source read() {
      List<Expression> given = new ArrayList<>(); m.getBody().accept(new ASTVisitor() {
        @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null) given.add(n.getExpression()); return true; }
        @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      });
      if (code.size() == 1) out.asks = asks(code.get(0)); if (isValue()) out.gives = new ValueReturns(locals, marked(), this::called).of(m.getBody()); if (!m.isConstructor() && !given.isEmpty()) { out.same = same(given.get(0)); for (Expression e : given) if (same(e) != out.same) out.same = -1; }
      out.fails = given.isEmpty() && !m.isConstructor() && isEndless(code); wanted(code); rules(code, new ArrayList<>()); if (out.gives == ValueFact.There.MAYBE && out.rules.stream().anyMatch(rule -> rule.then == Result.NULL)) out.gives = ValueFact.There.OPEN; out.isPure = isPure(false); if (out.asks < 0 && !given.isEmpty()) { int i = instead(); if (i >= 0 && isPure(true)) out.asks = i; } if (code.size() == 1 && code.get(0) instanceof ReturnStatement one && m.parameters().isEmpty()) { Expression e = Code.bare(one.getExpression()); SimpleName n = e instanceof SimpleName s ? s : e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression ? f.getName() : null; if (n != null && !locals.contains(n.getIdentifier())) out.field = n.getIdentifier(); } return out;
    }
    /** The parameter that a method with one statement only asks whether it is there: -1 when it does something else. */
    private int asks(Statement s) {
      if (s instanceof AssertStatement a) { Case c = question(a.getExpression()); return c == null || c.when != Test.THERE ? -1 : c.parameter; } if (!(Code.bare(s instanceof ExpressionStatement x ? x.getExpression() : s instanceof ReturnStatement x ? x.getExpression() : null) instanceof MethodInvocation c)) return -1;
      int at = new Called(c).asks(); return at < 0 || at >= c.arguments().size() ? -1 : at((Expression) c.arguments().get(at));
    }
    /** The parameter that a method gives back when it is there, while it has something else for null: "return a == null ? "" : a". */
    private int instead() {
      int from = 0; while (from < code.size() - 1 && code.get(from) instanceof VariableDeclarationStatement) from++; List<Statement> rest = code.subList(from, code.size()); Expression test; List<?> yes, no; if (rest.size() == 1 && rest.get(0) instanceof Block b) rest = Code.list(b);
      if (rest.size() == 1 && rest.get(0) instanceof ReturnStatement r && Code.bare(r.getExpression()) instanceof ConditionalExpression c) { test = c.getExpression(); yes = List.of(c.getThenExpression()); no = List.of(c.getElseExpression()); }
      else if (rest.size() == (rest.get(0) instanceof IfStatement i && i.getElseStatement() == null ? 2 : 1) && rest.get(0) instanceof IfStatement i) { test = i.getExpression(); yes = Code.list(i.getThenStatement()); no = i.getElseStatement() == null ? rest.subList(1, 2) : Code.list(i.getElseStatement()); } else return -1;
      boolean isTurned = false; test = Code.bare(test); while (test instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { isTurned = !isTurned; test = Code.bare(p.getOperand()); }
      if (!(test instanceof InfixExpression q) || q.hasExtendedOperands() || m.modifiers().stream().anyMatch(o -> o instanceof Annotation a && ValueMarks.name(a).equals("Contract"))) return -1; boolean isSame = q.getOperator() == InfixExpression.Operator.EQUALS; if (!isSame && q.getOperator() != InfixExpression.Operator.NOT_EQUALS) return -1;
      Expression asked = Code.bare(q.getRightOperand()) instanceof NullLiteral ? q.getLeftOperand() : !isSame && Code.bare(q.getLeftOperand()) instanceof NullLiteral ? q.getRightOperand() : null; if (asked == null || !isParameter(asked)) return -1; int i = names.indexOf(((SimpleName) Code.bare(asked)).getIdentifier()); boolean isFirst = isSame != isTurned; List<?> without = isFirst ? yes : no;
      if (value(isFirst ? no : yes) instanceof Expression e && isParameter(e) && names.indexOf(((SimpleName) Code.bare(e)).getIdentifier()) == i) { Expression own = value(without); if (own != null) return isFirst && (!out.isPure || own instanceof NullLiteral || own instanceof ThisExpression || own instanceof ClassInstanceCreation || own instanceof ArrayCreation || isParameter(own)) ? -1 : i; return !without.isEmpty() && without.stream().allMatch(s -> s instanceof ExpressionStatement || s instanceof ReturnStatement) ? i : -1; } return -1;
    }
    /** The value that a branch gives when it does nothing else, without its casts. */
    private static Expression value(List<?> branch) { Object one = branch.size() == 1 ? branch.get(0) : null; Expression e = one instanceof ReturnStatement r ? r.getExpression() : one instanceof Expression x ? x : null; while (e != null && Code.bare(e) instanceof CastExpression c) e = c.getExpression(); return e == null ? null : Code.bare(e); }
    /** The parameters that somebody wrote down as never null, and lists of any length. */
    private Set<String> marked() { Set<String> all = new HashSet<>(); for (Object o : m.parameters()) if (o instanceof SingleVariableDeclaration p && !changed.contains(p.getName().getIdentifier()) && (p.isVarargs() || said(p) == ValueFact.There.YES)) all.add(p.getName().getIdentifier()); return all; }
    private ValueFact.There called(MethodInvocation c) {
      if (c.getName().getIdentifier().equals(m.getName().getIdentifier()) && c.arguments().size() == m.parameters().size() && (c.resolveMethodBinding() == null || unit.findDeclaringNode(c.resolveMethodBinding().getMethodDeclaration()) == m)) return null;
      IMethodBinding to = c.resolveMethodBinding(); if (to != null && to.getReturnType().isPrimitive()) return c.arguments().isEmpty() && to.getName().matches("size|length|isEmpty|hashCode") ? ValueFact.There.YES : ValueFact.There.OPEN; return c.arguments().isEmpty() && c.getName().getIdentifier().equals("getClass") || to != null && to.getDeclaringClass().isEnum() && to.getName().equals("valueOf") ? ValueFact.There.OPEN : new Called(c).gives();
    }
    /** The parameter that an expression only hands on, also through other methods: SELF for the object itself, -1 for anything else. */
    private int same(Expression e) {
      e = Code.bare(e); if (e instanceof CastExpression c && !(c.getType() instanceof PrimitiveType)) return same(c.getExpression()); if (e instanceof ThisExpression t && t.getQualifier() == null) return SELF;
      if (e instanceof MethodInvocation c) { int i = new Called(c).same(); return i == SELF ? c.getExpression() == null ? SELF : same(c.getExpression()) : i >= 0 && i < c.arguments().size() ? same((Expression) c.arguments().get(i)) : -1; } int i = at(e); return i >= 0 && ((SingleVariableDeclaration) m.parameters().get(i)).isVarargs() ? -1 : i;
    }
    private boolean isEndless(List<Statement> all) {
      for (Statement s : all) { if (s instanceof ThrowStatement) return true; if (s instanceof ExpressionStatement x && Code.bare(x.getExpression()) instanceof MethodInvocation c && new Called(c).fails()) return true; if (s instanceof Block b && isEndless(Code.list(b))) return true; if (s instanceof IfStatement i && i.getElseStatement() != null && isEndless(List.of(i.getThenStatement())) && isEndless(List.of(i.getElseStatement()))) return true; if (!(s instanceof ExpressionStatement || s instanceof VariableDeclarationStatement || s instanceof IfStatement) || isLeft(s)) return false; } return false;
    }
    /** Whether a "return" stands in there. */
    private static boolean isLeft(Statement s) { boolean[] left = { false }; s.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement n) { left[0] = true; return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } }); return left[0]; }

    // ---- parameters that are used as if they were always there
    /** Behind a branch nothing is sure any more. gone: parameters that were given away, or got another value. */
    private boolean isDone; private final Set<String> gone = new HashSet<>();
    private static final Set<String> FOR_NULL = Set.of("NullPointerException", "RuntimeException", "Exception", "Throwable");
    private void wanted(List<?> all) { for (Object s : all) wanted((Statement) s); }
    private void wanted(Statement s) {
      if (isDone || s == null) return;
      switch (s) {
        case ExpressionStatement x -> deep(x.getExpression());
        case VariableDeclarationStatement d -> { for (Object f : d.fragments()) deep(((VariableDeclarationFragment) f).getInitializer()); }
        case AssertStatement x -> { deep(x.getExpression()); deep(x.getMessage()); }
        case Block x -> wanted(x.statements());
        case SynchronizedStatement x -> { use(x.getExpression()); wanted(x.getBody()); }
        case DoStatement x -> { wanted(x.getBody()); test(x.getExpression()); }
        case ConstructorInvocation x -> give(x.arguments());
        case SuperConstructorInvocation x -> give(x.arguments());
        case EmptyStatement x -> { }
        case TypeDeclarationStatement x -> { }
        default -> {
          switch (s) {
            case ReturnStatement x -> deep(x.getExpression());
            case ThrowStatement x -> deep(x.getExpression());
            case IfStatement x -> test(x.getExpression());
            case WhileStatement x -> { test(x.getExpression()); if (Common.isAlways(x.getExpression())) wanted(x.getBody()); }
            case ForStatement x -> { for (Object o : x.initializers()) if (o instanceof VariableDeclarationExpression v) for (Object f : v.fragments()) deep(((VariableDeclarationFragment) f).getInitializer()); else deep((Expression) o); test(x.getExpression()); if (x.getExpression() == null || Common.isAlways(x.getExpression())) wanted(x.getBody()); }
            case EnhancedForStatement x -> use(x.getExpression());
            case SwitchStatement x -> { if (isPrimitive(x.getExpression())) deep(x.getExpression()); else use(x.getExpression()); }
            case TryStatement x -> { for (Object o : x.resources()) if (o instanceof VariableDeclarationExpression v) for (Object f : v.fragments()) deep(((VariableDeclarationFragment) f).getInitializer()); if (x.catchClauses().stream().noneMatch(c -> takesNull(((CatchClause) c).getException().getType()))) wanted(x.getBody()); }
            default -> { }
          }
          isDone = true;
        }
      }
    }
    private static boolean takesNull(Type t) { return t instanceof UnionType u ? u.types().stream().anyMatch(o -> takesNull((Type) o)) : FOR_NULL.contains(t.toString()); }
    private boolean isPrimitive(Expression e) { return isParameter(e) && isPlain((SingleVariableDeclaration) m.parameters().get(names.indexOf(((SimpleName) Code.bare(e)).getIdentifier()))); }
    private static boolean isPlain(SingleVariableDeclaration p) { return p.getType() instanceof PrimitiveType && !p.isVarargs() && p.extraDimensions().isEmpty(); }
    /** Something of the object is used here. isStirred: a call before it could have changed or stopped everything. */
    private boolean isStirred;
    private void use(Expression e) { deep(e); if (!isDone && isParameter(e) && !isPrimitive(e) && !gone.contains(((SimpleName) Code.bare(e)).getIdentifier())) { int i = names.indexOf(((SimpleName) Code.bare(e)).getIdentifier()); out.wants.add(i); if (!isStirred) out.first.add(i); } }
    private void test(Expression e) { if (isParameter(e)) use(e); else deep(e); }
    /** The arguments of a call: nobody looks what the method does with them, and what the others do with the same parameter tells nothing either. */
    private void give(List<?> arguments) { for (Object a : arguments) if (isParameter((Expression) a)) gone.add(((SimpleName) Code.bare((Expression) a)).getIdentifier()); for (Object a : arguments) deep((Expression) a); }
    private void deep(Expression e) {
      e = Code.bare(e); if (e == null || isDone) return;
      switch (e) {
        case MethodInvocation c -> { if (c.getExpression() != null) use(c.getExpression()); give(c.arguments()); Called on = new Called(c); isStirred |= !on.isPure() || on.m == null || !Code.name(on.m.getDeclaringClass()).startsWith("java."); }
        case SuperMethodInvocation c -> give(c.arguments());
        case ClassInstanceCreation c -> { give(c.arguments()); if (c.getAnonymousClassDeclaration() != null) for (Object o : c.getAnonymousClassDeclaration().bodyDeclarations()) if (o instanceof Initializer i) { wanted(i.getBody()); isDone = false; } else if (o instanceof FieldDeclaration d) for (Object f : d.fragments()) deep(((VariableDeclarationFragment) f).getInitializer()); }
        case FieldAccess f -> use(f.getExpression());
        case QualifiedName q -> use(q.getQualifier());
        case ArrayAccess a -> { use(a.getArray()); deep(a.getIndex()); }
        case Assignment a -> { if (isParameter(a.getLeftHandSide())) gone.add(((SimpleName) Code.bare(a.getLeftHandSide())).getIdentifier()); else deep(a.getLeftHandSide()); deep(a.getRightHandSide()); }
        case CastExpression c -> deep(c.getExpression());
        case PrefixExpression p -> deep(p.getOperand());
        case PostfixExpression p -> deep(p.getOperand());
        case InstanceofExpression i -> deep(i.getLeftOperand());
        case PatternInstanceofExpression i -> deep(i.getLeftOperand());
        case ConditionalExpression c -> deep(c.getExpression());
        case InfixExpression i -> { List<Expression> all = Common.parts(i); if (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) deep(all.get(0)); else all.forEach(this::deep); }
        case ArrayCreation a -> { for (Object d : a.dimensions()) deep((Expression) d); deep(a.getInitializer()); }
        case ArrayInitializer a -> { for (Object x : a.expressions()) deep((Expression) x); }
        case SwitchExpression x -> { use(x.getExpression()); isDone = true; }
        case ExpressionMethodReference x -> use(x.getExpression());
        default -> { }
      }
    }

    // ---- rules
    private record Case(int parameter, Test when, boolean isAlone) { Case(int parameter, Test when) { this(parameter, when, true); } Case behind() { return new Case(parameter, when, false); } Case not() { return new Case(parameter, switch (when) { case NULL -> Test.THERE; case THERE -> Test.NULL; case TRUE -> Test.FALSE; case FALSE -> Test.TRUE; }); } }
    /** The one question about a parameter that a condition asks. */
    private Case question(Expression e) {
      e = Code.bare(e); if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) { Case c = question(p.getOperand()); return c == null ? null : c.not(); } if (at(e) >= 0 && ((SingleVariableDeclaration) m.parameters().get(at(e))).getType() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.BOOLEAN) return new Case(at(e), Test.TRUE);
      if (e instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.EQUALS || i.getOperator() == InfixExpression.Operator.NOT_EQUALS)) { Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()); if (a instanceof NullLiteral) { Expression c = a; a = b; b = c; } if (b instanceof NullLiteral && at(a) >= 0) return new Case(at(a), i.getOperator() == InfixExpression.Operator.EQUALS ? Test.NULL : Test.THERE); } return null;
    }
    private int at(Expression e) { return isParameter(e) && !changed.contains(((SimpleName) Code.bare(e)).getIdentifier()) ? names.indexOf(((SimpleName) Code.bare(e)).getIdentifier()) : -1; }
    /** The questions of which one alone makes a condition true, or false. They end where something else is asked. */
    private List<Case> deciding(Expression e, boolean value) {
      e = Code.bare(e); if (e instanceof InfixExpression i && i.getOperator() == (value ? InfixExpression.Operator.CONDITIONAL_OR : InfixExpression.Operator.CONDITIONAL_AND)) { List<Case> all = new ArrayList<>(); for (Expression x : Common.parts(i)) { List<Case> own = deciding(x, value); if (own.isEmpty()) break; boolean isFirst = all.isEmpty() || own.get(0).parameter == all.get(0).parameter; for (Case c : own) all.add(isFirst ? c : c.behind()); } return all; }
      if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) return deciding(p.getOperand(), !value); Expression tested = value ? null : e instanceof InstanceofExpression i ? i.getLeftOperand() : e instanceof PatternInstanceofExpression i ? i.getLeftOperand() : null; if (at(tested) >= 0) return List.of(new Case(at(tested), Test.NULL)); Case c = question(e); return c == null ? List.of() : List.of(value ? c : c.not());
    }
    /** A rule only holds when the questions before it leave its case alone. */
    private void add(Case c, Result then, List<Case> before) { if (then != null && before.stream().allMatch(b -> b.parameter == c.parameter && b.when != c.when) && out.rules.stream().noneMatch(rule -> rule.parameter == c.parameter && rule.when == c.when)) out.rules.add(new Rule(c.parameter, c.when, then, c.isAlone)); }
    /** before: the questions that were already answered with no. */
    private void rules(List<Statement> all, List<Case> before) {
      for (Statement s : all) {
        if (s instanceof Block b && all.size() == 1) { rules(Code.list(b), before); return; } if (s instanceof VariableDeclarationStatement || s instanceof EmptyStatement) continue;
        if (s instanceof IfStatement f) { Result yes = result(f.getThenStatement()), no = f.getElseStatement() == null ? null : result(f.getElseStatement()); if (yes != null) for (Case c : deciding(f.getExpression(), true)) add(c, yes, before); if (no != null) for (Case c : deciding(f.getExpression(), false)) add(c, no, before); Case only = question(f.getExpression()); if (yes == null && !(Code.only(f.getThenStatement()) instanceof ReturnStatement x && x.getExpression() == null) || only == null || f.getElseStatement() != null) return; before.add(only); continue; }
        if (s instanceof ReturnStatement || s instanceof ThrowStatement) { Result end = result(s); if (end != null && !before.isEmpty() && before.stream().allMatch(b -> b.parameter == before.get(0).parameter)) add(before.get(0).not(), end, List.of()); if (s instanceof ReturnStatement x && x.getExpression() != null) given(x.getExpression(), before); return; }
        if (s instanceof ExpressionStatement x && code.size() == 1 && Code.bare(x.getExpression()) instanceof MethodInvocation c) { Called own = new Called(c); for (Rule rule : own.rules()) if (rule.then == Result.FAILS && rule.parameter < c.arguments().size()) { Expression a = (Expression) c.arguments().get(rule.parameter); if (rule.when == Test.FALSE || rule.when == Test.TRUE) for (Case d : deciding(a, rule.when == Test.TRUE)) add(d, Result.FAILS, before); else if (at(a) >= 0) add(new Case(at(a), rule.when), Result.FAILS, before); } return; }
        return;
      }
    }
    private void given(Expression e, List<Case> before) {
      if (gives(PrimitiveType.BOOLEAN)) { if (before.isEmpty() && Code.bare(e) instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || i.getOperator() == InfixExpression.Operator.CONDITIONAL_OR) && Common.parts(i).stream().allMatch(x -> question(x) != null)) out.rest = i.getOperator() == InfixExpression.Operator.CONDITIONAL_AND; for (Case c : deciding(e, true)) add(c, Result.TRUE, before); for (Case c : deciding(e, false)) add(c, Result.FALSE, before); }
      if (Code.bare(e) instanceof ConditionalExpression c) { Result yes = result(c.getThenExpression()), no = result(c.getElseExpression()); if (yes != null) for (Case d : deciding(c.getExpression(), true)) add(d, yes, before); if (no != null) for (Case d : deciding(c.getExpression(), false)) add(d, no, before); }
      if (Code.bare(e) instanceof MethodInvocation c) for (Rule rule : new Called(c).rules()) if (rule.parameter < c.arguments().size() && at((Expression) c.arguments().get(rule.parameter)) >= 0) add(new Case(at((Expression) c.arguments().get(rule.parameter)), rule.when), rule.then == Result.SAME ? null : rule.then, before);
    }
    private Result result(Statement s) {
      if (s instanceof Block b) return b.statements().size() == 1 ? result((Statement) b.statements().get(0)) : b.statements().stream().anyMatch(o -> o instanceof ThrowStatement) && isEndless(Code.list(b)) ? Result.FAILS : null; if (s instanceof ThrowStatement) return Result.FAILS; if (s instanceof ReturnStatement x) return x.getExpression() == null ? null : result(x.getExpression()); return null;
    }
    private Result result(Expression e) { e = Code.bare(e); if (e instanceof BooleanLiteral b) return b.booleanValue() ? Result.TRUE : Result.FALSE; if (e instanceof NullLiteral) return Result.NULL; return isValue() && isThere(e) ? Result.THERE : null; }

    // ---- effects
    /** isMaking: something new may be made anywhere, and not only as the result. */
    private boolean isPure(boolean isMaking) {
      if (m.getBody().getLength() > 4000 || Modifier.isSynchronized(m.getModifiers()) || Modifier.isNative(m.getModifiers())) return false; boolean[] pure = { true }; int[] calls = { 0 };
      m.getBody().accept(new ASTVisitor() {
        private boolean not() { pure[0] = false; return false; }
        private boolean changes(Expression to) { to = Code.bare(to); if (to instanceof SimpleName n && locals.contains(n.getIdentifier())) return true; return m.isConstructor() && !(isBound && Code.variable(to) instanceof IVariableBinding v && Modifier.isStatic(v.getModifiers())) && (to instanceof SimpleName || to instanceof FieldAccess f && f.getExpression() instanceof ThisExpression) || not(); }
        /** Only one call is followed, and what a class of the program does when it is made is not. */
        private boolean call(ASTNode n) { return ++calls[0] == 1 && new Called(n).isPure() || not(); }
        @Override public boolean preVisit2(ASTNode n) { return pure[0]; }
        @Override public boolean visit(Assignment n) { return changes(n.getLeftHandSide()); }
        @Override public boolean visit(PostfixExpression n) { return changes(n.getOperand()); }
        @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || changes(n.getOperand()); }
        @Override public boolean visit(MethodInvocation n) { return call(n); } @Override public boolean visit(ConstructorInvocation n) { return call(n); } @Override public boolean visit(SuperConstructorInvocation n) { return call(n); } @Override public boolean visit(ClassInstanceCreation n) { return n.getAnonymousClassDeclaration() == null && n.resolveConstructorBinding() != null && ValueLibrary.isPure(n.resolveConstructorBinding()) && (isMaking || n.getParent() instanceof ReturnStatement && (out.isMade = true)) || not(); }
        @Override public boolean visit(SuperMethodInvocation n) { return not(); } @Override public boolean visit(SynchronizedStatement n) { return not(); }
        @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      });
      if (out.isMade && !isMaking) { out.isMade = pure[0]; return false; } return pure[0];
    }
  }
  boolean fails(IMethodBinding m) { return Code.is(m.getDeclaringClass(), "java.lang.System", "java.lang.Runtime") && (m.getName().equals("exit") || m.getName().equals("halt")) || ValueContracts.fails(m) || source(m).fails; }

  /** An expression whose form says that it gives something. */
  static boolean isThere(Expression e) {
    e = Code.bare(e); if (e instanceof CastExpression c) return isThere(c.getExpression()); if (e instanceof ConditionalExpression c) return isThere(c.getThenExpression()) && isThere(c.getElseExpression()); if (e instanceof Assignment a) return isThere(a.getRightHandSide()); if (Code.type(e) != null && Code.type(e).isPrimitive()) return true; if (e instanceof Name && Code.variable(e) instanceof IVariableBinding v && v.isEnumConstant()) return true;
    if (e instanceof MethodInvocation c && c.resolveMethodBinding() != null) return said(c.resolveMethodBinding().getMethodDeclaration(), null) == ValueFact.There.YES || ValueLibrary.gives(c.resolveMethodBinding()) == ValueFact.There.YES;
    return e instanceof ClassInstanceCreation || e instanceof StringLiteral || e instanceof TextBlock || e instanceof TypeLiteral || e instanceof ThisExpression || e instanceof ArrayCreation || e instanceof ArrayInitializer || e instanceof LambdaExpression || e instanceof MethodReference || e instanceof InfixExpression || e instanceof NumberLiteral || e instanceof BooleanLiteral || e instanceof CharacterLiteral || e != null && !(e instanceof Name) && e.resolveConstantExpressionValue() != null;
  }

  /** The length of an array that an expression makes. */
  static ValueRange length(Expression e) { if (e instanceof ArrayInitializer a) return ValueRange.of(a.expressions().size()); if (e instanceof ArrayCreation a) { if (a.getInitializer() != null) return length(a.getInitializer()); if (!a.dimensions().isEmpty() && ((Expression) a.dimensions().get(0)).resolveConstantExpressionValue() instanceof Integer n && n >= 0) return ValueRange.of(n); } return ValueRange.COUNT; }
}
