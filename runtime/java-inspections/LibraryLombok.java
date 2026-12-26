import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about code that Lombok makes: what is written twice, and what Lombok can't make. */
final class LibraryLombok extends ASTVisitor {
  private static final String LOGGER = "RedundantSlf4jDefinition", VAL = "RedundantModifiersValLombok", VALUE = "RedundantModifiersValueLombok", OLD = "DeprecatedLombok", WRONG = "Lombok", COPIED = "SpringQualifierCopyableLombok", QUALIFIER = "org.springframework.beans.factory.annotation.Qualifier";
  private static final String REMOVE = "Remove annotation", ADD = "Add annotation", TINY = "experimental.";
  // What an annotation can't stand on: a, e, i, r for a kind of type (annotation, enum, interface, record), and "-" where the annotation can simply go.
  private static final Map<String, String> KINDS = Map.ofEntries(Map.entry("NoArgsConstructor", "air-"), Map.entry("AllArgsConstructor", "air-"), Map.entry("RequiredArgsConstructor", "air-"), Map.entry("Data", "aeir-"), Map.entry("Value", "aeir-"), Map.entry("EqualsAndHashCode", "aeir-"),
    Map.entry("Getter", "air"), Map.entry("Setter", "aeir"), Map.entry("ToString", "air"), Map.entry("Builder", "aei"), Map.entry("With", "aei"), Map.entry(TINY + "Wither", "aei"), Map.entry(TINY + "SuperBuilder", "aeir"), Map.entry(TINY + "UtilityClass", "aeir"), Map.entry(TINY + "StandardException", "aeir"));
  private static final Set<String> MANY = Set.of("java.lang.Iterable", "java.util.Collection", "java.util.List", "java.util.Set", "java.util.SortedSet", "java.util.NavigableSet", "java.util.Map", "java.util.SortedMap", "java.util.NavigableMap");
  private final Report r;
  LibraryLombok(Report report) { r = report; }

  private boolean isOn(Annotation a, String... names) { ITypeBinding type = a.resolveTypeBinding(); if (type != null) for (String name : names) if (type.getQualifiedName().equals("lombok." + name)) return true; return false; }
  private static Annotation of(BodyDeclaration d, String name) { return LibraryCode.annotation(d, "lombok." + name); }
  private List<MethodDeclaration> methods(AbstractTypeDeclaration t) { List<MethodDeclaration> all = new ArrayList<>(); for (Object item : t.bodyDeclarations()) if (item instanceof MethodDeclaration m && !r.isMade(m)) all.add(m); return all; }
  /** '@Value' makes the fields of its class 'final'. */
  private static boolean isFinal(FieldDeclaration f, AbstractTypeDeclaration t) { return Modifier.isFinal(f.getModifiers()) || of(t, "Value") != null && of(f, TINY + "NonFinal") == null; }
  /** The fields that a constructor for all of them sets, or only those that need a value. */
  private List<VariableDeclarationFragment> fields(AbstractTypeDeclaration t, boolean needed) {
    List<VariableDeclarationFragment> all = new ArrayList<>();
    for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && !Modifier.isStatic(f.getModifiers())) for (Object part : f.fragments()) { VariableDeclarationFragment v = (VariableDeclarationFragment) part; boolean fixed = isFinal(f, t); if (!v.getName().getIdentifier().startsWith("$") && !r.isMade(v) && (needed ? v.getInitializer() == null && (fixed || of(f, "NonNull") != null) : !fixed || v.getInitializer() == null)) all.add(v); }
    return all;
  }
  private boolean isUsed(String name) { boolean[] used = { false }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(ImportDeclaration n) { return false; } @Override public boolean visit(SimpleName n) { used[0] |= n.getIdentifier().equals(name) && !r.isMade(n); return true; } }); return used[0]; }

  // ---- a logger that @Slf4j would make
  @Override public boolean visit(FieldDeclaration n) {
    if (!r.on(LOGGER) || !(n.getParent() instanceof AbstractTypeDeclaration type) || type.resolveBinding() == null || r.isMade(n) || !Code.is(n.getType().resolveBinding(), "org.slf4j.Logger")) return true; List<?> all = n.fragments();
    for (int i = 0; i < all.size(); i++) {
      VariableDeclarationFragment v = (VariableDeclarationFragment) all.get(i); if (!Code.calls(v.getInitializer() == null ? v : Code.bare(v.getInitializer()), "org.slf4j.LoggerFactory", "getLogger") || !(Code.bare(Code.argument(v.getInitializer(), 0)) instanceof TypeLiteral t) || t.getType().resolveBinding() == null || !t.getType().resolveBinding().getErasure().isEqualTo(type.resolveBinding().getErasure()) || !r.lookup().isKnown("lombok.extern.slf4j.Slf4j")) continue;
      int from = r.unit.getExtendedStartPosition(n), to = LibraryCode.end(r, n); Report.Problem p = r.add(LOGGER, i == 0 ? from : v.getStartPosition(), i == all.size() - 1 ? to : Code.end(v), "'@Slf4j' of Lombok makes this logger"); if (all.size() == 1) annotated(p, n, v, type, from, to);
    }
    return true;
  }
  private void annotated(Report.Problem p, FieldDeclaration n, VariableDeclarationFragment v, AbstractTypeDeclaration type, int from, int to) {
    IVariableBinding own = v.resolveBinding(); String name = v.getName().getIdentifier(), fix = "Replace logger field with @Slf4j annotation"; if (own == null || !Modifier.isPrivate(n.getModifiers()) || !(type instanceof EnumDeclaration || type instanceof TypeDeclaration) || LibraryCode.annotation(type, "lombok.extern.slf4j.Slf4j") != null || !name.equals("log") && isUsed("log")) return;
    int at = LibraryCode.start(r, type); int[] line = room(from, to);
    p.fix(fix, at, at, "@~lombok.extern.slf4j.Slf4j" + r.line(at)).fix(fix, line[0], line[1], ""); Set<String> names = new LinkedHashSet<>(List.of("Logger", "LoggerFactory"));
    r.unit.accept(new ASTVisitor() { @Override public boolean visit(ImportDeclaration i) { return false; } @Override public boolean visit(SimpleName s) { if (Common.isIn(s, n)) return true; names.remove(s.getIdentifier()); if (!name.equals("log") && s.resolveBinding() instanceof IVariableBinding b && b.getVariableDeclaration().isEqualTo(own)) p.fix(fix, s, "log"); return true; } });
    for (Object item : r.unit.imports()) if (item instanceof ImportDeclaration i && !i.isStatic() && !i.isOnDemand() && names.stream().anyMatch(one -> i.getName().getFullyQualifiedName().equals("org.slf4j." + one))) { int next = r.text.indexOf('\n', Code.end(i)); p.fix(fix, i.getStartPosition(), next < 0 ? Code.end(i) : next + 1, ""); }
  }
  /** What goes with a declaration that is taken out: the space before it, and its lines when nothing else stands in them. */
  private int[] room(int from, int to) {
    while (from > 0 && (r.text.charAt(from - 1) == ' ' || r.text.charAt(from - 1) == '\t')) from--; int end = r.text.indexOf('\n', to); return new int[] { from, end >= 0 && r.text.substring(to, end).isBlank() && (from == 0 || r.text.charAt(from - 1) == '\n') ? end + 1 : to };
  }

  // ---- modifiers that Lombok adds itself
  @Override public boolean visit(VariableDeclarationStatement n) { if (((VariableDeclaration) n.fragments().get(0)).getInitializer() != null) val(n.modifiers(), n.getType()); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { val(n.modifiers(), n.getType()); return true; }
  @Override public boolean visit(SingleVariableDeclaration n) { val(n.modifiers(), n.getType()); return true; }
  private void val(List<?> modifiers, Type type) {
    // With Lombok at work the type is already the one of the value.
    if (!r.on(VAL) || !(type instanceof SimpleType own) || !(own.getName() instanceof SimpleName name) || !name.getIdentifier().equals("val") || r.unit.imports().stream().noneMatch(i -> r.text((ASTNode) i).matches("import\\s+lombok\\.(val|\\*)\\s*;"))) return; for (Object item : modifiers) if (item instanceof Modifier m && m.isFinal()) without(r.add(VAL, m, "A 'val' is 'final' without this word"), m);
  }
  private void without(Report.Problem p, Modifier m) { int to = Code.end(m); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; p.fix("Remove '" + m.getKeyword() + "' modifier", m.getStartPosition(), to, ""); }
  @Override public boolean visit(TypeDeclaration n) {
    if (!r.on(VALUE) || n.isInterface() || of(n, "Value") == null) return true; for (Object item : n.modifiers()) if (item instanceof Modifier m && m.isFinal()) { Report.Problem p = r.add(VALUE, m, "'@Value' makes the class 'final' by itself"); if (of(n, TINY + "NonFinal") == null) without(p, m); }
    for (FieldDeclaration f : n.getFields()) if (!Modifier.isStatic(f.getModifiers()) && !r.isMade(f)) for (Object item : f.modifiers()) if (item instanceof Modifier m && (m.isFinal() || m.isPrivate())) { Report.Problem p = r.add(VALUE, m, "'@Value' makes the field '" + m.getKeyword() + "' by itself"); if (of(f, TINY + (m.isFinal() ? "NonFinal" : "PackagePrivate")) == null) without(p, m); }
    return true;
  }

  // ---- annotations
  @Override public boolean visit(MarkerAnnotation a) { annotation(a); return true; }
  @Override public boolean visit(NormalAnnotation a) { annotation(a); return true; }
  @Override public boolean visit(SingleMemberAnnotation a) { annotation(a); return true; }
  /** The constructor that Lombok makes gets the annotations of a field only when lombok.config lists them. */
  private void copied(Annotation a) {
    if (a.getParent().getParent() instanceof AbstractTypeDeclaration t && (a.getParent() instanceof FieldDeclaration || a.getParent() instanceof EnumConstantDeclaration) && a.resolveTypeBinding() != null && a.resolveTypeBinding().getQualifiedName().equals(QUALIFIER) && LibraryCode.annotation(t, "lombok.RequiredArgsConstructor", "lombok.AllArgsConstructor") != null
      && !LibraryConfig.has(r.path, "lombok.copyableAnnotations", QUALIFIER)) r.add(COPIED, a, "The constructor that Lombok makes doesn't get this annotation: lombok.config has to list it under 'lombok.copyableAnnotations'");
  }
  private void annotation(Annotation a) {
    if (r.on(COPIED)) copied(a);
    if (!r.on(OLD, WRONG) || a.resolveTypeBinding() == null || a.resolveTypeBinding().isRecovered() || !a.resolveTypeBinding().getQualifiedName().startsWith("lombok.") || r.isMade(a.getParent())) return; String name = a.resolveTypeBinding().getQualifiedName().substring(7);
    if (r.on(OLD) && isOn(a, TINY + "Builder", TINY + "Value", TINY + "Wither") && !(a instanceof SingleMemberAnnotation) && !(a instanceof NormalAnnotation n && !n.values().isEmpty())) {
      String now = name.endsWith("Wither") ? "With" : name.substring(13), old = "lombok." + name; Report.Problem p = r.add(OLD, a, "'" + old + "' is gone from Lombok: 'lombok." + now + "' took its place"); ImportDeclaration one = null; for (Object item : r.unit.imports()) if (((ImportDeclaration) item).getName().getFullyQualifiedName().equals(old)) one = (ImportDeclaration) item;
      int[] uses = { 0 }; r.unit.accept(new ASTVisitor() { @Override public boolean visit(MarkerAnnotation other) { return count(other); } @Override public boolean visit(NormalAnnotation other) { return count(other); } @Override public boolean visit(SingleMemberAnnotation other) { return count(other); } private boolean count(Annotation other) { if (isOn(other, name)) uses[0]++; return true; } });
      // The import can only change with the last use of the old one.
      if (one != null && uses[0] == 1) p.fix(ADD, one, "import lombok." + now + ";").fix(ADD, a, "@" + now); else if (now.equals("With") || a.getTypeName() instanceof QualifiedName) p.fix(ADD, a, "@~lombok." + now); else p.fix(ADD, a, "@lombok." + now);
    }
    if (!r.on(WRONG)) return; if (a.getParent() instanceof AbstractTypeDeclaration t) type(a, name, t); else if (a.getParent() instanceof FieldDeclaration f && f.getParent() instanceof AbstractTypeDeclaration t) field(a, name, f, t); else if (a.getParent() instanceof MethodDeclaration m && m.getParent() instanceof AbstractTypeDeclaration t) method(a, name, m, t); else if (name.equals("Cleanup") && a.getParent() instanceof VariableDeclarationStatement v) cleanup(a, v);
  }
  private Report.Problem wrong(Annotation a, String message) { return r.add(WRONG, a, message).more(); }
  private void removed(Report.Problem p, Annotation a) { int to = Code.end(a); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; p.fix(REMOVE, a.getStartPosition(), to, ""); }

  private void type(Annotation a, String name, AbstractTypeDeclaration t) {
    String own = "@" + name.substring(name.lastIndexOf('.') + 1); char kind = t instanceof AnnotationTypeDeclaration ? 'a' : t instanceof EnumDeclaration ? 'e' : t instanceof RecordDeclaration ? 'r' : ((TypeDeclaration) t).isInterface() ? 'i' : ' '; String not = KINDS.getOrDefault(name, "");
    if (not.indexOf(kind) >= 0) { Report.Problem p = wrong(a, "'" + own + "' makes nothing for " + switch (kind) { case 'a' -> "an annotation"; case 'e' -> "an enum"; case 'r' -> "a record"; default -> "an interface"; }); if (not.endsWith("-")) removed(p, a); return; }
    switch (name) {
      case "NoArgsConstructor" -> { if (fields(t, true).stream().anyMatch(v -> isFinal((FieldDeclaration) v.getParent(), t)) && !Common.isTrue(LibraryCode.told(a, "force"))) set(wrong(a, "A constructor without parameters leaves 'final' fields without a value"), a, "force", "true"); else made(a, t, List.of()); }
      case "RequiredArgsConstructor" -> made(a, t, fields(t, true)); case "AllArgsConstructor" -> made(a, t, fields(t, false));
      case "Getter" -> { if (Common.isTrue(LibraryCode.told(a, "lazy"))) wrong(a, "'lazy' works for a single field, not for a whole class"); }
      case "EqualsAndHashCode" -> {
        if (methods(t).stream().anyMatch(m -> m.getName().getIdentifier().equals("equals") && m.parameters().size() == 1 || m.getName().getIdentifier().equals("hashCode") && m.parameters().isEmpty())) { wrong(a, "Lombok makes neither 'equals()' nor 'hashCode()': one of them is already written here"); return; }
        if (Common.isTrue(LibraryCode.told(a, "callSuper")) && t.resolveBinding() != null && Code.is(t.resolveBinding().getSuperclass(), "java.lang.Object")) { Report.Problem p = wrong(a, "'equals()' of 'Object' knows only one and the same object: with 'callSuper' no two objects are equal"); set(p, a, "callSuper", "false"); without(p.other(), a, "callSuper"); return; } listed(a, t);
        if (LibraryCode.told(a, "callSuper") == null && isLeftOut(t)) { Report.Problem p = wrong(a, LEFT_OUT); set(p, a, "callSuper", "false"); set(p.other(), a, "callSuper", "true"); }
      }
      case "ToString" -> { if (methods(t).stream().anyMatch(m -> m.getName().getIdentifier().equals("toString") && takes(m, 0))) removed(wrong(a, "Lombok makes no 'toString()': it is already written here"), a); else listed(a, t); }
      case "Builder", "experimental.SuperBuilder" -> {
        for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && of(f, "Builder.Default") != null && !Modifier.isStatic(f.getModifiers()) && ((VariableDeclarationFragment) f.fragments().get(0)).getInitializer() == null) { wrong(a, "'@Builder.Default' takes the value written behind the field '" + ((VariableDeclarationFragment) f.fragments().get(0)).getName() + "', and there is none"); return; }
        for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && of(f, "Singular") != null && f.getType().resolveBinding() instanceof ITypeBinding type && !type.isRecovered() && !MANY.contains(type.getErasure().getQualifiedName()) && !type.getErasure().getQualifiedName().startsWith("com.google.common.collect.Immutable")) { wrong(a, "'@Singular' can't fill a field with the type '" + Types.name(type) + "' one by one"); return; }
        List<VariableDeclarationFragment> all = fields(t, false); if (name.equals("Builder") && !all.isEmpty() && of(t, "NoArgsConstructor") != null && of(t, "AllArgsConstructor") == null && constructor(t, all, false) == null) wrong(a, "The builder needs a constructor for all fields, which '@NoArgsConstructor' keeps Lombok from making");
      }
      case "With", TINY + "Wither" -> { if (!isNone(a)) with(a, t); }
      case "Data", "Value" -> {
        if (of(t, "EqualsAndHashCode") == null && methods(t).stream().noneMatch(m -> m.getName().getIdentifier().equals("equals") && m.parameters().size() == 1 || m.getName().getIdentifier().equals("hashCode") && m.parameters().isEmpty()) && isLeftOut(t)) wrong(a, LEFT_OUT).fix(ADD, a.getStartPosition(), a.getStartPosition(), "@~lombok.EqualsAndHashCode(callSuper = true)" + r.line(a.getStartPosition()));
        if (methods(t).stream().noneMatch(MethodDeclaration::isConstructor) && LibraryCode.annotation(t, "lombok.NoArgsConstructor", "lombok.AllArgsConstructor", "lombok.RequiredArgsConstructor", "lombok.Builder") == null) above(a, t);
      }
      case "experimental.UtilityClass" -> {
        ASTNode up = t.getParent(); if (up instanceof TypeDeclarationStatement) wrong(a, "'@UtilityClass' needs a class that can be 'static': one inside a method can't");
        else if (methods(t).stream().anyMatch(MethodDeclaration::isConstructor)) wrong(a, "A class with '@UtilityClass' has no objects, and so no constructor of its own"); else if (up instanceof TypeDeclaration in && !in.isInterface() && in.getParent() instanceof AbstractTypeDeclaration out && !Modifier.isStatic(in.getModifiers()) && !(out instanceof TypeDeclaration o && o.isInterface())) wrong(a, "'@UtilityClass' makes the class 'static', which can't be inside '" + in.getName() + "'");
      }
      case "experimental.StandardException" -> { if (t.resolveBinding() != null && !Code.isA(t.resolveBinding(), "java.lang.Throwable")) wrong(a, "'@StandardException' is for classes that can be thrown"); }
      default -> { if (name.startsWith("extern.")) { if (kind == 'i' || kind == 'a') wrong(a, "Lombok makes a logger only for a class or an enum"); else if (isDeclared(t, "log", false)) wrong(a, "Lombok makes no logger: this class has a field 'log'"); } }
    }
  }
  private boolean isDeclared(AbstractTypeDeclaration t, String name, boolean fixed) { for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && !r.isMade(f) && (!fixed || Modifier.isStatic(f.getModifiers()))) for (Object v : f.fragments()) if (((VariableDeclarationFragment) v).getName().getIdentifier().equals(name)) return true; return false; }
  /** The constructor somebody wrote for just the types of some fields, or for any that take their values. */
  private MethodDeclaration constructor(AbstractTypeDeclaration t, List<VariableDeclarationFragment> fields, boolean just) {
    for (MethodDeclaration m : methods(t)) if (m.isConstructor() && !m.isVarargs() && m.parameters().size() == fields.size()) { boolean same = true; for (int i = 0; i < fields.size(); i++) { ITypeBinding one = Code.declaredType(fields.get(i)), other = Code.declaredType(m.parameters().get(i)); same &= one != null && other != null && (just ? one.isEqualTo(other) : one.isAssignmentCompatible(other)); } if (same) return m; } return null;
  }
  private static final String LEFT_OUT = "The 'equals()' and 'hashCode()' that Lombok makes leave out the class above: 'callSuper' says whether that is meant";
  /** Whether nobody says what becomes of the fields of the class above. */
  private boolean isLeftOut(AbstractTypeDeclaration t) { ITypeBinding up = t.resolveBinding() == null ? null : t.resolveBinding().getSuperclass(); String told = LibraryConfig.told(r.path, "lombok.equalsAndHashCode.callSuper"); return up != null && !up.isRecovered() && !Code.is(up, "java.lang.Object") && (told.isEmpty() || told.equalsIgnoreCase("warn")); }
  private void made(Annotation a, AbstractTypeDeclaration t, List<VariableDeclarationFragment> fields) {
    MethodDeclaration own = t.bodyDeclarations().isEmpty() ? null : constructor(t, fields, true); if (own == null) { above(a, t); return; }
    String made = t.getName() + "(" + String.join(", ", fields.stream().map(v -> Types.name(Code.declaredType(v))).toList()) + ")"; Report.Problem p = wrong(a, "Lombok makes no constructor '" + made + "': it is already written here");
    // Only one that does what Lombok's would do can go.
    if (own.getBody() != null && ((List<?>) own.getBody().statements()).stream().allMatch(s -> s instanceof SuperConstructorInvocation up && up.arguments().isEmpty() || Code.expression((Statement) s) instanceof Assignment set && set.getRightHandSide() instanceof SimpleName)) {
      int[] gone = room(r.unit.getExtendedStartPosition(own), LibraryCode.end(r, own)); int next = r.text.indexOf('\n', gone[1]); if (r.text.charAt(gone[1] - 1) == '\n' && next >= 0 && r.text.substring(gone[1], next).isBlank()) gone[1] = next + 1; p.fix("Safe delete '" + made + "'", gone[0], gone[1], ""); p = p.other();
    }
    removed(p, a);
  }
  /** The constructors that Lombok makes call one without parameters above. */
  private void above(Annotation a, AbstractTypeDeclaration t) {
    if (!(t instanceof TypeDeclaration) || t.resolveBinding() == null || !(t.resolveBinding().getSuperclass() instanceof ITypeBinding up) || up.isRecovered() || Arrays.stream(up.getAnnotations()).anyMatch(one -> one.getAnnotationType() != null && Set.of("lombok.NoArgsConstructor", "lombok.RequiredArgsConstructor").contains(one.getAnnotationType().getQualifiedName()))) return;
    List<IMethodBinding> all = Arrays.stream(up.getDeclaredMethods()).filter(IMethodBinding::isConstructor).toList(); if (!all.isEmpty() && all.stream().noneMatch(m -> m.getParameterTypes().length == (m.isVarargs() ? 1 : 0))) wrong(a, "The constructor that Lombok makes needs one without parameters in '" + up.getErasure().getName() + "'");
  }

  // ---- what an annotation says
  private void set(Report.Problem p, Annotation a, String name, String value) {
    String fix = "Set annotation parameter " + name + " = \"" + value + "\"", own = "@" + r.text(a.getTypeName()); Expression told = LibraryCode.told(a, name); if (told != null) p.fix(fix, told, value); else if (a instanceof NormalAnnotation n && !n.values().isEmpty()) p.fix(fix, Code.end((ASTNode) n.values().get(n.values().size() - 1)), Code.end((ASTNode) n.values().get(n.values().size() - 1)), ", " + name + " = " + value); else p.fix(fix, a, own + "(" + name + " = " + value + ")");
  }
  private void without(Report.Problem p, Annotation a, String name) {
    List<?> all = ((NormalAnnotation) a).values(); int at = 0; while (!((MemberValuePair) all.get(at)).getName().getIdentifier().equals(name)) at++; ASTNode pair = (ASTNode) all.get(at);
    p.fix("Remove annotation parameter '" + name + "'", at > 0 ? Code.end((ASTNode) all.get(at - 1)) : pair.getStartPosition(), at == 0 && all.size() > 1 ? ((ASTNode) all.get(1)).getStartPosition() : Code.end(pair), "");
  }
  /** Fields that "of" and "exclude" name. */
  private void listed(Annotation a, AbstractTypeDeclaration t) {
    if (!LibraryCode.each(LibraryCode.told(a, "of")).isEmpty() && !LibraryCode.each(LibraryCode.told(a, "exclude")).isEmpty()) { without(wrong(a, "'exclude' has no effect next to 'of'"), a, "exclude"); return; }
    for (String part : new String[] { "of", "exclude" }) {
      List<Expression> named = LibraryCode.each(LibraryCode.told(a, part)), kept = named.stream().filter(e -> Code.string(e) == null || Code.string(e).isBlank() || isDeclared(t, Code.string(e), false) && !(part.equals("exclude") && (isDeclared(t, Code.string(e), true) || Code.string(e).startsWith("$")))).toList(); if (kept.size() == named.size()) continue;
      String gone = Code.string(named.stream().filter(e -> !kept.contains(e)).findFirst().orElseThrow()); Report.Problem p = wrong(a, isDeclared(t, gone, false) ? "The field '" + gone + "' is left out anyway" : "This class has no field '" + gone + "'"); if (kept.isEmpty()) without(p, a, part); else set(p, a, part, "{" + String.join(", ", kept.stream().map(r::text).toList()) + "}"); return;
    }
  }

  // ---- fields
  private void field(Annotation a, String name, FieldDeclaration f, AbstractTypeDeclaration t) {
    VariableDeclarationFragment v = (VariableDeclarationFragment) f.fragments().get(0); String own = v.getName().getIdentifier(); boolean fixed = Modifier.isFinal(f.getModifiers()), shared = Modifier.isStatic(f.getModifiers());
    switch (name) {
      case "Getter", "Setter" -> {
        boolean get = name.equals("Getter"); if (get && Common.isTrue(LibraryCode.told(a, "lazy"))) {
          if (isNone(a)) { wrong(a, "'lazy' needs a getter, which 'AccessLevel.NONE' switches off"); return; }
          if (!fixed || !Modifier.isPrivate(f.getModifiers())) { Report.Problem p = wrong(a, "'lazy' works only for a field that is 'private' and 'final'"); if (!Modifier.isPrivate(f.getModifiers())) { access(p, f); if (!fixed) p = p.other(); } if (!fixed) p.fix("Make final", f.getType().getStartPosition(), f.getType().getStartPosition(), "final "); return; }
          if (v.getInitializer() == null) { wrong(a, "'lazy' puts off the value written behind the field, and there is none"); return; }
        }
        if (isNone(a)) return; if (!get && fixed) { bare(wrong(a, "A 'final' field gets no setter"), f, "final"); return; } own = bare(own, f, t); if (own == null) { wrong(a, "Lombok makes no " + name.toLowerCase(java.util.Locale.ROOT) + ": the name of the field begins with no prefix of '@Accessors'"); return; }
        List<String> names = names(own, get, Common.isTrue(form(f, t, "fluent")), Code.isPrimitive(f.getType().resolveBinding(), "boolean")); for (MethodDeclaration m : methods(t)) if (takes(m, get ? 0 : 1) && names.contains(m.getName().getIdentifier())) { wrong(a, "Lombok makes no '" + names.get(0) + "()': this class has '" + m.getName() + "()'"); return; }
      }
      case "With", TINY + "Wither" -> {
        if (isNone(a)) return; if (shared) bare(wrong(a, "Lombok makes no 'with' method for a 'static' field"), f, "static"); else if (fixed && v.getInitializer() != null) bare(wrong(a, "The value of this field can't be another one: it is 'final' and has its value"), f, "final"); else if (own.startsWith("$")) wrong(a, "Lombok passes over fields that begin with '$'");
        else {
          if (bare(own, f, t) instanceof String plain) own = plain; List<String> names = new ArrayList<>(List.of("with" + upper(own))); if (Code.isPrimitive(f.getType().resolveBinding(), "boolean") && isAsked(own)) names.add("with" + own.substring(2));
          for (MethodDeclaration m : methods(t)) if (takes(m, 1) && names.stream().anyMatch(m.getName().getIdentifier()::equalsIgnoreCase)) { wrong(a, "Lombok makes no '" + names.get(0) + "()': this class has '" + m.getName() + "()'"); return; } if (!Modifier.isAbstract(t.getModifiers())) with(a, t);
        }
      }
      case "Builder.Default" -> {
        if (of(t, "Builder") != null || of(t, TINY + "SuperBuilder") != null) return; int at = LibraryCode.start(r, t); wrong(a, "'@Builder.Default' has a meaning only in a class with '@Builder'").fix(ADD, at, at, "@~lombok.Builder" + r.line(at)).other().fix(ADD, at, at, "@~lombok.experimental.SuperBuilder" + r.line(at));
      }
      case "experimental.Delegate" -> { if (shared) wrong(a, "Lombok delegates only to a field of an object, not to a 'static' one"); else delegate(a, f.getType()); }
      default -> { }
    }
  }
  private void delegate(Annotation a, Type type) { ITypeBinding to = type.resolveBinding(); if (to != null && (to.isPrimitive() || to.isArray() || to.isTypeVariable())) wrong(a, "Lombok delegates only to a class or an interface, not to '" + Types.name(to) + "'"); }
  private static boolean isNone(Annotation a) { return LibraryCode.told(a, "value") instanceof Name n && n.getFullyQualifiedName().endsWith("NONE"); }
  private static String upper(String name) { return Character.toUpperCase(name.charAt(0)) + name.substring(1); }
  private static boolean isAsked(String field) { return field.length() > 2 && field.startsWith("is") && Character.isUpperCase(field.charAt(2)); }
  /** Whether a method can be called with so many arguments. */
  private static boolean takes(MethodDeclaration m, int count) { int all = m.parameters().size(); return m.isVarargs() ? all - 1 <= count : all == count; }
  /** What '@Accessors' says for a field: on itself, on its class or on one around it. */
  private static Expression form(FieldDeclaration f, AbstractTypeDeclaration t, String part) {
    Annotation own = of(f, TINY + "Accessors"); if (own != null && LibraryCode.told(own, part) != null) return LibraryCode.told(own, part);
    for (ASTNode up = t; up != null; up = up.getParent()) if (up instanceof AbstractTypeDeclaration one && of(one, TINY + "Accessors") instanceof Annotation a && LibraryCode.told(a, part) != null) return LibraryCode.told(a, part); return null;
  }
  /** The name of a field without its prefix, null when it has none of those that '@Accessors' names. */
  private static String bare(String field, FieldDeclaration f, AbstractTypeDeclaration t) {
    List<Expression> all = LibraryCode.each(form(f, t, "prefix")); if (all.isEmpty()) return field;
    for (Expression one : all) { String before = Code.string(one); if (before == null || before.isEmpty()) return field; int at = before.length(); if (field.length() > at && field.startsWith(before) && !(Character.isLetter(before.charAt(at - 1)) && Character.isLowerCase(field.charAt(at)))) return Character.toLowerCase(field.charAt(at)) + field.substring(at + 1); } return null;
  }
  /** The names a getter or setter may have, the one Lombok gives first. */
  private static List<String> names(String field, boolean get, boolean fluent, boolean truth) {
    boolean is = truth && isAsked(field); if (fluent) return is ? List.of(field, Character.toLowerCase(field.charAt(2)) + field.substring(3)) : List.of(field); String own = is ? field.substring(2) : upper(field), all = upper(field);
    return get ? truth ? List.of("is" + own, "get" + own, "is" + all, "get" + all) : List.of("get" + own) : List.of("set" + own, "set" + all);
  }
  private void bare(Report.Problem p, FieldDeclaration f, String word) { for (Object item : f.modifiers()) if (item instanceof Modifier m && m.getKeyword().toString().equals(word)) { int to = Code.end(m); while (Character.isWhitespace(r.text.charAt(to))) to++; p.fix("Make not " + word, m.getStartPosition(), to, ""); } }
  private void access(Report.Problem p, FieldDeclaration f) {
    for (Object item : f.modifiers()) if (item instanceof Modifier m && (m.isPublic() || m.isProtected())) { p.fix("Make private", m, "private"); return; } int at = f.getType().getStartPosition(); for (Object item : f.modifiers()) if (item instanceof Modifier m) { at = m.getStartPosition(); break; } p.fix("Make private", at, at, "private ");
  }
  private void with(Annotation a, AbstractTypeDeclaration t) {
    List<VariableDeclarationFragment> all = fields(t, false); int count = all.size(); if (count == 0 || t instanceof RecordDeclaration || of(t, "AllArgsConstructor") != null || of(t, "Value") != null || of(t, "Builder") != null || (of(t, "RequiredArgsConstructor") != null || of(t, "Data") != null) && fields(t, true).size() == count) return;
    if (methods(t).stream().noneMatch(m -> m.isConstructor() && m.parameters().size() == count)) wrong(a, "A 'with' method calls a constructor for all fields (" + count + "), and there is none");
  }

  // ---- methods and variables
  private void method(Annotation a, String name, MethodDeclaration m, AbstractTypeDeclaration t) {
    boolean face = t instanceof AnnotationTypeDeclaration || t instanceof RecordDeclaration || t instanceof TypeDeclaration in && in.isInterface(), shared = Modifier.isStatic(m.getModifiers());
    if (name.equals("SneakyThrows") && m.isConstructor() && m.getBody() != null && m.getBody().statements().size() == 1 && (m.getBody().statements().get(0) instanceof ConstructorInvocation || m.getBody().statements().get(0) instanceof SuperConstructorInvocation)) removed(wrong(a, "'@SneakyThrows' doesn't cover the call of another constructor, and there is nothing else here"), a);
    else if (name.equals("experimental.Delegate")) { if (shared) wrong(a, "Lombok delegates only to a method of an object, not to a 'static' one"); else if (!m.parameters().isEmpty()) wrong(a, "Lombok delegates only to a method without parameters"); else if (m.getReturnType2() != null) delegate(a, m.getReturnType2()); }
    else if (name.equals("Synchronized")) {
      if (face) { wrong(a, "'@Synchronized' works only for methods of a class or an enum"); return; } if (m.getBody() == null) { wrong(a, "'@Synchronized' needs a method with a body"); return; } String lock = Code.string(LibraryCode.told(a, "value")); if (lock == null || lock.isEmpty()) return;
      if (!isDeclared(t, lock, false)) { Report.Problem p = wrong(a, "This class has no field '" + lock + "'"); int at = r.unit.getExtendedStartPosition(m); if (javax.lang.model.SourceVersion.isName(lock) && !lock.contains(".")) p.fix("Create new field '" + lock + "'", at, at, "private " + (shared ? "static " : "") + "final Object " + lock + " = new Object();" + r.line(at)); }
      else if (shared && !isDeclared(t, lock, true)) { Report.Problem p = wrong(a, "A 'static' method needs a 'static' field to lock"); for (Object item : t.bodyDeclarations()) if (item instanceof FieldDeclaration f && f.fragments().size() == 1 && ((VariableDeclarationFragment) f.fragments().get(0)).getName().getIdentifier().equals(lock)) { int at = f.getType().getStartPosition(); for (Object word : f.modifiers()) if (word instanceof Modifier one && one.isFinal()) at = one.getStartPosition(); p.fix("Make static", at, at, "static "); } }
    }
  }
  private void cleanup(Annotation a, VariableDeclarationStatement v) {
    if (((VariableDeclarationFragment) v.fragments().get(0)).getInitializer() == null) { wrong(a, "'@Cleanup' needs a variable that gets its value at once"); return; } String name = LibraryCode.told(a, "value") instanceof Expression e ? Code.string(e) : "close"; ITypeBinding type = v.getType().resolveBinding(); if (name == null || type == null || type.isRecovered()) return;
    if (!has(type, name)) wrong(a, "'" + Types.name(type) + "' has no method '" + name + "()' that could be called at the end");
  }
  private static boolean has(ITypeBinding t, String name) { for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals(name) && m.getParameterTypes().length == 0) return true; for (ITypeBinding one : t.getInterfaces()) if (has(one, name)) return true; return t.getSuperclass() != null && has(t.getSuperclass(), name); }
}
