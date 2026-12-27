import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What is asked for: the ranges of the text that may change, and whether somebody still waits for the answer. */
class Job {
  /** Start and end of each; empty: the whole text. */
  private final List<int[]> ranges; volatile boolean isStopped;
  /** The same in the order of their starts, and for each the furthest end up to it. */
  private final int[] starts, ends;
  /** Where lines begin that were made for braces, and where the statement of each begins; all statements with new braces. The tabs in them are counted in another way (Engine.indent). */
  Map<Integer, Integer> fresh = Map.of(); List<int[]> braced = List.of();
  /** The parts between @formatter:off and @formatter:on, which nothing changes: each from the first text of the line that says off to that of the next line that says on. */
  private List<int[]> closed = List.of();
  private static final Pattern MARK = Pattern.compile("(?i)@formatter:(off|on)");
  Job(List<int[]> ranges) {
    this.ranges = ranges; List<int[]> sorted = new ArrayList<>(ranges); sorted.sort((a, b) -> Integer.compare(a[0], b[0])); starts = new int[sorted.size()]; ends = new int[sorted.size()];
    for (int i = 0; i < starts.length; i++) { starts[i] = sorted.get(i)[0]; ends[i] = i == 0 ? sorted.get(i)[1] : Math.max(ends[i - 1], sorted.get(i)[1]); }
  }
  /** Goes a range that begins here or before on to that place? */
  private boolean reaches(int from, int to) { int low = 0, high = starts.length; while (low < high) { int middle = (low + high) >>> 1; if (starts[middle] <= from) low = middle + 1; else high = middle; } return low > 0 && ends[low - 1] >= to; }
  Job() { this(List.of()); }
  /** Looks for the parts that are closed in this text. */
  Job read(String text) {
    Matcher m = MARK.matcher(text); List<int[]> found = new ArrayList<>(); int open = -1, line = -1;
    while (m.find()) { if (m.group(1).equalsIgnoreCase("off") != open < 0 || m.start() < line) continue; int at = text.lastIndexOf('\n', m.start()) + 1; line = text.indexOf('\n', m.end()); if (line < 0) line = text.length(); while (Character.isWhitespace(text.charAt(at))) at++; if (open < 0) open = at; else { found.add(new int[] { open, at }); open = -1; } }
    if (open >= 0) found.add(new int[] { open, text.length() + 1 }); closed = found; return this;
  }

  /** These ranges, and those that are asked for. */
  private Job with(List<int[]> parts) { Job from = this; List<int[]> both = new ArrayList<>(ranges); both.addAll(parts); Job all = new Job(both) { @Override void check() { from.check(); } }; all.closed = closed; return all; }

  /** Everything may change. */
  boolean isWhole() { return ranges.isEmpty(); }
  /** May the text between these places change? White space counts when a range touches its end. */
  boolean changes(int start, int end) { for (int[] part : closed) if (end > part[0] && start < part[1]) return false; return ranges.isEmpty() || reaches(end, start + 1); }
  /** Nothing is held back: neither by ranges nor by what is closed. */
  boolean isOpen() { return ranges.isEmpty() && closed.isEmpty(); }
  /** Does something of what stands between these places belong to what may change? */
  boolean touches(int start, int end) { for (int[] part : closed) if (part[0] <= start && end <= part[1]) return false; return ranges.isEmpty() || reaches(end, start); }
  /** Is all between these places asked for? */
  boolean holds(int start, int end) { return ranges.isEmpty() || reaches(start, end); }
  /** Where a range ends that goes from here or before into the middle of what stands between these places; -1: none does. */
  int endIn(int start, int end) { for (int[] range : ranges) if (range[0] <= start && start < range[1] && range[1] < end) return range[1]; return -1; }
  /** The same in the text with the braces. */
  Job braced(List<Edit> edits, Map<Integer, Integer> fresh, List<int[]> parts) { Job all = with(parts).moved(edits); all.fresh = fresh; all.braced = new Job(parts).moved(edits).ranges; return all; }

  /** The same ranges in the text that the edits make. */
  Job moved(List<Edit> edits) {
    int[] shifts = new int[edits.size() + 1]; for (int i = 0; i < edits.size(); i++) { Edit e = edits.get(i); shifts[i + 1] = shifts[i] + e.text().length() - (e.end() - e.start()); }
    Job from = this; List<int[]> moved = new ArrayList<>(); for (int[] range : ranges) moved.add(new int[] { place(edits, shifts, range[0], false), place(edits, shifts, range[1], true) });
    Job all = new Job(moved) { @Override void check() { from.check(); } }; all.closed = new ArrayList<>(); for (int[] part : closed) all.closed.add(new int[] { place(edits, shifts, part[0], false), place(edits, shifts, part[1], false) }); return all;
  }
  /** shifts: how far the edits before each move the text. */
  private static int place(List<Edit> edits, int[] shifts, int at, boolean isEnd) {
    int low = 0, high = edits.size(); while (low < high) { int middle = (low + high) >>> 1, start = edits.get(middle).start(); if (start < at || start == at && isEnd) low = middle + 1; else high = middle; }
    Edit e = low == 0 ? null : edits.get(low - 1); return e != null && e.end() > at ? e.start() + shifts[low - 1] + (isEnd ? e.text().length() : 0) : at + shifts[low];
  }
  void check() { if (isStopped) throw new CancellationException(); }
}
