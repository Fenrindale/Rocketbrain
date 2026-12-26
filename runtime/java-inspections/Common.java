import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.compiler.IProblem;
import org.eclipse.jdt.core.dom.*;

/** What several groups of inspections ask about an expression and the variables in it. The classes with the questions of one group add theirs. */
class Common {
  // How tightly an expression holds together: the smaller, the tighter.
  static final int PREFIX = 2, CAST = 3, TIMES = 4, PLUS = 5, SHIFT = 6, COMPARE = 7, EQUAL = 8, AND = 12, OR = 13, CHOICE = 14, SET = 15;
  private static final Map<InfixExpression.Operator, Integer> RANKS = Map.ofEntries(Map.entry(InfixExpression.Operator.TIMES, TIMES), Map.entry(InfixExpression.Operator.DIVIDE, TIMES), Map.entry(InfixExpression.Operator.REMAINDER, TIMES), Map.entry(InfixExpression.Operator.PLUS, PLUS), Map.entry(InfixExpression.Operator.MINUS, PLUS),
    Map.entry(InfixExpression.Operator.LEFT_SHIFT, SHIFT), Map.entry(InfixExpression.Operator.RIGHT_SHIFT_SIGNED, SHIFT), Map.entry(InfixExpression.Operator.RIGHT_SHIFT_UNSIGNED, SHIFT), Map.entry(InfixExpression.Operator.EQUALS, EQUAL), Map.entry(InfixExpression.Operator.NOT_EQUALS, EQUAL),
    Map.entry(InfixExpression.Operator.AND, 9), Map.entry(InfixExpression.Operator.XOR, 10), Map.entry(InfixExpression.Operator.OR, 11), Map.entry(InfixExpression.Operator.CONDITIONAL_AND, AND), Map.entry(InfixExpression.Operator.CONDITIONAL_OR, OR));
  static int rank(InfixExpression.Operator o) { return RANKS.getOrDefault(o, COMPARE); }
  static int rank(ASTNode e) {
    return e instanceof InfixExpression i ? rank(i.getOperator()) : e instanceof PostfixExpression ? 1 : e instanceof PrefixExpression || e instanceof SwitchExpression ? PREFIX : e instanceof CastExpression ? CAST : e instanceof InstanceofExpression || e instanceof PatternInstanceofExpression ? COMPARE
      : e instanceof ConditionalExpression ? CHOICE : e instanceof Assignment ? SET : e instanceof LambdaExpression ? SET + 1 : 0;
  }
  /** Whether an expression of this rank needs parentheses where another stands. */
  static boolean needs(ASTNode old, int rank) {
    ASTNode up = old.getParent(); StructuralPropertyDescriptor role = old.getLocationInParent();
    if (up instanceof InfixExpression i) return rank > rank(i.getOperator()) || rank == rank(i.getOperator()) && role != InfixExpression.LEFT_OPERAND_PROPERTY;
    if (up instanceof PrefixExpression) return rank > PREFIX; if (up instanceof CastExpression) return rank > CAST; if (up instanceof PostfixExpression) return rank > 0; if (role == InstanceofExpression.LEFT_OPERAND_PROPERTY || role == PatternInstanceofExpression.LEFT_OPERAND_PROPERTY) return rank >= COMPARE;
    if (role == ConditionalExpression.EXPRESSION_PROPERTY) return rank >= CHOICE; if (up instanceof ConditionalExpression) return rank > CHOICE;
    return rank > 0 && (role == MethodInvocation.EXPRESSION_PROPERTY || role == QualifiedName.QUALIFIER_PROPERTY || role == FieldAccess.EXPRESSION_PROPERTY || role == ArrayAccess.ARRAY_PROPERTY || role == ExpressionMethodReference.EXPRESSION_PROPERTY || role == ClassInstanceCreation.EXPRESSION_PROPERTY);
  }
  static String wrapped(ASTNode old, int rank, String text) { return needs(old, rank) ? "(" + text + ")" : text; }
  /** An expression without its parentheses, or in one pair when it holds together less than that. */
  static String text(Report r, Expression e, int most) { e = Code.bare(e); return rank(e) > most ? "(" + r.text(e) + ")" : r.text(e); }

  /** All that one operator holds together, from the left: a + b + c has three operands, however the parser builds it. */
  static List<Expression> operands(InfixExpression e) {
    List<Expression> found = new ArrayList<>();
    for (;; e = (InfixExpression) e.getLeftOperand()) {
      for (int i = e.extendedOperands().size(); --i >= 0; ) found.add((Expression) e.extendedOperands().get(i));
      found.add(e.getRightOperand()); if (e.getLeftOperand() instanceof InfixExpression left && left.getOperator() == e.getOperator()) continue;
      found.add(e.getLeftOperand()); java.util.Collections.reverse(found); return found;
    }
  }
  static boolean is(ASTNode e, InfixExpression.Operator o) { return e instanceof InfixExpression i && i.getOperator() == o; }
  /** Whether an expression is only the beginning of a longer chain. */
  static boolean isPart(Expression e) { return e instanceof InfixExpression i && is(e.getParent(), i.getOperator()) && e.getLocationInParent() == InfixExpression.LEFT_OPERAND_PROPERTY; }
  /** The operands as the parser has them, chains among them left whole. */
  static List<Expression> parts(InfixExpression e) { List<Expression> all = new ArrayList<>(List.of(e.getLeftOperand(), e.getRightOperand())); for (Object more : e.extendedOperands()) all.add((Expression) more); return all; }
  static boolean isNot(ASTNode e) { return e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT; }
  /** The other way round for swapped sides: "<" becomes ">". */
  static String mirrored(String sign) { return switch (sign) { case "<" -> ">"; case ">" -> "<"; case "<=" -> ">="; case ">=" -> "<="; default -> sign; }; }
  /** What an "instanceof" of either kind asks about. */
  static Expression tested(ASTNode e) { return e instanceof InstanceofExpression i ? i.getLeftOperand() : ((PatternInstanceofExpression) e).getLeftOperand(); }
  static boolean isChoice(InfixExpression x) { return x.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || x.getOperator() == InfixExpression.Operator.CONDITIONAL_OR; }
  @SuppressWarnings("unchecked") static List<Expression> arguments(ASTNode n) {
    return n instanceof MethodInvocation m ? m.arguments() : n instanceof SuperMethodInvocation s ? s.arguments() : n instanceof ClassInstanceCreation c ? c.arguments() : n instanceof ConstructorInvocation t ? t.arguments()
      : n instanceof SuperConstructorInvocation u ? u.arguments() : n instanceof EnumConstantDeclaration e ? e.arguments() : List.of();
  }
  static boolean isDiamond(ASTNode call) { return call instanceof ClassInstanceCreation c && c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty(); }
  /** Whether an expression can be a statement of its own. */
  static boolean isStatement(Expression e) {
    return e instanceof MethodInvocation || e instanceof SuperMethodInvocation || e instanceof ClassInstanceCreation || e instanceof Assignment || e instanceof PostfixExpression
      || e instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT);
  }
  static Expression uncast(Expression e) { for (e = Code.bare(e); e instanceof CastExpression c; e = Code.bare(c.getExpression())) { } return e; }

  /** Whether a place is another one or stands in it. */
  static boolean isIn(ASTNode n, ASTNode whole) { for (; n != null; n = n.getParent()) if (n == whole) return true; return false; }
  /** The class whose "this" is meant at a place, or null. */
  static ITypeBinding owner(ASTNode n) { for (ASTNode up = n; up != null; up = up.getParent()) { if (up instanceof AbstractTypeDeclaration t) return t.resolveBinding(); if (up instanceof AnonymousClassDeclaration a) return a.resolveBinding(); } return null; }
  /** Every field of such a type is a public constant. */
  static boolean isInterface(ASTNode n) { return n instanceof TypeDeclaration t && t.isInterface() || n instanceof AnnotationTypeDeclaration; }
  static Statement first(MethodDeclaration n) { return n.getBody() == null || n.getBody().statements().isEmpty() ? null : (Statement) n.getBody().statements().get(0); }
  /** Whether "true" is written there. */
  static boolean isAlways(Expression e) { return Code.bare(e) instanceof BooleanLiteral b && b.booleanValue(); }
  /** Whether a statement stands right behind the arrow of a switch. */
  static boolean isRule(List<?> all, ASTNode at) { int i = all.indexOf(at); return i > 0 && all.get(i - 1) instanceof SwitchCase c && c.isSwitchLabeledRule(); }
  /** The parser takes "case 1 -> a();" for a "yield", also in a switch that has no value. */
  static boolean isArm(ASTNode n) { return n instanceof YieldStatement y && y.isImplicit() && n.getParent() instanceof SwitchStatement; }
  /** The one statement that a body has, be it in braces. */
  static Statement only(Statement s) { return s instanceof Block b ? b.statements().size() == 1 ? (Statement) b.statements().get(0) : null : s; }

  /** The declaration of a variable in this file, null for one of another file. */
  static VariableDeclaration declaration(Report r, IVariableBinding v) { return v != null && r.unit.findDeclaringNode(v) instanceof VariableDeclaration d ? d : null; }
  static boolean isLocal(IVariableBinding v) { return v != null && !v.isField(); }
  /** The name of a variable, of a class or of a field of something. */
  static boolean isReference(Expression e) { return e instanceof Name || e instanceof FieldAccess || e instanceof SuperFieldAccess; }
  static SimpleName named(ASTNode n) { return n instanceof SimpleName s ? s : n instanceof QualifiedName q ? q.getName() : n instanceof FieldAccess f ? f.getName() : null; }
  static String last(Name n) { return n instanceof QualifiedName q ? q.getName().getIdentifier() : ((SimpleName) n).getIdentifier(); }
  /** What stands before the dot of a field. */
  static Expression before(Expression e) { return e instanceof QualifiedName n ? n.getQualifier() : e instanceof FieldAccess f ? f.getExpression() : null; }
  static boolean is(Expression e, IVariableBinding v) { return Code.bare(e) instanceof SimpleName s && v.isEqualTo(s.resolveBinding()); }
  /** Whether a variable has no value where it is declared, but gets one later. */
  static boolean isLater(VariableDeclaration d) { return d instanceof VariableDeclarationFragment && d.getInitializer() == null && !(d.getParent() instanceof LambdaExpression); }
  /** A local variable or parameter that gets no other value than its first one. */
  static boolean isSettled(Report r, IVariableBinding v) { return isLocal(v) && (Modifier.isFinal(v.getModifiers()) || v.isEffectivelyFinal() && !(hasErrors(r) && changed(r).contains(v.getVariableDeclaration().getKey()))); }
  private static boolean hasErrors(Report r) { for (IProblem p : r.unit.getProblems()) if (p.isError()) return true; return false; }
  /** The variables that get another value after their first one. In code with errors the compiler doesn't look for them. */
  @SuppressWarnings("unchecked") private static Set<String> changed(Report r) {
    if (r.unit.getProperty("changed variables") instanceof Set<?> known) return (Set<String>) known; Set<String> found = new HashSet<>(); r.unit.setProperty("changed variables", found);
    r.unit.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (!n.isDeclaration() && Code.isWritten(n) && n.resolveBinding() instanceof IVariableBinding v && !v.isField() && !isLater(declaration(r, v.getVariableDeclaration()))) found.add(v.getVariableDeclaration().getKey()); return false; } }); return found;
  }
  static boolean isWrittenIn(ASTNode in, IVariableBinding v) { for (SimpleName use : Code.uses(in, v)) if (Code.isWritten(use)) return true; return false; }

  /** The one value a local variable has at a place, null when several may have come there. */
  static Expression valueAt(Report r, Expression reference) {
    IVariableBinding v = Code.variable(reference); VariableDeclaration made = isLocal(v) ? declaration(r, v) : null; if (made == null) return null;
    if (isSettled(r, v) && made.getInitializer() != null) return made.getInitializer();
    ASTNode from = reference;
    for (ASTNode up = reference.getParent(); up != null; from = up, up = up.getParent()) {
      if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration || up instanceof BodyDeclaration) return null;
      if (Code.isLoop(up) && isWrittenIn(up, v) || up instanceof TryStatement t && from != t.getBody() && isWrittenIn(t, v)) return null;
      if (!(from instanceof Statement at)) { if (up instanceof Statement s && isWrittenIn(from, v) && !(Code.expression(s) instanceof Assignment a && v.isEqualTo(Code.variable(a.getLeftHandSide())) && !isWrittenIn(a.getRightHandSide(), v))) return null; continue; }
      List<Statement> all = Code.siblings(at);
      for (int i = all.indexOf(at) - 1; i >= 0; i--) {
        Statement before = all.get(i);
        if (before instanceof SwitchCase) { if (isWrittenIn(up, v)) return null; break; }
        if (Code.expression(before) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && v.isEqualTo(Code.variable(a.getLeftHandSide()))) return isWrittenIn(a.getRightHandSide(), v) ? null : a.getRightHandSide();
        if (before instanceof VariableDeclarationStatement d && d.fragments().contains(made)) return made.getInitializer();
        if (isWrittenIn(before, v)) return null;
      }
    }
    return null;
  }

  static boolean isPrimitive(Expression e) { return Code.type(e) != null && Code.type(e).isPrimitive(); }
  /** A whole number, or an object that holds one. */
  static boolean isCounted(ITypeBinding t) { return Code.isWhole(t) || Code.is(t, "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Character"); }
  static boolean isDecimal(Expression e) { ITypeBinding t = Code.type(e); return Code.isFloating(t) || Code.is(t, "java.lang.Double", "java.lang.Float"); }
  /** A boolean, be it in an object. */
  static boolean isTruth(ITypeBinding t) { return Code.isPrimitive(t, "boolean") || Code.is(t, "java.lang.Boolean"); }
  static boolean isTruth(Expression e) { return isTruth(Code.type(e)); }
  static boolean isTrue(Expression e) { return e != null && Boolean.TRUE.equals(e.resolveConstantExpressionValue()); }
  static boolean isUnchecked(ITypeBinding t) { return Code.isA(t, "java.lang.RuntimeException") || Code.isA(t, "java.lang.Error"); }
  /** Whether all classes and interfaces above are there: one that is missing may be the one that counts. */
  static boolean isKnown(ITypeBinding t) { if (t == null) return true; if (t.isRecovered() || !isKnown(t.getSuperclass())) return false; for (ITypeBinding up : t.getInterfaces()) if (!isKnown(up)) return false; return true; }
  /** The type with this erasure among a type and those above it: List<String> for ArrayList<String> and List. */
  static ITypeBinding above(ITypeBinding t, ITypeBinding erasure) {
    if (t == null || t.getErasure().isEqualTo(erasure)) return t; ITypeBinding found = above(t.getSuperclass(), erasure); for (ITypeBinding one : t.getInterfaces()) if (found == null) found = above(one, erasure); return found;
  }
  /** The value that a field of a type has at first. */
  static String usual(ITypeBinding t) { return t == null || !t.isPrimitive() ? "null" : t.getName().equals("boolean") ? "false" : "0"; }
  /** The name of the primitive type for a class such as Integer. */
  static String unboxed(ITypeBinding box) { return switch (box.getName()) { case "Integer" -> "int"; case "Character" -> "char"; default -> box.getName().toLowerCase(java.util.Locale.ROOT); }; }

  /** 3 for everybody, 2 for the package and the classes below, 1 for the package, 0 for the class itself. */
  static int reach(int modifiers) { return Modifier.isPublic(modifiers) ? 3 : Modifier.isProtected(modifiers) ? 2 : Modifier.isPrivate(modifiers) ? 0 : 1; }
  /** The word for it, with the blank behind. */
  static String access(int modifiers) { return Modifier.isPublic(modifiers) ? "public " : Modifier.isProtected(modifiers) ? "protected " : Modifier.isPrivate(modifiers) ? "private " : ""; }
  /** A name with a capital letter in front, as it follows "get". */
  static String large(String name) { return name.length() > 1 && Character.isUpperCase(name.charAt(1)) ? name : Character.toUpperCase(name.charAt(0)) + name.substring(1); }
  static String many(String name) { return name + (name.endsWith("s") || name.endsWith("x") ? "es" : "s"); }
  /** The blanks in front of the line a place stands in. */
  static String indent(Report r, int place) { int from = r.text.lastIndexOf('\n', place - 1) + 1, to = from; while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t')) to++; return r.text.substring(from, to); }
  /** One more level, as this file does it. */
  static String step(Report r) {
    if (r.unit.getProperty("indent step") instanceof String known) return known; String[] found = { null };
    r.unit.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) {
      if (found[0] != null || !(n instanceof BodyDeclaration) || !(n.getParent() instanceof AbstractTypeDeclaration)) return;
      String own = indent(r, n.getStartPosition()), outer = indent(r, n.getParent().getStartPosition()); if (own.length() > outer.length() && own.startsWith(outer)) found[0] = own.substring(outer.length());
    } });
    String step = found[0] == null ? "    " : found[0]; r.unit.setProperty("indent step", step); return step;
  }

  /** Statements in braces. */
  static String block(Report r, String code, String indent) { String end = r.text.contains("\r\n") ? "\r\n" : "\n"; return code.isEmpty() ? "{" + end + indent + "}" : "{" + end + indent + step(r) + code + end + indent + "}"; }

  /** Replaces an expression by a text that keeps some of its parts. Comments between them move before the statement. */
  static Report.Problem fix(Report r, Report.Problem p, String name, ASTNode whole, String text, ASTNode... kept) {
    StringBuilder comments = new StringBuilder(); ASTNode place = whole; while (!(place instanceof Statement) && !(place instanceof BodyDeclaration) && place.getParent() != null) place = place.getParent(); int at = place.getStartPosition(); boolean isFirst = r.text.substring(r.text.lastIndexOf('\n', at) + 1, at).isBlank();
    for (Object item : r.unit.getCommentList()) {
      ASTNode c = (ASTNode) item; if (c.getStartPosition() < whole.getStartPosition() || Code.end(c) > Code.end(whole)) continue;
      boolean stays = false; for (ASTNode k : kept) stays |= c.getStartPosition() >= k.getStartPosition() && Code.end(c) <= Code.end(k);
      if (!stays) comments.append(r.text(c)).append(isFirst || c instanceof LineComment ? r.line(at) : " ");
    }
    if (comments.length() > 0) p.fix(name, at, at, comments.toString());
    return p.fix(name, whole, text);
  }
}
