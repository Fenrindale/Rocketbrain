import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Makes a member of the class around out of a class that stands inside a method. Where the new place would change what a name means there is no fix. */
final class ClassMoving {
  private final Report r; private final DeclarationEdits edits; private Set<String> names;
  ClassMoving(Report report) { r = report; edits = new DeclarationEdits(report); }

  /** What the code of a class takes from the method around it. */
  private final class Look extends ASTVisitor {
    private final ASTNode moved; private final AbstractTypeDeclaration host; final Map<IVariableBinding, List<SimpleName>> taken = new LinkedHashMap<>(); boolean isBad, isBound;
    /** The type variables of the methods around that it uses, where they may move along. */
    Set<ASTNode> variables;
    /** What code needs in a place where a bare name would first be looked for in the class above. */
    List<Report.Edit> whole;
    Look(ASTNode moved, AbstractTypeDeclaration host) { this.moved = moved; this.host = host; }
    private boolean isIn(ASTNode n) { return n != null && n.getStartPosition() >= moved.getStartPosition() && Code.end(n) <= Code.end(moved); }
    /** Which class around a name has the member that it means. */
    private AbstractTypeDeclaration owner(ITypeBinding of, ASTNode n, boolean isStatic) {
      for (ASTNode up = n.getParent(); up != null; up = up.getParent()) { ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (t == null || !LayoutTypes.isBelow(t, of)) continue; if (isIn(up)) return null; if (isIn2(up)) isBad = true; else isBound |= !isStatic; return up instanceof AbstractTypeDeclaration d ? d : null; }
      return null;
    }
    private void member(ITypeBinding of, SimpleName n, boolean isStatic) {
      AbstractTypeDeclaration in = owner(of, n, isStatic); if (in == null || whole == null) return; ITypeBinding here = in.resolveBinding(); boolean isNear = Modifier.isPublic(of.getModifiers()) || of.getPackage() != null && here.getPackage() != null && of.getPackage().isEqualTo(here.getPackage());
      whole.add(new Report.Edit(n.getStartPosition(), n.getStartPosition(), (isStatic ? isNear ? LayoutTypes.text(of.getErasure(), host) : in.getName().toString() : in.getName() + ".this") + "."));
    }
    private boolean isIn2(ASTNode type) { return type != host && type.getStartPosition() >= host.getStartPosition() && Code.end(type) <= Code.end(host); }
    @Override public boolean visit(SimpleName n) {
      ASTNode up = n.getParent(); if (up instanceof LabeledStatement || up instanceof BreakStatement || up instanceof ContinueStatement) return false; IBinding b = n.resolveBinding(); if (b == null || b.isRecovered()) { isBad = true; return false; }
      boolean isAlone = Code.reference(n) == n && !(up instanceof SuperFieldAccess) && !(up instanceof SuperMethodInvocation) && !(up instanceof MemberValuePair) && !(up instanceof MethodReference m && !(m instanceof ExpressionMethodReference e && e.getExpression() == n));
      if (b instanceof IVariableBinding v) { v = v.getVariableDeclaration(); if (v.isField()) { if (isAlone && !n.isDeclaration() && v.getDeclaringClass() != null) member(v.getDeclaringClass(), n, Modifier.isStatic(v.getModifiers())); } else { ASTNode d = r.unit.findDeclaringNode(v); if (d == null) isBad = true; else if (!isIn(d)) taken.computeIfAbsent(v, key -> new ArrayList<>()).add(n); } }
      else if (b instanceof IMethodBinding m) { if (up instanceof MethodInvocation c && c.getName() == n && c.getExpression() == null) member(m.getDeclaringClass(), n, Modifier.isStatic(m.getModifiers())); } else if (b instanceof ITypeBinding t && !n.isDeclaration()) isBad |= !isFree(t); return false;
    }
    /** Whether a type means the same outside of the method. */
    private boolean isFree(ITypeBinding t) {
      t = t.isParameterizedType() || t.isRawType() ? t.getErasure() : t; if (t.isTypeVariable()) { ASTNode d = r.unit.findDeclaringNode(t); if (isIn(d)) return true; if (variables != null && d != null && t.getDeclaringMethod() != null) return variables.add(d) || true; isBound = true; return t.getDeclaringMethod() == null; } for (ITypeBinding up = t; up != null; up = up.getDeclaringClass()) if (up.isLocal() || up.isAnonymous()) return isIn(r.unit.findDeclaringNode(t)); return true;
    }
    boolean isPlain(ITypeBinding t) {
      if (!LayoutTypes.isNamed(t) || !isFree(t)) return false; if (t.isArray()) return isPlain(t.getElementType()); if (t.isWildcardType()) return t.getBound() == null || isPlain(t.getBound()); for (ITypeBinding one : t.getTypeArguments()) if (!isPlain(one)) return false; return true;
    }
    @Override public boolean visit(ThisExpression n) { if (n.getQualifier() != null) { isBad |= n.getQualifier().resolveTypeBinding() instanceof ITypeBinding t && t.isInterface(); outer(n.getQualifier()); return false; } ASTNode in = type(n); if (isIn(in)) return false; if (whole == null || in != host) isBad = true; else { isBound = true; whole.add(new Report.Edit(n.getStartPosition(), n.getStartPosition(), host.getName() + ".")); } return false; }
    private static ASTNode type(ASTNode n) { while (n != null && !(n instanceof AbstractTypeDeclaration) && !(n instanceof AnonymousClassDeclaration)) n = n.getParent(); return n; }
    @Override public boolean visit(SuperMethodInvocation n) { above(n, n.getQualifier()); return true; }
    @Override public boolean visit(SuperMethodReference n) { above(n, n.getQualifier()); return true; }
    private void above(ASTNode n, Name of) { if (of != null) outer(of); else isBad |= !isIn(type(n)); }
    @Override public boolean visit(SuperFieldAccess n) { above(n, n.getQualifier()); return true; }
    private void outer(Name n) { if (n.resolveTypeBinding() instanceof ITypeBinding t && !t.isInterface() && !isIn(r.unit.findDeclaringNode(t.getErasure()))) isBound = true; }
    @Override public boolean visit(ClassInstanceCreation n) { if (n.getExpression() == null) inner(n.getType(), n); return true; }
    @Override public boolean visit(CreationReference n) { inner(n.getType(), n); return true; }
    private void inner(Type type, ASTNode n) { ITypeBinding t = type.resolveBinding(); if (t != null && t.isMember() && t.isClass() && !Modifier.isStatic(t.getErasure().getModifiers())) owner(t.getDeclaringClass(), n, false); }
  }

  /** The exceptions that leave some code and have to be declared. Null when a "try" of its own may catch them. */
  private static List<ITypeBinding> thrown(List<?> all) {
    List<ITypeBinding> found = new ArrayList<>(); boolean[] isCaught = { false }; for (Object item : all) if (!(item instanceof MethodDeclaration)) ((ASTNode) item).accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclaration n) { return false; }
      @Override public boolean visit(MethodInvocation n) { add(n, n.resolveMethodBinding()); return true; } @Override public boolean visit(SuperMethodInvocation n) { add(n, n.resolveMethodBinding()); return true; } @Override public boolean visit(ClassInstanceCreation n) { add(n, n.resolveConstructorBinding()); return true; }
      @Override public boolean visit(ThrowStatement n) { add(n, Code.type(n.getExpression())); return true; }
      private void add(ASTNode at, IMethodBinding m) { if (m != null) for (ITypeBinding e : m.getExceptionTypes()) add(at, e); }
      private void add(ASTNode at, ITypeBinding e) { if (e == null || Code.isA(e, "java.lang.RuntimeException") || Code.isA(e, "java.lang.Error")) return; for (ASTNode up = at; up != null && up != item; up = up.getParent()) isCaught[0] |= up instanceof TryStatement; if (found.stream().noneMatch(e::isEqualTo)) found.add(e); }
    }); return isCaught[0] && !found.isEmpty() ? null : found;
  }
  /** The new fields get their values after all others. A method that is called before that would find them empty. */
  private static boolean isEarly(List<?> all, ITypeBinding own) {
    boolean[] found = { false }; for (Object item : all) if (item instanceof FieldDeclaration || item instanceof Initializer) ((ASTNode) item).accept(new ASTVisitor() {
      @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(MethodInvocation n) { found[0] |= (n.getExpression() == null || n.getExpression() instanceof ThisExpression) && n.resolveMethodBinding() instanceof IMethodBinding m && !Modifier.isStatic(m.getModifiers()) && LayoutTypes.isBelow(own, m.getDeclaringClass()); return true; }
    }); return found[0];
  }

  private static AbstractTypeDeclaration host(ASTNode n) { return Code.around(n, AbstractTypeDeclaration.class); }
  private static BodyDeclaration member(ASTNode n, AbstractTypeDeclaration host) { ASTNode at = n; while (at != null && at.getParent() != host) at = at.getParent(); return at instanceof BodyDeclaration d && !(at instanceof EnumConstantDeclaration) ? d : null; }
  /** "private static ", as far as the class around allows it. */
  private String modifiers(AbstractTypeDeclaration host, boolean isBound, boolean isClass) { if (host.resolveBinding().isInterface()) return ""; return "private " + (isBound || !isClass || r.level < 16 && !(host.getParent() instanceof CompilationUnit) && !Modifier.isStatic(host.getModifiers()) ? "" : "static "); }
  /** Puts a class behind the last member. One that is static goes before the first inner class that isn't. */
  private void add(Report.Problem problem, String title, AbstractTypeDeclaration host, boolean isStatic, String text) {
    List<?> all = host.bodyDeclarations(); int count = all.size(); if (isStatic) for (int i = 0; i < all.size(); i++) if (all.get(i) instanceof TypeDeclaration t && !t.isInterface() && !Modifier.isStatic(t.getModifiers()) && !host.resolveBinding().isInterface()) { count = i; break; }
    if (count == 0) { int at = ClassShapes.open(r, host) + 1; String line = r.line(((ASTNode) all.get(0)).getStartPosition()); problem.fix(title, at, at, line + text + line.substring(0, line.indexOf('\n') + 1) + (r.text(at, r.text.indexOf('\n', at)).isBlank() ? "" : line)); return; }
    BodyDeclaration last = (BodyDeclaration) all.get(count - 1);
    List<ASTNode> notes = edits.beside(last); int at = notes.isEmpty() ? Code.end(last) : Code.end(notes.getLast()), end = r.text.indexOf('\n', at); String line = r.line(last.getStartPosition()); problem.fix(title, at, at, line.substring(0, line.indexOf('\n') + 1) + line + text + (r.text(at, end < 0 ? r.text.length() : end).isBlank() ? "" : count < all.size() ? line : r.line(host.getStartPosition())) + (count == all.size() || r.text(at, ((ASTNode) all.get(count)).getStartPosition()).matches("(?s)[^\n]*\n[ \t]*\r?\n.*") ? "" : line.substring(0, line.indexOf('\n') + 1)));
  }
  /** Lines that move to another indentation. The first one stands behind its indentation already when it has none of its own. */
  private static String shifted(String text, String indent, boolean isWhole) {
    String[] lines = text.split("\n", -1); int least = Integer.MAX_VALUE; for (int i = isWhole ? 0 : 1; i < lines.length; i++) if (!lines[i].isBlank()) least = Math.min(least, lines[i].length() - lines[i].stripLeading().length()); StringBuilder out = new StringBuilder();
    for (int i = 0; i < lines.length; i++) { if (i > 0) out.append('\n'); if (i == 0 && !isWhole) out.append(lines[i]); else if (!lines[i].isBlank()) out.append(indent).append(lines[i].substring(least)); else if (lines[i].endsWith("\r")) out.append('\r'); } return out.toString();
  }
  private String applied(ASTNode n, List<Report.Edit> all) { return applied(r.text(n), n.getStartPosition(), all.stream().filter(e -> e.start() >= n.getStartPosition() && e.end() <= Code.end(n)).toList()); }
  private static String applied(String text, int start, List<Report.Edit> all) { for (Report.Edit e : all.stream().sorted((a, b) -> b.start() - a.start()).toList()) text = text.substring(0, e.start() - start) + e.text() + text.substring(e.end() - start); return text; }
  /** A field for each variable, and what the constructor does with them. */
  private String fields(Map<IVariableBinding, String> types, String line) { StringBuilder out = new StringBuilder(); types.forEach((v, type) -> out.append(line).append("private final ").append(type).append(' ').append(v.getName()).append(';')); return out.toString(); }
  private static String set(java.util.Collection<IVariableBinding> all, String line) { StringBuilder out = new StringBuilder(); for (IVariableBinding v : all) out.append(line).append("    this.").append(v.getName()).append(" = ").append(v.getName()).append(';'); return out.toString(); }
  private static String given(Map<IVariableBinding, String> all) { return String.join(", ", all.entrySet().stream().map(e -> e.getValue() + " " + e.getKey().getName()).toList()); }
  private static String given(java.util.Collection<IVariableBinding> all) { return String.join(", ", all.stream().map(IVariableBinding::getName).toList()); }

  // ---- new Runnable() { … }
  void named(Report.Problem problem, AnonymousClassDeclaration n, ClassInstanceCreation c) {
    AbstractTypeDeclaration host = host(n); BodyDeclaration member = member(n, host); ITypeBinding own = n.resolveBinding(); if (member == null || own == null || host.resolveBinding() == null || host instanceof AnnotationTypeDeclaration || c.getExpression() != null || !c.typeArguments().isEmpty()) return; ITypeBinding above = own.getInterfaces().length > 0 ? own.getInterfaces()[0] : own.getSuperclass(); if (above == null || above.isRecovered()) return;
    // What the class above gets.
    Look args = new Look(c, host), look = new Look(n, host), body = new Look(n, host); args.whole = new ArrayList<>(); args.variables = look.variables = body.variables = new HashSet<>(); StringBuilder given = new StringBuilder(); for (Object item : c.arguments()) { Expression e = (Expression) item; e.accept(args); isKnown(args, e, above); given.append(given.isEmpty() ? "" : ", ").append(applied(e, args.whole)); } if (args.isBad) return;
    for (Object item : r.unit.getCommentList()) { ASTNode comment = (ASTNode) item; if (comment.getStartPosition() >= c.getStartPosition() && comment.getStartPosition() < n.getStartPosition() && c.arguments().stream().noneMatch(e -> ((ASTNode) e).getStartPosition() <= comment.getStartPosition() && Code.end(comment) <= Code.end((ASTNode) e))) return; }
    // Once the constructor takes a value of the method, all fields get theirs there, one after the other.
    List<?> parts = n.bodyDeclarations(); for (Object item : parts) ((ASTNode) item).accept(look); List<BodyDeclaration> late = new ArrayList<>(); for (Object item : parts) if ((!args.taken.isEmpty() || !look.taken.isEmpty()) && isLate((BodyDeclaration) item)) late.add((BodyDeclaration) item); else ((ASTNode) item).accept(body);
    if (look.isBad) return; Map<IVariableBinding, List<SimpleName>> all = new LinkedHashMap<>(args.taken); all.putAll(look.taken); Map<IVariableBinding, String> types = new LinkedHashMap<>(), kept = new LinkedHashMap<>(); boolean isOpen = c.getType() instanceof ParameterizedType p && p.typeArguments().isEmpty(); if (isOpen && !look.isPlain(above)) return;
    for (IVariableBinding v : all.keySet()) { if (!look.isPlain(v.getType())) return; types.put(v, LayoutTypes.text(v.getType(), member)); if (body.taken.containsKey(v)) kept.put(v, types.get(v)); } c.getType().accept(look); look.inner(c.getType(), c); Set<String> taken = new HashSet<>(all.keySet().stream().map(IVariableBinding::getName).toList()); if (isHidden(late, taken)) return;
    for (int size = -1; size != look.variables.size(); ) { size = look.variables.size(); for (ASTNode v : List.copyOf(look.variables)) v.accept(look); } if (look.isBad) return; boolean isBound = look.isBound || args.isBound; if (isBound && host.resolveBinding().isInterface()) return;

    String title = "Convert to named inner class", name = free(above), line = r.line(member.getStartPosition()), in = line + "    ", blank = line.substring(0, line.indexOf('\n') + 1); IMethodBinding made = c.resolveConstructorBinding(); List<Object> code = new ArrayList<>(c.arguments()); code.addAll(parts); List<ITypeBinding> errors = thrown(code); if (errors == null) return; List<String> thrown = new ArrayList<>();
    if (made != null) for (ITypeBinding e : made.getExceptionTypes()) if (errors.stream().noneMatch(e::isEqualTo)) errors.add(e); for (ITypeBinding e : errors) { if (!look.isPlain(e)) return; thrown.add(LayoutTypes.text(e, member)); }
    List<TypeParameter> open = look.variables.stream().map(v -> (TypeParameter) v).sorted(java.util.Comparator.comparingInt(ASTNode::getStartPosition)).toList(); String variables = open.isEmpty() ? "" : "<" + String.join(", ", open.stream().map(r::text).toList()) + ">";
    StringBuilder out = new StringBuilder(modifiers(host, isBound, true)).append("class ").append(name).append(variables).append(Code.is(above, "java.lang.Object") ? "" : (above.isInterface() ? " implements " : " extends ") + (isOpen ? LayoutTypes.text(above, member) : r.text(c.getType()))).append(" {").append(fields(kept, in)); boolean isMade = !types.isEmpty() || !given.isEmpty() || !thrown.isEmpty();
    // The constructor stands in front of the first method.
    int count = 0, from = n.getStartPosition() + 1; if (isMade) while (count < parts.size() && !(parts.get(count) instanceof MethodDeclaration) && !(parts.get(count) instanceof AbstractTypeDeclaration)) count++; String front = ""; List<Report.Edit> cuts = cuts(late);
    if (count > 0) { ASTNode last = (ASTNode) parts.get(count - 1); List<ASTNode> notes = edits.beside(last); int to = notes.isEmpty() ? Code.end(last) : Code.end(notes.getLast()); front = inside(from, to, parts.subList(0, count), cuts, in); from = to; out.append(front); }
    if (isMade) { out.append(kept.isEmpty() && front.isEmpty() ? "" : blank).append(in).append("public ").append(name).append("(").append(given(types)).append(")").append(thrown.isEmpty() ? "" : " throws " + String.join(", ", thrown)).append(" {").append(given.isEmpty() ? "" : in + "    super(" + given + ");").append(set(kept.keySet(), in)); for (BodyDeclaration d : late) out.append(set(d, d == late.getLast(), taken, in + "    ")); out.append(in).append("}"); }
    String rest = inside(from, Code.end(n) - 1, parts.subList(count, parts.size()), cuts, in); if (!rest.isEmpty()) out.append(isMade ? blank : "").append(rest); out.append(line).append("}");
    problem.fix(title, c, "new " + name + (open.isEmpty() ? "" : isInferred(open, all.keySet(), above, Code.wanted(c)) ? "<>" : "<" + String.join(", ", open.stream().map(v -> v.getName().toString()).toList()) + ">") + "(" + given(types.keySet()) + ")"); add(problem, title, host, !isBound, out.toString());
  }
  /** Whether a member does something when an object is made. What a constant is, the compiler knows without that. */
  private static boolean isLate(BodyDeclaration d) { return !Modifier.isStatic(d.getModifiers()) && (d instanceof Initializer || d instanceof FieldDeclaration f && f.fragments().stream().anyMatch(v -> isLate((VariableDeclarationFragment) v))); }
  private static boolean isLate(VariableDeclarationFragment v) { return v.getInitializer() != null && (v.resolveBinding() == null || v.resolveBinding().getConstantValue() == null); }
  /** Whether a name in code that moves to the constructor would mean a parameter there. */
  private static boolean isHidden(List<BodyDeclaration> late, Set<String> taken) {
    boolean[] found = { false }; for (BodyDeclaration d : late) d.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { found[0] |= taken.contains(n.getIdentifier()) && n.resolveBinding() instanceof IVariableBinding v && (n.isDeclaration() ? n.getParent().getParent() != d : v.isField() && Code.reference(n) == n); return false; } }); return found[0];
  }
  /** What leaves the body of the class: whole blocks, and the values of fields. */
  private List<Report.Edit> cuts(List<BodyDeclaration> late) {
    List<Report.Edit> all = new ArrayList<>(); for (BodyDeclaration d : late) if (d instanceof FieldDeclaration f) for (Object item : f.fragments()) { VariableDeclarationFragment v = (VariableDeclarationFragment) item; if (!isLate(v)) continue; int name = Code.end(v.extraDimensions().isEmpty() ? v.getName() : (ASTNode) v.extraDimensions().getLast()), at = edits.next(name); all.add(new Report.Edit(r.text(name, at).isBlank() ? name : at, Code.end(v.getInitializer()), "")); }
      else { int from = d.getStartPosition(), to = Code.end(d), start = r.text.lastIndexOf('\n', from) + 1, end = r.text.indexOf('\n', to); while (" \t".indexOf(r.text.charAt(to)) >= 0) to++; boolean isAlone = r.text(start, from).isBlank() && end >= 0 && r.text(to, end).isBlank(); all.add(new Report.Edit(isAlone ? start : from, isAlone ? end + 1 : to, "")); } return all;
  }
  /** The statements for a member that moves to the constructor. */
  private String set(BodyDeclaration d, boolean isLast, Set<String> taken, String line) {
    if (d instanceof Initializer i) { List<?> code = i.getBody().statements(); boolean isApart = !isLast && code.stream().anyMatch(s -> s instanceof VariableDeclarationStatement || s instanceof TypeDeclarationStatement); String text = inside(i.getBody().getStartPosition() + 1, Code.end(i.getBody()) - 1, code, List.of(), isApart ? line + "    " : line); return isApart ? line + "{" + text + line + "}" : text; }
    FieldDeclaration f = (FieldDeclaration) d; StringBuilder out = new StringBuilder(); for (Object item : f.fragments()) { VariableDeclarationFragment v = (VariableDeclarationFragment) item; if (!isLate(v)) continue; String name = v.getName().toString(); out.append(line).append(taken.contains(name) ? "this." : "").append(name).append(" = ").append(v.getInitializer() instanceof ArrayInitializer ? "new " + r.text(f.getType()) + "[]".repeat(v.getExtraDimensions()) + " " : "").append(shifted(r.text(v.getInitializer()), line.substring(line.indexOf('\n') + 1), false)).append(';'); } return out.toString();
  }
  /** Whether "<>" is enough: the values for the constructor or the place of the object tell every type variable. */
  private static boolean isInferred(List<TypeParameter> open, Set<IVariableBinding> given, ITypeBinding above, ITypeBinding wanted) { return open.stream().allMatch(v -> v.resolveBinding() != null && (given.stream().anyMatch(one -> names(one.getType(), v.resolveBinding())) || wanted != null && names(wanted, v.resolveBinding()) && names(above, v.resolveBinding()))); }
  private static boolean names(ITypeBinding t, ITypeBinding variable) { if (t.isArray()) return names(t.getElementType(), variable); if (t.isWildcardType()) return t.getBound() != null && names(t.getBound(), variable); if (t.isTypeVariable()) return t.isEqualTo(variable); for (ITypeBinding one : t.getTypeArguments()) if (names(one, variable)) return true; return false; }
  /** Names in "super(…)" are looked for in the class above first. */
  private static void isKnown(Look look, Expression e, ITypeBinding above) {
    e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { IBinding b = n.resolveBinding(); if (Code.isWritten(n)) look.isBad = true; if (Code.reference(n) == n && look.whole.stream().noneMatch(edit -> edit.start() == n.getStartPosition()) && (b instanceof IVariableBinding v && v.isField() && ClassMirrors.field(above, n.getIdentifier()) != null || b instanceof IMethodBinding && n.getParent() instanceof MethodInvocation m && m.getExpression() == null && !ClassMirrors.methods(above, n.getIdentifier(), n.getAST()).isEmpty())) look.isBad = true; return false; } });
  }
  /** The code between two braces, line by line, without some parts of it. */
  private String inside(int from, int to, List<?> parts, List<Report.Edit> cuts, String line) {
    String text = applied(r.text(from, to), from, cuts.stream().filter(e -> e.start() >= from && e.end() <= to).toList()); if (text.isBlank()) return ""; String indent = line.substring(line.indexOf('\n') + 1), start = line.substring(0, line.indexOf('\n') + 1);
    if (text.indexOf('\n') < 0) { boolean isNoted = false; for (Object item : r.unit.getCommentList()) { ASTNode c = (ASTNode) item; if (c.getStartPosition() >= from && c.getStartPosition() < to && parts.stream().noneMatch(p -> ((ASTNode) p).getStartPosition() <= c.getStartPosition() && Code.end((ASTNode) p) >= Code.end(c))) isNoted = true; } if (isNoted) return line + text.strip(); StringBuilder out = new StringBuilder(); for (Object p : parts) if (cuts.stream().noneMatch(e -> e.start() <= ((ASTNode) p).getStartPosition() && e.end() >= Code.end((ASTNode) p))) out.append(out.isEmpty() || !(p instanceof MethodDeclaration) ? "" : start).append(line).append(applied((ASTNode) p, cuts)); return out.toString(); }
    int first = text.indexOf('\n'); String head = text.substring(0, first).strip(), rest = shifted(text.substring(first + 1).stripTrailing(), indent, true); while (rest.startsWith("\n") || rest.startsWith("\r\n")) rest = rest.substring(rest.indexOf('\n') + 1); return (head.isEmpty() ? "" : line + head) + (rest.isEmpty() ? "" : start + rest);
  }
  /** StringComparator for a Comparator<String>, MyRunnable for a Runnable: a name that nothing in the file has. */
  private String free(ITypeBinding above) {
    if (names == null) { names = new HashSet<>(); r.unit.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { names.add(n.getIdentifier()); return false; } }); } StringBuilder front = new StringBuilder(); for (ITypeBinding t : above.getTypeArguments()) if (!(t.isTypeVariable() && Code.is(t, "java.lang.Object")) && !t.isWildcardType() && !t.isCapture() && !t.isArray()) front.append(t.getErasure().getName());
    String name = (front.isEmpty() ? "My" : front) + above.getErasure().getName(), own = name; for (int i = 1; names.contains(own); i++) own = name + i; return own;
  }

  // ---- class Loc { … }
  /** s: the statement that declares the class, or the class itself when it is a member of one without a name. */
  void moved(Report.Problem problem, ASTNode s, AbstractTypeDeclaration t) {
    AbstractTypeDeclaration host = host(s); BodyDeclaration member = member(s, host); ITypeBinding own = t.resolveBinding(); if (member == null || own == null || host.resolveBinding() == null || host instanceof AnnotationTypeDeclaration || (t.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED | Modifier.PRIVATE | Modifier.STATIC)) != 0) return; Look look = new Look(t, host); t.accept(look); if (look.isBad) return; String title = "Convert to inner class", name = t.getName().getIdentifier();
    boolean isTaken = !look.taken.isEmpty(); if (isTaken && !(t instanceof TypeDeclaration c && !c.isInterface())) return; List<Report.Edit> made = new ArrayList<>(); boolean[] other = { false };
    r.unit.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) {
        if (!n.getIdentifier().equals(name) || !(n.resolveBinding() instanceof ITypeBinding b)) return false; if (!b.getErasure().isEqualTo(own.getErasure())) { other[0] |= !(n.getParent() instanceof QualifiedName q && q.getName() == n) && !b.isLocal(); return false; } ASTNode up = n.getParent(); while (up instanceof Type) up = up.getParent(); other[0] |= up instanceof ClassInstanceCreation c && c.getExpression() != null; if (!isTaken || n.isDeclaration()) return false;
        // Whoever makes such an object now gives it the values it took by itself before.
        if (up instanceof ClassInstanceCreation c && Code.around(c, AbstractTypeDeclaration.class) == host && c.getType().getStartPosition() == n.getStartPosition()) { ASTNode in = c; while (in != host && !(in instanceof AnonymousClassDeclaration)) in = in.getParent(); if (in != host) other[0] = true; else made.add(new Report.Edit(Code.end(c.getType()), c.getAnonymousClassDeclaration() == null ? Code.end(c) : r.text.lastIndexOf(')', c.getAnonymousClassDeclaration().getStartPosition()) + 1, "(" + given(look.taken.keySet()) + ")")); }
        else if (up instanceof ClassInstanceCreation || up instanceof MethodReference || up instanceof AbstractTypeDeclaration) other[0] = true; return false;
      }
    });
    if (other[0]) return; if (isTaken && isEarly(t.bodyDeclarations(), own)) return; ITypeBinding[] near = host.resolveBinding().getDeclaredTypes(); for (ITypeBinding one : near) if (one.getName().equals(name)) return; List<Report.Edit> inside = new ArrayList<>(); Report.Problem scratch = new Report.Problem(r, "", 0, 0, ""); String words = modifiers(host, look.isBound, t instanceof TypeDeclaration c && !c.isInterface()).strip(); if (!words.isEmpty()) edits.with(scratch, title, t, words.split(" ")); inside.addAll(scratch.edits); String indent = r.line(t.getStartPosition()), in = indent + "    ";
    if (isTaken) {
      Map<IVariableBinding, String> types = new LinkedHashMap<>(); for (IVariableBinding v : look.taken.keySet()) { if (!look.isPlain(v.getType())) return; types.put(v, LayoutTypes.text(v.getType(), member)); }
      for (Object item : t.bodyDeclarations()) { if (item instanceof MethodDeclaration m && m.isConstructor()) return; if (item instanceof FieldDeclaration || item instanceof Initializer) { Look one = new Look(t, host); ((ASTNode) item).accept(one); if (!one.taken.isEmpty()) return; } } int open = ClassShapes.open(r, t); if (open < 0) return; open++;
      String line = indent.substring(0, indent.indexOf('\n') + 1); inside.add(new Report.Edit(open, open, fields(types, in) + line + in + name + "(" + given(types) + ") {" + set(types.keySet(), in) + in + "}" + (r.text(open, r.text.indexOf('\n', open)).isBlank() ? line : line + in)));
    }
    String target = r.line(member.getStartPosition()); String text = shifted(applied(r.text(t), t.getStartPosition(), inside), target.substring(target.indexOf('\n') + 1), false); List<ASTNode> notes = edits.beside(s); if (!notes.isEmpty()) text += " " + r.text(notes.get(0).getStartPosition(), Code.end(notes.getLast()));
    for (Report.Edit e : made) problem.fix(title, e.start(), e.end(), e.text()); edits.line(problem, title, s.getStartPosition(), notes.isEmpty() ? Code.end(s) : Code.end(notes.getLast())); add(problem, title, host, !look.isBound && !(t instanceof RecordDeclaration), text);
  }
}
