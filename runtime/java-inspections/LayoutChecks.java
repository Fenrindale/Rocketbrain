import org.eclipse.jdt.core.dom.*;

/** Inspections about statements, blocks, lambdas and declarations that can be written another way. */
final class LayoutChecks extends ASTVisitor {
  private final Report r;
  LayoutChecks(Report report) { r = report; }
}
