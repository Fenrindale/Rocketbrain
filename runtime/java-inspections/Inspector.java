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
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;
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
  private static final class Module { String system; int level = 17; boolean isPreview; final List<String> sources = new ArrayList<>(), classpath = new ArrayList<>(); final List<Source> files = new ArrayList<>(); final List<Path> roots = new ArrayList<>(); }
  private static final class Owners { final Report report; final CompilationUnit unit; final Map<ASTNode, Integer> known = new HashMap<>(); Owners(Report report) { this.report = report; unit = report.unit; } }

  private final List<Module> modules = new ArrayList<>(); private final Set<String> on = new HashSet<>(), mentioned = new HashSet<>(); private final List<Path> texts = new ArrayList<>(); private final Map<String, String> options = new HashMap<>(), importStyle = new HashMap<>(), names = new HashMap<>();
  private final Map<Integer, List<Report.Problem>> found = new HashMap<>(); private final Map<Integer, Source> sources = new HashMap<>(); private final Usage usage = new Usage(); private PrintWriter out; private final Map<Integer, List<Report.Problem>> waiting = new HashMap<>(); private int owners, done, total, place; private boolean isType, isImport, isChain, isStatic; private String answer;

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
        case "imports": importStyle.put(part[1], spoken(part[2])); break;
        case "name": names.put(part[1], part[2]); break;
        case "text": texts.add(Path.of(part[1])); break;
        case "module": modules.add(now = new Module()); break;
        case "level": now.level = Integer.parseInt(part[1]); break;
        case "preview": now.isPreview = true; break;
        case "system": now.system = part[1]; break;
        case "sources": now.sources.add(part[1]); break;
        case "classpath": now.classpath.add(part[1]); break;
        case "root": now.roots.add(Path.of(part[1])); break;
        case "offer": place = Integer.parseInt(part[2]); isType = part.length > 3 && part[3].equals("types"); isImport = part.length > 3 && part[3].equals("imports"); isChain = part.length > 3 && part[3].equals("chains"); isStatic = part.length > 3 && part[3].equals("statics"); break;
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
        Map<Integer, List<Consumer<Report>>> shared = new HashMap<>(); usage.report(on, levels, mentioned, false, (id, file, start, end, message, more, offered) -> shared.computeIfAbsent(file, number -> new ArrayList<>()).add(report -> add(report, id, start, end, message, more, offered)));
        waiting.forEach((number, held) -> { for (Report.Problem p : held) if (!usage.isRefuted(p)) shared.computeIfAbsent(number, key -> new ArrayList<>()).add(report -> report.found.add(p)); });
        for (Module m : modules) { List<Source> again = m.files.stream().filter(s -> shared.containsKey(s.number)).toList(); members(m, again, shared); }
      }
      out.println("end");
    }
  }
  // Only the whole project shows these, and the original leaves them to Inspect Code….
  private static final Set<String> LATER = Set.of("CanBeFinal", "SameReturnValue", "EmptyMethod"); private static final int MOST_NAMING = 9, MOST_READ = 40; private static final long MOST_SIZE = 512 << 10;
  private static final Map<String, Usage> KNOWN = new LinkedHashMap<>(16, 0.75f, true) { @Override protected boolean removeEldestEntry(Map.Entry<String, Usage> item) { return size() > 12; } };
  private static void live() throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)); PrintWriter out = new PrintWriter(new OutputStreamWriter(new FileOutputStream(FileDescriptor.out), StandardCharsets.UTF_8)); System.setOut(new PrintStream(OutputStream.nullOutputStream())); Words words = new Words(out); List<String> lines = new ArrayList<>();
    // A chain of some thousand calls needs a deep stack.
    java.util.function.Function<String, ExecutorService> thread = name -> Executors.newSingleThreadExecutor(work -> { Thread own = new Thread(null, work, name, 64L << 20); own.setDaemon(true); return own; }); ExecutorService turns = thread.apply("inspections"), questions = thread.apply("questions"), members = thread.apply("members");
    for (String line = in.readLine(); line != null; line = in.readLine()) {
      if (!line.equals("go")) { lines.add(line); continue; }
      List<String> asked = lines; lines = new ArrayList<>(); if (asked.stream().anyMatch(item -> item.startsWith("offer\t"))) { (asked.stream().anyMatch(item -> item.startsWith("offer\t") && item.endsWith("\tstatics")) ? members : questions).submit(() -> offers(asked, out)); continue; }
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
      Inspector one = new Inspector(); one.read(asked); Module m = one.modules.stream().filter(item -> !item.files.isEmpty()).findFirst().orElseThrow(); Source s = m.files.get(0); CompilationUnit unit; boolean isWhole = true;
      // The compiler tells only so many problems of a file, and each import that leads nowhere is one.
      if (one.isImport) one.options.put(JavaCore.COMPILER_PB_MAX_PER_UNIT, "100000");
      // The libraries take a while the first time, so these questions have a thread of their own, and the file is read for them alone.
      if (one.isStatic) { for (String line : StaticMembers.at(one.unit(m, s, read(s)), one.place, m.system, m.classpath, m.sources, () -> one.parser(m, false))) answer.append(line).append('\n'); out.print(answer.append("offered\n")); out.flush(); return; }
      try { unit = one.unit(m, s); } catch (RuntimeException | StackOverflowError e) { if (!one.isImport) throw e; isWhole = false; unit = one.unit(m, s, ImportFacts.withoutCode(one.tree(m, s), read(s))); }
      Report report = new Report(unit, read(s), s.level, Set.of()); report.importStyle = one.importStyle;
      if (one.isType) for (Types.Shown item : Types.at(unit, read(s), one.place)) answer.append("type\t").append(item.start()).append('\t').append(item.end()).append('\t').append(plain(item.type())).append('\n');
      else if (one.isChain) for (List<String> row : Chains.at(unit, one.place)) answer.append(row.stream().map(Inspector::plain).collect(java.util.stream.Collectors.joining("\t"))).append('\n');
      else if (one.isImport) { for (String line : isWhole ? ImportFacts.of(report) : ImportFacts.of(report, true)) answer.append(line).append('\n'); answer.append("whole\n"); }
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
    CompilationUnit unit = unit(m, s, text); known = new Known(s.path.toString(), text, unit); return unit;
  }
  /** The tree alone, without what the names mean. */
  private CompilationUnit tree(Module m, Source s) { ASTParser parser = parser(m, false); parser.setSource(read(s).toCharArray()); parser.setUnitName(s.path.toString().replace('\\', '/')); return (CompilationUnit) parser.createAST(null); }
  private CompilationUnit unit(Module m, Source s, String text) { ASTParser parser = parser(m, true); parser.setSource(text.toCharArray()); parser.setUnitName(s.path.toString().replace('\\', '/')); return complete((CompilationUnit) parser.createAST(null)); }
  /** The library leaves the type arguments of "x instanceof List<?>" out of a lambda, a condition or an assignment that ends with it: each gets all that belongs to it. */
  private static CompilationUnit complete(CompilationUnit unit) {
    unit.accept(new ASTVisitor() { @Override public void postVisit(ASTNode n) { ASTNode up = n.getParent(); if (n instanceof Expression && (up instanceof Expression || up instanceof VariableDeclaration) && Code.end(n) > Code.end(up)) up.setSourceRange(up.getStartPosition(), Code.end(n) - up.getStartPosition()); } }); return unit;
  }
  /** The problems a file shows by itself, then those that depend on who uses its members. */
  private void single(Words words) throws Exception {
    // In an open file the Java engine has an error of its own for a wrong package.
    on.remove("WrongPackageStatement"); Module m = modules.stream().filter(item -> !item.files.isEmpty()).findFirst().orElseThrow(); Source s = m.files.get(0); String text = read(s); known = null; CompilationUnit unit = unit(m, s);
    if (!inspect(m, s, unit, text)) { out.println("broken"); return; }
    out.println("part"); out.flush(); on.removeAll(LATER); if (on.stream().noneMatch(Usage.IDS::contains)) return;
    if (!words.look(modules.stream().flatMap(item -> item.roots.stream()).distinct().toList(), texts)) { out.println("later"); return; }
    usage.read(unit, s.number, true, new Report(unit, text, s.level, on)::isMade);
    // A member of everybody whose name, or that of its property, stands in many files is taken as used, as in the original: reading them all would take too long here.
    Map<String, List<Path>> named = new HashMap<>(); Function<String, List<Path>> naming = name -> named.computeIfAbsent(name, word -> words.sources(word).stream().filter(file -> !file.equals(s.path)).toList()); Predicate<List<Path>> isVast = files -> files.size() > MOST_NAMING || files.stream().mapToLong(words::size).sum() >= MOST_SIZE;
    Map<Usage.Member, List<Path>> wanted = new HashMap<>(); String in = home(s.path); for (Usage.Member item : usage.members.values()) if (item.wanted && !usage.isInside(item)) {
      if (item.kind.equals("constant") && isVast.test(naming.apply("values"))) { item.vast = true; continue; } List<Path> files = naming.apply(item.name); if (usage.isNear(item)) { List<Path> near = files.stream().filter(file -> home(file).equals(in)).toList(); item.crowded = isVast.test(Modifier.isPublic(item.modifiers) || Modifier.isProtected(item.modifiers) ? files : near); wanted.put(item, near); continue; }
      String also = Usage.property(item); if (isVast.test(files) || also != null && isVast.test(naming.apply(also))) item.vast = true; else wanted.put(item, files);
    }
    // What a method repeats, who extends a class and who overrides a method can be told however many files hold the name: the classes above and below are known.
    Set<Path> rest = new LinkedHashSet<>(); Map<String, Set<Path>> below = new HashMap<>(); Function<String, Set<Path>> lower = name -> below.computeIfAbsent(name, word -> { Set<Path> files = words.below(word); files.remove(s.path); return files; });
    for (Usage.Member item : usage.members.values()) if (item.wanted) {
      if (item.upper != null && on.contains("RedundantMethodOverride")) add(rest, sources(item.upper), MOST_READ / 4);
      if (item.record != null && on.contains("ClassCanBeRecord") && !add(rest, lower.apply(item.name), MOST_READ / 2)) item.record = null;
    }
    List<Report.Problem> later = new ArrayList<>(waiting.getOrDefault(s.number, List.of())); if (!later.isEmpty() || on.contains("MissingOverrideAnnotation.warnInSuper")) {
      Set<String> unsure = new HashSet<>(); for (Usage.Member item : usage.members.values()) if (item.wanted && usage.isOverridable(item)) {
        List<Path> files = new ArrayList<>(naming.apply(item.name)); String type = usage.members.get(item.parent).name; if (usage.isNear(item)) files.removeIf(file -> !home(file).equals(in)); if (!files.isEmpty()) files.retainAll(lower.apply(type));
        if (!add(rest, files, MOST_READ / 2)) unsure.add(item.key);
      }
      later.removeIf(p -> unsure.contains(p.unless));
    }
    for (Map.Entry<Usage.Member, List<Path>> item : wanted.entrySet().stream().sorted(Comparator.comparing((Map.Entry<Usage.Member, List<Path>> entry) -> entry.getValue().size()).thenComparing(entry -> entry.getKey().name)).toList()) if (!add(rest, item.getValue(), MOST_READ)) item.getKey().vast = true;
    StringBuilder id = new StringBuilder(s.path + " " + words.changed(s.path)); rest.stream().sorted().forEach(file -> id.append('\n').append(file).append(' ').append(words.changed(file))); Usage others = KNOWN.get(id.toString());
    if (others == null) {
      Inspector reader = new Inspector(); reader.options.putAll(options); int number = s.number; for (Module item : modules) { List<Source> own = new ArrayList<>(); for (Path file : rest) if (item.roots.stream().anyMatch(file::startsWith) && reader.sources.values().stream().noneMatch(known -> known.path.equals(file))) { Source other = new Source(); other.number = ++number; other.path = file; other.level = item.level; own.add(other); reader.sources.put(number, other); } reader.parse(item, own, false, true); }
      KNOWN.put(id.toString(), others = reader.usage);
    }
    usage.add(others); for (Usage.Member item : usage.members.values()) if (item.type != null && item.wanted && words.isTold(item.type)) mentioned.add(item.type);
    int[] levels = new int[s.number + 1]; levels[s.number] = s.level; Report report = new Report(unit, text, s.level, on); usage.report(on, levels, mentioned, true, (what, file, start, end, message, more, offered) -> add(report, what, start, end, message, more, offered)); for (Report.Problem p : later) if (!usage.isRefuted(p)) report.found.add(p); write(s, report);
  }

  /** The text as the compiler reads it: without the mark at the beginning, and with a sign for bytes that are no text. */
  private static String read(Source s) { if (s.text != null) return s.text; try { String text = new String(Files.readAllBytes(s.path), StandardCharsets.UTF_8); return text.startsWith("\ufeff") ? text.substring(1) : text; } catch (Exception e) { return ""; } }
  private static boolean mentions(String text, Set<String> names) {
    for (int at = 0; at < text.length(); at++) if (Character.isJavaIdentifierStart(text.charAt(at))) { int from = at; while (at < text.length() && Character.isJavaIdentifierPart(text.charAt(at))) at++; if (names.contains(text.substring(from, at))) return true; }
    return false;
  }

  private ASTParser parser(Module m, boolean bindings) {
    ASTParser parser = ASTParser.newParser(AST.getJLSLatest()); Map<String, String> own = new HashMap<>(JavaCore.getDefaultOptions()); JavaCore.setComplianceOptions(m.level <= 8 ? "1." + m.level : String.valueOf(m.level), own); own.put(JavaCore.COMPILER_DOC_COMMENT_SUPPORT, JavaCore.ENABLED); own.putAll(options); if (m.isPreview) own.put(JavaCore.COMPILER_PB_ENABLE_PREVIEW_FEATURES, JavaCore.ENABLED); parser.setCompilerOptions(own); parser.setStatementsRecovery(true); if (!bindings) return parser;
    parser.setResolveBindings(true); parser.setBindingsRecovery(true); List<String> path = new ArrayList<>(); Path jdk = m.system == null ? null : Path.of(m.system); boolean running = jdk == null;
    if (jdk != null) { if (Files.exists(jdk.resolve("lib/jrt-fs.jar"))) path.add(jdk.resolve("lib/jrt-fs.jar").toString()); else if (Files.exists(jdk.resolve("jre/lib/rt.jar"))) path.add(jdk.resolve("jre/lib/rt.jar").toString()); else if (Files.exists(jdk.resolve("lib/rt.jar"))) path.add(jdk.resolve("lib/rt.jar").toString()); else running = true; }
    path.addAll(m.classpath.stream().filter(item -> Files.exists(Path.of(item))).toList()); String[] from = m.sources.stream().filter(item -> Files.isDirectory(Path.of(item))).toArray(String[]::new), encodings = new String[from.length]; java.util.Arrays.fill(encodings, "UTF-8"); parser.setEnvironment(path.toArray(String[]::new), from, encodings, running); return parser;
  }
  // The compiler keeps everything it learned until its last file is done, so a large project is read in parts.
  private static final int MOST_AT_ONCE = 400; private static final long MOST_TEXT = 6L << 20;
  private void parse(Module m, List<Source> files, boolean wanted, boolean all) throws Exception {
    List<Source> part = new ArrayList<>(); long size = 0; for (Source s : files) { long own = s.text != null ? s.text.length() : Files.exists(s.path) ? Files.size(s.path) : 0; if (part.size() == MOST_AT_ONCE || !part.isEmpty() && size + own > MOST_TEXT) { part(m, part, wanted, all); part = new ArrayList<>(); size = 0; } part.add(s); size += own; } part(m, part, wanted, all);
  }
  private void part(Module m, List<Source> files, boolean wanted, boolean all) throws Exception {
    if (files.isEmpty()) return; Map<String, Source> open = new LinkedHashMap<>(); for (Source s : files) open.put(s.path.toString(), s); String[] encodings = new String[open.size()]; java.util.Arrays.fill(encodings, "UTF-8");
    try {
      parser(m, true).createASTs(open.keySet().toArray(String[]::new), encodings, new String[0], new FileASTRequestor() {
        @Override public void acceptAST(String path, CompilationUnit found) {
          Source s = open.remove(path); if (s == null) return; String text = read(s);
          // Somebody saved the file in the meantime.
          Checks.attempt(path, () -> { CompilationUnit unit = found.getLength() == text.length() ? complete(found) : unit(m, s, text); if (wanted) inspect(m, s, unit, text); if (all) usage.read(unit, s.number, wanted, new Report(unit, text, s.level, on)::isMade); }); ready();
        }
      }, null);
    } catch (RuntimeException | StackOverflowError e) {
      // One file can make the compiler give up. The others are still worth a look.
      List<Source> rest = List.copyOf(open.values()); if (files.size() == 1) { System.err.println(files.get(0).path + ": " + e); if (System.getProperty("rocketbrain.trace") != null) e.printStackTrace(); if (!rest.isEmpty()) ready(); return; }
      int half = (rest.size() + 1) / 2; part(m, rest.subList(0, half), wanted, all); part(m, rest.subList(half, rest.size()), wanted, all);
    }
  }
  private void ready() { System.out.println("at " + ++done + " " + total); System.out.flush(); }

  private boolean inspect(Module m, Source s, CompilationUnit unit, String text) {
    Report report = new Report(unit, text, s.level, on); report.importStyle = importStyle; report.path = s.path; report.expected = expected(m, s.path); report.isKey = name -> LanguageKeys.holds(name, m.system, m.classpath, texts); boolean broken = false;
    for (IProblem p : unit.getProblems()) {
      boolean syntax = p.isError() && p instanceof CategorizedProblem c && c.getCategoryID() == CategorizedProblem.CAT_SYNTAX; broken |= syntax && !isSpare(unit, text, p); String own = names.get(String.valueOf(p.getID())); if (own != null && !on.contains(own)) continue; Report.Problem problem = new Report.Problem(report, own != null ? own : "java:" + p.getID(), Math.max(0, p.getSourceStart()), Math.max(p.getSourceStart(), p.getSourceEnd()) + 1, p.getMessage()); problem.error = p.isError(); problem.syntax = syntax; if (compiled(report, problem, p.getID())) report.found.add(problem);
    }
    // A file with syntax errors has a tree with holes: what isn't there would look like a problem.
    if (!broken) { StatementChecks statements = new StatementChecks(report); DeclarationChecks declarations = new DeclarationChecks(report, statements); for (ASTVisitor check : Checks.of(report, statements, declarations)) Checks.attempt(s.path + ": " + check.getClass().getName(), () -> unit.accept(check)); Checks.attempt(s.path + ": comments", declarations::comments); }
    List<Report.Problem> later = report.found.stream().filter(p -> p.unless != null).toList(); if (!later.isEmpty()) { report.found.removeIf(p -> p.unless != null); later.forEach(Report.Problem::loosen); waiting.put(s.number, later); }
    write(s, report); return !broken;
  }
  /** A semicolon too many behind the package or an import: nothing is missing in the tree. */
  private static boolean isSpare(CompilationUnit unit, String text, IProblem p) { int at = p.getSourceStart(); return at >= 0 && at == p.getSourceEnd() && at < text.length() && text.charAt(at) == ';' && !unit.types().isEmpty() && at < ((ASTNode) unit.types().get(0)).getStartPosition(); }
  /** Adds files that are read, unless that would make too many. */
  private static boolean add(Set<Path> rest, java.util.Collection<Path> more, int most) { long fresh = more.stream().filter(file -> !rest.contains(file)).count(); if (fresh > 0 && rest.size() + fresh > most) return false; rest.addAll(more); return true; }
  /** The file that declares a class by its place in the source folders. */
  private List<Path> sources(String type) { return modules.stream().flatMap(m -> m.roots.stream()).map(root -> root.resolve(type.replace('.', '/') + ".java")).filter(Files::exists).limit(1).toList(); }
  /** The package of a file in one of the source folders, or else its folder. */
  private String home(Path file) { for (Module m : modules) { String found = expected(m, file); if (found != null) return found; } return String.valueOf(file.getParent()); }
  /** The package that the folder of a file stands for, null outside of all source folders. */
  private static String expected(Module m, Path file) {
    Path in = null; for (String item : m.sources) { Path root = Path.of(item); if (file.startsWith(root) && (in == null || root.getNameCount() > in.getNameCount())) in = root; } if (in == null || file.getParent() == null) return null;
    return in.relativize(file.getParent()).toString().replace('\\', '.').replace('/', '.');
  }
  /** What can be done at once about a problem of the compiler; false when it is none here. */
  private static boolean compiled(Report report, Report.Problem p, int id) {
    ASTNode node = NodeFinder.perform(report.unit, p.start, Math.max(0, p.end - p.start)); if (node == null) return true;
    if (id == IProblem.UnusedImport) { ImportDeclaration own = (ImportDeclaration) Code.around(node, ImportDeclaration.class); if (own != null) { int to = Code.end(own); while (to < report.text.length() && report.text.charAt(to) != '\n') to++; p.fix("Delete unused import", own.getStartPosition(), Math.min(report.text.length(), to + 1), ""); } return true; }
    // Without preview features in the project, such a class is an error and no advice.
    if (p.id.equals("PreviewFeature")) return report.unit.getAST().isPreviewEnabled();
    // A class or method that knows no object of the class around it only seems to hide a name. Since Java 11 classes reach each other's private members directly.
    if (p.id.equals("TypeParameterHidesVisibleType")) return node.getParent() instanceof TypeParameter && Code.around(node, BodyDeclaration.class) instanceof BodyDeclaration in && !(in instanceof AbstractTypeDeclaration t ? LanguageScope.isStaticClass(t) : Modifier.isStatic(in.getModifiers())); return report.level < 11 || !p.id.equals("PrivateMemberAccessBetweenOuterAndInnerClass");
  }
  /** Where a declaration begins after its Javadoc. */
  private static int start(Report report, BodyDeclaration d) {
    if (d.getJavadoc() == null) return d.getStartPosition(); String text = report.text; int at = Code.end(d.getJavadoc());
    while (at < text.length()) { if (Character.isWhitespace(text.charAt(at))) at++; else if (text.startsWith("//", at)) { int to = text.indexOf('\n', at); if (to < 0) break; at = to; } else if (text.startsWith("/*", at)) { int to = text.indexOf("*/", at + 2); if (to < 0) break; at = to + 2; } else break; }
    return at;
  }
  /** Problems that only the whole project shows, for the members of one file. */
  private void members(Module m, List<Source> files, Map<Integer, List<Consumer<Report>>> shared) {
    for (Source s : files) {
      String text = read(s); ASTParser parser = parser(m, false); parser.setSource(text.toCharArray()); parser.setUnitName(s.path.getFileName().toString()); Report report = new Report((CompilationUnit) parser.createAST(null), text, s.level, on);
      for (Consumer<Report> item : shared.get(s.number)) Checks.attempt(s.path + ": members", () -> item.accept(report)); write(s, report);
    }
  }
  private static void add(Report report, String id, int start, int end, String message, String more, boolean offered) {
    Report.Problem p = report.add(id, start, end, message); DeclarationFixes.add(report, p, more); if (offered) p.offered();
    if (id.equals("CanBeFinal") && Code.around(NodeFinder.perform(report.unit, start, 1), FieldDeclaration.class) instanceof FieldDeclaration f && f.fragments().size() == 1) p.fix("Make final", f.getType().getStartPosition(), f.getType().getStartPosition(), "final ");
  }

  private void write(Source s, Report report) {
    Owners known = new Owners(report); Set<String> seen = new LinkedHashSet<>(); out.println("in\t" + s.number);
    for (Report.Problem p : report.found) {
      if (!seen.add(p.id + " " + p.start + " " + p.end + (p.offered ? " offered" : "") + (p.more ? " " + p.message : "")) || p.id.isEmpty() || !p.id.startsWith("java:") && report.isQuiet(p.id, p.start, p.end)) continue;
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
      if (item instanceof AbstractTypeDeclaration t) { name = t.getName(); label = t.getName().getIdentifier(); modifiers = t.getModifiers(); kind = t instanceof EnumDeclaration ? "enum" : t instanceof RecordDeclaration ? "record" : t instanceof AnnotationTypeDeclaration ? "annotation" : t instanceof TypeDeclaration c && c.isInterface() ? "interface" : "class"; }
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
