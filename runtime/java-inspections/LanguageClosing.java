import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Things that are opened and that nobody seems to close. */
final class LanguageClosing extends ASTVisitor {
  private static final String ID = "AutoCloseableResource", CLOSEABLE = "java.lang.AutoCloseable";
  /** What holds nothing that has to be given back. */
  private static final String HARMLESS = "java.util.stream.Stream,java.util.stream.IntStream,java.util.stream.LongStream,java.util.stream.DoubleStream,java.io.ByteArrayOutputStream,java.io.ByteArrayInputStream,java.io.StringBufferInputStream,java.io.CharArrayWriter,java.io.CharArrayReader,java.io.StringWriter,java.io.StringReader,java.util.Formatter,java.util.Scanner,org.springframework.context.ConfigurableApplicationContext,io.micronaut.context.ApplicationContext,org.apache.pekko.actor.ActorSystem";
  private final Report r; private final String[] harmless; private final Map<ASTNode, Boolean> closing = new HashMap<>();
  LanguageClosing(Report report) { r = report; harmless = report.value(ID + ".ignoredTypes", HARMLESS).split("[,\\s]+"); }
  @Override public boolean preVisit2(ASTNode n) { return r.on(ID); }

  private static boolean isCloseable(ITypeBinding t) { return t != null && !t.isPrimitive() && !t.isNullType() && Code.isA(t, CLOSEABLE); }
  private boolean isHarmless(ITypeBinding t) { for (String one : harmless) if (!one.isBlank() && Code.isA(t, one)) return true; return false; }
  private void add(ASTNode at, ITypeBinding t) { r.add(ID, at, "'" + t.getErasure().getName() + "' is opened outside of a 'try' that closes it"); }

  @Override public boolean visit(ClassInstanceCreation n) {
    ITypeBinding t = n.getType().resolveBinding(); if (!isCloseable(t) || isHarmless(t)) return true; if (!isAround(n.arguments()) && !isKept(n)) add(n.getType(), t); return true;
  }
  /** What gets another resource looks after that one, or belongs to it. */
  private static boolean isAround(List<?> arguments) { for (Object item : arguments) if (isCloseable(((Expression) item).resolveTypeBinding())) return true; return false; }
  @Override public boolean visit(MethodInvocation n) {
    ITypeBinding t = n.resolveTypeBinding(); IMethodBinding m = n.resolveMethodBinding(); if (m == null || !isCloseable(t) || r.on("AutoCloseableResource.ignoreFromMethodCall") || !isOfFiles(m) && isHarmless(t)) return true;
    Expression on = n.getExpression(); if (isGetter(n) || on != null && !(on instanceof Name x && x.resolveBinding() instanceof ITypeBinding) && !isGetter(on) && isCloseable(on.resolveTypeBinding())) return true;
    if (!isAround(n.arguments()) && !isKept(n)) add(n.getName(), t); return true;
  }
  private boolean isGetter(Expression e) { return e instanceof MethodInvocation m && m.getName().getIdentifier().startsWith("get") && !m.getName().getIdentifier().equals("getResourceAsStream") && r.on("AutoCloseableResource.ignoreGettersReturningResource"); }
  /** The streams that keep a folder or file open. */
  private static boolean isOfFiles(IMethodBinding m) { return Code.is(m.getDeclaringClass(), "java.nio.file.Files") && List.of("lines", "walk", "list", "find").contains(m.getName()); }

  /** Whether someone else gets the thing, or the code around it looks after it. */
  private boolean isKept(Expression n) {
    ASTNode at = value(n), up = at.getParent(); if (isGiven(at)) return true; ITypeBinding t = n.resolveTypeBinding(); if (Code.above(n) instanceof MethodInvocation m && m.getExpression() == Code.outmost(n) && m.getName().getIdentifier().equals("close")) return true;
    // A call that gives the same type again is about the same thing.
    while (up instanceof MethodInvocation m && m.getExpression() == at && t != null && t.isEqualTo(m.resolveTypeBinding())) { at = value(m); up = at.getParent(); }
    IVariableBinding v = up instanceof VariableDeclaration d && d.getInitializer() == at ? d.resolveBinding() : up instanceof Assignment a && a.getRightHandSide() == at ? Code.variable(a.getLeftHandSide()) : null; if (v == null) return false; if (v.isField() || up.getLocationInParent() == TryStatement.RESOURCES2_PROPERTY || up.getParent() != null && up.getParent().getLocationInParent() == TryStatement.RESOURCES2_PROPERTY) return true;
    ASTNode own = r.unit.findDeclaringNode(v.getVariableDeclaration()); return own instanceof VariableDeclarationFragment f && isSettled(f.getParent() instanceof VariableDeclarationExpression x ? x.getParent() : f.getParent().getParent(), v);
  }
  /** The whole value a part of it stands for: around parentheses, casts, both ways of "?:" and the cases of a "switch". */
  private static ASTNode value(ASTNode n) {
    for (ASTNode up = n.getParent(); ; up = n.getParent()) {
      if (up instanceof ParenthesizedExpression || up instanceof CastExpression || up instanceof ConditionalExpression c && c.getExpression() != n) n = up; else if (up instanceof YieldStatement || up instanceof ExpressionStatement && up.getParent() instanceof SwitchExpression) { SwitchExpression s = Code.around(up, SwitchExpression.class); if (s == null) return n; n = s; } else return n;
    }
  }
  private static boolean isGiven(ASTNode at) {
    ASTNode up = at.getParent(); if (up instanceof ReturnStatement) return true; if (up instanceof LambdaExpression l) return l.resolveMethodBinding() != null && !l.resolveMethodBinding().getReturnType().getName().equals("void");
    return up instanceof MethodInvocation m && m.getExpression() != at || up instanceof SuperMethodInvocation || up instanceof ClassInstanceCreation c && c.getExpression() != at || up instanceof ConstructorInvocation || up instanceof SuperConstructorInvocation;
  }
  /** Whether the lines around a variable give it away, or close anything at all. */
  private boolean isSettled(ASTNode scope, IVariableBinding v) {
    if (closing.computeIfAbsent(scope, LanguageClosing::hasClose)) return true; boolean[] given = { false };
    scope.accept(new Near() {
      @Override public boolean preVisit2(ASTNode n) { return !given[0] && super.preVisit2(n); }
      @Override public boolean visit(SimpleName n) {
        if (!v.isEqualTo(n.resolveBinding())) return true; ASTNode at = n; while (at.getParent() instanceof ParenthesizedExpression || at.getParent() instanceof CastExpression) at = at.getParent(); ASTNode up = at.getParent();
        given[0] = isGiven(at) || at.getLocationInParent() == TryStatement.RESOURCES2_PROPERTY || up instanceof Assignment a && a.getRightHandSide() == at && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding other && other.isField() || up instanceof VariableDeclarationFragment f && f.getInitializer() == at && f.getParent().getLocationInParent() == TryStatement.RESOURCES2_PROPERTY; return true;
      }
    }); return given[0];
  }
  private static boolean hasClose(ASTNode scope) { boolean[] found = { false }; scope.accept(new Near() { @Override public boolean preVisit2(ASTNode n) { if (n instanceof MethodInvocation m && m.getName().getIdentifier().toLowerCase(Locale.ROOT).contains("close")) found[0] = true; return !found[0] && super.preVisit2(n); } }); return found[0]; }
  /** The code that runs at this place, not what a lambda or a class in it does later. */
  private static class Near extends ASTVisitor { @Override public boolean preVisit2(ASTNode n) { return !(n instanceof LambdaExpression || n instanceof AnonymousClassDeclaration || n instanceof AbstractTypeDeclaration); } }
}
