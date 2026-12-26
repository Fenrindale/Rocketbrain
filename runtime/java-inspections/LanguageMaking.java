import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Writes the methods, constructors and fields that give an unused field or parameter something to do, and takes names away nobody needs. */
final class LanguageMaking {
  /** The fixes of one problem, one behind the other. */
  static final class Ways { private Report.Problem last; private boolean begun; Ways(Report.Problem p) { last = p; } Report.Problem next() { if (begun) last = last.other(); begun = true; return last; } }
  private final Report r; private final LanguageText text;
  LanguageMaking(Report report) { r = report; text = new LanguageText(report); }

  /** A variable's name as code writes it: "LAST_ONE" and "_lastOne" are "lastOne". */
  private static String camel(String name) {
    StringBuilder out = new StringBuilder(); boolean loud = name.equals(name.toUpperCase(Locale.ROOT)); for (String part : name.split("_")) { if (part.isEmpty()) continue; String own = loud || part.equals(part.toUpperCase(Locale.ROOT)) && part.length() > 1 ? part.toLowerCase(Locale.ROOT) : part; out.append(out.isEmpty() ? Character.toLowerCase(own.charAt(0)) : Character.toUpperCase(own.charAt(0))).append(own.substring(1)); }
    return LanguageNaming.isName(out.toString()) ? out.toString() : name;
  }
  private static List<BodyDeclaration> members(ASTNode holder) { List<BodyDeclaration> all = new ArrayList<>(); for (Object item : holder instanceof AbstractTypeDeclaration t ? t.bodyDeclarations() : ((AnonymousClassDeclaration) holder).bodyDeclarations()) all.add((BodyDeclaration) item); return all; }
  /** Writes a member behind the last one that comes before its kind: 0 constructor, 1 static method, 2 method. */
  private void member(Report.Problem p, String name, ASTNode holder, int kind, String line, String code) {
    BodyDeclaration last = null; for (BodyDeclaration one : members(holder)) { int own = one instanceof MethodDeclaration m ? m.isConstructor() ? 0 : Modifier.isStatic(m.getModifiers()) ? 1 : 2 : one instanceof AbstractTypeDeclaration ? 3 : -1; if (own > kind || own == kind && kind == 0) break; last = one; }
    if (last == null) { ASTNode first = members(holder).get(0); p.fix(name, first.getStartPosition(), first.getStartPosition(), code + line.substring(0, line.indexOf('\n') + 1) + line); return; } int at = Code.end(last), to = r.text.indexOf('\n', at), next = to; if (to < 0) to = r.text.length(); String behind = r.text(at, to); if (behind.isBlank() || text.skip(at) >= to) at = to > at && r.text.charAt(to - 1) == '\r' ? to - 1 : to; else next = -1; p.fix(name, at, at, line.substring(0, line.indexOf('\n') + 1) + line + code + (next < 0 ? line : ""));
  }

  private static final String ACCESSOR = "Create Accessor for Unused Field";
  /** wanted: only something that gives the field a value helps. */
  void accessors(Ways ways, FieldDeclaration d, VariableDeclarationFragment f, boolean wanted) {
    ASTNode holder = d.getParent(); IVariableBinding own = f.resolveBinding(); boolean fixed = Modifier.isFinal(d.getModifiers()), still = Modifier.isStatic(d.getModifiers()); if (fixed && still || holder instanceof AnonymousClassDeclaration && still) return; String name = own.getName(), type = type(d.getType(), f.getExtraDimensions()), plain = Code.isPrimitive(own.getType(), "boolean") && name.matches("is\\p{Lu}.*") ? Character.toLowerCase(name.charAt(2)) + name.substring(3) : still ? camel(name) : name, line = r.line(text.begin(d)), in = line + "    ";
    String get = (Code.isPrimitive(own.getType(), "boolean") ? "is" : "get") + Common.large(plain), set = "set" + Common.large(plain), given = plain, access = "public " + (still ? "static " : "");
    String getter = has(own.getDeclaringClass(), get, 0) ? null : access + type + " " + get + "() {" + in + "return " + name + ";" + line + "}", setter = fixed || has(own.getDeclaringClass(), set, 1) ? null : access + "void " + set + "(" + type + " " + given + ") {" + in + assignment(own, given, own.getName().equals(given)) + line + "}"; int kind = still ? 1 : 2;
    if (!wanted && getter != null) member(ways.next(), ACCESSOR, holder, kind, line, getter); if (setter != null) member(ways.next(), ACCESSOR, holder, kind, line, setter); if (!wanted && getter != null && setter != null) member(ways.next(), ACCESSOR, holder, kind, line, getter + line.substring(0, line.indexOf('\n') + 1) + line + setter);
  }
  private static String assignment(IVariableBinding field, String given, boolean isHidden) { return (!isHidden ? "" : Modifier.isStatic(field.getModifiers()) ? field.getDeclaringClass().getErasure().getName() + "." : "this.") + field.getName() + " = " + given + ";"; }
  private static boolean has(ITypeBinding in, String name, int count) { return Arrays.stream(in.getDeclaredMethods()).anyMatch(m -> m.getName().equals(name) && m.getParameterTypes().length == count); }
  private String type(Type t, int more) { return r.text(t) + "[]".repeat(more); }
  /** Where a parameter gets into its field: behind a statement (or at the start) and next to the field of the parameter before it, or of the one behind it when isBehind is false. */
  private record Spot(Statement after, FieldDeclaration near, boolean isBehind) {}
  /** The first statements of a method that fill its fields say it, each from one parameter; before: how many parameters stand in front of the one that gets a field. */
  private Spot spot(MethodDeclaration m, int before) {
    Statement after = Common.first(m) instanceof SuperConstructorInvocation s ? s : null; FieldDeclaration near = null;
    for (Object one : m.getBody().statements()) {
      if (one == after) continue; if (!(one instanceof ExpressionStatement s && s.getExpression() instanceof Assignment a)) break; Expression to = Code.bare(a.getLeftHandSide()); IVariableBinding field = Code.variable(to);
      if (field == null || !field.isField() || !field.getDeclaringClass().isEqualTo(m.resolveBinding().getDeclaringClass()) || to instanceof FieldAccess f && !(Code.bare(f.getExpression()) instanceof ThisExpression) || to instanceof QualifiedName q && !(q.getQualifier().resolveBinding() instanceof ITypeBinding) || !(r.unit.findDeclaringNode(field) instanceof VariableDeclarationFragment d && d.getParent() instanceof FieldDeclaration own)) break;
      Set<Integer> from = sources(m, a); if (from.size() != 1) break; if (from.iterator().next() >= before) return new Spot(after, own, false); after = s; near = own;
    }
    return new Spot(after, near, true);
  }
  /** Which parameters an assignment takes its value from. */
  private static Set<Integer> sources(MethodDeclaration m, Assignment a) {
    Set<Integer> all = new HashSet<>(); a.getRightHandSide().accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { for (int i = 0; i < m.parameters().size(); i++) if (n.resolveBinding() != null && n.resolveBinding().isEqualTo(((VariableDeclaration) m.parameters().get(i)).resolveBinding())) all.add(i); return true; } }); return all;
  }

  /** Writes a statement behind another one, or at the beginning of a body. */
  private void begin(Report.Problem p, String name, MethodDeclaration m, Statement after, String statement) {
    int at = after == null ? m.getBody().getStartPosition() + 1 : text.behind(after), to = at; String line = r.line(text.begin(m)), in = line + "    "; while (to < r.text.length() && (r.text.charAt(to) == ' ' || r.text.charAt(to) == '\t')) to++;
    boolean ends = r.text.startsWith("\n", to) || r.text.startsWith("\r", to); p.fix(name, at, ends ? at : to, in + statement + (ends ? "" : r.text.charAt(to) == '}' ? line : in));
  }

  private static final String CONSTRUCTOR = "Add constructor parameters";
  /** Lets the constructors take the value of a field. */
  void constructors(Ways ways, FieldDeclaration d, VariableDeclarationFragment f) {
    if (Modifier.isStatic(d.getModifiers()) || !(d.getParent() instanceof TypeDeclaration || d.getParent() instanceof EnumDeclaration)) return; AbstractTypeDeclaration holder = (AbstractTypeDeclaration) d.getParent(); IVariableBinding own = f.resolveBinding(); String type = type(d.getType(), f.getExtraDimensions()), given = camel(own.getName()); List<MethodDeclaration> all = new ArrayList<>(); for (BodyDeclaration one : members(holder)) if (one instanceof MethodDeclaration m && m.isConstructor()) all.add(m);
    if (all.isEmpty()) { String line = r.line(text.begin(d)); int how = holder.getModifiers(); member(ways.next(), CONSTRUCTOR, holder, 0, line, (holder instanceof EnumDeclaration ? "" : Modifier.isPublic(how) ? "public " : Modifier.isProtected(how) ? "protected " : Modifier.isPrivate(how) ? "private " : "") + holder.getName() + "(" + type + " " + given + ") {" + line + "    " + assignment(own, given, own.getName().equals(given)) + line + "}"); return; }
    if (all.stream().anyMatch(m -> m.getBody() == null || m.resolveBinding() == null)) return; Report.Problem p = null; Map<IBinding, Integer> places = new HashMap<>(); for (MethodDeclaration m : all) places.put(m.resolveBinding(), place(m, own));
    for (MethodDeclaration m : all) {
      String name = free(m, given); int at = places.get(m.resolveBinding()); if (Common.first(m) instanceof ConstructorInvocation c && (c.resolveConstructorBinding() == null || !places.containsKey(c.resolveConstructorBinding().getMethodDeclaration()))) return; if (p == null) p = ways.next(); into(p, m.parameters(), at, type + " " + name, text.find("(", Code.end(m.getName()), Code.end(m)) + 1);
      if (Common.first(m) instanceof ConstructorInvocation c) into(p, c.arguments(), places.get(c.resolveConstructorBinding().getMethodDeclaration()), name, text.find("(", c.getStartPosition(), Code.end(c)) + 1); else begin(p, CONSTRUCTOR, m, spot(m, at).after(), assignment(own, name, own.getName().equals(name) || isKnown(m, own.getName())));
    }
  }
  private void into(Report.Problem p, List<?> all, int at, String code, int none) { if (all.isEmpty()) p.fix(CONSTRUCTOR, none, none, code); else if (at < all.size()) p.fix(CONSTRUCTOR, ((ASTNode) all.get(at)).getStartPosition(), ((ASTNode) all.get(at)).getStartPosition(), code + ", "); else p.fix(CONSTRUCTOR, Code.end((ASTNode) all.get(all.size() - 1)), Code.end((ASTNode) all.get(all.size() - 1)), ", " + code); }
  private static String free(MethodDeclaration m, String name) { String own = name; for (int i = 1; isKnown(m, own); i++) own = name + i; return own; }
  private static boolean isKnown(ASTNode in, String name) { boolean[] known = { false }; in.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.isDeclaration() && n.getIdentifier().equals(name) && n.getParent() instanceof VariableDeclaration) known[0] = true; return !known[0]; } }); return known[0]; }
  /** Parameters stand in the order of the fields they fill first: the last ones that fill fields behind this one stay behind it. */
  private int place(MethodDeclaration m, IVariableBinding field) {
    int last = m.parameters().size() - (m.isVarargs() ? 1 : 0); Map<Integer, Boolean> late = new HashMap<>(); m.getBody().accept(new ASTVisitor() {
      @Override public boolean visit(Assignment n) {
        if (Code.variable(n.getLeftHandSide()) instanceof IVariableBinding to && to.isField() && to.getDeclaringClass().isEqualTo(field.getDeclaringClass()) && r.unit.findDeclaringNode(to) instanceof ASTNode there) for (int from : sources(m, n)) late.putIfAbsent(from, there.getStartPosition() > r.unit.findDeclaringNode(field).getStartPosition()); return true;
      }
    });
    while (last > 0 && late.getOrDefault(last - 1, false)) last--; return last;
  }

  private static final String FIELD = "Create field for parameter", IGNORED = "Rename to ignored";
  /** free: no call hands the parameter on, so that it can get another name. */
  void parameter(Report.Problem p, MethodDeclaration m, SingleVariableDeclaration v, boolean free) {
    Ways ways = new Ways(p); field(ways, m, v); String name = "ignored" + Common.large(v.getName().getIdentifier()); if (free && !isKnown(m, name)) ways.next().fix(IGNORED, v.getName(), name);
  }
  private void field(Ways ways, MethodDeclaration m, SingleVariableDeclaration v) {
    ASTNode holder = m.getParent(); ITypeBinding in = m.resolveBinding().getDeclaringClass(); boolean still = Modifier.isStatic(m.getModifiers()); Statement first = Common.first(m); if (in.isInterface() || in.isRecord() && !still || holder instanceof AnonymousClassDeclaration && still || first instanceof ConstructorInvocation) return;
    String type = fieldType(v); if (type == null) return; String given = v.getName().getIdentifier(), wanted = camel(given), name = wanted, word = wanted.replaceAll("\\d{1,8}$", ""); for (int i = word.equals(wanted) ? 1 : Integer.parseInt(wanted.substring(word.length())) + 1; isUsed(holder, name); i++) name = word + i;
    boolean single = m.isConstructor() && members(holder).stream().allMatch(one -> !(one instanceof MethodDeclaration other) || !other.isConstructor() || other == m || Common.first(other) instanceof ConstructorInvocation); Spot spot = spot(m, m.parameters().indexOf(v)); BodyDeclaration top = spot.near() == null ? members(holder).get(0) : spot.near(); String line = r.line(top.getStartPosition());
    String set = (!name.equals(given) ? "" : still ? in.getErasure().getName() + "." : "this.") + name + " = " + given + ";"; Report.Problem p = ways.next(); String made = "private " + (still ? "static " : "") + (single ? "final " : "") + type + " " + name + ";"; int at = spot.near() != null && spot.isBehind() ? text.behind(top) : top.getStartPosition();
    p.fix(FIELD, at, at, at > top.getStartPosition() ? line + made : made + (top instanceof FieldDeclaration ? "" : line.substring(0, line.indexOf('\n') + 1)) + line); begin(p, FIELD, m, spot.after(), set);
  }
  /** Whether a new field of a class would hide something: a field that the class knows, or a variable around it. */
  private static boolean isUsed(ASTNode holder, String name) {
    for (ASTNode at = holder; at != null; at = LanguageScope.holder(at)) { ITypeBinding own = LanguageScope.type(at); if (own != null && LanguageScope.field(own, name) != null) return true; if (!(at.getParent() instanceof AbstractTypeDeclaration || at.getParent() instanceof CompilationUnit) && Code.isTaken(at.getParent(), name)) return true; } return false;
  }
  private String fieldType(SingleVariableDeclaration v) { String type = known(v.getType(), v, ((MethodDeclaration) v.getParent()).resolveBinding()); return type == null ? null : type + "[]".repeat(v.getExtraDimensions() + (v.isVarargs() ? 1 : 0)); }
  private static ITypeBinding variable(Type type, IMethodBinding by) { ITypeBinding own = type == null ? null : type.resolveBinding(); return own != null && own.isTypeVariable() && own.getDeclaringMethod() != null && own.getDeclaringMethod().isEqualTo(by) ? own : null; }
  /** A type as the class can write it, which doesn't know the type parameters of its method: their bounds stand for them, and "?" where one is an argument. */
  private String known(Type type, ASTNode place, IMethodBinding by) {
    boolean[] any = { false }; type.accept(new ASTVisitor() { @Override public boolean visit(SimpleType n) { any[0] |= variable(n, by) != null; return true; } }); if (!any[0]) return r.text(type); if (variable(type, by) != null) return LanguageScope.code(variable(type, by).getErasure(), place);
    if (type instanceof ArrayType a) { String of = known(a.getElementType(), place, by); return of == null ? null : of + "[]".repeat(a.getDimensions()); } if (!(type instanceof ParameterizedType p)) return null; List<String> all = new ArrayList<>();
    for (Object item : p.typeArguments()) {
      Type one = (Type) item; WildcardType wild = one instanceof WildcardType w && w.getBound() != null ? w : null; if (one instanceof ArrayType a && variable(a.getElementType(), by) != null) return null; ITypeBinding own = variable(wild != null ? wild.getBound() : one, by); String code = own != null ? own.getTypeBounds().length == 0 ? null : LanguageScope.code(own.getErasure(), place) : known(wild != null ? wild.getBound() : one, place, by);
      if (code == null && own == null) return null; all.add(code == null ? "?" : wild == null && own == null ? code : (wild == null || wild.isUpperBound() ? "? extends " : "? super ") + code);
    }
    return r.text(p.getType()) + "<" + String.join(", ", all) + ">";
  }

  /** A variable without uses needs no name where the language allows that. */
  void unnamed(Report.Problem p, VariableDeclaration v) {
    ASTNode at = v.getParent(); String own = r.level >= 22 ? "_" : "ignored" + Common.large(v.getName().getIdentifier()); if (own.length() > 1 && Code.isTaken(v, own)) return;
    // The tree doesn't know the modifiers of a pattern.
    int from = v.getStartPosition(); if (at instanceof TypePattern && at.getParent() instanceof PatternInstanceofExpression i) from = text.skip(text.find("instanceof", Code.end(i.getLeftOperand()), from) + 10); else if (at instanceof TypePattern && at.getParent() instanceof RecordPattern around) { int place = around.patterns().indexOf(at); from = text.skip(place == 0 ? text.find("(", Code.end(around.getPatternType()), from) + 1 : text.find(",", Code.end((ASTNode) around.patterns().get(place - 1)), from) + 1); }
    if (at instanceof TypePattern && at.getParent() instanceof PatternInstanceofExpression && v instanceof SingleVariableDeclaration s) p.fix("Remove element", from, Code.end(v), r.text(s.getType())); else if (at instanceof TypePattern && at.getParent() instanceof RecordPattern && r.level >= 22) p.fix("Replace with unnamed pattern", from, Code.end(v), "_"); else p.fix(IGNORED, v.getName(), own);
  }
}
