import org.eclipse.jdt.core.dom.*;

/** Inspections about what a newer Java offers, and imports. */
final class LevelChecks extends ASTVisitor {
  private final Report r;
  LevelChecks(Report report) { r = report; }
}
