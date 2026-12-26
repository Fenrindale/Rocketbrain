import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** "a ? b : c" and switch expressions: what all values share can stand once, and each value can have a statement of its own. */
final class FlowChoices {
  private final Report r; private final FlowCode c;
  FlowChoices(FlowCode code) { c = code; r = code.r; }

  // ---- One part differs ----

  private static final List<Expression> SAME = List.of();
  /** The one place where two expressions differ, as it stands in each. Nothing when they are the same, null when they differ altogether. */
  private static List<Expression> apart(Expression a, Expression b) {
    a = Code.bare(a); b = Code.bare(b); if (a == null || b == null) return null; if (FlowSame.isExactly(a, b)) return SAME; if (Common.before(a) != null && Common.before(b) != null) return isField(a, b) && !(Common.before(a) instanceof ThisExpression) && !(Common.before(b) instanceof ThisExpression) ? parts(List.of(Common.before(a)), List.of(Common.before(b))) : null; if (a.getNodeType() != b.getNodeType()) return null;
    if (a instanceof InfixExpression x && b instanceof InfixExpression y) {
      List<Expression> one = FlowCode.operands(x), two = FlowCode.operands(y); if (x.getOperator() != y.getOperator()) { if (one.size() > 2 || two.size() > 2 || FlowSame.turned(x.getOperator()) != y.getOperator()) return null; java.util.Collections.reverse(two); }
      if (FlowSame.isSwapped(x) && FlowSame.isSwapped(y)) { one.sort(ORDER); two.sort(ORDER); } return parts(one, two);
    }
    if (a instanceof PrefixExpression x && b instanceof PrefixExpression y) return x.getOperator() != y.getOperator() ? null : x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT ? within(x.getOperand(), y.getOperand()) : apart(x.getOperand(), y.getOperand());
    if (a instanceof PostfixExpression x && b instanceof PostfixExpression y) return x.getOperator() == y.getOperator() ? within(x.getOperand(), y.getOperand()) : null;
    if (a instanceof MethodInvocation x && b instanceof MethodInvocation y) return isSame(x, y) ? parts(all(receiver(x), x.arguments()), all(receiver(y), y.arguments())) : null;
    if (a instanceof SuperMethodInvocation x && b instanceof SuperMethodInvocation y) return isSame(x, y) && java.util.Objects.equals(String.valueOf(x.getQualifier()), String.valueOf(y.getQualifier())) ? parts(all(null, x.arguments()), all(null, y.arguments())) : null;
    if (a instanceof ClassInstanceCreation x && b instanceof ClassInstanceCreation y) return isSame(x, y) && x.getAnonymousClassDeclaration() == null && y.getAnonymousClassDeclaration() == null && Code.type(x) != null && Code.type(x).isEqualTo(Code.type(y)) ? parts(all(x.getExpression(), x.arguments()), all(y.getExpression(), y.arguments())) : null;
    if (a instanceof CastExpression x && b instanceof CastExpression y) return Code.type(x) != null && !isFunction(x.getExpression()) && !isFunction(y.getExpression()) && Code.type(x).isEqualTo(Code.type(y)) ? parts(List.of(x.getExpression()), List.of(y.getExpression())) : null;
    if (a instanceof Assignment x && b instanceof Assignment y) return x.getOperator() == y.getOperator() ? parts(List.of(x.getLeftHandSide(), x.getRightHandSide()), List.of(y.getLeftHandSide(), y.getRightHandSide())) : null;
    if (a instanceof ArrayAccess x && b instanceof ArrayAccess y) return FlowSame.isExactly(x.getArray(), y.getArray()) ? parts(List.of(x.getIndex()), List.of(y.getIndex())) : null;
    return a instanceof LambdaExpression x && b instanceof LambdaExpression y && x.parameters().size() == y.parameters().size() && only(x) != null && only(y) != null ? parts(List.of(only(x)), List.of(only(y))) : null;
  }
  /** The same for what "++" counts: a choice can stand in it, but not in its place. */
  private static List<Expression> within(Expression a, Expression b) { List<Expression> two = apart(a, b); return two == null || two != SAME && two.get(0) == Code.bare(a) ? null : two; }
  /** Two operands that can change places are compared kind by kind, and those of one kind by their text. */
  private static final java.util.Comparator<Expression> ORDER = java.util.Comparator.<Expression, String>comparing(e -> kind(Code.bare(e))).thenComparing(e -> Code.bare(e).toString());
  private static String kind(Expression e) {
    return switch (e) { case ArrayAccess a -> "a"; case Assignment a -> "b"; case InfixExpression i -> FlowCode.operands(i).size() > 2 ? "m" : "c"; case TypeLiteral t -> "d"; case ConditionalExpression c -> "e"; case InstanceofExpression i -> "f"; case PatternInstanceofExpression i -> "f"; case LambdaExpression l -> "g"; case MethodInvocation m -> "i"; case SuperMethodInvocation m -> "i"; case MethodReference m -> "j";
      case ClassInstanceCreation c -> "k"; case ArrayCreation c -> "k"; case PostfixExpression p -> "n"; case PrefixExpression p -> "o"; case Name n -> "p"; case FieldAccess f -> "p"; case SuperFieldAccess f -> "p"; case SwitchExpression s -> "r"; case ThisExpression t -> "s"; case CastExpression c -> "t"; default -> "h"; };
  }
  private static boolean isFunction(Expression e) { return Code.bare(e) instanceof LambdaExpression || Code.bare(e) instanceof MethodReference; }
  /** What a lambda does, when that is one expression. */
  private static Expression only(LambdaExpression l) { return l.getBody() instanceof Expression e ? e : ((Block) l.getBody()).statements().size() == 1 ? Code.expression((Statement) ((Block) l.getBody()).statements().get(0)) : null; }
  /** Whether a part of the second value means the same in the first one: a parameter of a lambda must have the same name there. */
  private static boolean isKnown(ASTNode one, ASTNode two) {
    boolean[] fits = { true }; two.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) {
      LambdaExpression a = Code.around(one, LambdaExpression.class), b = Code.around(two, LambdaExpression.class); IVariableBinding v = Code.variable(s); for (; a != null && b != null && a != b && v != null; a = Code.around(a, LambdaExpression.class), b = Code.around(b, LambdaExpression.class))
        for (int i = 0; i < b.parameters().size(); i++) if (v.isEqualTo(((VariableDeclaration) b.parameters().get(i)).resolveBinding())) fits[0] &= ((VariableDeclaration) a.parameters().get(i)).getName().getIdentifier().equals(v.getName()); return false;
    } }); return fits[0];
  }
  /** The object that a method is asked of, when it is another one. */
  private static Expression receiver(MethodInvocation m) { return m.getExpression() instanceof ThisExpression || Modifier.isStatic(m.resolveMethodBinding().getModifiers()) ? null : m.getExpression(); }
  private static boolean isSame(ASTNode a, ASTNode b) { IMethodBinding x = Code.method(a), y = Code.method(b); return x != null && y != null && x.isEqualTo(y); }
  private static boolean isField(Expression a, Expression b) { IVariableBinding x = Code.variable(a), y = Code.variable(b); return x != null && y != null && x.isEqualTo(y) && !Modifier.isStatic(x.getModifiers()); }
  private static List<Expression> all(Expression first, List<?> more) { List<Expression> all = new ArrayList<>(); if (first != null) all.add(first); for (Object one : more) all.add((Expression) one); return all; }
  private static List<Expression> parts(List<Expression> a, List<Expression> b) {
    if (a.size() != b.size()) return null; List<Expression> found = SAME;
    for (int i = 0; i < a.size(); i++) { List<Expression> own = apart(a.get(i), b.get(i)); if (own == SAME) continue; if (found != SAME) return null; found = own == null ? List.of(Code.bare(a.get(i)), Code.bare(b.get(i))) : own; } return found;
  }

  /** c ? f(a, 1) : f(b, 1) */
  private void push(ConditionalExpression n) {
    if (!r.on("ConditionalCanBePushedInsideExpression")) return; Expression yes = n.getThenExpression(), no = n.getElseExpression(); List<Expression> two = apart(yes, no); if (two == null || two == SAME) return;
    Expression own = two.get(0), test = n.getExpression(); ASTNode hole = Code.outmost(own); Report.Problem p = r.add("ConditionalCanBePushedInsideExpression", n, "Both values differ only in '" + r.text(own) + "' and '" + r.text(two.get(1)) + "'"); if ((Code.bare(yes) instanceof MethodInvocation m ? m.arguments() : Code.bare(yes) instanceof SuperMethodInvocation s ? s.arguments() : List.of()).equals(List.of(hole)) && r.value("ConditionalCanBePushedInsideExpression.ignoreSingleArgument", "true").equals("true")) p.offered();
    if (isTarget(hole) || !fits(n, test, own, two.get(1))) return;
    String text = r.text(yes.getStartPosition(), hole.getStartPosition()) + FlowCode.wrapped(hole, FlowCode.CHOICE, c.text(test, FlowCode.OR) + " ? " + c.text(own, FlowCode.CHOICE) + " : " + c.text(two.get(1), FlowCode.CHOICE)) + r.text(Code.end(hole), Code.end(yes));
    c.swap(p, "Push conditional expression inside branch", n, FlowCode.wrapped(n, FlowCode.rank(yes), text), test, yes, two.get(1));
  }

  /** A value is set to a variable, not to a choice of two. */
  private static boolean isTarget(ASTNode hole) { return hole.getLocationInParent() == Assignment.LEFT_HAND_SIDE_PROPERTY; }
  /** Whether a choice can stand at a place in the first value. */
  private static boolean fits(Expression n, Expression test, Expression own, Expression other) { return Code.around(own, LambdaExpression.class) == Code.around(n, LambdaExpression.class) || isSettled(test) && isKnown(own, other); }
  /** A lambda may only use a variable that is never set again. */
  private static boolean isSettled(Expression e) { boolean[] fits = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName s) { IVariableBinding v = Code.variable(s); fits[0] &= v == null || v.isField() || Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal(); return false; } }); return fits[0]; }
  /** The values of a switch with arrows: those of its "yield" too. Null when a branch gives none. */
  private static List<Expression> values(ASTNode n, List<?> statements) {
    List<Expression> all = new ArrayList<>(); boolean whole = n instanceof SwitchExpression;
    for (Object item : statements) {
      if (item instanceof SwitchCase k) { if (!k.isSwitchLabeledRule()) return null; } else if (whole) ((ASTNode) item).accept(new ASTVisitor() {
        @Override public boolean visit(YieldStatement s) { all.add(s.getExpression()); return false; } @Override public boolean visit(SwitchExpression s) { return false; } @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; }
      }); else if (item instanceof ExpressionStatement s) all.add(s.getExpression()); else if (item instanceof YieldStatement s && s.isImplicit()) all.add(s.getExpression()); else if (!(item instanceof ThrowStatement)) return null;
    } return all;
  }
  /** Whether each value has a branch. Only then can a switch without a result become one with a result. */
  private static boolean isComplete(SwitchStatement n) {
    java.util.Set<String> left = new java.util.HashSet<>(); ITypeBinding t = Code.type(n.getExpression()); if (t != null && t.isEnum()) for (IVariableBinding v : t.getDeclaredFields()) if (v.isEnumConstant()) left.add(v.getName());
    boolean whole = false; for (Object one : n.statements()) if (one instanceof SwitchCase k) { whole |= k.isDefault(); for (Object e : k.expressions()) { whole |= e instanceof CaseDefaultExpression; if (e instanceof Name name) whole |= left.remove(name instanceof QualifiedName q ? q.getName().getIdentifier() : name.toString()) && left.isEmpty(); } } return whole;
  }
  void push(ASTNode n, List<?> statements) {
    if (!r.on("SwitchExpressionCanBePushedDown") || n instanceof SwitchStatement s && !isComplete(s)) return; List<Expression> all = values(n, statements); if (all == null || all.size() < 2) return; Expression first = all.get(0), hole = null; List<Expression> own = new ArrayList<>(all);
    for (int i = 1; i < all.size(); i++) { List<Expression> two = apart(first, all.get(i)); if (two == null || two != SAME && hole != null && hole != two.get(0)) return; if (two != SAME) { hole = two.get(0); own.set(i, two.get(1)); } else own.set(i, null); } if (hole == null) return;
    own.set(0, hole); int at = n.getStartPosition(); StringBuilder text = new StringBuilder(); for (int i = 0; i < all.size(); i++) { text.append(r.text(at, all.get(i).getStartPosition())).append(r.text(own.get(i) == null ? hole : own.get(i))); at = Code.end(all.get(i)); } text.append(r.text(at, Code.end(n)));
    ASTNode out = Code.outmost(hole); String made = r.text(first.getStartPosition(), out.getStartPosition()) + FlowCode.wrapped(out, FlowCode.PREFIX, text.toString()) + r.text(Code.end(out), Code.end(first)); at = n.getStartPosition();
    Report.Problem p = r.add("SwitchExpressionCanBePushedDown", at, at + 6, "The branches differ only in one part: the 'switch' can stand there"); if (isTarget(out)) return; Expression test = n instanceof SwitchExpression e ? e.getExpression() : ((SwitchStatement) n).getExpression(); for (Expression one : own) if (one != null && Code.around(hole, LambdaExpression.class) != Code.around(n, LambdaExpression.class) && !(isSettled(test) && isKnown(hole, one))) return;
    p.fix("Push down 'switch' expression", n, n instanceof Statement ? made + ";" : FlowCode.wrapped(n, FlowCode.rank(first), made));
  }

  // ---- An 'if' for each value ----

  void choice(ConditionalExpression n) { push(n); if (r.on("ConditionalExpression")) new Split(n).report(); }

  private interface Frame { String of(String value, int rank); }
  private record Step(InfixExpression.Operator by, List<Expression> before) { boolean isAnd() { return by == InfixExpression.Operator.CONDITIONAL_AND; } }
  /** Writes the code around a ?: once for each of its values. */
  private final class Split {
    // The ?: around that have this one among their values, the outmost first, and the conditions that "&&" and "||" ask before it.
    private final List<ConditionalExpression> chain = new ArrayList<>(); private final List<Step> steps = new ArrayList<>(); private final ConditionalExpression n;
    // The code that is written twice, the condition or the result in it, and the part of that which is left behind the steps.
    private ASTNode at, hole; private Expression root, rest; private int from, to, deep; private boolean jumps, blocks; private String first = "", last = "";
    Split(ConditionalExpression n) { this.n = n; }

    void report() {
      ASTNode in = Code.outmost(n).getParent(); if (r.on("ConditionalExpression.ignoreSimpleAssignmentsAndReturns") && (in instanceof Assignment || in instanceof VariableDeclaration || in instanceof ReturnStatement || in instanceof LambdaExpression)) return;
      if (!find()) { if (r.value("ConditionalExpression.ignoreExpressionContext", "true").equals("false")) r.add("ConditionalExpression", n, "A '?:' that an 'if' could say in more lines"); return; }
      Report.Problem p = r.add("ConditionalExpression", n, "The '?:' can be an 'if'"); if (!isSafe()) return;
      ASTNode old = at instanceof LambdaExpression l ? l.getBody() : at; while (old.getParent() instanceof LabeledStatement up) old = up; int start = old.getStartPosition(), end = Code.end(old); String label = old == at || old instanceof Expression ? "" : r.text(start, at.getStartPosition());
      boolean alone = old instanceof Expression || old instanceof Statement s && !FlowCode.isListed(s); if (alone) deep++; Statement body = Code.loopBody(at); Frame frame = frame(); if (frame == null) return;
      String text = c.ahead(start, start, root != null && at instanceof Statement ? Code.end(root) : body != null ? body.getStartPosition() : end) + first + build(0, deep, (value, rank) -> label + frame.of(value, rank)) + last; int tail = alone && old instanceof Statement ? c.tail(old) : end;
      p.fix("Replace with 'if' statement", start, tail, alone ? "{" + line(1) + text + r.text(end, tail) + line(0) + "}" : text);
    }
    private String line(int more) { int start = at.getStartPosition(); return r.line(start) + c.step(start).repeat(more); }

    /** Looks for the statement, the lambda or the field around, and whether an 'if' can stand there. */
    private boolean find() {
      chain.add(n); ASTNode part = n, up = n.getParent(); int later = 0;
      for (; up != null && !(up instanceof Statement) && !(up instanceof BodyDeclaration) && !(up instanceof LambdaExpression); part = up, up = up.getParent()) {
        if (up instanceof Annotation) return false; if (up instanceof InfixExpression i && FlowCode.rank(i) >= FlowCode.AND && i.getLeftOperand() != part) later++; if (up instanceof ConditionalExpression outer && outer.getExpression() != part) chain.add(0, outer);
      }
      at = up; hole = Code.outmost(chain.get(0)); if (at == null || !hasRoom(part) || chain.size() > 1 && !isDirect()) return false; if (root == null) return later == 0; rest = Code.bare(root); from = rest.getStartPosition(); to = Code.end(rest);
      while (rest instanceof InfixExpression i && FlowCode.rank(i) >= FlowCode.AND) {
        List<Expression> all = FlowCode.operands(i); int own = 0; while (own < all.size() - 1 && Code.end(all.get(own)) <= n.getStartPosition()) own++; if (own == 0) break; steps.add(new Step(i.getOperator(), all.subList(0, own)));
        if (own < all.size() - 1) { from = all.get(own).getStartPosition(); break; } rest = Code.bare(all.get(own)); from = rest.getStartPosition(); to = Code.end(rest);
      }
      if (rest == chain.get(0)) { from = hole.getStartPosition(); to = Code.end(hole); }
      return later == steps.size() && (later == 0 || !(at instanceof IfStatement i && i.getElseStatement() != null) && (!(at instanceof IfStatement || at instanceof WhileStatement) || steps.stream().allMatch(Step::isAnd)));
    }
    /** One among the values of another: that one has to be the whole value of a variable or a result. */
    private boolean isDirect() {
      for (int i = 1; i < chain.size() - 1; i++) if (Code.outmost(chain.get(i)).getParent() != chain.get(i - 1)) return false; ASTNode up = hole.getParent();
      return up instanceof VariableDeclarationFragment || up == at && !(up instanceof IfStatement || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation || up instanceof EnumConstantDeclaration || Code.isLoop(up)) || up instanceof Assignment a && a.getRightHandSide() == hole && a.getParent() == at;
    }
    private boolean hasRoom(ASTNode part) {
      if (at instanceof LambdaExpression l) { root = part == l.getBody() ? (Expression) part : null; return root != null; } if (at instanceof ReturnStatement s) { root = s.getExpression(); return true; } if (at instanceof IfStatement s) { root = s.getExpression(); return true; } if (at instanceof WhileStatement s) { root = s.getExpression(); return true; }
      if (at instanceof ForStatement s) return s.initializers().size() == 1 && s.initializers().contains(part) && !(part instanceof VariableDeclarationExpression d && d.fragments().size() > 1); if (at instanceof VariableDeclarationStatement s) return s.fragments().get(0) == part; if (at instanceof TryStatement s) return s.resources().contains(part);
      if (at instanceof FieldDeclaration f) return !(f.getParent() instanceof TypeDeclaration t && t.isInterface() || f.getParent() instanceof AnnotationTypeDeclaration);
      return at instanceof ExpressionStatement || at instanceof ThrowStatement || at instanceof YieldStatement || at instanceof EnhancedForStatement || at instanceof ConstructorInvocation || at instanceof SuperConstructorInvocation || at instanceof EnumConstantDeclaration;
    }
    /** Two kinds of numbers become one in a ?:. Where nothing else asks for a kind, the values alone would mean something else. */
    private boolean isSafe() {
      ITypeBinding yes = Code.type(n.getThenExpression()), no = Code.type(n.getElseExpression()), wanted = Code.outmost(n).getParent() instanceof VariableDeclaration v && v.resolveBinding() != null ? v.resolveBinding().getType() : Code.wanted(n); if (yes == null || no == null) return false;
      if (Code.isNumber(yes) && Code.isNumber(no) && !yes.isEqualTo(no) && !(wanted != null && wanted.isPrimitive())) return false; StructuralPropertyDescriptor role = Code.outmost(n).getLocationInParent();
      return !(Code.isNull(n.getThenExpression()) || Code.isNull(n.getElseExpression())) || role != MethodInvocation.EXPRESSION_PROPERTY && role != FieldAccess.EXPRESSION_PROPERTY && role != ArrayAccess.ARRAY_PROPERTY;
    }

    /** What is written around each value. Null where a second statement doesn't help. */
    private Frame frame() {
      int start = at.getStartPosition(), end = Code.end(at), left = hole.getStartPosition(), right = Code.end(hole);
      if (at instanceof VariableDeclarationStatement s) return local(s); if (at instanceof FieldDeclaration f) return field(f); if (at instanceof LambdaExpression l) { IMethodBinding m = Code.single(l.resolveTypeBinding()); if (m == null) return null; if (Code.isPrimitive(m.getReturnType(), "void")) return (value, rank) -> behind(value) + ";"; }
      if (at instanceof LambdaExpression || at instanceof ReturnStatement) { jumps = true; for (Step s : steps) first += "if (" + (s.isAnd() ? c.not(s.before(), s.by()) : text(s)) + ") return " + !s.isAnd() + ";" + line(deep); return (value, rank) -> "return " + behind(value) + ";"; }
      if (at instanceof IfStatement) { blocks = true; for (Step s : steps) { last = line(deep) + "}" + last; first += "if (" + text(s) + ") {" + line(++deep); } String then = r.text(Code.end(root), end); return (value, rank) -> "if (" + behind(value) + then; }
      if (at instanceof WhileStatement s) {
        blocks = true; StringBuilder asked = new StringBuilder(); for (Step one : steps) asked.append(asked.isEmpty() ? "" : " && ").append(text(one)); first = "while (" + (asked.isEmpty() ? "true" : asked) + ") {" + line(++deep); String body = s.getBody() instanceof Block b ? r.text(b.getStartPosition() + 1, Code.end(b) - 1).strip() : r.text(s.getBody());
        last = (body.isEmpty() ? "" : line(deep) + body) + line(deep - 1) + "}"; return (value, rank) -> "if (" + ((rest == chain.get(0) ? rank : FlowCode.rank(rest)) > FlowCode.PREFIX ? "!(" + behind(value) + ")" : "!" + behind(value)) + ") break;";
      }
      if (at instanceof ForStatement || at instanceof EnhancedForStatement) { blocks = isOpen(Code.loopBody(at)); return (value, rank) -> c.plain(start, left) + value + r.text(right, end); }
      // What stands behind the arrow of a switch statement gives no value.
      boolean plain = at instanceof ExpressionStatement || at.getParent() instanceof SwitchStatement && at instanceof YieldStatement y && y.isImplicit(); jumps = !plain && (at instanceof ThrowStatement || at instanceof YieldStatement); if (!plain && !jumps) return null; String word = !plain && at instanceof YieldStatement y && y.isImplicit() ? "yield " : ""; return (value, rank) -> word + c.plain(start, left) + value + c.plain(right, end);
    }
    /** An "else" behind such a statement would belong to an 'if' in it. */
    private static boolean isOpen(Statement s) { return s instanceof IfStatement i ? i.getElseStatement() == null || isOpen(i.getElseStatement()) : s instanceof LabeledStatement l ? isOpen(l.getBody()) : s != null && Code.loopBody(s) != null && !(s instanceof DoStatement) && isOpen(Code.loopBody(s)); }
    private String text(Step s) { return r.text(s.before().get(0).getStartPosition(), Code.end(s.before().get(s.before().size() - 1))); }
    private String behind(String value) { return c.plain(from, hole.getStartPosition()) + value + c.plain(Code.end(hole), to); }

    private Frame local(VariableDeclarationStatement s) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) s.fragments().get(0); IVariableBinding v = f.resolveBinding(); if (v == null) return null; for (Object other : s.fragments()) if (other != f && !Code.uses((ASTNode) other, v).isEmpty()) return null;
      Type type = s.getType(); String own = type.isVar() ? FlowCode.type(v.getType()) : r.text(type); if (own == null) return null; first = c.plain(s.getStartPosition(), type.getStartPosition()) + own + c.plain(Code.end(type), named(f)) + c.plain(Code.end(f), Code.end(s)) + line(deep); return set(f, v);
    }
    private Frame field(FieldDeclaration d) {
      VariableDeclarationFragment f = Code.around(chain.get(0), VariableDeclarationFragment.class); IVariableBinding v = f == null ? null : f.resolveBinding(); if (v == null || f.getParent() != d || v.getConstantValue() != null) return null; List<?> all = d.fragments(); int place = all.indexOf(f), start = d.modifiers().isEmpty() ? d.getType().getStartPosition() : ((ASTNode) d.modifiers().get(0)).getStartPosition(); String own = r.text(start, Code.end(d.getType())) + " ";
      first = r.text(d.getStartPosition(), start) + (place == 0 ? "" : own + r.text(((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(place - 1))) + ";" + line(0)) + own + r.text(f.getStartPosition(), named(f)) + ";" + line(0) + (Modifier.isStatic(d.getModifiers()) ? "static {" : "{") + line(++deep);
      last = line(0) + "}" + (place == all.size() - 1 ? "" : line(0) + own + r.text(((ASTNode) all.get(place + 1)).getStartPosition(), Code.end(d))); return set(f, v);
    }
    private int named(VariableDeclarationFragment f) { List<?> dimensions = f.extraDimensions(); return Code.end(dimensions.isEmpty() ? f.getName() : (ASTNode) dimensions.get(dimensions.size() - 1)); }
    private Frame set(VariableDeclarationFragment f, IVariableBinding v) {
      Expression value = f.getInitializer(); String made = value instanceof ArrayInitializer ? FlowCode.type(v.getType()) : ""; if (made == null) return null; String own = f.getName() + " = " + (made.isEmpty() ? "" : "new " + made + " ");
      return (one, rank) -> own + c.plain(value.getStartPosition(), hole.getStartPosition()) + one + c.plain(Code.end(hole), Code.end(value)) + ";";
    }

    /** The 'if' of one ?: of the chain. */
    private String build(int number, int in, Frame frame) {
      ConditionalExpression own = chain.get(number); Expression yes = own.getThenExpression(), no = own.getElseExpression(); String test = "if (" + plain(Code.bare(own.getExpression())) + ") ", one, two; boolean both = blocks;
      if (number == chain.size() - 1) { one = value(number, yes, false, frame); two = value(number, no, false, frame); if (!both) return test + one + line(in) + (jumps ? "" : "else ") + two; }
      else { boolean inYes = Code.end(yes) >= Code.end(n) && yes.getStartPosition() <= n.getStartPosition(); String inner = build(number + 1, in + 1, frame), other = value(number, inYes ? no : yes, true, frame); one = inYes ? inner : other; two = inYes ? other : inner; }
      String lead = test + "{" + line(in + 1) + one + line(in) + "}"; return at instanceof IfStatement i && steps.isEmpty() && Code.leaves(i) ? lead + line(in) + two : lead + " else {" + line(in + 1) + two + line(in) + "}";
    }
    private String plain(ASTNode e) { return c.plain(e.getStartPosition(), Code.end(e)); }
    /** The whole code with this value in the place of a ?: of the chain. */
    private String value(int number, Expression e, boolean whole, Frame frame) {
      String text = plain(whole ? e : Code.bare(e)); int rank = whole ? FlowCode.rank(e) : FlowCode.rank(Code.bare(e));
      for (int i = number; i > 0; i--) {
        ASTNode gap = Code.outmost(chain.get(i)); ConditionalExpression up = chain.get(i - 1); Expression branch = up.getThenExpression().getStartPosition() <= gap.getStartPosition() && Code.end(up.getThenExpression()) >= Code.end(gap) ? up.getThenExpression() : up.getElseExpression(); if (branch == gap) continue; branch = Code.bare(branch);
        text = c.plain(branch.getStartPosition(), gap.getStartPosition()) + placed(gap, rank, text) + c.plain(Code.end(gap), Code.end(branch)); rank = FlowCode.rank(branch);
      }
      String cast = number == 0 ? cast(e) : null; if (cast != null) { text = "(" + cast + ") " + (rank > FlowCode.CAST ? "(" + text + ")" : text); rank = FlowCode.CAST; } return frame.of(placed(hole, rank, text), rank);
    }
    /** In parentheses if it needs them. A minus behind another keeps its distance. */
    private String placed(ASTNode old, int rank, String text) { text = FlowCode.wrapped(old, rank, text); char sign = text.charAt(0); return (sign == '-' || sign == '+') && r.text.charAt(old.getStartPosition() - 1) == sign ? " " + text : text; }
    /** The type of the parameter that a value goes to, when the value alone could mean another method with this name. */
    private String cast(Expression e) {
      ASTNode call = hole.getParent(); IMethodBinding m = call instanceof MethodInvocation i ? i.resolveMethodBinding() : call instanceof SuperMethodInvocation i ? i.resolveMethodBinding() : call instanceof ClassInstanceCreation i ? i.resolveConstructorBinding() : null; if (m == null || Code.type(e) == null) return null;
      List<ITypeBinding> given = new ArrayList<>(); List<?> all = call instanceof MethodInvocation i ? i.arguments() : call instanceof SuperMethodInvocation i ? i.arguments() : ((ClassInstanceCreation) call).arguments(); int at = all.indexOf(hole); if (at < 0) return null; for (Object one : all) given.add(Code.type((Expression) one)); if (given.contains(null)) return null;
      boolean open = m.isVarargs() && !fits(m, given, false, false); ITypeBinding in = call instanceof MethodInvocation i && i.getExpression() != null && Code.type(i.getExpression()) != null ? Code.type(i.getExpression()) : m.getDeclaringClass(); given.set(at, Code.type(e)); if (!isUnclear(in, m, given, open)) return null;
      ITypeBinding[] own = m.getParameterTypes(); ITypeBinding to = open && at >= own.length - 1 ? own[own.length - 1].getComponentType() : own[at]; return !Code.isNull(e) || !to.isPrimitive() ? FlowCode.type(to) : switch (to.getName()) { case "int" -> "Integer"; case "char" -> "Character"; default -> Character.toUpperCase(to.getName().charAt(0)) + to.getName().substring(1); };
    }
    private static boolean isUnclear(ITypeBinding in, IMethodBinding m, List<ITypeBinding> given, boolean open) {
      if (in == null) return false; IMethodBinding own = m.getMethodDeclaration(); boolean exact = !open && fits(own, given, false, true); for (IMethodBinding other : in.getErasure().getDeclaredMethods()) {
        if (!other.getName().equals(own.getName()) || other.isConstructor() != own.isConstructor() || other.isEqualTo(own) || own.overrides(other) || other.overrides(own)) continue; if (fits(other, given, false, exact) && (open || !isNarrower(own, other, given.size(), false)) || open && other.isVarargs() && fits(other, given, true, false) && !isNarrower(own, other, given.size(), true)) return true;
      } if (m.isConstructor()) return false; for (ITypeBinding up : in.getInterfaces()) if (isUnclear(up, m, given, open)) return true; return isUnclear(in.getSuperclass(), m, given, open);
    }
    /** Whether a call can mean this method. Open: the last parameter of "f(int... all)" takes the values one by one. Exact: no plain value becomes an object, or the other way round. */
    private static boolean fits(IMethodBinding m, List<ITypeBinding> given, boolean open, boolean exact) {
      int count = m.getParameterTypes().length; if (open ? given.size() < count - 1 : given.size() != count) return false;
      for (int i = 0; i < given.size(); i++) { ITypeBinding t = given.get(i), to = parameter(m, i, open); if (t.isNullType() ? to.isPrimitive() : exact ? !t.getErasure().isSubTypeCompatible(to) : !t.getErasure().isAssignmentCompatible(to)) return false; } return true;
    }
    private static ITypeBinding parameter(IMethodBinding m, int i, boolean open) { ITypeBinding[] all = m.getParameterTypes(); return (open && i >= all.length - 1 ? all[all.length - 1].getComponentType() : all[i]).getErasure(); }
    /** Whether each parameter of a method also fits the other one. Then the call takes the first. */
    private static boolean isNarrower(IMethodBinding m, IMethodBinding other, int count, boolean open) { for (int i = 0; i < count; i++) if (!parameter(m, i, open).isSubTypeCompatible(parameter(other, i, open))) return false; return true; }
  }
}
