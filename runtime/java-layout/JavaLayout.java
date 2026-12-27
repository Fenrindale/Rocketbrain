import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CancellationException;
import java.util.concurrent.LinkedBlockingQueue;

/**
 * The process that lays out Java texts. It reads lines from its input, the parts of a line stand between tabs, and line breaks, tabs and backslashes in a part are escaped:
 *   set NAME VALUE      a setting that differs from the usual ones
 *   level N             the level of the language
 *   lines               all lines stay, only their depth changes
 *   range START END     only this part of the text, several are possible
 *   text TEXT
 *   go NUMBER           lay it out
 *   stop NUMBER         nobody waits for the answer any more
 * and answers with lines edit START END TEXT, then done NUMBER, or with failed NUMBER MESSAGE.
 */
public final class JavaLayout {
  private JavaLayout() { }

  /** What one "go" asks for. */
  private static final class Request { String number, text = ""; final Style style = new Style(); final List<int[]> ranges = new ArrayList<>(); Job job; }

  /** Long chains of calls and operands make deep trees. */
  private static final long STACK = 1L << 30;

  public static void main(String[] args) throws IOException {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8), 1 << 16); PrintStream out = new PrintStream(new java.io.FileOutputStream(java.io.FileDescriptor.out), false, StandardCharsets.UTF_8);
    BlockingQueue<Request> waiting = new LinkedBlockingQueue<>(); java.util.Map<String, Request> asked = new java.util.concurrent.ConcurrentHashMap<>(); Thread worker = new Thread(null, () -> { while (true) try { Request r = waiting.take(); answer(r, out); asked.remove(r.number); } catch (InterruptedException e) { return; } }, "layout", STACK); worker.setDaemon(true); worker.start();
    Request now = new Request();
    for (String line; (line = in.readLine()) != null; ) {
      String[] part = line.split("\t", -1);
      switch (part[0]) {
        case "set" -> now.style.set(part[1], spoken(part[2]));
        case "lines" -> now.style.keepsLines = true;
        case "range" -> now.ranges.add(new int[] { Integer.parseInt(part[1]), Integer.parseInt(part[2]) });
        case "text" -> now.text = spoken(part[1]);
        case "go" -> { now.number = part[1]; now.job = new Job(now.ranges); asked.put(part[1], now); waiting.add(now); now = new Request(); }
        case "stop" -> { Request r = asked.get(part[1]); if (r != null) r.job.isStopped = true; }
        default -> { }
      }
    }
  }

  private static void answer(Request r, PrintStream out) {
    StringBuilder said = new StringBuilder();
    try { for (Edit e : edits(r)) said.append("edit\t").append(e.start()).append('\t').append(e.end()).append('\t').append(plain(e.text())).append('\n'); said.append("done\t").append(r.number).append('\n'); }
    catch (CancellationException e) { said.setLength(0); said.append("failed\t").append(r.number).append("\tstopped\n"); }
    catch (Throwable e) { said.setLength(0); StackTraceElement[] at = e.getStackTrace(); said.append("failed\t").append(r.number).append('\t').append(plain(reason(e, at.length > 0 ? " at " + at[0] : ""))).append('\n'); }
    out.print(said); out.flush(); if (r.text.length() > LONG) System.gc();
  }
  private static String reason(Throwable e, String at) {
    return e instanceof OutOfMemoryError ? "It needs too much memory." : e instanceof StackOverflowError ? "It is nested too deeply." : e instanceof IllegalStateException ? e.getMessage() : e + at;
  }
  /** Behind a text of this length the process gives back the memory that it took. */
  private static final int LONG = 1 << 19;

  /** The rules know lines that end with \n: other ones are set right before, and the answer is about the text as it came. */
  private static List<Edit> edits(Request r) {
    if (r.text.indexOf('\r') < 0) return Layout.edits(r.text, r.style, r.job);
    String text = r.text, end = text.contains("\r\n") ? "\r\n" : "\r"; StringBuilder plain = new StringBuilder(text.length()); int[] places = new int[text.length() + 1], back = new int[text.length() + 1];
    for (int i = 0; i < text.length(); i++) { back[i] = plain.length(); places[plain.length()] = i; char c = text.charAt(i); if (c == '\r') { if (i + 1 < text.length() && text.charAt(i + 1) == '\n') continue; c = '\n'; } plain.append(c); }
    back[text.length()] = plain.length(); places[plain.length()] = text.length();
    // A place before a line end is the one before both of its characters.
    for (int i = 0; i < plain.length(); i++) if (plain.charAt(i) == '\n' && places[i] > 0 && text.charAt(places[i]) == '\n' && text.charAt(places[i] - 1) == '\r') places[i]--;
    List<int[]> ranges = new ArrayList<>(); for (int[] range : r.ranges) ranges.add(new int[] { back[Math.min(range[0], text.length())], back[Math.min(range[1], text.length())] });
    Job job = new Job(ranges) { @Override void check() { if (r.job.isStopped) throw new CancellationException(); } };
    List<Edit> edits = new ArrayList<>(); for (Edit e : Layout.edits(plain.toString(), r.style, job)) edits.add(new Edit(places[e.start()], places[e.end()], e.text().replace("\n", end))); return edits;
  }

  private static String plain(String text) { return text.replace("\\", "\\\\").replace("\t", "\\t").replace("\r", "\\r").replace("\n", "\\n"); }
  private static String spoken(String text) {
    if (text.indexOf('\\') < 0) return text; StringBuilder out = new StringBuilder(text.length());
    for (int at = 0; at < text.length(); at++) { char c = text.charAt(at); if (c != '\\' || at + 1 == text.length()) out.append(c); else switch (text.charAt(++at)) { case 't' -> out.append('\t'); case 'n' -> out.append('\n'); case 'r' -> out.append('\r'); default -> out.append(text.charAt(at)); } } return out.toString();
  }
}
