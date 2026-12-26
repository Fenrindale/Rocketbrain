import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at one expression. */
final class ExpressionChecks extends ASTVisitor {
  private final List<ASTVisitor> parts;
  ExpressionChecks(Report r) {
    ExpressionText texts = new ExpressionText(r); ExpressionPurity purity = new ExpressionPurity(r); ExpressionValues values = new ExpressionValues(r); ExpressionReferences references = new ExpressionReferences(r); ExpressionFunctions functions = new ExpressionFunctions(r, references);
    parts = List.of(new ExpressionOperators(r, texts, purity, values), new ExpressionCalls(r, texts, purity, values), new ExpressionStrings(r, texts, purity), new ExpressionSums(r, texts, values), new ExpressionCovered(r, texts, values), new ExpressionBoxes(r, texts, purity),
      new ExpressionLambdas(r, texts, references), new ExpressionAnonymous(r, texts, references), new ExpressionMaps(r, texts, purity, functions), new ExpressionCollections(r, texts, values),
      new ExpressionStreams(r, texts, values, new ExpressionReads(r, purity), new ExpressionSources(r, texts, values, functions, references), references));
  }
  /** Each part goes over the file by itself, so that trouble in one of them costs nothing of the others. */
  @Override public boolean visit(CompilationUnit n) { for (ASTVisitor part : parts) try { n.accept(part); } catch (RuntimeException e) { System.err.println(part.getClass().getName() + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } return false; }
}
