import org.eclipse.jdt.core.dom.*;

/** Inspections about code that uses a library: tests, logging, Lombok, properties, web. */
final class LibraryChecks extends ASTVisitor {
  private final Report r;
  LibraryChecks(Report report) { r = report; }
}
