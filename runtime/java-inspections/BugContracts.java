import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** An @Contract annotation: whether it can be read, fits its method and is kept by it. */
final class BugContracts extends ASTVisitor {
  private static final Set<String> GIVEN = Set.of("_", "null", "!null", "true", "false"), RESULTS = Set.of("_", "null", "!null", "true", "false", "this", "new", "fail");
  private final Report r;
  BugContracts(Report report) { r = report; }

  @Override public boolean visit(SingleMemberAnnotation n) { if (isContract(n)) clauses(n, n.getValue()); return false; }
  @Override public boolean visit(NormalAnnotation n) {
    if (!isContract(n)) return false; Expression mutates = null; boolean pure = false;
    for (Object item : n.values()) { MemberValuePair pair = (MemberValuePair) item; switch (pair.getName().getIdentifier()) { case "value" -> clauses(n, pair.getValue()); case "mutates" -> mutates = pair.getValue(); case "pure" -> pure = Boolean.TRUE.equals(pair.getValue().resolveConstantExpressionValue()); default -> { } } }
    if (mutates != null) mutations(n, mutates, pure); return false;
  }
  private boolean isContract(Annotation n) { return r.on("Contract") && n.getParent() instanceof MethodDeclaration && Code.is(n.resolveTypeBinding(), "org.jetbrains.annotations.Contract"); }

  // ---- "null -> fail; _ -> new"
  private record Piece(int from, int to) {}
  private static Piece trimmed(String text, int from, int to) { while (from < to && text.charAt(from) == ' ') from++; while (to > from && text.charAt(to - 1) == ' ') to--; return new Piece(from, to); }
  private record Clause(Piece whole, List<Piece> given, Piece result) {}
  private void clauses(Annotation n, Expression value) {
    String text = Code.string(value); if (text == null || text.isBlank()) return; BugLiteral own = BugLiteral.of(r, value); List<Clause> all = new ArrayList<>(); int last = text.length(); while (last > 0 && text.charAt(last - 1) == ';') last--;
    for (int from = 0; from < last;) { int to = text.indexOf(';', from); if (to < 0 || to > last) to = last; Clause clause = clause(value, own, text, from, to); if (clause == null) return; all.add(clause); from = to + 1; }
    MethodDeclaration d = (MethodDeclaration) n.getParent(); IMethodBinding m = d.resolveBinding(); if (m == null) return; if (d.getBody() != null) for (Clause c : all) if (c.given.size() == m.getParameterTypes().length) kept(d, m, text, c); List<int[]> left = new ArrayList<>(); int count = m.getParameterTypes().length; int[] any = new int[count]; java.util.Arrays.fill(any, 15); left.add(any);
    for (Clause c : all) {
      String words = text.substring(c.whole.from, c.whole.to); if (c.given.size() != count) { tell(value, own, c.whole, "The clause '" + words + "' is for " + parameters(c.given.size()) + ", but the method has " + (count == 0 ? "none" : String.valueOf(count))); return; }
      for (int i = 0; i < count; i++) {
        String asked = word(text, c.given.get(i)); ITypeBinding type = m.getParameterTypes()[i]; String name = i < d.parameters().size() ? ((SingleVariableDeclaration) d.parameters().get(i)).getName().getIdentifier() : "";
        if (asked.equals("null") && i < d.parameters().size() && BugClasses.neverNull((SingleVariableDeclaration) d.parameters().get(i)) != null) { tell(value, own, c.given.get(i), "Parameter '" + name + "' is said to be never null"); return; }
        if (asked.equals("null") && i < d.parameters().size() && !word(text, c.result).equals("fail") && isNeeded(d, (SingleVariableDeclaration) d.parameters().get(i))) { tell(value, own, c.given.get(i), "The method can do nothing without '" + name + "': 'null' ends in an exception"); return; }
        if (asked.endsWith("null") && type.isPrimitive()) { tell(value, own, c.given.get(i), "Parameter '" + name + "' is of the type '" + type.getName() + "', which has no 'null'"); return; }
        if ((asked.equals("true") || asked.equals("false")) && !Code.isPrimitive(type, "boolean") && !Code.is(type, "java.lang.Boolean")) { tell(value, own, c.given.get(i), "Parameter '" + name + "' is of the type '" + type.getName() + "' and never '" + asked + "'"); return; }
      }
      String wrong = result(word(text, c.result), m); if (wrong != null) { tell(value, own, c.result, "The result '" + word(text, c.result) + "' doesn't fit: " + wrong); return; }
      int[] masks = new int[count]; for (int i = 0; i < count; i++) masks[i] = mask(word(text, c.given.get(i)));
      if (left.isEmpty()) { tell(value, own, c.whole, "The clause '" + words + "' is never used: the clauses before it are for all cases"); return; }
      if (left.stream().noneMatch(state -> meets(state, masks))) { tell(value, own, c.whole, "The clause '" + words + "' is never used: a clause before it already is for these cases"); return; }
      left = without(left, masks); if (left.size() > 500) return;
    }
  }
  /** Whether a method uses an object at once, before anything else is decided. */
  private static boolean isNeeded(MethodDeclaration d, SingleVariableDeclaration p) {
    IVariableBinding v = p.resolveBinding(); if (d.getBody() == null || v == null || java.util.stream.Stream.of(v.getAnnotations()).anyMatch(a -> a.getName().equals("Nullable"))) return false; int[] found = { 0 };
    ASTVisitor uses = new ASTVisitor() {
      @Override public boolean preVisit2(ASTNode n) { return found[0] == 0 && !(n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration); }
      @Override public boolean visit(ConditionalExpression n) { n.getExpression().accept(this); return false; }
      @Override public boolean visit(InfixExpression n) { if (n.getOperator() != InfixExpression.Operator.CONDITIONAL_AND && n.getOperator() != InfixExpression.Operator.CONDITIONAL_OR) return true; n.getLeftOperand().accept(this); return false; }
      @Override public boolean visit(SimpleName n) { ASTNode at = Code.outmost(n), up = at.getParent(); if (v.isEqualTo(n.resolveBinding())) found[0] = Code.isWritten(n) ? -1 : up instanceof MethodInvocation m && m.getExpression() == at || up instanceof ArrayAccess a && a.getArray() == at || up instanceof FieldAccess f && f.getExpression() == at || up instanceof QualifiedName || up instanceof EnhancedForStatement || up instanceof SynchronizedStatement ? 1 : 0; return false; }
    };
    for (Statement s : Code.list(d.getBody())) {
      boolean goes = s instanceof ExpressionStatement || s instanceof VariableDeclarationStatement; Expression e = s instanceof IfStatement i ? i.getExpression() : s instanceof ReturnStatement t ? t.getExpression() : s instanceof EnhancedForStatement f ? f.getExpression() : s instanceof SynchronizedStatement y ? y.getExpression() : null;
      if (goes) s.accept(uses); else if (e != null) e.accept(uses); if (!goes || found[0] != 0) break;
    }
    return found[0] > 0;
  }
  /** Tells where the method does something else than its clause says. */
  private void kept(MethodDeclaration d, IMethodBinding m, String text, Clause c) {
    String result = word(text, c.result); if (Code.isPrimitive(m.getReturnType(), "void") && !result.equals("fail")) return; Map<String, BugFlow.Values> start = new HashMap<>();
    for (int i = 0; i < d.parameters().size(); i++) { String asked = word(text, c.given.get(i)); if (!asked.equals("_") && (asked.endsWith("null") || m.getParameterTypes()[i].isPrimitive())) start.put(((SingleVariableDeclaration) d.parameters().get(i)).resolveBinding().getKey(), asked.equals("!null") ? BugFlow.Values.OBJECT : BugFlow.Values.only(asked)); }
    for (ASTNode place : BugFlow.broken(r, d, start, result)) r.add("Contract", place, "The method doesn't keep the clause '" + text.substring(c.whole.from, c.whole.to) + "': " + (place instanceof ThrowStatement ? "it always throws an exception, which is 'fail'" : place == d.getName() ? "it ends without an exception" : result.equals("fail") ? "it gives a value here" : "it gives something else here")).more();
  }
  /** Reads one clause, or tells what can't be read. */
  private Clause clause(Expression value, BugLiteral own, String text, int from, int to) {
    Piece whole = trimmed(text, from, to); int arrow = arrow(text, from, to); if (arrow < 0) { tell(value, own, whole.from < whole.to ? whole : new Piece(from, to), "A clause has to be written as 'values -> result'"); return null; }
    int behind = text.indexOf('>', arrow) + 1; List<Piece> given = new ArrayList<>(); int last = arrow; while (last > from && (text.charAt(last - 1) == ' ' || text.charAt(last - 1) == ',')) last--;
    if (!text.substring(from, arrow).isBlank()) for (int at = from; at <= last;) { int end = text.indexOf(',', at); if (end < 0 || end > last) end = last; given.add(trimmed(text, at, end)); at = end + 1; }
    for (Piece one : given) if (one.from == one.to) { r.add("Contract", value, "A value is missing between two commas"); return null; } else if (!GIVEN.contains(word(text, one))) { tell(value, own, one, "'" + word(text, one) + "' is no value that a contract knows: _, null, !null, true and false are"); return null; }
    Piece result = trimmed(text, behind, to); String word = word(text, result);
    if (!RESULTS.contains(word) && !(word.matches("param\\d{1,8}") && Integer.parseInt(word.substring(5)) > 0)) { tell(value, own, result.from < result.to ? result : whole, "'" + word + "' is no result that a contract knows: null, !null, true, false, this, new, param1, fail and _ are"); return null; }
    return new Clause(whole, given, result);
  }
  /** The arrow may have spaces inside, as every other part. */
  private static int arrow(String text, int from, int to) { for (int i = from; i < to; i++) if (text.charAt(i) == '-') { int next = i + 1; while (next < to && text.charAt(next) == ' ') next++; if (next < to && text.charAt(next) == '>') return i; } return -1; }
  private static String word(String text, Piece p) { return text.substring(p.from, p.to).replace(" ", ""); }
  private static String parameters(int count) { return count == 0 ? "a method without parameters" : count == 1 ? "one parameter" : count + " parameters"; }
  private void tell(Expression value, BugLiteral own, Piece p, String message) { if (own == null) r.add("Contract", value, message); else r.add("Contract", own.start(p.from), own.end(p.from, p.to), message); }

  /** Why a method can't give a result, null when it can. */
  private static String result(String word, IMethodBinding m) {
    if (word.equals("_") || word.equals("fail")) return null; if (m.isConstructor()) return "a constructor gives none"; ITypeBinding type = m.getReturnType();
    if (word.equals("true") || word.equals("false")) return Code.isPrimitive(type, "boolean") ? null : "the method has to be 'boolean'";
    if (word.startsWith("param")) {
      int number = Integer.parseInt(word.substring(5)); ITypeBinding[] all = m.getParameterTypes(); if (number > all.length) return "the method has " + (all.length == 0 ? "no parameters" : all.length == 1 ? "one parameter" : all.length + " parameters");
      return Code.isPrimitive(type, "void") || !all[number - 1].isCastCompatible(type) && !all[number - 1].isAssignmentCompatible(type) ? "a '" + all[number - 1].getName() + "' never becomes a '" + type.getName() + "'" : null;
    }
    if (word.equals("this") && Modifier.isStatic(m.getModifiers())) return "a static method has no object"; if (type.isPrimitive()) return "the method gives '" + type.getName() + "'";
    return word.equals("this") && !m.getDeclaringClass().getErasure().isCastCompatible(type.getErasure()) ? "the method gives '" + type.getName() + "', which its class isn't" : null;
  }

  // A set of values as bits: true, false, null and any other object.
  private static int mask(String word) { return switch (word) { case "true" -> 1; case "false" -> 2; case "null" -> 4; case "!null" -> 11; default -> 15; }; }
  private static int not(int mask) { return switch (mask) { case 1 -> 2; case 2 -> 1; case 4 -> 11; case 11 -> 4; default -> 0; }; }
  private static boolean meets(int[] state, int[] masks) { for (int i = 0; i < masks.length; i++) if ((state[i] & masks[i]) == 0) return false; return true; }
  /** What is left of the cases when a clause has taken its own. */
  private static List<int[]> without(List<int[]> left, int[] masks) {
    List<int[]> rest = new ArrayList<>();
    for (int[] state : left) { int[] own = state.clone(); for (int i = 0; i < masks.length; i++) { int[] other = own.clone(); other[i] &= not(masks[i]); if (other[i] != 0) rest.add(other); own[i] &= masks[i]; if (own[i] == 0) break; } }
    return rest;
  }

  // ---- mutates = "this,param1"
  private static final Set<String> FIXED = Set.of("java.lang.String", "java.math.BigDecimal", "java.math.BigInteger", "java.io.File");
  private void mutations(Annotation n, Expression value, boolean pure) {
    String text = Code.string(value); if (text == null || text.isBlank()) return; IMethodBinding m = ((MethodDeclaration) n.getParent()).resolveBinding(); if (m == null) return; if (pure) { r.add("Contract", value, "A pure method changes nothing"); return; } List<String> all = new ArrayList<>();
    for (String part : text.split(",")) { part = part.strip(); if (!part.equals("this") && !part.equals("io") && !part.matches("param([1-9]\\d{0,7})?")) { r.add("Contract", value, "'" + part + "' names nothing that a method changes: this, io, param1 and so on do"); return; } all.add(part); }
    for (String part : all) {
      if (part.equals("this")) { if (Modifier.isStatic(m.getModifiers())) { r.add("Contract", value, "A static method has no object to change"); return; } continue; } if (part.equals("io")) continue;
      int number = part.length() == 5 ? 1 : Integer.parseInt(part.substring(5)); if (number > m.getParameterTypes().length) { r.add("Contract", value, "The method has no parameter " + number); return; }
      ITypeBinding type = m.getParameterTypes()[number - 1]; if (type.isPrimitive() || type.isRecord() || Code.isBox(type) || FIXED.contains(Code.name(type))) { r.add("Contract", value, "Parameter " + number + " is of the type '" + type.getName() + "', whose objects never change"); return; }
    }
  }
}
