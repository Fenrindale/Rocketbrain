import org.eclipse.jdt.core.dom.*;

/** Inspections about the way the code takes: conditions, loops, values of variables, numbers and speed. */
final class FlowChecks extends ASTVisitor {
  private final FlowConditions conditions; private final FlowChoices choices; private final FlowLoops loops; private final FlowTail tail; private final FlowNumbers numbers; private final FlowValues values; private final FlowBraces braces; private final FlowArguments arguments; private final FlowWrappers wrappers;
  FlowChecks(Report report) { FlowCode code = new FlowCode(report); FlowPurity purity = new FlowPurity(report.unit); conditions = new FlowConditions(code, purity); choices = new FlowChoices(code); loops = new FlowLoops(code, purity); tail = new FlowTail(code, purity); numbers = new FlowNumbers(code); values = new FlowValues(code, purity); braces = new FlowBraces(code); arguments = new FlowArguments(report); wrappers = new FlowWrappers(report); }
  @Override public boolean visit(VariableDeclarationStatement n) { wrappers.declare(n, n.getType(), n.fragments()); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { if (n.getParent() instanceof ForStatement) wrappers.declare(n, n.getType(), n.fragments()); return true; }
  @Override public boolean visit(MethodInvocation n) { values.call(n); arguments.call(n); return true; } @Override public boolean visit(SuperMethodInvocation n) { values.call(n); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { values.create(n); braces.create(n); return true; } @Override public boolean visit(ArrayCreation n) { values.array(n); return true; }
  @Override public boolean visit(MethodDeclaration n) { tail.method(n); return true; }

  @Override public boolean visit(AssertStatement n) { conditions.assertion(n); return true; }
  @Override public boolean visit(IfStatement n) { conditions.check(n); return true; }
  @Override public boolean visit(InfixExpression n) { conditions.operands(n); numbers.compare(n); return true; }
  @Override public boolean visit(PrefixExpression n) { conditions.not(n); numbers.minus(n); return true; }
  @Override public boolean visit(NumberLiteral n) { numbers.number(n); numbers.minus(n); return true; }
  @Override public boolean visit(StringLiteral n) { numbers.letter(n, n.getLiteralValue()); return true; } @Override public boolean visit(TextBlock n) { numbers.letter(n, n.getLiteralValue()); return true; }
  @Override public boolean visit(ConditionalExpression n) { choices.choice(n); return true; }
  @Override public boolean visit(SwitchExpression n) { choices.push(n, n.statements()); loops.branches(n.statements()); return true; }
  @Override public boolean visit(SwitchStatement n) { choices.push(n, n.statements()); loops.branches(n.statements()); return true; }
  @Override public boolean visit(WhileStatement n) { loops.loop(n); return true; } @Override public boolean visit(DoStatement n) { loops.loop(n); return true; }
  @Override public boolean visit(ForStatement n) { loops.loop(n); return true; } @Override public boolean visit(EnhancedForStatement n) { loops.loop(n); return true; }
}
