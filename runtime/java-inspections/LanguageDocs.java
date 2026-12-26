import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Documentation comments that are missing or say too little about a declaration others can use. */
final class LanguageDocs extends ASTVisitor {
  private static final String ID = "MissingJavadoc"; private static final List<String> LEVELS = List.of("public", "protected", "package", "private");
  private final Report r; private final Kind module, top, inner, method, field;
  /** Which declarations of one kind need a comment, and the tags it has to have. */
  private record Kind(int least, Set<String> tags) { }
  LanguageDocs(Report report) {
    r = report;
    module = kind(r.on("MissingJavadoc.PACKAGE_SETTINGS.ENABLED"), "private", "@author", r.on("MissingJavadoc.PACKAGE_SETTINGS.REQUIRED_TAGS.@author"), "@version", r.on("MissingJavadoc.PACKAGE_SETTINGS.REQUIRED_TAGS.@version"), "@since", r.on("MissingJavadoc.PACKAGE_SETTINGS.REQUIRED_TAGS.@since"));
    top = kind(r.on("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.ENABLED"), r.value("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.MINIMAL_VISIBILITY", "public"), "@author", r.on("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.REQUIRED_TAGS.@author"), "@version", r.on("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.REQUIRED_TAGS.@version"),
      "@since", r.on("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.REQUIRED_TAGS.@since"), "@param", r.on("MissingJavadoc.TOP_LEVEL_CLASS_SETTINGS.REQUIRED_TAGS.@param"));
    inner = kind(r.on("MissingJavadoc.INNER_CLASS_SETTINGS.ENABLED"), r.value("MissingJavadoc.INNER_CLASS_SETTINGS.MINIMAL_VISIBILITY", "public"), "@param", r.on("MissingJavadoc.INNER_CLASS_SETTINGS.REQUIRED_TAGS.@param"));
    method = kind(r.on("MissingJavadoc.METHOD_SETTINGS.ENABLED"), r.value("MissingJavadoc.METHOD_SETTINGS.MINIMAL_VISIBILITY", "public"), "@return", r.on("MissingJavadoc.METHOD_SETTINGS.REQUIRED_TAGS.@return"), "@param", r.on("MissingJavadoc.METHOD_SETTINGS.REQUIRED_TAGS.@param"), "@throws", r.on("MissingJavadoc.METHOD_SETTINGS.REQUIRED_TAGS.@throws or @exception"));
    field = kind(r.on("MissingJavadoc.FIELD_SETTINGS.ENABLED"), r.value("MissingJavadoc.FIELD_SETTINGS.MINIMAL_VISIBILITY", "public"));
  }
  private static Kind kind(boolean on, String least, Object... tags) { Set<String> all = new HashSet<>(); for (int i = 0; i < tags.length; i += 2) if (Boolean.TRUE.equals(tags[i + 1])) all.add((String) tags[i]); return new Kind(on ? LEVELS.indexOf(least) : -1, all); }
  @Override public boolean preVisit2(ASTNode n) { return r.on(ID) && !(n instanceof Block) && !(n instanceof Expression); }

  private static int level(BodyDeclaration n) {
    ASTNode in = LanguageScope.holder(n); int own = n.getModifiers(); if (n instanceof EnumConstantDeclaration || in instanceof AnnotationTypeDeclaration || in instanceof TypeDeclaration t && t.isInterface() && !Modifier.isPrivate(own)) return 0; return Modifier.isPublic(own) ? 0 : Modifier.isProtected(own) ? 1 : Modifier.isPrivate(own) ? 3 : 2;
  }
  /** Whether a declaration can be used from far enough: a member where its classes can be, a class in another one only has to say so itself. */
  private static boolean isOpen(BodyDeclaration n, Kind kind) {
    if (level(n) > kind.least) return false; for (ASTNode at = n; at != null; at = LanguageScope.holder(at)) { if (!(at instanceof BodyDeclaration own) || at.getParent() instanceof TypeDeclarationStatement) return false; if (!(n instanceof AbstractTypeDeclaration) && level(own) > kind.least) return false; } return true;
  }

  /** What a comment has to say: a tag, what it names, and the exception that is. */
  private record Wanted(String tag, String of, ITypeBinding type) {
    Wanted(String tag, String of) { this(tag, of, null); }
    boolean isParameter() { return tag.equals("@param") && !of.startsWith("<"); }
    String line() { return of.isEmpty() ? tag : tag + " " + of; }
    String title() { return "Add tag " + tag + (isParameter() ? " for parameter '" + of + "'" : " " + (type == null || type.isRecovered() || type.isTypeVariable() ? of : type.getErasure().getQualifiedName())); }
  }
  private static List<Wanted> types(List<?> parameters) { List<Wanted> all = new ArrayList<>(); for (Object item : parameters) all.add(new Wanted("@param", "<" + ((TypeParameter) item).getName().getIdentifier() + ">")); return all; }
  private static List<Wanted> names(List<?> parameters) { List<Wanted> all = new ArrayList<>(); for (Object item : parameters) all.add(new Wanted("@param", ((SingleVariableDeclaration) item).getName().getIdentifier())); return all; }

  @Override public boolean visit(TypeDeclaration n) { type(n, types(n.typeParameters())); return true; }
  @Override public boolean visit(EnumDeclaration n) { type(n, List.of()); return true; }
  @Override public boolean visit(AnnotationTypeDeclaration n) { type(n, List.of()); return true; }
  @Override public boolean visit(RecordDeclaration n) { List<Wanted> all = names(n.recordComponents()); all.addAll(of(r, n) == null ? all.size() : 0, types(n.typeParameters())); type(n, all); return true; }
  @Override public boolean visit(EnumConstantDeclaration n) { check(n, n.getName(), field, List.of()); return true; }
  @Override public boolean visit(AnnotationTypeMemberDeclaration n) { check(n, n.getName(), method, List.of(new Wanted("@return", ""))); return true; }
  @Override public boolean visit(FieldDeclaration n) { for (Object item : n.fragments()) { SimpleName name = ((VariableDeclaration) item).getName(); if (item == n.fragments().get(0)) check(n, name, field, List.of()); else if (isWanted(n, field)) absent(name, name.getStartPosition(), List.of()); } return true; }
  @Override public boolean visit(MethodDeclaration n) {
    if (!isWanted(n, method)) return true; IMethodBinding own = n.resolveBinding(); if (own == null || !n.isConstructor() && !LanguageMembers.overridden(own).isEmpty() || r.on("MissingJavadoc.IGNORE_ACCESSORS") && isAccessor(n)) return true; List<Wanted> all = names(n.isCompactConstructor() && n.getParent() instanceof RecordDeclaration in ? in.recordComponents() : n.parameters()); all.addAll(types(n.typeParameters()));
    if (n.getReturnType2() != null && !(n.getReturnType2() instanceof PrimitiveType p && p.getPrimitiveTypeCode() == PrimitiveType.VOID)) all.add(new Wanted("@return", "")); for (Object item : n.thrownExceptionTypes()) all.add(new Wanted("@throws", r.text((ASTNode) item), ((Type) item).resolveBinding())); check(n, n.getName(), method, all); return true;
  }
  @Override public boolean visit(PackageDeclaration n) {
    if (module.least < 0 || !r.unit.types().isEmpty()) return false; if (n.getJavadoc() != null) told(n, n.getJavadoc(), needed(module)); else { int from = n.annotations().isEmpty() ? n.getStartPosition() : Math.min(n.getStartPosition(), ((ASTNode) n.annotations().get(0)).getStartPosition()); r.add(ID, from, Code.end(n), "The package says nothing about itself").fix("Add Javadoc", from, from, comment(from, List.of())); } return false;
  }
  private void type(AbstractTypeDeclaration n, List<Wanted> parameters) { Kind kind = LanguageScope.holder(n) == null ? top : inner; List<Wanted> all = new ArrayList<>(parameters); all.addAll(needed(kind)); check(n, n.getName(), kind, all); }
  /** The tags about the declaration as a whole that an option asks for. */
  private static List<Wanted> needed(Kind kind) { return List.of("@author", "@version", "@since").stream().filter(kind.tags::contains).map(tag -> new Wanted(tag, "")).toList(); }
  private boolean isWanted(BodyDeclaration n, Kind kind) { return isOpen(n, kind) && !r.isMade(n) && !(r.on("MissingJavadoc.IGNORE_DEPRECATED_ELEMENTS") && isDeprecated(n)); }
  static boolean isDeprecated(BodyDeclaration n) {
    if (n.getJavadoc() != null) for (Object item : n.getJavadoc().tags()) if ("@deprecated".equals(((TagElement) item).getTagName())) return true; for (Object item : n.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().matches("(java\\.lang\\.)?Deprecated")) return true; return false;
  }
  /** Whether a method only gives a field or takes a new value for it. */
  private static boolean isAccessor(MethodDeclaration n) {
    String name = n.getName().getIdentifier(); if (n.getBody() == null || n.getBody().statements().size() != 1) return false; Object only = n.getBody().statements().get(0); if (n.parameters().isEmpty()) return name.matches("(get|is)\\P{Ll}.*") && only instanceof ReturnStatement s && isField(s.getExpression());
    return n.parameters().size() == 1 && name.matches("set\\P{Ll}.*") && only instanceof ExpressionStatement s && s.getExpression() instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && isField(a.getLeftHandSide()) && a.getRightHandSide() instanceof SimpleName given && given.getIdentifier().equals(((SingleVariableDeclaration) n.parameters().get(0)).getName().getIdentifier());
  }
  private static boolean isField(Expression e) { return e instanceof FieldAccess f && f.getExpression() instanceof ThisExpression || e instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && v.isField(); }

  private void check(BodyDeclaration n, SimpleName name, Kind kind, List<Wanted> wanted) {
    if (!isWanted(n, kind)) return; List<Wanted> all = wanted.stream().filter(one -> kind.tags.contains(one.tag) || n instanceof AnnotationTypeMemberDeclaration).toList(); if (of(r, n) == null) absent(name, before(n), all); else told(n, of(r, n), all);
  }
  private void absent(SimpleName name, int at, List<Wanted> wanted) { r.add(ID, name, "'" + name.getIdentifier() + "' can be used from everywhere and says nothing about itself").fix("Add Javadoc", at, at, comment(at, wanted)); }
  /** The comment of a declaration. The tree gives that of a record to one of its members when those have some of their own. */
  static Javadoc of(Report r, BodyDeclaration n) {
    Javadoc own = n.getJavadoc(); if (own != null) return LanguageScope.holder(n) instanceof AbstractTypeDeclaration t && own.getStartPosition() < t.getName().getStartPosition() ? null : own; if (!(n instanceof RecordDeclaration)) return null; for (Object item : r.unit.getCommentList()) if (item instanceof Javadoc doc && doc.getStartPosition() == n.getStartPosition()) return doc; return null;
  }
  /** Where a declaration begins with the comments right above it. */
  private int before(BodyDeclaration n) {
    int at = n.getStartPosition(); List<?> all = r.unit.getCommentList(); for (int i = all.size() - 1; i >= 0; i--) {
      ASTNode one = (ASTNode) all.get(i); int from = one.getStartPosition(), to = Code.end(one); if (from >= at) continue; String between = r.text(to, at); if (!between.isBlank() || between.chars().filter(c -> c == '\n').count() > 1 || !isFirst(from)) break; at = from;
    } return at;
  }
  /** Whether nothing but space stands before a place in its line. */
  private boolean isFirst(int at) { while (at > 0 && r.text.charAt(at - 1) != '\n') if (!Character.isWhitespace(r.text.charAt(--at))) return false; return true; }
  /** A new comment for a declaration; it is written in Markdown where the language knows that. */
  private String comment(int at, List<Wanted> wanted) {
    String line = r.line(at), end = line; StringBuilder all = new StringBuilder(isFirst(at) ? "" : line); if (r.level >= 23) { if (wanted.isEmpty()) all.append("///"); for (Wanted one : wanted) all.append(all.isEmpty() || all.toString().equals(line) ? "" : line).append("/// ").append(one.line()); return all.append(end).toString(); }
    all.append("/**").append(line).append(" *"); for (Wanted one : wanted) all.append(line).append(" * ").append(one.line()); return all.append(line).append(" */").append(end).toString();
  }

  private void told(ASTNode of, Javadoc doc, List<Wanted> wanted) {
    Set<String> said = new HashSet<>(); List<ITypeBinding> thrown = new ArrayList<>(); boolean method = of instanceof MethodDeclaration; for (Object item : doc.tags()) if (tell((TagElement) item, said, thrown) && !(of instanceof AbstractTypeDeclaration)) return;
    List<Wanted> missing = new ArrayList<>(); for (Wanted one : wanted) if (!said.contains(one.line()) && (one.type == null || thrown.stream().noneMatch(t -> t.isSubTypeCompatible(one.type)))) missing.add(missing.size() > 0 && one.tag.equals("@return") ? 0 : missing.size(), one); if (missing.isEmpty()) return;
    Report.Problem p = r.add(ID, doc.getStartPosition(), doc.getStartPosition() + 3, "The comment says nothing about " + String.join(", ", missing.stream().map(one -> "'" + one.line() + "'").toList()));
    for (Wanted one : missing) { int at = method && !((MethodDeclaration) of).isCompactConstructor() ? place(doc, one, wanted) : -1; if (missing.get(0) != one) p = p.other(); if (at >= 0) p.fix(one.title(), at, at, one.line() + mark(doc)); else last(p, one, doc); }
  }
  /** What stands between two lines of a comment. */
  private String mark(Javadoc doc) { return r.line(doc.getStartPosition()) + (r.text.startsWith("///", doc.getStartPosition()) ? "/// " : " * "); }
  private void last(Report.Problem p, Wanted one, Javadoc doc) {
    int at = Code.end(doc); if (r.text.startsWith("///", doc.getStartPosition())) { while (Character.isWhitespace(r.text.charAt(at - 1))) at--; p.fix(one.title(), at, at, mark(doc) + one.line()); return; }
    at -= 2; if (isFirst(at) && at > doc.getStartPosition() + 3) p.fix(one.title(), at, at, "* " + one.line() + r.line(doc.getStartPosition()) + " "); else p.fix(one.title(), at, at, mark(doc) + one.line() + " ");
  }
  /** The tag before which a parameter is told: that of the next one, what follows the one before it, or the first of all. -1 when it comes last. */
  private int place(Javadoc doc, Wanted one, List<Wanted> wanted) {
    if (!one.isParameter()) return -1; List<TagElement> tags = new ArrayList<>(); for (Object item : doc.tags()) if (((TagElement) item).getTagName() != null) tags.add((TagElement) item); int own = wanted.indexOf(one);
    for (int i = own + 1; i < wanted.size(); i++) { int at = tagOf(tags, wanted.get(i)); if (at >= 0) return tags.get(at).getStartPosition(); } int after = -1; for (int i = own - 1; i >= 0 && after < 0; i--) after = tagOf(tags, wanted.get(i)); if (after < 0) for (int i = 0; i < tags.size(); i++) if ("@param".equals(tags.get(i).getTagName())) after = i;
    return after + 1 < tags.size() ? tags.get(after + 1).getStartPosition() : -1;
  }
  private int tagOf(List<TagElement> tags, Wanted one) { if (one.isParameter()) for (int i = 0; i < tags.size(); i++) if ("@param".equals(tags.get(i).getTagName()) && one.of.equals(named(tags.get(i)))) return i; return -1; }
  /** What a tag about a parameter names: a word, or a word in angle brackets. */
  private String named(TagElement tag) { StringBuilder of = new StringBuilder(); for (Object part : tag.fragments()) { of.append(r.text((ASTNode) part).strip().split("[\\s*,:()]+")[0]); if (of.isEmpty() || of.charAt(0) != '<' || of.indexOf(">") > 0) break; } return of.toString(); }
  /** Collects what a tag speaks of; true when the comment takes everything from the method above. */
  private boolean tell(TagElement tag, Set<String> said, List<ITypeBinding> thrown) {
    String name = tag.getTagName(); List<?> parts = tag.fragments(); for (Object part : parts) if (part instanceof TagElement inner) { if (name == null && "@inheritDoc".equals(inner.getTagName())) return true; tell(inner, said, thrown); } if (name == null) return false;
    if (name.equals("@param")) said.add("@param " + named(tag)); else if ((name.equals("@throws") || name.equals("@exception")) && !parts.isEmpty() && parts.get(0) instanceof Name of) { said.add("@throws " + of.getFullyQualifiedName()); if (of.resolveBinding() instanceof ITypeBinding t) thrown.add(t); } else said.add(name); return false;
  }
}
