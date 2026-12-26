import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Anonymous classes with a single method that a lambda or a method reference says in fewer words. */
final class ExpressionAnonymous extends ASTVisitor {
  private final Report r; private final ExpressionText texts; private final ExpressionReferences references;
  ExpressionAnonymous(Report report, ExpressionText texts, ExpressionReferences references) { r = report; this.texts = texts; this.references = references; }

  @Override public boolean visit(AnonymousClassDeclaration n) {
    if (!r.on("Convert2Lambda", "Anonymous2MethodRef", "AnonymousHasLambdaAlternative") || r.level < 8 || !(n.getParent() instanceof ClassInstanceCreation made) || !made.arguments().isEmpty() || made.getExpression() != null || n.bodyDeclarations().size() != 1 || !(n.bodyDeclarations().get(0) instanceof MethodDeclaration m)) return true;
    ITypeBinding own = n.resolveBinding(); IMethodBinding method = m.resolveBinding(); if (own == null || method == null || m.getBody() == null || m.getJavadoc() != null || !m.typeParameters().isEmpty()) return true;
    for (Object item : m.modifiers()) if (item instanceof Modifier word ? word.isSynchronized() || word.isStrictfp() || word.isNative() : !Set.of("Override", "SuppressWarnings").contains(((Annotation) item).getTypeName().getFullyQualifiedName())) return true;
    boolean thread = Code.is(own.getSuperclass(), "java.lang.Thread") && method.getName().equals("run") && method.getParameterTypes().length == 0, local = Code.is(own.getSuperclass(), "java.lang.ThreadLocal") && method.getName().equals("initialValue"); ITypeBinding type = own.getInterfaces().length == 1 ? own.getInterfaces()[0] : null;
    if (thread || local) { if (r.on("AnonymousHasLambdaAlternative") && !isTied(made, m, own)) alternative(made, m, own, thread); return true; }
    IMethodBinding single = Code.single(type); if (single == null || !single.getName().equals(method.getName()) || single.getTypeParameters().length > 0 || !isPlace(made) || isTied(made, m, own)) return true; if (isAsked("Convert2Lambda", type)) shortened(made, n, m, own, type); if (isAsked("Anonymous2MethodRef", type)) referred(made, n, m, type); return true;
  }
  private boolean isAsked(String id, ITypeBinding type) { return r.on(id) && (r.on(id + ".reportNotAnnotatedInterfaces") || Code.hasAnnotation(type.getErasure(), "java.lang.FunctionalInterface")); }
  /** Whether the place of the object says what type it wants, or can be told with a cast. */
  private static boolean isPlace(ClassInstanceCreation made) {
    ASTNode at = Code.outmost(made), up = at.getParent(); while (up instanceof ConditionalExpression c && c.getExpression() != at) { at = Code.outmost(c); up = at.getParent(); }
    return up instanceof VariableDeclaration v ? !ExpressionText.isVar(v) : !(up instanceof InfixExpression || up instanceof ExpressionStatement || up instanceof SynchronizedStatement || up instanceof InstanceofExpression || up instanceof PatternInstanceofExpression || up instanceof ExpressionMethodReference || up instanceof SwitchStatement || up instanceof SwitchExpression && ((SwitchExpression) up).getExpression() == at || up instanceof ThrowStatement);
  }
  /** Whether the code needs the object it stands in, or a field that has no value yet: a lambda has no "this" of its own and must not read such a field. */
  private boolean isTied(ClassInstanceCreation made, MethodDeclaration m, ITypeBinding own) {
    boolean[] tied = { false }; ASTNode member = made; while (member.getParent() != null && !(member instanceof BodyDeclaration)) member = member.getParent(); ASTNode around = member;
    m.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(ThisExpression n) { tied[0] |= n.getQualifier() == null; return true; }
      @Override public boolean visit(SuperMethodInvocation n) { tied[0] |= n.getQualifier() == null; return true; }
      @Override public boolean visit(SuperFieldAccess n) { tied[0] |= n.getQualifier() == null; return true; }
      @Override public boolean visit(MethodInvocation n) { IMethodBinding called = n.resolveMethodBinding(); tied[0] |= n.getExpression() == null && called != null && !Modifier.isStatic(called.getModifiers()) && own.isSubTypeCompatible(called.getDeclaringClass().getErasure()); return true; }
      @Override public boolean visit(SimpleName n) { tied[0] |= n.resolveBinding() instanceof IVariableBinding v && v.isField() && (Code.reference(n) == n || around instanceof MethodDeclaration && Code.reference(n) instanceof FieldAccess f && f.getExpression() instanceof ThisExpression) && isEmpty(v.getVariableDeclaration(), made, around); return true; }
    });
    return tied[0];
  }
  private boolean isEmpty(IVariableBinding v, ASTNode made, ASTNode around) {
    ASTNode field = r.unit.findDeclaringNode(v.getKey()), in = field == null ? null : field.getParent() instanceof FieldDeclaration d ? d.getParent() : field.getParent(); if (field == null) return v.getDeclaringClass() != null && v.getDeclaringClass().isRecord() && around instanceof MethodDeclaration m && m.isConstructor() && !m.isCompactConstructor() && v.getDeclaringClass().isEqualTo(ExpressionReferences.around(around)); boolean own = in == around.getParent(), open = !(field instanceof VariableDeclarationFragment f) || f.getInitializer() == null;
    if (around instanceof FieldDeclaration || around instanceof Initializer) { if (open) for (ASTNode up = around; up != null; up = up.getParent()) if (up == in) return true; return !open && own && field.getStartPosition() >= around.getStartPosition() && (!Modifier.isStatic(v.getModifiers()) || in instanceof TypeDeclaration t && t.isInterface() || Modifier.isStatic(((BodyDeclaration) around).getModifiers())); }
    if (!own || !open || !(around instanceof MethodDeclaration m) || !m.isConstructor() || !Modifier.isFinal(v.getModifiers())) return false; for (SimpleName use : Code.uses(m.getBody(), v)) if (use.getStartPosition() < made.getStartPosition() && Code.isWritten(use)) return false; return true;
  }

  // ---- the lambda
  private void shortened(ClassInstanceCreation made, AnonymousClassDeclaration n, MethodDeclaration m, ITypeBinding own, ITypeBinding type) {
    Report.Problem problem = r.add("Convert2Lambda", made.getStartPosition(), n.getStartPosition(), "A lambda can stand for this anonymous class"); List<Edit> edits = edits(made, m, own); int takes = m.parameters().size(), need = ExpressionTargets.need(made, type, ExpressionTargets.results(m.getBody()));
    Expression e = need == ExpressionTargets.LOOSE ? null : alone(m); boolean cast = need != ExpressionTargets.KNOWN; if (!cast && e != null && !ExpressionTargets.isStill(made, ExpressionTargets.Shape.of(takes, false, e))) { if (ExpressionTargets.isStill(made, ExpressionTargets.Shape.of(takes, false, m.getBody()))) e = null; else cast = true; } else if (!cast && e == null) cast = !ExpressionTargets.isStill(made, ExpressionTargets.Shape.of(takes, false, m.getBody()));
    texts.put(problem, "Replace with lambda", made, typed(made, cast ? type : null, lambda(made, m, e, edits)));
  }
  /** With a cast in front, and parentheses where the cast needs them. */
  private String typed(ClassInstanceCreation made, ITypeBinding type, String function) {
    if (type == null) return function; Type name = made.getType(); String text = "(" + (name instanceof ParameterizedType p && p.typeArguments().isEmpty() ? r.text(p.getType()) + arguments(type) : r.text(name)) + ") " + function; return !(made.getParent() instanceof ParenthesizedExpression) && ExpressionText.room(made) < ExpressionText.PREFIX ? "(" + text + ")" : text;
  }
  private static String arguments(ITypeBinding type) { StringBuilder out = new StringBuilder(); for (ITypeBinding one : type.getTypeArguments()) out.append(out.isEmpty() ? "<" : ", ").append(one.getName()); return out + (out.isEmpty() ? "" : ">"); }
  /** The one expression of the method, when no comment stands beside it. */
  private Expression alone(MethodDeclaration m) { Expression e = ExpressionLambdas.only(m.getBody()); return e != null && texts.lost(m.getBody().getStartPosition(), Code.end(m.getBody()), r.text(e)).isEmpty() ? e : null; }
  private String lambda(ClassInstanceCreation made, MethodDeclaration m, Expression e, List<Edit> edits) {
    StringBuilder names = new StringBuilder(); for (Object p : m.parameters()) { SimpleName name = ((VariableDeclaration) p).getName(); names.append(names.isEmpty() ? "" : ", ").append(edited(name, edits)); } ASTNode body = e == null ? m.getBody() : e;
    return (m.parameters().size() == 1 ? names.toString() : "(" + names + ")") + " -> " + moved(edited(body, edits), r.line(body.getStartPosition()).length() - r.line(made.getStartPosition()).length());
  }
  private static String moved(String text, int by) { if (by <= 0) return text; StringBuilder out = new StringBuilder(); for (String line : text.split("(?<=\n)")) { int at = 0; if (!out.isEmpty()) while (at < by && at < line.length() && (line.charAt(at) == ' ' || line.charAt(at) == '\t')) at++; out.append(line.substring(at)); } return out.toString(); }

  // ---- names that mean something else outside
  private record Edit(int from, int to, String text) {}
  private String edited(ASTNode n, List<Edit> edits) { StringBuilder out = new StringBuilder(); int at = n.getStartPosition(); for (Edit edit : edits) if (edit.from >= at && edit.to <= Code.end(n)) { out.append(r.text(at, edit.from)).append(edit.text); at = edit.to; } return out.append(r.text(at, Code.end(n))).toString(); }
  private List<Edit> edits(ClassInstanceCreation made, MethodDeclaration m, ITypeBinding own) {
    List<Edit> edits = new ArrayList<>(); List<VariableDeclaration> variables = new ArrayList<>(); ITypeBinding outside = ExpressionReferences.around(made);
    m.accept(new ASTVisitor() {
      @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v && v.resolveBinding() != null) variables.add(v); }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(TypeDeclaration n) { return false; }
    });
    Set<String> taken = new HashSet<>(); ASTNode body = made; while (body.getParent() != null && !(body instanceof BodyDeclaration && !(body.getParent() instanceof AnonymousClassDeclaration))) body = body.getParent(); body.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { if (n instanceof VariableDeclaration v) taken.add(v.getName().getIdentifier()); } });
    for (VariableDeclaration v : variables) {
      String name = v.getName().getIdentifier(); if (!isKnown(made, name)) continue; String base = name.replaceAll("\\d+$", ""), now = name; for (int i = 1; taken.contains(now); i++) now = base + i; taken.add(now);
      edits.add(new Edit(v.getName().getStartPosition(), Code.end(v.getName()), now)); for (SimpleName use : Code.uses(m, v.resolveBinding().getVariableDeclaration())) edits.add(new Edit(use.getStartPosition(), Code.end(use), now));
    }
    // What the anonymous class has from its own type needs the name of that type.
    m.getBody().accept(new ASTVisitor() {
      private void name(SimpleName n, ITypeBinding in) { if (in != null && own.isSubTypeCompatible(in.getErasure()) && (outside == null || !outside.isSubTypeCompatible(in.getErasure()))) edits.add(new Edit(n.getStartPosition(), n.getStartPosition(), references.name(in, made) + ".")); }
      @Override public boolean visit(MethodInvocation n) { if (n.getExpression() == null && n.resolveMethodBinding() != null && Modifier.isStatic(n.resolveMethodBinding().getModifiers())) name(n.getName(), n.resolveMethodBinding().getDeclaringClass()); return true; }
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && v.isField() && Modifier.isStatic(v.getModifiers()) && Code.reference(n) == n && !(n.getParent() instanceof QualifiedName)) name(n, v.getDeclaringClass()); return true; }
    });
    edits.sort((a, b) -> Integer.compare(a.from, b.from)); return edits;
  }
  /** Whether a variable of this name can be seen at a place of the method around it. */
  private static boolean isKnown(ASTNode place, String name) {
    for (ASTNode at = place, up = at.getParent(); up != null && !(at instanceof BodyDeclaration); at = up, up = up.getParent()) {
      List<Object> seen = new ArrayList<>(); if (at instanceof VariableDeclaration) seen.add(at); if (up instanceof MethodDeclaration m) seen.addAll(m.parameters()); if (up instanceof LambdaExpression l) seen.addAll(l.parameters()); if (up instanceof EnhancedForStatement f) seen.add(f.getParameter()); if (up instanceof CatchClause c) seen.add(c.getException());
      if (up instanceof ForStatement f) for (Object item : f.initializers()) if (item instanceof VariableDeclarationExpression v) seen.addAll(v.fragments()); if (up instanceof TryStatement t) for (Object item : t.resources()) if (item instanceof VariableDeclarationExpression v) seen.addAll(v.fragments());
      if (at instanceof Statement s) for (Statement one : Code.siblings(s)) { if (one == s) break; if (one instanceof VariableDeclarationStatement v) seen.addAll(v.fragments()); } for (Object item : seen) if (((VariableDeclaration) item).getName().getIdentifier().equals(name)) return true;
    }
    return false;
  }

  // ---- the method reference, new Thread(() -> …) and ThreadLocal.withInitial()
  private void referred(ClassInstanceCreation made, AnonymousClassDeclaration n, MethodDeclaration m, ITypeBinding type) {
    Expression body = Code.bare(ExpressionLambdas.only(m.getBody())); List<IVariableBinding> all = new ArrayList<>(); for (Object p : m.parameters()) all.add(((VariableDeclaration) p).resolveBinding()); if (ExpressionReferences.isNoted(m.parameters())) return; ExpressionReferences.Short now = body == null || body instanceof ClassInstanceCreation c && isPlain(c.resolveConstructorBinding()) ? null : references.of(body, all, made); if (now == null) return;
    Report.Problem problem = r.add("Anonymous2MethodRef", made.getStartPosition(), n.getStartPosition(), now.safe() ? "A method reference can stand for this anonymous class" : "A method reference can stand here, too"); if (!now.safe()) problem.offered();
    texts.put(problem, "Replace with method reference", made, typed(made, ExpressionTargets.need(made, type, List.of(body)) != ExpressionTargets.KNOWN || !ExpressionLambdas.isStill(made, body, all.size()) ? type : null, now.text()));
  }
  private static boolean isPlain(IMethodBinding m) { return m == null || Code.is(m.getDeclaringClass(), "java.lang.Object"); }
  private void alternative(ClassInstanceCreation made, MethodDeclaration m, ITypeBinding own, boolean thread) {
    String lambda = lambda(made, m, alone(m), edits(made, m, own)); Report.Problem problem = r.add("AnonymousHasLambdaAlternative", made.getStartPosition(), Code.end(made.getType()) + r.text(Code.end(made.getType()), made.getAnonymousClassDeclaration().getStartPosition()).lastIndexOf(')') + 1, thread ? "The thread can get a lambda instead of a class of its own" : "'ThreadLocal.withInitial()' takes the first value as a lambda");
    texts.put(problem, thread ? "Replace with new Thread(() -> {…})" : "Replace with ThreadLocal.withInitial()", made, thread ? "new Thread(" + lambda + ")" : "ThreadLocal.withInitial(" + lambda + ")");
  }
}
