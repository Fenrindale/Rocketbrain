import org.eclipse.jdt.core.dom.*;

/** Inspections about the way the code takes: conditions, loops, values of variables, numbers and speed. */
final class FlowChecks extends ASTVisitor {
  private final Report r;
  FlowChecks(Report report) { r = report; }
}
