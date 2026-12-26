import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.dom.*;
import org.eclipse.jdt.core.dom.InfixExpression.Operator;

/** Inspections about what a newer Java offers, and imports. */
final class LevelChecks extends ASTVisitor {
  private final Report r; private final LevelLoops loops; private final LevelTypes types; private final LevelSwitch switches; private final LevelRecords records; private final LevelStreams streams; private final LevelFold fold;
  LevelChecks(Report report) { r = report; loops = new LevelLoops(report); types = new LevelTypes(report); switches = new LevelSwitch(report); records = new LevelRecords(report); streams = new LevelStreams(report); fold = new LevelFold(report); }

  @Override public boolean visit(CompilationUnit n) { new LevelDocs(r).check(); return true; }

  @Override public boolean visit(TypeDeclaration n) { new LevelCompact(r).check(n); return true; }
  @Override public boolean visit(ImplicitTypeDeclaration n) { new LevelCompact(r).check(n); return true; }

  // ---- methods and their parameters
  @Override public boolean visit(MethodDeclaration n) { parameters(n); return true; }
  private void parameters(MethodDeclaration n) {
    if (n.parameters().isEmpty() || !r.on("VarargParameter", "MethodCanBeVariableArityMethod")) return; SingleVariableDeclaration last = (SingleVariableDeclaration) n.parameters().get(n.parameters().size() - 1); IMethodBinding own = n.resolveBinding(); if (own == null || last.resolveBinding() == null) return;
    int from = LevelHelp.from(r, n), to = LevelHelp.past(r, Code.end(last)); if (r.text.charAt(to) != ')') return; to++;
    String name = n.getName().getIdentifier();
    if (last.isVarargs()) { Report.Problem p = r.add("VarargParameter", from, to, "The method '" + name + "()' takes any number of arguments"); if (!r.isMade(n)) plain(p, n, last, own); return; }
    ITypeBinding type = last.resolveBinding().getType(); if (type == null || !type.isArray() || r.isMade(n) || own.isCanonicalConstructor() || isOfLibrary(own) || Code.overridden(own) == null && isMarked(n)) return; ITypeBinding item = type.getComponentType();
    if (r.on("MethodCanBeVariableArityMethod.onlyReportPublicMethods") && !Modifier.isPublic(own.getModifiers()) || r.on("MethodCanBeVariableArityMethod.ignoreMultiDimensionalArrayParameters") && item.isArray() || r.on("MethodCanBeVariableArityMethod.ignoreOverridingMethods") && Code.overridden(own) != null) return;
    if (r.on("MethodCanBeVariableArityMethod.ignoreByteAndShortArrayParameters") && (item.isPrimitive() && item.getName().matches("byte|short") || r.on("MethodCanBeVariableArityMethod.ignoreAllPrimitiveArrayParameters") && item.isPrimitive())) return;
    if (r.on("MethodCanBeVariableArityMethod.ignoreMultipleArrayParameters")) for (ITypeBinding other : own.getParameterTypes()) if (other.isArray() && other != own.getParameterTypes()[own.getParameterTypes().length - 1]) return;
    Report.Problem p = r.add("MethodCanBeVariableArityMethod", from, to, "The array at the end of the parameters of '" + name + "()' can be a varargs parameter"); String title = "Convert to varargs method";
    if (!last.extraDimensions().isEmpty()) {
      StringBuilder dims = new StringBuilder(); for (Object dim : last.extraDimensions()) dims.append(r.text((ASTNode) dim).replaceFirst("^@", " @")); int end = Code.end(last.getType()), first = ((ASTNode) last.extraDimensions().get(0)).getStartPosition(); while (Character.isWhitespace(r.text.charAt(first - 1))) first--;
      p.fix(title, end, end, dims.substring(0, dims.lastIndexOf("[")) + "...").fix(title, first, Code.end(last), "");
    }
    else if (last.getType() instanceof ArrayType a) p.fix(title, r.text.lastIndexOf('[', Code.end(a)), Code.end(a), "...");
  }
  private static boolean isOfLibrary(IMethodBinding m) { for (IMethodBinding up = Code.overridden(m); up != null; up = Code.overridden(up)) if (!up.getDeclaringClass().isFromSource()) return true; return false; }
  /** Int... → int[], with an array around the arguments of every call. Other files may call it unless it is private. */
  private void plain(Report.Problem p, MethodDeclaration n, SingleVariableDeclaration last, IMethodBinding own) {
    String title = "Convert varargs parameter to array"; boolean near = Modifier.isPrivate(own.getModifiers()); for (ITypeBinding in = own.getDeclaringClass(); in != null; in = in.getDeclaringClass()) near |= in.isLocal() || in.isAnonymous() || Modifier.isPrivate(in.getModifiers()) || own.isConstructor() && in.isEnum(); if (!near) return;
    int count = own.getParameterTypes().length - 1, dots = r.text.indexOf("...", Code.end(last.getType())); if (dots < 0 || dots > last.getName().getStartPosition()) return; List<Report.Edit> edits = new ArrayList<>(); boolean[] odd = { false }; String mark = r.text(Code.end(last.getType()), dots); edits.add(last.varargsAnnotations().isEmpty() ? new Report.Edit(Code.end(last.getType()), dots + 3, "[]" + mark.stripTrailing()) : new Report.Edit(dots, dots + 3, "[]"));
    for (Object item : n.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("SafeVarargs")) { int end = Code.end(a); while (Character.isWhitespace(r.text.charAt(end))) end++; edits.add(new Report.Edit(a.getStartPosition(), end, "")); }
    r.unit.accept(new ASTVisitor() {
      /** The constructor of an anonymous class stands for the one it calls. */
      private boolean isOwn(IMethodBinding m) { return m.getMethodDeclaration().isEqualTo(own) || own.isConstructor() && m.getDeclaringClass().isAnonymous() && own.getDeclaringClass().isEqualTo(m.getDeclaringClass().getSuperclass().getTypeDeclaration()) && Arrays.equals(erased(m), erased(own)); }
      private Object[] erased(IMethodBinding m) { return Arrays.stream(m.getParameterTypes()).map(t -> t.getErasure().getKey()).toArray(); }
      private boolean call(IMethodBinding m, ASTNode at, int open, List<?> given) {
        if (m == null || !isOwn(m)) return true; ITypeBinding[] wanted = m.getParameterTypes(); ITypeBinding array = wanted[count]; if (given.size() == count + 1) { Expression only = (Expression) given.get(count); ITypeBinding t = Code.type(only); if (t != null && (t.isNullType() || t.isArray() && t.isAssignmentCompatible(array))) return true; }
        // An array of a plain List is taken for one of List<String>, but no type variable of the method can be found from it.
        ITypeBinding item = array.getElementType(); String type = item.isTypeVariable() || item.isParameterizedType() && own.isGenericMethod() || item.isCapture() || item.isWildcardType() ? null : LevelTypes.written(item.getErasure(), at); if (type == null) { odd[0] = true; return true; } type += "[]".repeat(array.getDimensions());
        if (given.size() <= count) { int end = given.isEmpty() ? r.text.indexOf('(', open) + 1 : Code.end((ASTNode) given.get(given.size() - 1)); edits.add(new Report.Edit(end, end, (count > 0 ? ", " : "") + "new " + type + "{}")); return true; } int from = ((ASTNode) given.get(count)).getStartPosition(), to = Code.end((ASTNode) given.get(given.size() - 1)); edits.add(new Report.Edit(from, from, "new " + type + "{")); edits.add(new Report.Edit(to, to, "}")); return true;
      }
      @Override public boolean visit(MethodInvocation c) { return call(c.resolveMethodBinding(), c, Code.end(c.getName()), c.arguments()); } @Override public boolean visit(SuperMethodInvocation c) { return call(c.resolveMethodBinding(), c, Code.end(c.getName()), c.arguments()); }
      @Override public boolean visit(ClassInstanceCreation c) { return call(c.resolveConstructorBinding(), c, Code.end(c.getType()), c.arguments()); }
      @Override public boolean visit(ConstructorInvocation c) { return call(c.resolveConstructorBinding(), c, c.getStartPosition(), c.arguments()); } @Override public boolean visit(SuperConstructorInvocation c) { return call(c.resolveConstructorBinding(), c, c.getExpression() == null ? c.getStartPosition() : Code.end(c.getExpression()), c.arguments()); }
      @Override public boolean visit(EnumConstantDeclaration c) { int end = Code.end(c.getName()); if (r.text.charAt(LevelHelp.past(r, end)) == '(') return call(c.resolveConstructorBinding(), c, end, c.arguments()); if (c.resolveConstructorBinding() != null && isOwn(c.resolveConstructorBinding())) { ITypeBinding item = own.getParameterTypes()[count]; edits.add(new Report.Edit(end, end, "(new " + LevelTypes.written(item.getElementType().getErasure(), c) + "[]".repeat(item.getDimensions()) + "{})")); } return true; }
      private boolean refer(MethodReference m) { if (m.resolveMethodBinding() != null && m.resolveMethodBinding().getMethodDeclaration().isEqualTo(own)) odd[0] = true; return true; }
      @Override public boolean visit(ExpressionMethodReference m) { return refer(m); } @Override public boolean visit(TypeMethodReference m) { return refer(m); } @Override public boolean visit(SuperMethodReference m) { return refer(m); } @Override public boolean visit(CreationReference m) { return refer(m); }
    });
    if (!odd[0]) for (Report.Edit e : edits) p.fix(title, e.start(), e.end(), e.text());
  }

  @Override public boolean visit(InfixExpression n) { fold.check(n); return true; }

  // ---- calls
  private static final List<String> ROUNDING = List.of("UP", "DOWN", "CEILING", "FLOOR", "HALF_UP", "HALF_DOWN", "HALF_EVEN", "UNNECESSARY");
  @Override public boolean visit(MethodInvocation n) {
    String name = n.getName().getIdentifier(); decimals(name, n.getName(), n.arguments(), n.resolveMethodBinding()); clamp(n, name); if (name.equals("write")) writes(n); if (name.startsWith("print")) prints(n, name); if (name.startsWith("forEach")) streams.each(n); return true;
  }
  @Override public boolean visit(SuperMethodInvocation n) { decimals(n.getName().getIdentifier(), n.getName(), n.arguments(), n.resolveMethodBinding()); return true; }
  private void decimals(String name, SimpleName at, List<?> given, IMethodBinding m) {
    int count = given.size(); if (!name.equals("setScale") && !name.equals("divide") || count < 2 || count > (name.equals("divide") ? 3 : 2) || m == null || !Code.is(m.getDeclaringClass(), "java.math.BigDecimal") || !LevelTypes.fits(m, given)) return; Expression last = (Expression) given.get(count - 1); if (!Code.isPrimitive(Code.type(last), "int")) return;
    Report.Problem p = r.add("BigDecimalLegacyMethod", at, "'BigDecimal." + name + "()' gets its rounding mode as a number; 'RoundingMode' has a name for it"); Long mode = Code.whole(last); if (mode != null && mode >= 0 && mode < 8) p.fix("Use 'RoundingMode' enum constant", last, "~java.math.RoundingMode." + ROUNDING.get(mode.intValue()));
  }
  /** Math.max(low, Math.min(x, high)) */
  private void clamp(MethodInvocation n, String name) {
    if (!r.on("MathClampMigration") || r.level < 21 || !name.equals("max") && !name.equals("min") || !Code.calls(n, "java.lang.Math", name) || n.arguments().size() != 2) return; String other = name.equals("max") ? "min" : "max"; Expression first = (Expression) n.arguments().get(0), second = (Expression) n.arguments().get(1), inner, outside;
    if (Code.calls(first, "java.lang.Math", other)) { inner = first; outside = second; } else if (Code.calls(second, "java.lang.Math", other)) { inner = second; outside = first; } else return;
    Expression x = Code.argument(inner, 0), inside = Code.argument(inner, 1); if (LevelHelp.constant(x) != null) { Expression swap = x; x = inside; inside = swap; } if (!LevelTypes.fits(n) || !LevelTypes.fits(inner) || LevelHelp.constant(x) != null) return;
    boolean safe = LevelHelp.constant(inside) != null && !Code.calls(outside, "java.lang.Math", other); if (!safe && !r.on("MathClampMigration.braveMode")) return; Expression low = name.equals("max") ? outside : inside, high = name.equals("max") ? inside : outside; String title = safe ? "Can be replaced with 'Math.clamp()'" : "Replace with 'Math.clamp()' (may change semantics)";
    Report.Problem p = r.add("MathClampMigration", n, "'Math.max()' and 'Math.min()' together do what 'Math.clamp()' does" + (safe ? "" : ", but 'Math.clamp()' fails when the bounds are crossed")); LevelHelp.hoist(p, r, title, n, x, low, high); p.fix(title, n, (n.getExpression() == null ? "Math" : r.text(n.getExpression())) + ".clamp(" + bare(x) + ", " + bare(low) + ", " + bare(high) + ")");
  }
  private String bare(Expression e) { return r.text(Code.bare(e)); }

  // ---- texts in files
  private boolean isUtf8(Expression e) { e = Code.bare(e); IVariableBinding v = Code.variable(e); return v != null && v.getName().equals("UTF_8") && Code.name(v.getDeclaringClass()).equals("java.nio.charset.StandardCharsets") || Code.calls(e, "java.nio.charset.Charset", "forName") && "UTF-8".equalsIgnoreCase(Code.string(Code.argument(e, 0))); }
  @Override public boolean visit(ClassInstanceCreation n) {
    if (!r.on("ReadWriteStringCanBeUsed") || r.level < 11 || n.arguments().size() != 2 || n.getAnonymousClassDeclaration() != null || !Code.is(n.resolveTypeBinding(), "java.lang.String")) return true; Expression bytes = (Expression) n.arguments().get(0), set = (Expression) n.arguments().get(1);
    if (!Code.calls(bytes, "java.nio.file.Files", "readAllBytes") || !LevelTypes.fits(bytes) || !Code.isA(Code.type(set), "java.nio.charset.Charset")) return true; MethodInvocation read = (MethodInvocation) Code.bare(bytes); String path = r.text((ASTNode) read.arguments().get(0));
    Report.Problem p = r.add("ReadWriteStringCanBeUsed", n.getType(), "'Files.readString()' reads a text at once"); LevelHelp.hoist(p, r, "Replace with 'Files.readString()'", n, (ASTNode) read.arguments().get(0), set); p.fix("Replace with 'Files.readString()'", n, files(read) + "readString(" + path + (isUtf8(set) ? "" : ", " + bare(set)) + ")"); return true;
  }
  /** What stands before a method of Files: nothing where all of them are known by their own names. */
  private String files(MethodInvocation n) {
    if (n.getExpression() != null) return r.text(n.getExpression()) + "."; for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && i.isStatic() && i.isOnDemand() && i.getName().getFullyQualifiedName().equals("java.nio.file.Files")) return ""; return "~java.nio.file.Files.";
  }
  private void writes(MethodInvocation n) {
    if (!r.on("ReadWriteStringCanBeUsed") || r.level < 11 || n.arguments().size() < 2 || !Code.calls(n, "java.nio.file.Files", "write") || !LevelTypes.fits(n)) return; Expression bytes = Code.bare((Expression) n.arguments().get(1)); IVariableBinding v = Code.own(bytes); VariableDeclarationFragment d = null;
    if (v != null) { if (v.isField() || v.isParameter() || !(LevelHelp.declared(v, n) instanceof VariableDeclarationFragment f) || f.getInitializer() == null || Code.uses(Code.body(f), v).size() != 1) return; d = f; bytes = Code.bare(f.getInitializer()); }
    if (!Code.calls(bytes, "java.lang.String", "getBytes") || Code.argument(bytes, 0) == null || !Code.isA(Code.type(Code.argument(bytes, 0)), "java.nio.charset.Charset") || Code.receiver(bytes) == null) return; Expression text = Code.receiver(bytes), set = Code.argument(bytes, 0); String title = "Replace with 'Files.writeString()'"; Expression old = (Expression) n.arguments().get(1);
    Report.Problem p = r.add("ReadWriteStringCanBeUsed", n.getName(), "'Files.writeString()' writes a text at once"); if (d != null && !stays(d, text, n)) return;
    LevelHelp.hoist(p, r, title, old, text, set); p.fix(title, n.getName(), n.getExpression() != null ? "writeString" : files(n) + "writeString"); p.fix(title, old, bare(text) + (isUtf8(set) ? "" : ", " + bare(set))); if (d != null) forget(p, title, d, text, set);
  }
  /** Whether a value is still the same at a later place, and can be asked for there. */
  private static boolean stays(ASTNode from, Expression value, ASTNode to) {
    boolean[] same = { LevelHelp.isPure(value) }; ASTNode body = Code.body(from), again = to; if (body == null) return false; boolean inside = Code.body(to) != body; for (ASTNode up = to.getParent(); up != null && !(up.getStartPosition() <= from.getStartPosition() && Code.end(up) >= Code.end(from)); up = up.getParent()) if (Code.isLoop(up)) again = up; int begin = Code.end(from), end = again == to ? to.getStartPosition() : Code.end(again);
    value.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) {
      if (x.resolveBinding() instanceof IVariableBinding v) { same[0] &= !inside || v.isField() || LevelHelp.isFixed(v); for (SimpleName use : Code.uses(body, v.getVariableDeclaration())) if (use.getStartPosition() > begin && use.getStartPosition() < end && (Code.isWritten(use) || isAsked(x) && !isValue(v.getType()) && Code.around(use, Statement.class) != Code.around(to, Statement.class))) same[0] = false; } return true;
    } }); return same[0];
  }
  /** Whether a method of the object that a name stands for gives the value: another call can change what it says. */
  private static boolean isAsked(SimpleName x) { return Code.outmost(x).getParent() instanceof MethodInvocation m && m.getExpression() == Code.outmost(x); }
  private static boolean isValue(ITypeBinding t) { return t.isPrimitive() || Code.isBox(t) || Code.is(t, "java.lang.String") || Code.isA(t, "java.lang.Enum"); }
  /** Takes the declaration of a variable away that nothing uses any more. */
  private void forget(Report.Problem p, String title, VariableDeclarationFragment d, ASTNode... stays) {
    ASTNode s = d.getParent(); List<?> all = s instanceof VariableDeclarationStatement t ? t.fragments() : ((VariableDeclarationExpression) s).fragments(); int at = all.indexOf(d); LevelHelp.hoist(p, r, title, all.size() == 1 ? s : d, stays);
    if (all.size() == 1 && s instanceof VariableDeclarationStatement t) LevelHelp.drop(p, r, title, t); else if (all.size() == 1) p.fix(title, s, ""); else if (at == 0) p.fix(title, d.getStartPosition(), ((ASTNode) all.get(1)).getStartPosition(), ""); else p.fix(title, Code.end((ASTNode) all.get(at - 1)), Code.end(d), "");
  }

  // ---- System.out and IO
  private void prints(MethodInvocation n, String name) {
    if (r.level < 25 || !name.equals("print") && !name.equals("println") || n.getExpression() == null || n.arguments().size() > 1 || !r.on("MigrateToJavaLangIo", "MigrateFromJavaLangIo")) return; IMethodBinding m = n.resolveMethodBinding(); if (m == null || m.getParameterTypes().length == 1 && m.getParameterTypes()[0].isArray() || !LevelTypes.fits(m, n.arguments())) return; if (n.arguments().size() == 1 && Code.type((Expression) n.arguments().get(0)) instanceof ITypeBinding t && t.isArray() && t.getComponentType().isPrimitive() && t.getComponentType().getName().equals("char")) return;
    int from = n.getStartPosition(), to = Code.end(n.getName());
    if (isOut(n.getExpression())) { if (!(n.getExpression() instanceof ParenthesizedExpression) && r.on(isCompact() ? "MigrateToJavaLangIo.processImplicitClasses" : "MigrateToJavaLangIo.processOrdinaryClasses")) { String title = "Replace with 'IO." + name + "()'"; Report.Problem p = r.add("MigrateToJavaLangIo", from, to, "'IO." + name + "()' does the same as 'System.out." + name + "()'"); LevelHelp.hoist(p, r, title, n, from, to); p.fix(title, from, to, (Code.isTaken(n, "IO") ? "java.lang.IO." : "IO.") + name); } }
    else if (Code.name(m.getDeclaringClass()).equals("java.lang.IO")) { String title = "Replace with 'System.out' method"; Report.Problem p = r.add("MigrateFromJavaLangIo", from, to, "'System.out." + name + "()' does the same as 'IO." + name + "()'"); LevelHelp.hoist(p, r, title, n, from, to); p.fix(title, from, to, "System.out." + name); if (Code.bare(Code.argument(n, 0)) instanceof NullLiteral none) p.fix(title, none, "(Object) null"); }
  }
  static boolean isOut(Expression e) { return Code.variable(e) instanceof IVariableBinding v && v.isField() && v.getName().equals("out") && Code.name(v.getDeclaringClass()).equals("java.lang.System"); }
  private boolean isCompact() { return !r.unit.types().isEmpty() && r.unit.types().get(0) instanceof ImplicitTypeDeclaration; }

  // ---- the hash code of a number
  @Override public boolean visit(CastExpression n) {
    if (!r.on("UseHashCodeMethodInspection") || r.level < 8 || !Code.isPrimitive(n.resolveTypeBinding(), "int") || !(Code.bare(n.getExpression()) instanceof InfixExpression e) || e.getOperator() != Operator.XOR || e.hasExtendedOperands()) return true;
    Expression x = Code.bare(e.getLeftOperand()), y = Code.bare(e.getRightOperand()); if (!isUpper(y)) { Expression swap = x; x = y; y = swap; } if (!isUpper(y)) return true; Expression half = Code.bare(((InfixExpression) y).getLeftOperand()); ITypeBinding t = Code.type(x);
    if (!Code.isPrimitive(t, "long") && !Code.is(t, "java.lang.Long") || !LevelHelp.alike(x, half) || !LevelHelp.isPure(x)) return true; ASTNode bits = bits(n, x, half); Expression d = bits == null ? null : value(bits); ITypeBinding type = d == null ? t : Code.type(d); String kind = d == null ? "Long" : "Double", title = "Replace with '" + kind + ".hashCode()'"; Expression from = d == null ? x : d;
    Report.Problem p = r.add("UseHashCodeMethodInspection", n, "'" + kind + ".hashCode()' computes the same number"); LevelHelp.hoist(p, r, title, n, x, half); p.fix(title, n, (type == null || type.isPrimitive() ? kind + ".hashCode(" + r.text(from) + ")" : r.text(from) + ".hashCode()"));
    if (bits instanceof VariableDeclarationFragment f) { if (Code.uses(Code.body(n), Code.own(x)).size() == 2) forget(p, title, f, d); } else if (bits != null) { LevelHelp.hoist(p, r, title, bits, d); LevelHelp.drop(p, r, title, bits); IVariableBinding v = Code.own(x); if (Code.uses(Code.body(n), v).size() == 3 && LevelHelp.declared(v, n) instanceof VariableDeclarationFragment f && f.getInitializer() == null && f.getParent() instanceof VariableDeclarationStatement) forget(p, title, f); } return true;
  }
  private static boolean isUpper(Expression e) { return e instanceof InfixExpression i && i.getOperator() == Operator.RIGHT_SHIFT_UNSIGNED && !i.hasExtendedOperands() && Code.bare(i.getRightOperand()) != null && Code.isPrimitive(Code.type(i.getRightOperand()), "int") && Code.isWholeValue(i.getRightOperand(), 32); }
  private static Expression value(ASTNode bits) { Expression e = bits instanceof VariableDeclarationFragment f ? f.getInitializer() : Code.expression((Statement) bits) instanceof Assignment a ? a.getRightHandSide() : null; return Code.calls(e, "java.lang.Double", "doubleToLongBits") ? Code.bare(Code.argument(e, 0)) : null; }
  /** long bits = Double.doubleToLongBits(x): where a variable that only the hash code reads gets its value. */
  private static ASTNode bits(ASTNode at, Expression a, Expression b) {
    IVariableBinding v = Code.own(a); if (v == null || v.isField() || v.isParameter() || !(LevelHelp.declared(v, at) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof VariableDeclarationStatement) || Code.body(f) != Code.body(at)) return null; List<SimpleName> uses = Code.uses(Code.body(at), v); ASTNode from = f.getInitializer() == null ? null : f; int start = f.getStartPosition(), stop = Integer.MAX_VALUE;
    for (SimpleName use : uses) if (Code.isWritten(use)) { if (use.getStartPosition() > at.getStartPosition()) { stop = Math.min(stop, use.getStartPosition()); continue; } from = Code.isSet(use) && Code.outmost(use).getParent().getParent() instanceof ExpressionStatement s && s.getParent() instanceof Block ? s : null; start = use.getStartPosition(); }
    if (from == null || value(from) == null) return null; ASTNode block = from instanceof Statement s ? s.getParent() : from.getParent().getParent(); boolean near = false; for (ASTNode up = at; up != null; up = up.getParent()) near |= up == block; if (!near) return null;
    int reads = 0; for (SimpleName use : uses) if (!Code.isWritten(use) && use.getStartPosition() > start && use.getStartPosition() < stop) reads++; return reads == 2 && stays(from, value(from), at) ? from : null;
  }

  // ---- lambdas that a method of the library gives
  @Override public boolean visit(LambdaExpression n) {
    if (n.parameters().size() == 1) { if (r.on("LambdaCanBeMethodCall")) call(n); types.parameters(n); } else types.parameters(n); return true;
  }
  private void call(LambdaExpression n) {
    Expression e = Code.bare(n.getBody() instanceof Expression b ? b : Code.list((Block) n.getBody()).size() == 1 && Code.list((Block) n.getBody()).get(0) instanceof ReturnStatement s ? s.getExpression() : null); IVariableBinding x = ((VariableDeclaration) n.parameters().get(0)).resolveBinding(); ITypeBinding type = n.resolveTypeBinding(); if (e == null || x == null || type == null) return;
    if (e instanceof SimpleName && LevelHelp.isSame(x, Code.own(e))) { IMethodBinding m = Code.single(type); if (Code.is(type, "java.util.function.Function") && m != null && m.getParameterTypes().length == 1 && (LevelTypes.shape(m.getParameterTypes()[0]).equals(LevelTypes.shape(m.getReturnType())) || isOpen(n)) && !(LevelTypes.isLoose(x.getType()) && isAsked(n))) offer(n, "Function.identity()", isTyped(n) && !(n.getParent() instanceof MethodInvocation up && Code.calls(up, "java.util.Comparator", "comparing") && up.arguments().size() == 2) ? "~java.util.function.Function.identity()" : null); return; }
    if (!Code.is(type, "java.util.function.Predicate")) return;
    if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT && Code.bare(p.getOperand()) instanceof MethodInvocation m && Code.calls(m, "java.util.function.Predicate", "test") && LevelTypes.fits(m) && LevelHelp.isSame(x, Code.own(Code.argument(m, 0))) && isHeld(m.getExpression()) && fits(Code.type(m.getExpression()), aim(n))) { offer(n, "Pattern.negate()", (Code.bare(m.getExpression()) instanceof SimpleName ? r.text(m.getExpression()) : "(" + bare(m.getExpression()) + ")") + ".negate()", m.getExpression()); return; }
    if (Code.calls(e, "java.util.Objects", "equals") && ((MethodInvocation) e).arguments().size() == 2) { Expression a = Code.argument(e, 0), b = Code.argument(e, 1), other = LevelHelp.isSame(x, Code.own(a)) ? b : LevelHelp.isSame(x, Code.own(b)) ? a : null; if (other != null && isSteady(other)) offer(n, "Predicate.isEqual()", isTyped(n) && Code.uses(other, x).isEmpty() ? "~java.util.function.Predicate.isEqual(" + r.text(other) + ")" : null, other); return; }
    if (!Code.calls(e, "java.util.regex.Matcher", "find", "matches") || !((MethodInvocation) e).arguments().isEmpty() || !Code.calls(Code.receiver(e), "java.util.regex.Pattern", "matcher")) return; MethodInvocation m = (MethodInvocation) Code.bare(Code.receiver(e)); boolean whole = ((MethodInvocation) e).getName().getIdentifier().equals("matches"); String name = whole ? "asMatchPredicate()" : "asPredicate()";
    if ((!whole || r.level >= 11) && LevelHelp.isSame(x, Code.own(Code.argument(m, 0))) && isSteady(m.getExpression())) offer(n, "Pattern." + name, Code.is(x.getType(), "java.lang.String") ? r.text(m.getExpression()) + "." + name : null, m.getExpression());
  }
  /** The type that the place of a lambda asks for. It can say more than that of the lambda: a Predicate<? super String> takes a Predicate<Object> too. */
  private static ITypeBinding aim(Expression n) {
    ASTNode at = Code.outmost(n), up = at.getParent(); if (up instanceof ConditionalExpression c) return aim(c); if (up instanceof LambdaExpression f && Code.single(f.resolveTypeBinding()) != null) return Code.single(f.resolveTypeBinding()).getReturnType(); IMethodBinding m = up instanceof MethodInvocation call && call.arguments().contains(at) ? call.resolveMethodBinding() : null;
    if (m == null) return Code.wanted(n) == null ? Code.type(n) : Code.wanted(n); ITypeBinding[] all = m.getParameterTypes(); int index = ((MethodInvocation) up).arguments().indexOf(at); if (index < all.length - 1 || !m.isVarargs()) return all[index]; ITypeBinding last = all[all.length - 1]; return last.isArray() ? last.getComponentType() : last;
  }
  /** Whether a Predicate can stand where another one is asked for. */
  private static boolean fits(ITypeBinding given, ITypeBinding wanted) {
    ITypeBinding own = LevelTypes.argument(given, "java.util.function.Predicate", 0), to = LevelTypes.argument(wanted, "java.util.function.Predicate", 0); if (own == null || to == null) return true; if (own.isCapture()) own = own.getWildcard(); if (to.isCapture()) to = to.getWildcard();
    if (!to.isWildcardType()) return LevelTypes.shape(own).equals(LevelTypes.shape(to)); if (to.getBound() == null) return true; boolean below = own.isWildcardType() && (own.getBound() == null || own.isUpperbound()); if (own.isWildcardType()) own = own.getBound() == null ? own.getErasure() : own.getBound();
    return to.isUpperbound() ? own.isSubTypeCompatible(to.getBound()) : !below && to.getBound().isSubTypeCompatible(own);
  }
  /** Whether a method says that it overrides one, even if that one can't be found. */
  private static boolean isMarked(MethodDeclaration n) { for (Object item : n.modifiers()) if (item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Override")) return true; return false; }
  /** Whether a generic call takes the function. */
  private static boolean isAsked(LambdaExpression n) { return Code.outmost(n).getParent() instanceof MethodInvocation call && call.resolveMethodBinding() != null && call.resolveMethodBinding().getMethodDeclaration().getTypeParameters().length > 0; }
  /** Whether the call that takes a function finds the type of its result by itself. */
  private static boolean isOpen(LambdaExpression n) {
    ASTNode at = Code.outmost(n), call = at.getParent(); IMethodBinding m = call instanceof MethodInvocation i && i.arguments().contains(at) ? i.resolveMethodBinding() : null; int index = m == null ? -1 : ((MethodInvocation) call).arguments().indexOf(at); if (index < 0) return false; m = m.getMethodDeclaration(); if (index >= m.getParameterTypes().length) return false;
    ITypeBinding to = m.getParameterTypes()[index]; ITypeBinding[] given = to.getTypeArguments(); if (given.length != 2) return false; ITypeBinding back = given[1].isWildcardType() ? given[1].getBound() : given[1]; for (ITypeBinding own : m.getTypeParameters()) if (own.isEqualTo(back)) return true; return false;
  }
  /** Whether a generic call in the place of a lambda learns its types there: a cast doesn't tell them. */
  private static boolean isTyped(LambdaExpression n) { return !(Code.outmost(n).getParent() instanceof CastExpression); }
  /** The code is null where the call would have another type than the lambda. */
  private void offer(LambdaExpression n, String call, String code, ASTNode... stays) { Report.Problem p = r.add("LambdaCanBeMethodCall", n, "'" + (call.equals("Pattern.negate()") ? "negate()" : call) + "' gives the same function"); if (code == null) return; String title = "Replace lambda expression with '" + call + "'"; p.fix(title, n, code); LevelHelp.hoist(p, r, title, n, stays); }
  /** Whether an expression has the same value whenever it is asked. */
  private static boolean isSteady(Expression e) {
    e = Code.bare(e); if (e == null) return false; if (e instanceof ThisExpression || e instanceof TypeLiteral || e instanceof NullLiteral || e.resolveConstantExpressionValue() != null) return true; if (e instanceof InfixExpression i) { boolean all = isSteady(i.getLeftOperand()) && isSteady(i.getRightOperand()); for (Object item : i.extendedOperands()) all &= isSteady((Expression) item); return all; }
    if (e instanceof PrefixExpression p) return p.getOperator() != PrefixExpression.Operator.INCREMENT && p.getOperator() != PrefixExpression.Operator.DECREMENT && isSteady(p.getOperand());
    IVariableBinding v = Code.variable(e); if (v == null) return false; Expression in = e instanceof FieldAccess f ? f.getExpression() : e instanceof QualifiedName q && q.getQualifier().resolveBinding() instanceof IVariableBinding ? q.getQualifier() : null;
    return (in == null || Code.bare(in) instanceof ThisExpression || (v.getDeclaringClass() == null || v.getDeclaringClass().isRecord()) && isSteady(in)) && (v.isField() ? Modifier.isFinal(v.getModifiers()) : LevelHelp.isFixed(v));
  }
  /** Whether the variable that an expression ends with is set once. A record gives its values away through methods. */
  private static boolean isHeld(Expression e) { IVariableBinding v = Code.variable(e); return v != null && (v.isField() ? Modifier.isFinal(v.getModifiers()) && (Code.own(e) != null || !v.getDeclaringClass().isRecord() || Modifier.isStatic(v.getModifiers())) : LevelHelp.isFixed(v)); }

  // ---- null and a value for it
  /** Which variable a condition compares with null. */
  static Expression asked(Expression test) { return Code.bare(test) instanceof InfixExpression e && !e.hasExtendedOperands() && (e.getOperator() == Operator.EQUALS || e.getOperator() == Operator.NOT_EQUALS) ? Code.isNull(e.getLeftOperand()) ? e.getRightOperand() : Code.isNull(e.getRightOperand()) ? e.getLeftOperand() : null : null; }
  static boolean isAbsent(Expression test) { return ((InfixExpression) Code.bare(test)).getOperator() == Operator.EQUALS; }
  @Override public boolean visit(ConditionalExpression n) {
    Expression v = r.on("ReplaceNullCheck") && r.level >= 9 ? asked(n.getExpression()) : null; if (v == null) return true; boolean none = isAbsent(n.getExpression()); Expression value = none ? n.getThenExpression() : n.getElseExpression(), same = none ? n.getElseExpression() : n.getThenExpression(); String how = instead(v, same, value); if (how == null) return true;
    Report.Problem p = r.add("ReplaceNullCheck", n, "'" + how.substring(0, how.indexOf('(')).substring(11) + "()' gives a value or another one in place of null"); if (r.on("ReplaceNullCheck.noWarningReplacementBigger")) p.offered(); String title = "Replace conditional expression with 'Objects." + how.substring(19, how.indexOf('(')) + "()' call"; p.fix(title, n, how); LevelHelp.hoist(p, r, title, n, value); return true;
  }
  @Override public boolean visit(IfStatement n) {
    Expression v = r.on("ReplaceNullCheck") && r.level >= 9 ? asked(n.getExpression()) : null; if (v == null) return true; boolean none = isAbsent(n.getExpression()); Statement yes = Code.only(n.getThenStatement()), no = n.getElseStatement() != null ? Code.only(n.getElseStatement()) : Code.after(n), last = n.getElseStatement() == null ? no : n; if (yes == null || no == null || last != n && !(yes instanceof ReturnStatement && no instanceof ReturnStatement) || yes instanceof VariableDeclarationStatement) return true;
    Statement full = none ? no : yes; Expression[] apart = LevelHelp.apart(none ? yes : no, full, v); if (apart == null) return true; Expression value = apart[0], same = apart[1]; if (Code.outmost(value).getParent() instanceof Expression up && up.resolveConstantExpressionValue() != null && (up instanceof PrefixExpression || !LevelHelp.isPlain(value))) return true; String how = instead(v, same, value); if (how == null) return true; String name = how.substring(19, how.indexOf('(')), title = "Replace 'if' statement with 'Objects." + name + "()' call";
    // A short one stays as it is: the call would not say it in fewer words.
    String kept = LevelHelp.kept(r, n.getStartPosition(), Code.end(last), r.line(n.getStartPosition()), full, value); int length = n.getLength() + (last == n ? 0 : last.getLength()), wanted = full.getLength() + value.getLength() + (name.endsWith("Get") ? 3 : 0) + 62; Report.Problem p = r.add("ReplaceNullCheck", n.getStartPosition(), n.getStartPosition() + 2, "'Objects." + name + "()' says this 'if' in one call");
    if (length < wanted && r.on("ReplaceNullCheck.noWarningReplacementBigger")) p.offered(); p.fix(title, n.getStartPosition(), Code.end(last), kept + LevelHelp.with(r, full, Map.of(same, how))); return true;
  }
  private String instead(Expression v, Expression same, Expression value) {
    IVariableBinding own = Code.variable(v); ITypeBinding type = Code.type(v), given = Code.type(value); if (own == null || same == null || value == null || !LevelHelp.alike(v, same) || type == null || given == null || type.isPrimitive() || !LevelHelp.isSure(value) || !LevelHelp.isPlain(value) && LevelHelp.isKnown(v) || given.isPrimitive() && Code.isBox(type) && !Code.boxed(given).equals(type.getName())) return null; Expression e = Code.bare(value); String name = r.text(Code.bare(v)), start = "~java.util.Objects.requireNonNullElse";
    if (e.resolveConstantExpressionValue() != null || e instanceof ThisExpression || e instanceof TypeLiteral || Code.variable(e) instanceof IVariableBinding known && (!known.isField() || known.getDeclaringClass() != null && Modifier.isFinal(known.getModifiers())) || Code.calls(e, "java.util.Collections") && ((MethodInvocation) e).getName().getIdentifier().startsWith("empty")) return start + "(" + name + ", " + r.text(value) + ")"; if (!LevelHelp.isClosed(e, List.of())) return null;
    String get = null; if (e instanceof ClassInstanceCreation c && c.arguments().isEmpty() && c.getExpression() == null && c.getAnonymousClassDeclaration() == null) get = r.text(c.getType()).replaceAll("<.*>", "") + "::new";
    else if (e instanceof MethodInvocation m && m.arguments().isEmpty() && m.typeArguments().isEmpty() && m.getExpression() == null) get = LevelHelp.object(m) == null ? null : LevelHelp.object(m) + "::" + m.getName();
    else if (e instanceof MethodInvocation m && m.arguments().isEmpty() && m.typeArguments().isEmpty() && (Code.variable(m.getExpression()) != null ? LevelHelp.isFixed(Code.variable(m.getExpression())) : m.getExpression() instanceof Name || Code.bare(m.getExpression()) instanceof TypeLiteral)) get = r.text(m.getExpression()) + "::" + m.getName(); return start + "Get(" + name + ", " + (get != null ? get : "() -> " + r.text(e)) + ")";
  }

  // ---- texts and declarations
  @Override public boolean visit(TextBlock n) {
    if (!r.on("TextBlockBackwardMigration")) return true; String line = r.line(n.getStartPosition()); List<String> parts = lines(r.text(n)); String code = parts.isEmpty() ? "\"\"" : String.join(" +" + line + "        ", parts);
    if (parts.size() > 1 && (n.getParent() instanceof CastExpression || n.getParent() instanceof MethodInvocation m && m.getExpression() == n)) code = "(" + code + ")"; r.add("TextBlockBackwardMigration", n, "An ordinary string can hold this text").fix("Replace with regular string literal", n, code); return true;
  }
  /** The lines of a text block as ordinary strings, with its escapes as they are written. */
  private static List<String> lines(String block) {
    List<String> all = block.substring(3, block.length() - 3).lines().skip(1).toList(), out = new ArrayList<>(); int most = Integer.MAX_VALUE; if (block.charAt(block.length() - 4) == '\n') { all = new ArrayList<>(all); all.add(""); }
    for (int i = 0; i < all.size(); i++) if (!all.get(i).isBlank() || i == all.size() - 1) most = Math.min(most, all.get(i).length() - all.get(i).stripLeading().length()); StringBuilder now = new StringBuilder();
    for (int i = 0; i < all.size(); i++) {
      String s = all.get(i).isBlank() ? "" : all.get(i).substring(most).stripTrailing(); boolean on = false;
      for (int at = 0; at < s.length(); at++) { char c = s.charAt(at); if (c == '"') now.append("\\\""); else if (c != '\\') now.append(c); else if (++at == s.length()) on = true; else if (s.charAt(at) == 's') now.append(' '); else now.append(c).append(s.charAt(at)); }
      if (on) continue; if (i < all.size() - 1) now.append("\\n"); if (!now.isEmpty()) out.add("\"" + now + "\""); now.setLength(0);
    } return out;
  }
  @Override public boolean visit(VariableDeclarationStatement n) { types.declaration(n.getType(), n.fragments(), n.modifiers()); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { types.declaration(n.getType(), n.fragments(), n.modifiers()); return true; }
  @Override public boolean visit(EnhancedForStatement n) { types.each(n); streams.loop(n); return true; }
  @Override public boolean visit(RecordPattern n) { types.patterns(n); return true; }
  @Override public boolean visit(PatternInstanceofExpression n) { records.check(n); return true; }
  @Override public boolean visit(SwitchStatement n) { switches.statement(n); return true; }
  @Override public boolean visit(SwitchExpression n) { switches.expression(n); return true; }

  // ---- loops
  @Override public boolean visit(ForStatement n) { loops.repeat(n); loops.removeIf(n); loops.replaceAll(n); streams.loop(n); return true; }
  @Override public boolean visit(WhileStatement n) { loops.removeIf(n); return true; }
}
