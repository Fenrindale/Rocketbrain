import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** New objects that get values which nobody ever reads. */
final class UseObjects extends ASTVisitor {
  private static final String ID = "WriteOnlyObject";
  private final Report r; private final boolean isOn, isAnyMade; private final Map<IVariableBinding, VariableDeclarationFragment> made = new HashMap<>();
  UseObjects(Report report) { r = report; isOn = r.on(ID); isAnyMade = r.on(ID + ".!ignoreImpureConstructors"); }

  @Override public boolean visit(VariableDeclarationFragment n) {
    IVariableBinding v = isOn && n.getInitializer() != null ? n.resolveBinding() : null; if (v == null || v.isField() && !Modifier.isPrivate(v.getModifiers()) || Code.outmost(n.getParent()).getParent() instanceof TryStatement) return true;
    List<ClassInstanceCreation> all = new ArrayList<>(); if (creations(n.getInitializer(), all) && !all.isEmpty() && all.stream().noneMatch(one -> isContainer(one.resolveTypeBinding()))) made.put(v, n); return true;
  }
  /** The objects that an expression can give, false when it can also give something else. */
  private static boolean creations(Expression e, List<ClassInstanceCreation> all) {
    e = Code.bare(e); if (e instanceof CastExpression c) return creations(c.getExpression(), all); if (e instanceof ConditionalExpression c) return creations(c.getThenExpression(), all) && creations(c.getElseExpression(), all);
    if (e instanceof SwitchExpression s) { for (Expression one : UseCode.results(s)) if (!creations(one, all)) return false; return true; } return e instanceof ClassInstanceCreation n && all.add(n);
  }
  /** Lists, maps and texts under construction have inspections of their own as soon as a variable holds them. */
  private static boolean isContainer(ITypeBinding t) { return Code.isA(t, "java.util.Collection") || Code.isA(t, "java.util.Map") || Code.isA(t, "java.lang.Appendable") && Code.isA(t, "java.lang.CharSequence"); }

  @Override public void endVisit(CompilationUnit n) {
    if (made.isEmpty()) return; Set<String> names = new HashSet<>(); made.keySet().forEach(v -> names.add(v.getName())); Map<IVariableBinding, List<SimpleName>> uses = new HashMap<>();
    n.accept(new ASTVisitor() { @Override public boolean visit(SimpleName one) { if (names.contains(one.getIdentifier()) && !one.isDeclaration() && one.resolveBinding() instanceof IVariableBinding v && made.containsKey(v.getVariableDeclaration())) uses.computeIfAbsent(v.getVariableDeclaration(), x -> new ArrayList<>()).add(one); return false; } });
    uses.forEach((v, all) -> { VariableDeclarationFragment at = made.get(v); boolean isExact = Code.bare(at.getInitializer()) instanceof ClassInstanceCreation; if (all.stream().allMatch(one -> isOnlyWritten(Code.reference(one), false, isExact)) && isHarmless(at.getInitializer())) r.add(ID, at.getName(), "'" + v.getName() + "' gets values that nothing ever reads"); });
  }
  @Override public boolean visit(ClassInstanceCreation n) { if (isOn && Code.outmost(n).getParent() instanceof MethodInvocation && isOnlyWritten(n, true, true) && isHarmless(n)) r.add(ID, n.getType(), "This new object gets values that nothing ever reads"); return true; }

  /** isNew: the expression is the new object itself, else a variable that holds it. isExact: the class of the object is certain, so its own setters can be looked at. */
  private boolean isOnlyWritten(Expression e, boolean isNew, boolean isExact) {
    ASTNode at = Code.outmost(e), up = at.getParent(); if (up instanceof MethodInvocation m) return m.getExpression() == at && isSetter(m, isNew, isExact) && (UseCode.isAlone(m) || isOnlyWritten(m, isNew, isExact));
    if (isNew || !(up instanceof QualifiedName q && q.getQualifier() == e || up instanceof FieldAccess f && f.getExpression() == e)) return false; ASTNode change = up.getParent();
    return (change instanceof Assignment a && a.getLeftHandSide() == up || change instanceof PostfixExpression || change instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT)) && UseCode.isAlone((Expression) change);
  }

  // ---- methods that only write
  /** Classes of the Java library with their methods that change nothing but the object ("/0" is the one without parameters). In front of ":" how many parameters a constructor without other effects has, "*" for all of them. */
  private static final Map<String, String[]> LIBRARY = library("""
    java.util.IdentityHashMap 0:;java.util.BitSet 0: and andNot clear flip or set xor;java.util.Date *: setDate setHours setMinutes setMonth setSeconds setTime setYear;java.sql.Date 1: setHours setMinutes setSeconds setTime;java.sql.Time 1: setDate setMonth setTime setYear;java.sql.Timestamp 1: setTime;
    java.util.Locale.Builder 0: addUnicodeLocaleAttribute clear clearExtensions removeUnicodeLocaleAttribute setExtension setLanguage setLanguageTag setLocale setRegion setScript setUnicodeLocaleKeyword setVariant;
    java.util.concurrent.atomic.AtomicBoolean *: set;java.util.concurrent.atomic.AtomicInteger *: set;java.util.concurrent.atomic.AtomicReference *: set;java.text.FieldPosition *: setBeginIndex setEndIndex;java.text.ParsePosition *: setErrorIndex setIndex;
    java.io.ByteArrayInputStream *: mark read/0 readAllBytes reset skip;java.io.StringReader *: close mark read/0 reset skip;java.io.StringWriter 0: append write;org.xml.sax.InputSource 0: setByteStream setCharacterStream setEncoding setPublicId setSystemId;
    javax.xml.transform.stream.StreamResult 0: setOutputStream setSystemId setWriter;javax.xml.transform.stream.StreamSource 0: setInputStream setPublicId setReader setSystemId;org.xml.sax.helpers.LocatorImpl 0: setColumnNumber setLineNumber setPublicId setSystemId;java.beans.FeatureDescriptor 0: setDisplayName setExpert setHidden setName setPreferred setShortDescription;
    javax.naming.NameClassPair *: setClassName setName setNameInNamespace setRelative;javax.naming.Binding *: setObject;javax.swing.tree.DefaultMutableTreeNode *: setParent setUserObject;javax.swing.tree.DefaultTreeModel *: setAsksAllowsChildren;java.awt.BorderLayout *: setHgap setVgap;
    java.awt.Point *:;java.awt.Dimension *:;java.awt.Rectangle *:;java.awt.Insets *:;java.awt.GridBagConstraints *:;java.awt.geom.Point2D.Double *:;java.awt.geom.Point2D.Float *:;java.awt.geom.Rectangle2D.Double 0:;java.awt.geom.Rectangle2D.Float 0:;java.awt.geom.Line2D.Double 0:;java.awt.geom.Line2D.Float 0:;java.lang.Object *:""");
  private static final Set<String> CONTAINER = Set.of(("add addAll addFirst addLast remove removeAll retainAll removeFirst removeLast set sort replaceAll clear poll offer pollFirst pollLast put putAll putIfAbsent putFirst putLast replace merge compute computeIfAbsent computeIfPresent pollFirstEntry pollLastEntry append appendCodePoint").split(" "));
  private static Map<String, String[]> library(String text) { Map<String, String[]> all = new HashMap<>(); for (String one : text.split(";\\s*")) { String[] own = one.strip().split(" "); all.put(own[0], own); } return all; }
  private static String[] known(ITypeBinding t) { return LIBRARY.get(Code.name(t)); }

  private boolean isSetter(MethodInvocation n, boolean isNew, boolean isExact) {
    IMethodBinding m = Code.method(n); if (m == null) return false; m = m.getMethodDeclaration(); ITypeBinding in = m.getDeclaringClass(); if (r.unit.findDeclaringNode(m) instanceof MethodDeclaration d) return isExact && isPlainSetter(d);
    if (m.getParameterTypes().length != n.arguments().size() && Code.isA(in, "java.util.List")) return false; if (isNew && isContainer(in)) { boolean isText = Code.isA(in, "java.lang.Appendable"); return CONTAINER.contains(m.getName()) && !(isText && m.getName().equals("replace")) && !Code.is(in, "java.util.Properties") || m.getName().equals("trimToSize") && Code.is(in, "java.lang.StringBuffer"); } String[] own = known(in); if (own == null) return false; for (int i = 2; i < own.length; i++) if (own[i].equals(m.getName()) || own[i].equals(m.getName() + "/" + m.getParameterTypes().length)) return true; return false;
  }
  /** "void setX(int x) { this.x = x; }" and nothing more. */
  private static boolean isPlainSetter(MethodDeclaration d) {
    if (d.parameters().size() != 1 || d.getBody() == null || d.getBody().statements().size() != 1 || !(d.getParent() instanceof AbstractTypeDeclaration t) || d.getReturnType2() == null || !Code.isPrimitive(d.getReturnType2().resolveBinding(), "void")) return false; SingleVariableDeclaration p = (SingleVariableDeclaration) d.parameters().get(0);
    return !p.isVarargs() && Code.expression((Statement) d.getBody().statements().get(0)) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getRightHandSide()) instanceof SimpleName value && value.getIdentifier().equals(p.getName().getIdentifier()) && isNamed(a.getLeftHandSide()) && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding v && v.isField() && t.resolveBinding() != null && t.resolveBinding().isEqualTo(v.getDeclaringClass());
  }

  /** x, this.x or Type.this.x: a variable of this object, not of another one. */
  private static boolean isNamed(Expression e) { e = Code.bare(e); return e instanceof SimpleName || e instanceof FieldAccess f && Code.bare(f.getExpression()) instanceof ThisExpression; }

  // ---- constructors that do nothing else
  private boolean isHarmless(Expression made) { if (isAnyMade) return true; List<ClassInstanceCreation> all = new ArrayList<>(); return creations(made, all) && all.stream().allMatch(one -> isHarmless(UseCode.constructor(one), 0, false)); }
  /** isAbove: the constructor runs because a class below has none of its own. */
  private boolean isHarmless(IMethodBinding constructor, int deep, boolean isAbove) {
    if (constructor == null || deep > 4) return false; constructor = constructor.getMethodDeclaration(); ITypeBinding in = constructor.getDeclaringClass().getTypeDeclaration(); int size = constructor.getParameterTypes().length;
    if (!(r.unit.findDeclaringNode(in) instanceof AbstractTypeDeclaration t)) { String[] own = known(in); return own != null && (own[1].startsWith("*") || own[1].startsWith(String.valueOf(size))) || isCalm(in, "new"); } if (t instanceof RecordDeclaration) return false;
    MethodDeclaration d = r.unit.findDeclaringNode(constructor) instanceof MethodDeclaration written ? written : null; boolean isPlain = d == null || isAbove; // Next to a written constructor the values of the fields can be anything without a call, else they are only literals.
    for (Object one : t.bodyDeclarations()) {
      if (one instanceof Initializer i && !Modifier.isStatic(i.getModifiers()) && (isPlain || !isHarmless(i.getBody(), in, 0, deep))) return false;
      if (one instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) for (Object x : f.fragments()) if (((VariableDeclarationFragment) x).getInitializer() instanceof Expression e && !(isPlain ? isLiteral(e) : isHarmless(e, in, 0, deep))) return false;
    }
    return d != null ? isHarmless(d, deep) : isHarmless(empty(in.getSuperclass()), deep + 1, true);
  }
  private static boolean isLiteral(Expression e) { e = Code.bare(e); return e instanceof NumberLiteral || e instanceof BooleanLiteral || e instanceof StringLiteral || e instanceof CharacterLiteral || e instanceof NullLiteral; }
  private static IMethodBinding empty(ITypeBinding t) { if (t != null) for (IMethodBinding one : t.getDeclaredMethods()) if (one.isConstructor() && one.getParameterTypes().length == 0) return one; return null; }
  private boolean isHarmless(MethodDeclaration d, int deep) {
    // A written constructor below another class counts as one with effects, whatever stands in it.
    return d.getBody() != null && !(d.isConstructor() && d.getParent() instanceof TypeDeclaration t && t.getSuperclassType() != null) && isHarmless(d.getBody(), d.resolveBinding().getDeclaringClass(), 1, deep);
  }
  /** Whether some code only writes the fields of its own object and doesn't call more than "most" things, which do no more either. */
  private boolean isHarmless(ASTNode code, ITypeBinding in, int most, int deep) {
    boolean[] ok = { true }; int[] calls = { 0 };
    code.accept(new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return ok[0] && !(n instanceof LambdaExpression) && !(n instanceof AnonymousClassDeclaration) && !(n instanceof AbstractTypeDeclaration); }
      @Override public boolean visit(Assignment n) { write(n.getLeftHandSide()); return true; }
      @Override public boolean visit(PostfixExpression n) { write(n.getOperand()); return true; }
      @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) write(n.getOperand()); return true; }
      private void write(Expression to) { IVariableBinding v = Code.variable(to); ok[0] &= v != null && isNamed(to) && (!v.isField() || !Modifier.isStatic(v.getModifiers()) && in.isEqualTo(v.getDeclaringClass()) && isFirst(v)); }
      @Override public boolean visit(ThrowStatement n) { ok[0] = false; return false; }
      private void call(boolean isHarmless) { ok[0] &= isHarmless && ++calls[0] <= most; }
      @Override public boolean visit(ConstructorInvocation n) { call(isHarmless(n.resolveConstructorBinding(), deep + 1, false)); return true; }
      @Override public boolean visit(ClassInstanceCreation n) { call(isHarmless(UseCode.constructor(n), deep + 1, false)); return true; }
      @Override public boolean visit(SuperMethodInvocation n) { ok[0] = false; return false; }
      @Override public boolean visit(MethodInvocation n) {
        IMethodBinding m = Code.method(n); boolean isFixed = m != null && (m.getModifiers() & (Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL)) != 0;
        call(m != null && deep < 4 && (r.unit.findDeclaringNode(m.getMethodDeclaration()) instanceof MethodDeclaration own ? isFixed && (n.getExpression() == null || Modifier.isStatic(m.getModifiers())) && isHarmless(own, deep + 1) : isCalm(m.getDeclaringClass(), m.getName()))); return true;
      }
    }); return ok[0];
  }
  /** Of "int x, y;" the original only follows the first one. */
  private boolean isFirst(IVariableBinding field) { return r.unit.findDeclaringNode(field) instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration d && d.fragments().get(0) == f; }

  /** Methods and constructors of the library, by class and name, that change nothing at all. */
  private static final Pattern CALM = Pattern.compile("java\\.util\\.((Linked|Concurrent|Tree|Array)?(HashMap|HashSet|List|Map|Set|Deque)|Vector|Stack|Hashtable|WeakHashMap|concurrent\\.(ConcurrentHashMap|CopyOnWriteArray(List|Set)|ConcurrentLinked(Queue|Deque)|ConcurrentSkipList(Map|Set)|SynchronousQueue|LinkedTransferQueue|atomic\\.Atomic(Integer|Long|Boolean|Reference)|locks\\.ReentrantLock))#(new|of)|java\\.lang\\.(Object|String|StringBuilder|StringBuffer)#new|java\\.io\\.File#new|java\\.math\\.Big(Integer|Decimal)#(new|valueOf)"
    + "|java\\.lang\\.String#(trim|strip|format|valueOf|replace|substring|length|isEmpty|charAt|toLowerCase|toUpperCase|concat|equals|indexOf)|java\\.lang\\.Math#(max|min|abs|floor|ceil|sqrt)|java\\.lang\\.(Integer|Long|Double|Boolean|Short|Byte|Character|Float)#(valueOf|parse\\w+)|java\\.util\\.Objects#requireNonNull|java\\.util\\.List#(size|get|isEmpty|toArray|stream)|java\\.nio\\.file\\.Path#of|java\\.util\\.Collections#(empty|unmodifiable)\\w+|java\\.util\\.Optional#(of|empty|ofNullable)|java\\.util\\.Arrays#asList|java\\.lang\\.Enum#ordinal|java\\.lang\\.Thread#currentThread|java\\.util\\.Collection#stream|java\\.lang\\.Object#getClass");
  private static boolean isCalm(ITypeBinding in, String name) { return in.isEnum() && name.equals("values") || CALM.matcher(Code.name(in) + "#" + name).matches(); }
}
