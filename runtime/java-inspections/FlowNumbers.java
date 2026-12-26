import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** How numbers and single characters are written, and what a minus sign is good for. */
final class FlowNumbers {
  private final Report r; private final FlowCode c;
  FlowNumbers(FlowCode code) { c = code; r = code.r; }

  void number(NumberLiteral n) {
    String text = r.text(n); int start = n.getStartPosition(); while (!text.isEmpty() && !Character.isDigit(text.charAt(0)) && text.charAt(0) != '.') { text = text.substring(1); start++; }
    if (text.indexOf('_') >= 0) { if (r.on("RemoveLiteralUnderscores")) write("RemoveLiteralUnderscores", start, text, text.replace("_", ""), "The underscores of this number can go"); }
    else if (r.on("InsertLiteralUnderscores")) { String split = split(text); if (!split.equals(text)) { Report.Problem p = write("InsertLiteralUnderscores", start, text, split, "Underscores would make this number easier to read"); if (text.length() == 4 && text.chars().allMatch(Character::isDigit)) p.offered(); } }
    if (r.on("NegativeIntConstantInLongContext") && text.length() > 2 && Character.toLowerCase(text.charAt(1)) == 'x' && n.resolveConstantExpressionValue() instanceof Integer value && value < 0 && isLong(n)) {
      String wide = Long.toHexString(value); StringBuilder parts = new StringBuilder(); for (int i = 0; i < 16; i += 4) parts.append(i == 0 ? "" : "_").append(wide, i, i + 4);
      r.add("NegativeIntConstantInLongContext", n, "This constant is a negative 'int': as a 'long' its upper half is filled with ones").fix("Add 'L' suffix (changes semantics)", n, text + "L").other().fix("Convert to long constant (preserves semantics)", n, text.substring(0, 2) + parts + "L");
    }
  }
  private Report.Problem write(String id, int start, String old, String text, String message) { return r.add(id, start, start + old.length(), message).fix("Replace '" + old + "' with '" + text + "'", start, start + old.length(), text); }
  /** A number with an underscore after every three digits, or every four in a hexadecimal or binary one. Those of an exponent are always decimal. */
  private static String split(String text) {
    char kind = text.length() > 1 ? Character.toLowerCase(text.charAt(1)) : ' '; boolean hex = kind == 'x', wide = hex || kind == 'b'; int size = wide ? 4 : 3, from = wide ? 2 : 0, at = digits(text, from, hex); StringBuilder out = new StringBuilder(text.substring(0, from)); group(out, text, from, at, size);
    if (at < text.length() && text.charAt(at) == '.') { out.append('.'); int end = digits(text, ++at, hex); for (int i = at; i < end; i++) out.append(i > at && (i - at) % size == 0 ? "_" : "").append(text.charAt(i)); at = end; }
    if (at < text.length() && "eEpP".indexOf(text.charAt(at)) >= 0) { out.append(text.charAt(at++)); if (at < text.length() && "+-".indexOf(text.charAt(at)) >= 0) out.append(text.charAt(at++)); int end = digits(text, at, false); group(out, text, at, end, 3); at = end; } return out.append(text, at, text.length()).toString();
  }
  private static int digits(String text, int at, boolean hex) { while (at < text.length() && Character.digit(text.charAt(at), hex ? 16 : 10) >= 0) at++; return at; }
  private static void group(StringBuilder out, String text, int from, int to, int size) { for (int i = from; i < to; i++) out.append(i > from && (to - i) % size == 0 ? "_" : "").append(text.charAt(i)); }
  /** Whether a value becomes a "long" at its place. */
  private static boolean isLong(Expression e) {
    ASTNode n = e; while (n.getParent() instanceof ParenthesizedExpression) n = n.getParent(); ASTNode up = n.getParent(); ITypeBinding to = null;
    if (up instanceof InfixExpression i) {
      InfixExpression top = i; while (FlowCode.isPart(top)) top = (InfixExpression) top.getParent(); int rank = FlowCode.rank(top); if (rank == FlowCode.SHIFT) return false; if (rank != FlowCode.EQUAL && rank != FlowCode.COMPARE) return Code.isPrimitive(Code.type(top), "long");
      for (Expression one : FlowCode.operands(top)) if (Code.isPrimitive(Code.type(one), "long") || Code.is(Code.type(one), "java.lang.Long")) return true; return false;
    }
    if (up instanceof MemberValuePair p) to = asked(p.resolveMemberValuePairBinding()); else if (up instanceof SingleMemberAnnotation a) { IAnnotationBinding b = a.resolveAnnotationBinding(); to = b == null || b.getDeclaredMemberValuePairs().length != 1 ? null : asked(b.getDeclaredMemberValuePairs()[0]); }
    else if (up instanceof VariableDeclaration v && v.resolveBinding() != null) to = v.resolveBinding().getType(); else if (up instanceof Assignment a) to = Code.type(a.getLeftHandSide()); else if (up instanceof ConditionalExpression || up instanceof ArrayInitializer) to = Code.type((Expression) up); else if (up instanceof LambdaExpression l && l.resolveMethodBinding() != null) to = l.resolveMethodBinding().getReturnType();
    else if (up instanceof YieldStatement) { ASTNode s = up; while (s != null && !(s instanceof SwitchExpression)) s = s.getParent(); to = s == null ? null : Code.type((Expression) s); } else if (up instanceof ReturnStatement) { ASTNode m = up; while (m != null && !(m instanceof MethodDeclaration || m instanceof LambdaExpression)) m = m.getParent(); IMethodBinding b = m instanceof MethodDeclaration d ? d.resolveBinding() : m instanceof LambdaExpression l ? l.resolveMethodBinding() : null; to = b == null ? null : b.getReturnType(); }
    else if (n.getLocationInParent() == MethodInvocation.ARGUMENTS_PROPERTY) to = given(((MethodInvocation) up).resolveMethodBinding(), ((MethodInvocation) up).arguments().indexOf(n)); else if (n.getLocationInParent() == SuperMethodInvocation.ARGUMENTS_PROPERTY) to = given(((SuperMethodInvocation) up).resolveMethodBinding(), ((SuperMethodInvocation) up).arguments().indexOf(n)); else if (n.getLocationInParent() == ClassInstanceCreation.ARGUMENTS_PROPERTY) to = given(((ClassInstanceCreation) up).resolveConstructorBinding(), ((ClassInstanceCreation) up).arguments().indexOf(n));
    else if (up instanceof ConstructorInvocation k) to = given(k.resolveConstructorBinding(), k.arguments().indexOf(n)); else if (up instanceof SuperConstructorInvocation k) to = given(k.resolveConstructorBinding(), k.arguments().indexOf(n)); if (up instanceof ArrayInitializer && to != null) to = to.getComponentType();
    return to != null && Code.isPrimitive(to, "long");
  }
  private static ITypeBinding asked(IMemberValuePairBinding p) { return p == null || p.getMethodBinding() == null ? null : p.getMethodBinding().getReturnType(); }
  private static ITypeBinding given(IMethodBinding m, int i) { if (m == null || i < 0) return null; ITypeBinding[] all = m.getParameterTypes(); return i < all.length && !(m.isVarargs() && i == all.length - 1) ? all[i] : m.isVarargs() ? all[all.length - 1].getComponentType() : null; }

  void compare(InfixExpression n) {
    if (FlowCode.rank(n) != FlowCode.EQUAL || n.hasExtendedOperands() || FlowCode.isPart(n) || !r.on("ComparisonOfShortAndChar")) return; ITypeBinding a = Code.type(n.getLeftOperand()), b = Code.type(n.getRightOperand());
    if (Code.isPrimitive(a, "short") && Code.isPrimitive(b, "char") || Code.isPrimitive(a, "char") && Code.isPrimitive(b, "short")) r.add("ComparisonOfShortAndChar", n, "A 'short' is compared with a 'char': where the first bit is set, one is negative and the other is not");
  }

  // ---- a + -b ----

  /** The smallest numbers can only be written with their minus sign. */
  private static boolean isLeast(String digits) { return digits.replace("_", "").matches("2147483648|9223372036854775808[lL]"); }
  /** The parser takes the minus sign into "-2147483648". */
  private boolean isMinus(ASTNode n) { return n instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.MINUS || n instanceof NumberLiteral && r.text.charAt(n.getStartPosition()) == '-'; }
  void minus(Expression n) {
    if (!isMinus(n) || !r.on("UnnecessaryUnaryMinus")) return; ASTNode up = n.getParent(), above = Code.above(n); int sign = -1; char now = ' ';
    if (up instanceof InfixExpression i && (i.getOperator() == InfixExpression.Operator.PLUS || i.getOperator() == InfixExpression.Operator.MINUS) && n.getLocationInParent() != InfixExpression.LEFT_OPERAND_PROPERTY) {
      InfixExpression top = i; while (FlowCode.isPart(top)) top = (InfixExpression) top.getParent(); List<Expression> all = FlowCode.operands(i); if (!Code.isString(top)) { now = i.getOperator().toString().charAt(0); sign = c.word(Code.end(all.get(all.indexOf(n) - 1)), String.valueOf(now)); }
    } else if (up instanceof Assignment a && a.getOperator() == Assignment.Operator.PLUS_ASSIGN && !Code.isString(a)) { now = '+'; sign = c.word(Code.end(a.getLeftHandSide()), "+="); }
    int from = n instanceof PrefixExpression p ? p.getOperand().getStartPosition() : n.getStartPosition() + 1; while (n instanceof NumberLiteral && !Character.isDigit(r.text.charAt(from))) from++;
    PrefixExpression outer = n instanceof PrefixExpression p && isMinus(Code.bare(p.getOperand())) ? p : isMinus(above) ? (PrefixExpression) above : null; if (sign < 0 && outer == null) return; Report.Problem p = r.add("UnnecessaryUnaryMinus", n.getStartPosition(), n.getStartPosition() + 1, "This minus sign can go"); boolean more = false;
    if (sign >= 0 && !isLeast(r.text(from, Code.end(n)))) {
      char then = now == '+' ? '-' : '+'; int after = sign + 1; String gap = r.text(after, n.getStartPosition()), name = "Remove unary minus and invert parent operation sign", notes = c.ahead(FlowCode.holder(n).getStartPosition(), n.getStartPosition(), from); int start = FlowCode.holder(n).getStartPosition(); if (!notes.isEmpty()) p.fix(name, start, start, notes);
      p.fix(name, sign, from, then + gap + (gap.isEmpty() && r.text.charAt(from) == then ? " " : "")); more = true;
    }
    if (outer == null || !(Code.bare(outer.getOperand()) instanceof PrefixExpression inner)) return; Expression value = Code.bare(inner.getOperand()); IVariableBinding v = Code.variable(value);
    if (outer.getOperand() == inner && inner.getOperand() == value && v != null && !Modifier.isFinal(v.getModifiers()) && c.ahead(outer, value).isEmpty()) { if (more) p = p.other(); String name = v.getName(); p.fix("Replace with '--" + name + "'", outer, "--" + r.text(value)); more = true; }
    if (isMinus(above)) { outer = (PrefixExpression) above; inner = (PrefixExpression) n; value = Code.bare(inner.getOperand()); } if (value instanceof NumberLiteral l && l.resolveConstantExpressionValue() == null || isLeast(r.text(value))) return; if (more) p = p.other(); c.swap(p, "Remove double unary minus", outer, (r.text.charAt(outer.getStartPosition() - 1) == r.text(inner.getOperand()).charAt(0) ? " " : "") + r.text(inner.getOperand()), inner.getOperand());
  }

  // ---- s + "a" ----

  /** A string of one character that stands among other parts of a text. */
  void letter(Expression n, String value) {
    if (value.length() != 1 || !r.on("LengthOneStringsInConcatenation")) return; ASTNode top = n; while (top.getParent() instanceof ParenthesizedExpression || top.getParent() instanceof CastExpression c && Code.isString(c)) top = top.getParent(); ASTNode up = top.getParent(); boolean fits = false;
    if (FlowCode.is(up, InfixExpression.Operator.PLUS)) { while (FlowCode.isPart((InfixExpression) up)) up = up.getParent(); List<Expression> all = FlowCode.operands((InfixExpression) up); int at = all.indexOf(top); if (at == 0) fits = Code.isString(all.get(1)); else for (Expression e : all.subList(0, at)) fits |= Code.isString(e); }
    else if (Code.above(n) != up) return; else if (up instanceof MethodInvocation m && top.getLocationInParent() == MethodInvocation.ARGUMENTS_PROPERTY) { int count = m.arguments().size(); fits = m.arguments().get(0) == top && (count == 1 && isBuilder(m, "append") || isPrinted(m)) || count == 2 && m.arguments().get(1) == top && isBuilder(m, "insert"); }
    else if (up instanceof SuperMethodInvocation && top.getLocationInParent() == SuperMethodInvocation.ARGUMENTS_PROPERTY) fits = isPrinted(up); if (!fits) return; boolean single = Code.above(n) == up && (!(up instanceof MethodInvocation m) || m.arguments().size() == 1 || isBuilder(m, "insert")); String text = r.text(n), own = n instanceof TextBlock ? switch (value.charAt(0)) { case '\n' -> "\\n"; case '\\' -> "\\\\"; case '\'' -> "\\'"; default -> value; } : text.substring(1, text.length() - 1);
    Report.Problem p = r.add("LengthOneStringsInConcatenation", n, "A string of one character: a 'char' does the same here"); if (single) p.fix("Replace with character", n, "'" + (own.equals("'") ? "\\'" : own.equals("\\\"") ? "\"" : own) + "'");
  }
  private static boolean isPrinted(ASTNode call) {
    IMethodBinding m = Code.method(call); if (m == null) return false; return switch (m.getName()) { case "print", "println" -> Code.isA(m.getDeclaringClass(), "java.io.PrintStream") || Code.isA(m.getDeclaringClass(), "java.io.PrintWriter"); case "write" -> Code.isA(m.getDeclaringClass(), "java.io.Writer"); default -> false; };
  }
  private static boolean isBuilder(MethodInvocation m, String name) { return Code.calls(m, "java.lang.AbstractStringBuilder", name) || Code.calls(m, "java.lang.StringBuilder", name) || Code.calls(m, "java.lang.StringBuffer", name); }
}
