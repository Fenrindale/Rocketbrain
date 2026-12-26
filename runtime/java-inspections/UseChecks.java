import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about calls and values that hardly do what they say. */
final class UseChecks extends ASTVisitor {
  private final List<ASTVisitor> parts;
  UseChecks(Report r) { parts = List.of(new UseCalls(r), new UseDates(r), new UseStatements(r), new UseCompare(r), new UseNames(r), new UseThrown(r), new UseObjects(r)); }
  /** Each part goes over the file by itself, so that trouble in one of them costs nothing of the others. */
  @Override public boolean visit(CompilationUnit n) { for (ASTVisitor part : parts) Checks.look(n, part); return false; }
}
