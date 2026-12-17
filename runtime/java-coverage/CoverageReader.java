import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStreamWriter;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.jacoco.cli.internal.core.analysis.Analyzer;
import org.jacoco.cli.internal.core.analysis.CoverageBuilder;
import org.jacoco.cli.internal.core.analysis.IClassCoverage;
import org.jacoco.cli.internal.core.analysis.ICounter;
import org.jacoco.cli.internal.core.analysis.ILine;
import org.jacoco.cli.internal.core.analysis.IMethodCoverage;
import org.jacoco.cli.internal.core.tools.ExecFileLoader;
import org.jacoco.cli.internal.report.DirectorySourceFileLocator;
import org.jacoco.cli.internal.report.FileMultiReportOutput;
import org.jacoco.cli.internal.report.IReportVisitor;
import org.jacoco.cli.internal.report.MultiSourceFileLocator;
import org.jacoco.cli.internal.report.html.HTMLFormatter;

/**
 * Reads what JaCoCo recorded and says for each class which of its methods and lines ran, a line of text for each fact. With an
 * "html" folder it writes JaCoCo's own report there instead. The only argument is a file of "name=value" lines.
 */
public final class CoverageReader {
    private static final long LARGEST_CLASS = 32L * 1024 * 1024;

    public static void main(String[] arguments) throws Exception {
        List<String> runs = new ArrayList<>(), folders = new ArrayList<>(), sources = new ArrayList<>();
        List<Pattern> wanted = new ArrayList<>(), unwanted = new ArrayList<>();
        String html = null, title = "";
        for (String line : Files.readAllLines(Path.of(arguments[0]), StandardCharsets.UTF_8)) {
            int equals = line.indexOf('=');
            if (equals < 0) continue;
            String value = line.substring(equals + 1);
            switch (line.substring(0, equals)) {
                case "run" -> runs.add(value);
                case "classes" -> folders.add(value);
                case "sources" -> sources.add(value);
                case "include" -> wanted.add(pattern(value));
                case "exclude" -> unwanted.add(pattern(value));
                case "html" -> html = value;
                case "title" -> title = value;
                default -> { }
            }
        }
        ExecFileLoader data = new ExecFileLoader();
        for (String run : runs) data.load(Path.of(run).toFile());
        CoverageBuilder found = new CoverageBuilder();
        Analyzer analyzer = new Analyzer(data.getExecutionDataStore(), found);
        for (String folder : folders) analyze(Path.of(folder), wanted, unwanted, analyzer);
        if (html != null) report(data, found, sources, Path.of(html), title);
        else print(found);
    }

    private static Pattern pattern(String value) {
        StringBuilder text = new StringBuilder();
        for (char character : value.toCharArray()) text.append(character == '*' ? ".*" : Pattern.quote(String.valueOf(character)));
        return Pattern.compile(text.toString());
    }

    private static void analyze(Path folder, List<Pattern> wanted, List<Pattern> unwanted, Analyzer analyzer) throws IOException {
        List<Path> files;
        try (Stream<Path> walk = Files.walk(folder)) {
            files = walk.filter(file -> file.toString().endsWith(".class")).sorted().toList();
        }
        for (Path file : files) {
            String path = folder.relativize(file).toString().replace('\\', '/');
            String name = path.substring(0, path.length() - ".class".length()).replace('/', '.');
            if (name.equals("module-info") || name.endsWith("package-info") || Files.size(file) > LARGEST_CLASS) continue;
            if (!wanted.isEmpty() && wanted.stream().noneMatch(item -> item.matcher(name).matches())) continue;
            if (unwanted.stream().anyMatch(item -> item.matcher(name).matches())) continue;
            // A class may stand in more than one folder, such as that of a build tool and that of the editor: the first one counts.
            try (InputStream input = Files.newInputStream(file)) { analyzer.analyzeAll(input, path); }
            catch (IOException | IllegalStateException error) { System.err.println(name + ": " + error.getMessage()); }
        }
    }

    private static void print(CoverageBuilder found) throws IOException {
        PrintStream raw = System.out;
        try (BufferedWriter out = new BufferedWriter(new OutputStreamWriter(raw, StandardCharsets.UTF_8))) {
            for (IClassCoverage type : found.getClasses()) {
                out.write("class\t" + type.getName() + "\t" + (type.getSourceFileName() == null ? "" : type.getSourceFileName()) + "\t" + (type.isNoMatch() ? 1 : 0) + "\n");
                for (IMethodCoverage method : type.getMethods()) {
                    out.write("method\t" + method.getName() + "\t" + method.getDesc() + "\t" + (method.getMethodCounter().getCoveredCount() > 0 ? 1 : 0) + "\n");
                    for (int number = method.getFirstLine(); number >= 0 && number <= method.getLastLine(); number++) {
                        ILine line = method.getLine(number);
                        int state = line.getStatus();
                        if (state == ICounter.EMPTY) continue;
                        ICounter branches = line.getBranchCounter();
                        out.write("line\t" + number + "\t" + (state == ICounter.FULLY_COVERED ? 2 : state == ICounter.PARTLY_COVERED ? 1 : 0)
                            + "\t" + branches.getCoveredCount() + "\t" + branches.getTotalCount() + "\n");
                    }
                }
            }
            out.write("end\n");
        }
    }

    private static void report(ExecFileLoader data, CoverageBuilder found, List<String> sources, Path folder, String title) throws IOException {
        Files.createDirectories(folder);
        HTMLFormatter formatter = new HTMLFormatter();
        formatter.setOutputEncoding("UTF-8");
        IReportVisitor visitor = formatter.createVisitor(new FileMultiReportOutput(folder.toFile()));
        visitor.visitInfo(data.getSessionInfoStore().getInfos(), data.getExecutionDataStore().getContents());
        MultiSourceFileLocator places = new MultiSourceFileLocator(4);
        for (String source : sources) places.add(new DirectorySourceFileLocator(Path.of(source).toFile(), "UTF-8", 4));
        visitor.visitBundle(found.getBundle(title), places);
        visitor.visitEnd();
    }
}
