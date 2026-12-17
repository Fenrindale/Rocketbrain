import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What all files of the project together say about a member: who uses it, with which values, and what becomes of its result. */
final class Usage {
  static final Set<String> IDS = Set.of("unused", "CanBeFinal", "SameReturnValue", "SameParameterValue", "UnusedReturnValue", "EmptyMethod", "BooleanMethodIsAlwaysInverted", "DeprecatedIsStillUsed", "ClassCanBeRecord", "RedundantThrows");
  private static final String VARIED = "\0";
  static final class Refs { int outside, calls, unused, negated, writes, reads; String[] values; boolean referred, subclassed; }
  static final class Member {
    String key, name, kind, type, result, always, parent; int file, start, end, modifiers, ownWrites; boolean entry, implicit, overrides, empty, wanted, record, deprecated, logical, chain, setOnce; String[] parameters; int[][] places; int recordStart, recordEnd; List<String> above = List.of();
  }
  final Map<String, Member> members = new HashMap<>(); private final Map<String, Refs> refs = new HashMap<>(); private final Set<String> overridden = new HashSet<>(), listed = new HashSet<>(); private final Map<String, List<String>> below = new HashMap<>();
  private static final Set<String> NEUTRAL = Set.of("Override", "Deprecated", "SuppressWarnings", "FunctionalInterface", "SafeVarargs", "Nullable", "NotNull", "NonNull", "Nonnull", "CheckForNull", "Contract", "Generated", "Serial", "VisibleForTesting", "ApiStatus", "Immutable", "ThreadSafe", "NotThreadSafe", "GuardedBy");
  private static final Set<String> CALLED = Set.of("readObject", "writeObject", "readResolve", "writeReplace", "readObjectNoData", "finalize", "premain", "agentmain");

  private Refs of(String key) { return refs.computeIfAbsent(key, name -> new Refs()); }
  static String key(IBinding b) {
    if (b instanceof ITypeBinding t) { t = t.getErasure(); if (t.isArray()) t = t.getElementType(); return t.isFromSource() ? own(t.getTypeDeclaration().getKey()) : null; }
    if (b instanceof IMethodBinding m) return m.getDeclaringClass() != null && m.getDeclaringClass().isFromSource() ? own(m.getMethodDeclaration().getKey()) : null;
    return b instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() != null && v.getDeclaringClass().isFromSource() ? own(v.getVariableDeclaration().getKey()) : null;
  }
  /** A key can hold the file of its class, whose name is not written the same way everywhere. */
  private static String own(String key) { return key.indexOf('~') < 0 ? key : FILE.matcher(key).replaceAll("$1"); }
  private static final java.util.regex.Pattern FILE = java.util.regex.Pattern.compile("((?:^|[;<(\\[*+-])L(?:[^/;~]*/)*)[^/;~]*~");
  private static boolean isEntry(IBinding b) { for (IAnnotationBinding a : b.getAnnotations()) { ITypeBinding t = a.getAnnotationType(); if (t != null && !NEUTRAL.contains(t.getName()) && !Code.name(t).startsWith("java.lang.")) return true; } return false; }
  /** A value that is the same wherever it stands: a literal, null or a constant. */
  private static String constant(Expression e) {
    e = Code.bare(e); if (e instanceof NullLiteral) return "null"; boolean[] fixed = { true }; e.accept(new ASTVisitor() { @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof IVariableBinding v && !Modifier.isStatic(v.getModifiers())) fixed[0] = false; return false; } }); if (!fixed[0]) return null;
    Object value = e.resolveConstantExpressionValue(); if (value != null) return value instanceof String s ? "\"" + s + "\"" : value instanceof Character c ? "'" + c + "'" : value.toString();
    IVariableBinding v = Code.variable(e); return v != null && v.isField() && Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) && v.getDeclaringClass() != null ? (v.isEnumConstant() ? v.getDeclaringClass().getName() + "." : e instanceof Name n && n.isQualifiedName() ? v.getDeclaringClass().getName() + "." : "") + v.getName() : null;
  }

  /** Adds what one file says. The members of a wanted file can get problems. */
  void read(CompilationUnit unit, int file, boolean wanted, java.util.function.Predicate<ASTNode> made) {
    unit.accept(new ASTVisitor() {
      private final List<String> inside = new ArrayList<>();
      private Member add(IBinding b, SimpleName name, String kind, int modifiers) { Member m = put(b, name, kind, modifiers); if (made.test(name)) { m.wanted = false; m.entry = true; } return m; }
      private Member put(IBinding b, SimpleName name, String kind, int modifiers) {
        Member m = new Member(); m.key = key(b); m.name = name.getIdentifier(); m.kind = kind; m.file = file; m.start = name.getStartPosition(); m.end = Code.end(name); m.modifiers = modifiers; m.wanted = wanted; m.entry = isEntry(b); m.deprecated = b.isDeprecated() && Code.hasAnnotation(b, "java.lang.Deprecated");
        m.parent = inside.isEmpty() ? null : inside.get(inside.size() - 1); if (m.key != null) members.put(m.key, m); return m;
      }
      private void type(AbstractTypeDeclaration n, String kind) {
        ITypeBinding own = n.resolveBinding(); Member m = own == null ? new Member() : add(own, n.getName(), kind, n.getModifiers()); inside.add(own != null && own.isLocal() ? holder() : m.key == null ? "" : m.key); if (own == null) return; m.type = own.getQualifiedName(); m.above = supers(own);
        for (ITypeBinding up : own.getInterfaces()) sub(up); sub(own.getSuperclass());
        boolean made = false; for (IMethodBinding c : own.getDeclaredMethods()) made |= c.isConstructor() && !c.isDefaultConstructor(); if (!made && own.getSuperclass() != null) plain(own.getSuperclass());
        if (n instanceof TypeDeclaration t && !t.isInterface()) record(t, own, m);
      }
      private void sub(ITypeBinding up) { String key = up == null ? null : key(up); if (key != null) of(key).subclassed = true; }
      /** A constructor without "super(…)" calls the one without parameters. */
      private void plain(ITypeBinding up) { for (IMethodBinding c : up.getErasure().getDeclaredMethods()) if (c.isConstructor() && (c.getParameterTypes().length == 0 || c.isVarargs() && c.getParameterTypes().length == 1)) use(key(c)); }
      @Override public boolean visit(TypeDeclaration n) { type(n, n.isInterface() ? "interface" : "class"); return true; } @Override public void endVisit(TypeDeclaration n) { out(); }
      @Override public boolean visit(EnumDeclaration n) { type(n, "enum"); return true; } @Override public void endVisit(EnumDeclaration n) { out(); }
      @Override public boolean visit(RecordDeclaration n) { type(n, "record"); canonical(n); return true; } @Override public void endVisit(RecordDeclaration n) { out(); }
      @Override public boolean visit(AnnotationTypeDeclaration n) { type(n, "annotation"); return true; } @Override public void endVisit(AnnotationTypeDeclaration n) { out(); }
      @Override public boolean visit(AnonymousClassDeclaration n) { ITypeBinding own = n.resolveBinding(); if (own != null) { sub(own.getSuperclass()); for (ITypeBinding up : own.getInterfaces()) sub(up); } return true; }
      private void out() { inside.remove(inside.size() - 1); }
      private String holder() { return inside.isEmpty() ? "" : inside.get(inside.size() - 1); }
      /** A record without a written constructor: its parameters are the components. */
      private void canonical(RecordDeclaration n) {
        ITypeBinding own = n.resolveBinding(); if (own == null || n.recordComponents().isEmpty()) return; IMethodBinding maker = null; for (IMethodBinding c : own.getDeclaredMethods()) if (c.isConstructor() && c.isCanonicalConstructor()) maker = c; if (maker == null) return; for (Object item : n.bodyDeclarations()) if (item instanceof MethodDeclaration m && m.isConstructor() && (m.isCompactConstructor() || m.parameters().size() == n.recordComponents().size())) return;
        Member m = add(maker, n.getName(), "constructor", n.getModifiers()); m.implicit = true; m.parameters = new String[n.recordComponents().size()]; m.places = new int[m.parameters.length][]; for (int i = 0; i < m.parameters.length; i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) n.recordComponents().get(i); m.parameters[i] = p.isVarargs() ? null : p.getName().getIdentifier(); m.places[i] = new int[] { p.getStartPosition(), Code.end(p) }; }
      }

      @Override public boolean visit(MethodDeclaration n) {
        IMethodBinding own = n.resolveBinding(); if (own == null) { inside.add(""); return true; }
        boolean member = !own.getDeclaringClass().isAnonymous() && !own.getDeclaringClass().isLocal(); Member m = add(own, n.getName(), own.isConstructor() ? "constructor" : "method", n.getModifiers()); if (!member) { members.remove(m.key); }
        IMethodBinding up = Code.overridden(own); m.overrides = up != null; m.result = own.getReturnType().getName(); m.logical = Code.isPrimitive(own.getReturnType(), "boolean"); for (IMethodBinding at = up; at != null; at = Code.overridden(at)) { String key = key(at); if (key != null) { overridden.add(key); below.computeIfAbsent(key, name -> new ArrayList<>()).add(m.key); } }
        m.parameters = new String[n.parameters().size()]; m.places = new int[n.parameters().size()][]; for (int i = 0; i < m.parameters.length; i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) n.parameters().get(i); m.parameters[i] = p.isVarargs() ? null : p.getName().getIdentifier(); m.places[i] = new int[] { p.getStartPosition(), Code.end(p) }; }
        String name = m.name; if (name.equals("main") && !own.isConstructor() && (m.parameters.length == 0 && unitHasMain(own) || m.parameters.length == 1 && own.getParameterTypes()[0].getQualifiedName().equals("java.lang.String[]")) || CALLED.contains(name)) { m.entry = true; Member in = members.get(m.parent); if (in != null && name.equals("main")) in.entry = true; }
        if (n.getBody() != null) { m.empty = n.getBody().statements().isEmpty(); returns(n, m); if (own.isConstructor() && !own.getDeclaringClass().isEnum() && own.getDeclaringClass().getSuperclass() != null && (m.empty || !(n.getBody().statements().get(0) instanceof SuperConstructorInvocation) && !(n.getBody().statements().get(0) instanceof ConstructorInvocation))) plain(own.getDeclaringClass().getSuperclass()); }
        inside.add(!member ? holder() : m.key == null ? "" : m.key); return true;
      }
      private boolean unitHasMain(IMethodBinding m) { return m.getDeclaringClass().isTopLevel() && Code.isPrimitive(m.getReturnType(), "void"); }
      @Override public void endVisit(MethodDeclaration n) { out(); }
      private void returns(MethodDeclaration n, Member m) {
        String[] value = { null }; boolean[] chain = { true }; n.getBody().accept(new ASTVisitor() {
          @Override public boolean visit(ReturnStatement s) { String own = s.getExpression() == null ? VARIED : constant(s.getExpression()); if (!(Code.bare(s.getExpression()) instanceof ThisExpression)) chain[0] = false; value[0] = own == null || value[0] != null && !value[0].equals(own) ? VARIED : own; return true; }
          @Override public boolean visit(LambdaExpression s) { return false; } @Override public boolean visit(AnonymousClassDeclaration s) { return false; } @Override public boolean visit(TypeDeclarationStatement s) { return false; }
        }); m.always = VARIED.equals(value[0]) ? null : value[0]; m.chain = chain[0];
      }
      @Override public boolean visit(FieldDeclaration n) {
        ASTNode top = n; while (top.getParent() != null && !(top.getParent() instanceof CompilationUnit)) top = top.getParent();
        for (Object item : n.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding own = f.resolveBinding(); if (own == null || own.getDeclaringClass() == null || own.getDeclaringClass().isAnonymous() || own.getDeclaringClass().isLocal()) continue; Member m = add(own, f.getName(), "field", n.getModifiers() | (n.getParent() instanceof TypeDeclaration t && t.isInterface() ? Modifier.PUBLIC | Modifier.STATIC | Modifier.FINAL : 0)); if (m.name.equals("serialVersionUID") || m.name.equals("serialPersistentFields")) m.entry = true;
          List<SimpleName> uses = Code.uses(top, own); m.ownWrites = (int) uses.stream().filter(Code::isWritten).count(); m.setOnce = n.getParent() instanceof AbstractTypeDeclaration t && DeclarationChecks.isSetOnce(t, f, own, uses); }
        return true;
      }
      @Override public boolean visit(EnumConstantDeclaration n) { if (n.resolveVariable() != null) add(n.resolveVariable(), n.getName(), "constant", Modifier.PUBLIC | Modifier.STATIC | Modifier.FINAL); if (n.resolveConstructorBinding() != null) { String key = key(n.resolveConstructorBinding()); call(key, n.arguments(), n.resolveConstructorBinding()); use(key); } return true; }

      private void use(String key) { if (key == null) return; Refs own = of(key); if (!inside.contains(key)) own.outside++; }
      private void call(String key, List<?> arguments, IMethodBinding m) {
        if (key == null) return; Refs own = of(key); own.calls++; int count = m.getParameterTypes().length; if (own.values == null) own.values = new String[count];
        for (int i = 0; i < count; i++) { String value = i < arguments.size() && !(m.isVarargs() && i == count - 1) ? constant((Expression) arguments.get(i)) : null; own.values[i] = value == null || own.values[i] != null && !own.values[i].equals(value) ? VARIED : value; }
      }
      @Override public boolean visit(ImportDeclaration n) { return false; } @Override public boolean visit(PackageDeclaration n) { return false; }
      @Override public boolean visit(SimpleName n) {
        if (n.isDeclaration()) return false; IBinding b = n.resolveBinding(); String key = b == null ? null : key(b); if (key == null) return false; use(key);
        if (b instanceof IVariableBinding) { Refs own = of(key); if (Code.isWritten(n)) own.writes++; if (!Code.isSet(n)) { boolean alone = Code.isWritten(n) && Code.outmost(Code.reference(n)).getParent() instanceof Expression up && !Code.isUsed(up); if (!alone) own.reads++; } }
        return false;
      }
      @Override public boolean visit(MethodInvocation n) {
        IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; String key = key(m); if (key != null) { call(key, n.arguments(), m); Refs own = of(key); if (!Code.isUsed(n)) own.unused++; if (Code.above(n) instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT) own.negated++; }
        // values(), valueOf() and EnumSet reach every constant of an enum.
        if (m.getDeclaringClass() != null && m.getDeclaringClass().isEnum() && (m.getName().equals("values") || m.getName().equals("valueOf"))) all(m.getDeclaringClass()); else if (Code.isA(m.getReturnType(), "java.util.EnumSet") || Code.calls(n, "java.lang.Enum", "valueOf")) for (Object item : n.arguments()) if (item instanceof TypeLiteral t) all(t.getType().resolveBinding());
        return true;
      }
      private void all(ITypeBinding t) { String key = t == null ? null : key(t); if (key != null) listed.add(key); }
      @Override public boolean visit(SuperMethodInvocation n) { if (n.resolveMethodBinding() != null) { String key = key(n.resolveMethodBinding()); call(key, n.arguments(), n.resolveMethodBinding()); if (key != null && !Code.isUsed(n)) of(key).unused++; } return true; }
      @Override public boolean visit(ClassInstanceCreation n) {
        IMethodBinding c = n.resolveConstructorBinding(); if (c == null) return true; if (c.getDeclaringClass().isAnonymous()) { ITypeBinding up = c.getDeclaringClass().getSuperclass(); if (up != null) for (IMethodBinding other : up.getErasure().getDeclaredMethods()) if (other.isConstructor() && other.getParameterTypes().length == n.arguments().size()) { use(key(other)); call(key(other), n.arguments(), other); } }
        else { use(key(c)); call(key(c), n.arguments(), c); } return true;
      }
      @Override public boolean visit(ConstructorInvocation n) { if (n.resolveConstructorBinding() != null) { use(key(n.resolveConstructorBinding())); call(key(n.resolveConstructorBinding()), n.arguments(), n.resolveConstructorBinding()); } return true; }
      @Override public boolean visit(SuperConstructorInvocation n) { if (n.resolveConstructorBinding() != null) { use(key(n.resolveConstructorBinding())); call(key(n.resolveConstructorBinding()), n.arguments(), n.resolveConstructorBinding()); } return true; }
      private boolean refer(MethodReference n) { IMethodBinding m = n.resolveMethodBinding(); String key = m == null ? null : key(m); if (key != null) { if (n instanceof CreationReference) use(key); of(key).referred = true; } return true; }
      @Override public boolean visit(ExpressionMethodReference n) { return refer(n); } @Override public boolean visit(TypeMethodReference n) { return refer(n); } @Override public boolean visit(SuperMethodReference n) { return refer(n); } @Override public boolean visit(CreationReference n) { return refer(n); }

      /** A class whose fields are all given by its constructor and never change. */
      private void record(TypeDeclaration n, ITypeBinding own, Member m) {
        if (!Code.is(own.getSuperclass(), "java.lang.Object") || Modifier.isAbstract(n.getModifiers()) || own.isLocal() || own.isMember() && !Modifier.isStatic(own.getModifiers()) && !own.getDeclaringClass().isInterface() || isEntry(own)) return; List<VariableDeclarationFragment> fields = new ArrayList<>(); MethodDeclaration maker = null;
        for (Object item : n.bodyDeclarations()) {
          if (item instanceof Initializer i && !Modifier.isStatic(i.getModifiers())) return;
          if (item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) { if (!Modifier.isFinal(f.getModifiers())) return; for (Object v : f.fragments()) { if (((VariableDeclarationFragment) v).getInitializer() != null) return; fields.add((VariableDeclarationFragment) v); } }
          if (item instanceof MethodDeclaration c && c.isConstructor()) { if (maker != null) return; maker = c; } else if (item instanceof MethodDeclaration c && Modifier.isNative(c.getModifiers())) return;
        }
        if (fields.isEmpty() || maker == null || maker.getBody() == null || maker.parameters().size() != fields.size() || maker.getBody().statements().size() != fields.size() || !maker.thrownExceptionTypes().isEmpty() || Modifier.isPrivate(maker.getModifiers())) return; Set<IBinding> given = new HashSet<>(), set = new HashSet<>();
        for (Object s : maker.getBody().statements()) { if (!(Code.expression((Statement) s) instanceof Assignment a) || !(Code.own(a.getRightHandSide()) instanceof IVariableBinding p) || !p.isParameter() || Code.own(a.getLeftHandSide()) == null || !p.getType().isEqualTo(Code.own(a.getLeftHandSide()).getType())) return; given.add(p); set.add(Code.own(a.getLeftHandSide())); }
        if (given.size() != fields.size() || set.size() != fields.size()) return; m.record = true; m.recordStart = n.getName().getStartPosition(); m.recordEnd = Code.end(n.getName());
      }
    });
  }
  private static List<String> supers(ITypeBinding t) { List<String> all = new ArrayList<>(); for (ITypeBinding up = t.getSuperclass(); up != null; up = up.getSuperclass()) all.add(Code.name(up)); return all; }

  /** The names that may stand for a wanted member in other files. */
  Set<String> names() { Set<String> all = new HashSet<>(); for (Member m : members.values()) if (m.wanted) all.add(m.name); return all; }

  /** Adds what other files say about the members of these. */
  void add(Usage other) {
    other.refs.forEach((key, more) -> { Refs own = of(key); own.outside += more.outside; own.calls += more.calls; own.unused += more.unused; own.negated += more.negated; own.writes += more.writes; own.reads += more.reads; own.referred |= more.referred; own.subclassed |= more.subclassed;
      if (own.values == null) own.values = more.values == null ? null : more.values.clone(); else if (more.values != null) for (int i = 0; i < own.values.length; i++) if (i >= more.values.length || own.values[i] == null || !own.values[i].equals(more.values[i])) own.values[i] = VARIED; });
    overridden.addAll(other.overridden); listed.addAll(other.listed); other.below.forEach((key, more) -> below.computeIfAbsent(key, name -> new ArrayList<>()).addAll(more));
  }

  interface Sink { void add(String id, int file, int start, int end, String message); }
  /** many: names that stand in so many files that nobody looked who uses them. */
  void report(Set<String> on, int[] levels, Set<String> mentioned, Set<String> many, Sink sink) {
    Set<String> started = new HashSet<>(); for (Member m : members.values()) if (m.entry || m.type != null && mentioned.contains(m.type)) for (Member up = m; up != null; up = members.get(up.parent)) started.add(up.key);
    for (Member m : members.values()) {
      if (!m.wanted || m.key == null || !Modifier.isPrivate(m.modifiers) && (many.contains(m.name) || m.kind.equals("constant") && members.get(m.parent) instanceof Member type && many.contains(type.name))) continue; Refs own = refs.getOrDefault(m.key, new Refs()); boolean isPrivate = Modifier.isPrivate(m.modifiers), method = m.kind.equals("method"), maker = m.kind.equals("constructor"), free = method && !m.overrides && !overridden.contains(m.key) && !Modifier.isAbstract(m.modifiers) && !Modifier.isNative(m.modifiers), called = own.calls > 0 && !own.referred; Member parent = members.get(m.parent);
      if (on.contains("unused") && !isPrivate && !m.overrides && !m.implicit && !started.contains(m.key) && !(maker && parent != null && (parent.entry || mentioned.contains(parent.type))) && !(m.kind.equals("constant") && listed.contains(m.parent))) {
        boolean used = own.outside > 0 || own.referred; for (String key : below.getOrDefault(m.key, List.of())) { Refs other = refs.get(key); used |= other != null && (other.outside > 0 || other.referred); }
        String what = switch (m.kind) { case "constant" -> "enum constant"; case "annotation" -> "annotation interface"; default -> m.kind; };
        if (!used) sink.add("unused", m.file, m.start, m.end, "The " + what + " '" + m.name + (method || maker ? "()" : "") + "' is never used"); else if (m.kind.equals("field") && own.reads == 0 && own.writes > 0) sink.add("unused", m.file, m.start, m.end, "The field '" + m.name + "' gets values, but is never read");
      }
      if (on.contains("CanBeFinal") && m.kind.equals("field") && !m.entry && !isPrivate && !Modifier.isFinal(m.modifiers) && !Modifier.isVolatile(m.modifiers) && m.setOnce && own.writes == m.ownWrites && own.reads > 0) sink.add("CanBeFinal", m.file, m.start, m.end, "The field '" + m.name + "' can be 'final'");
      if (on.contains("SameReturnValue") && free && m.always != null && !m.entry) sink.add("SameReturnValue", m.file, m.start, m.end, "The method '" + m.name + "()' always returns '" + m.always + "'");
      if (on.contains("UnusedReturnValue") && free && called && own.unused == own.calls && !m.result.equals("void") && !m.entry && !m.chain) sink.add("UnusedReturnValue", m.file, m.start, m.end, "Nobody uses the result of the method '" + m.name + "()'");
      if (on.contains("BooleanMethodIsAlwaysInverted") && free && called && m.logical && own.calls > 1 && own.negated == own.calls) sink.add("BooleanMethodIsAlwaysInverted", m.file, m.start, m.end, "Every call of the method '" + m.name + "()' is negated");
      if (on.contains("EmptyMethod") && free && m.empty && !m.entry && !Modifier.isDefault(m.modifiers) && !(parent != null && parent.kind.equals("interface"))) sink.add("EmptyMethod", m.file, m.start, m.end, "The method '" + m.name + "()' is empty");
      if (on.contains("DeprecatedIsStillUsed") && m.deprecated && own.outside > 0) sink.add("DeprecatedIsStillUsed", m.file, m.start, m.end, "The deprecated " + (m.type != null ? "class" : m.kind) + " '" + m.name + "' is still used");
      if (on.contains("ClassCanBeRecord") && m.record && !own.subclassed && levels[m.file] >= 16) sink.add("ClassCanBeRecord", m.file, m.recordStart, m.recordEnd, "The class '" + m.name + "' can be a record");
      if (on.contains("SameParameterValue") && (free || maker) && called && !Modifier.isPublic(m.modifiers) && own.values != null && m.parameters != null) for (int i = 0; i < Math.min(m.parameters.length, own.values.length); i++) if (m.parameters[i] != null && own.values[i] != null && !own.values[i].equals(VARIED)) sink.add("SameParameterValue", m.file, m.places[i][0], m.places[i][1], "The parameter '" + m.parameters[i] + "' is always '" + own.values[i] + "'");
    }
  }
}
