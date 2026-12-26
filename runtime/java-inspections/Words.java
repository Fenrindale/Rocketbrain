import java.io.IOException;
import java.io.PrintWriter;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Which names stand in which files of the project, so that only the files that can use a member are read. The files are looked through beside the requests. */
final class Words {
  /** above: pairs of a class and one that extends or implements it, 0 for one without a name. */
  private record File(long changed, long size, int[] names, int[] above) {}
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
    String text = size > MOST ? "" : text(file); int[] names = names(text), above = file.toString().endsWith(".java") ? above(text) : new int[0]; synchronized (this) { files.put(file, new File(changed, size, names, above)); }
  }
  private static String text(Path file) { try { return new String(Files.readAllBytes(file), java.nio.charset.StandardCharsets.UTF_8); } catch (IOException e) { return ""; } }
  private static int[] names(String text) {
    Set<Integer> all = new HashSet<>(); for (int at = 0; at < text.length(); at++) if (Character.isJavaIdentifierStart(text.charAt(at))) { int hash = 0; while (at < text.length() && Character.isJavaIdentifierPart(text.charAt(at))) hash = 31 * hash + text.charAt(at++); all.add(hash); }
    return all.stream().mapToInt(Integer::intValue).sorted().toArray();
  }
  private static int[] above(String text) {
    List<Integer> found = new ArrayList<>(); Deque<Integer> made = new ArrayDeque<>(); int own = 0, last = 0, kind = 0, closed = 0, depth = 0; boolean declares = false, extended = false, isNew = false;
    for (int at = 0, end = text.length(); at < end; at++) {
      char c = text.charAt(at); if (Character.isWhitespace(c)) continue; if (c == '/' && at + 1 < end && (text.charAt(at + 1) == '/' || text.charAt(at + 1) == '*')) { int to = text.charAt(at + 1) == '/' ? text.indexOf('\n', at) : text.indexOf("*/", at + 2) + 1; if (to <= 0) break; at = to; continue; }
      if (c == '"' || c == '\'') { boolean isBlock = text.startsWith("\"\"\"", at); at += isBlock ? 3 : 1; while (at < end && (isBlock ? !text.startsWith("\"\"\"", at) : text.charAt(at) != c && text.charAt(at) != '\n')) at += text.charAt(at) == '\\' ? 2 : 1; if (isBlock) at += 2; closed = 0; continue; }
      if (Character.isJavaIdentifierStart(c)) {
        int from = at; while (at + 1 < end && Character.isJavaIdentifierPart(text.charAt(at + 1))) at++; String word = text.substring(from, at + 1); closed = 0;
        switch (word) { case "class", "interface", "enum", "record" -> { declares = true; isNew = false; } case "new" -> { isNew = true; kind = 0; } case "extends", "implements", "permits" -> { if (own != 0 && depth == 0) { if (extended && last != 0) { found.add(last); found.add(own); } extended = !word.equals("permits"); last = 0; } } default -> { if (declares) { own = word.hashCode(); depth = 0; extended = false; } else if (depth == 0) { last = word.hashCode(); if (isNew) kind = last; } declares = false; } }
        continue;
      }
      declares = false; if (c == '<') depth++; else if (c == '>') depth = Math.max(0, depth - 1); else if (c == '(') { made.push(isNew ? kind : 0); isNew = false; depth = 0; closed = 0; } else if (c == ')') closed = made.isEmpty() ? 0 : made.pop(); else {
        if (extended && depth == 0 && last != 0 && (c == ',' || c == '{')) { found.add(last); found.add(own); last = 0; } if (c == '{') { if (closed != 0) { found.add(closed); found.add(0); } own = 0; extended = false; } if (c == ';' || c == '{' || c == '}') { depth = 0; own = 0; } if (c != ',' && c != '.' && c != '?' && c != '@') isNew = false; closed = 0;
      }
    }
    return found.stream().mapToInt(Integer::intValue).toArray();
  }
  /** The sources with a class below another one, as far as the names tell. */
  synchronized Set<Path> below(String type) {
    Set<Integer> known = new HashSet<>(Set.of(type.hashCode())); Set<Path> found = new HashSet<>();
    for (boolean isMore = true; isMore; ) { isMore = false; for (Map.Entry<Path, File> item : files.entrySet()) { int[] above = item.getValue().above; for (int i = 0; i < above.length; i += 2) if (known.contains(above[i])) { found.add(item.getKey()); if (above[i + 1] != 0 && known.add(above[i + 1])) isMore = true; } } }
    return found;
  }
  private synchronized List<Path> naming(String name, boolean java) { int hash = name.hashCode(); List<Path> found = new ArrayList<>(); for (Map.Entry<Path, File> item : files.entrySet()) if (item.getKey().toString().endsWith(".java") == java && Arrays.binarySearch(item.getValue().names, hash) >= 0) found.add(item.getKey()); found.sort(null); return found; }
  List<Path> sources(String name) { return naming(name, true); }
  /** Whether another file than a source, such as a configuration, names a class. */
  boolean isTold(String type) { for (Path file : naming(type.substring(type.lastIndexOf('.') + 1), false)) if (text(file).contains(type)) return true; return false; }
  synchronized long size(Path file) { File known = files.get(file); return known == null ? 0 : known.size; }
  synchronized long changed(Path file) { File known = files.get(file); return known == null ? 0 : known.changed; }
}
