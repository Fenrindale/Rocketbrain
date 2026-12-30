import java.util.*;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** What a file declares for itself and never uses: private members, members of local classes, parameters, type parameters and variables. What other files can reach is left to Usage. */
final class LanguageUnused extends ASTVisitor {
  private static final String ID = "unused";
  /** Frameworks call and fill what carries their annotations. */
  private static final Pattern MANAGED = Pattern.compile("(jakarta|javax|picocli|io|org\\.(springframework|junit|testng|mockito|hibernate|aspectj|apache)|com\\.(google\\.inject|fasterxml))\\..+");
  private final Report r; private final LanguageRemoval removal; private final LanguageMaking making;
  private final Map<IBinding, List<ASTNode>> uses = new HashMap<>(); private final Set<IBinding> overridden = new HashSet<>(), referred = new HashSet<>(); private final Set<String> unknown = new HashSet<>();
  LanguageUnused(Report report) { r = report; removal = new LanguageRemoval(report); making = new LanguageMaking(report); }
  @Override public boolean visit(CompilationUnit n) { if (!r.on(ID)) return false; n.accept(new Reader()); return true; }

  /** Remembers where each name of the file is used. */
  private final class Reader extends ASTVisitor {
    private void use(IBinding b, ASTNode at) { IBinding own = b instanceof IMethodBinding m ? m.getMethodDeclaration() : b instanceof IVariableBinding v ? v.getVariableDeclaration() : b instanceof ITypeBinding t && !t.isTypeVariable() ? t.getTypeDeclaration() : b; uses.computeIfAbsent(own, key -> new ArrayList<>()).add(at); }
    @Override public boolean visit(ImportDeclaration n) { return false; } @Override public boolean visit(PackageDeclaration n) { return false; }
    // A name nobody could resolve may mean any member that is called so.
    @Override public boolean visit(SimpleName n) { if (n.isDeclaration() || n.getParent() instanceof MethodDeclaration m && m.getName() == n) return false; IBinding b = n.resolveBinding(); if (b == null) unknown.add(n.getIdentifier()); else use(b, n); return false; }
    private void make(IMethodBinding c, ASTNode at, int given) {
      if (c == null) return; use(c, at); ITypeBinding in = c.getDeclaringClass(); if (in.isAnonymous() && in.getSuperclass() != null) for (IMethodBinding up : in.getSuperclass().getTypeDeclaration().getDeclaredMethods()) if (up.isConstructor() && (up.getParameterTypes().length == given || up.isVarargs())) use(up, at);
    }
    @Override public boolean visit(ClassInstanceCreation n) { if (n.resolveConstructorBinding() == null) unknown.add("new " + n.getType()); make(n.resolveConstructorBinding(), n, n.arguments().size()); return true; }
    @Override public boolean visit(EnumConstantDeclaration n) { make(n.resolveConstructorBinding(), n, n.arguments().size()); return true; }
    @Override public boolean visit(ConstructorInvocation n) { make(n.resolveConstructorBinding(), n, 0); return true; } @Override public boolean visit(SuperConstructorInvocation n) { make(n.resolveConstructorBinding(), n, 0); return true; }
    /** A constructor without "super(…)" calls the one that takes nothing. */
    private void plain(ITypeBinding in, ASTNode at) { if (in != null && in.getSuperclass() != null) for (IMethodBinding up : in.getSuperclass().getTypeDeclaration().getDeclaredMethods()) if (up.isConstructor() && (up.getParameterTypes().length == 0 || up.isVarargs() && up.getParameterTypes().length == 1)) use(up, at); }
    @Override public boolean visit(TypeDeclaration n) { if (!n.isInterface() && Arrays.stream(n.getMethods()).noneMatch(MethodDeclaration::isConstructor)) plain(n.resolveBinding(), n); return true; }
    @Override public boolean visit(MethodDeclaration n) {
      IMethodBinding own = n.resolveBinding(); if (own == null) return true; if (own.isConstructor() && n.getBody() != null && n.getParent() instanceof TypeDeclaration && !(Common.first(n) instanceof ConstructorInvocation || Common.first(n) instanceof SuperConstructorInvocation)) plain(own.getDeclaringClass(), n);
      for (IMethodBinding up = Code.overridden(own); up != null; up = Code.overridden(up)) if (!overridden.add(up.getMethodDeclaration())) break; return true;
    }
    private boolean refer(MethodReference n) { IMethodBinding m = n.resolveMethodBinding(); if (m != null) { referred.add(m.getMethodDeclaration()); use(m, n); } return true; }
    @Override public boolean visit(CreationReference n) { return refer(n); } @Override public boolean visit(ExpressionMethodReference n) { return refer(n); } @Override public boolean visit(TypeMethodReference n) { return refer(n); } @Override public boolean visit(SuperMethodReference n) { return refer(n); }
  }

  private List<ASTNode> uses(IBinding b) { return uses.getOrDefault(b, List.of()); }
  /** Whether something outside of a declaration names it. */
  private boolean isUsed(IBinding b, ASTNode own, String name) { return unknown.contains(name) || uses(b).stream().anyMatch(at -> at.getStartPosition() < own.getStartPosition() || at.getStartPosition() >= Code.end(own)); }
  private static boolean isManaged(IBinding b) { for (IAnnotationBinding a : b.getAnnotations()) if (a.getAnnotationType() != null && MANAGED.matcher(Code.name(a.getAnnotationType())).matches()) return true; return false; }
  /** Whether a method comes from above: from a class nobody could find it may, too. */
  private boolean isInherited(IMethodBinding own) { return Code.overridden(own) != null || Code.hasAnnotation(own, "java.lang.Override") || isOpen(own.getDeclaringClass()); }
  /** Whether something above a class is unknown: any of its methods may override one then. */
  static boolean isOpen(ITypeBinding in) { return isOpen(in, new HashSet<>()); }
  private static boolean isOpen(ITypeBinding in, Set<String> seen) { if (in == null || !seen.add(in.getKey())) return false; if (in.isRecovered() || isOpen(in.getSuperclass(), seen)) return true; for (ITypeBinding up : in.getInterfaces()) if (isOpen(up, seen)) return true; return false; }
  private static boolean isKept(ITypeBinding in) { return Code.isA(in, "java.io.Serializable") || isOpen(in); }
  private static boolean isHidden(ITypeBinding in) { return in != null && (in.isAnonymous() || in.isLocal()); }
  private static boolean isIgnored(String name) { return name.startsWith("ignore") || name.equals("_") || name.isEmpty(); }

  // Classes, methods and constructors: Safe Delete takes them away, which the editor offers itself. Usage tells a local class that nothing names at all, but it counts what the class says about itself, and it leaves out records.
  private boolean type(AbstractTypeDeclaration n, String kind) { ITypeBinding own = n.resolveBinding(); if (own != null && (Modifier.isPrivate(n.getModifiers()) || own.isLocal() && (own.isRecord() || !uses(own).isEmpty())) && !r.on("unused.!members.INNER_CLASS") && !isManaged(own) && !isUsed(own, n, n.getName().getIdentifier())) r.add(ID, n.getName(), "Nothing outside of the " + kind + " '" + n.getName() + "' refers to it"); return true; }
  @Override public boolean visit(TypeDeclaration n) { return type(n, n.isInterface() ? "interface" : "class"); } @Override public boolean visit(EnumDeclaration n) { return type(n, "enum"); }
  @Override public boolean visit(RecordDeclaration n) { return type(n, "record"); } @Override public boolean visit(AnnotationTypeDeclaration n) { return type(n, "annotation"); }
  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); if (own == null) return true; ITypeBinding in = own.getDeclaringClass(); boolean serial = LanguageUnused.isSerial(own); String name = n.getName().getIdentifier();
    if ((Modifier.isPrivate(own.getModifiers()) || isHidden(in)) && !r.on("unused.!members.METHOD") && !serial && !isManaged(own) && (own.isConstructor() ? !isMade(n, own) : (Modifier.isPrivate(own.getModifiers()) || !isInherited(own)) && !isUsed(own, n, name))) r.add(ID, n.getName(), "Nothing calls the " + (own.isConstructor() ? "constructor" : "method") + " '" + label(own) + "'");
    if (n.getBody() == null || r.on("unused.!members.PARAMETER") || !isWithin(own, r.value("unused.members.myParameterVisibility", "public")) || n.isCompactConstructor() || serial || isManaged(own) || referred.contains(own) || !own.isConstructor() && !Modifier.isPrivate(own.getModifiers()) && !Modifier.isStatic(own.getModifiers()) && (isInherited(own) || overridden.contains(own))) return true;
    for (int i = 0; i < n.parameters().size(); i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) n.parameters().get(i); IVariableBinding v = p.resolveBinding(); if (v == null || isIgnored(p.getName().getIdentifier())) continue; int at = i; if (!uses(v).stream().allMatch(use -> isHanded(use, own, at))) continue; Report.Problem told = r.add(ID, p.getName(), "Nothing reads the parameter '" + p.getName() + "'"); if (LanguageScope.isOverridable(own)) told.unless(own); making.parameter(told, n, p, uses(v).isEmpty()); }
    return true;
  }
  /** Whether a method, or a class around it, can be seen no further than an option says. */
  private static boolean isWithin(IMethodBinding own, String wanted) {
    int most = Common.reach(wanted.equals("public") ? Modifier.PUBLIC : wanted.equals("protected") ? Modifier.PROTECTED : wanted.equals("private") ? Modifier.PRIVATE : 0); if (Common.reach(own.getModifiers()) <= most) return true;
    for (ITypeBinding in = own.getDeclaringClass(); in != null; in = in.getDeclaringClass()) if (Common.reach(in.getModifiers()) <= most) return true; return false;
  }
  /** Whether something creates an object this way. A class that forbids it, or one with a single constructor, says enough by itself. */
  private boolean isMade(MethodDeclaration n, IMethodBinding own) {
    ITypeBinding in = own.getDeclaringClass(); if (!uses(own).isEmpty() || unknown.contains("new " + in.getName())) return true; long all = Arrays.stream(in.getDeclaredMethods()).filter(IMethodBinding::isConstructor).count(); return all == 1 && (Modifier.isPrivate(own.getModifiers()) || isUsed(in, (ASTNode) n.getParent(), in.getName()));
  }
  /** A method that only hands a parameter on to itself has no use for it. */
  private static boolean isHanded(ASTNode use, IMethodBinding own, int at) { return use.getParent() instanceof MethodInvocation m && at < m.arguments().size() && m.arguments().get(at) == use && m.resolveMethodBinding() != null && m.resolveMethodBinding().getMethodDeclaration().isEqualTo(own); }
  private static String label(IMethodBinding m) { StringJoiner all = new StringJoiner(", ", m.getName() + "(", ")"); for (ITypeBinding t : m.getParameterTypes()) all.add(t.getName()); return all.toString(); }
  /** What the serialization of the class library looks for. */
  private static boolean isSerial(IMethodBinding m) {
    ITypeBinding[] all = m.getParameterTypes(); String wanted = switch (m.getName()) { case "readObject" -> "java.io.ObjectInputStream"; case "writeObject" -> "java.io.ObjectOutputStream"; case "readObjectNoData", "readResolve", "writeReplace" -> ""; default -> null; };
    return wanted != null && (wanted.isEmpty() ? all.length == 0 : all.length == 1 && Code.is(all[0], wanted)) && isKept(m.getDeclaringClass());
  }
  @Override public boolean visit(TypeParameter n) { ITypeBinding own = n.resolveBinding(); if (own != null && !isUsed(own, n, n.getName().getIdentifier())) r.add(ID, n.getName(), "Nothing refers to the type parameter '" + n.getName() + "'"); return true; }

  @Override public boolean visit(FieldDeclaration n) {
    if (r.on("unused.!members.FIELD")) return true;
    for (Object item : n.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding own = f.resolveBinding(); String name = f.getName().getIdentifier(); if (own == null || own.getDeclaringClass() == null || unknown.contains(name)) continue; boolean isPrivate = Modifier.isPrivate(n.getModifiers()); if (!isPrivate && !isHidden(own.getDeclaringClass()) || isManaged(own)) continue;
      if ((name.equals("serialVersionUID") || name.equals("serialPersistentFields")) && isKept(own.getDeclaringClass())) continue; List<ASTNode> all = uses(own); boolean read = all.stream().anyMatch(LanguageUnused::isRead), set = all.stream().anyMatch(at -> Code.isWritten((SimpleName) at)); int made = LombokUses.of(own, f.getInitializer() != null); read |= (made & LombokUses.READ) != 0; set |= (made & LombokUses.WRITE) != 0;
      if (!isPrivate) { if (all.isEmpty() && made == 0) r.add(ID, f.getName(), "Nothing uses the field '" + name + "'"); continue; }
      if (read && (set || f.getInitializer() != null)) continue; Report.Problem p = r.add(ID, f.getName(), read ? "The field '" + name + "' is read, but nothing gives it a value" : set ? "The field '" + name + "' gets values that nothing reads" : "Nothing uses the field '" + name + "'");
      LanguageMaking.Ways ways = new LanguageMaking.Ways(p); if (!read) removal.offer(ways, f, all); making.accessors(ways, n, f, read); if (!set && f.getInitializer() == null) making.constructors(ways, n, f);
    }
    return true;
  }
  /** Whether a place takes the value of a variable: "x = 1" and a "x++;" that stands alone don't. */
  private static boolean isRead(ASTNode use) {
    if (!(use instanceof SimpleName n) || !Code.isWritten(n)) return true; if (Code.isSet(n)) return false; ASTNode at = Code.reference(n), up = at.getParent(); if (!(up instanceof Expression whole) || up instanceof ParenthesizedExpression) return true;
    return !(isAlone(whole) || whole.getParent() instanceof ForStatement f && (f.updaters().contains(whole) ? f.updaters() : f.initializers()).size() == 1);
  }
  static boolean isAlone(Expression e) { return e.getParent() instanceof ExpressionStatement || e.getParent() instanceof YieldStatement y && y.isImplicit(); }

  @Override public boolean visit(VariableDeclarationStatement n) { n.fragments().forEach(this::local); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { if (n.getParent() instanceof ForStatement) n.fragments().forEach(this::local); else for (Object item : n.fragments()) once((VariableDeclaration) item, "variable"); return true; }
  private void local(Object item) {
    if (r.on("unused.!members.LOCAL_VARIABLE")) return; VariableDeclarationFragment f = (VariableDeclarationFragment) item; IVariableBinding own = f.resolveBinding(); if (own == null || isIgnored(f.getName().getIdentifier()) || unknown.contains(f.getName().getIdentifier())) return; List<ASTNode> all = uses(own); if (all.stream().anyMatch(LanguageUnused::isRead)) return;
    removal.offer(new LanguageMaking.Ways(r.add(ID, f.getName(), all.isEmpty() ? "Nothing uses the variable '" + f.getName() + "'" : "The variable '" + f.getName() + "' gets values that nothing reads")), f, all);
  }
  /** A variable that every use counts for: it needs a name only when it is used. */
  private void once(VariableDeclaration v, String kind) { if (!(kind.equals("parameter") ? r.on("unused.!members.PARAMETER") : r.on("unused.!members.LOCAL_VARIABLE")) && !isIgnored(v.getName().getIdentifier()) && (v.resolveBinding() == null ? !unknown.contains(v.getName().getIdentifier()) : uses(v.resolveBinding()).isEmpty())) making.unnamed(r.add(ID, v.getName(), "Nothing uses the " + kind + " '" + v.getName() + "'"), v); }
  @Override public boolean visit(EnhancedForStatement n) { once(n.getParameter(), "variable"); return true; }
  @Override public boolean visit(LambdaExpression n) { for (Object item : n.parameters()) once((VariableDeclaration) item, "parameter"); return true; }
  @Override public boolean visit(TypePattern n) { once(n.getPatternVariable2(), "pattern variable"); return true; }
}
