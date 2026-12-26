import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** What lombok.config says for a file: the one in its own folder counts more than those above it. */
final class LibraryConfig {
  private LibraryConfig() {}

  /** The lines about a setting, each as its sign and value; the last one has the last word. */
  private static List<String[]> lines(Path file, String key) {
    List<String[]> all = new ArrayList<>();
    for (Path in = file == null ? null : file.getParent(); in != null; in = in.getParent()) {
      List<String[]> own = new ArrayList<>(); boolean isLast = false; Path at = in.resolve("lombok.config"); if (!Files.isRegularFile(at)) continue;
      try {
        for (String line : new String(Files.readAllBytes(at), StandardCharsets.UTF_8).split("\\R")) {
          String[] part = line.strip().split("\\s*(?=[-+]?=)", 2); if (line.strip().equalsIgnoreCase("clear " + key)) own.add(new String[] { "=", "" }); if (part.length < 2 || line.strip().startsWith("#")) continue;
          int sign = part[1].indexOf('='); String value = part[1].substring(sign + 1).strip(); if (part[0].equalsIgnoreCase(key)) own.add(new String[] { part[1].substring(0, sign + 1), value }); isLast |= part[0].equalsIgnoreCase("config.stopBubbling") && value.equalsIgnoreCase("true");
        }
      } catch (java.io.IOException e) { /* as if it weren't there */ }
      all.addAll(0, own); if (isLast) break;
    }
    return all;
  }
  /** The value of a setting, empty when nobody gives it one. */
  static String told(Path file, String key) { List<String[]> all = lines(file, key); return all.isEmpty() ? "" : all.get(all.size() - 1)[1]; }
  /** Whether a list holds an item. */
  static boolean has(Path file, String key, String item) { boolean isThere = false; for (String[] line : lines(file, key)) if (line[1].equals(item)) isThere = !line[0].equals("-="); return isThere; }
}
