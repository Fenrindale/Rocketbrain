import org.eclipse.jdt.core.dom.*;

/** Inspections about code that says something twice. */
final class RedundancyChecks extends ASTVisitor {
  private final RedundancyLeaving leaving; private final RedundancyCalls calls; private final RedundancyRanges ranges; private final RedundancyTexts texts; private final RedundancyWrappers wrappers; private final RedundancyFunctions functions; private final RedundancyComparators comparators; private final RedundancyStreams streams; private final RedundancyOptionals optionals; private final RedundancyTrivial trivial; private final RedundancyCollections collections; private final RedundancyTimes times; private final RedundancyBuilders builders; private final RedundancyCasts casts; private final RedundancyNarrowing narrowing; private final RedundancyTwice twice; private final RedundancyEquality equality; private final RedundancyLombok lombok;
  RedundancyChecks(Report report) { RedundancyCode code = new RedundancyCode(report); leaving = new RedundancyLeaving(code); calls = new RedundancyCalls(code); RedundancyPurity purity = new RedundancyPurity(report.unit); ranges = new RedundancyRanges(code, purity); texts = new RedundancyTexts(code); wrappers = new RedundancyWrappers(code); functions = new RedundancyFunctions(code); comparators = new RedundancyComparators(code); streams = new RedundancyStreams(code); optionals = new RedundancyOptionals(code); trivial = new RedundancyTrivial(code, purity); collections = new RedundancyCollections(code); times = new RedundancyTimes(code); builders = new RedundancyBuilders(code, purity); casts = new RedundancyCasts(code); narrowing = new RedundancyNarrowing(code); twice = new RedundancyTwice(code); equality = new RedundancyEquality(code, purity); lombok = new RedundancyLombok(code); }

  @Override public boolean visit(BreakStatement n) { leaving.jump(n); return true; }
  @Override public boolean visit(ContinueStatement n) { leaving.jump(n); return true; }
  @Override public boolean visit(SwitchStatement n) { leaving.choose(n, n.getExpression(), n.statements()); return true; }
  @Override public boolean visit(SwitchExpression n) { leaving.choose(n, n.getExpression(), n.statements()); return true; }
  @Override public boolean visit(InfixExpression n) { calls.compare(n); ranges.range(n); times.compare(n); equality.compare(n); return true; }
  @Override public boolean visit(PrefixExpression n) { optionals.not(n); return true; }
  @Override public boolean visit(IfStatement n) { ranges.length(n); collections.check(n); return true; }
  @Override public boolean visit(VariableDeclarationStatement n) { collections.local(n); return true; }
  @Override public boolean visit(VariableDeclarationFragment n) { builders.local(n); return true; }
  @Override public boolean visit(EnhancedForStatement n) { collections.loop(n); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { if (fits(n.resolveMethodBinding(), n.arguments().size())) collections.call(n); return true; }
  @Override public boolean visit(CastExpression n) { casts.repeated(n); narrowing.narrow(n); return true; }
  @Override public boolean visit(ArrayAccess n) { ranges.element(n); return true; }
  @Override public boolean visit(LambdaExpression n) { functions.fold(n); functions.parameters(n); functions.excess(n); twice.look(n.getBody()); return true; }
  @Override public boolean visit(ExpressionMethodReference n) { functions.fold(n); return true; }
  @Override public boolean visit(MethodDeclaration n) { functions.varied(n); twice.look(n.getBody()); return true; }
  @Override public boolean visit(TypeDeclaration n) { lombok.look(n); return true; }
  @Override public boolean visit(EnumDeclaration n) { lombok.look(n); return true; }
  @Override public boolean visit(Initializer n) { twice.look(n.getBody()); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { if (fits(n.resolveConstructorBinding(), n.arguments().size())) { calls.open(n); builders.whole(n); } return true; }
  @Override public boolean visit(MethodInvocation n) { if (!fits(n.resolveMethodBinding(), n.arguments().size())) return true; calls.ofClass(n); calls.count(n); ranges.element(n); texts.replace(n); texts.escape(n); wrappers.wrap(n); comparators.order(n); streams.step(n); streams.collector(n); optionals.chain(n); trivial.call(n); collections.call(n); times.call(n); return true; }
  /** While a call is being written the compiler names the nearest method, whose parameters can be more or fewer than the arguments. */
  private static boolean fits(IMethodBinding m, int count) { return m == null || (m.isVarargs() ? count >= m.getParameterTypes().length - 1 : count == m.getParameterTypes().length); }
}
