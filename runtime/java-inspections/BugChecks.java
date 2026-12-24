import org.eclipse.jdt.core.dom.*;

/** Inspections about code that hardly does what it says. */
final class BugChecks extends ASTVisitor {
  private final Report r;
  BugChecks(Report report) { r = report; }
}
