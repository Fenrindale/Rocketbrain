import org.eclipse.jdt.core.dom.*;

/** Inspections about calls and values that hardly do what they say. */
final class UseChecks extends ASTVisitor {
  private final Report r;
  UseChecks(Report report) { r = report; }
}
