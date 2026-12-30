import java.io.IOException;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassModel;
import java.lang.classfile.FieldModel;
import java.lang.classfile.MethodModel;
import java.lang.classfile.attribute.ModuleExportInfo;
import java.lang.reflect.AccessFlag;
import java.net.URI;
import java.nio.file.DirectoryStream;
import java.nio.file.FileSystem;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.jar.JarFile;
import java.util.stream.Stream;
import org.eclipse.jdt.core.dom.*;

/**
 * The static methods and fields that an unknown name could be imported from: those of the sources that a file can use, of its libraries and of its JDK
 * (docs/desktop-05580-auto-import.md). What a library has is read once and kept while the inspector runs.
 */
final class StaticMembers {
  /** The classes of a library by the names of their static members. */
  private static final class Held { long changed, size, read = System.currentTimeMillis(); final Map<String, Set<String>> methods = new HashMap<>(), fields = new HashMap<>(); }
  private static final Map<String, Held> KNOWN = new LinkedHashMap<>(64, 0.75f, true) { @Override protected boolean removeEldestEntry(Map.Entry<String, Held> item) { return size() > 600; } };
  private static final int MOST_OWNERS = 120, MOST_FILES = 60; private static final long PATIENCE = 12_000, FRESH = 30_000, MOST_SIZE = 1L << 20;
  /** Packages that no code outside of the JDK imports. */
  private static boolean isInner(String name) { return name.startsWith("sun.") || name.startsWith("com.sun.") || name.startsWith("jdk."); }

  /** The names in the sources. They are looked through apart from those of the inspections, which ask for other folders. */
  private static final Words WORDS = new Words(new PrintWriter(OutputStream.nullOutputStream()));

  /**
   * The name at a place: a method that is called or a value. Lines of "method" or "constant" and the class that has it, those of the sources first. Where some of the methods take the
   * arguments of the call, only these.
   */
  static List<String> at(CompilationUnit unit, int place, String system, List<String> classpath, List<String> sources, Supplier<ASTParser> parsers) {
    if (!(NodeFinder.perform(unit, place, 1) instanceof SimpleName name)) return List.of(); ASTNode up = name.getParent(); boolean isMethod = up instanceof MethodInvocation call && call.getName() == name;
    if (isMethod ? ((MethodInvocation) up).getExpression() != null : name.getLocationInParent() == QualifiedName.NAME_PROPERTY || name.getLocationInParent() == QualifiedName.QUALIFIER_PROPERTY || name.getLocationInParent() == FieldAccess.NAME_PROPERTY || name.getLocationInParent() == MethodInvocation.EXPRESSION_PROPERTY) return List.of();
    String word = name.getIdentifier(); Set<String> own = new LinkedHashSet<>(), others = new TreeSet<>(); fromSources(word, isMethod, sources, parsers, own);
    for (String item : libraries(system, classpath)) { Held held = held(item); if (held != null) others.addAll((isMethod ? held.methods : held.fields).getOrDefault(word, Set.of())); }
    Lookup lookup = new Lookup(unit); List<String> fitting = new ArrayList<>(), rest = new ArrayList<>(); Set<String> seen = new LinkedHashSet<>(own); seen.addAll(others); String in = unit.getPackage() == null ? "" : unit.getPackage().getName().getFullyQualifiedName(); int left = MOST_OWNERS;
    for (String owner : seen) {
      // Nothing can be imported from a class without a package.
      if (owner.indexOf('.') < 0 || left-- == 0) continue; ITypeBinding type = lookup.anyType(owner); if (type == null || !isSeen(type, in) || isOwn(type, unit)) continue;
      if (!isMethod) { for (IVariableBinding one : type.getDeclaredFields()) if (one.getName().equals(word) && isSeen(one, type, in)) { rest.add("constant\t" + owner); break; } continue; }
      boolean isThere = false, isFitting = false; for (IMethodBinding one : type.getDeclaredMethods()) if (one.getName().equals(word) && isSeen(one, type, in)) { isThere = true; isFitting |= takes(one, ((MethodInvocation) up).arguments()); }
      if (isThere) (isFitting ? fitting : rest).add("method\t" + owner);
    }
    return fitting.isEmpty() ? rest : fitting;
  }

  private static boolean isSeen(int modifiers, ITypeBinding type, String in) { return Modifier.isPublic(modifiers) || !Modifier.isPrivate(modifiers) && type.getPackage() != null && type.getPackage().getName().equals(in); }
  private static boolean isSeen(ITypeBinding type, String in) { for (ITypeBinding one = type; one != null; one = one.getDeclaringClass()) if (!isSeen(one.getModifiers() | (one.getDeclaringClass() != null && one.getDeclaringClass().isInterface() ? Modifier.PUBLIC : 0), one, in)) return false; return true; }
  private static boolean isSeen(IBinding member, ITypeBinding type, String in) { return Modifier.isStatic(member.getModifiers()) && isSeen(member.getModifiers(), type, in); }
  private static boolean isOwn(ITypeBinding type, CompilationUnit unit) { while (type.getDeclaringClass() != null) type = type.getDeclaringClass(); return unit.findDeclaringNode(type.getKey()) != null; }

  /** Whether a method can be called with some values. A value that nobody understands fits everywhere. */
  private static boolean takes(IMethodBinding method, List<?> values) {
    ITypeBinding[] taken = method.getParameterTypes(); int count = values.size(); boolean isMany = method.isVarargs(); if (isMany ? count < taken.length - 1 : count != taken.length) return false;
    for (int i = 0; i < count; i++) {
      Expression value = (Expression) values.get(i); boolean isLast = isMany && i >= taken.length - 1; ITypeBinding wanted = isLast ? taken[taken.length - 1] : taken[i];
      // The last ones stand by themselves, or are one array.
      if (isLast ? !fits(value, wanted.getComponentType()) && !(count == taken.length && fits(value, wanted)) : !fits(value, wanted)) return false;
    }
    return true;
  }
  private static boolean fits(Expression value, ITypeBinding wanted) {
    if (value instanceof LambdaExpression || value instanceof MethodReference) return wanted.isTypeVariable() || wanted.isInterface(); ITypeBinding type = value.resolveTypeBinding();
    if (type == null || type.isRecovered() || wanted.isTypeVariable() || wanted.isRecovered()) return true; if (type.isNullType()) return !wanted.isPrimitive(); if (type.isPrimitive() && type.getName().equals("void")) return false;
    return type.isAssignmentCompatible(wanted) || type.getErasure().isAssignmentCompatible(wanted.getErasure()) || wanted.isArray() && wanted.getElementType().isTypeVariable() && type.isArray();
  }

  // ----- the sources

  private static void fromSources(String word, boolean isMethod, List<String> folders, Supplier<ASTParser> parsers, Set<String> found) {
    List<Path> all = folders.stream().map(Path::of).filter(Files::isDirectory).toList(); if (all.isEmpty()) return;
    for (long end = System.currentTimeMillis() + PATIENCE; !WORDS.look(all, List.of()); ) { if (System.currentTimeMillis() > end) return; try { Thread.sleep(60); } catch (InterruptedException e) { return; } }
    int left = MOST_FILES; for (Path file : WORDS.sources(word)) {
      if (WORDS.size(file) > MOST_SIZE || left-- == 0) continue; String text; try { text = Files.readString(file); } catch (IOException | RuntimeException e) { continue; }
      if (!text.contains("static") && !text.contains("interface") && !text.contains("enum")) continue;
      // A parser forgets its settings with each file.
      ASTParser parser = parsers.get(); parser.setSource(text.toCharArray()); parser.setResolveBindings(false); CompilationUnit unit = (CompilationUnit) parser.createAST(null); String in = unit.getPackage() == null ? "" : unit.getPackage().getName().getFullyQualifiedName() + "."; for (Object type : unit.types()) read((AbstractTypeDeclaration) type, in, word, isMethod, found);
    }
  }
  private static void read(AbstractTypeDeclaration type, String in, String word, boolean isMethod, Set<String> found) {
    String name = in + type.getName().getIdentifier(); boolean isInterface = type instanceof TypeDeclaration t && t.isInterface() || type instanceof AnnotationTypeDeclaration;
    if (!isMethod && type instanceof EnumDeclaration e) for (Object one : e.enumConstants()) if (((EnumConstantDeclaration) one).getName().getIdentifier().equals(word)) found.add(name);
    for (Object item : type.bodyDeclarations()) {
      if (item instanceof AbstractTypeDeclaration inner) { read(inner, name + ".", word, isMethod, found); continue; }
      boolean isStatic = Modifier.isStatic(((BodyDeclaration) item).getModifiers()); if (isMethod && item instanceof MethodDeclaration m && isStatic && m.getName().getIdentifier().equals(word)) found.add(name);
      if (!isMethod && item instanceof FieldDeclaration f && (isStatic || isInterface)) for (Object one : f.fragments()) if (((VariableDeclarationFragment) one).getName().getIdentifier().equals(word)) found.add(name);
    }
  }

  // ----- the libraries and the JDK

  private static List<String> libraries(String system, List<String> classpath) {
    List<String> all = new ArrayList<>(); Path home = Path.of(system == null ? System.getProperty("java.home") : system); if (Files.exists(home.resolve("lib/jrt-fs.jar"))) all.add("jrt:" + home); else for (String old : List.of("jre/lib/rt.jar", "lib/rt.jar")) if (Files.exists(home.resolve(old))) { all.add(home.resolve(old).toString()); break; }
    all.addAll(classpath); return all;
  }
  private static Held held(String place) {
    boolean isSystem = place.startsWith("jrt:"); Path file = Path.of(isSystem ? place.substring(4) : place); long changed, size;
    try { Path mark = isSystem ? file.resolve("release") : file; changed = Files.getLastModifiedTime(mark).toMillis(); size = Files.size(mark); } catch (IOException e) { return null; }
    boolean isFolder = !isSystem && Files.isDirectory(file); Held known = KNOWN.get(place); if (known != null && (isFolder ? System.currentTimeMillis() - known.read < FRESH : known.changed == changed && known.size == size)) return known;
    Held held = new Held(); held.changed = changed; held.size = size; try { if (isSystem) system(file, held); else if (isFolder) folder(file, held); else if (place.endsWith(".jar")) library(file, held); } catch (IOException | RuntimeException e) { /* What was read until then is known. */ }
    KNOWN.put(place, held); return held;
  }
  private static void system(Path home, Held held) throws IOException {
    boolean isRunning = home.toRealPath().equals(Path.of(System.getProperty("java.home")).toRealPath()); FileSystem system = isRunning ? FileSystems.getFileSystem(URI.create("jrt:/")) : FileSystems.newFileSystem(URI.create("jrt:/"), Map.of("java.home", home.toString()));
    try (DirectoryStream<Path> modules = Files.newDirectoryStream(system.getPath("/modules"))) {
      for (Path module : modules) {
        Path about = module.resolve("module-info.class"); if (module.getFileName().toString().startsWith("jdk.internal") || !Files.exists(about)) continue; var exports = ClassFile.of().parse(Files.readAllBytes(about)).findAttribute(java.lang.classfile.Attributes.module()); if (exports.isEmpty()) continue;
        for (ModuleExportInfo one : exports.get().exports()) {
          String name = one.exportedPackage().name().stringValue(); if (!one.exportsTo().isEmpty() || isInner(name.replace('/', '.') + ".")) continue;
          try (DirectoryStream<Path> classes = Files.newDirectoryStream(module.resolve(name), "*.class")) { for (Path item : classes) read(Files.readAllBytes(item), held); }
        }
      }
    } finally { if (!isRunning) system.close(); }
  }
  private static void library(Path file, Held held) throws IOException {
    try (JarFile jar = new JarFile(file.toFile(), false)) { for (var items = jar.entries(); items.hasMoreElements(); ) { var item = items.nextElement(); String name = item.getName(); if (!name.endsWith(".class") || name.startsWith("META-INF/") || name.endsWith("-info.class") || isInner(name.replace('/', '.'))) continue; try (var in = jar.getInputStream(item)) { read(in.readAllBytes(), held); } } }
  }
  private static void folder(Path file, Held held) throws IOException { try (Stream<Path> all = Files.walk(file)) { for (Path item : (Iterable<Path>) all.filter(one -> one.toString().endsWith(".class") && !one.toString().endsWith("-info.class"))::iterator) read(Files.readAllBytes(item), held); } }

  private static void read(byte[] content, Held held) {
    ClassModel type; String name; try { type = ClassFile.of().parse(content); name = type.thisClass().asInternalName().replace('/', '.'); if (!type.flags().has(AccessFlag.PUBLIC) || name.matches(".*\\$\\d.*")) return;
      name = name.replace('$', '.').intern(); for (MethodModel one : type.methods()) if (one.flags().has(AccessFlag.STATIC) && one.flags().has(AccessFlag.PUBLIC) && !one.flags().has(AccessFlag.SYNTHETIC)) held.methods.computeIfAbsent(one.methodName().stringValue(), key -> new TreeSet<>()).add(name);
      for (FieldModel one : type.fields()) if (one.flags().has(AccessFlag.STATIC) && one.flags().has(AccessFlag.PUBLIC) && !one.flags().has(AccessFlag.SYNTHETIC)) held.fields.computeIfAbsent(one.fieldName().stringValue(), key -> new TreeSet<>()).add(name);
    } catch (RuntimeException e) { /* A class that can't be read has nothing to offer. */ }
  }
}
