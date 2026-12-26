import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;

/** A record as a class: its fields, constructor, accessors, equals, hashCode and toString written out. */
final class WordingRecord {
  private static final String FIX = "Convert record to class";
  private final Report r; private final RecordDeclaration n; private final List<SingleVariableDeclaration> parts = new ArrayList<>();
  /** Line breaks with the indentation of the record, of its members and of their code; gap: with an empty line before a member. */
  private final String level, in, deep, gap, name; private final int open, close;

  WordingRecord(Report report, RecordDeclaration n) {
    r = report; this.n = n; for (Object item : n.recordComponents()) parts.add((SingleVariableDeclaration) item); name = n.getName().getIdentifier();
    level = r.line(n.getStartPosition()); String step = level.contains("\t") ? "\t" : "    "; in = level + step; deep = in + step; gap = (level.startsWith("\r") ? "\r\n" : "\n") + in;
    open = r.text.indexOf('(', Code.end(n.typeParameters().isEmpty() ? n.getName() : (ASTNode) n.typeParameters().get(n.typeParameters().size() - 1))); close = r.text.indexOf(')', parts.isEmpty() ? open : Code.end(parts.get(parts.size() - 1)));
  }

  void report() {
    int body = r.text.indexOf('{', n.superInterfaceTypes().isEmpty() ? close : Code.end((ASTNode) n.superInterfaceTypes().get(n.superInterfaceTypes().size() - 1))) + 1; if (open < 0 || close < 0 || body == 0) return;
    Report.Problem p = r.add("RecordCanBeClass", n.getJavadoc() == null ? r.unit.getExtendedStartPosition(n) : n.getStartPosition(), body, "The record '" + name + "' can be written as a class"); if (n.resolveBinding() == null || isTakenApart()) return;
    int word = r.text.lastIndexOf("record", n.getName().getStartPosition() - 1); boolean inside = n.getParent() instanceof AbstractTypeDeclaration || n.getParent() instanceof AnonymousClassDeclaration;
    p.fix(FIX, word, word + 6, (inside && !Modifier.isStatic(n.getModifiers()) ? "static " : "") + (Modifier.isFinal(n.getModifiers()) ? "" : "final ") + "class").fix(FIX, open, close + 1, "");

    FieldDeclaration field = null; MethodDeclaration method = null, own = null; List<?> members = n.bodyDeclarations();
    for (Object item : members) if (item instanceof FieldDeclaration f) field = f; else if (item instanceof MethodDeclaration m) { method = m; if (m.isCompactConstructor() || m.isConstructor() && isCanonical(m)) own = m; }
    List<String> first = new ArrayList<>(), last = methods(), fields = new ArrayList<>(); versioned(p, fields); for (SingleVariableDeclaration v : parts) fields.add(notes(v, "FIELD") + "private final " + type(v, "FIELD") + " " + v.getName() + ";"); if (!fields.isEmpty()) first.add(String.join(in, fields));
    if (own == null) first.add(documented(p) + access() + name + "(" + parameters() + ") {" + assigned() + in + "}");
    else if (own.isCompactConstructor()) { int end = Code.end(own.getBody()) - 1, words = end; while (Character.isWhitespace(r.text.charAt(words - 1))) words--; p.fix(FIX, Code.end(own.getName()), Code.end(own.getName()), "(" + parameters() + ")").fix(FIX, words, end, assigned() + in); }

    for (SingleVariableDeclaration v : parts) for (Object item : members) if (item instanceof MethodDeclaration m && !m.isConstructor() && m.parameters().isEmpty() && m.getName().getIdentifier().equals(v.getName().getIdentifier())) overriding(p, m);
    // Each kind goes behind the last one that is there already.
    if (method == null) { first.addAll(last); last = List.of(); }
    if (members.isEmpty()) { String rest = r.text.substring(body, Code.end(n) - 1).strip(); if (!rest.isEmpty()) first.add(rest); p.fix(FIX, body, Code.end(n) - 1, in + String.join(gap, first) + level); return; }
    if (field != null && !first.isEmpty()) { int at = behind(field); p.fix(FIX, at, at, (fields.isEmpty() ? gap : in) + String.join(gap, first)); }
    else if (!first.isEmpty()) { String next = r.text.substring(body, ((ASTNode) members.get(0)).getStartPosition()); p.fix(FIX, body, body, in + String.join(gap, first) + (next.contains("\n") ? gap.substring(0, gap.length() - in.length()) : gap)); }
    if (!last.isEmpty()) { int at = behind(method); p.fix(FIX, at, at, gap + String.join(gap, last)); }
  }
  /** Every record has the version number 0 for Java's serialization. A class only has it when it says so. */
  private void versioned(Report.Problem p, List<String> fields) {
    if (!Code.isA(n.resolveBinding(), "java.io.Serializable")) return; String note = "@~java.io.Serial" + in;
    for (Object item : n.bodyDeclarations()) if (item instanceof FieldDeclaration f) for (Object one : f.fragments()) if (((VariableDeclarationFragment) one).getName().getIdentifier().equals("serialVersionUID")) {
      boolean isReal = Modifier.isStatic(f.getModifiers()) && Modifier.isFinal(f.getModifiers()) && f.getType() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.LONG; if (isReal && f.modifiers().stream().noneMatch(m -> m instanceof Annotation a && Code.is(a.resolveTypeBinding(), "java.io.Serial"))) p.fix(FIX, ((ASTNode) f.modifiers().get(0)).getStartPosition(), ((ASTNode) f.modifiers().get(0)).getStartPosition(), note); return;
    }
    fields.add(note + "private static final long serialVersionUID = 0L;");
  }
  /** An accessor overrides something in every record, but in a class only what an interface asks for. */
  private void overriding(Report.Problem p, MethodDeclaration m) {
    ASTNode first = m.modifiers().isEmpty() ? m.getReturnType2() : (ASTNode) m.modifiers().get(0); Annotation said = null; for (Object item : m.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().equals("Override")) said = a; boolean asked = isAskedFor(n.resolveBinding(), m.getName().getIdentifier());
    if (said == null && asked) p.fix(FIX, first.getStartPosition(), first.getStartPosition(), "@Override" + r.line(m.getStartPosition())); if (said == null || asked) return;
    int to = Code.end(said); while (Character.isWhitespace(r.text.charAt(to))) to++; p.fix(FIX, said.getStartPosition(), to, "");
  }
  /** Whether an interface of a class has a method without parameters of this name. */
  private static boolean isAskedFor(ITypeBinding t, String method) {
    for (ITypeBinding up : t.getInterfaces()) { for (IMethodBinding own : up.getDeclaredMethods()) if (own.getName().equals(method) && own.getParameterTypes().length == 0 && !Modifier.isStatic(own.getModifiers()) && !Modifier.isPrivate(own.getModifiers())) return true; if (isAskedFor(up, method)) return true; }
    return false;
  }
  /** Behind a member and the comment that follows it on its line. */
  private int behind(ASTNode member) {
    int at = Code.end(member), next = at; while (next < r.text.length() && (r.text.charAt(next) == ' ' || r.text.charAt(next) == '\t')) next++; if (!r.text.startsWith("//", next)) return at;
    while (next < r.text.length() && r.text.charAt(next) != '\n' && r.text.charAt(next) != '\r') next++; return next;
  }
  /** A pattern of the file takes the record apart: that only works with a record. */
  private boolean isTakenApart() {
    boolean[] found = { false }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(RecordPattern p) { found[0] |= p.getPatternType() != null && p.getPatternType().resolveBinding() instanceof ITypeBinding t && t.getErasure().isEqualTo(n.resolveBinding().getErasure()); return true; } }); return found[0];
  }
  private boolean isCanonical(MethodDeclaration m) {
    if (m.parameters().size() != parts.size()) return false;
    for (int i = 0; i < parts.size(); i++) if (!(((SingleVariableDeclaration) m.parameters().get(i)).resolveBinding() instanceof IVariableBinding a) || !(parts.get(i).resolveBinding() instanceof IVariableBinding b) || !a.getType().getErasure().isEqualTo(b.getType().getErasure())) return false;
    return true;
  }

  private String access() { int all = n.getModifiers(); return Modifier.isPublic(all) || n.getParent() instanceof TypeDeclaration t && t.isInterface() || n.getParent() instanceof AnnotationTypeDeclaration ? "public " : Modifier.isProtected(all) ? "protected " : Modifier.isPrivate(all) ? "private " : ""; }
  private String assigned() { return parts.stream().map(v -> deep + "this." + v.getName() + " = " + v.getName() + ";").collect(Collectors.joining()); }
  private static List<Annotation> annotations(SingleVariableDeclaration v) { List<Annotation> all = new ArrayList<>(); for (Object item : v.modifiers()) if (item instanceof Annotation a) all.add(a); return all; }
  /** The annotations of a component that belong to its field or its accessor, each on a line of its own. Those of the type stay with the type. */
  private String notes(SingleVariableDeclaration v, String kind) { return annotations(v).stream().filter(a -> WordingChecks.isFor(a, kind) && !WordingChecks.isFor(a, "TYPE_USE")).map(a -> r.text(a) + in).collect(Collectors.joining()); }
  private String type(SingleVariableDeclaration v, String kind) { return annotations(v).stream().filter(a -> WordingChecks.isFor(a, "TYPE_USE")).map(a -> r.text(a) + " ").collect(Collectors.joining()) + r.text(v.getType()) + (v.isVarargs() ? "[]" : ""); }
  /** The parameters of the constructor as the record has them, without the annotations that no parameter can have. */
  private String parameters() {
    StringBuilder text = new StringBuilder(); int from = open + 1;
    for (SingleVariableDeclaration v : parts) for (Annotation a : annotations(v)) if (!WordingChecks.isFor(a, "PARAMETER") && !WordingChecks.isFor(a, "TYPE_USE")) { text.append(r.text, from, a.getStartPosition()); from = Code.end(a); while (Character.isWhitespace(r.text.charAt(from))) from++; }
    return text.append(r.text, from, close).toString().strip();
  }
  /** What the comment of the record says about its components belongs to the constructor now. */
  private String documented(Report.Problem p) {
    if (n.getJavadoc() == null) return ""; List<TagElement> tags = new ArrayList<>(); List<String> all = new ArrayList<>(); for (Object item : n.getJavadoc().tags()) if (item instanceof TagElement tag && "@param".equals(tag.getTagName()) && !tag.fragments().isEmpty() && tag.fragments().get(0) instanceof SimpleName) tags.add(tag);
    boolean whole = !tags.isEmpty() && tags.size() == n.getJavadoc().tags().size(); if (whole) { int to = Code.end(n.getJavadoc()); while (Character.isWhitespace(r.text.charAt(to))) to++; p.fix(FIX, n.getJavadoc().getStartPosition(), to, ""); }
    for (TagElement tag : tags) {
      int from = tag.getStartPosition(), to = Code.end(tag); all.add(r.text(from, to).replaceAll("\\R[ \t]*\\*?", in + " *").stripTrailing()); if (whole) continue;
      int line = r.text.lastIndexOf('\n', from) + 1, next = r.text.indexOf('\n', to) + 1; boolean alone = r.text.substring(line, from).strip().equals("*") && next > 0 && r.text.substring(to, next).isBlank(); p.fix(FIX, alone ? line : from, alone ? next : to, "");
    }
    return all.isEmpty() ? "" : "/**" + all.stream().map(text -> in + " * " + text).collect(Collectors.joining()) + in + " */" + in;
  }

  private List<String> methods() {
    List<String> all = new ArrayList<>(); String objects = "~java.util.Objects", names = parts.stream().map(v -> v.getName().getIdentifier()).collect(Collectors.joining(", "));
    for (SingleVariableDeclaration v : parts) if (!has(v.getName().getIdentifier(), null)) all.add((isAskedFor(n.resolveBinding(), v.getName().getIdentifier()) ? "@Override" + in : "") + notes(v, "METHOD") + "public " + type(v, "METHOD") + " " + v.getName() + "() {" + deep + "return " + v.getName() + ";" + in + "}");
    String more = deep + (deep.contains("\t") ? "\t\t" : "        ");
    if (!has("equals", "java.lang.Object")) all.add("@Override" + in + "public boolean equals(Object obj) {" + (parts.isEmpty() ? deep + "return obj == this || obj != null && obj.getClass() == this.getClass();" : deep + "if (obj == this) return true;" + deep + "if (obj == null || obj.getClass() != this.getClass()) return false;" + deep + "var that = (" + name + ") obj;" + deep + "return " + parts.stream().map(v -> same(v, objects)).collect(Collectors.joining(" &&" + more)) + ";") + in + "}");
    if (!has("hashCode", null)) all.add("@Override" + in + "public int hashCode() {" + deep + "return " + (parts.isEmpty() ? "1" : objects + ".hash(" + names + ")") + ";" + in + "}");
    if (!has("toString", null)) all.add("@Override" + in + "public String toString() {" + deep + "return " + (parts.isEmpty() ? "\"" + name + "[]\"" : "\"" + name + "[\" +" + more + parts.stream().map(v -> "\"" + v.getName() + "=\" + " + v.getName()).collect(Collectors.joining(" + \", \" +" + more)) + " + ']'") + ";" + in + "}");
    return all;
  }
  private static String same(SingleVariableDeclaration v, String objects) {
    String a = "this." + v.getName(), b = "that." + v.getName(); if (!v.getType().isPrimitiveType() || v.isVarargs()) return objects + ".equals(" + a + ", " + b + ")"; PrimitiveType.Code code = ((PrimitiveType) v.getType()).getPrimitiveTypeCode();
    String bits = code == PrimitiveType.DOUBLE ? "Double.doubleToLongBits" : code == PrimitiveType.FLOAT ? "Float.floatToIntBits" : null; return bits == null ? a + " == " + b : bits + "(" + a + ") == " + bits + "(" + b + ")";
  }
  /** Whether the record has a method of this name with one parameter of a type, or without any. */
  private boolean has(String method, String type) {
    for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && !m.isConstructor() && m.getName().getIdentifier().equals(method) && (type == null ? m.parameters().isEmpty() : m.parameters().size() == 1 && ((SingleVariableDeclaration) m.parameters().get(0)).resolveBinding() instanceof IVariableBinding v && Code.is(v.getType(), type))) return true;
    return false;
  }
}
