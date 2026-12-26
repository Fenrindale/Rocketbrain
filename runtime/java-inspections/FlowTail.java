import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.eclipse.jdt.core.dom.*;

/** Methods that call themselves as their last step, and the loop that does the same. */
final class FlowTail {
  private final Report r; private final FlowCode c; private final FlowPurity purity;
  FlowTail(FlowCode code, FlowPurity purity) { c = code; r = code.r; this.purity = purity; }

  void method(MethodDeclaration m) {
    if (m.getBody() == null || m.isConstructor() || !r.on("TailRecursion")) return; IMethodBinding own = m.resolveBinding(); if (own == null) return; List<MethodInvocation> calls = new ArrayList<>(); boolean nothing = Code.isPrimitive(own.getReturnType(), "void");
    m.getBody().accept(new ASTVisitor() {
      private void add(Expression e) { if (Code.bare(e) instanceof MethodInvocation call && call.resolveMethodBinding() != null && call.resolveMethodBinding().getMethodDeclaration().isEqualTo(own) && LevelTypes.fits(call) && (call.getExpression() == null || Code.bare(call.getExpression()) instanceof ThisExpression || !isReplaced(own))) calls.add(call); }
      @Override public boolean visit(ReturnStatement n) {
        Expression e = Code.bare(n.getExpression()); if (e instanceof SwitchExpression s) { for (Object one : s.statements()) if (one instanceof YieldStatement y && y.isImplicit()) add(y.getExpression()); return true; }
        while (e instanceof InfixExpression i && FlowCode.rank(i) >= FlowCode.AND) e = Code.bare(last(i)); if (e != null) add(e); return true;
      }
      @Override public boolean visit(ExpressionStatement n) { if (nothing && (isEnd(n) || Code.after(n) instanceof ReturnStatement)) add(n.getExpression()); return true; }
      @Override public boolean visit(YieldStatement n) { if (nothing && Common.isArm(n) && isEnd(n)) add(n.getExpression()); return true; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    });
    if (calls.isEmpty()) return; String loop = new Turn(m, own, calls, nothing).made();
    for (MethodInvocation call : calls) { Report.Problem p = r.add("TailRecursion", call.getName(), "The method calls itself as its last step: a loop does the same without another call"); if (loop != null) p.fix("Replace tail recursion with iteration", m.getBody(), loop); }
  }
  /** Whether a class of this file has another method in its place. Then the object decides which one runs. */
  private boolean isReplaced(IMethodBinding own) {
    if ((own.getModifiers() & (Modifier.STATIC | Modifier.PRIVATE | Modifier.FINAL)) != 0) return false; boolean[] found = { false }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(MethodDeclaration n) { IMethodBinding b = n.resolveBinding(); found[0] |= b != null && b != own && b.getName().equals(own.getName()) && b.overrides(own); return !found[0]; } }); return found[0];
  }
  private static Expression last(InfixExpression e) { List<Expression> all = FlowCode.operands(e); return all.get(all.size() - 1); }
  /** Whether nothing of the method runs after a statement. */
  private static boolean isEnd(Statement s) {
    ASTNode up = s.getParent(); if (up instanceof SwitchStatement && FlowCode.isRule(s) || up instanceof IfStatement || up instanceof LabeledStatement || up instanceof SynchronizedStatement) return isEnd((Statement) up);
    if (up instanceof TryStatement t) return isEnd(t); if (up instanceof CatchClause k) return isEnd((Statement) k.getParent()); if (up instanceof SwitchStatement w) return w.statements().indexOf(s) == w.statements().size() - 1 && isEnd(w);
    return up instanceof MethodDeclaration || up instanceof Block b && b.statements().indexOf(s) == b.statements().size() - 1 && isEnd(b);
  }

  /** One method, written with a loop. */
  private final class Turn {
    private final MethodDeclaration m; private final IMethodBinding own; private final List<MethodInvocation> calls; private final boolean nothing; private final List<SingleVariableDeclaration> given = new ArrayList<>(); private final Set<String> taken = new HashSet<>(); private final Set<Statement> steps = new HashSet<>();
    // What is replaced in the text of the method: the place where it starts, its end and the new text.
    private record Part(int end, String text) { } private final TreeMap<Integer, Part> parts = new TreeMap<>(), names = new TreeMap<>(); private String other, label; private boolean far, fits = true;
    Turn(MethodDeclaration m, IMethodBinding own, List<MethodInvocation> calls, boolean nothing) { this.m = m; this.own = own; this.calls = calls; this.nothing = nothing; for (Object p : m.parameters()) given.add((SingleVariableDeclaration) p); }

    String made() {
      if (m.isVarargs()) return null; for (SingleVariableDeclaration p : given) if (Modifier.isFinal(p.getModifiers())) return null; label = m.getName().getIdentifier(); boolean[] twice = { false }; m.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { taken.add(n.getIdentifier()); twice[0] |= n.getLocationInParent() == LabeledStatement.LABEL_PROPERTY && n.getIdentifier().equals(label); return false; } }); if (twice[0]) label = free(label); Set<Integer> changed = new HashSet<>(); boolean elsewhere = false;
      for (MethodInvocation call : calls) {
        Statement s = statement(call); if (s == null || isGuarded(s)) return null; steps.add(s); elsewhere |= isElsewhere(call); if (Modifier.isStatic(own.getModifiers()) && call.getExpression() != null && Code.variable(Code.bare(call.getExpression())) != null) return null;
        for (int i = 0; i < given.size(); i++) if (!isKept(call, i)) { changed.add(i); ITypeBinding from = Code.type((Expression) call.arguments().get(i)), to = given.get(i).resolveBinding() == null ? null : given.get(i).resolveBinding().getType(); if (from == null || to == null || !from.isAssignmentCompatible(to)) return null; }
      }
      for (int i : changed) if (isShared(given.get(i))) return null; if (elsewhere && !turnAway()) return null;
      boolean open = nothing && completes(m.getBody()); for (MethodInvocation call : calls) { step(call, open); if (!fits) return null; }
      return whole(open);
    }
    private Statement statement(MethodInvocation call) { ASTNode n = call; while (!(n instanceof Statement)) { if (n instanceof SwitchExpression) return null; n = n.getParent(); } return n instanceof YieldStatement && !Common.isArm(n) ? null : (Statement) n; }
    /** In a "try" the inner call would run before what stands in "finally" or "catch". */
    private boolean isGuarded(Statement s) { for (ASTNode n = s; n != m; n = n.getParent()) if (n.getParent() instanceof TryStatement t && (n == t.getBody() || t.getFinally() != null)) return true; return false; }
    private boolean isKept(MethodInvocation call, int i) { return Code.bare((Expression) call.arguments().get(i)) instanceof SimpleName n && Code.variable(n) == given.get(i).resolveBinding(); }
    private boolean isElsewhere(MethodInvocation call) { return !Modifier.isStatic(own.getModifiers()) && call.getExpression() != null && !(Code.bare(call.getExpression()) instanceof ThisExpression); }
    /** A variable that a lambda, a class or a "when" uses must keep its value. */
    private boolean isShared(SingleVariableDeclaration p) {
      for (SimpleName use : Code.uses(m.getBody(), p.resolveBinding())) for (ASTNode n = use; n != m; n = n.getParent()) if (n instanceof LambdaExpression || n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration || n instanceof SwitchCase || n.getLocationInParent() == TryStatement.RESOURCES2_PROPERTY) return true; return false;
    }

    /** The object that the method works on becomes a variable. */
    private boolean turnAway() {
      ITypeBinding in = own.getDeclaringClass(); if (Modifier.isSynchronized(m.getModifiers()) || in.isAnonymous()) return false; for (MethodInvocation call : calls) if (isElsewhere(call)) { if (!isOwn(Code.type(call.getExpression()), in)) return false; }
      other = !taken.contains("other") ? "other" : !taken.contains("result") ? "result" : free("other"); m.getBody().accept(new ASTVisitor() {
        private boolean isMine(IBinding b, ITypeBinding from) { return b != null && !Modifier.isStatic(b.getModifiers()) && from != null && in.getErasure().isSubTypeCompatible(from.getErasure()); }
        @Override public boolean visit(ThisExpression n) { if (n.getQualifier() == null || n.getQualifier().resolveTypeBinding() != null && n.getQualifier().resolveTypeBinding().getErasure().isEqualTo(in.getErasure())) names.put(n.getStartPosition(), new Part(Code.end(n), other)); return false; }
        @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && v.isField() && isBare(n) && isMine(v, v.getDeclaringClass())) names.put(n.getStartPosition(), new Part(n.getStartPosition(), other + ".")); return false; }
        @Override public boolean visit(MethodInvocation n) { IMethodBinding b = n.resolveMethodBinding(); if (n.getExpression() == null && b != null && isMine(b, b.getDeclaringClass())) names.put(n.getStartPosition(), new Part(n.getStartPosition(), other + ".")); return true; }
        @Override public boolean visit(LambdaExpression n) { fits = false; return false; } @Override public boolean visit(AnonymousClassDeclaration n) { fits = false; return false; } @Override public boolean visit(TypeDeclarationStatement n) { fits = false; return false; }
        @Override public boolean visit(SuperMethodInvocation n) { fits = false; return false; } @Override public boolean visit(SuperFieldAccess n) { fits = false; return false; } @Override public boolean visit(SuperMethodReference n) { fits = false; return false; }
        @Override public boolean visit(ClassInstanceCreation n) { ITypeBinding t = Code.type(n); fits &= n.getExpression() != null || t != null && (!t.isMember() || Modifier.isStatic(t.getErasure().getModifiers())); return true; }
      }); return fits;
    }
    /** Whether an object of a type is one of the class, with the same types between the angle brackets. */
    private boolean isOwn(ITypeBinding t, ITypeBinding in) {
      if (t == null) return false; if (t.getErasure().isEqualTo(in.getErasure())) { for (int i = 0; i < t.getTypeArguments().length; i++) if (!t.getTypeArguments()[i].isEqualTo(in.getTypeParameters()[i])) return false; return true; }
      if (isOwn(t.getSuperclass(), in)) return true; for (ITypeBinding up : t.getInterfaces()) if (isOwn(up, in)) return true; return false;
    }
    private boolean isBare(SimpleName n) { StructuralPropertyDescriptor role = n.getLocationInParent(); return role != QualifiedName.NAME_PROPERTY && role != FieldAccess.NAME_PROPERTY && role != SuperFieldAccess.NAME_PROPERTY; }
    private String free(String name) { int i = 1; while (!taken.add(name + i)) i++; return name + i; }

    /** Puts the assignments of the parameters in the place of a call. */
    private void step(MethodInvocation call, boolean open) {
      Statement s = statement(call); List<String> all = new ArrayList<>(); int at = s.getStartPosition();
      if (s instanceof ReturnStatement back) for (Expression e = Code.bare(back.getExpression()); e != call; e = Code.bare(last((InfixExpression) e))) {
        List<Expression> before = FlowCode.operands((InfixExpression) e); before = before.subList(0, before.size() - 1); int from = before.get(0).getStartPosition(), to = Code.end(before.get(before.size() - 1)); boolean both = FlowCode.is(e, InfixExpression.Operator.CONDITIONAL_AND);
        all.add(both ? "if (" + named().not(before, InfixExpression.Operator.CONDITIONAL_AND) + ") return false;" : "if (" + text(from, to, names) + ") return true;");
      }
      give(call, all); if (!fits) return; Statement next = Code.after(s); boolean leaves = nothing && next instanceof ReturnStatement; if (leaves) parts.put(next.getStartPosition(), new Part(Code.end(next), jump(s))); else if (open || !isEnd(s)) all.add(jump(s));
      int[] kept = new int[call.arguments().size() * 2]; for (int i = 0; i < call.arguments().size(); i++) { kept[2 * i] = ((ASTNode) call.arguments().get(i)).getStartPosition(); kept[2 * i + 1] = Code.end((ASTNode) call.arguments().get(i)); } String notes = c.ahead(at, at, c.tail(s), kept), text = notes + String.join(r.line(at), all);
      if (FlowCode.isListed(s)) { if (text.isEmpty()) while (at > 0 && Character.isWhitespace(r.text.charAt(at - 1))) at--; parts.put(at, new Part(c.tail(s), text)); return; }
      String deeper = r.line(at) + c.step(at); parts.put(at, new Part(c.tail(s), all.isEmpty() && notes.isEmpty() ? "{ }" : "{" + deeper + text.replace(r.line(at), deeper) + r.line(at) + "}"));
    }
    /** Writes conditions with the names that the loop has for them. */
    private FlowCode named() { return new FlowCode(r) { @Override String part(int from, int to) { return Turn.this.text(from, to, names); } }; }
    private String jump(Statement s) { for (ASTNode n = s; n != m; n = n.getParent()) if (Code.isLoop(n)) { far = true; return "continue " + label + ";"; } return "continue;"; }

    /** The new values of the parameters, in an order in which none is lost before another needs it. */
    private void give(MethodInvocation call, List<String> all) {
      Map<Integer, Expression> open = new TreeMap<>(); List<Integer> order = new ArrayList<>(), loud = new ArrayList<>(); Map<IVariableBinding, String> old = new HashMap<>(); boolean sets = false, quiet = true; for (int i = 0; i < given.size(); i++) if (!isKept(call, i)) { Expression e = (Expression) call.arguments().get(i); open.put(i, e); sets |= FlowCode.sets(e); if (!purity.isPure(e)) loud.add(i); }
      for (Map.Entry<Integer, Expression> one : open.entrySet()) quiet &= loud.contains(one.getKey()) || isLocal(one.getValue()); Set<Integer> asked = new HashSet<>(open.keySet()); if (sets && open.size() > 1) { fits = false; return; }
      while (!open.isEmpty()) {
        int first = -1; boolean round = false; List<Integer> back = new ArrayList<>(open.keySet()); java.util.Collections.reverse(back);
        for (int i : back) { Set<Integer> ring = users(i, open, old); if (ring.isEmpty()) { first = i; break; } boolean closed = true; for (int j : ring) closed &= users(j, open, old).contains(i); if (closed) { ring.add(i); first = java.util.Collections.min(ring); round = true; break; } }
        SingleVariableDeclaration p = given.get(first); String name = p.getName().getIdentifier(); if (round) { String kept = free(name); all.add(r.text(p.getType()) + "[]".repeat(p.getExtraDimensions()) + " " + kept + " = " + name + ";"); old.put(p.resolveBinding(), kept); }
        all.add(name + " = " + text(open.remove(first), old) + ";"); order.add(first);
      }
      List<Integer> heard = new ArrayList<>(order); heard.retainAll(loud); if (heard.size() > 1 && !order.equals(new ArrayList<>(new java.util.TreeSet<>(order))) || loud.size() == 1 && !quiet) { fits = false; return; }
      if (other == null || call.getExpression() == null || Code.bare(call.getExpression()) instanceof ThisExpression) return; Expression to = Code.bare(call.getExpression()); for (int i : asked) if (!Code.uses(to, given.get(i).resolveBinding()).isEmpty()) fits = false; if (!purity.isPure(to) && (!loud.isEmpty() || !quiet)) fits = false; all.add(other + " = " + text(to, Map.of()) + ";");
    }
    /** All that need the old value of a parameter, and all that need theirs. */
    private Set<Integer> users(int of, Map<Integer, Expression> open, Map<IVariableBinding, String> old) {
      Set<Integer> found = new HashSet<>(); List<Integer> next = new ArrayList<>(List.of(of)); while (!next.isEmpty()) { IVariableBinding v = given.get(next.remove(0)).resolveBinding(); if (old.containsKey(v)) continue; for (Map.Entry<Integer, Expression> one : open.entrySet()) if (one.getKey() != of && !found.contains(one.getKey()) && !Code.uses(one.getValue(), v).isEmpty()) { found.add(one.getKey()); next.add(one.getKey()); } } return found;
    }
    /** Whether only variables of the method and numbers are used. */
    private boolean isLocal(Expression e) { boolean[] local = { true }; e.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { local[0] &= !(n instanceof MethodInvocation || n instanceof ArrayAccess || n instanceof SuperMethodInvocation || n instanceof SimpleName s && Code.variable(s) != null && Code.variable(s).isField()); } }); return local[0]; }
    private String text(Expression e, Map<IVariableBinding, String> old) { TreeMap<Integer, Part> all = new TreeMap<>(names); old.forEach((v, name) -> { for (SimpleName use : Code.uses(e, v)) all.put(use.getStartPosition(), new Part(Code.end(use), name)); }); return text(e.getStartPosition(), Code.end(e), all); }
    private String text(int from, int to, TreeMap<Integer, Part> all) { StringBuilder out = new StringBuilder(); for (Map.Entry<Integer, Part> one : all.subMap(from, to).entrySet()) { if (one.getKey() < from) continue; out.append(r.text, from, one.getKey()).append(one.getValue().text()); from = one.getValue().end(); } return out.append(r.text, from, to).toString(); }

    private String whole(boolean open) {
      for (Map.Entry<Integer, Part> one : names.entrySet()) { Map.Entry<Integer, Part> in = parts.floorEntry(one.getKey()); if (in == null || in.getValue().end() <= one.getKey()) parts.put(one.getKey(), one.getValue()); } int from = m.getBody().getStartPosition(); String own = text(from + 1, Code.end(m.getBody()) - 1, parts).stripTrailing(), line = r.line(m.getName().getStartPosition()), step = c.step(from), in = line + step;
      StringBuilder out = new StringBuilder("{"); if (other != null) { List<String> of = new ArrayList<>(); for (ITypeBinding t : this.own.getDeclaringClass().getTypeParameters()) of.add(t.getName()); out.append(in).append(this.own.getDeclaringClass().getErasure().getName()).append(of.isEmpty() ? "" : "<" + String.join(", ", of) + ">").append(' ').append(other).append(" = this;"); } if (far) out.append(in).append(label).append(':'); out.append(in).append("while (true) {");
      if (own.indexOf('\n') < 0 && !own.isEmpty()) own = line + step + own.strip(); return out.append(own.replaceAll("\n(?!\r?\n)", "\n" + step)).append(open ? in + step + "return;" : "").append(in).append('}').append(line).append('}').toString();
    }

    /** Whether the end of a statement can be reached when the calls lead back to the start. */
    private boolean completes(ASTNode s) {
      if (steps.contains(s)) return false; if (s instanceof Block b) return all(b.statements()); if (s instanceof IfStatement i) return i.getElseStatement() == null || completes(i.getThenStatement()) || completes(i.getElseStatement());
      if (s instanceof LabeledStatement l) return completes(l.getBody()) || isLeft(l.getBody(), l.getLabel().getIdentifier()); if (s instanceof SynchronizedStatement y) return completes(y.getBody()); if (s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof BreakStatement || s instanceof ContinueStatement || s instanceof YieldStatement && !Common.isArm(s)) return false;
      if (s instanceof WhileStatement w) return !Boolean.TRUE.equals(Code.truth(w.getExpression())) || isLeft(w.getBody(), null); if (s instanceof DoStatement d) return !Boolean.TRUE.equals(Code.truth(d.getExpression())) || isLeft(d.getBody(), null); if (s instanceof ForStatement f) return f.getExpression() != null && !Boolean.TRUE.equals(Code.truth(f.getExpression())) || isLeft(f.getBody(), null);
      if (s instanceof TryStatement t) { if (t.getFinally() != null && !completes(t.getFinally())) return false; boolean ends = completes(t.getBody()); for (Object k : t.catchClauses()) ends |= completes(((CatchClause) k).getBody()); return ends; }
      if (!(s instanceof SwitchStatement w)) return true; boolean usual = false, rules = false, ends = false; List<Statement> group = new ArrayList<>(); for (Object one : w.statements()) if (one instanceof SwitchCase k) { usual |= k.isDefault(); rules |= k.isSwitchLabeledRule(); if (rules) group.clear(); else if (!group.isEmpty() && !all(group)) group.clear(); } else { group.add((Statement) one); if (rules) ends |= completes((Statement) one); }
      return !usual || ends || !rules && all(group) || isLeft(w, null);
    }
    private boolean all(List<?> list) { for (Object one : list) if (!completes((ASTNode) one)) return false; return true; }
    /** Whether a "break" leaves a loop, a switch or a labelled statement. */
    private boolean isLeft(Statement body, String label) {
      boolean[] left = { false }; body.accept(new ASTVisitor() {
        private int deep = body instanceof SwitchStatement ? -1 : 0; private boolean is(ASTNode n) { return Code.isLoop(n) || n instanceof SwitchStatement; } @Override public void preVisit(ASTNode n) { if (is(n)) deep++; } @Override public void postVisit(ASTNode n) { if (is(n)) deep--; }
        @Override public boolean visit(BreakStatement n) { left[0] |= n.getLabel() == null ? label == null && deep == 0 : n.getLabel().getIdentifier().equals(label); return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
      }); return left[0];
    }
  }
}
