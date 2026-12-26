import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Names that don't fit: a package other than the folder says, and values whose name speaks of the other direction than the name of what they are given to: "x = y", "setX(y)", "getHeight() { return width; }". */
final class UseNames extends ASTVisitor {
  private static final String ID = "SuspiciousNameCombination", PACKAGE = "WrongPackageStatement";
  private static final Set<String> ACROSS = Set.of("x", "width", "left", "right"), DOWN = Set.of("y", "height", "top", "bottom");
  /** Class files keep the names of parameters only for methods with a body: the ones without, of the shapes and drawing classes of the Java library, stand here. A letter for each parameter: "w" is width, "h" is height, "-" says nothing. */
  private static final Map<String, String> LIBRARY = library("""
    setLocation xy, contains xy xy--, intersects xy--, outcode xy, setFrame xy--, setRect xy--, setLine xyxy, setArc xy-----, setRoundRect xy--wh, setCurve xy--xy xy----xy, moveTo xy, lineTo xy, quadTo xyxy, curveTo xyxyxy, paintIcon --xy, paintBorder --xywh,
    Graphics.translate xy, Graphics2D.translate xy, Graphics2D.rotate -xy, fillRect xywh, clearRect xywh, drawOval xywh, fillOval xywh, clipRect xywh, setClip xywh, drawLine xyxy, copyArea xywh--, drawArc xywh--, fillArc xywh--, drawRoundRect xywhwh, fillRoundRect xywhwh, drawString -xy, drawGlyphVector -xy, drawImage -xy- -xy-- -xywh- -xywh--""");
  private static Map<String, String> library(String text) { Map<String, String> all = new HashMap<>(); for (String one : text.strip().split(",\\s*")) { String[] own = one.split(" "); for (int i = 1; i < own.length; i++) all.put(own[0] + "/" + own[i].length(), own[i]); } return all; }

  private final Report r; private final boolean isOn;
  UseNames(Report report) { r = report; isOn = r.on(ID); }

  @Override public boolean visit(CompilationUnit n) {
    String wanted = r.expected; if (!r.on(PACKAGE) || wanted == null) return true; PackageDeclaration own = n.getPackage(); String fix = "Set package name to '" + wanted + "'"; boolean isName = !wanted.isEmpty(); for (String part : wanted.split("\\.")) isName &= org.eclipse.jdt.core.JavaConventions.validateIdentifier(part, "25", "25").isOK();
    if (own != null && !own.getName().getFullyQualifiedName().equals(wanted)) { Report.Problem p = r.add(PACKAGE, own.getName(), "The file stands in the folder of " + (wanted.isEmpty() ? "no package" : "the package '" + wanted + "'") + ", not in that of '" + own.getName().getFullyQualifiedName() + "'"); if (isName) p.fix(fix, own.getName(), wanted); }
    if (own != null || wanted.isEmpty() || n.types().isEmpty() || n.types().get(0) instanceof ImplicitTypeDeclaration) return true; Report.Problem p = r.add(PACKAGE, ((AbstractTypeDeclaration) n.types().get(0)).getName(), "The file stands in the folder of the package '" + wanted + "', which " + (isName ? "it doesn't name" : "is no name for a package")); String end = r.text.contains("\r\n") ? "\r\n" : "\n"; if (isName) p.fix(fix, 0, 0, "package " + wanted + ";" + end + end); return true;
  }

  /** 1 for names of the way across, 2 for those of the way down, 0 for the others and for names that speak of both. */
  private static int direction(String name) {
    Set<String> words = new HashSet<>(); for (String word : name.split("[^A-Za-z]+|(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")) words.add(word.toLowerCase(java.util.Locale.ROOT)); boolean across = words.stream().anyMatch(ACROSS::contains), down = words.stream().anyMatch(DOWN::contains); return across == down ? 0 : across ? 1 : 2;
  }
  private static String name(Expression e) { return e instanceof SimpleName n ? n.getIdentifier() : e instanceof QualifiedName q ? q.getName().getIdentifier() : e instanceof FieldAccess f ? f.getName().getIdentifier() : e instanceof SuperFieldAccess f ? f.getName().getIdentifier() : null; }
  private static boolean isCrossed(String to, Expression value) { String from = name(value); return from != null && to != null && direction(from) + direction(to) == 3; }

  @Override public boolean visit(Assignment n) { if (isOn && isCrossed(name(n.getLeftHandSide()), n.getRightHandSide())) r.add(ID, n.getLeftHandSide(), "'" + name(n.getLeftHandSide()) + "' gets the value of '" + name(n.getRightHandSide()) + "': the names speak of different directions"); return true; }
  @Override public boolean visit(VariableDeclarationFragment n) {
    if (isOn && n.getInitializer() != null && isCrossed(n.getName().getIdentifier(), n.getInitializer())) r.add(ID, n.getName(), "'" + n.getName().getIdentifier() + "' gets the value of '" + name(n.getInitializer()) + "': the names speak of different directions"); return true;
  }
  @Override public boolean visit(ReturnStatement n) {
    if (!isOn || n.getExpression() == null) return true; ASTNode in = n; while (in != null && !(in instanceof LambdaExpression) && !(in instanceof BodyDeclaration)) in = in.getParent();
    if (in instanceof MethodDeclaration m && isCrossed(m.getName().getIdentifier(), n.getExpression())) r.add(ID, n.getExpression(), "'" + m.getName().getIdentifier() + "()' returns '" + name(n.getExpression()) + "': the names speak of different directions"); return true;
  }

  @Override public boolean visit(MethodInvocation n) { call(n, Code.method(n)); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { call(n, n.resolveMethodBinding()); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { call(n, UseCode.constructor(n)); return true; }
  @Override public boolean visit(ConstructorInvocation n) { call(n, n.resolveConstructorBinding()); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { call(n, n.resolveConstructorBinding()); return true; }
  /** Methods that take what comes, by the start of their names. */
  private static final Map<String, List<String>> ANY = Map.of("java.io.PrintStream", List.of("println"), "java.io.PrintWriter", List.of("println"), "java.lang.System", List.of("identityHashCode"), "java.lang.Math", List.of(""), "java.lang.StrictMath", List.of(""), "java.sql.PreparedStatement", List.of("set"), "java.sql.ResultSet", List.of("update"), "java.sql.SQLOutput", List.of("write"));
  private static boolean takesAny(IMethodBinding m) { return Code.isBox(m.getDeclaringClass()) && (m.getName().startsWith("compare") || m.getName().startsWith("toUnsigned")) || ANY.entrySet().stream().anyMatch(one -> Code.isA(m.getDeclaringClass(), one.getKey()) && one.getValue().stream().anyMatch(m.getName()::startsWith)); }
  private void call(ASTNode n, IMethodBinding m) {
    if (!isOn || m == null) return; List<Expression> given = UseCode.arguments(n); if (given.stream().allMatch(e -> name(e) == null || direction(name(e)) == 0)) return;
    m = m.getMethodDeclaration(); if (takesAny(m)) return; String[] names = names(m); for (int i = 0; i < Math.min(names.length, given.size()); i++) if (isCrossed(names[i], given.get(i))) r.add(ID, given.get(i), "'" + name(given.get(i)) + "' goes to the parameter '" + names[i] + "': the names speak of different directions");
  }
  private static String[] names(IMethodBinding m) {
    ITypeBinding in = m.getDeclaringClass(); String of = Code.name(in); if (!Modifier.isAbstract(m.getModifiers()) || !of.startsWith("java.awt.") && !of.startsWith("javax.swing.")) return m.getParameterNames(); ITypeBinding[] types = m.getParameterTypes(); String key = m.getName() + "/" + types.length, letters = LIBRARY.getOrDefault(in.getName() + "." + key, LIBRARY.get(key)); if (letters == null) return new String[0];
    String[] names = new String[types.length]; for (int i = 0; i < names.length; i++) names[i] = !types[i].isPrimitive() ? "" : switch (letters.charAt(i)) { case 'x' -> "x"; case 'y' -> "y"; case 'w' -> "width"; case 'h' -> "height"; default -> ""; }; return names;
  }
}
