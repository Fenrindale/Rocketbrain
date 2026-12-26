import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Takes a variable away together with every value it gets. A call that does more than give such a value stays. */
final class LanguageRemoval {
  private static final String NAME = "Remove unused variable";
  private final Report r; private final LanguageText text; private final LanguageLift lift;
  LanguageRemoval(Report report) { r = report; text = new LanguageText(report); lift = new LanguageLift(report, text); }

  void offer(LanguageMaking.Ways ways, VariableDeclarationFragment own, List<ASTNode> uses) {
    Report.Problem p = new Report.Problem(r, "", 0, 0, ""); for (ASTNode use : uses) if (!set(p, (SimpleName) use)) return; if (!declaration(p, own)) return;
    List<Report.Edit> all = new ArrayList<>(p.edits); all.sort(Comparator.comparingInt(Report.Edit::start)); for (int i = 1; i < all.size(); i++) if (all.get(i).start() < all.get(i - 1).end()) return;
    Report.Problem way = ways.next(); for (Report.Edit edit : p.edits) way.fix(NAME, edit.start(), edit.end(), edit.text());
  }
  /** What a value does besides being one, as statements; null when a "switch" decides about it. */
  private List<String> rest(Expression value, String line) {
    if (value == null) return List.of(); for (Expression one : lift.purity.effects(value)) for (ASTNode at = one; at != value; at = at.getParent()) if (at.getParent() instanceof SwitchExpression) return null; return lift.effects(value, line, new ArrayList<>());
  }
  /** The same as expressions; null when a part of it happens at times only. */
  private List<String> parts(Expression value) { List<String> all = rest(value, "\n"); return all == null || all.stream().anyMatch(one -> one.endsWith("}")) ? null : all.stream().map(one -> one.substring(0, one.length() - 1)).toList(); }
  /** Leaves these statements where another one stood. */
  private void replace(Report.Problem p, Statement s, List<String> rest) {
    String line = r.line(s.getStartPosition()); boolean arm = s.getParent() instanceof SwitchStatement w && isRule(w); if (!arm && !Code.siblings(s).isEmpty()) { if (rest.isEmpty()) text.without(p, NAME, s); else p.fix(NAME, s, String.join(line, rest)); return; }
    p.fix(NAME, s, rest.size() == 1 ? rest.get(0) : rest.isEmpty() ? arm ? "{ }" : ";" : LanguageLift.block(rest, line));
  }
  static boolean isRule(SwitchStatement w) { return w.statements().stream().anyMatch(item -> item instanceof SwitchCase c && c.isSwitchLabeledRule()); }
  private void out(Report.Problem p, List<?> all, ASTNode one) { int at = all.indexOf(one); int from = at == 0 ? one.getStartPosition() : Code.end((ASTNode) all.get(at - 1)), to = at == 0 && all.size() > 1 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(one); String kept = text.comments(from, to, " "); p.fix(NAME, from, to, kept.isEmpty() ? "" : " " + kept + " "); }

  private boolean set(Report.Problem p, SimpleName use) {
    Expression at = Code.reference(use), whole = (Expression) Code.outmost(at).getParent(); if (at instanceof FieldAccess f && lift.purity.hasEffect(f.getExpression())) return false; Expression value = whole instanceof Assignment a ? a.getRightHandSide() : null; ASTNode up = whole.getParent();
    if (LanguageUnused.isAlone(whole) && !(up.getParent() instanceof SwitchExpression)) { List<String> rest = rest(value, r.line(up.getStartPosition())); if (rest == null) return false; replace(p, (Statement) up, rest); return true; }
    if (up instanceof ForStatement f && f.getExpression() != whole) { List<?> all = f.updaters().contains(whole) ? f.updaters() : f.initializers(); List<String> rest = parts(value); if (rest == null) return false; if (rest.isEmpty()) out(p, all, whole); else p.fix(NAME, whole, String.join(", ", rest)); return true; }
    if (value == null) return false;
    if (up instanceof LambdaExpression l && Code.single(l.resolveTypeBinding()) instanceof IMethodBinding m && Code.isPrimitive(m.getReturnType(), "void")) { List<String> rest = parts(value); if (rest == null || rest.size() > 1) return false; p.fix(NAME, whole, rest.isEmpty() ? "{ }" : rest.get(0)); return true; }
    Expression bare = Code.bare(value); boolean firm = !(bare instanceof InfixExpression || bare instanceof ConditionalExpression || bare instanceof Assignment || bare instanceof InstanceofExpression || bare instanceof PatternInstanceofExpression || bare instanceof LambdaExpression || bare instanceof SwitchExpression || bare instanceof CastExpression || bare instanceof PrefixExpression);
    p.fix(NAME, firm ? Code.outmost(whole) : whole, r.text(value)); return true;
  }
  private boolean declaration(Report.Problem p, VariableDeclarationFragment own) {
    ASTNode whole = own.getParent(); List<?> all = whole instanceof FieldDeclaration d ? d.fragments() : whole instanceof VariableDeclarationStatement s ? s.fragments() : ((VariableDeclarationExpression) whole).fragments(); int place = all.indexOf(own); boolean only = all.size() == 1, first = place == 0; String line = r.line(whole instanceof FieldDeclaration d ? text.begin(d) : whole.getStartPosition()); List<String> rest = rest(own.getInitializer(), line); if (rest == null) return false;
    if (whole instanceof FieldDeclaration d) {
      String block = rest.isEmpty() ? "" : (Modifier.isStatic(d.getModifiers()) ? "static " : "") + LanguageLift.block(rest, line); if (only) { if (rest.isEmpty()) text.without(p, NAME, d); else p.fix(NAME, d, block); return true; }
      if (!rest.isEmpty()) { if (first) p.fix(NAME, d.getStartPosition(), d.getStartPosition(), block + line); else if (place == all.size() - 1) p.fix(NAME, Code.end(d), Code.end(d), line + block); else return false; } out(p, all, own); return true;
    }
    if (whole instanceof VariableDeclarationStatement s) {
      if (!only) { if (!rest.isEmpty()) { if (!first) return false; p.fix(NAME, s.getStartPosition(), s.getStartPosition(), String.join(line, rest) + line); } out(p, all, own); return true; }
      if (rest.isEmpty() && text.hasComment(s.getStartPosition(), Code.end(s))) p.fix(NAME, s, text.comments(s.getStartPosition(), Code.end(s), line)); else replace(p, s, rest); return true;
    }
    if (rest.isEmpty()) { if (only) p.fix(NAME, whole, ""); else out(p, all, own); return true; }
    ForStatement loop = (ForStatement) whole.getParent(); if (!first) return false; if (only) p.fix(NAME, whole, ""); else out(p, all, own); if (!Code.siblings(loop).isEmpty()) { p.fix(NAME, loop.getStartPosition(), loop.getStartPosition(), String.join(line, rest) + line); return true; }
    p.fix(NAME, loop.getStartPosition(), loop.getStartPosition(), "{" + line + String.join(line, rest) + line).fix(NAME, Code.end(loop), Code.end(loop), line + "}"); return true;
  }
}
