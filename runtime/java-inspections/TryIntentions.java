import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** try, what it opens and what it catches. */
final class TryIntentions {
  private final Intentions i; private final String end;
  TryIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    for (ASTNode up = i.node; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) if (up instanceof TryStatement n) {
      if (i.onWord(n, "try")) { detail(n); merge(n); closed(n); split(n); return; }
      for (CatchClause c : clauses(n)) if (i.at >= c.getStartPosition() && i.at <= i.text.indexOf(')', Code.end(c.getException())) + 1) { detail(n); thrown(n, c); each(c); return; }
    }
  }
  private static List<CatchClause> clauses(TryStatement n) { List<CatchClause> all = new ArrayList<>(); for (Object item : n.catchClauses()) all.add((CatchClause) item); return all; }
  private static List<Type> types(CatchClause c) { List<Type> all = new ArrayList<>(); if (c.getException().getType() instanceof UnionType u) for (Object item : u.types()) all.add((Type) item); else all.add(c.getException().getType()); return all; }
  private static boolean isChecked(ITypeBinding t) { return t != null && Code.isA(t, "java.lang.Throwable") && !Code.isA(t, "java.lang.RuntimeException") && !Code.isA(t, "java.lang.Error"); }
  private static boolean isBelow(ITypeBinding t, ITypeBinding up) { return t != null && up != null && Code.isA(t, Code.name(up)); }
  /** The clause again for one type. */
  private String clause(CatchClause c, String type) { SingleVariableDeclaration e = c.getException(); return "catch (" + i.r.text(e.getStartPosition(), e.getType().getStartPosition()) + type + " " + e.getName() + ") " + i.text(c.getBody()); }

  // ---- what is caught
  private void each(CatchClause c) { if (c.getException().getType() instanceof UnionType) i.offer("Split multi-catch into separate 'catch' blocks", c, String.join(" ", types(c).stream().map(t -> clause(c, i.text(t))).toList())); }
  /** The caller gets the exception. */
  private void thrown(TryStatement n, CatchClause c) {
    ASTNode up = n.getParent(); while (up != null && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression)) up = up.getParent(); if (!(up instanceof MethodDeclaration m) || m.resolveBinding() == null || m.isCompactConstructor() || m.resolveBinding().isCanonicalConstructor()) return;
    IMethodBinding over = Code.overridden(m.resolveBinding()); List<?> known = m.thrownExceptionTypes(); List<String> more = new ArrayList<>();
    for (Type t : types(c)) {
      ITypeBinding own = t.resolveBinding(); if (own == null) return; if (over != null && isChecked(own) && java.util.Arrays.stream(over.getExceptionTypes()).noneMatch(x -> isBelow(own, x))) return;
      if (known.stream().noneMatch(x -> own.isEqualTo(((Type) x).resolveBinding()))) more.add(i.text(t));
    }
    // What stands behind could not be reached any more.
    if (Code.leaves(n.getBody()) && Code.after(n) != null && clauses(n).stream().allMatch(x -> x == c || Code.leaves(x.getBody()))) return;
    boolean alone = n.catchClauses().size() == 1 && n.getFinally() == null && n.resources().isEmpty(); String in = i.indent(n); int at = n.catchClauses().indexOf(c), from = at == 0 ? Code.end(n.getBody()) : Code.end((ASTNode) n.catchClauses().get(at - 1));
    i.offer("Replace 'catch' section with 'throws' declaration", p -> {
      if (!more.isEmpty()) { int place = known.isEmpty() ? m.getBody().getStartPosition() : Code.end((ASTNode) known.get(known.size() - 1)); p.fix("", place, place, known.isEmpty() ? "throws " + String.join(", ", more) + " " : ", " + String.join(", ", more)); }
      if (!alone) p.fix("", from, Code.end(c), ""); else p.fix("", n, n.getParent() instanceof Block && !n.getBody().statements().isEmpty() && !BranchIntentions.declares(n.getBody(), n) ? i.inside(n.getBody(), in) : i.block(n.getBody(), in));
    });
  }
  /** catch (Exception e) becomes one clause for each exception that comes. */
  private void detail(TryStatement n) {
    if (n.catchClauses().isEmpty()) return; List<ITypeBinding> all = new ArrayList<>(), caught = new ArrayList<>(); for (Object r : n.resources()) opened((Expression) r, all); collect(n.getBody(), all); List<CatchClause> wide = new ArrayList<>(); List<List<ITypeBinding>> parts = new ArrayList<>();
    for (CatchClause c : clauses(n)) {
      List<ITypeBinding> own = new ArrayList<>(); ITypeBinding type = c.getException().getType().resolveBinding(); if (!(c.getException().getType() instanceof UnionType)) for (ITypeBinding t : all) if (isBelow(t, type) && caught.stream().noneMatch(x -> isBelow(t, x))) { int at = 0; while (at < own.size() && !isBelow(t, own.get(at))) at++; own.add(at, t); }
      for (Type t : types(c)) caught.add(t.resolveBinding()); if (own.isEmpty() || own.size() == 1 && own.get(0).isEqualTo(type)) continue; wide.add(c); parts.add(own);
    }
    if (!wide.isEmpty()) i.offer("Detail exceptions", p -> { for (int k = 0; k < wide.size(); k++) { CatchClause c = wide.get(k); p.fix("", c, String.join(" ", parts.get(k).stream().map(t -> clause(c, i.type(t))).toList())); } });
  }
  private static void add(ITypeBinding[] types, List<ITypeBinding> all) { for (ITypeBinding t : types) add(t, all); }
  private static void add(ITypeBinding t, List<ITypeBinding> all) { ITypeBinding own = t != null && (t.isTypeVariable() || t.isCapture()) ? t.getErasure() : t; if (isChecked(own) && all.stream().noneMatch(own::isEqualTo)) all.add(own); }
  /** The checked exceptions that leave some code, in the order in which they can come. */
  private static void collect(ASTNode in, List<ITypeBinding> all) {
    in.accept(new ASTVisitor() {
      private void add(IMethodBinding m) { if (m != null) TryIntentions.add(m.getExceptionTypes(), all); }
      @Override public void endVisit(MethodInvocation n) { add(n.resolveMethodBinding()); } @Override public void endVisit(SuperMethodInvocation n) { add(n.resolveMethodBinding()); } @Override public void endVisit(ClassInstanceCreation n) { add(n.resolveConstructorBinding()); }
      @Override public void endVisit(ThrowStatement n) { TryIntentions.add(Code.type(n.getExpression()), all); } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      @Override public boolean visit(TryStatement n) {
        List<ITypeBinding> own = new ArrayList<>(); for (Object r : n.resources()) opened((Expression) r, own); collect(n.getBody(), own); for (ITypeBinding t : own) if (clauses(n).stream().noneMatch(c -> types(c).stream().anyMatch(x -> isBelow(t, x.resolveBinding())))) TryIntentions.add(t, all);
        for (CatchClause c : clauses(n)) collect(c.getBody(), all); if (n.getFinally() != null) collect(n.getFinally(), all); return false;
      }
    });
  }
  /** What opening and closing a resource throws. */
  private static void opened(Expression r, List<ITypeBinding> all) {
    collect(r, all); ITypeBinding t = r instanceof VariableDeclarationExpression d ? d.getType().resolveBinding() : Code.type(r); IMethodBinding close = close(t); if (close != null) add(close.getExceptionTypes(), all);
  }
  private static IMethodBinding close(ITypeBinding t) {
    if (t == null) return null; for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals("close") && m.getParameterTypes().length == 0) return m; IMethodBinding found = close(t.getSuperclass()); for (ITypeBinding up : t.getInterfaces()) if (found == null) found = close(up); return found;
  }

  // ---- what is opened
  private String opened(TryStatement n, int at) { return i.text((ASTNode) n.resources().get(at)); }
  /** try (a) { try (b) { … } } → try (a; b) { … } */
  private void merge(TryStatement n) {
    Block body = n.getBody(); if (body.statements().size() != 1 || !(body.statements().get(0) instanceof TryStatement inner) || inner.getFinally() != null || !n.resources().isEmpty() && !inner.catchClauses().isEmpty()) return;
    for (CatchClause c : clauses(n)) for (Type t : types(c)) for (CatchClause own : clauses(inner)) for (Type x : types(own)) if (isBelow(t.resolveBinding(), x.resolveBinding())) return; List<ITypeBinding> later = new ArrayList<>(); for (CatchClause own : clauses(inner)) collect(own.getBody(), later); if (later.stream().anyMatch(x -> clauses(n).stream().anyMatch(c -> types(c).stream().anyMatch(t -> isBelow(x, t.resolveBinding()))))) return; String in = i.indent(n), from = i.indent(inner);
    if (i.hasComment(body.getStartPosition(), inner.getBody().getStartPosition()) || i.hasComment(Code.end(inner), Code.end(body))) return; List<String> more = new ArrayList<>(); for (int k = 0; k < inner.resources().size(); k++) more.add(opened(inner, k)); String all = String.join("; ", more);
    i.offer("Merge nested 'try' statements", p -> {
      int at = n.resources().isEmpty() ? body.getStartPosition() : Code.end((ASTNode) n.resources().get(n.resources().size() - 1)); if (!more.isEmpty()) p.fix("", at, at, n.resources().isEmpty() ? "(" + all + ") " : "; " + all);
      StringBuilder out = new StringBuilder(i.block(inner.getBody(), in)); for (CatchClause c : clauses(inner)) out.append(" ").append(Intentions.moved(i.text(c), from, in)); p.fix("", body, out.toString());
    });
  }
  /** try (a; b) { … } → try (a) { try (b) { … } } */
  private void split(TryStatement n) {
    if (n.resources().size() < 2 || hidden(n)) return; String in = i.indent(n); i.offer("Split 'try' statement with multiple resources", p -> p.fix("", Code.end((ASTNode) n.resources().get(0)), Code.end(n.getBody()), ") " + i.block(nested(n, 1, in + i.step()), in)));
  }
  private String nested(TryStatement n, int at, String in) { return "try (" + opened(n, at) + ") " + (at == n.resources().size() - 1 ? i.block(n.getBody(), in) : i.block(nested(n, at + 1, in + i.step()), in)); }
  /** Whether a comment stands between the resources. */
  private boolean hidden(TryStatement n) { return i.hasComment(n.getStartPosition(), n.getBody().getStartPosition()); }
  /** try (a) { … } → a; try { … } finally { a.close(); } */
  private void closed(TryStatement n) {
    if (n.resources().isEmpty() || hidden(n)) return; String in = i.indent(n); boolean rest = !n.catchClauses().isEmpty() || n.getFinally() != null, held = !(n.getParent() instanceof Block);
    for (Object r : n.resources()) if (r instanceof VariableDeclarationExpression d) for (Object f : d.fragments()) held |= Code.isTaken(n.getParent(), ((VariableDeclarationFragment) f).getName().getIdentifier()); boolean isHeld = held;
    i.offer("Replace 'try-with-resources' with 'try finally'", p -> p.fix("", n.getStartPosition(), Code.end(n.getBody()), rest ? "try " + i.block(closing(n, 0, in + i.step()), in) : isHeld ? i.block(closing(n, 0, in + i.step()), in) : closing(n, 0, in)));
  }
  private String closing(TryStatement n, int at, String in) {
    Object r = n.resources().get(at); String name = r instanceof VariableDeclarationExpression d ? ((VariableDeclarationFragment) d.fragments().get(0)).getName().getIdentifier() : i.text((ASTNode) r), before = r instanceof VariableDeclarationExpression ? opened(n, at) + ";" + end + in : "";
    return before + "try " + (at == n.resources().size() - 1 ? i.block(n.getBody(), in) : i.block(closing(n, at + 1, in + i.step()), in)) + " finally " + i.block(name + ".close();", in);
  }
}
