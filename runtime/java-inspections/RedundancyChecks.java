import org.eclipse.jdt.core.dom.*;

/** Inspections about code that says something twice. */
final class RedundancyChecks extends ASTVisitor {
  private final Report r;
  RedundancyChecks(Report report) { r = report; }
}
