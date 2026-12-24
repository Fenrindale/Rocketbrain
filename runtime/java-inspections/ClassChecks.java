import org.eclipse.jdt.core.dom.*;

/** Inspections about classes and their members: structure, access, threads, serialization, reflection. */
final class ClassChecks extends ASTVisitor {
  private final Report r;
  ClassChecks(Report report) { r = report; }
}
