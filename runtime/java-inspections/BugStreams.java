import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Streams that never end. */
final class BugStreams extends ASTVisitor {
  private static final Set<String> ON = Set.of("map", "mapToInt", "mapToLong", "mapToDouble", "mapToObj", "boxed", "asLongStream", "asDoubleStream", "filter", "peek", "skip", "dropWhile", "distinct", "flatMap", "flatMapToInt", "flatMapToLong", "flatMapToDouble", "parallel", "sequential", "unordered", "onClose");
  private static final Set<String> ALL = Set.of("count", "forEach", "max", "min", "reduce", "toArray", "collect", "sum", "average", "summaryStatistics", "sorted");
  private final Report r;
  BugStreams(Report report) { r = report; }

  @Override public boolean visit(MethodInvocation n) {
    if (!r.on("EndlessStream") || !ALL.contains(n.getName().getIdentifier()) || !isStream(n)) return true;
    for (Expression on = Code.bare(n.getExpression()); on instanceof MethodInvocation m; on = Code.bare(m.getExpression())) {
      if (isEndless(m)) { r.add("EndlessStream", n.getName(), "'" + n.getName().getIdentifier() + "()' never ends: it waits for all items of an endless stream"); break; }
      if (!ON.contains(m.getName().getIdentifier()) || !isStream(m)) break;
    }
    return true;
  }
  private static boolean isStream(MethodInvocation n) { IMethodBinding m = Code.method(n); return m != null && !Modifier.isStatic(m.getModifiers()) && Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream"); }
  private static boolean isEndless(MethodInvocation n) {
    IMethodBinding m = Code.method(n); if (m == null) return false; String name = m.getName(); int count = n.arguments().size();
    return Modifier.isStatic(m.getModifiers()) ? (name.equals("generate") || name.equals("iterate") && count == 2) && Code.isA(m.getDeclaringClass(), "java.util.stream.BaseStream")
      : (name.equals("ints") || name.equals("longs") || name.equals("doubles")) && (count == 0 || count == 2) && Code.isA(m.getDeclaringClass(), "java.util.Random");
  }
}
