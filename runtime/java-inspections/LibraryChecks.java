import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about code that uses a library: tests, logging, Lombok, properties, web. */
final class LibraryChecks extends ASTVisitor {
  private final List<ASTVisitor> parts;
  LibraryChecks(Report r) { parts = List.of(new LibraryAsserts(r), new LibraryTests(r), new LibraryLogs(r), new LibraryLombok(r), new LibraryMarks(r)); }
  /** Each part goes over the file by itself, so that trouble in one of them costs nothing of the others. */
  @Override public boolean visit(CompilationUnit n) { for (ASTVisitor part : parts) Checks.look(n, part); return false; }
}
