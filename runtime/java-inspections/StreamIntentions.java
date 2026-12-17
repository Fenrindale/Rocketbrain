import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** A chain of stream calls written out as a loop. */
final class StreamIntentions {
  private final Intentions i; private final String end;
  StreamIntentions(Intentions i) { this.i = i; end = i.end; }

  private Statement place; private final Set<String> taken = new HashSet<>(); private boolean several;
  private final List<String> before = new ArrayList<>(), open = new ArrayList<>(); private int depth;

  void offer() {
    MethodInvocation last = null; for (ASTNode up = i.node; up != null && !(up instanceof Statement) && !(up instanceof BodyDeclaration); up = up.getParent()) if (up instanceof MethodInvocation m && source(m) != null) { while (m.getParent() instanceof MethodInvocation next && next.getExpression() == m && isStream(m)) m = next; last = m; break; }
    if (last == null || isStream(last) || i.hasComment(last.getStartPosition(), Code.end(last))) return; place = Code.around(last, Statement.class); if (place == null || !(place.getParent() instanceof Block)) return;
    for (ASTNode up = last.getParent(); up != place; up = up.getParent()) if (up instanceof LambdaExpression || up instanceof ConditionalExpression || up instanceof AnonymousClassDeclaration || up instanceof SwitchExpression || up instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR)) return;
    if (!(place instanceof ExpressionStatement) && !(place instanceof ReturnStatement) && !(place instanceof VariableDeclarationStatement d && d.fragments().size() == 1) && !(place instanceof IfStatement s && Code.around(last, IfStatement.class) == s)) return;
    String code = written(last); if (code != null) i.offer("Replace Stream API chain with loop", place, code);
  }
  private static boolean isStream(Expression e) { return Code.isA(Code.type(e), "java.util.stream.BaseStream"); }
  /** The call that makes the stream at the start of a chain. */
  private static MethodInvocation source(MethodInvocation m) { Expression at = m; MethodInvocation first = null; while (Code.bare(at) instanceof MethodInvocation x) { if (isStream(x)) first = x; at = x.getExpression(); } return first; }

  /** What stands for one item now: its code, its type and whether that is only a name. */
  private record Item(String code, ITypeBinding type, boolean named, int rank) {}
  /** A name is not free either when a later statement declares it, be it in a lambda. */
  private boolean isFree(String name) {
    if (taken.contains(name) || Code.isTaken(place, name) || Intentions.isWord(name)) return false; boolean[] later = { false };
    for (Statement s = Code.after(place); s != null && !later[0]; s = Code.after(s)) s.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { later[0] |= n.isDeclaration() && n.getIdentifier().equals(name) && n.resolveBinding() instanceof IVariableBinding; return true; } }); return !later[0];
  }
  private String fresh(String... names) { String found = null; for (String name : names) if (found == null && name != null && isFree(name)) found = name; String last = null; for (String name : names) if (last == null || name != null) last = name; for (int k = 1; found == null; k++) if (isFree(last + k)) found = last + k; taken.add(found); return found; }
  /** The name of what a function makes of an item: trim for x.trim(), upperCase for x.toUpperCase(). */
  private static String made(Expression f) {
    f = Code.bare(f); String name = f instanceof LambdaExpression l && l.getBody() instanceof Expression e && Code.bare(e) instanceof MethodInvocation m ? m.getName().getIdentifier() : f instanceof ExpressionMethodReference r ? r.getName().getIdentifier() : f instanceof TypeMethodReference r ? r.getName().getIdentifier() : null; if (name == null) return null;
    String rest = name.replaceFirst("^(?:get|is|to|find|create)(?=[A-Z])", ""); return rest.equals(name) ? name : Character.toLowerCase(rest.charAt(0)) + rest.substring(1);
  }
  private String in() { return i.indent(place) + i.step().repeat(depth); }
  private void line(String code) { open.add(in() + code); }
  private void deeper(String head) { line(head + " {"); depth++; }
  private Item kept(Item one, String... names) { if (one.named) return one; String own = fresh(names); line(i.type(one.type) + " " + own + " = " + one.code + ";"); return new Item(own, one.type, true, 16); }
  private static ITypeBinding item(Expression stream) {
    ITypeBinding t = Code.type(stream); String name = Code.name(t); if (t == null) return null; AST ast = stream.getAST(); if (name.endsWith(".IntStream")) return ast.resolveWellKnownType("int"); if (name.endsWith(".LongStream")) return ast.resolveWellKnownType("long"); if (name.endsWith(".DoubleStream")) return ast.resolveWellKnownType("double");
    if (t.getTypeArguments().length != 1) return null; ITypeBinding own = t.getTypeArguments()[0]; if (own.isWildcardType()) own = own.getBound(); return own == null || own.isCapture() || own.isWildcardType() || own.isAnonymous() || own.isIntersectionType() || own.isNullType() ? null : own;
  }
  private static String wished(Expression f) { return Code.bare(f) instanceof LambdaExpression l && l.parameters().size() == 1 ? ((VariableDeclaration) l.parameters().get(0)).getName().getIdentifier() : null; }
  /** A lambda or a reference called with an item, as an expression. */
  private Item called(Expression f, Item one, ITypeBinding type) {
    f = Code.bare(f); if (f instanceof MethodReference r) { String code = new FunctionIntentions(i).called(r, List.of(one.named || one.rank > 1 ? one.rank < 16 && Modifier.isStatic(r.resolveMethodBinding() == null ? 0 : r.resolveMethodBinding().getModifiers()) ? one.code : one.rank < 16 ? "(" + one.code + ")" : one.code : one.code)); return code == null ? null : new Item(code, type, false, 16); }
    if (!(f instanceof LambdaExpression l) || l.parameters().size() != 1 || !(l.getBody() instanceof Expression e)) return null; IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); if (v == null) return null; return new Item(i.with(Code.bare(e), Code.uses(e, v), x -> one.code), type, false, Intentions.rank(e));
  }
  /** The statements of a lambda that answers nothing. */
  private boolean done(Expression f, Item one) {
    f = Code.bare(f); if (!(f instanceof LambdaExpression l) || l.getBody() instanceof Expression) { Item item = called(f, one, null); if (item == null) return false; line(item.code + ";"); return true; }
    IVariableBinding v = ((VariableDeclaration) l.parameters().get(0)).resolveBinding(); Block b = (Block) l.getBody(); boolean[] odd = { v == null }; b.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { odd[0] = true; return false; } @Override public boolean visit(SimpleName n) { if (n.isDeclaration() && (taken.contains(n.getIdentifier()) || Code.isTaken(place, n.getIdentifier()))) odd[0] = true; return true; } }); if (odd[0]) return false;
    for (Statement s : Code.list(b)) line(Intentions.moved(i.with(s, Code.uses(s, v), x -> one.code), i.indent(s), in())); return true;
  }

  private String written(MethodInvocation last) {
    List<MethodInvocation> calls = new ArrayList<>(); MethodInvocation first = source(last); for (Expression at = last; at != first; at = Code.bare(((MethodInvocation) at).getExpression())) calls.add(0, (MethodInvocation) at); if (calls.isEmpty()) return null; String wished = calls.get(0).arguments().size() == 1 ? wished((Expression) calls.get(0).arguments().get(0)) : null;
    Item one = begin(first, item(first), wished); if (one == null) return null;
    for (int k = 0; k < calls.size() - 1; k++) {
      MethodInvocation m = calls.get(k); String name = m.getName().getIdentifier(); ITypeBinding type = item(m); if (type == null) return null; Expression f = m.arguments().size() == 1 ? (Expression) m.arguments().get(0) : null; String own = f == null ? null : wished(f);
      if (name.equals("filter")) { one = kept(one, own, name(one)); Item test = called(f, one, null); if (test == null) return null; deeper("if (" + test.code + ")"); }
      else if (name.matches("map|mapToObj|mapToInt|mapToLong|mapToDouble")) { one = kept(one, own, name(one)); one = called(f, one, type); if (one == null) return null; List<?> given = calls.get(k + 1).arguments(); one = kept(one, given.size() == 1 ? wished((Expression) given.get(0)) : null, made(f), name(one)); }
      else if (name.matches("boxed|sequential|unordered") && f == null) one = new Item(one.code, type, one.named, one.rank); else if (name.equals("peek")) { one = kept(one, own, name(one)); if (!done(f, one)) return null; }
      else if (name.equals("distinct")) { one = kept(one, name(one)); String all = fresh("unique"); before.add("~java.util.Set<" + boxed(one.type) + "> " + all + " = new ~java.util.HashSet<>();"); deeper("if (" + all + ".add(" + one.code + "))"); }
      else if (name.equals("flatMap")) { Expression body = Code.bare(f); one = kept(one, own, name(one)); Item inner; if (body instanceof LambdaExpression l && l.getBody() instanceof Expression e && Code.bare(e) instanceof MethodInvocation x && Code.calls(x, "java.util.Collection", "stream")) inner = called(f, one, null); else if (body instanceof MethodReference r && r.resolveMethodBinding() != null && r.resolveMethodBinding().getName().equals("stream") && Code.isA(r.resolveMethodBinding().getDeclaringClass(), "java.util.Collection")) inner = called(f, one, null); else return null; if (inner == null || !inner.code.endsWith(".stream()")) return null; several = true; String next = fresh(LoopIntentions.named(type)); deeper("for (" + i.type(type) + " " + next + " : " + inner.code.substring(0, inner.code.length() - 9) + ")"); one = new Item(next, type, true, 16); }
      else return null;
    }
    return end(calls.get(calls.size() - 1), one);
  }
  private static String name(Item one) { return LoopIntentions.named(one.type); }
  private String boxed(ITypeBinding t) { return t.isPrimitive() ? t.getName().equals("int") ? "Integer" : Character.toUpperCase(t.getName().charAt(0)) + t.getName().substring(1) : i.type(t); }
  private Item begin(MethodInvocation m, ITypeBinding type, String wished) {
    if (type == null) return null; String single = null; List<?> given = m.arguments(); Expression from = m.getExpression(); String name = m.getName().getIdentifier(), all; IMethodBinding b = m.resolveMethodBinding(); if (b == null) return null; String in = Code.name(b.getDeclaringClass());
    if (name.equals("stream") && given.isEmpty() && from != null && Code.isA(Code.type(from), "java.util.Collection")) { all = i.text(from); single = LoopIntentions.one(i, from, type, place); }
    else if (in.equals("java.util.Arrays") && given.size() == 1) { all = i.text((ASTNode) given.get(0)); single = LoopIntentions.one(i, (Expression) given.get(0), type, place); }
    else if (name.equals("of") && in.startsWith("java.util.stream.") && !(given.size() == 1 && Code.type((Expression) given.get(0)) != null && Code.type((Expression) given.get(0)).isArray())) { List<String> parts = new ArrayList<>(); for (Object x : given) parts.add(i.text((ASTNode) x)); all = type.isPrimitive() ? "new " + type.getName() + "[]{" + String.join(", ", parts) + "}" : "~java.util.Arrays.asList(" + String.join(", ", parts) + ")"; }
    else if ((name.equals("range") || name.equals("rangeClosed")) && given.size() == 2) { String v = fresh(wished, "i", "j", "k"); if (!Code.isEffectFree((Expression) given.get(1))) return null; deeper("for (" + type.getName() + " " + v + " = " + i.text((ASTNode) given.get(0)) + "; " + v + (name.equals("range") ? " < " : " <= ") + i.in((Expression) given.get(1), 11) + "; " + v + "++)"); return new Item(v, type, true, 16); }
    else return null;
    String v = fresh(wished, single, LoopIntentions.named(type)); deeper("for (" + i.type(type) + " " + v + " : " + all + ")"); return new Item(v, type, true, 16);
  }

  /** The call that ends the chain, and the statement with its result. */
  private String end(MethodInvocation m, Item one) {
    String name = m.getName().getIdentifier(); Expression f = m.arguments().size() == 1 ? (Expression) m.arguments().get(0) : null; String own = f == null ? null : wished(f), jump = null, start, result = null; ITypeBinding type = Code.type(m); boolean direct = Code.outmost(m).getParent() == place, answered = place instanceof ReturnStatement && direct;
    VariableDeclarationFragment d = Code.outmost(m).getParent() instanceof VariableDeclarationFragment x && x.getParent() == place ? x : null; String level = i.indent(place);
    if (name.equals("forEach") || name.equals("forEachOrdered")) { if (!direct || !(place instanceof ExpressionStatement)) return null; if (!(Code.bare(f) instanceof MethodReference)) one = kept(one, own, name(one)); if (!done(f, one)) return null; return closed("", null); }
    if (type == null || place instanceof ExpressionStatement && direct) return null; String word, to = d != null ? d.getName().getIdentifier() : null;
    if (name.equals("collect") && f != null && Code.bare(f) instanceof MethodInvocation c && Code.calls(c, "java.util.stream.Collectors", "toList", "toSet", "joining") || name.equals("toList") && m.arguments().isEmpty()) {
      String kind = name.equals("toList") ? "toList" : ((MethodInvocation) Code.bare(f)).getName().getIdentifier();
      if (kind.equals("joining")) { MethodInvocation c = (MethodInvocation) Code.bare(f); if (c.arguments().size() > 1) return null; String sign = c.arguments().isEmpty() ? null : i.text((ASTNode) c.arguments().get(0)); word = fresh(sign == null ? "out" : "joiner"); before.add(sign == null ? "StringBuilder " + word + " = new StringBuilder();" : "~java.util.StringJoiner " + word + " = new ~java.util.StringJoiner(" + sign + ");"); line(word + (sign == null ? ".append(" : ".add(") + one.code + ");"); return closed(null, place(m, word + ".toString()")); }
      boolean list = kind.equals("toList"); word = to != null ? to : fresh(list ? "list" : "set"); start = " = new ~java.util." + (list ? "ArrayList" : "HashSet") + "<>();"; line(word + ".add(" + one.code + ");"); String written = "~java.util." + (list ? "List" : "Set") + "<" + boxed(one.type) + ">"; before.add(d != null ? declared(d, written) + start : written + " " + word + start); return closed(null, d != null ? null : place(m, word));
    }
    boolean counts = name.equals("count"), sums = name.equals("sum"); if (d != null && (counts || sums || name.matches("(?:any|none|all)Match|find(?:First|Any)")) && isHeld(d)) { d = null; to = null; }
    if (counts || sums) { String kind = type.getName(); word = to != null ? to : fresh(counts ? "count" : "sum"); before.add((d != null ? declared(d, kind) : kind + " " + word) + " = " + (kind.equals("long") ? "0L" : kind.equals("double") ? "0.0" : "0") + ";"); line(counts ? word + "++;" : word + " += " + one.code + ";"); return closed(null, d != null ? null : place(m, word)); }
    if (name.matches("(?:any|none|all)Match")) {
      one = kept(one, own, name(one)); Item test = called(f, one, null); if (test == null || several && !answered) return null; boolean found = name.equals("anyMatch"); deeper("if (" + (name.equals("allMatch") ? negated(f, one, test) : test.code) + ")"); if (answered) { line("return " + found + ";"); return closed(null, "return " + !found + ";"); }
      word = to != null ? to : fresh(found ? "found" : "matches"); before.add((d != null ? declared(d, "boolean") : "boolean " + word) + " = " + !found + ";"); line(word + " = " + found + ";"); line("break;"); return closed(null, d != null ? null : place(m, word));
    }
    if (name.equals("findFirst") || name.equals("findAny")) {
      if (one.type.isPrimitive() || several && !answered) return null; String kind = "~java.util.Optional<" + i.type(one.type) + ">"; if (answered) { line("return ~java.util.Optional.of(" + one.code + ");"); return closed(null, "return ~java.util.Optional.empty();"); }
      word = to != null ? to : fresh("found"); before.add((d != null ? declared(d, kind) : kind + " " + word) + " = ~java.util.Optional.empty();"); line(word + " = ~java.util.Optional.of(" + one.code + ");"); line("break;"); return closed(null, d != null ? null : place(m, word));
    }
    return null;
  }
  private String negated(Expression f, Item one, Item test) { if (Code.bare(f) instanceof LambdaExpression l && l.getBody() instanceof Expression e && one.code.equals(wished(f))) return i.not(e); return test.rank < 14 ? "!(" + test.code + ")" : "!" + test.code; }
  /** "final List<String> all" as it was declared; a "var" gets the type it stands for. */
  private String declared(VariableDeclarationFragment d, String type) { VariableDeclarationStatement s = (VariableDeclarationStatement) d.getParent(); return s.getType().isVar() ? i.r.text(s.getStartPosition(), s.getType().getStartPosition()) + type + " " + d.getName() : i.r.text(s.getStartPosition(), Code.end(d.getName())); }
  /** A variable that a lambda or a class inside uses, or that is final, can't be changed in a loop. */
  private static boolean isHeld(VariableDeclarationFragment d) { IVariableBinding v = d.resolveBinding(); if (v == null || Modifier.isFinal(((VariableDeclarationStatement) d.getParent()).getModifiers())) return true; ASTNode own = Code.body(d); return own == null || Code.uses(own, v).stream().anyMatch(n -> Code.body(n) != own); }
  /** The statement with a name where the chain stood. */
  private String place(MethodInvocation m, String code) { return i.with(place, List.of(m), x -> code); }
  private String closed(String nothing, String after) {
    String level = i.indent(place); List<String> all = new ArrayList<>(); for (String s : before) all.add(level + s); all.addAll(open); while (depth > 0) { depth--; all.add(in() + "}"); } if (after != null) all.add(level + after); return String.join(end, all).substring(level.length());
  }
}
