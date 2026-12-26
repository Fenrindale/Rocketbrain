import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Names of classes that say more than they have to. */
final class WordingNames extends ASTVisitor {
  private final Report r;
  private final boolean full, inner;
  WordingNames(Report report) { super(true); r = report; full = r.on("UnnecessaryFullyQualifiedName"); inner = r.on("UnnecessarilyQualifiedInnerClassAccess"); }

  /** Whether a variable of this name is known at a place: in front of a dot it wins over a class. */
  private boolean isVariable(String name, ASTNode at) {
    for (ASTNode n = at, up = at.getParent(); up != null; n = up, up = up.getParent()) {
      List<ASTNode> known = new ArrayList<>(); List<?> before = up instanceof Block b ? b.statements() : up instanceof SwitchStatement s ? s.statements() : up instanceof ForStatement f ? f.initializers() : up instanceof TryStatement t && n == t.getBody() ? t.resources() : List.of();
      for (Object item : before) { known.add((ASTNode) item); if (item == n) break; }
      if (up instanceof MethodDeclaration m) m.parameters().forEach(one -> known.add((ASTNode) one)); else if (up instanceof LambdaExpression l) l.parameters().forEach(one -> known.add((ASTNode) one));
      else if (up instanceof EnhancedForStatement e) known.add(e.getParameter()); else if (up instanceof CatchClause c) known.add(c.getException());
      for (ASTNode one : known) {
        List<?> named = one instanceof VariableDeclarationStatement s ? s.fragments() : one instanceof VariableDeclarationExpression e ? e.fragments() : List.of(one);
        for (Object item : named) if (item instanceof VariableDeclaration v && v.getName().getIdentifier().equals(name)) return true;
      }
      for (ITypeBinding t = up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : null; t != null; t = t.getSuperclass()) if (hasField(t, name)) return true;
    }
    return false;
  }
  private static boolean hasField(ITypeBinding t, String name) {
    for (IVariableBinding field : t.getDeclaredFields()) if (field.getName().equals(name)) return true;
    for (ITypeBinding above : t.getInterfaces()) if (hasField(above, name)) return true;
    return false;
  }

  // ---- The names of the file

  /** A name with its package in front: node is the package, from and to the place that is shown. */
  private record Whole(Name node, SimpleName last, String id, int from, int to, String text) {}
  private final List<Whole> wholes = new ArrayList<>();

  @Override public boolean visit(ImportDeclaration n) { return false; }
  @Override public boolean visit(PackageDeclaration n) { return false; }
  @Override public boolean visit(ModuleDeclaration n) { return false; }
  @Override public boolean visit(QualifiedName n) { named(n, n, n.getQualifier(), n.getName()); return true; }
  @Override public boolean visit(NameQualifiedType n) { named(n, null, n.getQualifier(), n.getName()); return true; }
  private void named(ASTNode n, QualifiedName whole, Name before, SimpleName last) {
    if (!(last.resolveBinding() instanceof ITypeBinding type) || type.isRecovered()) { if (full && whole != null && last.resolveBinding() == null) unresolved(whole); return; } IBinding above = before.resolveBinding();
    if (above instanceof IPackageBinding && full) {
      ASTNode at = n; if (at.getParent() instanceof SimpleType) at = at.getParent(); if (at.getParent() instanceof ParameterizedType p && p.getType() == at) at = p; else if (!(n instanceof NameQualifiedType)) at = n;
      wholes.add(new Whole(before, last, Lookup.id(type), at.getStartPosition(), Code.end(at), r.text(at).replaceAll("\\s+", "")));
    }
    if (above instanceof ITypeBinding outer && inner) member(n, before, last, outer, type);
  }

  /** In a comment the compiler gives up the classes of a member it can't find. */
  private void unresolved(QualifiedName n) {
    ASTNode doc = n; while (doc != null && !(doc instanceof Javadoc)) doc = doc.getParent(); if (doc == null || !(r.lookup().found(n.getFullyQualifiedName()) instanceof String found)) return; wholes.add(new Whole(n.getQualifier(), n.getName(), found, n.getStartPosition(), Code.end(n), n.getFullyQualifiedName()));
  }

  /** Outer.Inner: whether Inner by itself means the same, or would with an import. */
  private void member(ASTNode n, Name before, SimpleName last, ITypeBinding outer, ITypeBinding type) {
    if (type.getDeclaringClass() == null || !Lookup.id(type.getDeclaringClass()).equals(Lookup.id(outer))) return;
    String name = last.getIdentifier(), means = r.lookup().meaning(name, n); boolean known = Lookup.id(type).equals(means); if (!known && (means != null || r.on("UnnecessarilyQualifiedInnerClassAccess.ignoreReferencesNeedingImport"))) return;
    boolean ready = isNear(n, before, outer) || isImported(type) || known && isTaken(name); for (ITypeBinding up = type; up != null; up = up.getDeclaringClass()) if (Modifier.isProtected(up.getModifiers()) && !isHere(up) || !ready && (up.isLocal() || Modifier.isPrivate(up.getModifiers()))) return;
    Report.Problem p = r.add("UnnecessarilyQualifiedInnerClassAccess", before, "'" + name + "' needs no '" + r.text(before) + "' in front of it");
    if (!ready) p.imports("Remove qualifier", type.getErasure().getQualifiedName()); without(p, "Remove qualifier", before, last);
  }

  /** Whether a class is of the package of this file. */
  private boolean isHere(ITypeBinding t) { return t.getPackage() != null && t.getPackage().getName().equals(r.unit.getPackage() == null ? "" : r.unit.getPackage().getName().getFullyQualifiedName()); }
  /** Whether a place stands in the class that its qualifier names in short. */
  private static boolean isNear(ASTNode at, Name before, ITypeBinding outer) {
    for (Name n = before; n != null; n = n instanceof QualifiedName q ? q.getQualifier() : null) if (n.resolveBinding() instanceof IPackageBinding) return false;
    for (ASTNode n = at; n != null; n = n.getParent()) if (Lookup.isInside(n) && ((AbstractTypeDeclaration) n.getParent()).resolveBinding() instanceof ITypeBinding t && Lookup.id(t).equals(Lookup.id(outer))) return true;
    return false;
  }
  /** Whether an import gives a short name to some class. */
  private boolean isTaken(String name) { for (Object item : r.unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; if (!i.isStatic() && !i.isOnDemand() && i.getName().getFullyQualifiedName().endsWith("." + name)) return true; } return false; }
  private boolean isImported(ITypeBinding type) {
    for (Object item : r.unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; if (!i.isStatic() && i.resolveBinding() instanceof ITypeBinding t && Lookup.id(i.isOnDemand() ? t : type).equals(Lookup.id(i.isOnDemand() ? type.getDeclaringClass() : t))) return true; }
    return false;
  }

  @Override public void endVisit(CompilationUnit n) {
    if (wholes.isEmpty()) return;
    // Two classes of the same name in one file: neither of them loses its package.
    Map<String, Set<String>> named = new HashMap<>(); for (Whole one : wholes) named.computeIfAbsent(one.last.getIdentifier(), name -> new HashSet<>());
    n.accept(new ASTVisitor(true) {
      @Override public boolean visit(ImportDeclaration i) { return false; }
      @Override public boolean visit(SimpleName s) { Set<String> all = s.isDeclaration() ? null : named.get(s.getIdentifier()); if (all != null && s.resolveBinding() instanceof ITypeBinding t && !t.isTypeVariable()) all.add(Lookup.id(t)); return false; }
    });
    Map<Whole, Boolean> shorter = new java.util.LinkedHashMap<>();
    for (Whole one : wholes) {
      String name = one.last.getIdentifier(); if (named.get(name).size() > 1) continue; String means = r.lookup().meaning(name, one.node); boolean known = one.id.equals(means);
      if (!known && means != null && !(r.lookup().within(name, one.node) == null && !Lookup.OTHER.equals(means) && isWeak(name, means)) || isVariable(name, one.node)) continue;
      shorter.put(one, known);
    }
    shorter.forEach((one, known) -> {
      String name = known ? "Remove unnecessary qualification" : "Replace qualified name with import";
      Report.Problem p = r.add("UnnecessaryFullyQualifiedName", one.from, one.to, "'" + one.last + "' is enough here" + (known ? "" : ", with an import")).offered();
      if (!known) p.imports(name, one.id); for (Whole other : shorter.keySet()) if (other.text.equals(one.text)) without(p, name, other.node, other.last);
    });
  }
  /** Whether an import of its own would win over what gives a short name its meaning: one for a whole package, or java.lang. */
  private boolean isWeak(String name, String means) {
    for (Object item : r.unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; if (!i.isOnDemand() && i.getName().getFullyQualifiedName().endsWith("." + name)) return false; }
    String own = r.unit.getPackage() == null ? "" : r.unit.getPackage().getName().getFullyQualifiedName() + "."; return !means.equals(own + name);
  }
  /** Takes away what stands in front of a name. Comments there stay. */
  private void without(Report.Problem p, String fix, Name before, SimpleName last) {
    int from = before.getStartPosition(), to = last.getStartPosition(); if (last.getParent() instanceof NameQualifiedType t && !t.annotations().isEmpty()) to = ((ASTNode) t.annotations().get(0)).getStartPosition();
    StringBuilder kept = new StringBuilder(); WordingChecks.keep(kept, r.text(from, to), r.line(from), " "); p.fix(fix, from, to, kept.toString());
  }
}
