import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Lists, sets and maps that have a shorter method for what is asked, and those that never change once they are made. */
final class ExpressionCollections extends ASTVisitor {
  private static final String ENDS = "SequencedCollectionMethodCanBeUsed", FIXED = "Java9CollectionFactory";
  private final Report r; private final ExpressionText texts; private final ExpressionValues values; private final boolean ends, fixed;
  ExpressionCollections(Report report, ExpressionText texts, ExpressionValues values) { r = report; this.texts = texts; this.values = values; ends = r.level >= 21 && r.on(ENDS); fixed = r.level >= 9 && r.on(FIXED); }

  @Override public boolean visit(MethodInvocation n) {
    if (ends && n.getExpression() != null && !(Code.bare(n.getExpression()) instanceof ThisExpression)) switch (n.getName().getIdentifier()) { case "get", "remove", "add" -> end(n, n.getName(), n.getExpression(), n.arguments()); case "next" -> next(n); default -> { } }
    if (fixed) switch (n.getName().getIdentifier()) { case "unmodifiableList", "unmodifiableSet", "unmodifiableMap" -> { if (n.arguments().size() == 1 && Code.calls(n, "java.util.Collections", n.getName().getIdentifier())) fixed(n, n.getName().getIdentifier().substring(12)); } default -> { } }
    return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { if (ends) switch (n.getName().getIdentifier()) { case "get", "remove", "add" -> end(n, n.getName(), null, n.arguments()); default -> { } } return true; }

  // ---- list.get(0), list.remove(list.size() - 1), list.add(0, value)
  private void end(Expression n, SimpleName name, Expression list, List<?> arguments) {
    String own = name.getIdentifier(); boolean add = own.equals("add"); if (arguments.size() != (add ? 2 : 1) || !isOf(n, own, "java.util.List")) return; Expression index = (Expression) arguments.get(0); if (!Code.isPrimitive(Code.type(index), "int")) return;
    boolean first = isZero(index); if (first ? isAmongOthers(n, own, list) : add || !isLast(index, n, list)) return; String now = own + (first ? "First" : "Last");
    // Only the number goes: a comment beside it stays.
    int to = add ? r.text.indexOf(",", afterComments(Code.end(index))) + 1 : Code.end(index); while (add && r.text.charAt(to) == ' ') to++;
    texts.put(r.add(ENDS, name, "'" + now + "()' says this without an index").fix("Replace with '" + now + "()'", name, now), "Replace with '" + now + "()'", index, index.getStartPosition(), to, "");
  }
  private static boolean isOf(Expression call, String name, String type) { return call instanceof SuperMethodInvocation s ? s.resolveMethodBinding() != null && Code.isA(s.resolveMethodBinding().getDeclaringClass(), type) : Code.calls(call, type, name); }
  private int afterComments(int at) { for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (c.getStartPosition() >= at && r.text(at, c.getStartPosition()).isBlank()) at = Code.end(c); } return at; }
  private boolean isZero(Expression e) { return e.resolveConstantExpressionValue() instanceof Integer i && i == 0 && !(r.on(ENDS + ".m_ignoreExpressionsContainingConstants") && isNamed(e)); }
  private static boolean isNamed(Expression e) { boolean[] named = { false }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { named[0] = true; return false; } }); return named[0]; }
  private static boolean isLast(Expression e, Expression call, Expression list) {
    if (!(Code.bare(e) instanceof InfixExpression i) || i.getOperator() != InfixExpression.Operator.MINUS || i.hasExtendedOperands() || !(Code.bare(i.getRightOperand()).resolveConstantExpressionValue() instanceof Integer one) || one != 1) return false; Expression size = Code.bare(i.getLeftOperand());
    if (call instanceof SuperMethodInvocation s) return size instanceof SuperMethodInvocation own && own.getName().getIdentifier().equals("size") && own.arguments().isEmpty() && Code.same(s.getQualifier(), own.getQualifier()) | s.getQualifier() == own.getQualifier();
    return size instanceof MethodInvocation own && own.getName().getIdentifier().equals("size") && own.arguments().isEmpty() && own.getExpression() != null && Code.same(own.getExpression(), list);
  }
  /** Whether the code right around takes other places of the same list too: then the index says more than a name. */
  private static boolean isAmongOthers(Expression call, String name, Expression list) {
    boolean[] found = { false }; ASTVisitor search = new ASTVisitor() {
      @Override public boolean visit(MethodInvocation n) { if (n.getExpression() != null && list != null && ExpressionText.same(n.getExpression(), list)) look(n.getName(), n.arguments()); return !found[0]; }
      @Override public boolean visit(SuperMethodInvocation n) { if (list == null) look(n.getName(), n.arguments()); return !found[0]; }
      private void look(SimpleName own, List<?> given) { if (own.getIdentifier().equals(name) && !given.isEmpty() && Code.bare((Expression) given.get(0)) instanceof NumberLiteral i && i.resolveConstantExpressionValue() instanceof Integer at && at > 0) found[0] = true; }
    };
    ASTNode at = call; while (!(at.getParent() instanceof Block || at.getParent() instanceof SwitchStatement || at.getParent() instanceof SwitchExpression) && !(at.getParent() instanceof LambdaExpression) && !(at.getParent() instanceof BodyDeclaration)) at = at.getParent();
    // The value of a field, or of a lambda, stands alone.
    if (at.getParent() instanceof LambdaExpression || at.getParent() instanceof BodyDeclaration) return false;
    List<List<ASTNode>> all = steps(at.getParent()); int own = -1; for (int i = 0; i < all.size(); i++) if (all.get(i).contains(at)) own = i; if (own < 0) { at.accept(search); return found[0]; }
    for (int i = Math.max(0, own - 2); i <= Math.min(all.size() - 1, own + 2) && !found[0]; i++) for (ASTNode one : all.get(i)) one.accept(search); return found[0];
  }
  /** The steps of a block, or of a switch, where "case 1 -&gt; …" is one. */
  private static List<List<ASTNode>> steps(ASTNode around) {
    List<List<ASTNode>> all = new ArrayList<>(); boolean rule = false;
    for (Object item : around instanceof Block b ? b.statements() : around instanceof SwitchStatement s ? s.statements() : around instanceof SwitchExpression s ? s.statements() : List.of()) { if (rule) all.get(all.size() - 1).add((ASTNode) item); else all.add(new ArrayList<>(List.of((ASTNode) item))); rule = item instanceof SwitchCase c && c.isSwitchLabeledRule(); } return all;
  }

  // ---- list.iterator().next()
  private void next(MethodInvocation n) {
    Expression i = Code.bare(n.getExpression()); if (!n.arguments().isEmpty()) return; int from;
    if (i instanceof SuperMethodInvocation s) { if (!s.getName().getIdentifier().equals("iterator") || !s.arguments().isEmpty() || !isOf(s, "iterator", "java.util.SequencedCollection")) return; from = s.getName().getStartPosition(); }
    else { Expression list = Code.receiver(i); if (list == null || !Code.calls(i, "java.util.Collection", "iterator") || Code.bare(list) instanceof ThisExpression || !Code.isA(Code.type(list), "java.util.SequencedCollection")) return; from = Code.end(list); }
    Report.Problem problem = r.add(ENDS, n.getName(), "'getFirst()' says this without an iterator"); if (i instanceof SuperMethodInvocation) problem.fix("Replace with 'getFirst()'", from, Code.end(n.getName()), "getFirst");
    else problem.fix("Replace with 'getFirst()'", from, Code.end(i), "").fix("Replace with 'getFirst()'", n.getName(), "getFirst");
  }

  // ---- Collections.unmodifiableList(Arrays.asList("a", "b"))
  private void fixed(MethodInvocation n, String kind) {
    Expression made = Code.bare(Code.argument(n, 0)); boolean map = kind.equals("Map"); List<Expression> content = content(made, kind, true); List<Statement> gone = new ArrayList<>(); VariableDeclarationFragment built = null;
    if (content == null && made instanceof ClassInstanceCreation c && c.arguments().size() == 1 && isUsual(c, kind)) { copied(n, c, kind); return; }
    if (content == null && made instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && !v.isField()) { content = built(n, s, v, kind, gone); if (content != null) built = (VariableDeclarationFragment) r.unit.findDeclaringNode(v); }
    if (content == null || !content.stream().allMatch(values::isPresent) || !kind.equals("List") && isDouble(content, map ? 2 : 1) || r.on(FIXED + ".IGNORE_NON_CONSTANT") && !content.stream().allMatch(ExpressionCollections::isConstant)) return;
    boolean pairs = map && content.size() > 20; if (pairs && !r.on(FIXED + ".SUGGEST_MAP_OF_ENTRIES")) return; StringBuilder out = new StringBuilder("~java.util." + kind + (pairs ? ".ofEntries(" : ".of(")); String name = "Replace with '" + kind + (pairs ? ".ofEntries" : ".of") + "()' call";
    for (int i = 0; i < content.size(); i++) out.append(i == 0 ? "" : ", ").append(pairs && i % 2 == 0 ? "~java.util.Map.entry(" : "").append(r.text(content.get(i))).append(pairs && i % 2 == 1 ? ")" : "");
    // Values one after another keep what is written between them.
    String text = !map && content.size() > 1 && content.get(0).getParent() == content.get(1).getParent() ? "~java.util." + kind + ".of(" + r.text(content.get(0).getStartPosition(), Code.end(content.get(content.size() - 1))) + ")" : out + ")";
    Report.Problem problem = r.add(FIXED, n.getName(), "'" + kind + (pairs ? ".ofEntries" : ".of") + "()' makes the same in one step"); if (built == null) { texts.put(problem, name, n, text); return; }
    int at = ExpressionText.anchor(n).getStartPosition(); StringBuilder left = new StringBuilder(); List<ASTNode> all = new ArrayList<>(gone); all.add(n);
    for (ASTNode one : all) for (Comment c : texts.lost(one.getStartPosition(), Code.end(one), text)) left.append(r.text(c)).append(r.line(at)); if (!left.isEmpty()) problem.fix(name, at, at, left.toString());
    problem.fix(name, n, text); for (Statement one : gone) remove(problem, name, one); remove(problem, name, built, n);
  }
  private void copied(MethodInvocation n, ClassInstanceCreation c, String kind) {
    Expression from = (Expression) c.arguments().get(0); if (r.level < 10 || r.on(FIXED + ".IGNORE_NON_CONSTANT") || !Code.isA(Code.type(from), kind.equals("Map") ? "java.util.Map" : "java.util.Collection") || content(from, "List", false) != null || Code.calls(Code.bare(from), "java.util.Arrays", "asList")) return;
    texts.put(r.add(FIXED, n.getName(), "'" + kind + ".copyOf()' makes the same in one step"), "Replace with '" + kind + ".copyOf()' call", n, "~java.util." + kind + ".copyOf(" + r.text(from) + ")");
  }
  private static boolean isUsual(ClassInstanceCreation c, String kind) { return c.getAnonymousClassDeclaration() == null && Code.is(Code.type(c), kind.equals("List") ? "java.util.ArrayList" : kind.equals("Set") ? "java.util.HashSet" : "java.util.HashMap"); }

  /** The values of a collection that is made in one expression. outer: it is what can't be changed later. */
  private static List<Expression> content(Expression e, String kind, boolean outer) {
    e = Code.bare(e); boolean list = kind.equals("List");
    if (list && Code.calls(e, "java.util.Arrays", "asList")) return arguments(e);
    if (!outer) return null; if (e instanceof MethodInvocation m && m.getName().getIdentifier().equals("collect") && m.arguments().size() == 1 && Code.calls(Code.argument(m, 0), "java.util.stream.Collectors", "to" + kind) && Code.calls(Code.bare(m.getExpression()), "java.util.stream.Stream", "of")) return arguments(Code.bare(m.getExpression()));
    if (!(e instanceof ClassInstanceCreation c)) return null; if (c.arguments().size() == 1 && !kind.equals("Map") && isUsual(c, kind)) return content((Expression) c.arguments().get(0), "List", false); AnonymousClassDeclaration body = c.getAnonymousClassDeclaration();
    if (body == null || !c.arguments().isEmpty() || Code.type(c) == null || !Code.is(Code.type(c).getSuperclass(), list ? "java.util.ArrayList" : kind.equals("Set") ? "java.util.HashSet" : "java.util.HashMap") || body.bodyDeclarations().size() != 1 || !(body.bodyDeclarations().get(0) instanceof Initializer i)) return null;
    List<Expression> all = new ArrayList<>(); for (Object item : i.getBody().statements()) if (!take((Statement) item, kind, null, all)) return null; return all;
  }
  private static List<Expression> arguments(Expression call) { List<Expression> all = new ArrayList<>(); for (Object item : ((MethodInvocation) call).arguments()) all.add((Expression) item); return all; }
  /** Takes the values of "list.add(value);" or "map.put(key, value);". Without a variable the new object calls itself. */
  private static boolean take(Statement s, String kind, IVariableBinding on, List<Expression> into) {
    if (!(Code.expression(s) instanceof MethodInvocation m) || !m.getName().getIdentifier().equals(kind.equals("Map") ? "put" : "add") || m.arguments().size() != (kind.equals("Map") ? 2 : 1)) return false; Expression to = m.getExpression(); if (on == null ? to != null && !(to instanceof ThisExpression) : !(Code.bare(to) instanceof SimpleName n && on.isEqualTo(n.resolveBinding()))) return false; into.addAll(arguments(m)); return true;
  }
  /** The values of a local variable that is filled right before and nowhere else used. */
  private static List<Expression> built(MethodInvocation n, SimpleName use, IVariableBinding v, String kind, List<Statement> gone) {
    if (!(((CompilationUnit) n.getRoot()).findDeclaringNode(v) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof VariableDeclarationStatement made) || !(Code.bare(f.getInitializer()) instanceof ClassInstanceCreation c) || !isUsual(c, kind) || c.arguments().size() > 1 || c.arguments().size() == 1 && !Code.isPrimitive(Code.type((Expression) c.arguments().get(0)), "int")) return null;
    ASTNode at = n; while (!(at instanceof Statement)) { if (at == null || at instanceof LambdaExpression || at instanceof BodyDeclaration) return null; at = at.getParent(); } List<Expression> all = new ArrayList<>(); Statement one = Code.after(made); for (; one != null && take(one, kind, v, all); one = Code.after(one)) gone.add(one); if (one != at || Code.isLoop(at)) return null;
    boolean itself = Code.outmost(n).getParent() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && a.getParent() == at && Code.bare(a.getLeftHandSide()) instanceof SimpleName to && v.isEqualTo(to.resolveBinding()); int uses = 0; for (SimpleName s : Code.uses(made.getParent(), v)) if (s != use && (!itself || s.getStartPosition() <= Code.end(at))) uses++;
    return uses == gone.size() + (itself ? 1 : 0) ? all : null;
  }
  /** The same constant twice: such a set or map can't be made this way. */
  private static boolean isDouble(List<Expression> all, int step) { Set<Object> seen = new HashSet<>(); for (int i = 0; i < all.size(); i += step) { Object value = all.get(i).resolveConstantExpressionValue(); if (value != null && !seen.add(value)) return true; } return false; }
  private static boolean isConstant(Expression e) { e = Code.bare(e); if (e.resolveConstantExpressionValue() != null || e instanceof TypeLiteral) return true; IVariableBinding v = Code.variable(e); return v != null && v.isEnumConstant(); }

  /** The declaration goes, or only its value when the variable gets the new one. */
  private void remove(Report.Problem problem, String name, VariableDeclarationFragment f, MethodInvocation n) {
    VariableDeclarationStatement made = (VariableDeclarationStatement) f.getParent(); if (Code.outmost(n).getParent() instanceof Assignment) { boolean itself = Code.uses(made.getParent(), f.resolveBinding()).stream().anyMatch(Code::isWritten); if (itself) { problem.fix(name, Code.end(f.getName()), Code.end(f), ""); return; } }
    if (made.fragments().size() == 1) { remove(problem, name, made); return; } int at = made.fragments().indexOf(f); ASTNode beside = (ASTNode) made.fragments().get(at == 0 ? 1 : at - 1); problem.fix(name, at == 0 ? f.getStartPosition() : Code.end(beside), at == 0 ? beside.getStartPosition() : Code.end(f), "");
  }
  /** Takes a statement away with the break behind it, but not what is said beside it. */
  private void remove(Report.Problem problem, String name, Statement s) {
    int from = s.getStartPosition(), to = Code.end(s); while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t')) to++; boolean alone = to < r.text.length() && (r.text.charAt(to) == '\r' || r.text.charAt(to) == '\n'); if (!alone) { problem.fix(name, s, ""); return; }
    if (r.text.charAt(to) == '\r') to++; if (to < r.text.length() && r.text.charAt(to) == '\n') to++; while (from > 0 && (r.text.charAt(from - 1) == ' ' || r.text.charAt(from - 1) == '\t')) from--; problem.fix(name, from, to, "");
  }
}
