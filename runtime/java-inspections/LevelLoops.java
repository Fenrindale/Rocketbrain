import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;

/** Loops that a call of a collection or a string builder replaces. */
final class LevelLoops {
  private final Report r;
  LevelLoops(Report report) { r = report; }

  /** for (int i = from; i < to; i++), or the same backwards: from the first number to the one before the last. */
  record Counted(IVariableBinding counter, Expression from, Expression to, int more, boolean down) {}
  static Counted counted(ForStatement n) {
    if (n.initializers().size() != 1 || n.updaters().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() != 1 || !(Code.bare(n.getExpression()) instanceof InfixExpression test) || test.hasExtendedOperands()) return null; VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); IVariableBinding i = f.resolveBinding(); if (i == null || f.getInitializer() == null || !Code.isPrimitive(i.getType(), "int")) return null;
    int step = step((Expression) n.updaters().get(0), i); if (step == 0) return null; Expression left = test.getLeftOperand(), right = test.getRightOperand(); String sign = test.getOperator().toString(); if (LevelHelp.isSame(i, Code.own(right))) { Expression swap = left; left = right; right = swap; sign = switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; }; }
    if (!LevelHelp.isSame(i, Code.own(left)) || !Code.uses(right, i).isEmpty() || !Code.isPrimitive(Code.type(right), "int") && !Code.isPrimitive(Code.type(right), "short") && !Code.isPrimitive(Code.type(right), "char") && !Code.isPrimitive(Code.type(right), "byte") && !Code.is(Code.type(right), "java.lang.Integer")) return null;
    if (step > 0) return sign.equals("<") || sign.equals("!=") ? new Counted(i, f.getInitializer(), right, 0, false) : sign.equals("<=") ? new Counted(i, f.getInitializer(), right, 1, false) : null;
    return sign.equals(">") || sign.equals("!=") ? new Counted(i, right, f.getInitializer(), 0, true) : sign.equals(">=") ? new Counted(i, right, f.getInitializer(), 1, true) : null;
  }
  /** One for i++, i += 1 and i = i + 1, minus one the other way, zero for anything else. */
  private static int step(Expression e, IVariableBinding i) {
    e = Code.bare(e); if (e instanceof PostfixExpression p) return !LevelHelp.isSame(i, Code.own(p.getOperand())) ? 0 : p.getOperator() == PostfixExpression.Operator.INCREMENT ? 1 : -1; if (e instanceof PrefixExpression p) return !LevelHelp.isSame(i, Code.own(p.getOperand())) ? 0 : p.getOperator() == PrefixExpression.Operator.INCREMENT ? 1 : p.getOperator() == PrefixExpression.Operator.DECREMENT ? -1 : 0;
    if (!(e instanceof Assignment a) || !LevelHelp.isSame(i, Code.own(a.getLeftHandSide()))) return 0; if (a.getOperator() == Assignment.Operator.PLUS_ASSIGN || a.getOperator() == Assignment.Operator.MINUS_ASSIGN) return !Code.isWholeValue(a.getRightHandSide(), 1) ? 0 : a.getOperator() == Assignment.Operator.PLUS_ASSIGN ? 1 : -1;
    if (a.getOperator() != Assignment.Operator.ASSIGN || !(Code.bare(a.getRightHandSide()) instanceof InfixExpression s) || s.hasExtendedOperands()) return 0; boolean plus = s.getOperator() == InfixExpression.Operator.PLUS, minus = s.getOperator() == InfixExpression.Operator.MINUS;
    return (plus || minus) && LevelHelp.isSame(i, Code.own(s.getLeftOperand())) && Code.isWholeValue(s.getRightOperand(), 1) || plus && LevelHelp.isSame(i, Code.own(s.getRightOperand())) && Code.isWholeValue(s.getLeftOperand(), 1) ? plus ? 1 : -1 : 0;
  }

  // ---- StringBuilder.repeat, String.repeat
  void repeat(ForStatement n) {
    if (!r.on("StringRepeatCanBeUsed") || r.level < 11 || !(Code.expression(Code.only(n.getBody())) instanceof MethodInvocation m) || !m.getName().getIdentifier().equals("append") || m.arguments().size() != 1) return; Counted c = counted(n); if (c == null) return; Expression to = m.getExpression(), text = (Expression) m.arguments().get(0); IVariableBinding builder = Code.variable(to); ITypeBinding type = Code.type(to), given = Code.type(text);
    if (builder == null || given == null || !Code.is(type, "java.lang.StringBuilder", "java.lang.StringBuffer") || !Code.uses(m, c.counter).isEmpty() || !isRepeatable(text) || !LevelHelp.isPure(c.from) || !LevelHelp.isPure(c.to)) return;
    boolean own = r.level >= 21; String name = own ? type.getName() + ".repeat()" : "String.repeat()", title = "Replace with '" + name + "'", times = times(c), code = text(text, given);
    r.add("StringRepeatCanBeUsed", n.getStartPosition(), n.getStartPosition() + 3, "'" + name + "' appends a text several times").fix(title, n, LevelHelp.kept(r, n, text) + r.text(to) + (own ? ".repeat(" + code + ", " + times + ");" : ".append(" + code + ".repeat(" + times + "));"));
  }
  private static boolean isRepeatable(Expression e) { e = Code.bare(e); if (e instanceof ClassInstanceCreation c) { if (c.getAnonymousClassDeclaration() != null) return false; for (Object item : c.arguments()) if (!LevelHelp.isPure((Expression) item)) return false; return true; } return LevelHelp.isPure(e); }
  private String text(Expression e, ITypeBinding type) {
    e = Code.bare(e); Object value = e.resolveConstantExpressionValue(); boolean literal = e instanceof NumberLiteral || e instanceof CharacterLiteral || e instanceof BooleanLiteral || e instanceof StringLiteral || e instanceof TextBlock; if (e instanceof CharacterLiteral c) { String s = c.getEscapedValue(); s = s.substring(1, s.length() - 1); return "\"" + (s.equals("\"") ? "\\\"" : s.equals("\\'") ? "'" : s) + "\""; }
    if (literal && !(value instanceof String)) return "\"" + value + "\""; if (value instanceof String || Code.is(type, "java.lang.String") && LevelHelp.isSure(e)) return e instanceof InfixExpression || e instanceof ConditionalExpression ? "(" + r.text(e) + ")" : r.text(e); return "String.valueOf(" + r.text(e) + ")";
  }
  private String times(Counted c) {
    Long from = Code.whole(c.from), to = Code.whole(c.to); long more = c.more - (from == null ? 0 : from); if (from != null && to != null && more != 0) return String.valueOf(Math.max(0, to + more)); Expression last = Code.bare(c.to);
    // n - 1 and one more is n.
    while (more != 0 && from != null && last instanceof InfixExpression i && !i.hasExtendedOperands() && (i.getOperator() == InfixExpression.Operator.PLUS || i.getOperator() == InfixExpression.Operator.MINUS) && Code.bare(i.getRightOperand()) instanceof NumberLiteral && Code.whole(i.getRightOperand()) != null) { long by = Code.whole(i.getRightOperand()); more += i.getOperator() == InfixExpression.Operator.PLUS ? by : -by; last = Code.bare(i.getLeftOperand()); }
    boolean wrap = last instanceof InfixExpression i && i.getOperator() != InfixExpression.Operator.PLUS && i.getOperator() != InfixExpression.Operator.MINUS && i.getOperator() != InfixExpression.Operator.TIMES && i.getOperator() != InfixExpression.Operator.DIVIDE || last instanceof ConditionalExpression || last instanceof Assignment; String most = r.text(last);
    boolean safe = from != null && more == 0 && (isCount(last) || to != null && to >= 0); if (wrap && (more != 0 || from == null)) most = "(" + most + ")"; if (from == null) { Expression low = Code.bare(c.from); most += " - " + (low instanceof InfixExpression ? "(" + r.text(low) + ")" : r.text(low)) + (more == 0 ? "" : " + " + more); } else if (more != 0) most += more < 0 ? " - " + -more : " + " + more;
    return safe || !r.on("StringRepeatCanBeUsed.ADD_MATH_MAX") ? most : "Math.max(0, " + most + ")";
  }
  /** A length or a size is never below zero, nor is the greater of zero and something. */
  private static boolean isCount(Expression e) { return Code.calls(e, "java.lang.Math", "max") && (Code.isWholeValue(Code.argument(e, 0), 0) || Code.isWholeValue(Code.argument(e, 1), 0)) || e instanceof QualifiedName q && q.getName().getIdentifier().equals("length") && q.getQualifier().resolveTypeBinding() != null && q.getQualifier().resolveTypeBinding().isArray() || e instanceof FieldAccess f && f.getName().getIdentifier().equals("length") && Code.type(f.getExpression()) != null && Code.type(f.getExpression()).isArray() || e instanceof MethodInvocation m && m.arguments().isEmpty() && (m.getName().getIdentifier().equals("length") && Code.is(Code.type(m.getExpression()), "java.lang.String") || m.getName().getIdentifier().equals("size") && (Code.isA(Code.type(m.getExpression()), "java.util.Collection") || Code.isA(Code.type(m.getExpression()), "java.util.Map"))); }

  // ---- Collection.removeIf
  void removeIf(ForStatement n) { if (n.initializers().size() == 1 && n.updaters().isEmpty() && n.initializers().get(0) instanceof VariableDeclarationExpression d && d.fragments().size() == 1) removeIf(n, (VariableDeclarationFragment) d.fragments().get(0), n.getExpression(), n.getBody(), n, 3); }
  void removeIf(WhileStatement n) { if (Code.before(n) instanceof VariableDeclarationStatement d && d.fragments().size() == 1) removeIf(n, (VariableDeclarationFragment) d.fragments().get(0), n.getExpression(), n.getBody(), d, 5); }
  private void removeIf(Statement n, VariableDeclarationFragment d, Expression test, Statement body, Statement first, int length) {
    if (!r.on("Java8CollectionRemoveIf") || r.level < 8) return; IVariableBinding it = d.resolveBinding(); if (it == null || !(Code.bare(d.getInitializer()) instanceof MethodInvocation from) || !from.getName().getIdentifier().matches("iterator|listIterator") || !from.arguments().isEmpty() || from.resolveMethodBinding() == null || !Code.isA(from.resolveMethodBinding().getDeclaringClass(), "java.util.Collection") || !asks(test, it, "hasNext")) return; List<Statement> all = Code.list(body); IVariableBinding item = null; Expression next = null; if (all.isEmpty() || all.size() > 2) return;
    if (all.size() == 2) { if (!(all.get(0) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); if (!asks(f.getInitializer(), it, "next")) return; item = f.resolveBinding(); if (item == null) return; }
    if (!(all.get(all.size() - 1) instanceof IfStatement s) || s.getElseStatement() != null || !(Code.expression(Code.only(s.getThenStatement())) instanceof MethodInvocation gone) || !asks(gone, it, "remove")) return; Expression condition = s.getExpression(); List<ASTNode> holes = new ArrayList<>();
    if (item == null) { for (SimpleName use : Code.uses(condition, it)) { ASTNode call = Code.above(use); if (next != null || !(call instanceof MethodInvocation m) || !asks(m, it, "next")) return; next = m; holes.add(m); } if (next == null) return; } else { if (!Code.uses(condition, it).isEmpty()) return; holes.addAll(Code.uses(condition, item)); }
    // A condition that asks the collection would see it while it is changed.
    IVariableBinding in = Code.variable(from.getExpression()); if (in != null && !Code.uses(condition, in).isEmpty() || Code.uses(Code.body(n) == null ? n : Code.body(n), it).size() != 3 || !LevelHelp.isClosed(condition, java.util.Arrays.asList(item, it))) return; ITypeBinding type = item != null ? item.getType() : Code.type(next); String name = item != null ? item.getName() : LevelHelp.named(type, n);
    String code = LevelHelp.function(r, condition, holes, name, type), on = from.getExpression() == null ? "" : r.text(from.getExpression()) + "."; int start = first.getStartPosition();
    r.add("Java8CollectionRemoveIf", n.getStartPosition(), n.getStartPosition() + length, "'removeIf()' does what this loop does").fix("Replace loop with 'Collection.removeIf()'", start, Code.end(n), LevelHelp.kept(r, start, Code.end(n), r.line(start), condition) + on + "removeIf(" + code + ");");
  }
  private static boolean asks(Expression e, IVariableBinding it, String name) { return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals(name) && m.arguments().isEmpty() && LevelHelp.isSame(it, Code.own(m.getExpression())); }

  // ---- List.replaceAll
  void replaceAll(ForStatement n) {
    if (!r.on("Java8ListReplaceAll") || r.level < 8) return; Counted c = counted(n); if (c == null || c.down || c.more != 0 || !Code.isWholeValue(c.from, 0) || !(Code.bare(c.to) instanceof MethodInvocation size) || !size.getName().getIdentifier().equals("size") || size.getExpression() == null || !Code.isA(Code.type(size.getExpression()), "java.util.List")) return; Expression list = size.getExpression(); if (!LevelHelp.isPure(list)) return; List<Statement> all = Code.list(n.getBody()); if (all.isEmpty() || all.size() > 3) return;
    if (!(Code.expression(all.get(all.size() - 1)) instanceof MethodInvocation set) || !set.getName().getIdentifier().equals("set") || set.arguments().size() != 2 || set.getExpression() == null || !Code.same(set.getExpression(), list) || !LevelHelp.isSame(c.counter, Code.own((Expression) set.arguments().get(0)))) return; Expression value = (Expression) set.arguments().get(1), first = value; List<ASTNode> holes = new ArrayList<>(); List<IVariableBinding> own = new ArrayList<>(List.of(c.counter)); SimpleName later = null;
    // A variable stands for its value where it is used once.
    for (int i = all.size() - 2; i >= 0; i--) {
      if (!(all.get(i) instanceof VariableDeclarationStatement s) || s.fragments().size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); IVariableBinding v = f.resolveBinding(); List<SimpleName> uses = v == null ? List.of() : Code.uses(n, v); if (f.getInitializer() == null || uses.size() != 1 || !Code.around(uses.get(0), Statement.class).equals(all.get(i + 1))) return; own.add(v);
      if (isItem(f.getInitializer(), list, c.counter)) { if (i > 0) return; holes.addAll(uses); } else { if (later != null || Code.type(f.getInitializer()) == null || !v.getType().isEqualTo(Code.type(f.getInitializer()))) return; later = uses.get(0); first = f.getInitializer(); }
    }
    for (Expression part : first == value ? List.of(value) : List.of(value, first)) { for (SimpleName use : Code.uses(part, c.counter)) { ASTNode call = Code.above(use); if (!(call instanceof MethodInvocation m) || !isItem(m, list, c.counter) || part != first) return; holes.add(m); } if (!LevelHelp.isClosed(part, own)) return; }
    ITypeBinding type = LevelTypes.argument(Code.type(list), "java.util.List", 0); if (type == null || holes.contains(Code.bare(first)) || first != value && holes.isEmpty()) return; String name = holes.isEmpty() ? "ignored" : LevelHelp.named(type, n), code = LevelHelp.function(r, first, holes, name, type);
    if (first != value && Code.bare(value) != later) { Map<ASTNode, String> words = new HashMap<>(); for (ASTNode hole : holes) words.put(hole, name); String inner = LevelHelp.with(r, Code.bare(first), words); code = name + " -> " + LevelHelp.with(r, Code.bare(value), Map.of(later, Intentions.rank(first) < 15 && !(later.getParent() instanceof MethodInvocation m && m.arguments().contains(later)) ? "(" + inner + ")" : inner)); }
    r.add("Java8ListReplaceAll", n.getStartPosition(), n.getStartPosition() + 3, "'replaceAll()' does what this loop does").fix("Replace loop with 'List.replaceAll()'", n, LevelHelp.kept(r, n, value, first) + r.text(list) + ".replaceAll(" + code + ");");
  }
  private static boolean isItem(Expression e, Expression list, IVariableBinding i) { return Code.bare(e) instanceof MethodInvocation m && m.getName().getIdentifier().equals("get") && m.arguments().size() == 1 && m.getExpression() != null && Code.same(m.getExpression(), list) && LevelHelp.isSame(i, Code.own((Expression) m.arguments().get(0))); }
}
