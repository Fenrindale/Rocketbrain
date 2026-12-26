import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystem;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** The keys of the ".properties" files that a module can see: those of the project, of its libraries and of its JDK. */
final class LanguageKeys {
  private record Kept(long changed, Set<String> keys) {}
  private static final Map<Path, Kept> KEPT = new HashMap<>();
  private LanguageKeys() {}

  static synchronized boolean holds(String name, String system, List<String> classpath, List<Path> texts) {
    for (Path text : texts) if (text.toString().endsWith(".properties") && of(text).contains(name)) return true;
    for (String jar : classpath) if (jar.endsWith(".jar") && of(Path.of(jar)).contains(name)) return true;
    return system != null && of(Path.of(system, "release")).contains(name);
  }
  /** The keys of one file, of all files in a library, or of all in the JDK that a "release" file belongs to. */
  private static Set<String> of(Path file) {
    long changed; try { changed = Files.getLastModifiedTime(file).toMillis(); } catch (IOException e) { return Set.of(); } Kept known = KEPT.get(file); if (known != null && known.changed == changed) return known.keys; Set<String> keys = new HashSet<>();
    try {
      if (file.endsWith("release")) system(file.getParent(), keys); else if (file.toString().endsWith(".jar")) try (ZipFile all = new ZipFile(file.toFile())) { for (ZipEntry item : all.stream().filter(one -> one.getName().endsWith(".properties")).toList()) read(all.getInputStream(item), keys); } else read(Files.newInputStream(file), keys);
    } catch (IOException | RuntimeException e) { /* What can't be read has no keys. */ }
    KEPT.put(file, new Kept(changed, keys)); return keys;
  }
  private static void system(Path home, Set<String> keys) throws IOException {
    if (!Files.exists(home.resolve("lib").resolve("jrt-fs.jar"))) return;
    try (FileSystem image = FileSystems.newFileSystem(URI.create("jrt:/"), Map.of("java.home", home.toString())); Stream<Path> all = Files.walk(image.getPath("/modules"))) { for (Path file : all.filter(one -> one.toString().endsWith(".properties")).toList()) read(Files.newInputStream(file), keys); }
  }
  private static void read(InputStream from, Set<String> keys) throws IOException { Properties all = new Properties(); try (from) { all.load(new InputStreamReader(from, StandardCharsets.UTF_8)); } catch (IllegalArgumentException e) { /* A broken escape: the keys before it count. */ } keys.addAll(all.stringPropertyNames()); }
}
