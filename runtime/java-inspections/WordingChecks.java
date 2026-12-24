import org.eclipse.jdt.core.dom.*;

/** Inspections about expressions, annotations and names that can be written another way. */
final class WordingChecks extends ASTVisitor {
  private final Report r;
  WordingChecks(Report report) { r = report; }
}
