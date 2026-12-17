import java.io.IOException;
import java.io.PrintWriter;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Which names stand in which files of the project, so that only the files that can use a member are read. The files are looked through beside the requests. */
final class Words {
  private record File(long changed, int[] names) {}
  private static final long FRESH = 5_000, MOST = 4L << 20;
  private final PrintWriter out; private final Map<Path, File> files = new HashMap<>(); private List<Path> folders = List.of(), texts = List.of(); private long looked; private boolean isReady; private Thread looking;
  Words(PrintWriter out) { this.out = out; }

  /** Whether the names are known. When they aren't yet, "ready" is written once they are. */
  synchronized boolean look(List<Path> folders, List<Path> texts) {
    if (!folders.equals(this.folders) || !texts.equals(this.texts)) { this.folders = folders; this.texts = texts; isReady = false; looked = 0; }
    if (looking == null && System.currentTimeMillis() - looked > FRESH) { looking = new Thread(this::refresh, "words"); looking.setDaemon(true); looking.setPriority(Thread.MIN_PRIORITY); looking.start(); }
    return isReady;
  }
  private void refresh() {
    List<Path> folders, texts; synchronized (this) { folders = this.folders; texts = this.texts; } Set<Path> there = new HashSet<>();
    for (Path folder : folders) try {
      Files.walkFileTree(folder, new SimpleFileVisitor<>() {
        @Override public FileVisitResult visitFile(Path file, BasicFileAttributes about) { if (file.toString().endsWith(".java") && there.add(file)) read(file, about.lastModifiedTime().toMillis(), about.size()); return FileVisitResult.CONTINUE; }
        @Override public FileVisitResult visitFileFailed(Path file, IOException error) { return FileVisitResult.CONTINUE; }
      });
    } catch (IOException e) { /* The folder is gone. */ }
    for (Path text : texts) try { if (there.add(text)) read(text, Files.getLastModifiedTime(text).toMillis(), Files.size(text)); } catch (IOException e) { /* The file is gone. */ }
    boolean told; synchronized (this) { files.keySet().retainAll(there); looked = System.currentTimeMillis(); looking = null; boolean same = folders.equals(this.folders) && texts.equals(this.texts); told = same && !isReady; isReady |= same; }
    if (told) { out.println("ready"); out.flush(); }
  }
  private void read(Path file, long changed, long size) {
    synchronized (this) { File known = files.get(file); if (known != null && known.changed == changed) return; }
    int[] names = size > MOST ? new int[0] : names(text(file)); synchronized (this) { files.put(file, new File(changed, names)); }
  }
  private static String text(Path file) { try { return new String(Files.readAllBytes(file), java.nio.charset.StandardCharsets.UTF_8); } catch (IOException e) { return ""; } }
  private static int[] names(String text) {
    Set<Integer> all = new HashSet<>(); for (int at = 0; at < text.length(); at++) if (Character.isJavaIdentifierStart(text.charAt(at))) { int hash = 0; while (at < text.length() && Character.isJavaIdentifierPart(text.charAt(at))) hash = 31 * hash + text.charAt(at++); all.add(hash); }
    return all.stream().mapToInt(Integer::intValue).sorted().toArray();
  }
  private synchronized List<Path> naming(String name, boolean java) { int hash = name.hashCode(); List<Path> found = new ArrayList<>(); for (Map.Entry<Path, File> item : files.entrySet()) if (item.getKey().toString().endsWith(".java") == java && Arrays.binarySearch(item.getValue().names, hash) >= 0) found.add(item.getKey()); found.sort(null); return found; }
  List<Path> sources(String name) { return naming(name, true); }
  /** Whether another file than a source, such as a configuration, names a class. */
  boolean isTold(String type) { for (Path file : naming(type.substring(type.lastIndexOf('.') + 1), false)) if (text(file).contains(type)) return true; return false; }
  synchronized long changed(Path file) { File known = files.get(file); return known == null ? 0 : known.changed; }
}
