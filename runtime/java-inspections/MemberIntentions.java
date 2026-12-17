import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** What is said about a member in front of its name, and the value of a statement that has none to keep it. */
final class MemberIntentions {
  private static final List<String> ACCESS = List.of("public", "protected", "package-private", "private");
  private final Intentions i; private final String end;
  MemberIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    introduce(); ASTNode up = i.node; while (up != null && !(up instanceof BodyDeclaration) && !(up instanceof Statement)) up = up.getParent(); if (!(up instanceof BodyDeclaration b) || b instanceof Initializer) return;
    SimpleName name = name(b); if (name == null) return; int from = start(b); if (i.at >= from && i.at <= Code.end(name) && (i.at <= first(b) || i.on(name))) access(b, name, from); if (i.on(name) && b.getJavadoc() == null && !isDocumented(b)) document(b);
  }
  /** The name at the caret, or the only one. */
  private SimpleName name(BodyDeclaration b) {
    if (b instanceof AbstractTypeDeclaration t) return t.getName(); if (b instanceof MethodDeclaration m) return m.getName(); if (b instanceof EnumConstantDeclaration c) return c.getName(); if (b instanceof AnnotationTypeMemberDeclaration m) return m.getName(); if (!(b instanceof FieldDeclaration f)) return null;
    for (Object item : f.fragments()) if (i.on(((VariableDeclarationFragment) item).getName())) return ((VariableDeclarationFragment) item).getName(); return ((VariableDeclarationFragment) f.fragments().get(0)).getName();
  }
  private int first(BodyDeclaration b) { return b instanceof FieldDeclaration f ? ((VariableDeclarationFragment) f.fragments().get(0)).getName().getStartPosition() : name(b).getStartPosition(); }
  /** Behind the comment and the annotations that stand first. */
  private int start(BodyDeclaration b) {
    int from = b.getJavadoc() == null ? b.getStartPosition() : Code.end(b.getJavadoc()); for (Object item : b.modifiers()) if (item instanceof Annotation a) from = Code.end(a); else break;
    while (from < i.text.length() && Character.isWhitespace(i.text.charAt(from))) from++; return from;
  }

  // ---- public, protected, private
  private static int rank(int modifiers) { return Modifier.isPublic(modifiers) ? 0 : Modifier.isProtected(modifiers) ? 1 : Modifier.isPrivate(modifiers) ? 3 : 2; }
  private void access(BodyDeclaration b, SimpleName name, int from) {
    if (b instanceof EnumConstantDeclaration || b instanceof AnnotationTypeMemberDeclaration || b.getParent() instanceof TypeDeclaration t && t.isInterface() || b.getParent() instanceof AnnotationTypeDeclaration || b.getParent() instanceof TypeDeclarationStatement) return;
    List<String> all = new ArrayList<>(ACCESS); int now = rank(b.getModifiers());
    if (b.getParent() instanceof CompilationUnit unit) { all = new ArrayList<>(List.of("public", "package-private")); for (Object item : unit.types()) if (item != b && Modifier.isPublic(((AbstractTypeDeclaration) item).getModifiers())) return; }
    if (b instanceof MethodDeclaration m) {
      if (Modifier.isAbstract(m.getModifiers())) all.remove("private"); if (m.isConstructor() && b.getParent() instanceof EnumDeclaration) all = new ArrayList<>(List.of("package-private", "private"));
      // A method can't be seen by fewer than the one it overrides, the own constructor of a record not by fewer than the record.
      IMethodBinding above = Code.overridden(m.resolveBinding()); int most = above != null ? rank(above.getModifiers()) : m.isCompactConstructor() || b.getParent() instanceof RecordDeclaration && m.resolveBinding() != null && m.resolveBinding().isCanonicalConstructor() ? rank(((BodyDeclaration) b.getParent()).getModifiers()) : 3; all.removeIf(item -> ACCESS.indexOf(item) > most);
    }
    List<String> others = all.stream().filter(item -> ACCESS.indexOf(item) != now).toList(); if (others.isEmpty()) return;
    if (others.size() == 1) { i.offer("Make '" + name + (b instanceof MethodDeclaration ? "()" : "") + "' " + others.get(0), p -> set(p, b, from, others.get(0))); return; }
    i.choose("Change access modifier", all, now < 0 ? 0 : all.indexOf(ACCESS.get(now)), (p, word) -> set(p, b, from, word));
  }
  private void set(Report.Problem p, BodyDeclaration b, int from, String word) {
    boolean none = word.equals("package-private"); for (Object item : b.modifiers()) if (item instanceof Modifier m && (m.isPublic() || m.isProtected() || m.isPrivate())) {
      int to = Code.end(m); if (none) while (to < i.text.length() && Character.isWhitespace(i.text.charAt(to))) to++; p.fix("", m.getStartPosition(), to, none ? "" : word); return;
    }
    if (!none) p.fix("", from, from, word + " ");
  }

  // ---- comments
  /** Lines with /// in front of it say something about it as well. */
  private boolean isDocumented(BodyDeclaration b) { int from = i.text.lastIndexOf('\n', b.getStartPosition() - 1); return from > 0 && i.text.substring(i.text.lastIndexOf('\n', from - 1) + 1, from).strip().startsWith("///"); }
  private void document(BodyDeclaration b) {
    List<String> tags = new ArrayList<>();
    if (b instanceof MethodDeclaration m) {
      for (Object item : m.typeParameters()) tags.add("@param <" + ((TypeParameter) item).getName() + ">"); if (!m.isCompactConstructor()) for (Object item : m.parameters()) tags.add("@param " + ((SingleVariableDeclaration) item).getName());
      if (m.getReturnType2() != null && !(m.getReturnType2() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.VOID)) tags.add("@return"); for (Object item : m.thrownExceptionTypes()) tags.add("@throws " + i.text((ASTNode) item));
    } else if (b instanceof RecordDeclaration r) { for (Object item : r.typeParameters()) tags.add("@param <" + ((TypeParameter) item).getName() + ">"); for (Object item : r.recordComponents()) tags.add("@param " + ((SingleVariableDeclaration) item).getName()); }
    else if (b instanceof TypeDeclaration t) for (Object item : t.typeParameters()) tags.add("@param <" + ((TypeParameter) item).getName() + ">");
    String level = i.indent(b); boolean lines = i.r.level >= 23; StringBuilder text = new StringBuilder(lines ? "/// " : "/**" + end + level + " * "); for (String tag : tags) text.append(end).append(level).append(lines ? "/// " : " * ").append(tag); if (!lines) text.append(end).append(level).append(" */");
    i.offer("Add Javadoc", p -> p.fix("", b.getStartPosition(), b.getStartPosition(), text + end + level));
  }

  // ---- a variable for the value of a statement
  private void introduce() {
    Statement s = i.statement(); Expression value = s instanceof ReturnStatement r ? r.getExpression() : s instanceof ExpressionStatement e ? e.getExpression() : null; if (value == null || Code.bare(value) instanceof Assignment || i.at < s.getStartPosition() || i.at > Code.end(s)) return;
    ITypeBinding type = Code.type(value); if (type == null || type.isNullType() || Code.isPrimitive(type, "void") || s.getParent() instanceof SwitchStatement && s instanceof ExpressionStatement && i.text.startsWith("->", Code.end(s))) return;
    String name = Intentions.free(value, called(Code.bare(value), type)), start = i.type(type) + " " + name + " = "; boolean alone = !(s.getParent() instanceof Block) && !(s.getParent() instanceof SwitchStatement); String level = i.indent(s), deeper = alone ? level + i.step() : level;
    i.introduce("Introduce local variable", value, p -> {
      if (s instanceof ExpressionStatement) { p.fix("", s.getStartPosition(), s.getStartPosition(), alone ? "{" + end + deeper + start : start); if (alone) p.fix("", Code.end(s), Code.end(s), end + level + "}"); return; }
      p.fix("", s.getStartPosition(), Code.end(s), (alone ? "{" + end + deeper : "") + start + Intentions.moved(i.text(value), level, deeper) + ";" + end + deeper + "return " + name + ";" + (alone ? end + level + "}" : ""));
    });
  }
  private static String called(Expression value, ITypeBinding type) {
    String name = value instanceof MethodInvocation m ? m.getName().getIdentifier().replaceFirst("^(?:get|is)(?=[A-Z])", "") : value instanceof ClassInstanceCreation || value instanceof CastExpression ? type.getErasure().getName() : value instanceof Name n ? (n instanceof QualifiedName q ? q.getName() : (SimpleName) n).getIdentifier() : value instanceof FieldAccess f ? f.getName().getIdentifier() : "";
    if (name.isEmpty() || !Character.isJavaIdentifierStart(name.charAt(0))) name = type.isArray() ? type.getElementType().getName() + "s" : type.isPrimitive() || type.getName().equals("String") ? type.getName().substring(0, 1) : type.getErasure().getName();
    return Character.toLowerCase(name.charAt(0)) + name.substring(1);
  }
}
