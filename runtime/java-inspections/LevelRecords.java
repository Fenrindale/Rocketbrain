import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;
import org.eclipse.jdt.core.dom.*;

/** o instanceof Point p, of which only the parts are used: the pattern can name them itself. */
final class LevelRecords {
  private final Report r;
  LevelRecords(Report report) { r = report; }

  void check(PatternInstanceofExpression n) {
    if (!r.on("DeconstructionCanBeUsed") || r.level < 21 || !(n.getPattern() instanceof TypePattern pattern) || !(pattern.getPatternVariable2() instanceof SingleVariableDeclaration d) || d.resolveBinding() == null) return; ITypeBinding type = d.resolveBinding().getType(); ASTNode body = Code.body(n); if (type == null || !type.isRecord() || body == null) return;
    List<IVariableBinding> parts = parts(type); if (parts.isEmpty()) return; List<List<Expression>> reads = new ArrayList<>(); for (int i = 0; i < parts.size(); i++) reads.add(new ArrayList<>());
    for (SimpleName use : Code.uses(body, d.resolveBinding())) { Expression read = part(use); int at = read == null ? -1 : index(parts, read); if (at < 0) return; reads.get(at).add(read); } for (List<Expression> own : reads) if (own.isEmpty()) return;
    Report.Problem p = r.add("DeconstructionCanBeUsed", d.getType(), "The parts of '" + d.getName() + "' are all that is used: the pattern can name them"); String title = "Replace with record pattern"; for (List<Expression> own : reads) for (Expression read : own) if (Code.outmost(read).getParent() instanceof ExpressionStatement || LevelTypes.written(Code.type(read), n) == null) return;
    List<String> words = new ArrayList<>(), names = new ArrayList<>(); List<VariableDeclarationFragment> gone = new ArrayList<>();
    for (int i = 0; i < parts.size(); i++) {
      String name = null; List<Expression> own = reads.get(i); List<VariableDeclarationFragment> locals = new ArrayList<>(); boolean one = true; for (Expression read : own) if (Code.above(read) instanceof VariableDeclarationFragment f && f.getParent() instanceof VariableDeclarationStatement s && s.getParent() instanceof Block && f.resolveBinding() != null) { locals.add(f); if (locals.size() > 1) one &= f.resolveBinding().isEffectivelyFinal(); }
      if (!locals.isEmpty() && one) { name = locals.get(0).getName().getIdentifier(); gone.addAll(locals); IVariableBinding first = locals.get(0).resolveBinding(); if (locals.size() > 1 && !first.isEffectivelyFinal()) return; for (VariableDeclarationFragment f : locals) if (f != locals.get(0)) for (SimpleName use : Code.uses(body, f.resolveBinding())) p.fix(title, use, name); if (!first.isEffectivelyFinal() && own.size() > 1) return; }
      if (name == null) name = free(n, parts.get(i).getName(), names); names.add(name); for (Expression read : own) if (!(Code.above(read) instanceof VariableDeclarationFragment f && gone.contains(f))) p.fix(title, read, name);
      ITypeBinding t = parts.get(i).getType(); words.add(LevelTypes.written(type.isRawType() ? t.getErasure() : t, n) + " " + name);
    }
    for (VariableDeclarationFragment f : gone) { VariableDeclarationStatement s = (VariableDeclarationStatement) f.getParent(); if (gone.containsAll(s.fragments())) { if (s.fragments().get(0) != f) continue; String notes = LevelHelp.kept(r, s).stripTrailing(); if (notes.isEmpty()) LevelHelp.drop(p, r, title, s); else p.fix(title, s, notes); } else { int at = s.fragments().indexOf(f); if (at > 0) p.fix(title, Code.end((ASTNode) s.fragments().get(at - 1)), Code.end(f), ""); else p.fix(title, f.getStartPosition(), ((ASTNode) s.fragments().get(1)).getStartPosition(), ""); } }
    int from = d.getStartPosition(), end = Code.end(n.getLeftOperand()), key = r.text.indexOf("instanceof", end) + 10; if (r.text(key, from).strip().equals("final")) from -= r.text(key, from).stripLeading().length(); p.fix(title, from, Code.end(d), r.text(d.getType()) + "(" + String.join(", ", words) + ")");
  }
  /** The components of a record in their order, which only the numbers of its fields still tell. */
  static List<IVariableBinding> parts(ITypeBinding record) { List<IVariableBinding> all = new ArrayList<>(); for (IVariableBinding f : record.getDeclaredFields()) if (!Modifier.isStatic(f.getModifiers())) all.add(f); all.sort(java.util.Comparator.comparingInt(IVariableBinding::getVariableId)); return all; }
  /** p.x() or p.x, for a use of p. */
  private static Expression part(SimpleName use) {
    ASTNode at = Code.outmost(use), up = at.getParent(); if (up instanceof MethodInvocation m && m.getExpression() == at && m.arguments().isEmpty()) return m; if (Code.isWritten(use)) return null;
    return up instanceof FieldAccess f && f.getExpression() == at ? f : up instanceof QualifiedName q && q.getQualifier() == use ? q : null;
  }
  private static int index(List<IVariableBinding> parts, Expression read) {
    IMethodBinding m = read instanceof MethodInvocation i ? i.resolveMethodBinding() : null; String name = m != null ? m.getName() : read instanceof MethodInvocation ? "" : Code.variable(read) == null ? "" : Code.variable(read).getName(); for (int i = 0; i < parts.size(); i++) if (parts.get(i).getName().equals(name)) return i; return -1;
  }
  /** Whether the code behind a place has a variable of this name. */
  private static boolean later(ASTNode at, String name) { boolean[] found = { false }; Code.body(at).accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof VariableDeclaration v && n.getStartPosition() > at.getStartPosition() && v.getName().getIdentifier().equals(name) && Code.around(at, Block.class) != Code.around(n, Block.class); } }); return found[0]; }
  /** The name of a part, or with a number behind it where that already means something. */
  private static String free(ASTNode at, String name, List<String> others) {
    Predicate<String> taken = word -> { if (others.contains(word) || Code.isTaken(at, word) || later(at, word)) return true; for (ASTNode up = at; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration t && t.resolveBinding() != null) for (IVariableBinding f : t.resolveBinding().getDeclaredFields()) if (f.getName().equals(word)) return true; return false; };
    if (!taken.test(name)) return name; for (int i = 1; ; i++) if (!taken.test(name + i)) return name + i;
  }
}
