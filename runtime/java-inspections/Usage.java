import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What all files of the project together say about a member: who uses it, with which values, and what becomes of its result. */
final class Usage {
  static final Set<String> IDS = Set.of("unused", "CanBeFinal", "SameReturnValue", "SameParameterValue", "UnusedReturnValue", "EmptyMethod", "BooleanMethodIsAlwaysInverted", "DeprecatedIsStillUsed", "ClassCanBeRecord", "RedundantMethodOverride", "RedundantThrows", "NonFinalFieldInEnum", "MissingOverrideAnnotation", "MethodMayBeStatic");
  private static final String VARIED = "\0";
  /** cuts: what each call gives, as places in the file of the method. lively: uses by code that isn't deprecated itself. away: another file calls it. taken: somebody uses the result. */
  static final class Refs {
    int outside, lively, calls, negated, writes, reads; DeclarationValue[] values; List<int[]> cuts = List.of(); boolean referred, taken, told, named, subclassed, away; Set<String> caught = Set.of();
    void add(Refs more) {
      outside += more.outside; lively += more.lively; calls += more.calls; negated += more.negated; writes += more.writes; reads += more.reads; referred |= more.referred; taken |= more.taken; told |= more.told; named |= more.named; subclassed |= more.subclassed; away |= more.away; if (more.values != null) give(more.values); if (!more.caught.isEmpty()) { caught = new HashSet<>(caught); caught.addAll(more.caught); } if (!more.cuts.isEmpty()) { cuts = new ArrayList<>(cuts); cuts.addAll(more.cuts); }
    }
    /** A null stands where the calls differ. */
    void give(DeclarationValue[] next) { if (values == null) values = next.clone(); else for (int i = 0; i < values.length; i++) if (i >= next.length || values[i] != null && (next[i] == null || !values[i].key().equals(next[i].key()))) values[i] = null; }
  }
  /** upper: the outermost class of the method that this one repeats. starts: a main method. bare: overrides without @Override. vast: the name stands in so many files that nobody looked who uses the member; crowded: the same for one that only its package can use. */
  static final class Member {
    String key, name, kind, type, result, always, parent; int file, start, end, modifiers, ownWrites, lombok; boolean entry, starts, implicit, hidden, overrides, bare, accessor, empty, wanted, deprecated, logical, chain, setOnce, loose, vast, crowded; String[] parameters; int[][] places; String shape, repeats, upper, face = ""; boolean[] record; List<String> notes = List.of(), above = List.of();
  }
  final Map<String, Member> members = new HashMap<>(); private final Map<String, String> shapes = new HashMap<>(); private final Map<String, Refs> refs = new HashMap<>(); private final Set<String> overridden = new HashSet<>(), listed = new HashSet<>(), shown = new HashSet<>(); private final Map<String, List<String>> below = new HashMap<>(); private final Map<String, Set<Integer>> bare = new HashMap<>();
  private static final Set<String> NEUTRAL = Set.of("Override", "Deprecated", "SuppressWarnings", "FunctionalInterface", "SafeVarargs", "Nullable", "NotNull", "NonNull", "Nonnull", "CheckForNull", "Contract", "Generated", "Serial", "VisibleForTesting", "ApiStatus", "Immutable", "ThreadSafe", "NotThreadSafe", "GuardedBy");
  private static final Set<String> CALLED = Set.of("readObject", "writeObject", "readResolve", "writeReplace", "readObjectNoData", "finalize", "premain", "agentmain");

  private Refs of(String key) { return refs.computeIfAbsent(key, name -> new Refs()); }
  static String key(IBinding b) {
    if (b instanceof ITypeBinding t) { t = t.getErasure(); if (t.isArray()) t = t.getElementType(); return t.isFromSource() ? own(t.getTypeDeclaration().getKey()) : null; }
    if (b instanceof IMethodBinding m) return m.getDeclaringClass() != null && m.getDeclaringClass().isFromSource() ? own(m.getMethodDeclaration().getKey()) : null;
    return b instanceof IVariableBinding v && v.isField() && v.getDeclaringClass() != null && v.getDeclaringClass().isFromSource() ? own(v.getVariableDeclaration().getKey()) : null;
  }
  /** A name in a piece of code, and the one before its dot. */
  private static final java.util.regex.Pattern WORD = java.util.regex.Pattern.compile("(?:(\\p{L}\\w*)\\s*\\.\\s*)?(\\p{L}\\w*)");
  private static String outmost(ITypeBinding t) { while (t.getDeclaringClass() != null) t = t.getDeclaringClass(); return Code.name(t); }
  /** A key can hold the file of its class, whose name is not written the same way everywhere. */
  private static String own(String key) { return key.indexOf('~') < 0 ? key : FILE.matcher(key).replaceAll("$1"); }
  private static final java.util.regex.Pattern FILE = java.util.regex.Pattern.compile("(/|(?:^|[;<()\\[*+BCDFIJSZ-])L)[^/;~]*~");
  private static boolean isEntry(IBinding b) { for (IAnnotationBinding a : b.getAnnotations()) { ITypeBinding t = a.getAnnotationType(); if (t != null && !NEUTRAL.contains(t.getName()) && !Code.name(t).startsWith("java.lang.") && !Code.name(t).startsWith("lombok.")) return true; } return false; }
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
      private Member add(IBinding b, SimpleName name, String kind, int modifiers) { Member m = put(b, name, kind, modifiers); if (made.test(name)) m.wanted = false; return m; }
      private Member put(IBinding b, SimpleName name, String kind, int modifiers) {
        Member m = new Member(); m.key = key(b); m.name = name.getIdentifier(); m.kind = kind; m.file = file; m.start = name.getStartPosition(); m.end = Code.end(name); m.modifiers = modifiers; m.wanted = wanted; m.entry = isEntry(b); if (b instanceof IVariableBinding v && v.isField()) m.lombok = LombokUses.of(v, name.getParent() instanceof VariableDeclaration d && d.getInitializer() != null); m.deprecated = b.isDeprecated();
        m.parent = inside.isEmpty() ? null : inside.get(inside.size() - 1); if (m.key != null) members.put(m.key, m); return m;
      }
      private void type(AbstractTypeDeclaration n, String kind) {
        ITypeBinding own = n.resolveBinding(); Member m = own == null ? new Member() : add(own, n.getName(), kind, n.getModifiers()); inside.add(own != null && own.isLocal() ? holder() : m.key == null ? "" : m.key); if (own == null) return; m.type = own.getQualifiedName(); m.above = supers(own);
        for (ITypeBinding up : own.getInterfaces()) sub(up); sub(own.getSuperclass());
        boolean made = false; for (IMethodBinding c : own.getDeclaredMethods()) made |= c.isConstructor() && !c.isDefaultConstructor(); if (!made && own.getSuperclass() != null) plain(own.getSuperclass());
        if (n instanceof TypeDeclaration t && !t.isInterface() && (m.record = DeclarationRecord.of(t, own)) != null) { m.notes = new ArrayList<>(); for (IAnnotationBinding a : own.getAnnotations()) if (a.getAnnotationType() != null) m.notes.add(Code.name(a.getAnnotationType())); }
      }
      private void sub(ITypeBinding up) { String key = up == null ? null : key(up); if (key != null) of(key).subclassed = true; }
      /** A constructor without "super(…)" calls the one without parameters. */
      private void plain(ITypeBinding up) { for (IMethodBinding c : up.getErasure().getDeclaredMethods()) if (c.isConstructor() && (c.getParameterTypes().length == 0 || c.isVarargs() && c.getParameterTypes().length == 1)) use(c, null); }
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
        add(maker, n.getName(), "constructor", n.getModifiers()).implicit = true;
      }

      @Override public boolean visit(MethodDeclaration n) {
        IMethodBinding own = n.resolveBinding(); if (own == null) { inside.add(""); return true; }
        boolean member = !own.getDeclaringClass().isAnonymous() && !own.getDeclaringClass().isLocal(); Member m = add(own, n.getName(), own.isConstructor() ? "constructor" : "method", n.getModifiers()); m.hidden = !member;
        IMethodBinding up = Code.overridden(own); m.overrides = up != null || !own.isConstructor() && !Modifier.isStatic(own.getModifiers()) && !Modifier.isPrivate(own.getModifiers()) && LanguageUnused.isOpen(own.getDeclaringClass()); m.result = own.getReturnType().getName(); m.logical = Code.isPrimitive(own.getReturnType(), "boolean"); m.bare = up != null && !LanguageMembers.isMarked(n); m.accessor = isAccessor(n);
        if (up != null) for (IMethodBinding at : LanguageMembers.overridden(own)) { String key = key(at); if (key == null) continue; overridden.add(key); below.computeIfAbsent(key, name -> new ArrayList<>()).add(m.key); if (m.bare) bare.computeIfAbsent(key, name -> new HashSet<>()).add(file); }
        m.parameters = new String[n.parameters().size()]; m.places = new int[n.parameters().size()][]; for (int i = 0; i < m.parameters.length; i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) n.parameters().get(i); boolean isKept = p.resolveBinding() != null && Code.uses(n, p.resolveBinding()).stream().noneMatch(Code::isWritten); m.parameters[i] = isKept ? p.getName().getIdentifier() : null; m.places[i] = new int[] { p.getName().getStartPosition(), Code.end(p.getName()) }; }
        if (n.getBody() != null && !own.isConstructor() && !Modifier.isStatic(own.getModifiers()) && !Modifier.isPrivate(own.getModifiers()) && (up != null || !Modifier.isFinal(own.getModifiers()))) { String shape = DeclarationShape.of(n, null); if (shape != null) { m.shape = shape; if (m.key != null) shapes.put(m.key, m.shape); if (up != null && !Modifier.isAbstract(up.getModifiers()) && unit.findDeclaringNode(up) == null && DeclarationMethods.isClear(own)) { m.repeats = key(up); m.upper = outmost(up.getDeclaringClass()); m.face = DeclarationMethods.through(own, up); } } }
        // Nobody calls the method of a local class from another file, so none is read for it.
        if (m.hidden && m.repeats == null) m.modifiers |= Modifier.PRIVATE;
        String name = m.name; if (name.equals("main") && !own.isConstructor() && (m.parameters.length == 0 && unitHasMain(own) || m.parameters.length == 1 && own.getParameterTypes()[0].getQualifiedName().equals("java.lang.String[]"))) m.starts = true; else if (CALLED.contains(name)) m.entry = true;
        if (n.getBody() != null) { m.empty = n.getBody().statements().isEmpty(); returns(n, m); if (own.isConstructor() && !own.getDeclaringClass().isEnum() && own.getDeclaringClass().getSuperclass() != null && (m.empty || !(n.getBody().statements().get(0) instanceof SuperConstructorInvocation) && !(n.getBody().statements().get(0) instanceof ConstructorInvocation))) plain(own.getDeclaringClass().getSuperclass()); }
        inside.add(!member ? holder() : m.key == null ? "" : m.key); return true;
      }
      /** Whether a method only gives or sets a field. */
      private static boolean isAccessor(MethodDeclaration n) {
        if (n.getBody() == null || n.getBody().statements().size() != 1) return false; Object only = n.getBody().statements().get(0); if (n.parameters().isEmpty()) return only instanceof ReturnStatement s && Code.variable(s.getExpression()) instanceof IVariableBinding v && v.isField();
        return n.parameters().size() == 1 && only instanceof ExpressionStatement s && s.getExpression() instanceof Assignment a && Code.variable(a.getLeftHandSide()) instanceof IVariableBinding v && v.isField() && Code.variable(a.getRightHandSide()) instanceof IVariableBinding given && given.isParameter();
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
          List<SimpleName> uses = Code.uses(top, own); m.ownWrites = (int) uses.stream().filter(Code::isWritten).count(); m.setOnce = (m.lombok & LombokUses.WRITE) == 0 && n.getParent() instanceof AbstractTypeDeclaration t && DeclarationFields.canBeFinal(t.bodyDeclarations(), f, own, uses); m.loose = m.setOnce && own.getDeclaringClass().isEnum() && !Modifier.isFinal(m.modifiers) && !DeclarationFields.isNear(own); }
        return true;
      }
      @Override public boolean visit(EnumConstantDeclaration n) { if (n.resolveVariable() != null) add(n.resolveVariable(), n.getName(), "constant", Modifier.PUBLIC | Modifier.STATIC | Modifier.FINAL); made(n.resolveConstructorBinding(), n, n.arguments().size()); return true; }

      private String use(IBinding b, ASTNode at) { String key = b == null ? null : key(b); if (key == null) return null; Refs own = of(key); if (!inside.contains(key)) { own.outside++; if (b.isDeprecated() && !isOld(at)) own.lively++; } if (b instanceof IMethodBinding m && m.getExceptionTypes().length > 0 && at != null) caught(own, at); return key; }
      /** What the code around a call catches. */
      private void caught(Refs own, ASTNode at) {
        for (ASTNode from = at, up = at.getParent(); up != null && !(up instanceof LambdaExpression) && !(up instanceof BodyDeclaration); from = up, up = up.getParent()) if (up instanceof TryStatement t && !(from instanceof CatchClause) && from != t.getFinally())
          for (Object c : t.catchClauses()) { Type type = ((CatchClause) c).getException().getType(); for (Object one : type instanceof UnionType u ? u.types() : List.of(type)) if (((Type) one).resolveBinding() instanceof ITypeBinding b) { if (own.caught.isEmpty()) own.caught = new HashSet<>(); own.caught.add(Code.name(b)); } }
      }
      /** Whether the code around is deprecated itself. */
      private boolean isOld(ASTNode at) { for (ASTNode up = at; up != null; up = up.getParent()) { IBinding b = up instanceof MethodDeclaration m ? m.resolveBinding() : up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof FieldDeclaration f ? ((VariableDeclarationFragment) f.fragments().get(0)).resolveBinding() : null; if (b != null && b.isDeprecated()) return true; } return false; }
      /** Remembers what a call of a method gives, and where that stands. Several values for the last parameter count as one. */
      private void call(String key, List<?> arguments, IMethodBinding m) {
        Refs own = of(key); own.calls++; int count = m.getParameterTypes().length, given = arguments.size(); if (count == 0) return; DeclarationValue[] values = new DeclarationValue[count]; int[] cuts = new int[2 * count]; boolean isHere = wanted && unit.findDeclaringNode(m.getMethodDeclaration()) != null; own.away |= !isHere;
        for (int i = 0; i < count; i++) {
          if (given < count) continue; int to = i == count - 1 ? given : i + 1; DeclarationValue value = DeclarationValue.of((Expression) arguments.get(i)); for (int j = i + 1; j < to && value != null; j++) { DeclarationValue next = DeclarationValue.of((Expression) arguments.get(j)); value = next == null ? null : value.and(next); } values[i] = value; if (!isHere) continue;
          cuts[2 * i] = i == 0 ? ((ASTNode) arguments.get(0)).getStartPosition() : Code.end((ASTNode) arguments.get(i - 1)); cuts[2 * i + 1] = i == 0 && to < given ? ((ASTNode) arguments.get(to)).getStartPosition() : Code.end((ASTNode) arguments.get(to - 1));
        }
        own.give(values); if (isHere) { if (own.cuts.isEmpty()) own.cuts = new ArrayList<>(); own.cuts.add(cuts); }
      }
      /** A comment that names a method counts against a value or a negation all callers share, and what the comment of another file names, or a piece of code in any comment, is no longer unused. */
      @Override public boolean visit(Javadoc n) {
        n.accept(new ASTVisitor(true) {
          @Override public boolean visit(MethodRef one) { String key = one.resolveBinding() instanceof IMethodBinding m ? key(m) : null; if (key != null) of(key).told = true; name(one.resolveBinding()); return true; }
          @Override public boolean visit(MemberRef one) { name(one.resolveBinding()); return true; }
          @Override public boolean visit(SimpleName one) { if (one.resolveBinding() instanceof ITypeBinding t) name(t); return false; }
          @Override public boolean visit(TagElement one) {
            if ("@snippet".equals(one.getTagName())) WORD.matcher(one.toString()).results().forEach(word -> { if (!(n.getParent() instanceof MethodDeclaration m && m.getName().getIdentifier().equals(word.group(2)))) shown.add(word.group(1) == null || Character.isLowerCase(word.group(1).charAt(0)) ? word.group(2) : word.group(1) + "." + word.group(2)); });
            return true;
          }
          private void name(IBinding b) { String key = b == null || unit.findDeclaringNode(b) != null ? null : key(b); if (key != null) of(key).named = true; }
        }); return false;
      }
      /** An import names the classes around the one it is for as well, and all methods of a name. */
      @Override public boolean visit(ImportDeclaration n) {
        for (Name at = n.getName(); at != null; at = at instanceof QualifiedName q ? q.getQualifier() : null) {
          IBinding b = at.resolveBinding(); String key = b == null ? null : key(b); if (key != null) of(key).named = true;
          if (b instanceof IMethodBinding m && m.getDeclaringClass() != null) for (IMethodBinding other : m.getDeclaringClass().getDeclaredMethods()) if (other.getName().equals(m.getName()) && key(other) instanceof String same) of(same).named = true;
        }
        return false;
      } @Override public boolean visit(PackageDeclaration n) { return false; }
      @Override public boolean visit(SimpleName n) {
        if (n.isDeclaration()) return false; IBinding b = n.resolveBinding(); String key = use(b, n); if (key == null) return false;
        if (b instanceof IVariableBinding) { Refs own = of(key); if (Code.isWritten(n)) own.writes++; if (!Code.isSet(n)) { boolean alone = Code.isWritten(n) && Code.outmost(Code.reference(n)).getParent() instanceof Expression up && !Code.isUsed(up); if (!alone) own.reads++; } }
        return false;
      }
      @Override public boolean visit(MethodInvocation n) {
        IMethodBinding m = n.resolveMethodBinding(); if (m == null) return true; String key = key(m); if (key != null) { call(key, n.arguments(), m); Refs own = of(key); own.taken |= isTaken(n); if (isNegated(n)) own.negated++; }
        // values(), valueOf() and EnumSet reach every constant of an enum.
        if (m.getDeclaringClass() != null && m.getDeclaringClass().isEnum() && (m.getName().equals("values") || m.getName().equals("valueOf"))) all(m.getDeclaringClass()); else if (Code.isA(m.getReturnType(), "java.util.EnumSet") || Code.calls(n, "java.lang.Enum", "valueOf")) for (Object item : n.arguments()) if (item instanceof TypeLiteral t) all(t.getType().resolveBinding());
        return true;
      }
      private static boolean isTaken(Expression n) { ASTNode all = Code.outmost(n); return Code.isUsed(n) && !(all.getParent() instanceof ForStatement f && f.getExpression() != all); }
      private static boolean isNegated(Expression n) { return n.getParent() instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.NOT; }
      private void all(ITypeBinding t) { String key = t == null ? null : key(t); if (key != null) listed.add(key); }
      @Override public boolean visit(SuperMethodInvocation n) { if (n.resolveMethodBinding() != null) { String key = key(n.resolveMethodBinding()); if (key != null) { call(key, n.arguments(), n.resolveMethodBinding()); of(key).taken |= isTaken(n); if (isNegated(n) || isPassed(n)) of(key).negated++; } } return true; }
      /** A call of the overridden method follows when that one is turned around. */
      private static boolean isPassed(SuperMethodInvocation n) { return Code.around(n, MethodDeclaration.class) instanceof MethodDeclaration in && in.resolveBinding() != null && n.resolveMethodBinding() != null && in.resolveBinding().overrides(n.resolveMethodBinding()); }
      @Override public boolean visit(ClassInstanceCreation n) {
        made(n.resolveConstructorBinding(), n, n.arguments().size()); return true;
      }
      /** An object with a body of its own has a constructor of its own, which hands the values on. */
      private void made(IMethodBinding c, ASTNode at, int given) {
        if (c == null || !c.getDeclaringClass().isAnonymous()) { use(c, at); return; } ITypeBinding up = c.getDeclaringClass().getSuperclass(); if (up == null) return;
        for (IMethodBinding other : up.getErasure().getDeclaredMethods()) if (other.isConstructor() && (other.getParameterTypes().length == given || other.isVarargs() && other.getParameterTypes().length <= given + 1)) use(other, at);
      }
      @Override public boolean visit(ConstructorInvocation n) { use(n.resolveConstructorBinding(), n); return true; }
      @Override public boolean visit(SuperConstructorInvocation n) { use(n.resolveConstructorBinding(), n); return true; }
      private boolean refer(MethodReference n) { IMethodBinding m = n.resolveMethodBinding(); String key = m == null ? null : key(m); if (key != null) { if (n instanceof CreationReference) use(m, n); Refs own = of(key); own.referred = true; IMethodBinding face = Code.single(n.resolveTypeBinding()); own.taken |= face == null || !Code.isPrimitive(face.getReturnType(), "void"); } return true; }
      @Override public boolean visit(ExpressionMethodReference n) { return refer(n); } @Override public boolean visit(TypeMethodReference n) { return refer(n); } @Override public boolean visit(SuperMethodReference n) { return refer(n); } @Override public boolean visit(CreationReference n) { return refer(n); }
    });
  }
  private static List<String> supers(ITypeBinding t) { List<String> all = new ArrayList<>(); for (ITypeBinding up = t.getSuperclass(); up != null; up = up.getSuperclass()) all.add(Code.name(up)); return all; }

  /** The names that may stand for a wanted member in other files. */
  Set<String> names() { Set<String> all = new HashSet<>(); for (Member m : members.values()) if (m.wanted && (!m.hidden || m.repeats != null)) all.add(m.name); return all; }

  /** Whether what other files say speaks against a problem that waited for them. */
  boolean isRefuted(Report.Problem p) { return overridden.contains(p.unless) || p.caught != null && (members.get(p.unless) instanceof Member m && (m.vast || m.crowded || CALLED.contains(m.name) || m.starts && Modifier.isPublic(m.modifiers)) || refs.containsKey(p.unless) && refs.get(p.unless).caught.contains(p.caught)); }
  /** Adds what other files say about the members of these. */
  void add(Usage other) {
    other.bare.forEach((key, more) -> bare.computeIfAbsent(key, name -> new HashSet<>()).addAll(more));
    other.refs.forEach((key, more) -> of(key).add(more)); shapes.putAll(other.shapes); overridden.addAll(other.overridden); listed.addAll(other.listed); shown.addAll(other.shown); other.below.forEach((key, more) -> below.computeIfAbsent(key, name -> new ArrayList<>()).addAll(more));
  }

  interface Sink {
    /** more: what DeclarationFixes needs to offer something for the problem. offered: nothing is shown at the place, only offered. */
    void add(String id, int file, int start, int end, String message, String more, boolean offered);
    default void add(String id, int file, int start, int end, String message) { add(id, file, start, end, message, null, false); }
    default void add(String id, int file, int start, int end, String message, String more) { add(id, file, start, end, message, more, false); }
    default void offer(String id, int file, int start, int end, String message, String more) { add(id, file, start, end, message, more, true); }
  }
  /** Frameworks make objects of these classes themselves, in ways that a record doesn't allow. */
  private static boolean isManaged(Set<String> on, List<String> notes) {
    String all = Report.value(on, "ClassCanBeRecord.myIgnoredAnnotations", "io.micronaut.*,jakarta.*,javax.*,org.springframework.*");
    for (String one : all.split("\\s*,\\s*")) for (String note : notes) if (one.endsWith("*") ? note.startsWith(one.substring(0, one.length() - 1)) : note.equals(one)) return true; return false;
  }
  /** Everything known about a method, with the calls of those that override it. */
  private Refs whole(Member m) { Refs own = refs.getOrDefault(m.key, new Refs()); List<String> more = below.getOrDefault(m.key, List.of()); if (more.isEmpty()) return own; Refs all = new Refs(); all.add(own); for (String key : more) if (refs.get(key) instanceof Refs one) all.add(one); return all; }
  /** The property a method gives or sets, as its name says; null when it says nothing. */
  static String property(Member m) {
    java.util.regex.Matcher name = PROPERTY.matcher(m.name); if (!m.kind.equals("method") || !name.matches()) return null; boolean sets = name.group(1).equals("set"); if (m.parameters.length != (sets ? 1 : 0) || !sets && m.result.equals("void") || name.group(1).equals("is") && !m.logical) return null;
    String rest = name.group(2); return rest.length() > 1 && Character.isUpperCase(rest.charAt(1)) ? rest : Character.toLowerCase(rest.charAt(0)) + rest.substring(1);
  }
  private static final java.util.regex.Pattern PROPERTY = java.util.regex.Pattern.compile("(get|is|set)(\\p{Lu}.*)");
  /** Whether the options of "unused" ask for a member like this. */
  private static boolean isAsked(Set<String> on, Member m, Member parent) {
    if (m.deprecated && on.contains("unused.ext.1")) return false; String widest;
    if (m.type != null && parent == null) { if (on.contains("unused.!members.CLASS")) return false; widest = Report.value(on, "unused.members.myClassVisibility", "public"); }
    else if (m.type != null) { if (on.contains("unused.!members.INNER_CLASS")) return false; widest = Report.value(on, "unused.members.myInnerClassVisibility", "public"); }
    else if (m.kind.equals("field") || m.kind.equals("constant")) { if (on.contains("unused.!members.FIELD")) return false; widest = Report.value(on, "unused.members.myFieldVisibility", "public"); }
    else { if (on.contains("unused.!members.METHOD") || m.accessor && on.contains("unused.members.myIgnoreAccessors") && property(m) != null) return false; widest = Report.value(on, "unused.members.myMethodVisibility", "public"); }
    return width(m, parent) >= WIDTHS.indexOf(widest);
  }
  /** isOpen: asked for the editor, where the original tells less about "unused" than Inspect Code does. */
  void report(Set<String> on, int[] levels, Set<String> named, boolean isOpen, Sink sink) {
    int least = Report.number(on, "SameParameterValue.minimalUsageCount", 1), widest = WIDTHS.indexOf(Report.value(on, "SameParameterValue.highestModifier", "protected"));
    boolean mains = !on.contains("unused.!ADD_MAINS_TO_ENTRIES"); Set<String> mentioned = on.contains("unused.!ADD_NONJAVA_TO_ENTRIES") ? Set.of() : named; Map<String, Integer> makers = new HashMap<>(); for (Member m : members.values()) if (m.kind.equals("constructor")) makers.merge(m.parent, 1, Integer::sum);
    Set<String> started = new HashSet<>(); for (Member m : members.values()) if (!m.hidden && (m.entry || m.starts && mains) || m.type != null && mentioned.contains(m.type)) for (Member up = m; up != null; up = members.get(up.parent)) started.add(up.key);
    for (Member m : members.values()) {
      if (!m.wanted || m.key == null) continue; boolean method = m.kind.equals("method");
      if (method && !m.bare && on.contains("MissingOverrideAnnotation") && on.contains("MissingOverrideAnnotation.warnInSuper") && bare.containsKey(m.key) && !bare.get(m.key).contains(m.file) && !(on.contains("MissingOverrideAnnotation.ignoreObjectMethods") && (m.parameters.length == 0 ? m.name.matches("toString|hashCode") : m.parameters.length == 1 && m.name.equals("equals")))) sink.add("MissingOverrideAnnotation", m.file, m.start, m.end, "Methods that override '" + m.name + "()' have no '@Override'");
      if (on.contains("RedundantMethodOverride") && m.repeats != null && !Modifier.isFinal(m.modifiers) && DeclarationShape.isSame(m.shape, shapes.get(m.repeats))) sink.add("RedundantMethodOverride", m.file, m.start, m.end, "'" + m.name + "()' does the same as the method it overrides", m.face);
      if (on.contains("ClassCanBeRecord") && m.record != null && !(refs.get(m.key) instanceof Refs up && up.subclassed) && levels[m.file] >= 16 && !isManaged(on, m.notes)) { String said = "The class '" + m.name + "' can be a record"; if (m.record[0]) sink.add("ClassCanBeRecord", m.file, m.start, m.end, said, ""); else if (!on.contains("ClassCanBeRecord.!noHighlightingFixAvailable")) sink.offer("ClassCanBeRecord", m.file, m.start, m.end, said, ""); }
      if (m.vast) continue; Refs own = refs.getOrDefault(m.key, new Refs()); boolean isPrivate = Modifier.isPrivate(m.modifiers), maker = m.kind.equals("constructor"), free = method && !m.overrides && !overridden.contains(m.key) && !Modifier.isAbstract(m.modifiers) && !Modifier.isNative(m.modifiers); Member parent = members.get(m.parent);
      if (method && !m.overrides) shared(on, m, whole(m), width(m, parent) >= widest ? least : Integer.MAX_VALUE, sink);
      if (on.contains("UnusedReturnValue") && method && !m.overrides && !Modifier.isNative(m.modifiers) && !m.result.equals("void") && !m.entry && !m.deprecated && !(m.chain && on.contains("UnusedReturnValue.IGNORE_BUILDER_PATTERN")) && width(m, parent) >= WIDTHS.indexOf(Report.value(on, "UnusedReturnValue.highestModifier", "public"))) {
        // A method that others override gets no fix: they would have to change with it.
        Refs all = whole(m); if ((all.calls > 0 || all.referred) && !all.taken && !all.told) sink.add("UnusedReturnValue", m.file, m.start, m.end, "Nobody uses the result of the method '" + m.name + "()'", free ? "" : null);
      }
      if (m.hidden) continue; if (on.contains("unused") && isAsked(on, m, parent) && !isPrivate && !m.overrides && !m.implicit && !started.contains(m.key) && !(maker && parent != null && (parent.entry || mentioned.contains(parent.type))) && !(m.kind.equals("constant") && listed.contains(m.parent)) && !(isOpen && maker && parent != null && makers.get(m.parent) == 1 && refs.get(parent.key) instanceof Refs in && in.outside > 0)) {
        boolean used = (m.lombok & LombokUses.READ) != 0 || own.outside > 0 || own.referred || own.named || shown.contains(m.name) || parent != null && shown.contains(parent.name + "." + m.name); for (String key : below.getOrDefault(m.key, List.of())) { Refs other = refs.get(key); used |= other != null && (other.outside > 0 || other.referred); }
        String what = switch (m.kind) { case "constant" -> "enum constant"; case "annotation" -> "annotation interface"; default -> m.kind; };
        if (!used && m.lombok == LombokUses.WRITE) sink.add("unused", m.file, m.start, m.end, "The field '" + m.name + "' gets values, but is never read"); else if (!used) sink.add("unused", m.file, m.start, m.end, "The " + what + " '" + m.name + (method || maker ? "()" : "") + "' is never used"); else if (!isOpen && m.kind.equals("field") && own.reads == 0 && own.writes > 0 && (m.lombok & LombokUses.READ) == 0) sink.add("unused", m.file, m.start, m.end, "The field '" + m.name + "' gets values, but is never read");
      }
      if (on.contains("CanBeFinal") && m.kind.equals("field") && !m.entry && !isPrivate && !Modifier.isFinal(m.modifiers) && !Modifier.isVolatile(m.modifiers) && m.setOnce && own.writes == m.ownWrites && own.reads > 0) sink.add("CanBeFinal", m.file, m.start, m.end, "The field '" + m.name + "' can be 'final'");
      if (on.contains("NonFinalFieldInEnum") && m.loose) { boolean isChanged = own.writes != m.ownWrites; if (!isChanged || on.contains("NonFinalFieldInEnum.!onlyWarnWhenQuickFix")) sink.add("NonFinalFieldInEnum", m.file, m.start, m.end, DeclarationFields.loose(m.name, parent.name), isChanged ? null : ""); }
      if (on.contains("SameReturnValue") && free && m.always != null && !m.entry) sink.add("SameReturnValue", m.file, m.start, m.end, "The method '" + m.name + "()' always returns '" + m.always + "'");
      if (on.contains("EmptyMethod") && free && m.empty && !m.entry && !Modifier.isDefault(m.modifiers) && !(parent != null && parent.kind.equals("interface"))) sink.add("EmptyMethod", m.file, m.start, m.end, "The method '" + m.name + "()' is empty");
      if (on.contains("DeprecatedIsStillUsed") && m.deprecated && own.lively > 0) sink.add("DeprecatedIsStillUsed", m.file, m.start, m.end, "The deprecated " + (m.type != null ? "class" : m.kind) + " '" + m.name + "' is still used");
    }
  }
  private static final List<String> WIDTHS = List.of("public", "protected", "packageLocal", "private");
  /** Whether another file can override a method. */
  boolean isOverridable(Member m) {
    Member in = members.get(m.parent); if (!m.kind.equals("method") || m.hidden || in == null || in.kind.equals("record") || (m.modifiers & (Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL)) != 0 || Modifier.isFinal(in.modifiers)) return false;
    for (Member at = in; at != null; at = members.get(at.parent)) if (at.type == null || Modifier.isPrivate(at.modifiers)) return false; return true;
  }
  /** Whether only files of the same package can use a member. */
  boolean isNear(Member m) { return narrowest(m) == 2; }
  /** Whether only its own file can use a member. */
  boolean isInside(Member m) { return m.hidden || narrowest(m) == 3; }
  private int narrowest(Member m) { int most = 0; for (Member at = m; at != null; at = members.get(at.parent)) most = Math.max(most, width(at, members.get(at.parent))); return most; }
  private static int width(Member m, Member parent) { return Modifier.isPublic(m.modifiers) || parent != null && (parent.kind.equals("interface") || parent.kind.equals("annotation")) && !Modifier.isPrivate(m.modifiers) ? 0 : Modifier.isProtected(m.modifiers) ? 1 : Modifier.isPrivate(m.modifiers) ? 3 : 2; }
  /** What all callers of a method have in common. least: how many calls it takes for a value. */
  private void shared(Set<String> on, Member m, Refs all, int least, Sink sink) {
    if (all.referred || all.told || all.calls == 0) return;
    if (on.contains("BooleanMethodIsAlwaysInverted") && m.logical && all.calls > 1 && all.negated == all.calls) sink.add("BooleanMethodIsAlwaysInverted", m.file, m.start, m.end, "Every call of the method '" + m.name + "()' is negated");
    if (!on.contains("SameParameterValue") || m.deprecated || Modifier.isNative(m.modifiers) || all.calls < least || all.values == null) return;
    for (int i = 0; i < Math.min(m.parameters.length, all.values.length); i++) if (m.parameters[i] != null && all.values[i] != null) {
      StringBuilder more = new StringBuilder(); if (!all.away && !overridden.contains(m.key)) { more.append(i).append('\t').append(all.values[i].key()).append('\t').append(all.values[i].code()); for (int[] cut : all.cuts) more.append('\t').append(cut[2 * i]).append('\t').append(cut[2 * i + 1]); }
      sink.add("SameParameterValue", m.file, m.places[i][0], m.places[i][1], "Every call gives '" + all.values[i].code() + "' for the parameter '" + m.parameters[i] + "'", more.toString());
    }
  }
}
