import java.util.ArrayList;
import java.util.BitSet;
import java.util.List;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** A file with a main method and no class around it, which Java 25 runs, and the way back to a class. */
final class LevelCompact {
  private static final Pattern BASE = Pattern.compile("java\\.(?:lang|io|math|net|nio|security|text|time|util)|java\\.(?:lang\\.(?:annotation|classfile|constant|foreign|invoke|module|ref|reflect|runtime)|net\\.spi|nio\\.(?:channels|charset|file)|security\\.(?:cert|interfaces|spec)|text\\.spi|time\\.(?:chrono|format|temporal|zone)|util\\.(?:concurrent|function|jar|random|regex|spi|stream|zip))(?:\\..*)?|javax\\.(?:crypto|net|security\\.auth)(?:\\..*)?");
  private static final Pattern NAME = Pattern.compile("[A-Za-z_$][\\w$]*");
  private final Report r;
  LevelCompact(Report report) { r = report; }

  /** class A { void main() { } } can do without its class. */
  void check(TypeDeclaration n) {
    String id = "ExplicitToImplicitClassMigration", title = "Convert into compact source file"; if (!r.on(id) || r.level < 25 || n.isInterface() || !(n.getParent() instanceof CompilationUnit) || r.unit.types().size() != 1 || r.unit.getModule() != null || !n.typeParameters().isEmpty() || !n.superInterfaceTypes().isEmpty() || !n.permittedTypes().isEmpty()) return;
    if (n.getSuperclassType() != null && !Code.is(n.getSuperclassType().resolveBinding(), "java.lang.Object")) return; for (Object item : n.modifiers()) if (item instanceof Annotation || ((Modifier) item).isAbstract() || ((Modifier) item).isSealed()) return;
    MethodDeclaration main = null; for (MethodDeclaration m : n.getMethods()) if (isMain(m) && (main == null || main.parameters().isEmpty())) main = m; if (main == null || n.resolveBinding() == null || main.resolveBinding() == null || isNamed(n)) return;
    List<MethodDeclaration> made = new ArrayList<>(); for (MethodDeclaration m : n.getMethods()) if (m.isConstructor()) { if (!m.parameters().isEmpty() || m.getBody() == null || !m.getBody().statements().isEmpty()) return; made.add(m); }
    Report.Problem p = r.add(id, LevelHelp.from(r, n), Code.end(n.getName()), "Java 25 runs 'main()' without a class around it"); if (r.unit.getPackage() != null) p.offered();
    // A compact file has no place for code that starts a class or an object, and a main() that others call has to stay as it is.
    for (Object item : n.bodyDeclarations()) if (item instanceof Initializer || item instanceof MethodDeclaration m && (m != main && (isMain(m) || m.isConstructor() && !LevelHelp.comments(r, m.getStartPosition(), Code.end(m)).isEmpty()))) return; if (isCalled(main)) return;
    int head = n.getJavadoc() != null ? n.getJavadoc().getStartPosition() + n.getJavadoc().getLength() : n.getStartPosition(), open = r.text.indexOf('{', Code.end(n.getSuperclassType() != null ? n.getSuperclassType() : n.getName())), close = Code.end(n) - 1; while (Character.isWhitespace(r.text.charAt(head))) head++; if (!LevelHelp.comments(r, head, open).isEmpty()) return;
    if (r.unit.getPackage() != null) p.fix(title, r.unit.getPackage().getStartPosition(), next(Code.end(r.unit.getPackage())), ""); boolean others = false; for (Object item : r.unit.imports()) others |= isOther((ImportDeclaration) item);
    for (Object item : r.unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; String of = i.getName().getFullyQualifiedName(); if (!i.isStatic() && !Modifier.isModule(i.getModifiers()) && !others && BASE.matcher(i.isOnDemand() ? of : of.substring(0, Math.max(0, of.lastIndexOf('.')))).matches()) p.fix(title, i.getStartPosition(), next(Code.end(i)), ""); }
    int from = next(open + 1), last = close; while (last > from && Character.isWhitespace(r.text.charAt(last - 1))) last--; int line = r.text.lastIndexOf('\n', from - 1) + 1, width = line > open ? from - line : 0; p.fix(title, head, from, ""); p.fix(title, last, Code.end(n), ""); BitSet still = new BitSet(); for (MethodDeclaration m : made) { int end = Math.min(last, next(Code.end(m))); p.fix(title, m.getStartPosition(), end, ""); still.set(m.getStartPosition(), end); } if (width > 0) shift(p, title, from, last, width, still);
    for (Object item : main.modifiers()) if (item instanceof Modifier m && (m.isStatic() || m.isPublic() || m.isProtected())) p.fix(title, m.getStartPosition(), next(Code.end(m)), "");
    if (!main.parameters().isEmpty()) { SingleVariableDeclaration given = (SingleVariableDeclaration) main.parameters().get(0); if (Code.uses(main.getBody(), given.resolveBinding()).isEmpty()) p.fix(title, given, ""); } if (r.on(id + ".convertToIo")) print(p, title, n);
  }
  private static boolean isMain(MethodDeclaration m) {
    if (!m.getName().getIdentifier().equals("main") || m.isConstructor() || m.getBody() == null || Modifier.isPrivate(m.getModifiers()) || !m.typeParameters().isEmpty() || !(m.getReturnType2() instanceof PrimitiveType t) || t.getPrimitiveTypeCode() != PrimitiveType.VOID || m.parameters().size() > 1) return false; if (m.parameters().isEmpty()) return true;
    IVariableBinding v = ((SingleVariableDeclaration) m.parameters().get(0)).resolveBinding(); return v != null && v.getType() != null && v.getType().isArray() && v.getType().getDimensions() == 1 && Code.is(v.getType().getElementType(), "java.lang.String");
  }
  /** Whether the class names itself: without a header it has no name. */
  private static boolean isNamed(TypeDeclaration n) { boolean[] named = { false }; n.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { if (s != n.getName() && s.resolveBinding() instanceof ITypeBinding t && t.getErasure().isEqualTo(n.resolveBinding())) named[0] = true; return true; } }); return named[0]; }
  private boolean isCalled(MethodDeclaration main) { boolean[] called = { false }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { if (s != main.getName() && s.getIdentifier().equals("main") && s.resolveBinding() instanceof IMethodBinding m && m.getMethodDeclaration().isEqualTo(main.resolveBinding())) called[0] = true; return true; } }); return called[0]; }
  /** import java.awt.*: its names come before those of the module that every compact file knows. */
  private static boolean isOther(ImportDeclaration i) { return !i.isStatic() && i.isOnDemand() && !BASE.matcher(i.getName().getFullyQualifiedName()).matches(); }
  private int next(int at) { while (at < r.text.length() && Character.isWhitespace(r.text.charAt(at))) at++; return at; }
  /** Moves lines to the left, or to the right for a width below zero. Those within a text block stay: the text would be another one. */
  private void shift(Report.Problem p, String title, int from, int to, int width, BitSet still) {
    r.unit.accept(new ASTVisitor() { @Override public boolean visit(TextBlock n) { still.set(n.getStartPosition(), Code.end(n)); return true; } });
    for (int line = r.text.indexOf('\n', from) + 1; line > 0 && line < to; line = r.text.indexOf('\n', line) + 1) { if (still.get(line - 1)) continue; if (width < 0) { if (!Character.isWhitespace(r.text.charAt(line)) || !r.text.substring(line, Math.max(line, r.text.indexOf('\n', line))).isBlank()) p.fix(title, line, line, " ".repeat(-width)); continue; } int end = line; while (end - line < width && end < to && (r.text.charAt(end) == ' ' || r.text.charAt(end) == '\t')) end++; if (end > line) p.fix(title, line, end, ""); }
  }
  private void print(Report.Problem p, String title, TypeDeclaration n) {
    n.accept(new ASTVisitor() { @Override public boolean visit(MethodInvocation m) {
      if (!m.getName().getIdentifier().matches("println|print") || !(Code.variable(m.getExpression()) instanceof IVariableBinding v) || !v.getName().equals("out") || !Code.is(v.getDeclaringClass(), "java.lang.System") || m.arguments().size() > 1 || m.arguments().size() == 1 && Code.type(Code.argument(m, 0)) instanceof ITypeBinding t && t.isArray() && Code.isPrimitive(t.getComponentType(), "char") || m.arguments().isEmpty() && m.getName().getIdentifier().equals("print")) return true;
      p.fix(title, m.getExpression(), "IO"); return true;
    } });
  }

  /** The way back: the members get a class of the name of the file around them. */
  void check(ImplicitTypeDeclaration n) {
    String id = "ImplicitToExplicitClassBackwardMigration", title = "Convert into a regular class"; if (!r.on(id)) return; MethodDeclaration main = null; for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && isMain(m) && (main == null || main.parameters().isEmpty())) main = m; if (main == null) return;
    Report.Problem p = r.add(id, LevelHelp.from(r, main), r.text.indexOf(')', main.parameters().isEmpty() ? Code.end(main.getName()) : Code.end((ASTNode) main.parameters().get(0))) + 1, "The class of this file is not written down"); ITypeBinding own = n.resolveBinding(); String name = own == null ? "" : own.getName(); if (!NAME.matcher(name).matches()) return;
    List<?> imports = r.unit.imports(); int at = imports.isEmpty() ? LevelHelp.from(r, (BodyDeclaration) n.bodyDeclarations().get(0)) : next(Code.end((ASTNode) imports.get(imports.size() - 1))), end = r.text.stripTrailing().length(); String line = r.text.contains("\r\n") ? "\r\n" : "\n", module = isBased(n) ? "import module java.base;" + line : "", head = "public class " + name + " {" + line + "    ";
    // A file without a class knows all of java.base, one with a class has to say so.
    if (imports.isEmpty()) p.fix(title, at, at, module.isEmpty() ? head : module + line + head); else { int first = ((ASTNode) imports.get(0)).getStartPosition(); if (!module.isEmpty()) p.fix(title, first, first, module); p.fix(title, at, at, head); } shift(p, title, at, end, -4, new BitSet()); p.fix(title, end, end, line + "}");
  }
  /** Whether a class of java.base is named that no import tells of. */
  private boolean isBased(ImplicitTypeDeclaration n) {
    boolean[] based = { false }; n.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) {
      if (s.getParent() instanceof QualifiedName || !(s.resolveBinding() instanceof ITypeBinding t) || t.getPackage() == null || t.isNested() || t.isPrimitive() || !BASE.matcher(t.getPackage().getName()).matches() || t.getPackage().getName().equals("java.lang")) return true; String of = t.getPackage().getName(); boolean told = false;
      for (Object item : r.unit.imports()) { ImportDeclaration i = (ImportDeclaration) item; String name = i.getName().getFullyQualifiedName(); told |= !i.isStatic() && (name.equals(of + "." + s.getIdentifier()) || i.isOnDemand() && name.equals(of) || Modifier.isModule(i.getModifiers()) && name.equals("java.base")); } based[0] |= !told; return true;
    } }); return based[0];
  }
}
