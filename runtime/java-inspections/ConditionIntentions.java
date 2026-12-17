import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Comparisons, && and ||, and ?:. */
final class ConditionIntentions {
  private final Intentions i;
  ConditionIntentions(Intentions i) { this.i = i; }

  void offer() {
    InfixExpression n = i.expression(InfixExpression.class); if (n != null) { n = Intentions.chain(n); operator(n); chain(n); }
    ConditionalExpression c = i.expression(ConditionalExpression.class); if (c != null) conditional(c);
    InfixExpression mixed = i.expression(InfixExpression.class, item -> Intentions.operands(item).stream().anyMatch(part -> isMixed(item, part)));
    if (mixed != null) i.offer("Add clarifying parentheses", p -> { for (Expression part : Intentions.operands(mixed)) if (isMixed(mixed, part)) p.fix("", part, "(" + i.text(part) + ")"); });
    else if (c != null && (c.getExpression() instanceof InfixExpression || c.getExpression() instanceof InstanceofExpression)) { Expression test = c.getExpression(); i.offer("Add clarifying parentheses", test, "(" + i.text(test) + ")"); }
    expand();
  }
  private static boolean isMixed(InfixExpression n, Expression part) { return part instanceof InfixExpression own && own.getOperator() != n.getOperator() || part instanceof InstanceofExpression; }
  private static boolean isLogical(Operator o) { return o == Operator.CONDITIONAL_AND || o == Operator.CONDITIONAL_OR; }
  static Operator turned(Operator o) { return o == Operator.LESS ? Operator.GREATER : o == Operator.GREATER ? Operator.LESS : o == Operator.LESS_EQUALS ? Operator.GREATER_EQUALS : o == Operator.GREATER_EQUALS ? Operator.LESS_EQUALS : o; }
  /** The operand after the sign the caret is nearest to. */
  private int nearest(List<Expression> all) { for (int k = 1; k < all.size(); k++) if (i.at <= all.get(k).getStartPosition()) return k; return all.size() - 1; }

  private void operator(InfixExpression n) {
    Operator o = n.getOperator(); List<Expression> all = Intentions.operands(n); int at = nearest(all), rank = Intentions.rank(o);
    if (Intentions.opposite(o) != null && all.size() == 2) {
      Operator other = turned(o); i.offer(other == o ? "Flip '" + o + "'" : "Flip '" + o + "' to '" + other + "'", n, i.in(all.get(1), rank) + " " + other + " " + i.in(all.get(0), rank + 1));
      ASTNode up = n.getParent(); while (up instanceof ParenthesizedExpression) up = up.getParent(); Operator not = Intentions.opposite(o); String code = i.text(all.get(0)) + " " + not + " " + i.text(all.get(1));
      if (up instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) i.offer("Negate '" + o + "' to '" + not + "'", p, Intentions.rank(not) < i.place(p) ? "(" + code + ")" : code); else i.offer("Negate '" + o + "' to '" + not + "'", n, "!(" + code + ")");
    }
    if (isLogical(o)) {
      // The two sides of the sign change places; the rest stays where it is.
      Expression a = all.get(at - 1), b = all.get(at); if (i.at >= Code.end(a) && i.at <= b.getStartPosition() && !Intentions.leans(b, a)) i.offer("Flip '" + o + "' (changes semantics)", p -> { p.fix("", a, i.text(b)); p.fix("", b, i.text(a)); });
      Operator other = o == Operator.CONDITIONAL_AND ? Operator.CONDITIONAL_OR : Operator.CONDITIONAL_AND; int own = Intentions.rank(other); List<String> parts = new ArrayList<>(); for (Expression item : all) parts.add(i.not(item, own)); String code = String.join(" " + other + " ", parts);
      ASTNode whole = Code.outmost(n);
      if (whole.getParent() instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) i.offer("Replace '" + o + "' with '" + other + "'", p, own < i.place(p) ? "(" + code + ")" : code); else i.offer("Replace '" + o + "' with '" + other + "'", n, "!(" + code + ")");
    }
  }

  /** What a.equals("b") asks about; null for any other code. */
  private String asked(Expression e) { return Code.bare(e) instanceof MethodInvocation m && Code.calls(m, "java.lang.String", "equals") && m.getExpression() != null && Code.isEffectFree(m.getExpression()) && ((Expression) m.arguments().get(0)).resolveConstantExpressionValue() instanceof String ? i.bare(m.getExpression()) : null; }
  /** name.equals("a") || name.equals("b") → NAMES.contains(name) */
  private void chain(InfixExpression n) {
    if (i.r.level < 9 || n.getOperator() != Operator.CONDITIONAL_OR) return; List<Expression> all = Intentions.operands(n); int at = 0; while (at < all.size() - 1 && i.at > Code.end(all.get(at))) at++; String one = asked(all.get(at)); if (one == null) return;
    int from = at, to = at; while (from > 0 && one.equals(asked(all.get(from - 1)))) from--; while (to < all.size() - 1 && one.equals(asked(all.get(to + 1)))) to++; if (from == to) return;
    List<String> given = new ArrayList<>(); List<Object> values = new ArrayList<>(); Expression name = null; for (Expression item : all.subList(from, to + 1)) { MethodInvocation m = (MethodInvocation) Code.bare(item); Expression value = (Expression) m.arguments().get(0); name = Code.bare(m.getExpression()); given.add(i.text(value)); if (values.contains(value.resolveConstantExpressionValue())) return; values.add(value.resolveConstantExpressionValue()); }
    int start = all.get(from).getStartPosition(), stop = Code.end(all.get(to)); if (i.hasComment(start, stop)) return; String list = "(" + String.join(", ", given) + ")", last = ".contains(" + one + ")"; if (given.size() > 2) i.offer("Fold expression into Stream chain", p -> p.fix("", start, stop, "~java.util.List.of" + list + last));
    AbstractTypeDeclaration in = null; for (ASTNode up = n; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration t) { in = t; if (Modifier.isStatic(t.getModifiers()) || t instanceof RecordDeclaration || t instanceof EnumDeclaration || t.getParent() instanceof CompilationUnit) break; } if (in == null || in instanceof TypeDeclaration t && t.isInterface() || in instanceof AnnotationTypeDeclaration || in.getParent() instanceof TypeDeclarationStatement || in.bodyDeclarations().isEmpty()) return;
    String plain = name instanceof SimpleName s ? s.getIdentifier() : name instanceof QualifiedName q ? q.getName().getIdentifier() : name instanceof FieldAccess f ? f.getName().getIdentifier() : name instanceof MethodInvocation m ? m.getName().getIdentifier().replaceFirst("^get(?=[A-Z])", "") : "value", word = plain.replaceAll("(?<=[a-z0-9])(?=[A-Z])", "_").toUpperCase(java.util.Locale.ROOT), own = Intentions.free(in, word.endsWith("S") ? word : word + "S");
    BodyDeclaration first = (BodyDeclaration) in.bodyDeclarations().get(0); int place = i.unit.getExtendedStartPosition(first); i.offer("Extract Set from comparison chain", p -> { p.fix("", place, place, "private static final ~java.util.Set<String> " + own + " = ~java.util.Set.of" + list + ";" + i.end + (first instanceof FieldDeclaration ? "" : i.end) + i.indent(first)); p.fix("", start, stop, own + last); });
  }

  /** name == null ? "none" : name → Objects.requireNonNullElse(name, "none") */
  private void absent(ConditionalExpression n) {
    if (!(Code.bare(n.getExpression()) instanceof InfixExpression e) || e.hasExtendedOperands() || e.getOperator() != Operator.EQUALS && e.getOperator() != Operator.NOT_EQUALS) return; Expression v = Code.isNull(e.getLeftOperand()) ? e.getRightOperand() : Code.isNull(e.getRightOperand()) ? e.getLeftOperand() : null; if (v == null || !(Code.bare(v) instanceof SimpleName) || Code.variable(v) == null || Code.type(v) == null) return;
    boolean none = e.getOperator() == Operator.EQUALS; Expression other = Code.bare(none ? n.getThenExpression() : n.getElseExpression()), same = none ? n.getElseExpression() : n.getThenExpression(); ITypeBinding type = Code.type(other); if (type == null || !Code.isEffectFree(other) || i.r.level < 8) return; String given = i.bare(v), value = i.text(other), start = "~java.util.Optional.ofNullable(" + given + ")";
    if (!i.bare(same).equals(i.bare(v))) { String how = mapped(same, Code.variable(v)); ITypeBinding made = Code.type(same); if (how != null && made != null && !Code.isNull(other) && (type.isPrimitive() || made.isPrimitive() ? Code.boxed(type).equals(Code.boxed(made)) : type.isAssignmentCompatible(made))) i.offer("Replace with Optional.ofNullable() chain", n, start + ".map(" + how + ").orElse(" + value + ")"); return; } if (!type.isAssignmentCompatible(Code.type(v))) return;
    if (i.r.level >= 9 && other.resolveConstantExpressionValue() != null) i.offer("Replace conditional expression with 'Objects.requireNonNullElse()' call", n, "~java.util.Objects.requireNonNullElse(" + given + ", " + value + ")");
    if (!Code.isNull(other)) i.offer("Replace with Optional.ofNullable() chain", n, start + ".orElse(" + value + ")");
  }
  /** What is made of a value, as a function of it. */
  private String mapped(Expression made, IVariableBinding v) {
    Expression e = Code.bare(made); ITypeBinding type = Code.type(e); List<SimpleName> uses = Code.uses(e, v); if (uses.isEmpty() || type == null || !type.isEqualTo(Code.type((Expression) ((ConditionalExpression) Code.outmost(made).getParent()))) || !new LoopIntentions(i).isClosed(e, v)) return null;
    if (e instanceof MethodInvocation m && m.arguments().isEmpty() && m.typeArguments().isEmpty() && Code.bare(m.getExpression()) == uses.get(0)) return i.type(v.getType().getErasure()) + "::" + m.getName(); String name = Intentions.free(made, LoopIntentions.named(v.getType())); return name + " -> " + i.with(e, uses, x -> name);
  }

  private void conditional(ConditionalExpression n) {
    Expression test = n.getExpression(), yes = n.getThenExpression(), no = n.getElseExpression(); if (Code.bare(yes) == null || Code.bare(no) == null) return; absent(n);
    i.offer("Flip '?:'", n, i.not(test, 4) + " ? " + i.in(no, 3) + " : " + i.in(yes, 3));
    if (Intentions.isBoolean(n) && !Code.isNull(yes) && !Code.isNull(no)) {
      i.offer("Negate '?:'", n, "!(" + i.in(test, 4) + " ? " + i.not(yes, 3) + " : " + i.not(no, 3) + ")");
      i.offer("Replace '?:' with boolean expression", n, i.wrapped(joined(test, yes, no), 4, n));
    }
    statements(n);
  }
  private String joined(Expression test, Expression yes, Expression no) {
    Boolean first = Code.truth(yes), second = Code.truth(no);
    if (first != null && second != null) return first.equals(second) ? String.valueOf(first) : first ? i.bare(test) : i.not(test);
    if (first != null) return first ? i.in(test, 4) + " || " + i.in(no, 4) : i.not(test, 5) + " && " + i.in(no, 5);
    if (second != null) return second ? i.not(test, 4) + " || " + i.in(yes, 4) : i.in(test, 5) + " && " + i.in(yes, 5);
    return i.in(test, 5) + " && " + i.in(yes, 5) + " || " + i.not(test, 5) + " && " + i.in(no, 5);
  }

  /** The statement of a ?: is written twice, once for each value. */
  private void statements(ConditionalExpression n) {
    Statement s = Code.around(n, Statement.class); if (s == null || Code.body(n) != Code.body(s) || !(s instanceof ExpressionStatement || s instanceof ReturnStatement || s instanceof VariableDeclarationStatement || s instanceof ThrowStatement)) return; List<String> names = new ArrayList<>(); for (IVariableBinding v : Intentions.binds(s)) if (names.contains(v.getName())) return; else names.add(v.getName()); for (IVariableBinding v : Intentions.binds(s)) if (!Code.uses(n.getExpression(), v).isEmpty() && Intentions.binds(n).stream().noneMatch(own -> own.isEqualTo(v))) return;
    ASTNode whole = Code.outmost(n); String in = i.indent(s), title = "Replace with 'if' statement";
    if (s instanceof VariableDeclarationStatement d) {
      if (d.fragments().size() != 1) return; VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); String name = f.getName().getIdentifier(); if (f.getInitializer() == null || f.resolveBinding() == null || !(d.getParent() instanceof Block)) return;
      i.offer(title, s, i.declared(d, f) + i.end + in + branches(n, name + " = " + i.with(f.getInitializer(), List.of(whole), part -> i.placed(whole, n.getThenExpression())) + ";", name + " = " + i.with(f.getInitializer(), List.of(whole), part -> i.placed(whole, n.getElseExpression())) + ";", in));
    } else i.offer(title, s, branches(n, i.with(s, List.of(whole), part -> i.placed(whole, n.getThenExpression())), i.with(s, List.of(whole), part -> i.placed(whole, n.getElseExpression())), in));
  }
  private String branches(ConditionalExpression n, String yes, String no, String in) { return "if (" + i.bare(n.getExpression()) + ") " + yes + i.end + in + "else " + no; }

  /** A value that is true or false becomes an if with both. */
  private void expand() {
    Statement s = i.statement(); Expression value = null; String title = null, lead = "", before = "", in = s == null ? "" : i.indent(s);
    if (s instanceof ReturnStatement back) { value = back.getExpression(); title = "Expand boolean return to 'if else'"; before = "return "; }
    else if (s instanceof ExpressionStatement e && e.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN) { value = a.getRightHandSide(); title = "Expand boolean assignment to 'if else'"; before = i.text(a.getLeftHandSide()) + " = "; }
    else if (s instanceof VariableDeclarationStatement d && d.fragments().size() == 1 && d.getParent() instanceof Block) { VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); value = f.getInitializer(); title = "Expand boolean declaration to 'if else'"; before = f.getName() + " = "; if (value != null && f.resolveBinding() != null) lead = i.declared(d, f) + i.end + in; }
    if (value == null || !Code.isPrimitive(Code.type(value), "boolean") || Code.bare(value) instanceof BooleanLiteral || Code.bare(value) instanceof Name || s != i.statement()) return;
    i.offer(title, s, lead + "if (" + i.bare(value) + ") " + before + "true;" + i.end + in + "else " + before + "false;");
  }
}
