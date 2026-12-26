import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import org.eclipse.jdt.core.dom.*;

/**
 * Whether the values that a method returns are there. The statements are read once, one after the other, with the names of the variables that surely have a value.
 * Loops, "try", "switch" and the like are not followed: what is known before them does not hold inside, and nothing that is seen inside holds behind them.
 */
final class ValueReturns {
  private final Set<String> names; private final Set<String> marked; private final Function<MethodInvocation, ValueFact.There> calls; private final List<ValueFact.There> given = new ArrayList<>();
  /** names: the parameters and variables of the method. marked: the parameters that never have another value than one that is there. calls: what is known about the result of a call, null when it calls the method itself. */
  ValueReturns(Set<String> names, Set<String> marked, Function<MethodInvocation, ValueFact.There> calls) { this.names = names; this.marked = marked; this.calls = calls; }

  ValueFact.There of(Block body) { run(body, new HashSet<>()); ValueFact.There all = all(); return all == null ? ValueFact.There.OPEN : all == ValueFact.There.NULL ? ValueFact.There.MAYBE : all; }
  private ValueFact.There all() { ValueFact.There out = null; for (ValueFact.There t : given) out = join(out, t); return out; }
  private static ValueFact.There join(ValueFact.There a, ValueFact.There b) { return a == null || a == b ? b : b == null ? a : isMaybe(a) || isMaybe(b) ? ValueFact.There.MAYBE : ValueFact.There.OPEN; }
  private static boolean isMaybe(ValueFact.There t) { return t == ValueFact.There.NULL || t == ValueFact.There.MAYBE; }

  /** What is there behind a statement: null when nothing comes out of it. A variable that a branch gives a value to has to be there anew in every branch. */
  private Set<String> run(Statement s, Set<String> in) {
    switch (s) {
      case Block b -> { return run(b.statements(), in); }
      case IfStatement i -> {
        Set<String> seen = without(s, effects(i.getExpression(), in)), yes = run(i.getThenStatement(), more(i.getExpression(), true, seen)), no = more(i.getExpression(), false, seen); if (i.getElseStatement() != null) no = run(i.getElseStatement(), no);
        if (yes == null || no == null) return yes == null ? no : yes; yes.retainAll(no); return yes;
      }
      case ReturnStatement r -> { if (r.getExpression() != null) given.add(returned(r.getExpression(), in)); return null; }
      case YieldStatement y -> { given.add(value(y.getExpression(), in)); return null; }
      case ThrowStatement t -> { return null; } case BreakStatement b -> { return null; } case ContinueStatement c -> { return null; }
      case ExpressionStatement x when Code.bare(x.getExpression()) instanceof Assignment a && name(a.getLeftHandSide()) instanceof String to -> { Set<String> out = effects(a.getRightHandSide(), in); return set(to, a.getOperator() != Assignment.Operator.ASSIGN || !isMarked(a.getRightHandSide()) && value(a.getRightHandSide(), out) == ValueFact.There.YES, out); }
      case ExpressionStatement x -> { return effects(x.getExpression(), in); }
      case VariableDeclarationStatement d -> { Set<String> out = in; for (Object o : d.fragments()) out = declare((VariableDeclarationFragment) o, out); return out; }
      case SwitchStatement w -> { cases(w.statements()); return without(s, in); }
      case AssertStatement a -> { return in; } case TypeDeclarationStatement t -> { return in; }
      default -> { s.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { if (n == s || n instanceof CatchClause) return true; if (n instanceof Statement inside) run(inside, new HashSet<>()); return false; } }); return without(s, in); }
    }
  }
  private Set<String> run(List<?> all, Set<String> in) { Set<String> out = new HashSet<>(in); for (Object s : all) if ((out = run((Statement) s, out)) == null) return null; return out; }
  private void cases(List<?> all) { Set<String> now = new HashSet<>(); for (Object s : all) now = s instanceof SwitchCase || now == null ? new HashSet<>() : run((Statement) s, now); }
  private Set<String> declare(VariableDeclarationFragment f, Set<String> in) {
    Expression e = Code.bare(f.getInitializer()); if (e == null) return in; Set<String> out = effects(e, in); if (e instanceof Assignment a && name(a.getLeftHandSide()) instanceof String to) out = set(to, value(a.getRightHandSide(), out) == ValueFact.There.YES, out);
    return set(f.getName().getIdentifier(), !(e instanceof SimpleName) && value(e, out) == ValueFact.There.YES, out);
  }
  /** A parameter that is there by its annotation only says so where it is returned. */
  private boolean isMarked(Expression e) { return Code.bare(e) instanceof SimpleName n && marked.contains(n.getIdentifier()); }
  private static Set<String> set(String name, boolean isThere, Set<String> in) { Set<String> out = new HashSet<>(in); if (isThere) out.add(name); else out.remove(name); return out; }
  private String name(Expression e) { return e instanceof SimpleName n && names.contains(n.getIdentifier()) ? n.getIdentifier() : null; }

  /** Without the variables that a statement gives a value to. */
  private Set<String> without(ASTNode at, Set<String> in) {
    Set<String> out = new HashSet<>(in); at.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (Code.isWritten(n)) out.remove(n.getIdentifier()); return false; } }); return out;
  }
  /** What is known when an expression was calculated: whose members it surely uses, and whom it gives a value. */
  private Set<String> effects(Expression e, Set<String> in) {
    Set<String> out = without(e, in); e.accept(new ASTVisitor() {
      private void uses(Expression of) { if (name(of) instanceof String n) out.add(n); }
      @Override public boolean visit(MethodInvocation n) { uses(n.getExpression()); return true; } @Override public boolean visit(FieldAccess n) { uses(n.getExpression()); return true; } @Override public boolean visit(QualifiedName n) { uses(n.getQualifier()); return true; } @Override public boolean visit(ArrayAccess n) { uses(n.getArray()); return true; }
      @Override public boolean visit(InfixExpression n) { if (n.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR) return true; n.getLeftOperand().accept(this); return false; }
      @Override public boolean visit(ConditionalExpression n) { n.getExpression().accept(this); return false; } @Override public boolean visit(SwitchExpression n) { n.getExpression().accept(this); return false; }
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return out;
  }
  /** What a condition says when it is true, or when it is not. */
  private Set<String> more(Expression e, boolean value, Set<String> in) { Set<String> out = new HashSet<>(); tests(e, value, out); out = without(e, out); out.addAll(in); return out; }
  private void tests(Expression e, boolean value, Set<String> out) {
    e = Code.bare(e);
    switch (e) {
      case PrefixExpression p when p.getOperator() == PrefixExpression.Operator.NOT -> tests(p.getOperand(), !value, out);
      case InfixExpression i when i.getOperator() == (value ? InfixExpression.Operator.CONDITIONAL_AND : InfixExpression.Operator.CONDITIONAL_OR) -> { for (Expression x : Common.parts(i)) tests(x, value, out); }
      case InfixExpression i when i.getOperator() == (value ? InfixExpression.Operator.NOT_EQUALS : InfixExpression.Operator.EQUALS) -> { Expression a = Code.bare(i.getLeftOperand()), b = Code.bare(i.getRightOperand()); if ((b instanceof NullLiteral ? name(a) : a instanceof NullLiteral ? name(b) : null) instanceof String n) out.add(n); }
      case InstanceofExpression i when value -> { if (name(Code.bare(i.getLeftOperand())) instanceof String n) out.add(n); }
      case PatternInstanceofExpression i when value -> { if (name(Code.bare(i.getLeftOperand())) instanceof String n) out.add(n); }
      case null, default -> { }
    }
  }

  private ValueFact.There returned(Expression e, Set<String> in) {
    Expression x = Code.bare(e); return x instanceof ThisExpression || x instanceof MethodInvocation c && (calls.apply(c) == ValueFact.There.YES || c.getName().getIdentifier().equals("orElse") && c.arguments().size() == 1 && c.arguments().get(0) instanceof StringLiteral) ? ValueFact.There.YES : value(x, in);
  }
  private ValueFact.There value(Expression e, Set<String> in) {
    e = Code.bare(e); return switch (e) {
      case NullLiteral n -> ValueFact.There.NULL; case CastExpression c -> c.getType() instanceof PrimitiveType ? ValueFact.There.OPEN : value(c.getExpression(), in);
      // Numbers that two calls give are not followed through "?:".
      case ConditionalExpression c when Code.type(c) != null && Code.type(c).isPrimitive() && Code.bare(c.getThenExpression()) instanceof MethodInvocation && Code.bare(c.getElseExpression()) instanceof MethodInvocation -> ValueFact.There.OPEN;
      case ConditionalExpression c -> join(value(c.getThenExpression(), more(c.getExpression(), true, in)), value(c.getElseExpression(), more(c.getExpression(), false, in)));
      case SwitchExpression w -> { ValueReturns own = new ValueReturns(names, marked, calls); own.cases(w.statements()); yield own.all(); }
      case SimpleName n -> in.contains(n.getIdentifier()) || marked.contains(n.getIdentifier()) ? ValueFact.There.YES : ValueFact.There.OPEN;
      // The result of requireNonNull only counts where it is returned.
      case MethodInvocation c -> { ValueFact.There t = calls.apply(c); yield t == null || t == ValueFact.There.YES && !c.getName().getIdentifier().equals("requireNonNull") ? t : ValueFact.There.OPEN; }
      case InfixExpression i -> ValueFact.There.YES; case StringLiteral l -> ValueFact.There.YES; case TextBlock l -> ValueFact.There.YES; case NumberLiteral l -> ValueFact.There.YES; case CharacterLiteral l -> ValueFact.There.YES; case BooleanLiteral l -> ValueFact.There.YES;
      case ClassInstanceCreation c -> ValueFact.There.YES; case ArrayCreation c -> ValueFact.There.YES; case LambdaExpression l -> ValueFact.There.YES; case MethodReference m -> ValueFact.There.YES; default -> ValueFact.There.OPEN;
    };
  }
}
