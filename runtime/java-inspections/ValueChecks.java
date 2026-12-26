import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.eclipse.jdt.core.dom.*;

/** Inspections about what the values of variables can be at a place: data flow. */
final class ValueChecks extends ASTVisitor {
  private final Report r; private final ValueNumbers numbers; private ValueUses uses; private int depth;
  ValueChecks(Report report) { r = report; numbers = new ValueNumbers(r); }

  @Override public boolean visit(CompilationUnit n) { uses = new ValueUses(r, known()); return true; }
  @Override public void endVisit(CompilationUnit n) { uses.variables(); }
  @SuppressWarnings("unchecked") private static List<VariableDeclaration> parameters(List<?> all) { return (List<VariableDeclaration>) all; }
  private static final String[] FLOW = { "ConstantValue", "DataFlowIssue", "UnreachableCode", "OptionalGetWithoutIsPresent", "ExpressionComparedToItself", "RedundantOperationOnEmptyContainer" };
  /** The walk through a method also goes into the classes and lambdas in it. */
  private void walk(ASTNode code, java.util.function.Consumer<ValueFlow> run) { if (depth > 0 || code == null || !r.on(FLOW)) return; if (r.on("UnreachableCode") && ValueFindings.hasAssert(code)) safely(run, new ValueFindings(r, false), false); safely(run, new ValueFindings(r, true), !r.on("DataFlowIssue.IGNORE_ASSERT_STATEMENTS", "ConstantValue.IGNORE_ASSERT_STATEMENTS")); }
  /** Code that is half written lacks much of what the compiler says about it: when that stops the walk, the other methods are still looked at. */
  private void safely(java.util.function.Consumer<ValueFlow> run, ValueFindings found, boolean isBelieving) { try { run.accept(new ValueFlow(r.unit, known(), found, isBelieving)); } catch (RuntimeException | StackOverflowError e) { if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } }
  private ValueKnown known; private ValueKnown known() { if (known == null) known = new ValueKnown(r.unit); return known; }
  @Override public boolean visit(MethodDeclaration n) { marks().method(n); uses.body(n.getBody(), parameters(n.parameters()), Common.owner(n)); if (!n.isConstructor()) walk(n.getBody(), f -> f.run(n.getBody(), n.parameters(), n.resolveBinding())); nulls(n); depth++; return true; }
  /** Parameters that somebody in this file gives null for, though the method cannot do without them. */
  private void nulls(MethodDeclaration n) {
    if (n.getBody() == null || n.parameters().isEmpty() || !r.on("DataFlowIssue") || !(n.resolveBinding() instanceof IMethodBinding m)) return; if (nulls == null) nulls = nulls(r.unit);
    for (int i : nulls.getOrDefault(m.getKey(), Set.of())) if (n.parameters().get(i) instanceof SingleVariableDeclaration p && !p.isVarargs() && p.resolveBinding() != null && ValueKnown.saidOf(m, i) == ValueFact.There.OPEN && !known().wants(m, i) && !isWritten(n, p.resolveBinding()) && flow().needs(n, i)) r.add("DataFlowIssue", p.getName(), "The method always fails when '" + p.getName().getIdentifier() + "' is null");
  }
  private ValueFlow flow() { return new ValueFlow(r.unit, known(), new ValueFindings(r, true), true); }
  private Map<String, Set<Integer>> nulls;
  /** The methods that are called with a plain null, and for which parameters. */
  private static Map<String, Set<Integer>> nulls(CompilationUnit unit) {
    Map<String, Set<Integer>> all = new HashMap<>(); unit.accept(new ASTVisitor() { @Override public boolean visit(NullLiteral n) { if (n.getLocationInParent() instanceof ChildListPropertyDescriptor list && list.getId().equals("arguments") && Code.method(n.getParent()) instanceof IMethodBinding m) { int i = ((List<?>) n.getParent().getStructuralProperty(list)).indexOf(n); if (i >= 0 && i < m.getParameterTypes().length) all.computeIfAbsent(m.getMethodDeclaration().getKey(), k -> new TreeSet<>()).add(i); } return false; } }); return all;
  }
  private static boolean isWritten(MethodDeclaration m, IVariableBinding v) { boolean[] found = { false }; m.getBody().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= v.isEqualTo(n.resolveBinding()) && Code.isWritten(n); return false; } }); return found[0]; }
  @Override public void endVisit(MethodDeclaration n) { depth--; }
  @Override public boolean visit(Initializer n) { uses.body(n.getBody(), List.of(), Common.owner(n)); depth++; return true; }
  @Override public void endVisit(Initializer n) { depth--; }
  private ValueMarkChecks marks; private ValueMarkChecks marks() { if (marks == null) marks = new ValueMarkChecks(r, known()); return marks; }
  @Override public boolean visit(MarkerAnnotation n) { marks().use(n); return true; }
  @Override public boolean visit(SingleVariableDeclaration n) { marks().variable(n); return true; }
  @Override public boolean visit(VariableDeclarationStatement n) { marks().variable(n); return true; }
  @Override public boolean visit(AnnotationTypeMemberDeclaration n) { marks().member(n); return true; }
  @Override public boolean visit(EnumConstantDeclaration n) { marks().member(n); return true; }
  @Override public boolean visit(TypeParameter n) { marks().parameter(n); return true; }
  @Override public boolean visit(FieldDeclaration n) { new ValueInit(r).field(n); marks().field(n); depth++; return true; }
  @Override public void endVisit(FieldDeclaration n) { depth--; }
  private ValueLoops loops; private ValueLoops loops() { if (loops == null) loops = new ValueLoops(r, known()); return loops; }
  @Override public boolean visit(IfStatement n) { if (r.on("ConstantValue")) new ValueFindings(r, true).literal(n.getExpression(), false); return true; }
  @Override public boolean visit(WhileStatement n) { loops().condition(n, n.getExpression()); return true; }
  @Override public boolean visit(ForStatement n) { loops().index(n); loops().condition(n, n.getExpression()); return true; }
  @Override public boolean visit(DoStatement n) { loops().condition(n, n.getExpression()); if (r.on("ConstantValue") && !isLeft(n)) new ValueFindings(r, true).literal(n.getExpression(), true); return true; }
  /** "do { … break; … } while (false)" is a way to leave a block. */
  private static boolean isLeft(DoStatement loop) {
    boolean[] found = { false }; loop.getBody().accept(new ASTVisitor() {
      private boolean leaves(ASTNode n, SimpleName label) { if (label == null) { ASTNode up = n.getParent(); while (!Code.isLoop(up) && !(n instanceof BreakStatement && up instanceof SwitchStatement)) up = up.getParent(); found[0] |= up == loop; } else for (ASTNode up = loop.getParent(); up instanceof LabeledStatement l; up = up.getParent()) found[0] |= l.getLabel().getIdentifier().equals(label.getIdentifier()); return false; }
      @Override public boolean visit(BreakStatement n) { return leaves(n, n.getLabel()); } @Override public boolean visit(ContinueStatement n) { return leaves(n, n.getLabel()); } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    }); return found[0];
  }
  @Override public void endVisit(InfixExpression n) { numbers.visit(n); nullness().chain(n); }
  @Override public boolean visit(MethodInvocation n) { nullness().call(n); return true; }
  private ValueNulls nullness; private ValueNulls nullness() { if (nullness == null) nullness = new ValueNulls(r, known()); return nullness; }
  @Override public void endVisit(PrefixExpression n) { numbers.visit(n); }
  @Override public boolean visit(LambdaExpression n) { uses.body(n.getBody(), parameters(n.parameters()), Common.owner(n)); return true; }
  @Override public boolean visit(TypeDeclaration n) { if (!n.isInterface()) marks().type(n, n.superInterfaceTypes()); uses.fields(n, n.bodyDeclarations(), n.resolveBinding()); walk(n, f -> f.run(n)); return true; }
  @Override public boolean visit(EnumDeclaration n) { marks().type(n, n.superInterfaceTypes()); uses.fields(n, n.bodyDeclarations(), n.resolveBinding()); walk(n, f -> f.run(n)); return true; }
  @Override public boolean visit(AnonymousClassDeclaration n) { uses.fields(n, n.bodyDeclarations(), n.resolveBinding()); return true; }
  @Override public boolean visit(RecordDeclaration n) { marks().type(n, n.superInterfaceTypes()); uses.fields(n, n.bodyDeclarations(), n.resolveBinding()); walk(n, f -> f.run(n)); return true; }
}
