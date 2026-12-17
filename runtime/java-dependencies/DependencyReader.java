import com.sun.source.tree.AnnotationTree;
import com.sun.source.tree.AssignmentTree;
import com.sun.source.tree.ClassTree;
import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.ExpressionTree;
import com.sun.source.tree.IdentifierTree;
import com.sun.source.tree.ImportTree;
import com.sun.source.tree.MemberReferenceTree;
import com.sun.source.tree.MemberSelectTree;
import com.sun.source.tree.MethodInvocationTree;
import com.sun.source.tree.Tree;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.io.Writer;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.Element;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;
import javax.lang.model.util.Elements;
import javax.tools.ForwardingJavaFileManager;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileManager;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.StandardLocation;
import javax.tools.ToolProvider;

/**
 * Reads which files the Java sources of a project use, with the compiler of the JDK. Nothing is compiled, and no annotation processor
 * runs. The only argument is a file of lines with tabs between their parts:
 *
 * result FILE, then for every module: module NAME, system JDK (the one of the project), sources FOLDER (also those of modules it uses),
 * classpath FILE, file NUMBER PATH [COPY]. A copy holds the text of a file that is not saved yet.
 *
 * The result has the lines: target NUMBER KIND ACCESS PLACE PACKAGE NAME ADDRESS, file NUMBER PACKAGE KIND ACCESS, and
 * use FILE TARGET FROM TO import|type|member, where a place is the archive or folder of a library, "jrt" for the JDK, or nothing for a source.
 * The last line is "end".
 */
public final class DependencyReader {
    // More files than this are read in several turns, so that their trees don't all stay in memory.
    private static final int TURN = 800;
    private final Writer out;
    private final Map<String, Integer> targets = new HashMap<>();

    private DependencyReader(Writer out) { this.out = out; }

    public static void main(String[] arguments) throws Exception {
        List<String[]> request = new ArrayList<>();
        for (String line : Files.readAllLines(Path.of(arguments[0]), StandardCharsets.UTF_8)) request.add(line.split("\t", -1));
        try (BufferedWriter out = Files.newBufferedWriter(Path.of(request.get(0)[1]), StandardCharsets.UTF_8)) {
            DependencyReader reader = new DependencyReader(out);
            ModuleFiles module = null;
            for (String[] line : request.subList(1, request.size())) {
                if (line[0].equals("module")) {
                    if (module != null) reader.read(module);
                    module = new ModuleFiles();
                } else if (line[0].equals("sources")) module.sources.add(new File(line[1]));
                else if (line[0].equals("system")) module.system = line[1];
                else if (line[0].equals("classpath")) module.classpath.add(new File(line[1]));
                else if (line[0].equals("file")) module.files.add(new Source(Integer.parseInt(line[1]), Path.of(line[2]), line.length > 3 ? Path.of(line[3]) : null));
            }
            if (module != null) reader.read(module);
            out.write("end\n");
        }
    }

    private static final class ModuleFiles {
        final List<File> sources = new ArrayList<>();
        final List<File> classpath = new ArrayList<>();
        final List<Source> files = new ArrayList<>();
        String system;
    }

    /** The files of a module without its module-info: every library is seen then, also one that no "requires" names. */
    private static final class PlainFiles extends ForwardingJavaFileManager<StandardJavaFileManager> {
        PlainFiles(StandardJavaFileManager manager) { super(manager); }

        @Override
        public JavaFileObject getJavaFileForInput(Location place, String name, JavaFileObject.Kind kind) throws IOException {
            return own(place) && name.equals("module-info") ? null : super.getJavaFileForInput(place, name, kind);
        }

        @Override
        public Iterable<JavaFileObject> list(Location place, String within, Set<JavaFileObject.Kind> kinds, boolean deep) throws IOException {
            Iterable<JavaFileObject> found = super.list(place, within, kinds, deep);
            if (!own(place) || !within.isEmpty()) return found;
            List<JavaFileObject> kept = new ArrayList<>();
            for (JavaFileObject file : found) if (!file.isNameCompatible("module-info", file.getKind())) kept.add(file);
            return kept;
        }

        private static boolean own(Location place) { return place == StandardLocation.SOURCE_PATH || place == StandardLocation.CLASS_PATH; }
    }

    /** A source as VS Code reads it: UTF-8, and without a byte order mark. */
    private static final class Source extends SimpleJavaFileObject {
        final int number;
        final Path file;
        final Path copy;

        Source(int number, Path file, Path copy) {
            super(file.toUri(), Kind.SOURCE);
            this.number = number;
            this.file = file;
            this.copy = copy;
        }

        @Override
        public CharSequence getCharContent(boolean ignoreEncodingErrors) throws IOException {
            String text = new String(Files.readAllBytes(copy == null ? file : copy), StandardCharsets.UTF_8);
            return text.startsWith("﻿") ? text.substring(1) : text;
        }

        @Override
        public boolean isNameCompatible(String simpleName, Kind kind) {
            return kind == Kind.SOURCE && file.getFileName().toString().equals(simpleName + ".java");
        }
    }

    private void read(ModuleFiles module) throws IOException {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        try (StandardJavaFileManager manager = compiler.getStandardFileManager(problem -> { }, null, StandardCharsets.UTF_8)) {
            manager.setLocation(StandardLocation.CLASS_PATH, existing(module.classpath));
            manager.setLocation(StandardLocation.SOURCE_PATH, existing(module.sources));
            manager.setLocation(StandardLocation.ANNOTATION_PROCESSOR_PATH, List.of());
            if (module.system != null) manager.handleOption("--system", List.of(module.system).iterator());
            JavaFileManager seen = new PlainFiles(manager);
            for (int start = 0; start < module.files.size(); start += TURN) {
                turn(compiler, seen, module.files.subList(start, Math.min(module.files.size(), start + TURN)));
            }
        }
    }

    private static List<File> existing(List<File> files) { return files.stream().filter(File::exists).toList(); }

    private void turn(JavaCompiler compiler, JavaFileManager manager, List<Source> files) throws IOException {
        // Mistakes in the sources must not end the reading: what can be understood counts.
        List<String> options = List.of("-proc:none", "-Xlint:none", "-nowarn", "-Xprefer:source", "-XDshould-stop.ifError=FLOW");
        JavacTask task = (JavacTask) compiler.getTask(Writer.nullWriter(), manager, problem -> { }, options, null, files);
        List<CompilationUnitTree> units = new ArrayList<>();
        for (CompilationUnitTree unit : task.parse()) units.add(unit);
        try {
            task.analyze();
        } catch (RuntimeException | Error problem) {
            // The compiler gives up on rare broken sources. What it knew until then is used.
            if (problem instanceof OutOfMemoryError) throw problem;
        }
        Trees trees = Trees.instance(task);
        // The compiler hands out its own wrappers of the files it was given.
        Map<String, Source> given = new HashMap<>();
        for (Source source : files) given.put(source.toUri().toString(), source);
        for (CompilationUnitTree unit : units) {
            Source source = given.get(unit.getSourceFile().toUri().toString());
            if (source != null) new Reader(task.getElements(), trees, unit, source).read();
        }
    }

    private static String kind(ElementKind kind, Set<Modifier> modifiers) {
        return switch (kind) {
            case INTERFACE -> "interface";
            case ENUM -> "enum";
            case RECORD -> "record";
            case ANNOTATION_TYPE -> "annotation";
            default -> modifiers.contains(Modifier.ABSTRACT) ? "abstract" : modifiers.contains(Modifier.FINAL) ? "final" : "class";
        };
    }

    private static String access(Set<Modifier> modifiers) {
        return modifiers.contains(Modifier.PUBLIC) ? "public" : modifiers.contains(Modifier.PROTECTED) ? "protected" : modifiers.contains(Modifier.PRIVATE) ? "private" : "package";
    }

    private final class Reader extends TreePathScanner<Void, Void> {
        private final Elements elements;
        private final Trees trees;
        private final SourcePositions positions;
        private final CompilationUnitTree unit;
        private final Source source;
        private final String text;
        private final String address;
        private final Map<Element, Integer> known = new IdentityHashMap<>();
        private final Set<String> said = new HashSet<>();

        Reader(Elements elements, Trees trees, CompilationUnitTree unit, Source source) throws IOException {
            this.elements = elements;
            this.trees = trees;
            this.positions = trees.getSourcePositions();
            this.unit = unit;
            this.source = source;
            this.text = source.getCharContent(true).toString();
            this.address = source.toUri().toString();
        }

        void read() throws IOException {
            String name = source.file.getFileName().toString().replaceFirst("\\.java$", "");
            ClassTree main = null;
            for (Tree type : unit.getTypeDecls()) {
                if (type instanceof ClassTree found && (main == null || found.getSimpleName().contentEquals(name))) main = found;
            }
            Set<Modifier> modifiers = main == null ? Set.of() : main.getModifiers().getFlags();
            ElementKind kind = main == null ? ElementKind.CLASS : switch (main.getKind()) {
                case INTERFACE -> ElementKind.INTERFACE;
                case ENUM -> ElementKind.ENUM;
                case RECORD -> ElementKind.RECORD;
                case ANNOTATION_TYPE -> ElementKind.ANNOTATION_TYPE;
                default -> ElementKind.CLASS;
            };
            out.write("file\t" + source.number + "\t" + (unit.getPackageName() == null ? "" : unit.getPackageName()) + "\t" + (main == null ? "none" : kind(kind, modifiers)) + "\t" + access(modifiers) + "\n");
            scan(unit, null);
        }

        private boolean stands(String name, long start) { return start >= 0 && !name.isEmpty() && text.startsWith(name, (int) start); }

        private long start(Tree tree) { return positions.getStartPosition(unit, tree); }

        private long end(Tree tree) { return positions.getEndPosition(unit, tree); }

        /** The number of the file that holds a type, or nothing for this file and for what stands in no file. */
        private Integer target(Element element) throws IOException {
            Element top = element;
            while (top != null && !(top.getEnclosingElement() != null && top.getEnclosingElement().getKind() == ElementKind.PACKAGE)) top = top.getEnclosingElement();
            if (!(top instanceof TypeElement type) || type.asType().getKind() == TypeKind.ERROR) return null;
            if (known.containsKey(type)) return known.get(type);
            JavaFileObject file;
            try { file = elements.getFileObjectOf(type); } catch (IllegalArgumentException nowhere) { file = null; }
            Integer number = file == null || file.toUri().toString().equals(address) ? null : number(type, file);
            known.put(type, number);
            return number;
        }

        private Integer number(TypeElement type, JavaFileObject file) throws IOException {
            URI uri = file.toUri();
            String where = uri.toString();
            Integer before = targets.get(where);
            if (before != null) return before;
            int number = targets.size();
            targets.put(where, number);
            String binary = elements.getBinaryName(type).toString().replace('.', '/') + ".class", place = "";
            if (file.getKind() == JavaFileObject.Kind.CLASS) {
                if ("jrt".equals(uri.getScheme())) place = "jrt";
                else if ("jar".equals(uri.getScheme())) place = Path.of(URI.create(where.substring(4, where.indexOf("!/")))).toString();
                else {
                    String path = Path.of(uri).toString();
                    place = path.substring(0, Math.max(0, path.length() - binary.length() - 1));
                }
            }
            String simple = file.getKind() == JavaFileObject.Kind.SOURCE ? Path.of(uri).getFileName().toString() : type.getSimpleName().toString();
            out.write("target\t" + number + "\t" + kind(type.getKind(), type.getModifiers()) + "\t" + access(type.getModifiers()) + "\t" + place + "\t"
                + elements.getPackageOf(type).getQualifiedName() + "\t" + simple + "\t" + where + "\n");
            return number;
        }

        private void use(Element element, long from, long to, String kind) {
            try {
                Integer number = target(element);
                if (number == null || from < 0 || to <= from) return;
                String line = source.number + "\t" + number + "\t" + from + "\t" + to + "\t" + kind + "\n";
                if (said.add(line)) out.write("use\t" + line);
            } catch (IOException problem) { throw new java.io.UncheckedIOException(problem); }
        }

        private Element found(Tree tree) {
            Element element = trees.getElement(tree == getCurrentPath().getLeaf() ? getCurrentPath() : new TreePath(getCurrentPath(), tree));
            return element == null || element.asType() != null && element.asType().getKind() == TypeKind.ERROR ? null : element;
        }

        private static boolean isType(Element element) { return element.getKind().isClass() || element.getKind().isInterface(); }

        private static boolean isMember(Element element) {
            return switch (element.getKind()) { case FIELD, ENUM_CONSTANT, METHOD, CONSTRUCTOR, RECORD_COMPONENT -> true; default -> false; };
        }

        /** Says the use of a name. Answers whether the name is understood, so that what only leads to it doesn't count. */
        private boolean name(Element element, String name, long from) {
            if (element == null || !isType(element) && !isMember(element)) return false;
            if (stands(name, from)) use(element, from, from + name.length(), isType(element) ? "type" : "member");
            return true;
        }

        private static boolean isPlain(Tree tree) {
            return tree instanceof IdentifierTree || tree instanceof MemberSelectTree select && isPlain(select.getExpression());
        }

        @Override
        public Void visitImport(ImportTree tree, Void nothing) {
            if (!(tree.getQualifiedIdentifier() instanceof MemberSelectTree select)) return null;
            boolean all = select.getIdentifier().contentEquals("*");
            // What a static import names is a member of the type before the last point.
            TreePath path = new TreePath(getCurrentPath(), select);
            Tree named = tree.isStatic() ? select.getExpression() : select;
            if (all && !tree.isStatic()) return null;
            Element element = trees.getElement(tree.isStatic() ? new TreePath(path, named) : path);
            if (element == null || !isType(element) || element.asType().getKind() == TypeKind.ERROR) return null;
            Tree shown = all ? named : select;
            String name = all ? element.getSimpleName().toString() : select.getIdentifier().toString();
            long from = end(shown) - name.length();
            if (stands(name, from)) use(element, from, from + name.length(), "import");
            return null;
        }

        @Override
        public Void visitIdentifier(IdentifierTree tree, Void nothing) {
            name(found(tree), tree.getName().toString(), start(tree));
            return null;
        }

        @Override
        public Void visitMemberSelect(MemberSelectTree tree, Void nothing) {
            String name = tree.getIdentifier().toString();
            boolean understood = name(found(tree), name, end(tree) - name.length());
            return understood && isPlain(tree.getExpression()) ? null : scan(tree.getExpression(), nothing);
        }

        @Override
        public Void visitMemberReference(MemberReferenceTree tree, Void nothing) {
            Element element = found(tree);
            String name = element != null && element.getKind() == ElementKind.CONSTRUCTOR ? "new" : tree.getName().toString();
            boolean understood = name(element, name, end(tree) - name.length());
            scan(tree.getTypeArguments(), nothing);
            return understood && isPlain(tree.getQualifierExpression()) ? null : scan(tree.getQualifierExpression(), nothing);
        }

        @Override
        public Void visitMethodInvocation(MethodInvocationTree tree, Void nothing) {
            // A call also uses the type its method is declared to answer.
            if (found(tree.getMethodSelect()) instanceof ExecutableElement method && method.getKind() == ElementKind.METHOD) {
                TypeMirror answer = method.getReturnType();
                if (answer.getKind() == TypeKind.DECLARED && stands(first(tree.getMethodSelect()), start(tree))) use(((DeclaredType) answer).asElement(), start(tree), end(tree), "member");
            }
            return super.visitMethodInvocation(tree, nothing);
        }

        // The first word of a call that stands in the text, to leave out calls the compiler added.
        private String first(ExpressionTree select) {
            Tree tree = select;
            while (tree instanceof MemberSelectTree inner) tree = inner.getExpression();
            if (tree instanceof IdentifierTree word) return word.getName().toString();
            long from = start(select);
            return from < 0 || from >= text.length() ? "" : text.substring((int) from, (int) from + 1);
        }

        @Override
        public Void visitAnnotation(AnnotationTree tree, Void nothing) {
            scan(tree.getAnnotationType(), nothing);
            for (ExpressionTree argument : tree.getArguments()) scan(argument instanceof AssignmentTree named ? named.getExpression() : argument, nothing);
            return null;
        }
    }
}
