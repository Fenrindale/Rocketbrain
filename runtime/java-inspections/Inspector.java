import java.io.PrintStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.JavaCore;
import org.eclipse.jdt.core.compiler.CategorizedProblem;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.dom.*;

/**
 * Inspects Java sources: the problems the compiler of the Java engine finds with the given options, and the inspections of this folder.
 * The request and the answer are text files with one tab-separated entry per line (src/inspections/java-inspector.js writes and reads them).
 */
public final class Inspector {
  private static final class Source { int number; Path path; boolean wanted; String text; int level; }
  private static final class Module { String system; int level = 17; final List<String> sources = new ArrayList<>(), classpath = new ArrayList<>(); final List<Source> files = new ArrayList<>(); final Map<String, String> options = new HashMap<>(); }
  private static final class Owners { final Report report; final CompilationUnit unit; final Map<ASTNode, Integer> known = new HashMap<>(); Owners(Report report) { this.report = report; unit = report.unit; } }

  private final List<Module> modules = new ArrayList<>(); private final Set<String> on = new HashSet<>(), mentioned = new HashSet<>(); private final List<Path> texts = new ArrayList<>(); private final Map<String, String> options = new HashMap<>(), names = new HashMap<>();
  private final Map<Integer, List<Report.Problem>> found = new HashMap<>(); private final Map<Integer, Source> sources = new HashMap<>(); private final Usage usage = new Usage(); private PrintWriter out; private int owners, done, total; private String answer;

  public static void main(String[] args) throws Exception { new Inspector().run(Path.of(args[0])); }
  private static String plain(String text) { return text.replace("\\", "\\\\").replace("\t", "\\t").replace("\r", "\\r").replace("\n", "\\n"); }

  private void run(Path request) throws Exception {
    Module now = null;
    for (String line : Files.readAllLines(request, StandardCharsets.UTF_8)) {
      String[] part = line.split("\t", -1);
      switch (part[0]) {
        case "result": answer = part[1]; break;
        case "option": options.put(part[1], part[2]); break;
        case "check": on.add(part[1]); break;
        case "name": names.put(part[1], part[2]); break;
        case "text": texts.add(Path.of(part[1])); break;
        case "module": modules.add(now = new Module()); break;
        case "level": now.level = Integer.parseInt(part[1]); break;
        case "system": now.system = part[1]; break;
        case "sources": now.sources.add(part[1]); break;
        case "classpath": now.classpath.add(part[1]); break;
        case "file": { Source s = new Source(); s.number = Integer.parseInt(part[1]); s.path = Path.of(part[2]); s.wanted = part[3].equals("1"); s.level = now.level; now.files.add(s); sources.put(s.number, s); break; }
        default: break;
      }
    }
    boolean all = on.stream().anyMatch(Usage.IDS::contains);
    for (Module m : modules) for (Source s : m.files) if (s.wanted) total++;
    try (PrintWriter writer = new PrintWriter(answer, StandardCharsets.UTF_8)) {
      out = writer; Map<Integer, Integer> offset = new HashMap<>();
      for (Module m : modules) parse(m, m.files.stream().filter(s -> s.wanted).toList(), true, all);
      if (all) {
        // Other files matter only where they name something of the inspected ones.
        Set<String> names = usage.names(); for (Module m : modules) { List<Source> rest = new ArrayList<>(); for (Source s : m.files) if (!s.wanted && mentions(read(s), names)) rest.add(s); total += rest.size(); parse(m, rest, false, true); }
        for (Path text : texts) { String content; try { content = Files.readString(text); } catch (Exception e) { continue; } for (Usage.Member m : usage.members.values()) if (m.type != null && m.wanted && !mentioned.contains(m.type) && content.contains(m.type)) mentioned.add(m.type); }
        int[] levels = new int[sources.keySet().stream().mapToInt(Integer::intValue).max().orElse(0) + 1]; for (Source s : sources.values()) levels[s.number] = s.level;
        Map<Integer, List<String[]>> shared = new HashMap<>(); usage.report(on, levels, mentioned, (id, file, start, end, message) -> shared.computeIfAbsent(file, number -> new ArrayList<>()).add(new String[] { id, String.valueOf(start), String.valueOf(end), message }));
        for (Module m : modules) { List<Source> again = m.files.stream().filter(s -> shared.containsKey(s.number)).toList(); members(m, again, shared); }
      }
      out.println("end");
    }
  }
  private static String read(Source s) { if (s.text != null) return s.text; try { return Files.readString(s.path); } catch (Exception e) { return ""; } }
  private static boolean mentions(String text, Set<String> names) {
    for (int at = 0; at < text.length(); at++) if (Character.isJavaIdentifierStart(text.charAt(at))) { int from = at; while (at < text.length() && Character.isJavaIdentifierPart(text.charAt(at))) at++; if (names.contains(text.substring(from, at))) return true; }
    return false;
  }

  private ASTParser parser(Module m, boolean bindings) {
    ASTParser parser = ASTParser.newParser(AST.getJLSLatest()); Map<String, String> own = new HashMap<>(JavaCore.getDefaultOptions()); JavaCore.setComplianceOptions(m.level <= 8 ? "1." + m.level : String.valueOf(m.level), own); own.put(JavaCore.COMPILER_DOC_COMMENT_SUPPORT, JavaCore.ENABLED); own.putAll(options); parser.setCompilerOptions(own); parser.setStatementsRecovery(true); if (!bindings) return parser;
    parser.setResolveBindings(true); parser.setBindingsRecovery(true); List<String> path = new ArrayList<>(); Path jdk = m.system == null ? null : Path.of(m.system); boolean running = jdk == null;
    if (jdk != null) { if (Files.exists(jdk.resolve("lib/jrt-fs.jar"))) path.add(jdk.resolve("lib/jrt-fs.jar").toString()); else if (Files.exists(jdk.resolve("jre/lib/rt.jar"))) path.add(jdk.resolve("jre/lib/rt.jar").toString()); else if (Files.exists(jdk.resolve("lib/rt.jar"))) path.add(jdk.resolve("lib/rt.jar").toString()); else running = true; }
    path.addAll(m.classpath.stream().filter(item -> Files.exists(Path.of(item))).toList()); String[] from = m.sources.stream().filter(item -> Files.isDirectory(Path.of(item))).toArray(String[]::new), encodings = new String[from.length]; java.util.Arrays.fill(encodings, "UTF-8"); parser.setEnvironment(path.toArray(String[]::new), from, encodings, running); return parser;
  }
  private void parse(Module m, List<Source> files, boolean wanted, boolean all) throws Exception {
    if (files.isEmpty()) return; Map<String, Source> byPath = new HashMap<>(); for (Source s : files) byPath.put(s.path.toString(), s); String[] encodings = new String[files.size()]; java.util.Arrays.fill(encodings, "UTF-8");
    parser(m, true).createASTs(byPath.keySet().toArray(String[]::new), encodings, new String[0], new FileASTRequestor() {
      @Override public void acceptAST(String path, CompilationUnit unit) {
        Source s = byPath.get(path); if (s == null) return;
        try { if (wanted) inspect(s, unit); if (all) usage.read(unit, s.number, wanted, new Report(unit, read(s), s.level, on)::isMade); } catch (RuntimeException e) { System.err.println(path + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); }
        System.out.println("at " + ++done + " " + total); System.out.flush();
      }
    }, null);
  }

  private void inspect(Source s, CompilationUnit unit) {
    String text = read(s); Report report = new Report(unit, text, s.level, on); boolean broken = false;
    for (IProblem p : unit.getProblems()) {
      boolean syntax = p instanceof CategorizedProblem c && c.getCategoryID() == CategorizedProblem.CAT_SYNTAX; broken |= syntax; String own = names.get(String.valueOf(p.getID())); if (own != null && !on.contains(own)) continue; Report.Problem problem = new Report.Problem(report, own != null ? own : "java:" + p.getID(), Math.max(0, p.getSourceStart()), Math.max(p.getSourceStart(), p.getSourceEnd()) + 1, p.getMessage()); problem.error = p.isError(); problem.syntax = syntax; compiled(report, problem, p.getID()); report.found.add(problem);
    }
    // A file with syntax errors has a tree with holes: what isn't there would look like a problem.
    if (!broken) { StatementChecks statements = new StatementChecks(report); DeclarationChecks declarations = new DeclarationChecks(report, statements); for (ASTVisitor check : List.of(new ExpressionChecks(report), statements, declarations)) try { unit.accept(check); } catch (RuntimeException e) { System.err.println(s.path + ": " + check.getClass().getName() + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } declarations.comments(); }
    write(s, report);
  }
  /** What can be done at once about a problem of the compiler. */
  private static void compiled(Report report, Report.Problem p, int id) {
    ASTNode node = NodeFinder.perform(report.unit, p.start, Math.max(0, p.end - p.start)); if (node == null) return;
    switch (id) {
      case IProblem.UnusedImport: { ImportDeclaration own = (ImportDeclaration) Code.around(node, ImportDeclaration.class); if (own != null) { int to = Code.end(own); while (to < report.text.length() && report.text.charAt(to) != '\n') to++; p.fix("Delete unused import", own.getStartPosition(), Math.min(report.text.length(), to + 1), ""); } break; }
      case IProblem.UnnecessaryCast: { if (Code.bare(node instanceof Expression e ? e : null) instanceof CastExpression cast) { Expression inner = cast.getExpression(); boolean isSimple = Code.bare(inner) instanceof Name || Code.bare(inner) instanceof MethodInvocation || Code.bare(inner) instanceof FieldAccess || Code.bare(inner) instanceof ArrayAccess || Code.bare(inner) instanceof ClassInstanceCreation || Code.bare(inner) instanceof StringLiteral || Code.bare(inner) instanceof NumberLiteral; ASTNode whole = isSimple && cast.getParent() instanceof ParenthesizedExpression up ? up : cast; p.fix("Remove redundant cast(s)", whole, report.text(isSimple ? Code.bare(inner) : inner)); } break; }
      case IProblem.SuperfluousSemicolon: if (report.text.substring(p.start, p.end).equals(";")) p.fix("Remove unnecessary semicolon", p.start, p.end, ""); break;
      case IProblem.AssignmentHasNoEffect: if (node.getParent() instanceof ExpressionStatement s && s.getParent() instanceof Block) p.fix("Remove redundant assignment", s, ""); break;
      case IProblem.MissingOverrideAnnotation: case IProblem.MissingOverrideAnnotationForInterfaceMethodImplementation: { MethodDeclaration own = (MethodDeclaration) Code.around(node, MethodDeclaration.class); if (own != null) { int at = start(report, own); p.fix("Add '@Override' annotation", at, at, "@Override" + report.line(at)); } break; }
      case IProblem.UnusedLabel: if (node.getParent() instanceof LabeledStatement s) p.fix("Remove label", s.getStartPosition(), s.getBody().getStartPosition(), ""); break;
      case IProblem.RedundantSpecificationOfTypeArguments: { ParameterizedType own = (ParameterizedType) (node instanceof ParameterizedType t ? t : Code.around(node, ParameterizedType.class)); if (own != null && own.getParent() instanceof ClassInstanceCreation) p.fix("Replace with <>", Code.end(own.getType()), Code.end(own), "<>"); break; }
      default: break;
    }
  }
  /** Where a declaration begins after its Javadoc. */
  private static int start(Report report, BodyDeclaration d) {
    if (d.getJavadoc() == null) return d.getStartPosition(); String text = report.text; int at = Code.end(d.getJavadoc());
    while (at < text.length()) { if (Character.isWhitespace(text.charAt(at))) at++; else if (text.startsWith("//", at)) { int to = text.indexOf('\n', at); if (to < 0) break; at = to; } else if (text.startsWith("/*", at)) { int to = text.indexOf("*/", at + 2); if (to < 0) break; at = to + 2; } else break; }
    return at;
  }
  /** Problems that only the whole project shows, for the members of one file. */
  private void members(Module m, List<Source> files, Map<Integer, List<String[]>> shared) {
    for (Source s : files) {
      String text = read(s); ASTParser parser = parser(m, false); parser.setSource(text.toCharArray()); parser.setUnitName(s.path.getFileName().toString()); Report report = new Report((CompilationUnit) parser.createAST(null), text, s.level, on);
      for (String[] item : shared.get(s.number)) { int from = Integer.parseInt(item[1]); Report.Problem problem = report.add(item[0], from, Integer.parseInt(item[2]), item[3]); if (item[0].equals("CanBeFinal") && Code.around(NodeFinder.perform(report.unit, from, 1), FieldDeclaration.class) instanceof FieldDeclaration f && f.fragments().size() == 1) problem.fix("Make final", f.getType().getStartPosition(), f.getType().getStartPosition(), "final "); }
      write(s, report);
    }
  }

  private void write(Source s, Report report) {
    Owners known = new Owners(report); Set<String> seen = new LinkedHashSet<>(); out.println("in\t" + s.number);
    for (Report.Problem p : report.found) {
      if (!seen.add(p.id + " " + p.start + " " + p.end) || p.id.isEmpty() || !p.id.startsWith("java:") && report.isQuiet(p.id, p.start, p.end)) continue;
      out.println("problem\t" + p.id + "\t" + p.start + "\t" + p.end + "\t" + (p.syntax ? "syntax" : p.error ? "error" : "") + "\t" + owner(known, p) + "\t" + plain(p.message));
      if (p.title != null) { out.println("fix\t" + plain(p.title)); for (Report.Edit edit : p.edits) out.println("edit\t" + edit.start() + "\t" + edit.end() + "\t" + plain(edit.text())); }
    }
  }
  private int owner(Owners known, Report.Problem p) { return owner(known, NodeFinder.perform(known.unit, p.start, Math.max(0, Math.min(p.end, known.unit.getLength()) - p.start))); }
  private int owner(Owners known, ASTNode node) {
    for (; node != null; node = node.getParent()) {
      ASTNode item = node instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration ? f : node instanceof FieldDeclaration d ? (ASTNode) d.fragments().get(0) : node instanceof AbstractTypeDeclaration || node instanceof MethodDeclaration || node instanceof AnonymousClassDeclaration || node instanceof EnumConstantDeclaration || node instanceof Initializer ? node : null; if (item == null) continue;
      Integer number = known.known.get(item); if (number != null) return number; int up = owner(known, item instanceof VariableDeclarationFragment ? item.getParent().getParent() : item.getParent()), own = ++owners; known.known.put(item, own); ASTNode name = item; String kind, label; int modifiers = 0;
      if (item instanceof AbstractTypeDeclaration t) { name = t.getName(); label = t.getName().getIdentifier(); modifiers = t.getModifiers(); kind = t instanceof EnumDeclaration ? "enum" : t instanceof RecordDeclaration ? "record" : t instanceof AnnotationTypeDeclaration ? "annotation" : ((TypeDeclaration) t).isInterface() ? "interface" : "class"; }
      else if (item instanceof MethodDeclaration m) { name = m.getName(); modifiers = m.getModifiers(); kind = m.isConstructor() ? "constructor" : "method"; StringBuilder all = new StringBuilder(); for (Object p : m.parameters()) all.append(all.isEmpty() ? "" : ", ").append(((SingleVariableDeclaration) p).getType().toString().replaceAll("<.*>|@\\S+\\s|\\w+\\.", "")).append(((SingleVariableDeclaration) p).isVarargs() ? "..." : ""); label = m.getName() + "(" + all + ")"; }
      else if (item instanceof VariableDeclarationFragment f) { name = f.getName(); label = f.getName().getIdentifier(); kind = "field"; modifiers = ((FieldDeclaration) f.getParent()).getModifiers(); }
      else if (item instanceof EnumConstantDeclaration c) { name = c.getName(); label = c.getName().getIdentifier(); kind = "constant"; modifiers = Modifier.PUBLIC; }
      else if (item instanceof Initializer) { label = "initializer"; kind = "initializer"; modifiers = ((Initializer) item).getModifiers(); }
      else { label = "anonymous (" + (item.getParent() instanceof ClassInstanceCreation c ? c.getType().toString().replaceAll("<.*>|\\w+\\.", "") : "enum constant") + ")"; kind = "anonymous"; }
      boolean open = item.getParent() instanceof TypeDeclaration t && t.isInterface() || item.getParent() != null && item.getParent().getParent() instanceof TypeDeclaration u && u.isInterface() && kind.equals("field"); String access = Modifier.isPublic(modifiers) || open ? "public" : Modifier.isProtected(modifiers) ? "protected" : Modifier.isPrivate(modifiers) ? "private" : kind.equals("anonymous") || kind.equals("initializer") ? "" : "package";
      out.println("owner\t" + own + "\t" + up + "\t" + kind + "\t" + access + (Modifier.isStatic(modifiers) ? "\tstatic" : "\t") + "\t" + (item instanceof BodyDeclaration d ? start(known.report, d) : item instanceof VariableDeclarationFragment ? start(known.report, (FieldDeclaration) item.getParent()) : -1) + "\t" + name.getStartPosition() + "\t" + (name == item && !(item instanceof VariableDeclarationFragment) ? name.getStartPosition() : Code.end(name)) + "\t" + plain(label)); return own;
    }
    return 0;
  }
}
