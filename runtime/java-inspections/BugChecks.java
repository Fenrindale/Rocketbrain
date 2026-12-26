import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about code that hardly does what it says. */
final class BugChecks extends ASTVisitor {
  private final List<ASTVisitor> parts;
  BugChecks(Report r) { parts = List.of(new BugCalls(r), new BugStreams(r), new BugClasses(r), new BugValues(r), new BugKeys(r), new BugArrays(r), new BugTexts(r), new BugContracts(r), new BugConstants(r)); }
  /** Each part goes over the file by itself, so that trouble in one of them costs nothing of the others. */
  @Override public boolean visit(CompilationUnit n) { for (ASTVisitor part : parts) Checks.look(n, part); return false; }
}
