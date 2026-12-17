import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Arithmetic, assignments, ++ and --, equals and compareTo, and the declaration of local variables. */
final class ExpressionIntentions {
  private final Intentions i; private final String end;
  ExpressionIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    if (i.node instanceof InfixExpression n) arithmetic(Intentions.chain(n));
    if (i.node instanceof ParenthesizedExpression n && n.getParent() instanceof InfixExpression up) spread(n, up); else if (i.node.getParent() instanceof ParenthesizedExpression n && i.at <= n.getStartPosition() + 1 && n.getParent() instanceof InfixExpression up) spread(n, up); else if (i.node.getParent() instanceof InfixExpression e && e.getParent() instanceof ParenthesizedExpression n && i.at <= n.getStartPosition() + 1 && n.getParent() instanceof InfixExpression up) spread(n, up);
    constant(); number(); steps(); assignment(); initial(); calls(); declaration();
  }

  private void arithmetic(InfixExpression n) {
    Operator o = n.getOperator(); if (Intentions.opposite(o) != null || o == Operator.CONDITIONAL_AND || o == Operator.CONDITIONAL_OR) return; List<Expression> all = Intentions.operands(n);
    int at = all.size() - 1; for (int k = 1; k < all.size(); k++) if (i.at <= all.get(k).getStartPosition()) { at = k; break; } if (i.at < Code.end(all.get(at - 1)) || i.at > all.get(at).getStartPosition()) return; Expression a = all.get(at - 1), b = all.get(at); boolean text = Code.isString(n);
    boolean free = !text && (o == Operator.PLUS || o == Operator.TIMES || o == Operator.AND || o == Operator.OR || o == Operator.XOR); int rank = Intentions.rank(o);
    // The operand on the right may need the parentheses the one on the left does without.
    List<Expression> turned = new ArrayList<>(all); turned.set(all.indexOf(a), b); turned.set(all.indexOf(b), a); if (text && !Code.isString(turned.get(0)) && !Code.isString(turned.get(1))) return;
    i.offer("Flip '" + o + "'" + (free ? "" : " (changes semantics)"), p -> { p.fix("", a, i.in(b, all.indexOf(a) == 0 ? rank : rank + 1)); p.fix("", b, i.in(a, rank + 1)); });
    if (all.size() != 2) return; Long by = Code.whole(b);
    if (o == Operator.TIMES && by != null && by > 1 && Long.bitCount(by) == 1 && Code.isWhole(Code.type(n))) i.offer("Replace '*' with '<<'", n, i.wrapped(i.in(a, 11) + " << " + Long.numberOfTrailingZeros(by), 11, n));
    if (o == Operator.LEFT_SHIFT && by != null && by > 0 && by < 31) i.offer("Replace '<<' with '*'", n, i.wrapped(i.in(a, 13) + " * " + (1L << by), 13, n));
    if (o == Operator.RIGHT_SHIFT_SIGNED && by != null && by > 0 && by < 31) i.offer("Replace '>>' with '/' (may change semantics)", n, i.wrapped(i.in(a, 13) + " / " + (1L << by), 13, n));
  }

  /** width = 4; in a method → int width = 4; where the field is declared without a value. */
  private void initial() {
    if (!(i.statement() instanceof ExpressionStatement s) || !(s.getParent() instanceof Block b) || !(s.getExpression() instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || !i.on(a.getLeftHandSide()) || a.getRightHandSide().resolveConstantExpressionValue() == null) return;
    IVariableBinding v = Code.own(a.getLeftHandSide()); if (v == null || !v.isField() || Modifier.isFinal(v.getModifiers()) || !(i.unit.findDeclaringNode(v.getVariableDeclaration()) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof FieldDeclaration) || f.getInitializer() != null || Code.around(s, BodyDeclaration.class) instanceof Initializer) return;
    List<Statement> all = Code.list(b); int at = all.indexOf(s), from = at > 0 ? Code.end(all.get(at - 1)) : b.getStartPosition() + 1, to = Code.end(s); if (i.hasComment(from, to)) return;
    i.offer("Move assignment to field declaration", p -> { p.fix("", Code.end(f), Code.end(f), " = " + i.text(a.getRightHandSide())); p.fix("", from, to, ""); });
  }

  /** (a + b) * c → a * c + b * c, and a + (b - c) without the parentheses. */
  private void spread(ParenthesizedExpression n, InfixExpression up) {
    if (!(Code.bare(n) instanceof InfixExpression in) || in.getOperator() != Operator.PLUS && in.getOperator() != Operator.MINUS || !Code.isNumber(Code.type(up)) || !Code.isNumber(Code.type(in)) || up.hasExtendedOperands()) return; String title = "Eliminate parentheses"; Operator o = up.getOperator(); List<Expression> inner = Intentions.operands(in); String sign = in.getOperator().toString();
    boolean left = up.getLeftOperand() == n; Expression other = left ? up.getRightOperand() : up.getLeftOperand();
    if (o == Operator.TIMES || o == Operator.DIVIDE && left) { if (o == Operator.DIVIDE && Code.isWhole(Code.type(up)) || !Code.isEffectFree(other)) return; List<String> parts = new ArrayList<>(); for (Expression item : inner) parts.add(left ? i.in(item, 13) + " " + o + " " + i.in(other, 14) : i.in(other, 13) + " " + o + " " + i.in(item, 14)); i.offer(title, up, i.wrapped(String.join(" " + sign + " ", parts), 12, up)); }
    else if (o == Operator.PLUS || o == Operator.MINUS) {
      if (left || o == Operator.PLUS) { i.offer(title, n, i.bare(n)); return; } String turned = sign.equals("+") ? "-" : "+"; List<String> parts = new ArrayList<>(); for (Expression item : inner) parts.add(i.text(item)); i.offer(title, n, String.join(" " + turned + " ", parts));
    }
  }

  private void constant() {
    Expression n = null; for (ASTNode up = i.node; up instanceof Expression e; up = up.getParent()) if (up instanceof InfixExpression && e.resolveConstantExpressionValue() != null && Intentions.operands((InfixExpression) up).stream().allMatch(item -> Code.bare(item) instanceof NumberLiteral || Code.bare(item) instanceof StringLiteral || Code.bare(item) instanceof CharacterLiteral || Code.bare(item) instanceof InfixExpression || Code.bare(item) instanceof PrefixExpression || Code.bare(item) instanceof BooleanLiteral)) n = e; else if (!(up instanceof InfixExpression) && !(up instanceof ParenthesizedExpression) && !Code.bare(e).getClass().getSimpleName().endsWith("Literal")) break;
    if (n == null) return; Object value = n.resolveConstantExpressionValue(); String code = value instanceof String s ? TextIntentions.quoted(s) : value instanceof Character c ? TextIntentions.quoted(c) : value instanceof Long l ? l + "L" : value instanceof Float f ? f + "f" : String.valueOf(value); i.offer("Compute constant value of '" + i.text(n) + "'", n, code);
  }
  private void number() {
    if (!(i.node instanceof NumberLiteral n)) return; String own = i.text(n), digits = own.replace("_", ""); if (own.contains("_")) { i.offer("Remove underscores from literal", n, digits); return; }
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("(0[xXbB])?([0-9a-fA-F]+)([lL]?)").matcher(own); if (!m.matches()) return; boolean plain = m.group(1) == null; String body = m.group(2); if (plain && (!body.matches("[1-9][0-9]*") || body.length() < 4) || !plain && body.length() < 5) return; int size = plain ? 3 : 4;
    StringBuilder out = new StringBuilder(body); for (int at = out.length() - size; at > 0; at -= size) out.insert(at, '_'); String code = (plain ? "" : m.group(1)) + out + m.group(3); i.offer("Replace '" + own + "' with '" + code + "'", n, code);
  }

  /** ++ and --. */
  private void steps() {
    Expression n = i.node instanceof PostfixExpression || i.node instanceof PrefixExpression ? (Expression) i.node : i.node.getParent() instanceof PostfixExpression || i.node.getParent() instanceof PrefixExpression ? (Expression) i.node.getParent() : null; if (n == null) return; boolean after = n instanceof PostfixExpression; String sign = after ? ((PostfixExpression) n).getOperator().toString() : ((PrefixExpression) n).getOperator().toString();
    if (!sign.equals("++") && !sign.equals("--")) return; Expression v = after ? ((PostfixExpression) n).getOperand() : ((PrefixExpression) n).getOperand(); String name = i.text(v), one = sign.substring(0, 1); boolean used = Code.isUsed(n) && !(n.getParent() instanceof ForStatement);
    i.offer("Replace '" + sign + "' with '" + one + "='", n, (used ? "(" : "") + name + " " + one + "= 1" + (used ? ")" + (after ? one.equals("+") ? " - 1" : " + 1" : "") : "")); i.offer("Replace '" + sign + "' with '='", n, (used ? "(" : "") + name + " = " + name + " " + one + " 1" + (used ? ")" + (after ? one.equals("+") ? " - 1" : " + 1" : "") : ""));
    i.offer("Replace with '" + (after ? sign + name : name + sign) + "'", n, after ? sign + name : name + sign);
    Statement s = Code.around(n, Statement.class); if (used && s != null && s.getParent() instanceof Block && Code.body(n) == Code.body(s) && !Code.isLoop(s) && Code.uses(s, Code.own(v)).size() == 1) { String in = i.indent(s); if (after && Code.leaves(s)) return; i.offer("Extract '" + sign + "'", p -> { p.fix("", n, name); int at = after ? Code.end(s) : s.getStartPosition(); p.fix("", at, at, after ? end + in + name + sign + ";" : name + sign + ";" + end + in); }); }
  }

  private static final Map<Assignment.Operator, Operator> PLAIN = Map.ofEntries(Map.entry(Assignment.Operator.PLUS_ASSIGN, Operator.PLUS), Map.entry(Assignment.Operator.MINUS_ASSIGN, Operator.MINUS), Map.entry(Assignment.Operator.TIMES_ASSIGN, Operator.TIMES), Map.entry(Assignment.Operator.DIVIDE_ASSIGN, Operator.DIVIDE), Map.entry(Assignment.Operator.REMAINDER_ASSIGN, Operator.REMAINDER),
    Map.entry(Assignment.Operator.BIT_AND_ASSIGN, Operator.AND), Map.entry(Assignment.Operator.BIT_OR_ASSIGN, Operator.OR), Map.entry(Assignment.Operator.BIT_XOR_ASSIGN, Operator.XOR), Map.entry(Assignment.Operator.LEFT_SHIFT_ASSIGN, Operator.LEFT_SHIFT), Map.entry(Assignment.Operator.RIGHT_SHIFT_SIGNED_ASSIGN, Operator.RIGHT_SHIFT_SIGNED), Map.entry(Assignment.Operator.RIGHT_SHIFT_UNSIGNED_ASSIGN, Operator.RIGHT_SHIFT_UNSIGNED));
  private void assignment() {
    Assignment n = i.node instanceof Assignment a ? a : i.node.getParent() instanceof Assignment b && i.node == b.getLeftHandSide() ? b : i.node.getParent() instanceof FieldAccess f && f.getParent() instanceof Assignment c && c.getLeftHandSide() == f ? c : null; if (n == null) return; Expression to = n.getLeftHandSide(), value = n.getRightHandSide(); String name = i.text(to); ITypeBinding t = Code.type(to);
    Operator o = PLAIN.get(n.getOperator());
    if (o != null) {
      if (!Code.isEffectFree(to)) return; String code = name + " = "; int rank = Intentions.rank(o); String sum = name + " " + o + " " + (Code.isString(to) && o == Operator.PLUS ? i.in(value, 13) : i.in(value, rank + 1)); ITypeBinding result = Code.type(value);
      boolean narrow = t != null && t.isPrimitive() && result != null && result.isPrimitive() && (t.getName().matches("byte|short|char") || !t.getName().equals(result.getName()) && wide(result) > wide(t)); i.offer("Replace '" + n.getOperator() + "' with '='", n, code + (narrow ? "(" + t.getName() + ") (" + sum + ")" : sum));
      if (Code.isWholeValue(value, 1) && (o == Operator.PLUS || o == Operator.MINUS) && Code.isNumber(t)) i.offer("Replace '" + n.getOperator() + "' with '" + (o == Operator.PLUS ? "++" : "--") + "'", n, name + (o == Operator.PLUS ? "++" : "--"));
      return;
    }
    if (!(Code.bare(value) instanceof InfixExpression e) || Intentions.opposite(e.getOperator()) != null || !Code.same(to, e.getLeftOperand()) || !Code.isEffectFree(to)) return; List<Expression> all = Intentions.operands(e); Operator own = e.getOperator(); if (own == Operator.CONDITIONAL_AND || own == Operator.CONDITIONAL_OR) return;
    String rest = all.size() == 2 ? i.bare(all.get(1)) : own == Operator.PLUS || own == Operator.TIMES ? i.r.text(all.get(1).getStartPosition(), Code.end(value)) : null; if (rest == null || all.size() > 2 && Code.isString(e)) return;
    if (all.size() == 2 && Code.isWholeValue(all.get(1), 1) && (own == Operator.PLUS || own == Operator.MINUS) && Code.isNumber(t)) i.offer("Replace '=' with '" + (own == Operator.PLUS ? "++" : "--") + "'", n, name + (own == Operator.PLUS ? "++" : "--"));
    i.offer("Replace '=' with '" + own + "='", n, name + " " + own + "= " + rest);
  }
  private static int wide(ITypeBinding t) { return List.of("byte", "short", "char", "int", "long", "float", "double").indexOf(t.getName()); }

  // equals, compareTo and their likes.
  private void calls() {
    MethodInvocation n = i.node instanceof MethodInvocation m ? m : i.node.getParent() instanceof MethodInvocation m && (m.getName() == i.node || m.getExpression() == i.node) ? m : null; boolean named = n != null && (i.on(n.getName()) || n.getExpression() == i.node);
    if (named) call(n); InfixExpression e = i.expression(InfixExpression.class); if (e == null || e.hasExtendedOperands()) return; Expression a = Code.bare(e.getLeftOperand()), b = Code.bare(e.getRightOperand()); Operator o = e.getOperator();
    if ((o == Operator.EQUALS || o == Operator.NOT_EQUALS)) {
      String not = o == Operator.NOT_EQUALS ? "!" : ""; MethodInvocation compare = a instanceof MethodInvocation m && Code.isWholeValue(b, 0) ? m : b instanceof MethodInvocation m && Code.isWholeValue(a, 0) ? m : null;
      if (compare != null && Code.calls(compare, "java.lang.Comparable", "compareTo") && compare.arguments().size() == 1 && compare.getExpression() != null) i.offer("Convert 'compareTo()' expression to 'equals()' call (may change semantics)", e, not + i.text(compare.getExpression()) + ".equals(" + i.text((ASTNode) compare.arguments().get(0)) + ")");
    }
  }
  private static boolean isSimple(Expression e) { ITypeBinding t = Code.type(e); return t == null || t.isPrimitive() || t.isNullType(); }
  private void same(MethodInvocation n, Expression a, Expression b) { ASTNode whole = Code.above(n) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT ? p : n; String o = whole == n ? "==" : "!="; i.offer("Replace 'equals()' with '" + o + "'", whole, i.wrapped(i.in(a, 9) + " " + o + " " + i.in(b, 10), 9, (Expression) whole)); }
  /** The kind of collection that a call answers and that could still be changed, as Collections names it. */
  private static String kept(MethodInvocation n) {
    ITypeBinding t = Code.type(n); String name = n.getName().getIdentifier(); if (t == null || name.startsWith("unmodifiable") || name.equals("toList") || name.equals("of") || name.equals("copyOf")) return null;
    for (String kind : List.of("Collection", "List", "Set", "SortedSet", "NavigableSet", "Map", "SortedMap", "NavigableMap")) if (Code.is(t, "java.util." + kind)) return kind; return null;
  }
  private void call(MethodInvocation n) {
    String name = n.getName().getIdentifier(); Expression from = n.getExpression(); List<?> all = n.arguments(); IMethodBinding m = Code.method(n); if (m == null) return;
    if (all.size() == 1 && from != null && !Modifier.isStatic(m.getModifiers())) {
      Expression one = (Expression) all.get(0); ITypeBinding t = Code.type(one); boolean primitive = t != null && (t.isPrimitive() || t.isNullType());
      if ((name.equals("equals") || name.equals("equalsIgnoreCase")) && !primitive) i.offer("Flip '." + name + "()'", n, i.in(one, 16) + "." + name + "(" + i.bare(from) + ")");
      if (name.equals("compareTo") && !primitive) i.offer("Flip '.compareTo()' (may change semantics)", n, i.in(one, 16) + ".compareTo(" + i.bare(from) + ")");
      if (name.equals("equals") && !primitive) {
        if (i.on(n.getName())) same(n, from, one);
        i.offer("Replace with 'Objects.equals()'", n, "~java.util.Objects.equals(" + i.bare(from) + ", " + i.text(one) + ")");
      }
    }
    if (all.size() == 1 && (Code.calls(n, "java.util.Objects", "toString") || name.equals("valueOf") && Code.is(m.getDeclaringClass(), "java.lang.String")) && !(Code.type((Expression) all.get(0)) != null && Code.type((Expression) all.get(0)).isArray())) { String sum = "\"\" + " + i.in((Expression) all.get(0), 13); i.offer("Replace with '" + sum + "'", n, i.wrapped(sum, 12, n)); }
    if (all.size() == 2 && Code.calls(n, "java.util.Objects", "equals") && !isSimple((Expression) all.get(0)) && !isSimple((Expression) all.get(1))) {
      Expression a = (Expression) all.get(0), b = (Expression) all.get(1); i.offer("Replace 'Objects.equals()' with 'equals()'", n, i.in(a, 16) + ".equals(" + i.bare(b) + ")"); same(n, a, b);
    }
    String made = kept(n); if (made != null && !(n.getParent() instanceof ExpressionStatement) && !(Code.above(n) instanceof MethodInvocation up && Code.bare(up.getExpression()) == n)) i.offer("Wrap with unmodifiable " + made.toLowerCase().replace("sorted", "sorted ").replace("navigable", "navigable "), n, "~java.util.Collections.unmodifiable" + made + "(" + i.text(n) + ")");
  }

  // The declaration of a local variable.
  private void declaration() {
    Statement s = i.statement(); String in = s == null ? "" : i.indent(s);
    if (s instanceof VariableDeclarationStatement d && (d.getParent() instanceof Block || d.getParent() instanceof SwitchStatement)) {
      List<?> all = d.fragments();
      if (all.size() > 1) {
        if (d.getType().isVar()) return; StringBuilder out = new StringBuilder(); String before = i.r.text(d.getStartPosition(), ((ASTNode) all.get(0)).getStartPosition()); for (Object f : all) out.append(out.isEmpty() ? "" : end + in).append(before).append(i.text((ASTNode) f)).append(";"); i.offer("Split into separate declarations", s, out.toString()); return;
      }
      VariableDeclarationFragment f = (VariableDeclarationFragment) all.get(0); IVariableBinding v = f.resolveBinding(); if (v == null) return; boolean isFinal = Modifier.isFinal(d.getModifiers());
      if (f.getInitializer() == null) { if (Code.after(s) != null && first(s, v) instanceof ExpressionStatement next) join(d, f, next); closer(d, v); return; }
      if (Code.bare(f.getInitializer()) instanceof ClassInstanceCreation made && made.getAnonymousClassDeclaration() != null && i.at >= made.getType().getStartPosition()) return;
      if (!(Code.bare(f.getInitializer()) instanceof ArrayInitializer)) i.offer("Split into declaration and assignment", s, i.declared(d, f) + end + in + f.getName() + " = " + i.text(f.getInitializer()) + ";"); else if (v.getType().isArray()) i.offer("Split into declaration and assignment", s, i.declared(d, f) + end + in + f.getName() + " = new " + i.type(v.getType()) + i.text(f.getInitializer()) + ";");
      if (d.getType().isVar() && i.on(d.getType())) i.offer("Replace 'var' with explicit type", d.getType(), i.type(v.getType()));
      if (i.on(f.getName())) closer(d, v);
    }
    if (s instanceof ExpressionStatement e && e.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getLeftHandSide()) instanceof SimpleName name && Code.own(name) instanceof IVariableBinding v && !v.isField())
      for (Statement before = Code.before(s); before != null; before = Code.before(before)) if (before instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && v.isEqualTo(((VariableDeclarationFragment) d.fragments().get(0)).resolveBinding())) { VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); if (f.getInitializer() == null && first(d, v) == s) join(d, f, e); break; } else if (!Code.uses(before, v).isEmpty()) break;
  }
  /** The statement of the same block that uses a variable first. */
  private static Statement first(Statement s, IVariableBinding v) { for (Statement next = Code.after(s); next != null; next = Code.after(next)) if (!Code.uses(next, v).isEmpty()) return next; return null; }
  private void join(VariableDeclarationStatement d, VariableDeclarationFragment f, ExpressionStatement to) {
    if (!(to.getExpression() instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || Code.own(a.getLeftHandSide()) == null || !Code.own(a.getLeftHandSide()).isEqualTo(f.resolveBinding()) || !Code.uses(a.getRightHandSide(), f.resolveBinding()).isEmpty()) return;
    joined("Join declaration and assignment", d, to, a);
  }
  private void joined(String title, VariableDeclarationStatement d, ExpressionStatement to, Assignment a) {
    i.offer(title, p -> { p.fix("", lineStart(d), lineEnd(d), ""); p.fix("", to, i.r.text(d.getStartPosition(), Code.end(d)).replaceFirst("\\s*;$", "") + " = " + i.text(a.getRightHandSide()) + ";"); });
  }
  private void closer(VariableDeclarationStatement d, IVariableBinding v) {
    Statement use = first(d, v); if (use == null) return; if (use == Code.after(d)) { if (use instanceof ExpressionStatement e && e.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.own(a.getLeftHandSide())) && Code.uses(a.getRightHandSide(), v).isEmpty()) joined("Move declaration of '" + v.getName() + "' closer to usages", d, e, a); return; } Expression value = ((VariableDeclarationFragment) d.fragments().get(0)).getInitializer(); String in = i.indent(use); boolean plain = value == null || value.resolveConstantExpressionValue() != null;
    i.offer("Move declaration of '" + v.getName() + "' closer to usages" + (plain ? "" : " (may change semantics)"), p -> { p.fix("", lineStart(d), lineEnd(d), ""); p.fix("", use.getStartPosition(), use.getStartPosition(), i.text(d) + end + in); });
  }
  private int lineStart(ASTNode n) { int at = n.getStartPosition(); while (at > 0 && (i.text.charAt(at - 1) == ' ' || i.text.charAt(at - 1) == '\t')) at--; return at; }
  private int lineEnd(ASTNode n) { int at = Code.end(n); while (at < i.text.length() && (i.text.charAt(at) == ' ' || i.text.charAt(at) == '\t')) at++; return at < i.text.length() && i.text.startsWith(end, at) ? at + end.length() : Code.end(n); }
}
