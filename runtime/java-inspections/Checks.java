import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Everything that looks at one file by itself, each group in a file of its own. */
final class Checks {
  static List<ASTVisitor> of(Report report, StatementChecks statements, DeclarationChecks declarations) {
    return List.of(new ExpressionChecks(report), statements, declarations,
      new LayoutChecks(report),
      new WordingChecks(report),
      new FlowChecks(report),
      new LevelChecks(report),
      new BugChecks(report),
      new UseChecks(report),
      new RedundancyChecks(report),
      new ClassChecks(report),
      new LibraryChecks(report));
  }
}
