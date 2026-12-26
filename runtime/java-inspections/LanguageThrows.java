import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.dom.*;

/** Exceptions that a method says it throws, but that nothing in it throws. */
final class LanguageThrows extends ASTVisitor {
  private static final String ID = "RedundantThrows";
  private static final Set<Integer> UNKNOWN = Set.of(IProblem.UndefinedMethod, IProblem.ParameterMismatch, IProblem.UndefinedConstructor);
  private final Report r;
  LanguageThrows(Report report) { r = report; }

  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (!r.on(ID) || own == null || n.getBody() == null || n.thrownExceptionTypes().isEmpty() || isWrong(n)) return true;
    List<ITypeBinding> met = LanguageExceptions.of(n); List<Type> all = new ArrayList<>(); for (Object item : n.thrownExceptionTypes()) all.add((Type) item);
    for (Type type : all) {
      ITypeBinding t = type.resolveBinding(); if (t == null || Code.isA(t, "java.lang.RuntimeException") || Code.isA(t, "java.lang.Error") || met.stream().anyMatch(e -> !Common.isUnchecked(e) && e.isSubTypeCompatible(t))) continue;
      Report.Problem p = r.add(ID, type, "'" + own.getName() + "()' never throws '" + t.getName() + "'"); String title = "Remove '" + t.getName() + "' from '" + own.getName() + "()' throws list"; untold(p, title, n.getJavadoc(), t);
      if (all.size() > 1) DeclarationMethods.leave(r, p, title, all, all.indexOf(type)); else alone(p, title, type); p.unless(own).caught = Code.name(t);
    }
    return true;
  }
  /** Takes out the only type of a list, and with it the word "throws". */
  private void alone(Report.Problem p, String title, Type type) {
    int word = r.text.lastIndexOf("throws", type.getStartPosition()), from = word; while (Character.isWhitespace(r.text.charAt(from - 1))) from--;
    if (r.text(word + 6, type.getStartPosition()).isBlank()) p.fix(title, from, Code.end(type), ""); else p.fix(title, word, word + 6, "").fix(title, type, "");
  }
  /** Takes out what the Javadoc says about the exception and those below it. */
  private void untold(Report.Problem p, String title, Javadoc doc, ITypeBinding t) {
    if (doc == null) return; List<?> all = doc.tags(); int stop = Code.end(doc); if (r.text.startsWith("/*", doc.getStartPosition())) stop -= 2;
    for (int i = 0; i < all.size(); i++) {
      TagElement tag = (TagElement) all.get(i); if (!TagElement.TAG_THROWS.equals(tag.getTagName()) || tag.fragments().isEmpty() || !(tag.fragments().get(0) instanceof Name name) || !(name.resolveBinding() instanceof ITypeBinding told) || told.isRecovered() || !told.isSubTypeCompatible(t)) continue;
      int from = tag.getStartPosition(), to = stop; if (i + 1 < all.size()) { p.fix(title, from, ((TagElement) all.get(i + 1)).getStartPosition(), ""); continue; }
      while (Character.isWhitespace(r.text.charAt(to - 1)) || r.text.charAt(to - 1) == '*' && r.text(start(to - 1), to - 1).isBlank()) to--;
      int line = start(from); if (line > doc.getStartPosition()) { from = line - 1; if (r.text.charAt(from - 1) == '\r') from--; } p.fix(title, from, to, "");
    }
  }
  private int start(int place) { return r.text.lastIndexOf('\n', place - 1) + 1; }
  /** What a call throws that the compiler can't find is not known. */
  private boolean isWrong(MethodDeclaration n) { for (IProblem p : r.unit.getProblems()) if (UNKNOWN.contains(p.getID()) && !List.of(p.getArguments()).contains("void") && p.getSourceStart() >= n.getBody().getStartPosition() && p.getSourceEnd() < Code.end(n)) return true; return false; }
}
