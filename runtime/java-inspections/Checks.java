import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Everything that looks at one file by itself, each group in a file of its own. */
final class Checks {
  static List<ASTVisitor> of(Report report, StatementChecks statements, DeclarationChecks declarations) {
    return List.of(new ExpressionChecks(report), statements, declarations,
      new LanguageChecks(report),
      new ValueChecks(report),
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
  /** Lets a check go over a file. */
  static void look(CompilationUnit unit, ASTVisitor check) { attempt(check.getClass().getName(), () -> unit.accept(check)); }
  /** Trouble in one part costs nothing of the others. */
  static void attempt(String name, Runnable part) { try { part.run(); } catch (RuntimeException | StackOverflowError e) { System.err.println(name + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } }
}
