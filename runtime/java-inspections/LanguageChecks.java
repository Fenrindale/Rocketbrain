import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about what the compiler of the Java engine tells in another way than the original: these look for themselves, each group in a file of its own. */
final class LanguageChecks extends ASTVisitor {
  private final Report r;
  LanguageChecks(Report report) { r = report; }
  @Override public boolean visit(CompilationUnit n) {
    LanguageText text = new LanguageText(r);
    // Code that one group cannot read keeps the others from nothing.
    for (ASTVisitor group : List.of(new LanguageStatements(r, text), new LanguageThrows(r), new LanguageNames(r, text), new LanguageMembers(r, text), new LanguageCalls(r), new LanguageBoxes(r), new LanguageCasts(r), new LanguageGenerics(r, text), new LanguageRaw(r), new LanguageOld(r, text), new LanguageClosing(r), new LanguageTexts(r), new LanguageDocs(r), new LanguageTags(r), new LanguageUnused(r))) try { n.accept(group); } catch (RuntimeException e) { System.err.println(group.getClass().getName() + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); }
    return false;
  }
}
