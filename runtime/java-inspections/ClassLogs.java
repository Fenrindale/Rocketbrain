import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Turns output of the program into a call of the logger that the file has already. */
final class ClassLogs {
  private final Report r;
  ClassLogs(Report report) { r = report; }

  void log(Report.Problem problem, MethodInvocation n, boolean isError) {
    String name = n.getName().getIdentifier(); if (!name.equals("print") && !name.equals("println") || n.arguments().size() != 1) return; String logger = logger(n), title = "Convert 'System.out' call to log call"; AbstractTypeDeclaration host = logger != null ? null : host(n); if (logger == null && host == null) return;
    if (host != null && LibraryCode.annotation(host, SLF4J) == null) { int at = LibraryCode.start(r, host); problem.fix(title, at, at, "@~" + SLF4J + r.line(at)); }
    String level = isError ? r.value("SystemOutErr.myErrLogLevel", "ERROR") : r.value("SystemOutErr.myOutLogLevel", "INFO"); problem.fix(title, n, (host != null ? "log" : logger) + "." + level.toLowerCase(java.util.Locale.ROOT) + "(" + (host != null && Code.is(Code.type((Expression) n.arguments().get(0)), "java.lang.String") ? r.text((Expression) n.arguments().get(0)) : given((Expression) n.arguments().get(0))) + ")");
  }

  private static final String SLF4J = "lombok.extern.slf4j.Slf4j";
  /** The class around everything that gets a logger from Lombok. None when one is there already, or when "log" means something else. */
  private AbstractTypeDeclaration host(ASTNode at) {
    if (!r.lookup().isKnown(SLF4J) || Code.isTaken(at, "log")) return null; AbstractTypeDeclaration host = null;
    for (ASTNode up = at; up != null; up = up.getParent()) {
      if ((up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null) instanceof ITypeBinding own && ClassMirrors.field(own, "log") != null) return null;
      if (up instanceof AbstractTypeDeclaration t) { host = t; for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && Code.is(f.getType().resolveBinding(), "org.slf4j.Logger")) return null; }
    }
    return host instanceof EnumDeclaration || host instanceof TypeDeclaration t && !t.isInterface() ? host : null;
  }

  /** The logger of the outermost class that has one, if its name means it here. */
  private String logger(ASTNode at) {
    List<AbstractTypeDeclaration> around = new ArrayList<>(); for (ASTNode up = at; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration t) around.add(0, t);
    for (AbstractTypeDeclaration t : around) for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && Code.is(f.getType().resolveBinding(), "org.slf4j.Logger")) { VariableDeclarationFragment v = (VariableDeclarationFragment) f.fragments().get(0); return v.extraDimensions().isEmpty() && isKnown(at, t, f, v) ? v.getName().getIdentifier() : null; }
    return null;
  }
  private static boolean isKnown(ASTNode at, AbstractTypeDeclaration host, FieldDeclaration f, VariableDeclarationFragment v) {
    IVariableBinding field = v.resolveBinding(); String name = v.getName().getIdentifier(); if (field == null) return false; boolean isStatic = Modifier.isStatic(field.getModifiers());
    for (ASTNode up = at; up != host; up = up.getParent()) {
      ITypeBinding own = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; IVariableBinding near = own == null ? null : ClassMirrors.field(own, name); if (near != null && !near.isEqualTo(field)) return false;
      if (up instanceof BodyDeclaration && Code.isTaken(at, name)) return false; if (!isStatic && (up instanceof BodyDeclaration d && Modifier.isStatic(d.getModifiers()) || up instanceof AbstractTypeDeclaration t && !(t instanceof TypeDeclaration c && !c.isInterface()) || up instanceof SuperConstructorInvocation || up instanceof ConstructorInvocation)) return false;
      // While the object is made the field may still be empty.
      if (up.getParent() == host && (up instanceof FieldDeclaration || up instanceof Initializer || up instanceof MethodDeclaration m && m.isConstructor()) && (v.getInitializer() == null || !(up instanceof MethodDeclaration) && up.getStartPosition() < f.getStartPosition())) return false;
    }
    return true;
  }

  // ---- "a" + n becomes "a{}", n
  private String given(Expression e) {
    if (!Code.is(Code.type(e), "java.lang.String")) return "String.valueOf(" + r.text(e) + ")"; String whole = r.text(e);
    for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= e.getStartPosition() && Code.end(c) <= Code.end(e)) return whole; }
    if (e instanceof MethodInvocation call) return formatted(call, whole); if (!(e instanceof InfixExpression sum) || sum.getOperator() != InfixExpression.Operator.PLUS || e.resolveConstantExpressionValue() != null) return whole;
    // Two numbers in front of the first text are added, not written one after the other.
    List<Expression> parts = new ArrayList<>(); parts(sum, parts); int first = 0; while (first < parts.size() && !Code.is(Code.type(parts.get(first)), "java.lang.String")) first++; if (first > 1) return whole;
    StringBuilder message = new StringBuilder(); List<String> values = new ArrayList<>(); Expression last = null; boolean isOpen = false;
    for (Expression part : parts) {
      String text = part instanceof StringLiteral s ? inner(s.getEscapedValue()) : part instanceof CharacterLiteral c && isOpen ? inner(c.getEscapedValue()) : null; if (text != null && (text.contains("{}") || text.endsWith("\\\\"))) return whole;
      if (text == null && (part instanceof NullLiteral || part.resolveConstantExpressionValue() != null)) { if (part instanceof TextBlock) return whole; message.append(isOpen ? "\"" : "").append(message.isEmpty() ? "" : " + ").append(r.text(part)); isOpen = false; continue; }
      if (text == null) { ITypeBinding type = Code.type(part); if (type == null || type.isArray()) return whole; text = "{}"; last = Code.bare(part); values.add(r.text(last)); }
      if (!isOpen) message.append(message.isEmpty() ? "\"" : " + \""); message.append(text); isOpen = true;
    }
    return message + (isOpen ? "\"" : "") + given(values, last);
  }
  /** The values behind the message. An exception that stands alone would be taken for the reason, not for a part of the text. */
  private static String given(List<String> values, Expression last) { return values.size() == 1 && Code.isA(Code.type(last), "java.lang.Throwable") ? ", String.valueOf(" + values.get(0) + ")" : ", " + String.join(", ", values); }
  // ---- String.format("a %s", n) becomes "a {}", n
  private static final Pattern PLACE = Pattern.compile("%(?:(\\d{1,9})\\$)?(.)", Pattern.DOTALL);
  private String formatted(MethodInvocation n, String whole) {
    IMethodBinding m = n.resolveMethodBinding(); if (m == null || !m.getName().equals("format") || !Code.is(m.getDeclaringClass(), "java.lang.String") || n.arguments().isEmpty() || !(n.arguments().get(0) instanceof Expression form) || !Code.is(Code.type(form), "java.lang.String") || !(form.resolveConstantExpressionValue() instanceof String told)) return whole;
    // Only plain places can move, and only when each value is used once.
    String text = r.text(form); List<?> all = n.arguments().subList(1, n.arguments().size()); if (!isWritten(form) || told.contains("{}") || told.contains("\\{") || told.contains("\\%")) return whole; List<String> values = new ArrayList<>(); Expression last = null; int next = 0, count = 0; boolean isNumbered = false;
    for (Matcher at = PLACE.matcher(told); at.find(); count++) { if (at.group(2).matches("[%n]") && at.group(1) == null) continue; int index = at.group(1) == null ? next++ : Integer.parseInt(at.group(1)) - 1; isNumbered |= at.group(1) != null; if (!at.group(2).matches("[sdb]") || index < 0 || index >= all.size() || isNumbered && next > 0) return whole; last = (Expression) all.get(index); String value = r.text(last); if (values.contains(value) && isNumbered) return whole; values.add(value); }
    if (values.size() != all.size() || PLACE.matcher(text).results().count() != count || told.chars().filter(c -> c == '%').count() != count + PLACE.matcher(told).results().filter(one -> one.group(2).equals("%")).count()) return whole; text = PLACE.matcher(text).replaceAll(one -> one.group(2).equals("%") ? "%" : one.group(2).equals("n") ? "\\\\n" : "{}"); return values.isEmpty() ? text : text + given(values, last);
  }
  /** Whether a text consists of nothing but literals. */
  private static boolean isWritten(Expression e) { if (e instanceof StringLiteral || e instanceof TextBlock) return true; if (!(e instanceof InfixExpression sum)) return false; for (Object more : sum.extendedOperands()) if (!isWritten((Expression) more)) return false; return isWritten(sum.getLeftOperand()) && isWritten(sum.getRightOperand()); }
  private static void parts(InfixExpression sum, List<Expression> to) {
    List<Expression> all = new ArrayList<>(List.of(sum.getLeftOperand(), sum.getRightOperand())); for (Object more : sum.extendedOperands()) all.add((Expression) more);
    for (int i = 0; i < all.size(); i++) if (i == 0 && all.get(0) instanceof InfixExpression left && left.getOperator() == InfixExpression.Operator.PLUS) parts(left, to); else to.add(all.get(i));
  }
  /** What stands between the quotes, as a string needs it. */
  private static String inner(String literal) { String text = literal.substring(1, literal.length() - 1); return literal.charAt(0) != '\'' ? text : text.equals("\"") ? "\\\"" : text.equals("\\'") ? "'" : text; }
}
