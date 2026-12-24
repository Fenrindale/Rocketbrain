import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.eclipse.jdt.core.JavaCore;
import org.eclipse.jdt.core.compiler.CategorizedProblem;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.dom.*;

/**
 * Inspects Java sources: the problems the compiler of the Java engine finds with the given options, and the inspections of this folder.
 * The request and the answer are text files with one tab-separated entry per line (src/inspections/java-inspector.js writes and reads them).
 * As "live" it stays and inspects one file after another for the editor (src/inspections/java-live.js).
 */
public final class Inspector {
  private static final class Source { int number; Path path; boolean wanted; String text; int level; }
  private static final class Module { String system; int level = 17; final List<String> sources = new ArrayList<>(), classpath = new ArrayList<>(); final List<Source> files = new ArrayList<>(); final List<Path> roots = new ArrayList<>(); }
  private static final class Owners { final Report report; final CompilationUnit unit; final Map<ASTNode, Integer> known = new HashMap<>(); Owners(Report report) { this.report = report; unit = report.unit; } }

  private final List<Module> modules = new ArrayList<>(); private final Set<String> on = new HashSet<>(), mentioned = new HashSet<>(); private final List<Path> texts = new ArrayList<>(); private final Map<String, String> options = new HashMap<>(), names = new HashMap<>();
  private final Map<Integer, List<Report.Problem>> found = new HashMap<>(); private final Map<Integer, Source> sources = new HashMap<>(); private final Usage usage = new Usage(); private PrintWriter out; private int owners, done, total, place; private boolean isType; private String answer;

  public static void main(String[] args) throws Exception { if (args[0].equals("live")) live(); else new Inspector().run(Path.of(args[0])); }
  private static String plain(String text) { return text.replace("\\", "\\\\").replace("\t", "\\t").replace("\r", "\\r").replace("\n", "\\n"); }

  private static String spoken(String text) { StringBuilder out = new StringBuilder(text.length()); for (int at = 0; at < text.length(); at++) { char c = text.charAt(at); if (c != '\\' || at + 1 == text.length()) out.append(c); else switch (text.charAt(++at)) { case 't' -> out.append('\t'); case 'n' -> out.append('\n'); case 'r' -> out.append('\r'); default -> out.append(text.charAt(at)); } } return out.toString(); }

  private void read(List<String> lines) {
    Module now = null;
    for (String line : lines) {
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
        case "root": now.roots.add(Path.of(part[1])); break;
        case "offer": place = Integer.parseInt(part[2]); isType = part.length > 3 && part[3].equals("types"); break;
        case "unsaved": sources.get(Integer.parseInt(part[1])).text = spoken(part[2]); break;
        case "file": { Source s = new Source(); s.number = Integer.parseInt(part[1]); s.path = Path.of(part[2]); s.wanted = part[3].equals("1"); s.level = now.level; now.files.add(s); sources.put(s.number, s); break; }
        default: break;
      }
    }
  }
  private void run(Path request) throws Exception {
    read(Files.readAllLines(request, StandardCharsets.UTF_8));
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
        Map<Integer, List<String[]>> shared = new HashMap<>(); usage.report(on, levels, mentioned, Set.of(), (id, file, start, end, message) -> shared.computeIfAbsent(file, number -> new ArrayList<>()).add(new String[] { id, String.valueOf(start), String.valueOf(end), message }));
        for (Module m : modules) { List<Source> again = m.files.stream().filter(s -> shared.containsKey(s.number)).toList(); members(m, again, shared); }
      }
      out.println("end");
    }
  }
  // Only the whole project shows these, and the original leaves them to Inspect Code….
  private static final Set<String> LATER = Set.of("CanBeFinal", "SameReturnValue", "EmptyMethod"); private static final int MOST_NAMING = 15, MOST_READ = 40;
  private static final Map<String, Usage> KNOWN = new LinkedHashMap<>(16, 0.75f, true) { @Override protected boolean removeEldestEntry(Map.Entry<String, Usage> item) { return size() > 12; } };
  private static void live() throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)); PrintWriter out = new PrintWriter(new OutputStreamWriter(new FileOutputStream(FileDescriptor.out), StandardCharsets.UTF_8)); System.setOut(new PrintStream(OutputStream.nullOutputStream())); Words words = new Words(out); List<String> lines = new ArrayList<>();
    ExecutorService turns = Executors.newSingleThreadExecutor(work -> { Thread own = new Thread(null, work, "inspections", 64L << 20); own.setDaemon(true); return own; });
    for (String line = in.readLine(); line != null; line = in.readLine()) {
      if (!line.equals("go")) { lines.add(line); continue; }
      List<String> asked = lines; lines = new ArrayList<>(); if (asked.stream().anyMatch(item -> item.startsWith("offer\t"))) { offers(asked, out); continue; }
      turns.submit(() -> {
        Inspector one = new Inspector(); one.out = out; try { one.read(asked); one.single(words); } catch (Exception | StackOverflowError e) { out.println("failed\t" + plain(String.valueOf(e))); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); }
        out.println("end"); out.flush();
      });
    }
  }
  /** The text that was read last: Alt+Enter mostly asks about the same one. */
  private record Known(String path, String text, CompilationUnit unit) {}
  private static volatile Known known;
  private static void edits(List<Report.Edit> edits, StringBuilder answer) { for (Report.Edit edit : edits) answer.append("edit\t").append(edit.start()).append('\t').append(edit.end()).append('\t').append(plain(edit.text())).append('\n'); }
  /** What can be done at a place, while a file may still be inspected. The whole answer is written at once, between two lines of the other. */
  private static void offers(List<String> asked, PrintWriter out) {
    StringBuilder answer = new StringBuilder("offers\t").append(asked.stream().filter(item -> item.startsWith("offer\t")).findFirst().orElseThrow().split("\t")[1]).append('\n');
    try {
      Inspector one = new Inspector(); one.read(asked); Module m = one.modules.stream().filter(item -> !item.files.isEmpty()).findFirst().orElseThrow(); Source s = m.files.get(0); CompilationUnit unit = one.unit(m, s); Report report = new Report(unit, read(s), s.level, Set.of());
      if (one.isType) for (Types.Shown item : Types.at(unit, read(s), one.place)) answer.append("type\t").append(item.start()).append('\t').append(item.end()).append('\t').append(plain(item.type())).append('\n');
      else if (java.util.Arrays.stream(unit.getProblems()).noneMatch(p -> p instanceof CategorizedProblem c && c.getCategoryID() == CategorizedProblem.CAT_SYNTAX)) for (Intentions.Offer item : Intentions.at(report, one.place)) {
        answer.append("title\t").append(plain(item.title())).append('\n'); edits(item.edits(), answer); if (item.value() != null) answer.append("value\t").append(item.value().getStartPosition()).append('\t').append(Code.end(item.value())).append('\n');
        for (int k = 0; k < item.ways().size(); k++) { answer.append("way\t").append(plain(item.ways().get(k).name())).append('\t').append(k == item.now() ? 1 : 0).append('\n'); edits(item.ways().get(k).edits(), answer); }
        if (item.copied() != null) answer.append("copy\t").append(plain(item.copied())).append('\n');
      }
    } catch (Exception | StackOverflowError e) { if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); }
    out.print(answer.append("offered\n")); out.flush();
  }
  private CompilationUnit unit(Module m, Source s) {
    String text = read(s); Known now = known; if (now != null && now.path.equals(s.path.toString()) && now.text.equals(text)) return now.unit;
    ASTParser parser = parser(m, true); parser.setSource(text.toCharArray()); parser.setUnitName(s.path.toString().replace('\\', '/')); CompilationUnit unit = (CompilationUnit) parser.createAST(null); known = new Known(s.path.toString(), text, unit); return unit;
  }
  /** The problems a file shows by itself, then those that depend on who uses its members. */
  private void single(Words words) throws Exception {
    Module m = modules.stream().filter(item -> !item.files.isEmpty()).findFirst().orElseThrow(); Source s = m.files.get(0); String text = read(s); known = null; CompilationUnit unit = unit(m, s);
    if (!inspect(s, unit)) { out.println("broken"); return; }
    out.println("part"); out.flush(); on.removeAll(LATER); if (on.stream().noneMatch(Usage.IDS::contains)) return;
    if (!words.look(modules.stream().flatMap(item -> item.roots.stream()).distinct().toList(), texts)) { out.println("later"); return; }
    usage.read(unit, s.number, true, new Report(unit, text, s.level, on)::isMade);
    // A name that stands in many files is taken as used: reading them all would take too long here.
    Map<String, List<Path>> naming = new HashMap<>(); Set<Path> rest = new LinkedHashSet<>(); Set<String> many = new HashSet<>(); for (Usage.Member item : usage.members.values()) if (item.wanted && !Modifier.isPrivate(item.modifiers)) naming.computeIfAbsent(item.name, name -> words.sources(name).stream().filter(file -> !file.equals(s.path)).toList());
    for (Map.Entry<String, List<Path>> item : naming.entrySet().stream().sorted(Comparator.comparing((Map.Entry<String, List<Path>> entry) -> entry.getValue().size()).thenComparing(Map.Entry::getKey)).toList()) { Set<Path> next = new LinkedHashSet<>(rest); next.addAll(item.getValue()); if (item.getValue().size() > MOST_NAMING || next.size() > MOST_READ) many.add(item.getKey()); else rest = next; }
    StringBuilder id = new StringBuilder(s.path + " " + words.changed(s.path)); rest.stream().sorted().forEach(file -> id.append('\n').append(file).append(' ').append(words.changed(file))); Usage others = KNOWN.get(id.toString());
    if (others == null) {
      Inspector reader = new Inspector(); reader.options.putAll(options); int number = s.number; for (Module item : modules) { List<Source> own = new ArrayList<>(); for (Path file : rest) if (item.roots.stream().anyMatch(file::startsWith) && reader.sources.values().stream().noneMatch(known -> known.path.equals(file))) { Source other = new Source(); other.number = ++number; other.path = file; other.level = item.level; own.add(other); reader.sources.put(number, other); } reader.parse(item, own, false, true); }
      KNOWN.put(id.toString(), others = reader.usage);
    }
    usage.add(others); for (Usage.Member item : usage.members.values()) if (item.type != null && item.wanted && words.isTold(item.type)) mentioned.add(item.type);
    int[] levels = new int[s.number + 1]; levels[s.number] = s.level; Report report = new Report(unit, text, s.level, on); usage.report(on, levels, mentioned, many, (what, file, start, end, message) -> report.add(what, start, end, message)); write(s, report);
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

  private boolean inspect(Source s, CompilationUnit unit) {
    String text = read(s); Report report = new Report(unit, text, s.level, on); boolean broken = false;
    for (IProblem p : unit.getProblems()) {
      boolean syntax = p instanceof CategorizedProblem c && c.getCategoryID() == CategorizedProblem.CAT_SYNTAX; broken |= syntax; String own = names.get(String.valueOf(p.getID())); if (own != null && !on.contains(own)) continue; Report.Problem problem = new Report.Problem(report, own != null ? own : "java:" + p.getID(), Math.max(0, p.getSourceStart()), Math.max(p.getSourceStart(), p.getSourceEnd()) + 1, p.getMessage()); problem.error = p.isError(); problem.syntax = syntax; compiled(report, problem, p.getID()); report.found.add(problem);
    }
    // A file with syntax errors has a tree with holes: what isn't there would look like a problem.
    if (!broken) { StatementChecks statements = new StatementChecks(report); DeclarationChecks declarations = new DeclarationChecks(report, statements); for (ASTVisitor check : Checks.of(report, statements, declarations)) try { unit.accept(check); } catch (RuntimeException e) { System.err.println(s.path + ": " + check.getClass().getName() + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); } declarations.comments(); }
    write(s, report); return !broken;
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
      case IProblem.RedundantSpecificationOfTypeArguments: { ParameterizedType own = (ParameterizedType) (node instanceof ParameterizedType t ? t : Code.around(node, ParameterizedType.class)); if (own != null && own.getParent() instanceof ClassInstanceCreation) { p.start = Code.end(own.getType()); p.end = Code.end(own); p.fix("Replace with <>", p.start, p.end, "<>"); } break; }
      case IProblem.LocalVariableIsNeverUsed: case IProblem.UnusedPrivateField: unused(report, p, node); break;
      default: break;
    }
  }
  /** A value nobody misses when it isn't computed. */
  private static boolean isIdle(Expression value) {
    if (value == null || Code.isEffectFree(value) || Code.bare(value) instanceof LambdaExpression || Code.bare(value) instanceof MethodReference) return true; List<Object> parts = new ArrayList<>();
    if (Code.bare(value) instanceof ArrayCreation a) { parts.addAll(a.dimensions()); if (a.getInitializer() != null) parts.add(a.getInitializer()); } else if (Code.bare(value) instanceof ArrayInitializer a) parts.addAll(a.expressions()); else if (Code.bare(value) instanceof CastExpression c) parts.add(c.getExpression());
    else if (Code.bare(value) instanceof ClassInstanceCreation c && c.getAnonymousClassDeclaration() == null && Code.name(c.resolveTypeBinding()).matches("java\\.(lang\\.(Object|String|StringBuilder|StringBuffer)|util\\.(concurrent\\.)?\\w*(List|Map|Set|Deque|Queue))")) parts.addAll(c.arguments()); else return false;
    return parts.stream().allMatch(part -> isIdle((Expression) part));
  }
  /** A variable that stands nowhere else goes; a value with an effect stays as a statement. */
  private static void unused(Report report, Report.Problem p, ASTNode node) {
    if (!((node instanceof VariableDeclarationFragment f ? f : Code.around(node, VariableDeclarationFragment.class)) instanceof VariableDeclarationFragment own) || own.getName().getStartPosition() != p.start || own.resolveBinding() == null) return;
    ASTNode whole = own.getParent(); boolean field = whole instanceof FieldDeclaration; if (!field && !(whole instanceof VariableDeclarationStatement)) return;
    // Values it gets elsewhere go as well, when each stands alone.
    List<Expression> given = new ArrayList<>();
    for (SimpleName use : Code.uses(report.unit, own.resolveBinding())) {
      ASTNode at = Code.outmost(Code.reference(use)); boolean set = at.getParent() instanceof Assignment a && at == a.getLeftHandSide() || at.getParent() instanceof PostfixExpression || at.getParent() instanceof PrefixExpression && stands((Expression) at.getParent());
      if (!set || !(at.getParent().getParent() instanceof ExpressionStatement s) || !(s.getParent() instanceof Block)) return; given.add((Expression) at.getParent());
    }
    List<?> all = field ? ((FieldDeclaration) whole).fragments() : ((VariableDeclarationStatement) whole).fragments(); Expression value = own.getInitializer(); boolean free = isIdle(value); String title = (field ? "Remove field '" : "Remove local variable '") + own.getName().getIdentifier() + "'";
    if (all.size() > 1) { int at = all.indexOf(own); if (free) p.fix(title, at == 0 ? own.getStartPosition() : Code.end((ASTNode) all.get(at - 1)), at == 0 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(own), ""); }
    else if (free) p.fix(title, whole, ""); else if (!field && stands(value)) p.fix(title, whole, report.text(Code.bare(value)) + ";");
    if (p.title != null) for (Expression one : given) { if (!(one instanceof Assignment a) || isIdle(a.getRightHandSide())) p.fix(title, one.getParent(), ""); else if (stands(a.getRightHandSide())) p.fix(title, a.getParent(), report.text(Code.bare(a.getRightHandSide())) + ";"); else { p.title = null; p.edits.clear(); return; } }
  }
  /** Whether an expression can be a statement. */
  private static boolean stands(Expression e) { Expression own = Code.bare(e); return own instanceof MethodInvocation || own instanceof SuperMethodInvocation || own instanceof ClassInstanceCreation || own instanceof Assignment || own instanceof PostfixExpression || own instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); }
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
      // The statement around it, which a comment can keep quiet, and an annotation when it declares a variable.
      Statement in = (Statement) Code.around(NodeFinder.perform(report.unit, p.start, Math.max(0, Math.min(p.end, report.unit.getLength()) - p.start)), Statement.class); if (in != null && !(in instanceof Block)) out.println("statement\t" + in.getStartPosition() + "\t" + (in instanceof VariableDeclarationStatement ? 1 : 0));
      if (Code.around(NodeFinder.perform(report.unit, p.start, Math.max(0, Math.min(p.end, report.unit.getLength()) - p.start)), SingleVariableDeclaration.class) instanceof SingleVariableDeclaration v && v.getParent() instanceof MethodDeclaration) out.println("parameter\t" + v.getStartPosition());
      if (p.offered) out.println("offered");
      for (Report.Problem way = p; way != null; way = way.next) if (way.title != null) { out.println("fix\t" + plain(way.title)); for (Report.Edit edit : way.edits) out.println("edit\t" + edit.start() + "\t" + edit.end() + "\t" + plain(edit.text())); }
    }
  }
  private int owner(Owners known, Report.Problem p) { return owner(known, NodeFinder.perform(known.unit, p.start, Math.max(0, Math.min(p.end, known.unit.getLength()) - p.start))); }
  private int owner(Owners known, ASTNode node) {
    for (; node != null; node = node.getParent()) {
      ASTNode item = node instanceof VariableDeclarationFragment f && f.getParent() instanceof FieldDeclaration ? f : node instanceof FieldDeclaration d ? (ASTNode) d.fragments().get(0) : node instanceof AbstractTypeDeclaration || node instanceof MethodDeclaration || node instanceof AnonymousClassDeclaration || node instanceof EnumConstantDeclaration || node instanceof Initializer ? node : null; if (item == null) continue;
      Integer number = known.known.get(item); if (number != null) return number; int up = owner(known, item instanceof VariableDeclarationFragment ? item.getParent().getParent() : item.getParent()), own = ++owners; known.known.put(item, own); ASTNode name = item; String kind, label; int modifiers = 0;
      if (item instanceof AbstractTypeDeclaration t) { name = t.getName(); label = t.getName().getIdentifier(); modifiers = t.getModifiers(); kind = t instanceof EnumDeclaration ? "enum" : t instanceof RecordDeclaration ? "record" : t instanceof AnnotationTypeDeclaration ? "annotation" : ((TypeDeclaration) t).isInterface() ? "interface" : "class"; }
      else if (item instanceof MethodDeclaration m) { name = m.getName(); modifiers = m.getModifiers(); kind = m.isConstructor() ? "constructor" : "method"; StringBuilder all = new StringBuilder(); for (Object p : m.isCompactConstructor() && m.getParent() instanceof RecordDeclaration own_ ? own_.recordComponents() : m.parameters()) all.append(all.isEmpty() ? "" : ", ").append(((SingleVariableDeclaration) p).getType().toString().replaceAll("<.*>|@\\S+\\s|\\w+\\.", "")).append(((SingleVariableDeclaration) p).isVarargs() ? "..." : ""); label = m.getName() + "(" + all + ")"; }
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
