import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Methods that only give or set a field, which an annotation of Lombok writes itself. */
final class RedundancyLombok {
  private final Report r; private final RedundancyCode code; private final Map<String, Boolean> known = new HashMap<>(); private static final String GETTER = "LombokGetterMayBeUsed", SETTER = "LombokSetterMayBeUsed";
  RedundancyLombok(RedundancyCode code) { this.code = code; r = code.r; }

  void look(AbstractTypeDeclaration t) {
    if (!r.on(GETTER) && !r.on(SETTER) || t.resolveBinding() == null || t instanceof TypeDeclaration c && c.isInterface()) return; List<VariableDeclarationFragment> all = new ArrayList<>(), own = new ArrayList<>();
    for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f) for (Object one : f.fragments()) { all.add((VariableDeclarationFragment) one); if (!Modifier.isStatic(f.getModifiers())) own.add((VariableDeclarationFragment) one); }
    if (r.on(GETTER)) look(t, all, own, true); if (r.on(SETTER)) look(t, all, own, false);
  }
  /** Whether the project has Lombok, asked once and only when a method fits. */
  private boolean hasLombok(boolean get) { return known.computeIfAbsent(get ? "lombok.Getter" : "lombok.Setter", code.r.lookup()::isKnown); }
  private void look(AbstractTypeDeclaration t, List<VariableDeclarationFragment> all, List<VariableDeclarationFragment> own, boolean get) {
    Map<VariableDeclarationFragment, MethodDeclaration> found = new LinkedHashMap<>(); for (Object item : t.bodyDeclarations()) if (item instanceof MethodDeclaration m && !r.isMade(m)) for (VariableDeclarationFragment f : all) if (f.resolveBinding() != null && fits(t, m, f, get)) found.putIfAbsent(f, m); if (found.isEmpty() || !hasLombok(get)) return;
    boolean known = isMarked(t, get ? List.of("Getter", "Data", "Value") : List.of("Setter", "Data")), whole = own.stream().anyMatch(found::containsKey) && own.stream().allMatch(f -> found.containsKey(f) || isMarked((FieldDeclaration) f.getParent(), List.of(get ? "Getter" : "Setter"))); if (whole) { Report.Problem problem = tell(get, t.getName().getStartPosition(), Code.end(t.getName()), t.getName()); if (isFree(t, found.values())) fix(problem, title(get, t.getName()), t, found, get, known); }
    found.forEach((f, m) -> { if (whole && own.contains(f)) return; Report.Problem problem = tell(get, r.unit.getExtendedStartPosition(m), end(m), f.getName()); if (isFree(t, List.of(m))) fix(problem, title(get, f.getName()), null, Map.of(f, m), get, known); });
  }
  /** Whether a class or field has one of these annotations of Lombok, which writes the methods already. */
  private static boolean isMarked(BodyDeclaration d, List<String> names) { for (Object item : d.modifiers()) if (item instanceof Annotation a && isMark(a, names)) return true; return false; }
  private static boolean isMark(Annotation a, List<String> names) { ITypeBinding t = a.resolveTypeBinding(); return t != null && Code.name(t).startsWith("lombok.") && names.contains(t.getName()); }
  private Report.Problem tell(boolean get, int from, int to, SimpleName of) { return r.add(get ? GETTER : SETTER, from, to, "Lombok can write the " + (get ? "getter" : "setter") + " for '" + of.getIdentifier() + "' itself"); }
  private static String title(boolean get, SimpleName of) { return "Use lombok @" + (get ? "Getter" : "Setter") + " for '" + of.getIdentifier() + "'"; }
  /** Lombok writes no method when the class has another one with its name. */
  private static boolean isFree(AbstractTypeDeclaration t, Collection<MethodDeclaration> gone) { for (Object item : t.bodyDeclarations()) if (item instanceof MethodDeclaration m && !gone.contains(m) && gone.stream().anyMatch(one -> one.getName().getIdentifier().equals(m.getName().getIdentifier()))) return false; return true; }

  private static boolean fits(AbstractTypeDeclaration t, MethodDeclaration m, VariableDeclarationFragment f, boolean get) {
    IVariableBinding v = f.resolveBinding(); int flags = m.getModifiers(); if (m.isConstructor() || m.getBody() == null || !m.getName().getIdentifier().equals(name(v, get)) || m.modifiers().stream().anyMatch(Annotation.class::isInstance) || flags != (Modifier.PUBLIC | v.getModifiers() & Modifier.STATIC) || !m.thrownExceptionTypes().isEmpty() || m.resolveBinding() == null || m.parameters().size() != (get ? 0 : 1)) return false;
    List<?> body = m.getBody().statements().stream().filter(one -> !(one instanceof EmptyStatement)).toList(); if (body.size() != 1) return false; if (get) return m.resolveBinding().getReturnType().isEqualTo(v.getType()) && body.get(0) instanceof ReturnStatement s && isField(Code.bare(s.getExpression()), v);
    SingleVariableDeclaration p = (SingleVariableDeclaration) m.parameters().get(0); return !Modifier.isFinal(v.getModifiers()) && Code.isPrimitive(m.resolveBinding().getReturnType(), "void") && !p.isVarargs() && p.resolveBinding() != null && p.resolveBinding().getType().isEqualTo(v.getType()) && p.modifiers().stream().noneMatch(Annotation.class::isInstance)
      && t.bodyDeclarations().stream().noneMatch(one -> one != m && one instanceof MethodDeclaration other && other.getName().getIdentifier().equals(m.getName().getIdentifier())) && body.get(0) instanceof ExpressionStatement s && s.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && isField(a.getLeftHandSide(), v) && p.resolveBinding().isEqualTo(Code.variable(a.getRightHandSide()));
  }
  /** a, this.a, Outer.this.a */
  private static boolean isField(Expression e, IVariableBinding v) { return (e instanceof SimpleName || e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression) && v.isEqualTo(Code.variable(e)); }
  /** The name that Lombok gives a method: getSize(), isOpen() for "open" as for "isOpen", setOpen(). */
  private static String name(IVariableBinding v, boolean get) {
    String name = v.getName(); boolean yes = Code.isPrimitive(v.getType(), "boolean"); if (yes && name.length() > 2 && name.startsWith("is") && !Character.isLowerCase(name.charAt(2))) name = name.substring(2);
    return (get ? yes ? "is" : "get" : "set") + Character.toUpperCase(name.charAt(0)) + name.substring(1);
  }
  /** The end of a method with the comment behind it. */
  private int end(MethodDeclaration m) { int end = Code.end(m); for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (c.getStartPosition() >= end && r.text.substring(end, c.getStartPosition()).isBlank() && !r.text.substring(end, c.getStartPosition()).contains("\n")) return Code.end(c); } return end; }

  private void fix(Report.Problem problem, String title, AbstractTypeDeclaration t, Map<VariableDeclarationFragment, MethodDeclaration> found, boolean get, boolean known) {
    String mark = "@~lombok." + (get ? "Getter" : "Setter"); if (t != null && !known) problem.fix(title, start(t), start(t), mark + r.line(t.getStartPosition())); Map<FieldDeclaration, List<VariableDeclarationFragment>> fields = new LinkedHashMap<>(); found.keySet().forEach(f -> fields.computeIfAbsent((FieldDeclaration) f.getParent(), k -> new ArrayList<>()).add(f));
    fields.forEach((d, own) -> {
      String line = r.line(d.getStartPosition()), above = "", doc = ""; Javadoc old = d.getJavadoc(); for (VariableDeclarationFragment f : own) { MethodDeclaration m = found.get(f); int from = r.unit.getExtendedStartPosition(m); for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (c != m.getJavadoc() && c.getStartPosition() >= from && Code.end(c) <= end(m)) above += r.text(c) + line; } if (m.getJavadoc() != null) doc += told(m.getJavadoc(), get, line); }
      if (old != null && !above.isEmpty()) { problem.fix(title, old.getStartPosition(), old.getStartPosition(), above); above = ""; } if (!doc.isEmpty()) { if (old == null) above += "/**" + doc + line + " */" + line; else { int at = Code.end(old) - 2; while (Character.isWhitespace(r.text.charAt(at - 1))) at--; problem.fix(title, at, Code.end(old), doc + line + " */"); } }
      boolean alone = Modifier.isStatic(d.getModifiers()) || t == null && !known; mark(problem, title, d, alone ? own : d.fragments(), above + (alone ? mark + line : ""));
    });
    // A mark on the whole class makes that of a field needless, unless it says more.
    if (t != null) for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f) for (Object one : f.modifiers()) if (one instanceof MarkerAnnotation a && isMark(a, List.of(get ? "Getter" : "Setter"))) { int to = Code.end(a); while (Character.isWhitespace(r.text.charAt(to))) to++; problem.fix(title, a.getStartPosition(), to, ""); }
    for (MethodDeclaration m : found.values()) code.take(problem, title, r.unit.getExtendedStartPosition(m), end(m));
  }
  /** Writes something above a field; one that is declared together with others gets its own declaration. */
  private void mark(Report.Problem problem, String title, FieldDeclaration d, List<?> own, String mark) {
    List<?> all = d.fragments(); int at = start(d); if (own.size() == all.size()) { if (!mark.isEmpty()) problem.fix(title, at, at, mark); return; } String begin = r.text.substring(at, ((ASTNode) all.get(0)).getStartPosition()); if (own.contains(all.get(0))) problem.fix(title, at, at, mark);
    for (int i = 1; i < all.size(); i++) problem.fix(title, Code.end((ASTNode) all.get(i - 1)), ((ASTNode) all.get(i)).getStartPosition(), ";" + r.line(d.getStartPosition()) + (own.contains(all.get(i)) ? mark : "") + begin);
  }
  /** Where a declaration begins behind its Javadoc. */
  private int start(BodyDeclaration d) { int at = d.getJavadoc() == null ? d.getStartPosition() : Code.end(d.getJavadoc()); while (Character.isWhitespace(r.text.charAt(at))) at++; return at; }
  /** The Javadoc of a method as a part of the one of its field, under the headline that Lombok looks for. */
  private String told(Javadoc doc, boolean get, String line) {
    String text = r.text(doc); text = text.substring(3, text.length() - 2).strip(); StringBuilder all = new StringBuilder(line + " * -- " + (get ? "GETTER" : "SETTER") + " --"); boolean blank = false, tags = false;
    for (String one : text.split("\\R")) { one = one.strip(); if (one.startsWith("*")) one = one.substring(1); if (one.startsWith(" ")) one = one.substring(1); if (one.startsWith("@") && !tags) { tags = true; if (!blank) all.append(line).append(" *"); } blank = one.isBlank(); all.append(line).append(blank ? " *" : " * " + one); }
    return all.toString();
  }
}
