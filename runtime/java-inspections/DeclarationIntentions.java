import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;

/** Classes, members, parameters and imports. */
final class DeclarationIntentions {
  private final Intentions i; private final String end;
  DeclarationIntentions(Intentions i) { this.i = i; end = i.end; }

  void offer() {
    ImportDeclaration line = up(ImportDeclaration.class); if (line != null) { if (line.isStatic()) qualify(line); else if (line.isOnDemand()) single(line); return; }
    comma(); BodyDeclaration member = member(); if (member == null) return;
    if (member instanceof FieldDeclaration f && f.fragments().size() == 1) field(f, (VariableDeclarationFragment) f.fragments().get(0));
    if (member instanceof MethodDeclaration m && i.at <= (m.getBody() == null ? Code.end(m) : m.getBody().getStartPosition())) method(m);
    if (member instanceof AbstractTypeDeclaration t) type(t); if (member instanceof EnumConstantDeclaration c && c.getParent() instanceof EnumDeclaration e) sort(e);
    local(); cast(); names();
  }
  private <T extends ASTNode> T up(Class<T> kind) { for (ASTNode up = i.node; up != null; up = up.getParent()) if (kind.isInstance(up)) return kind.cast(up); return null; }
  private BodyDeclaration member() { return up(BodyDeclaration.class); }
  private static boolean isConstructor(MethodDeclaration m) { return m.isConstructor() || m.isCompactConstructor(); }
  private static boolean isVoid(Type t) { return t instanceof PrimitiveType p && p.getPrimitiveTypeCode() == PrimitiveType.VOID; }
  @SuppressWarnings("unchecked") private static List<BodyDeclaration> members(AbstractTypeDeclaration t) { return t.bodyDeclarations(); }
  private static AbstractTypeDeclaration owner(ASTNode n) { return n.getParent() instanceof AbstractTypeDeclaration t ? t : null; }
  private static List<MethodDeclaration> constructors(AbstractTypeDeclaration t) { List<MethodDeclaration> all = new ArrayList<>(); for (BodyDeclaration b : members(t)) if (b instanceof MethodDeclaration m && isConstructor(m)) all.add(m); return all; }
  private static boolean isFixed(BodyDeclaration b) { return Modifier.isStatic(b.getModifiers()) || owner(b) instanceof TypeDeclaration t && t.isInterface() && b instanceof FieldDeclaration; }
  private static String access(int modifiers) { return Modifier.isPublic(modifiers) ? "public " : Modifier.isProtected(modifiers) ? "protected " : Modifier.isPrivate(modifiers) ? "private " : ""; }
  private String value(ITypeBinding t) {
    if (t == null || !t.isPrimitive()) return "null"; return switch (t.getName()) { case "boolean" -> "false"; case "long" -> "0L"; case "float" -> "0.0F"; case "double" -> "0.0"; case "char" -> "'\\0'"; case "byte", "short" -> "(" + t.getName() + ") 0"; default -> "0"; };
  }
  private static final List<String> BOXED = List.of("int", "Integer", "long", "Long", "boolean", "Boolean", "char", "Character", "byte", "Byte", "short", "Short", "float", "Float", "double", "Double");
  private String boxed(ITypeBinding t) { return t.isPrimitive() ? BOXED.get(BOXED.indexOf(t.getName()) + 1) : i.type(t); }

  // ---- fields
  private void field(FieldDeclaration f, VariableDeclarationFragment v) {
    AbstractTypeDeclaration in = owner(f); IVariableBinding b = v.resolveBinding(); if (b == null) return; for (ASTNode up = i.node; up != f; up = up.getParent()) if (up instanceof LambdaExpression || up instanceof AnonymousClassDeclaration) return;
    String level = i.indent(f); Expression value = v.getInitializer();
    if (value != null && in != null && !(in instanceof TypeDeclaration t && t.isInterface()) && !(in instanceof RecordDeclaration && !isFixed(f))) {
      String code = value instanceof ArrayInitializer ? "new " + i.type(b.getType()) + i.text(value) : i.text(value), name = v.getName().getIdentifier(), deeper = level + i.step(), alone = name + " = " + Intentions.moved(code, level, deeper) + ";";
      if (!isFixed(f)) i.offer("Move initializer to constructor", p -> {
        p.fix("", Code.end(v.getName()) + 2 * v.getExtraDimensions(), Code.end(v), ""); List<MethodDeclaration> all = constructors(in).stream().filter(m -> !(begin(m) instanceof ConstructorInvocation)).toList();
        for (MethodDeclaration m : all) { boolean hidden = m.parameters().stream().anyMatch(x -> ((SingleVariableDeclaration) x).getName().getIdentifier().equals(name)); first(p, m, (hidden ? "this." : "") + alone); }
        if (constructors(in).isEmpty()) p.fix("", Code.end(f), Code.end(f), end + end + level + (in instanceof EnumDeclaration ? "" : access(in.getModifiers())) + in.getName() + "() {" + end + deeper + alone + end + level + "}" + gap(in, f));
      });
      i.offer("Split into declaration and initialization", p -> { p.fix("", Code.end(v.getName()) + 2 * v.getExtraDimensions(), Code.end(v), ""); p.fix("", Code.end(f), Code.end(f), end + end + level + (isFixed(f) ? "static " : "") + "{" + end + deeper + alone + end + level + "}" + gap(in, f)); });
    }
    if (i.on(v.getName())) onlyIn(f, v, b); if (!i.on(v.getName()) || !isOwn(b) || in == null) return; atomic(b, f.getType(), v, f, f.modifiers()); local(b, f, v);
  }
  /** A field that only one method has, and sets before it reads it, is a variable of that method. */
  private void onlyIn(FieldDeclaration f, VariableDeclarationFragment v, IVariableBinding b) {
    if (f.fragments().size() != 1 || !Modifier.isPrivate(f.getModifiers()) || f.modifiers().stream().anyMatch(x -> x instanceof Annotation) || v.getExtraDimensions() > 0 || v.getInitializer() != null && !Code.isEffectFree(v.getInitializer())) return;
    List<SimpleName> uses = Code.uses(i.unit, b).stream().filter(n -> n != v.getName()).sorted(Comparator.comparingInt(ASTNode::getStartPosition)).toList(); if (uses.isEmpty()) return; SimpleName first = uses.get(0); MethodDeclaration m = Code.around(first, MethodDeclaration.class);
    if (m == null || m.isConstructor() || !(Code.around(first, Statement.class) instanceof ExpressionStatement s) || !(s.getParent() instanceof Block in) || !(s.getExpression() instanceof Assignment a) || a.getOperator() != Assignment.Operator.ASSIGN || Code.bare(a.getLeftHandSide()) != Code.reference(first)) return;
    for (SimpleName n : uses) if (n != first && (n.getStartPosition() < Code.end(s) || n.getStartPosition() > Code.end(in)) || Code.body(n) != Code.body(first) || Code.reference(n) instanceof FieldAccess x && !(x.getExpression() instanceof ThisExpression) || Code.reference(n) instanceof QualifiedName) return; String name = v.getName().getIdentifier();
    boolean[] taken = { false }; m.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { taken[0] |= n.isDeclaration() && n.getIdentifier().equals(name); return true; } }); if (taken[0]) return; int from = i.unit.getExtendedStartPosition(f), to = Code.end(f); while (from > 0 && (i.text.charAt(from - 1) == ' ' || i.text.charAt(from - 1) == '\t')) from--; if (from == 0 || i.text.charAt(from - 1) != '\n' || i.hasComment(from, to)) return;
    while (to < i.text.length() && i.text.charAt(to) != '\n') if (!Character.isWhitespace(i.text.charAt(to++))) return; int start = from, stop = to + 1; String type = i.text(f.getType());
    i.offer("Convert field to local variable in method '" + m.getName() + "'", p -> { p.fix("", start, stop, ""); p.fix("", a.getLeftHandSide(), type + " " + name); for (SimpleName n : uses) if (n != first && Code.reference(n) != n) p.fix("", Code.reference(n), name); });
  }
  /** An empty line before the next member where there is none. */
  private String gap(AbstractTypeDeclaration in, BodyDeclaration after) { int at = members(in).indexOf(after); if (at < 0 || at + 1 >= members(in).size()) return ""; return i.r.text(Code.end(after), members(in).get(at + 1).getStartPosition()).chars().filter(c -> c == '\n').count() > 1 ? "" : end; }
  private static Statement begin(MethodDeclaration m) { return m.getBody() == null || m.getBody().statements().isEmpty() ? null : (Statement) m.getBody().statements().get(0); }
  /** A statement before the others of a body, only behind a call of the constructor above. */
  private void first(Report.Problem p, MethodDeclaration m, String code) {
    String in = i.indent(m) + i.step(); Statement begin = begin(m); Block body = m.getBody();
    if (begin instanceof SuperConstructorInvocation) p.fix("", Code.end(begin), Code.end(begin), end + in + code); else if (begin != null) p.fix("", begin.getStartPosition(), begin.getStartPosition(), code + end + i.indent(begin));
    else p.fix("", body.getStartPosition(), Code.end(body), "{" + end + in + code + (i.r.text(body.getStartPosition() + 1, Code.end(body) - 1).isBlank() ? "" : i.r.text(body.getStartPosition() + 1, Code.end(body) - 1).stripTrailing()) + end + i.indent(m) + "}");
  }
  /** Nothing outside this file can use it. */
  private boolean isOwn(IVariableBinding v) { if (!v.isField() || Modifier.isPrivate(v.getModifiers())) return true; for (ITypeBinding t = v.getDeclaringClass(); t != null; t = t.getDeclaringClass()) if (Modifier.isPrivate(t.getModifiers()) || t.isLocal() || t.isAnonymous()) return true; return false; }

  /** try (x) { … } takes a name only. */
  private boolean isResource(IVariableBinding v) { return Code.uses(i.unit, v).stream().anyMatch(n -> (n.getParent() instanceof FieldAccess f ? f : n).getLocationInParent() == TryStatement.RESOURCES2_PROPERTY); }
  // x becomes an AtomicInteger, a ThreadLocal<…>: x → x.get(), x = v → x.set(v), x++ → x.getAndIncrement().
  private void atomic(IVariableBinding v, Type written, VariableDeclarationFragment f, ASTNode whole, List<?> modifiers) {
    if (isResource(v)) return; ITypeBinding t = v.getType(); if (t.isArray() || Code.name(t).startsWith("java.util.concurrent.atomic.") || Code.is(t, "java.lang.ThreadLocal")) return; String kind = t.isPrimitive() ? t.getName() : ""; boolean counts = kind.equals("int") || kind.equals("long");
    String name = counts ? kind.equals("int") ? "AtomicInteger" : "AtomicLong" : kind.equals("boolean") ? "AtomicBoolean" : "AtomicReference", full = "~java.util.concurrent.atomic." + name, value = f.getInitializer() == null ? "" : i.text(f.getInitializer()); if (!value.isEmpty() && !fits(f.getInitializer(), t)) return;
    i.offer("Convert to atomic", p -> { if (whole instanceof VariableDeclarationStatement d && d.fragments().size() > 1) { alone(p, d, f, full + (name.equals("AtomicReference") ? "<" + boxed(t) + ">" : ""), "new " + full + (name.equals("AtomicReference") ? "<>" : "") + "(" + value + ")"); used(p, v, f, counts); return; } declared(p, written, f, modifiers, v.isField(), full + (name.equals("AtomicReference") ? "<" + boxed(t) + ">" : ""), "new " + full + (name.equals("AtomicReference") ? "<>" : "") + "(" + value + ")"); used(p, v, f, counts); });
  }
  private void local(IVariableBinding v, FieldDeclaration f, VariableDeclarationFragment d) {
    if (isResource(v)) return; ITypeBinding t = v.getType(); if (Code.name(t).startsWith("java.util.concurrent.atomic.") || Code.is(t, "java.lang.ThreadLocal")) return; Expression init = d.getInitializer(); if (init instanceof ArrayInitializer) return; if (init != null && !fits(init, t)) return; String value = init == null ? t.isPrimitive() ? value(t) : null : wide(init, t)[0] + i.text(init) + wide(init, t)[1];
    i.offer("Convert to 'ThreadLocal'", p -> { declared(p, f.getType(), d, f.modifiers(), true, "ThreadLocal<" + (t.isArray() ? i.type(t) : boxed(t)) + ">", value == null ? "new ThreadLocal<>()" : "ThreadLocal.withInitial(() -> " + value + ")"); used(p, v, d, false); });
  }
  /** int a = 1, b; with another type for one of them: each gets a declaration of its own. */
  private void alone(Report.Problem p, VariableDeclarationStatement d, VariableDeclarationFragment f, String type, String value) {
    List<?> all = d.fragments(); String in = i.indent(d), before = i.r.text(d.getStartPosition(), d.getType().getStartPosition()), old = i.text(d.getType()); if (all.get(0) == f) p.fix("", d.getType(), type);
    for (int k = 1; k < all.size(); k++) p.fix("", Code.end((ASTNode) all.get(k - 1)), ((ASTNode) all.get(k)).getStartPosition(), ";" + end + in + before + (all.get(k) == f ? type : old) + " "); if (f.getInitializer() != null) p.fix("", f.getInitializer(), value); else p.fix("", Code.end(f.getName()), Code.end(f.getName()), " = " + value);
  }
  private void declared(Report.Problem p, Type written, VariableDeclarationFragment f, List<?> modifiers, boolean isField, String type, String value) {
    boolean isFinal = false; for (Object m : modifiers) if (m instanceof Modifier x) { if (x.isFinal()) isFinal = true; if (x.isVolatile()) p.fix("", x.getStartPosition(), Code.end(x) + 1, ""); }
    p.fix("", written, (isField && !isFinal ? "final " : "") + type); p.fix("", Code.end(f.getName()), Code.end(f), " = " + value);
  }
  /** Whether a value can stand for the boxed type without a conversion. */
  private static boolean fits(Expression value, ITypeBinding t) { ITypeBinding own = Code.type(value); return own != null && (!t.isPrimitive() || own.isEqualTo(t) || t.getName().equals("long") && Code.isWhole(own) || own.getName().equals(BOXED.get(BOXED.indexOf(t.getName()) + 1))); }
  /** What stands before and behind a smaller number where a Long is wanted. */
  private static String[] wide(Expression value, ITypeBinding t) {
    ITypeBinding own = Code.type(value); if (!t.getName().equals("long") || own == null || own.getName().equals("long") || own.getName().equals("Long")) return new String[] { "", "" };
    return value instanceof NumberLiteral ? new String[] { "", "L" } : Intentions.rank(value) < 14 ? new String[] { "(long) (", ")" } : new String[] { "(long) ", "" };
  }
  private void used(Report.Problem p, IVariableBinding v, VariableDeclarationFragment f, boolean counts) {
    ITypeBinding t = v.getType(); int before = p.edits.size();
    for (SimpleName use : Code.uses(i.unit, v)) {
      if (use == f.getName()) continue; Expression own = Code.reference(use); ASTNode at = Code.outmost(own), up = at.getParent(); String name = i.text(own); boolean statement = up.getParent() instanceof ExpressionStatement || up.getParent() instanceof LambdaExpression l && l.getBody() == up && Code.single(l.resolveTypeBinding()) != null && Code.isPrimitive(Code.single(l.resolveTypeBinding()).getReturnType(), "void") || up.getParent() instanceof ForStatement s && s.getExpression() != up || up.getParent() instanceof YieldStatement y && y.isImplicit() && y.getParent() instanceof SwitchStatement;
      if (up instanceof Assignment a && a.getLeftHandSide() == at) {
        Expression value = a.getRightHandSide(); Assignment.Operator o = a.getOperator(); String sign = o.toString().substring(0, o.toString().length() - 1); if (value instanceof ArrayInitializer) { p.edits.clear(); return; }
        if (o == Assignment.Operator.ASSIGN && statement && fits(value, t)) { String[] wide = counts ? new String[] { "", "" } : wide(value, t); p.fix("", at.getStartPosition(), value.getStartPosition(), name + ".set(" + wide[0]); p.fix("", Code.end(value), Code.end(value), wide[1] + ")"); }
        else if (counts && (sign.equals("+") || sign.equals("-")) && fits(value, t)) { boolean held = sign.equals("-") && Intentions.rank(value) < 14; p.fix("", at.getStartPosition(), value.getStartPosition(), name + ".addAndGet(" + (sign.equals("-") ? held ? "-(" : "-" : "")); p.fix("", Code.end(value), Code.end(value), held ? "))" : ")"); }
        else if (!sign.isEmpty() && statement) { boolean narrow = t.isPrimitive() && !fits(value, t), held = Intentions.rank(value) < 14; p.fix("", at.getStartPosition(), value.getStartPosition(), name + ".set(" + (narrow ? "(" + t.getName() + ") (" : "") + name + ".get() " + sign + " " + (held ? "(" : "")); p.fix("", Code.end(value), Code.end(value), (held ? ")" : "") + (narrow ? "))" : ")")); }
        else { p.edits.clear(); return; }
      } else if (up instanceof PostfixExpression || up instanceof PrefixExpression x && (x.getOperator() == PrefixExpression.Operator.INCREMENT || x.getOperator() == PrefixExpression.Operator.DECREMENT)) {
        boolean more = (up instanceof PostfixExpression x ? x.getOperator().toString() : ((PrefixExpression) up).getOperator().toString()).equals("++"); String word = more ? "Increment" : "Decrement";
        if (counts) p.fix("", up, name + (up instanceof PostfixExpression ? ".getAnd" + word + "()" : "." + word.toLowerCase() + "AndGet()")); else if (statement) p.fix("", up, name + ".set(" + (t.getName().matches("byte|short|char") ? "(" + t.getName() + ") (" : "") + name + ".get() " + (more ? "+" : "-") + " 1" + (t.getName().matches("byte|short|char") ? ")" : "") + ")"); else { p.edits.clear(); return; }
      } else p.fix("", Code.end(own), Code.end(own), ".get()");
    }
    if (before == 0) p.edits.clear();
  }

  /** A local variable that becomes atomic. */
  private void local() {
    Statement s = i.statement(); if (!(s instanceof VariableDeclarationStatement d)) return; VariableDeclarationFragment f = (VariableDeclarationFragment) d.fragments().get(0); for (Object x : d.fragments()) { VariableDeclarationFragment one = (VariableDeclarationFragment) x; if (i.on(one.getName())) f = one; if (d.fragments().size() > 1 && (one.getExtraDimensions() > 0 || !(d.getParent() instanceof Block))) return; } IVariableBinding v = f.resolveBinding();
    if (v != null && i.on(f.getName()) && !(f.getInitializer() instanceof ArrayInitializer)) atomic(v, d.getType(), f, d, d.modifiers());
  }

  // ---- methods
  private void method(MethodDeclaration m) {
    AbstractTypeDeclaration in = owner(m); if (in == null) return; boolean named = i.on(m.getName()), constructor = isConstructor(m); List<?> all = m.parameters(); int open = Code.end(m.getName()), close = m.isCompactConstructor() ? open : i.text.indexOf(')', all.isEmpty() ? open : Code.end((ASTNode) all.get(all.size() - 1)));
    boolean listed = i.at > open && i.at <= close; SingleVariableDeclaration at = null; for (Object p : all) if (i.on((ASTNode) p)) { at = (SingleVariableDeclaration) p; break; }
    if (m.getBody() != null && !m.isCompactConstructor()) {
      List<SingleVariableDeclaration> free = new ArrayList<>(); for (Object p : all) if (stored(m, (SingleVariableDeclaration) p) == null && !isLocal(((SingleVariableDeclaration) p).resolveBinding(), m)) free.add((SingleVariableDeclaration) p); boolean isInterface = in instanceof TypeDeclaration t && t.isInterface();
      if (!isInterface && (!(in instanceof RecordDeclaration) || isFixed(m))) {
        if (named && !free.isEmpty() || listed && free.size() > 1) i.offer("Bind " + (constructor ? "constructor" : "method") + " parameters to fields", p -> bind(p, in, m, free)); SingleVariableDeclaration own = at; if (own != null && free.contains(own)) store(in, m, own); if (own != null && free.contains(own)) i.offer("Create field for parameter '" + own.getName() + "'", p -> bind(p, in, m, List.of(own)));
      }
      if (at != null && at.resolveBinding() != null && Code.uses(m.getBody(), at.resolveBinding()).isEmpty() && !at.getName().getIdentifier().startsWith("ignored") && (constructor || m.resolveBinding() != null && Code.overridden(m.resolveBinding()) == null)) { String name = at.getName().getIdentifier(), next = "ignored" + Character.toUpperCase(name.charAt(0)) + name.substring(1); SingleVariableDeclaration own = at; i.offer("Rename '" + name + "' to '" + next + "'", p -> { p.fix("", own.getName(), next); tag(p, m, name, next); }); }
      if (i.at >= m.getName().getStartPosition() || !constructor && i.on(m.getReturnType2())) oneExit(m);
    }
    if (!all.isEmpty() && !m.isCompactConstructor() && i.at >= start(m)) overload(in, m, all, at);
    if (m.isCompactConstructor() && in instanceof RecordDeclaration r) { overload(r); String code = components(r), level = i.indent(m); i.offer("Convert compact constructor to canonical", p -> { p.fix("", open, open, "(" + code + ")"); int last = Code.end(m.getBody()) - 1; String inner = i.r.text(m.getBody().getStartPosition() + 1, last), after = assigned(r, level + i.step()); p.fix("", m.getBody().getStartPosition() + 1 + inner.stripTrailing().length(), last, end + after + end + level); }); }
    if (in instanceof TypeDeclaration t && t.isInterface() && !constructor) {
      if (m.getBody() == null && !isFunction(m)) { String level = i.indent(m); Type result = m.getReturnType2(); int from = start(m); i.offer("Make '" + m.getName() + "()' default", p -> { for (Object x : m.modifiers()) if (x instanceof Modifier a && a.isAbstract()) p.fix("", a.getStartPosition(), Code.end(a) + 1, ""); p.fix("", typed(m), typed(m), "default "); int stop = i.text.lastIndexOf(';', Code.end(m)); p.fix("", stop, stop + 1, " " + i.block(isVoid(result) ? "" : "return " + value(result.resolveBinding()) + ";", level)); }); if (from < 0) return; }
      else if (i.r.level >= 9 && !Modifier.isPrivate(m.getModifiers()) && (named || i.at < open) && isInside(m) && Code.overridden(m.resolveBinding()) == null) i.offer("Make '" + m.getName() + "()' private", p -> { boolean set = false; for (Object x : m.modifiers()) if (x instanceof Modifier a && (a.isDefault() || a.isPublic())) { p.fix("", a.getStartPosition(), a.isDefault() && !set ? Code.end(a) : Code.end(a) + 1, a.isDefault() && !set ? "private" : ""); set |= a.isDefault(); } if (!set) p.fix("", typed(m), typed(m), "private "); });
    }
    if (m.thrownExceptionTypes().size() > 1 && m.thrownExceptionTypes().stream().anyMatch(t -> i.on((ASTNode) t))) thrown(m);
  }
  /** Whether the type of a parameter names a type variable that a field can't name. */
  private static boolean isLocal(IVariableBinding v, MethodDeclaration m) { return v == null || isLocal(v.getType(), m); }
  private static boolean isLocal(ITypeBinding t, MethodDeclaration m) { if (t.isTypeVariable()) return t.getDeclaringMethod() != null || Modifier.isStatic(m.getModifiers()); if (t.isArray()) return isLocal(t.getElementType(), m); for (ITypeBinding item : t.getTypeArguments()) if (isLocal(item, m)) return true; return t.isWildcardType() && t.getBound() != null && isLocal(t.getBound(), m); }
  /** Whether a method is only used inside its own interface, as far as this file shows. */
  private boolean isInside(MethodDeclaration m) {
    IMethodBinding own = m.resolveBinding(); if (own == null) return false; boolean[] inside = { true }; ASTNode in = m.getParent(); i.unit.accept(new ASTVisitor() {
      private void used(ASTNode n, IMethodBinding b) { if (b != null && own.isEqualTo(b.getMethodDeclaration()) && (n.getStartPosition() < in.getStartPosition() || Code.end(n) > Code.end(in))) inside[0] = false; }
      @Override public boolean visit(MethodInvocation n) { used(n, n.resolveMethodBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { used(n, n.resolveMethodBinding()); return true; } @Override public boolean visit(ExpressionMethodReference n) { used(n, n.resolveMethodBinding()); return true; }
      @Override public boolean visit(MethodDeclaration n) { if (n != m && n.resolveBinding() != null && n.resolveBinding().overrides(own)) inside[0] = false; return true; }
    }); return inside[0];
  }
  /** Where the words before the type of a method begin: behind its annotations. */
  private int start(MethodDeclaration m) { int from = m.getStartPosition() + (m.getJavadoc() == null ? 0 : Code.end(m.getJavadoc()) - m.getJavadoc().getStartPosition()); for (Object x : m.modifiers()) if (x instanceof Annotation a) from = Code.end(a); while (from < i.text.length() && Character.isWhitespace(i.text.charAt(from))) from++; return from; }
  /** Where the type parameters or the type of a method begin. */
  private int typed(MethodDeclaration m) { return !m.typeParameters().isEmpty() ? i.text.lastIndexOf('<', ((ASTNode) m.typeParameters().get(0)).getStartPosition()) : m.getReturnType2() != null ? m.getReturnType2().getStartPosition() : m.getName().getStartPosition(); }
  private static void tag(Report.Problem p, MethodDeclaration m, String name, String next) { if (m.getJavadoc() != null) for (Object item : m.getJavadoc().tags()) if (item instanceof TagElement t && "@param".equals(t.getTagName()) && !t.fragments().isEmpty() && t.fragments().get(0) instanceof SimpleName n && n.getIdentifier().equals(name)) p.fix("", n, next); }

  /** The field a parameter is stored in at the top of a method. */
  private static IVariableBinding stored(MethodDeclaration m, SingleVariableDeclaration p) { for (Object s : m.getBody().statements()) if (Code.expression((Statement) s) instanceof Assignment a && a.getOperator() == Assignment.Operator.ASSIGN && Code.bare(a.getRightHandSide()) instanceof SimpleName n && n.resolveBinding() != null && n.resolveBinding().isEqualTo(p.resolveBinding()) && Code.variable(a.getLeftHandSide()) != null && Code.variable(a.getLeftHandSide()).isField()) return Code.variable(a.getLeftHandSide()); return null; }
  private static FieldDeclaration declaration(AbstractTypeDeclaration in, IVariableBinding v) { for (BodyDeclaration b : members(in)) if (b instanceof FieldDeclaration f) for (Object x : f.fragments()) if (v != null && v.isEqualTo(((VariableDeclaration) x).resolveBinding())) return f; return null; }
  /** A field with the name of a parameter takes it. */
  private void store(AbstractTypeDeclaration in, MethodDeclaration m, SingleVariableDeclaration from) {
    String name = from.getName().getIdentifier(); IVariableBinding p = from.resolveBinding(); if (p == null) return;
    for (BodyDeclaration b : members(in)) if (b instanceof FieldDeclaration f) for (Object x : f.fragments()) {
      IVariableBinding v = ((VariableDeclaration) x).resolveBinding(); if (v == null || !v.getName().equals(name) || !p.getType().isAssignmentCompatible(v.getType())) continue;
      boolean shared = Modifier.isStatic(f.getModifiers()); if (isFixed(m) && !shared || Modifier.isFinal(f.getModifiers()) && (shared || !isConstructor(m) || ((VariableDeclaration) x).getInitializer() != null || begin(m) instanceof ConstructorInvocation)) return;
      i.offer("Assign parameter to field '" + name + "'", c -> first(c, m, (shared ? in.getName().getIdentifier() : "this") + "." + name + " = " + name + ";")); return;
    }
  }
  /** Fields for parameters, and the statements that store them. */
  private void bind(Report.Problem p, AbstractTypeDeclaration in, MethodDeclaration m, List<SingleVariableDeclaration> wanted) {
    boolean fixed = isFixed(m), only = isConstructor(m) && constructors(in).size() == 1 && !(begin(m) instanceof ConstructorInvocation); String level = i.indent(m), deeper = level + i.step(); Set<String> taken = new HashSet<>(); for (BodyDeclaration b : members(in)) if (b instanceof FieldDeclaration f) for (Object x : f.fragments()) taken.add(((VariableDeclaration) x).getName().getIdentifier()); if (in instanceof EnumDeclaration e) for (Object c : e.enumConstants()) taken.add(((EnumConstantDeclaration) c).getName().getIdentifier());
    StringBuilder fields = new StringBuilder(), stores = new StringBuilder(); BodyDeclaration after = null; for (Object item : m.parameters()) { if (item == wanted.get(0)) break; FieldDeclaration f = declaration(in, stored(m, (SingleVariableDeclaration) item)); if (f != null) after = f; }
    for (SingleVariableDeclaration v : wanted) {
      String name = v.getName().getIdentifier(), own = name; for (int k = 1; taken.contains(own); k++) own = name + k; taken.add(own); String type = i.text(v.getType()) + (v.isVarargs() ? "[]" : "") + "[]".repeat(v.getExtraDimensions());
      fields.append(fields.isEmpty() ? "" : end + level).append("private ").append(fixed ? "static " : "").append(only ? "final " : "").append(type).append(" ").append(own).append(";"); stores.append(stores.isEmpty() ? "" : end + deeper).append(own.equals(name) ? fixed ? in.getName() + "." : "this." : "").append(own).append(" = ").append(name).append(";");
    }
    BodyDeclaration firstField = members(in).stream().filter(b -> b instanceof FieldDeclaration).findFirst().orElse(null), first = members(in).get(0);
    if (after != null) p.fix("", Code.end(after), Code.end(after), end + level + fields); else if (firstField != null) p.fix("", firstField.getStartPosition(), firstField.getStartPosition(), fields + end + level); else p.fix("", first.getStartPosition(), first.getStartPosition(), fields + end + end + level);
    // Behind what is stored already.
    Statement last = null; for (Object s : m.getBody().statements()) { if (!(Code.expression((Statement) s) instanceof Assignment a) || Code.variable(a.getLeftHandSide()) == null || !Code.variable(a.getLeftHandSide()).isField() || !(Code.bare(a.getRightHandSide()) instanceof SimpleName)) { if (s instanceof SuperConstructorInvocation) continue; break; } last = (Statement) s; }
    if (last != null) p.fix("", Code.end(last), Code.end(last), end + deeper + stores); else first(p, m, stores.toString());
  }

  /** The same method without some of its parameters: it calls this one with plain values. */
  private void overload(AbstractTypeDeclaration in, MethodDeclaration m, List<?> all, SingleVariableDeclaration at) {
    IMethodBinding own = m.resolveBinding(); if (own == null || own.isVarargs() || in.resolveBinding() == null) return; List<Set<Integer>> choices = new ArrayList<>(); if (at != null) choices.add(Set.of(all.indexOf(at))); Set<Integer> each = new HashSet<>(); for (int k = 0; k < all.size(); k++) each.add(k); choices.add(each); for (int k = all.size() - 1; k >= 0; k--) choices.add(Set.of(k));
    for (Set<Integer> gone : choices) {
      List<ITypeBinding> rest = new ArrayList<>(); for (int k = 0; k < all.size(); k++) if (!gone.contains(k)) rest.add(own.getParameterTypes()[k].getErasure()); if (isThere(in, own, rest)) continue; overload(in, m, all, gone); return;
    }
  }
  private static boolean isThere(AbstractTypeDeclaration in, IMethodBinding own, List<ITypeBinding> types) { for (IMethodBinding m : in.resolveBinding().getDeclaredMethods()) if (m.getName().equals(own.getName()) && m.isConstructor() == own.isConstructor() && m.getParameterTypes().length == types.size()) { boolean same = true; for (int k = 0; k < types.size(); k++) same &= m.getParameterTypes()[k].getErasure().isEqualTo(types.get(k)); if (same) return true; } return false; }
  /** Whether another method has the name and as many parameters: null could mean either. */
  private static boolean isShared(IMethodBinding own) { for (ITypeBinding t = own.getDeclaringClass(); t != null; t = t.getSuperclass()) for (IMethodBinding m : t.getDeclaredMethods()) if (m != own && m.getName().equals(own.getName()) && m.getParameterTypes().length == own.getParameterTypes().length && !own.overrides(m)) return true; return false; }
  private void overload(AbstractTypeDeclaration in, MethodDeclaration m, List<?> all, Set<Integer> gone) {
    String level = i.indent(m); List<String> kept = new ArrayList<>(), given = new ArrayList<>(); IMethodBinding own = m.resolveBinding();
    for (int k = 0; k < all.size(); k++) { SingleVariableDeclaration v = (SingleVariableDeclaration) all.get(k); if (!gone.contains(k)) kept.add(i.text(v)); if (!gone.contains(k)) given.add(v.getName().getIdentifier()); else given.add(isShared(own) && !own.getParameterTypes()[k].isPrimitive() ? "(" + i.text(v.getType()) + "[]".repeat(v.getExtraDimensions()) + ") null" : value(own.getParameterTypes()[k])); }
    StringBuilder words = new StringBuilder(); for (Object x : m.modifiers()) if (x instanceof Modifier a && (a.isPublic() || a.isProtected() || a.isPrivate() || a.isStatic() || a.isDefault())) words.append(a).append(' '); if (in instanceof TypeDeclaration t && t.isInterface() && !Modifier.isStatic(m.getModifiers()) && !Modifier.isDefault(m.getModifiers()) && !Modifier.isPrivate(m.getModifiers())) words.append("default ");
    String thrown = m.thrownExceptionTypes().isEmpty() ? "" : " throws " + m.thrownExceptionTypes().stream().map(t -> i.text((ASTNode) t)).collect(Collectors.joining(", ")), type = i.r.text(typed(m), m.getName().getStartPosition()), call = (isConstructor(m) ? "this" : m.getName()) + "(" + String.join(", ", given) + ");";
    String code = words + (isConstructor(m) ? "" : type) + m.getName() + "(" + String.join(", ", kept) + ")" + thrown + " " + i.block((isConstructor(m) || isVoid(m.getReturnType2()) ? "" : "return ") + call, level);
    i.offer("Generate overloaded " + (isConstructor(m) ? "constructor" : "method") + " with default parameter values", p -> p.fix("", m.getStartPosition(), m.getStartPosition(), code + end + end + level));
  }
  /** The same for the constructor that a record has by itself. */
  private void overload(RecordDeclaration r) {
    List<?> all = r.recordComponents(); if (all.isEmpty() || r.resolveBinding() == null || ((SingleVariableDeclaration) all.get(all.size() - 1)).isVarargs()) return; List<Set<Integer>> choices = new ArrayList<>(); Set<Integer> each = new HashSet<>(); for (int k = 0; k < all.size(); k++) each.add(k); choices.add(each); for (int k = all.size() - 1; k >= 0; k--) choices.add(Set.of(k)); String in = i.indent(r) + i.step();
    for (Set<Integer> gone : choices) {
      List<String> kept = new ArrayList<>(), given = new ArrayList<>(); List<ITypeBinding> types = new ArrayList<>(); for (int k = 0; k < all.size(); k++) { SingleVariableDeclaration v = (SingleVariableDeclaration) all.get(k); ITypeBinding t = v.resolveBinding() == null ? null : v.resolveBinding().getType(); if (t == null) return; if (!gone.contains(k)) { kept.add(i.text(v)); given.add(v.getName().getIdentifier()); types.add(t.getErasure()); } else if (!v.isVarargs()) given.add(value(t)); }
      boolean there = false; for (IMethodBinding m : r.resolveBinding().getDeclaredMethods()) if (m.isConstructor() && m.getParameterTypes().length == types.size()) { boolean same = true; for (int k = 0; k < types.size(); k++) same &= m.getParameterTypes()[k].getErasure().isEqualTo(types.get(k)); there |= same; } if (there) continue;
      String code = access(r.getModifiers()) + r.getName() + "(" + String.join(", ", kept) + ") " + i.block("this(" + String.join(", ", given) + ");", in); int open = i.text.indexOf('{', Code.end((ASTNode) all.get(all.size() - 1))) + 1; List<BodyDeclaration> own = members(r); BodyDeclaration next = own.stream().filter(b -> b instanceof MethodDeclaration).findFirst().orElse(null);
      i.offer("Generate overloaded constructor with default parameter values", p -> { if (own.isEmpty()) p.fix("", open, Code.end(r) - 1, end + in + code + end + i.indent(r)); else if (next != null) p.fix("", next.getStartPosition(), next.getStartPosition(), code + end + end + in); else p.fix("", Code.end(own.get(own.size() - 1)), Code.end(own.get(own.size() - 1)), end + end + in + code); }); return;
    }
  }

  /** throws A, B → throws the class both have above them. */
  private void thrown(MethodDeclaration m) {
    List<?> all = m.thrownExceptionTypes(); List<ITypeBinding> types = all.stream().map(t -> ((Type) t).resolveBinding()).toList(); if (types.contains(null)) return; ITypeBinding up = types.get(0); while (up != null) { ITypeBinding own = up; if (types.stream().allMatch(t -> Code.isA(t, Code.name(own)))) break; up = up.getSuperclass(); } if (up == null) return;
    String name = i.type(up), shown = name.substring(name.lastIndexOf('.') + 1); i.offer("Replace with 'throws " + shown + "'", p -> p.fix("", ((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(all.size() - 1)), name));
  }

  // ---- one return at the end of a method
  private void oneExit(MethodDeclaration m) {
    int[] count = { 0 }; m.getBody().accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { count[0]++; return false; } @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } });
    boolean plain = isConstructor(m) || isVoid(m.getReturnType2()); if (count[0] < (plain ? 1 : 2)) return; List<Statement> all = Code.list(m.getBody()); if (plain && all.get(all.size() - 1) instanceof ReturnStatement && count[0] == 1) return; String level = i.indent(m) + i.step(), name = plain ? null : Intentions.free(m.getBody(), "result"); int[] comments = { 0 }; String first = "";
    // The answer of the last line is there from the start when it is a plain value.
    if (!plain && all.get(all.size() - 1) instanceof ReturnStatement last && (Code.isNull(last.getExpression()) || last.getExpression().resolveConstantExpressionValue() != null)) { first = " = " + i.text(last.getExpression()); comments[0] += comments(last); all = all.subList(0, all.size() - 1); }
    String given = first, code = exits(all, level, name, comments); if (code == null) return; int own = 0; for (Object c : i.unit.getCommentList()) if (((ASTNode) c).getStartPosition() > m.getBody().getStartPosition() && Code.end((ASTNode) c) < Code.end(m.getBody())) own++; if (own != comments[0]) return;
    i.offer("Transform method body to single exit-point form", m.getBody(), "{" + end + (plain ? "" : level + i.text(m.getReturnType2()) + " " + name + given + ";" + end) + level + code + (plain ? "" : end + level + "return " + name + ";") + end + i.indent(m) + "}");
  }
  private static boolean returns(ASTNode n) { boolean[] found = { false }; n.accept(new ASTVisitor() { @Override public boolean visit(ReturnStatement s) { found[0] = true; return false; } @Override public boolean visit(LambdaExpression x) { return false; } @Override public boolean visit(AnonymousClassDeclaration x) { return false; } @Override public boolean visit(TypeDeclarationStatement x) { return false; } }); return found[0]; }
  private static boolean leaves(List<Statement> all) { if (all.isEmpty()) return false; Statement s = all.get(all.size() - 1); return s instanceof ReturnStatement || s instanceof ThrowStatement || s instanceof Block b && leaves(Code.list(b)) || s instanceof IfStatement n && n.getElseStatement() != null && leaves(Code.list(n.getThenStatement())) && leaves(Code.list(n.getElseStatement())); }
  private static Set<String> declared(List<Statement> all) { Set<String> names = new HashSet<>(); for (Statement s : all) if (s instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) names.add(((VariableDeclaration) f).getName().getIdentifier()); return names; }
  /** Statements with "name = value" in place of "return value"; null when that isn't enough. */
  private String exits(List<Statement> all, String in, String name, int[] comments) {
    List<String> out = new ArrayList<>();
    for (int k = 0; k < all.size(); k++) {
      Statement s = all.get(k);
      if (s instanceof ReturnStatement r) { if (r.getExpression() != null) { out.add(name + " = " + Intentions.moved(i.text(r.getExpression()), i.indent(r), in) + ";"); comments[0] += comments(r); } break; }
      if (!returns(s)) { out.add(Intentions.moved(i.text(s), i.indent(s), in)); comments[0] += comments(s); continue; }
      if (s instanceof Block b && k == all.size() - 1) { String code = exits(Code.list(b), in, name, comments); if (code == null) return null; out.add(code); continue; }
      if (!(s instanceof IfStatement n)) return null; List<Statement> rest = all.subList(k + 1, all.size()), yes = new ArrayList<>(Code.list(n.getThenStatement())), no = new ArrayList<>(Code.list(n.getElseStatement())); boolean a = leaves(yes), b = leaves(no);
      if (!rest.isEmpty() && !(a && b)) { if (!a && !b) return null; List<Statement> longer = a ? no : yes; Set<String> names = declared(longer); names.retainAll(declared(rest)); if (!names.isEmpty()) return null; longer.addAll(rest); }
      String deeper = in + i.step(), first = exits(yes, deeper, name, comments), second = exits(no, deeper, name, comments); if (first == null || second == null) return null; comments[0] += comments(n.getExpression());
      if (first.isEmpty() && second.isEmpty()) { if (!Code.isEffectFree(n.getExpression())) return null; break; } String then = i.bare(n.getExpression());
      if (first.isEmpty()) out.add("if (" + i.not(n.getExpression()) + ") " + i.block(second, in)); else out.add("if (" + then + ") " + i.block(first, in) + (second.isEmpty() ? "" : no.size() == 1 && no.get(0) instanceof IfStatement ? " else " + exits(no, in, name, new int[1]) : " else " + i.block(second, in))); break;
    }
    return String.join(end + in, out);
  }
  private int comments(ASTNode n) { int count = 0; for (Object c : i.unit.getCommentList()) if (((ASTNode) c).getStartPosition() >= n.getStartPosition() && Code.end((ASTNode) c) <= Code.end(n)) count++; return count; }

  // ---- classes
  private void type(AbstractTypeDeclaration t) {
    for (ASTNode up = i.node; up != t; up = up.getParent()) if (up instanceof Type own && own.getParent() == t && i.on(own)) { unimplement(t, own); break; }
    boolean head = i.at <= i.text.indexOf('{', Code.end(t.getName())); if (t instanceof EnumDeclaration e && (head || i.node == t && !e.enumConstants().isEmpty() && i.at <= Code.end((ASTNode) e.enumConstants().get(e.enumConstants().size() - 1)))) sort(e); if (t instanceof RecordDeclaration r && head && i.at >= t.getName().getStartPosition() - 7) { plain(r); overload(r); }
  }
  private void sort(EnumDeclaration e) {
    List<EnumConstantDeclaration> all = new ArrayList<>(); for (Object c : e.enumConstants()) all.add((EnumConstantDeclaration) c); if (all.size() < 2) return; List<EnumConstantDeclaration> sorted = new ArrayList<>(all); sorted.sort((a, b) -> a.getName().getIdentifier().compareTo(b.getName().getIdentifier())); if (sorted.equals(all)) return;
    i.offer("Sort content", p -> { for (int k = 0; k < all.size(); k++) if (all.get(k) != sorted.get(k)) p.fix("", all.get(k), i.text(sorted.get(k))); });
  }
  /** Takes a type out of "extends" or "implements". The methods that only an interface asked for go with it. */
  private void unimplement(AbstractTypeDeclaration t, Type gone) {
    ITypeBinding own = t.resolveBinding(), up = gone.resolveBinding(); if (own == null || up == null) return; boolean isExtended = t instanceof TypeDeclaration c && gone == c.getSuperclassType(); if (t instanceof TypeDeclaration c && c.isInterface()) return; List<?> all = t instanceof TypeDeclaration c ? c.superInterfaceTypes() : t instanceof EnumDeclaration e ? e.superInterfaceTypes() : t instanceof RecordDeclaration r ? r.superInterfaceTypes() : List.of();
    i.offer("Unimplement " + (up.isInterface() ? "Interface" : "Class"), p -> {
      int from = gone.getStartPosition(), to = Code.end(gone), at = all.indexOf(gone);
      if (isExtended || all.size() == 1) { from = i.text.lastIndexOf(isExtended ? "extends" : "implements", from); while (Character.isWhitespace(i.text.charAt(from - 1))) from--; } else if (at > 0) from = Code.end((ASTNode) all.get(at - 1)); else to = ((ASTNode) all.get(1)).getStartPosition(); p.fix("", from, to, "");
      for (BodyDeclaration b : members(t)) if (b instanceof MethodDeclaration m && m.resolveBinding() != null && !isConstructor(m)) {
        if (!asks(up, m.resolveBinding())) continue; boolean other = asks(own.getSuperclass() == up ? null : own.getSuperclass(), m.resolveBinding()); for (ITypeBinding x : own.getInterfaces()) other |= x != up && asks(x, m.resolveBinding()); if (other) continue; if (isExtended) { for (Object x : m.modifiers()) if (x instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Override")) { int stop = Code.end(a); while (Character.isWhitespace(i.text.charAt(stop))) stop++; p.fix("", a.getStartPosition(), stop, ""); } continue; }
        if (m.modifiers().stream().noneMatch(x -> x instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Override"))) continue; int start = m.getStartPosition(), stop = Code.end(m); while (start > 0 && Character.isWhitespace(i.text.charAt(start - 1))) start--; p.fix("", start, stop, "");
      }
    });
  }
  /** Whether a type or one above it has a method that this one overrides. */
  private static boolean asks(ITypeBinding t, IMethodBinding m) { if (t == null) return false; for (IMethodBinding x : t.getDeclaredMethods()) if (m.overrides(x)) return true; for (ITypeBinding x : t.getInterfaces()) if (asks(x, m)) return true; return asks(t.getSuperclass(), m); }

  private String components(RecordDeclaration r) { return r.recordComponents().stream().map(c -> i.text((ASTNode) c)).collect(Collectors.joining(", ")).toString(); }
  private static List<String> named(RecordDeclaration r) { List<String> all = new ArrayList<>(); for (Object c : r.recordComponents()) all.add(((SingleVariableDeclaration) c).getName().getIdentifier()); return all; }
  private String assigned(RecordDeclaration r, String in) { return named(r).stream().map(name -> in + "this." + name + " = " + name + ";").collect(Collectors.joining(end)); }
  /** A record as a class: its fields, its constructor, its accessors, equals, hashCode and toString written out. */
  private void plain(RecordDeclaration r) {
    for (Object c : r.recordComponents()) if (!((SingleVariableDeclaration) c).modifiers().isEmpty()) return; String level = i.indent(r), in = level + i.step(), deep = in + i.step(), name = r.getName().getIdentifier(), gap = end + end + in; List<String> all = named(r); List<?> parts = r.recordComponents(); if (r.resolveBinding() == null) return;
    boolean[] taken = { false }; i.unit.accept(new ASTVisitor() { @Override public boolean visit(RecordPattern n) { if (n.getPatternType() != null && n.getPatternType().resolveBinding() != null && n.getPatternType().resolveBinding().getErasure().isEqualTo(r.resolveBinding().getErasure())) taken[0] = true; return true; } }); if (taken[0]) return;
    Set<String> methods = new HashSet<>(); MethodDeclaration canonical = null; for (BodyDeclaration b : members(r)) if (b instanceof MethodDeclaration m) { if (m.isCompactConstructor() || m.isConstructor() && m.parameters().size() == all.size() && isSame(m, r)) canonical = m; else if (!m.isConstructor()) methods.add(m.getName() + "/" + m.parameters().size()); } MethodDeclaration own = canonical;
    StringBuilder top = new StringBuilder(); for (Object c : parts) { SingleVariableDeclaration v = (SingleVariableDeclaration) c; top.append(top.isEmpty() ? "" : end + in).append("private final ").append(i.text(v.getType())).append(v.isVarargs() ? "[]" : "").append(" ").append(v.getName()).append(";"); }
    String fields = top.toString(), constructor = own != null ? null : access(r.getModifiers()) + name + "(" + components(r) + ") {" + (all.isEmpty() ? "" : end + assigned(r, deep) + end + in) + "}"; StringBuilder low = new StringBuilder();
    for (Object c : parts) { SingleVariableDeclaration v = (SingleVariableDeclaration) c; if (!methods.contains(v.getName() + "/0")) low.append(gap).append("public ").append(i.text(v.getType())).append(v.isVarargs() ? "[]" : "").append(" ").append(v.getName()).append("() ").append(i.block("return " + v.getName() + ";", in)); }
    String other = all.contains("other") ? "that" : "other", wild = r.typeParameters().isEmpty() ? "" : "<" + r.typeParameters().stream().map(x -> "?").collect(Collectors.joining(", ")) + ">"; List<String> same = new ArrayList<>(), shown = new ArrayList<>();
    for (Object c : parts) { SingleVariableDeclaration v = (SingleVariableDeclaration) c; ITypeBinding t = v.resolveBinding() == null ? null : v.resolveBinding().getType(); String x = v.getName().getIdentifier(); same.add(t != null && Code.isFloating(t) ? (t.getName().equals("float") ? "Float" : "Double") + ".compare(" + x + ", " + other + "." + x + ") == 0" : t != null && t.isPrimitive() ? x + " == " + other + "." + x : "~java.util.Objects.equals(" + x + ", " + other + "." + x + ")"); shown.add("\"" + (shown.isEmpty() ? name + "[" : ", ") + x + "=\" + " + x); }
    if (!methods.contains("equals/1")) low.append(gap).append("@Override").append(end).append(in).append("public boolean equals(Object object) ").append(i.block("if (this == object) return true;" + end + deep + "return object instanceof " + name + wild + " " + (same.isEmpty() ? "" : other + " && ") + String.join(" && ", same) + ";", in).replace(name + wild + " ;", name + wild + ";"));
    if (!methods.contains("hashCode/0")) low.append(gap).append("@Override").append(end).append(in).append("public int hashCode() ").append(i.block("return ~java.util.Objects.hash(" + String.join(", ", all) + ");", in)); if (!methods.contains("toString/0")) low.append(gap).append("@Override").append(end).append(in).append("public String toString() ").append(i.block("return " + (shown.isEmpty() ? "\"" + name + "[]\"" : String.join(" + ", shown) + " + \"]\"") + ";", in));
    i.offer("Convert record to class", p -> {
      int word = i.text.lastIndexOf("record", r.getName().getStartPosition()), open = i.text.indexOf('(', r.typeParameters().isEmpty() ? Code.end(r.getName()) : Code.end((ASTNode) r.typeParameters().get(r.typeParameters().size() - 1))), close = i.text.indexOf(')', parts.isEmpty() ? open : Code.end((ASTNode) parts.get(parts.size() - 1))), body = i.text.indexOf('{', r.superInterfaceTypes().isEmpty() ? close : Code.end((ASTNode) r.superInterfaceTypes().get(r.superInterfaceTypes().size() - 1)));
      boolean nested = !(r.getParent() instanceof CompilationUnit) && !(r.getParent() instanceof TypeDeclaration t && t.isInterface()) && !(r.getParent() instanceof TypeDeclarationStatement) && !Modifier.isStatic(r.getModifiers()); p.fix("", word, word + 6, (nested ? "static " : "") + (Modifier.isFinal(r.getModifiers()) ? "" : "final ") + "class"); p.fix("", open, close + 1, ""); boolean empty = members(r).isEmpty();
      p.fix("", body + 1, empty ? Code.end(r) - 1 : body + 1, (fields.isEmpty() ? "" : end + in + fields) + (constructor == null ? "" : (fields.isEmpty() ? end + in : gap) + constructor) + (empty ? low + end + level : fields.isEmpty() && constructor == null ? "" : end));
      if (own != null && own.isCompactConstructor()) { int at = Code.end(own.getName()), last = Code.end(own.getBody()) - 1; String inner = i.r.text(own.getBody().getStartPosition() + 1, last); p.fix("", at, at, "(" + components(r) + ")"); p.fix("", own.getBody().getStartPosition() + 1 + inner.stripTrailing().length(), last, end + assigned(r, deep) + end + in); }
      if (!empty) { BodyDeclaration last = members(r).get(members(r).size() - 1); p.fix("", Code.end(last), Code.end(last), low.toString()); }
    });
  }
  private static boolean isSame(MethodDeclaration m, RecordDeclaration r) { for (int k = 0; k < m.parameters().size(); k++) { IVariableBinding a = ((VariableDeclaration) m.parameters().get(k)).resolveBinding(), b = ((VariableDeclaration) r.recordComponents().get(k)).resolveBinding(); if (a == null || b == null || !a.getType().isEqualTo(b.getType())) return false; } return true; }

  /** Two neighbors of a list change places. */
  private void comma() {
    for (ASTNode up = i.node; up != null && !(up instanceof Block); up = up.getParent()) { List<?> all = up instanceof MethodInvocation m ? m.arguments() : up instanceof ClassInstanceCreation c ? c.arguments() : up instanceof ArrayInitializer a ? a.expressions() : up instanceof RecordDeclaration r ? r.recordComponents() : up instanceof EnumDeclaration e ? e.enumConstants() : null; if (all == null) continue;
      for (int k = 1; k < all.size(); k++) { ASTNode a = (ASTNode) all.get(k - 1), b = (ASTNode) all.get(k); int at = i.text.indexOf(',', Code.end(a)); if (at < 0 || i.at < at || i.at > at + 1 || at > b.getStartPosition() || !fits(up, k)) continue; i.offer("Flip ',' (may change semantics)", p -> { p.fix("", a, i.text(b)); p.fix("", b, i.text(a)); }); return; }
    }
  }

  /** Whether this file makes a record or takes one apart. */
  private boolean isMade(ITypeBinding r) {
    boolean[] made = { false }; i.unit.accept(new ASTVisitor() {
      private boolean same(ITypeBinding t) { made[0] |= t != null && t.getErasure().isEqualTo(r.getErasure()); return true; }
      @Override public boolean visit(ClassInstanceCreation n) { return same(Code.type(n)); } @Override public boolean visit(ConstructorInvocation n) { return same(n.resolveConstructorBinding() == null ? null : n.resolveConstructorBinding().getDeclaringClass()); } @Override public boolean visit(CreationReference n) { return same(n.getType().resolveBinding()); } @Override public boolean visit(RecordPattern n) { return same(n.getPatternType() == null ? null : n.getPatternType().resolveBinding()); }
    }); return made[0];
  }
  /** Whether a lambda or a reference stands for an interface whose only open method this is. */
  private boolean isFunction(MethodDeclaration m) {
    IMethodBinding own = m.resolveBinding(); boolean[] used = { own == null }; if (own != null) i.unit.accept(new ASTVisitor() { private boolean same(ITypeBinding t) { IMethodBinding one = Code.single(t); used[0] |= one != null && one.getMethodDeclaration().isEqualTo(own); return true; }
      @Override public boolean visit(LambdaExpression n) { return same(n.resolveTypeBinding()); } @Override public boolean visit(ExpressionMethodReference n) { return same(n.resolveTypeBinding()); } @Override public boolean visit(TypeMethodReference n) { return same(n.resolveTypeBinding()); } @Override public boolean visit(SuperMethodReference n) { return same(n.resolveTypeBinding()); } @Override public boolean visit(CreationReference n) { return same(n.resolveTypeBinding()); } }); return used[0];
  }
  /** Whether the two arguments around a comma may stand in the other order. */
  private boolean fits(ASTNode call, int at) {
    IMethodBinding m = call instanceof MethodInvocation x ? x.resolveMethodBinding() : call instanceof ClassInstanceCreation x ? x.resolveConstructorBinding() : null; if (call instanceof RecordDeclaration r && r.resolveBinding() != null) { ITypeBinding a = Code.declaredType(r.recordComponents().get(at - 1)), b = Code.declaredType(r.recordComponents().get(at)); return a != null && b != null && a.isEqualTo(b) || !isMade(r.resolveBinding()); }
    if (m == null) return !(call instanceof MethodInvocation || call instanceof ClassInstanceCreation); List<?> all = call instanceof MethodInvocation x ? x.arguments() : ((ClassInstanceCreation) call).arguments(); ITypeBinding[] wanted = m.getParameterTypes();
    for (int k : new int[] { at - 1, at }) { ITypeBinding own = Code.type((Expression) all.get(at - 1 + at - k)), to = k < wanted.length - 1 || !m.isVarargs() ? wanted[k] : wanted[wanted.length - 1].getComponentType(); if (own == null || !own.isAssignmentCompatible(to)) return false; } return true;
  }

  // ---- casts of what was asked with instanceof
  private void cast() {
    InstanceofExpression asked = i.expression(InstanceofExpression.class); if (asked != null && Code.around(asked, IfStatement.class) instanceof IfStatement s && s.getThenStatement() instanceof Block b && holds(s.getExpression(), asked) && Code.variable(asked.getLeftOperand()) != null && asked.getRightOperand().resolveBinding() != null) {
      ITypeBinding t = asked.getRightOperand().resolveBinding(); String type = i.text(asked.getRightOperand()), from = i.text(asked.getLeftOperand()), name = Intentions.free(b, LoopIntentions.named(t)), in = i.indent(s) + i.step(), code = type + " " + name + " = (" + type + ") " + from + ";"; if (!isThere(b, t, asked)) i.offer("Insert '(" + type + ")" + from + "' declaration", p -> { Statement first = b.statements().isEmpty() ? null : (Statement) b.statements().get(0); if (first == null) p.fix("", b, i.block(code, i.indent(s))); else p.fix("", first.getStartPosition(), first.getStartPosition(), code + end + in); });
    }
    CastExpression n = i.expression(CastExpression.class); if (n == null && i.node instanceof ParenthesizedExpression p && p.getExpression() instanceof CastExpression c) n = c; if (n == null || n.getType().resolveBinding() == null) return; CastExpression cast = n; IVariableBinding v = Code.own(n.getExpression()); if (v == null) return; ITypeBinding to = n.getType().resolveBinding(); String type = i.text(n.getType());
    for (ASTNode up = n; up != null && !(up instanceof BodyDeclaration); up = up.getParent()) {
      if (!(up.getParent() instanceof IfStatement s) || s.getThenStatement() != up || i.r.level < 16) continue; InstanceofExpression test = find(s.getExpression(), v, to); if (test == null) continue; List<CastExpression> all = casts(up, v, to); if (Code.uses(up, v).stream().anyMatch(Code::isWritten)) break;
      String name = Intentions.free(up, LoopIntentions.named(to)); i.offer("Replace cast expressions with pattern variable", p -> { p.fix("", Code.end(test.getRightOperand()), Code.end(test.getRightOperand()), " " + name); for (CastExpression c : all) p.fix("", Code.outmost(c), name); }); break;
    }
    if (v.isField() || v.isParameter() || !(i.unit.findDeclaringNode(v) instanceof VariableDeclarationFragment f) || !(f.getParent() instanceof VariableDeclarationStatement d) || d.fragments().size() != 1 || d.getType().isVar() || f.getInitializer() == null || Code.type(f.getInitializer()) == null || !Code.isA(Code.type(f.getInitializer()), Code.name(to)) || to.isPrimitive()) return;
    ASTNode body = Code.body(cast); if (body == null || Code.uses(body, v).stream().anyMatch(use -> use != f.getName() && Code.isWritten(use))) return; List<CastExpression> all = casts(body, v, to); i.offer("Change type of '" + f.getName() + "' to '" + type + "' and remove cast", p -> { p.fix("", d.getType(), type); for (CastExpression c : all) p.fix("", Code.outmost(c), f.getName().getIdentifier()); });
  }
  private static boolean holds(Expression whole, Expression part) { for (ASTNode up = part; up != null; up = up.getParent()) { if (up == whole) return true; if (up instanceof InfixExpression x && x.getOperator() != InfixExpression.Operator.CONDITIONAL_AND || up instanceof PrefixExpression) return false; } return false; }
  private static InstanceofExpression find(Expression in, IVariableBinding v, ITypeBinding t) { InstanceofExpression[] found = { null }; in.accept(new ASTVisitor() { @Override public boolean visit(InstanceofExpression n) { if (found[0] == null && holds(in, n) && v.isEqualTo(Code.own(n.getLeftOperand())) && n.getRightOperand().resolveBinding() != null && n.getRightOperand().resolveBinding().getErasure().isEqualTo(t.getErasure())) found[0] = n; return true; } }); return found[0]; }
  private static List<CastExpression> casts(ASTNode in, IVariableBinding v, ITypeBinding t) { List<CastExpression> all = new ArrayList<>(); in.accept(new ASTVisitor() { @Override public boolean visit(CastExpression n) { if (v.isEqualTo(Code.own(n.getExpression())) && n.getType().resolveBinding() != null && n.getType().resolveBinding().isEqualTo(t)) all.add(n); return true; } }); return all; }
  /** Whether a block begins with such a variable already. */
  private static boolean isThere(Block b, ITypeBinding t, InstanceofExpression asked) { return !b.statements().isEmpty() && b.statements().get(0) instanceof VariableDeclarationStatement d && Code.bare(((VariableDeclarationFragment) d.fragments().get(0)).getInitializer()) instanceof CastExpression c && Code.same(c.getExpression(), asked.getLeftOperand()) && t.isEqualTo(c.getType().resolveBinding()); }

  // ---- imports
  private void remove(Report.Problem p, ImportDeclaration line) { int to = Code.end(line); if (i.text.startsWith("\r\n", to)) to += 2; else if (i.text.startsWith("\n", to)) to++; p.fix("", line.getStartPosition(), to, ""); }
  private static ITypeBinding declaring(IBinding b) { return b instanceof IMethodBinding m ? m.getDeclaringClass() : b instanceof IVariableBinding v ? v.getDeclaringClass() : b instanceof ITypeBinding t ? t.getDeclaringClass() : null; }
  private static boolean isMember(IBinding b) { return (b instanceof IMethodBinding || b instanceof IVariableBinding v && v.isField()) && Modifier.isStatic(b.getModifiers()); }
  /** The names that a static import stands for. */
  private List<SimpleName> covered(ImportDeclaration line) {
    ITypeBinding from = line.resolveBinding() instanceof ITypeBinding t && line.isOnDemand() ? t : declaring(line.resolveBinding()); String name = line.isOnDemand() ? null : line.getName() instanceof QualifiedName q ? q.getName().getIdentifier() : null; List<SimpleName> all = new ArrayList<>(); if (from == null) return all;
    i.unit.accept(new ASTVisitor() {
      @Override public boolean visit(ImportDeclaration n) { return false; }
      @Override public boolean visit(SimpleName n) { IBinding b = n.resolveBinding(); ASTNode up = n.getParent(); if (!isMember(b) || n.isDeclaration() || name != null && !n.getIdentifier().equals(name) || up instanceof QualifiedName q && q.getName() == n || up instanceof FieldAccess || up instanceof MethodInvocation m && m.getName() == n && m.getExpression() != null || up instanceof SwitchCase && b instanceof IVariableBinding v && v.isEnumConstant() || up instanceof MemberValuePair p && p.getName() == n) return true; ITypeBinding in = declaring(b); if (in != null && above(from, in) && !around(n, in)) all.add(n); return true; }
    });
    return all;
  }
  private static boolean above(ITypeBinding t, ITypeBinding wanted) { if (t == null) return false; if (t.getErasure().isEqualTo(wanted.getErasure())) return true; for (ITypeBinding x : t.getInterfaces()) if (above(x, wanted)) return true; return above(t.getSuperclass(), wanted); }
  private static boolean around(ASTNode n, ITypeBinding t) { for (ASTNode up = n; up != null; up = up.getParent()) { ITypeBinding own = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (own != null && above(own, t)) return true; } return false; }
  /** How this file can write a class: by its short name where that is known or can be imported. */
  private String written(ITypeBinding t) { String full = t.getErasure().getQualifiedName(), short_ = i.type(t.getErasure()); if (full.startsWith("java.") || t.getDeclaringClass() != null) return short_; String in = t.getPackage() == null ? "" : t.getPackage().getName(), own = i.unit.getPackage() == null ? "" : i.unit.getPackage().getName().getFullyQualifiedName(); if (in.equals(own)) return t.getName(); for (Object x : i.unit.imports()) { ImportDeclaration d = (ImportDeclaration) x; if (!d.isStatic() && (d.getName().getFullyQualifiedName().equals(full) || d.isOnDemand() && d.getName().getFullyQualifiedName().equals(in))) return t.getName(); } return full; }
  private void qualify(ImportDeclaration line) {
    ITypeBinding from = line.isOnDemand() && line.resolveBinding() instanceof ITypeBinding t ? t : declaring(line.resolveBinding()); if (from == null) return; List<SimpleName> all = covered(line); if (all.isEmpty()) return; String name = written(from); i.offer("Replace static import with qualified access to " + from.getErasure().getName(), p -> { remove(p, line); for (SimpleName n : all) p.fix("", n.getStartPosition(), n.getStartPosition(), name + "."); });
  }
  private void single(ImportDeclaration line) {
    String in = line.getName().getFullyQualifiedName(); Set<String> all = new TreeSet<>(); Set<String> known = new HashSet<>(); for (Object x : i.unit.imports()) if (!((ImportDeclaration) x).isOnDemand() && !((ImportDeclaration) x).isStatic()) known.add(((ImportDeclaration) x).getName().getFullyQualifiedName());
    i.unit.accept(new ASTVisitor(true) { @Override public boolean visit(ImportDeclaration n) { return false; } @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof ITypeBinding t && !n.isDeclaration() && !(n.getParent() instanceof QualifiedName q && q.getName() == n) && !(n.getParent() instanceof QualifiedType) && !t.isTypeVariable()) { String full = t.getErasure().getQualifiedName(); int dot = full.lastIndexOf('.'); if (dot > 0 && full.substring(0, dot).equals(in) && !known.contains(full)) all.add(full); } return true; } });
    if (!all.isEmpty()) i.offer("Replace with single class imports", line, all.stream().map(name -> "import " + name + ";").collect(Collectors.joining(end)));
  }
  /** Names of static members: imported by themselves, with their whole class, or written with their class again. */
  private void names() {
    if (!(i.node instanceof SimpleName n)) return; IBinding b = n.resolveBinding(); ASTNode up = n.getParent();
    if (isMember(b) && !n.isDeclaration() && !(up instanceof QualifiedName) && !(up instanceof FieldAccess) && !(up instanceof MethodInvocation m && m.getName() == n && m.getExpression() != null)) { for (Object x : i.unit.imports()) if (((ImportDeclaration) x).isStatic() && covered((ImportDeclaration) x).contains(n)) { qualify((ImportDeclaration) x); break; } return; }
    Name before = up instanceof MethodInvocation m && m.getExpression() instanceof Name e ? e : up instanceof QualifiedName q ? q.getQualifier() : null; SimpleName member = up instanceof MethodInvocation m ? m.getName() : up instanceof QualifiedName q ? q.getName() : null; if (before == null || member == null || !(before.resolveBinding() instanceof ITypeBinding t) || !isMember(member.resolveBinding()) || t.isParameterizedType() || t.getErasure().getQualifiedName().isEmpty() || t.getPackage() == null || t.getPackage().isUnnamed() || around(n, t)) return;
    String full = t.getErasure().getQualifiedName(), name = member.getIdentifier(); if (t.getDeclaringClass() != null && around(n, t.getDeclaringClass()) && t.isEnum() && up.getParent() instanceof SwitchCase) return;
    if (n == member) { if (!isFree(member)) return; List<ASTNode> all = qualified(t, name); i.offer("Add static import for '" + full + "." + name + "'", p -> { imported(p, full + "." + name); for (ASTNode q : all) p.fix("", q.getStartPosition(), part(q).getStartPosition(), ""); }); }
    else if (n == before) { List<ASTNode> all = qualified(t, null); if (all.stream().anyMatch(q -> !isFree(part(q)))) return; i.offer("Add on-demand static import for '" + full + "'", p -> { imported(p, full + ".*"); for (ASTNode q : all) p.fix("", q.getStartPosition(), part(q).getStartPosition(), ""); }); }
  }
  private static SimpleName part(ASTNode q) { return q instanceof MethodInvocation m ? m.getName() : ((QualifiedName) q).getName(); }
  /** All that names members of a class with the class in front. */
  private List<ASTNode> qualified(ITypeBinding t, String name) {
    List<ASTNode> all = new ArrayList<>(); i.unit.accept(new ASTVisitor() {
      private boolean is(Expression e) { return e instanceof Name x && x.resolveBinding() instanceof ITypeBinding own && own.getErasure().isEqualTo(t.getErasure()); }
      @Override public boolean visit(ImportDeclaration n) { return false; }
      @Override public boolean visit(MethodInvocation n) { if (is(n.getExpression()) && n.typeArguments().isEmpty() && (name == null || n.getName().getIdentifier().equals(name)) && isMember(n.resolveMethodBinding())) all.add(n); return true; }
      @Override public boolean visit(QualifiedName n) { if (is(n.getQualifier()) && (name == null || n.getName().getIdentifier().equals(name)) && isMember(n.resolveBinding())) { all.add(n); return false; } return true; }
    }); return all;
  }
  /** Whether a member means the same without its class: nothing nearer has its name. */
  private boolean isFree(SimpleName n) {
    String name = n.getIdentifier(); boolean isField = n.resolveBinding() instanceof IVariableBinding; if (isField && Code.isTaken(n, name)) return false;
    for (ASTNode up = n; up != null; up = up.getParent()) { ITypeBinding own = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; for (ITypeBinding t = own; t != null; t = t.getSuperclass()) { if (isField) { if (Arrays.stream(t.getDeclaredFields()).anyMatch(f -> f.getName().equals(name))) return false; continue; } if (Arrays.stream(t.getDeclaredMethods()).anyMatch(m -> m.getName().equals(name))) return false; for (ITypeBinding x : t.getInterfaces()) if (Arrays.stream(x.getDeclaredMethods()).anyMatch(m -> m.getName().equals(name))) return false; } } return true;
  }
  private void imported(Report.Problem p, String name) {
    ImportDeclaration last = null, plain = null; for (Object x : i.unit.imports()) { ImportDeclaration d = (ImportDeclaration) x; if (!d.isStatic()) plain = d; else { String own = d.getName().getFullyQualifiedName() + (d.isOnDemand() ? ".*" : ""); if (own.equals(name)) return; last = d; } } String line = "import static " + name + ";";
    if (last != null) p.fix("", Code.end(last), Code.end(last), end + line); else if (plain != null) p.fix("", Code.end(plain), Code.end(plain), end + end + line); else if (i.unit.getPackage() != null) p.fix("", Code.end(i.unit.getPackage()), Code.end(i.unit.getPackage()), end + end + line); else p.fix("", 0, 0, line + end + end);
  }
}
