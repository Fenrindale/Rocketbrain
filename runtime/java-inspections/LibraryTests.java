import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about the annotations of tests: JUnit and TestNG. */
final class LibraryTests extends ASTVisitor {
  private static final String META = "MetaAnnotationWithoutRuntimeRetention", RETURNS = "DataProviderReturnType", TWICE = "DuplicatedDataProviderNames", NOWHERE = "MalformedDataProvider", DEPENDS = "dependsOnMethodTestNG", GROUPS = "groupsTestNG";
  private static final String JUPITER = "org.junit.jupiter.", NG = "org.testng.annotations.", TEST = NG + "Test", PROVIDER = NG + "DataProvider";
  private static final Set<String> SETTING = Set.of("BeforeMethod", "AfterMethod", "BeforeClass", "AfterClass", "BeforeTest", "AfterTest", "BeforeSuite", "AfterSuite", "BeforeGroups", "AfterGroups");
  private static final Set<String> OF_TESTS = Set.of(JUPITER + "api.Test", JUPITER + "api.RepeatedTest", JUPITER + "api.Nested", JUPITER + "params.ParameterizedTest");
  private final Report r;
  LibraryTests(Report report) { r = report; }

  // ---- an annotation of tests that is gone when they run
  @Override public boolean visit(AnnotationTypeDeclaration n) {
    if (!r.on(META) || n.resolveBinding() == null || !isForTests(n.resolveBinding(), new HashSet<>())) return true;
    Annotation kept = LibraryCode.annotation(n, "java.lang.annotation.Retention"); if (kept != null && Code.variable(LibraryCode.told(kept, "value")) instanceof IVariableBinding v && v.getName().equals("RUNTIME")) return true;
    Report.Problem p = r.add(META, n.getName(), "JUnit doesn't see '@" + n.getName().getIdentifier() + "' in a running test: it is kept only with '@Retention(RetentionPolicy.RUNTIME)'"); int at = ((ASTNode) n.modifiers().get(0)).getStartPosition();
    if (kept == null) p.fix("Add annotation", at, at, "@~java.lang.annotation.Retention(~java.lang.annotation.RetentionPolicy.RUNTIME)" + r.line(at)); return true;
  }

  /** Whether an annotation carries one of JUnit that needs the running program, on itself or on an annotation it carries. */
  private static boolean isForTests(ITypeBinding type, Set<String> seen) {
    for (IAnnotationBinding a : type.getAnnotations()) if (a.getAnnotationType() != null && seen.add(a.getAnnotationType().getQualifiedName()) && (OF_TESTS.contains(a.getAnnotationType().getQualifiedName()) || isForTests(a.getAnnotationType(), seen))) return true; return false;
  }

  // ---- TestNG
  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on(RETURNS) || n.getReturnType2() == null || LibraryCode.annotation(n, PROVIDER) == null || n.resolveBinding() == null) return true; ITypeBinding type = n.resolveBinding().getReturnType(); if (type.isRecovered() || isRows(type)) return true;
    r.add(RETURNS, n.getReturnType2(), "TestNG gets no arguments out of '" + Types.name(type) + "': a data provider gives 'Object[][]' or 'Iterator<Object[]>'"); return true;
  }
  private static boolean isRows(ITypeBinding t) {
    if (t.isArray()) return t.getDimensions() > 1 && !t.getElementType().isPrimitive(); if (!Code.is(t, "java.util.Iterator") || t.getTypeArguments().length != 1) return false;
    ITypeBinding row = t.getTypeArguments()[0]; return row.isArray() && !row.getElementType().isPrimitive();
  }
  @Override public boolean visit(TypeDeclaration n) { ofClass(n.resolveBinding(), n.getName(), n.bodyDeclarations()); return true; }
  @Override public boolean visit(EnumDeclaration n) { ofClass(n.resolveBinding(), n.getName(), n.bodyDeclarations()); return true; }
  @Override public boolean visit(RecordDeclaration n) { ofClass(n.resolveBinding(), n.getName(), n.bodyDeclarations()); return true; }
  @Override public boolean visit(AnonymousClassDeclaration n) { ofClass(n.resolveBinding(), null, n.bodyDeclarations()); return true; }
  private void ofClass(ITypeBinding type, SimpleName title, List<?> members) {
    if (type == null) return; if (r.on(NOWHERE) && title != null && !isOpen(type)) inherited(type, title);
    if (!r.on(TWICE) || members.stream().noneMatch(d -> d instanceof MethodDeclaration m && LibraryCode.annotation(m, PROVIDER) != null)) return; Map<String, List<IMethodBinding>> named = new HashMap<>();
    for (IMethodBinding m : methods(type, true)) if (Code.hasAnnotation(m, PROVIDER) && (m.getDeclaringClass() == type || !Modifier.isPrivate(m.getModifiers()))) named.computeIfAbsent(name(m), key -> new ArrayList<>()).add(m);
    for (Object item : members) {
      if (!(item instanceof MethodDeclaration m)) continue; Annotation a = LibraryCode.annotation(m, PROVIDER); if (a == null || m.resolveBinding() == null) continue; String name = name(m.resolveBinding()); if (named.getOrDefault(name, List.of()).size() < 2) continue; Expression told = LibraryCode.told(a, "name");
      r.add(TWICE, told != null ? told : m.getName(), "Another data provider of this class has the name '" + name + "' too");
    }
  }
  /** Whether only a class below this one is run, which may add what is missing here. */
  private static boolean isOpen(ITypeBinding type) { return type.isInterface() || Modifier.isAbstract(type.getModifiers()); }
  /** The methods of a class, with those it gets from the classes above it and, when asked, from its interfaces. */
  private static List<IMethodBinding> methods(ITypeBinding type, boolean faces) {
    List<IMethodBinding> all = new ArrayList<>(); for (ITypeBinding t : above(type, faces)) for (IMethodBinding m : t.getDeclaredMethods()) if (!m.isConstructor() && (t == type || !(t.isInterface() && Modifier.isStatic(m.getModifiers())) && all.stream().noneMatch(low -> low.getName().equals(m.getName()) && low.overrides(m)))) all.add(m); return all;
  }
  /** A class with those above it, the lowest first, and the interfaces of all of them behind. */
  private static List<ITypeBinding> above(ITypeBinding type, boolean faces) {
    List<ITypeBinding> all = new ArrayList<>(); for (ITypeBinding t = type; t != null && !Code.is(t, "java.lang.Object"); t = t.getSuperclass()) all.add(t);
    if (faces) for (int i = 0; i < all.size(); i++) for (ITypeBinding face : all.get(i).getInterfaces()) if (all.stream().noneMatch(face::isEqualTo)) all.add(face); return all;
  }
  private static Object told(IMethodBinding m, String annotation, String name) { for (IAnnotationBinding a : m.getAnnotations()) if (a.getAnnotationType() != null && a.getAnnotationType().getQualifiedName().equals(annotation)) for (IMemberValuePairBinding pair : a.getDeclaredMemberValuePairs()) if (pair.getName().equals(name)) return pair.getValue(); return null; }
  private static String name(IMethodBinding provider) { return told(provider, PROVIDER, "name") instanceof String s ? s : provider.getName(); }

  @Override public boolean visit(NormalAnnotation n) {
    if (!r.on(NOWHERE, DEPENDS, GROUPS) || n.resolveTypeBinding() == null || !n.resolveTypeBinding().getQualifiedName().startsWith(NG)) return true; String kind = n.resolveTypeBinding().getName(); if (!kind.equals("Test") && !SETTING.contains(kind)) return true; boolean off = LibraryCode.told(n, "enabled") instanceof BooleanLiteral b && !b.booleanValue();
    AbstractTypeDeclaration around = n.getParent() instanceof AbstractTypeDeclaration t ? t : Code.around(n, AbstractTypeDeclaration.class); ITypeBinding type = around == null ? null : around.resolveBinding(); if (type == null) return true;
    if (kind.equals("Test") && !off && r.on(NOWHERE) && LibraryCode.told(n, "dataProvider") instanceof Expression name && (name instanceof StringLiteral || name instanceof TextBlock) && Code.string(name) != null) provided(n, name, around, type);
    if (!off && r.on(DEPENDS)) { Expression value = LibraryCode.told(n, "dependsOnMethods"); if (value != null) depends(n, kind, value, type); }
    if (r.on(GROUPS)) {
      Set<String> known = new HashSet<>(List.of(r.value("groupsTestNG.groups", "").strip().split("[,\\s]+"))), missing = new LinkedHashSet<>(); known.remove("");
      for (String part : new String[] { "groups", "dependsOnGroups" }) for (String name : texts(LibraryCode.told(n, part))) if (name.matches("[\\w-]*") && !known.contains(name)) missing.add("'" + name + "'");
      if (!missing.isEmpty()) r.add(GROUPS, n, "Not among the defined groups of this inspection: " + String.join(", ", missing));
    }
    return true;
  }
  private static String raw(StringLiteral s) { String text = s.getEscapedValue(); return text.substring(1, text.length() - 1); }
  /** The texts an annotation gives: one of any form, or those that stand in its list. */
  private static List<String> texts(Expression value) {
    List<String> all = new ArrayList<>(); if (value instanceof ArrayInitializer many) { for (Object item : many.expressions()) if (item instanceof StringLiteral s) all.add(raw(s)); } else if (value instanceof StringLiteral s) all.add(raw(s)); else if (Code.string(value) instanceof String s) all.add(s); return all;
  }

  private void provided(NormalAnnotation n, Expression value, AbstractTypeDeclaration around, ITypeBinding type) {
    Expression away = LibraryCode.told(n, "dataProviderClass"); if (away == null && n.getParent() instanceof MethodDeclaration) { Annotation above = LibraryCode.annotation(around, TEST); if (above != null) away = LibraryCode.told(above, "dataProviderClass"); }
    ITypeBinding from = away instanceof TypeLiteral t ? t.getType().resolveBinding() : away == null ? type : null; if (from == null || from.isRecovered()) return;
    String name = Code.string(value); List<IMethodBinding> found = providers(from, name);
    if (found.size() == 1) { if (away != null && !from.isEqualTo(type) && !Modifier.isStatic(found.get(0).getModifiers())) r.add(NOWHERE, value, "The data provider '" + name + "' of another class has to be 'static'"); return; }
    if (!found.isEmpty()) { r.add(NOWHERE, value, "Several data providers have the name '" + name + "'"); return; }
    if (isOpen(from) && n.getParent() instanceof MethodDeclaration) return; Report.Problem p = r.add(NOWHERE, value, "'" + from.getErasure().getName() + "' has no data provider with the name '" + name + "'"); if (!(r.unit.findDeclaringNode(from) instanceof AbstractTypeDeclaration owner) || !javax.lang.model.SourceVersion.isName(name) || name.contains(".")) return;
    BodyDeclaration before = null; for (Object item : owner.bodyDeclarations()) if (!(item instanceof FieldDeclaration)) { before = (BodyDeclaration) item; break; } if (before == null) return;
    int at = r.unit.getExtendedStartPosition(before); String line = r.line(at), step = "    "; p.fix("Create method 'Object[][] " + name + "()'", at, at, "@~" + PROVIDER + line + "public static Object[][] " + name + "() {" + line + step + "return new Object[][]{};" + line + "}" + line.substring(0, line.indexOf('\n') + 1) + line);
  }
  private static List<IMethodBinding> providers(ITypeBinding type, String name) { return methods(type, false).stream().filter(m -> Code.hasAnnotation(m, PROVIDER) && (name(m).equals(name) || m.getName().equals(name))).toList(); }
  /** The tests a class gets from above look for their data provider in the class that is run. */
  private void inherited(ITypeBinding type, SimpleName title) {
    List<ITypeBinding> above = above(type, true); if (above.size() < 2) return; Set<String> gone = new LinkedHashSet<>();
    for (IMethodBinding m : methods(type, true)) if (m.getDeclaringClass() != type && told(m, TEST, "dataProvider") instanceof String name && !name.isEmpty() && told(m, TEST, "dataProviderClass") == null && !Boolean.FALSE.equals(told(m, TEST, "enabled")) && providers(type, name).isEmpty()) gone.add("'" + name + "' for '" + m.getName() + "()'");
    if (!gone.isEmpty()) r.add(NOWHERE, title, "'" + title.getIdentifier() + "' has no data provider for a test it inherits: " + String.join(", ", gone));
  }

  private void depends(NormalAnnotation n, String kind, Expression value, ITypeBinding type) {
    List<IMethodBinding> all = above(type, true).stream().flatMap(t -> java.util.Arrays.stream(t.getDeclaredMethods())).toList(); Set<String> seen = new HashSet<>(); boolean test = kind.equals("Test");
    if (value instanceof ArrayInitializer many) for (Object item : many.expressions()) if (item instanceof StringLiteral s && !seen.add(s.getLiteralValue())) r.add(DEPENDS, s, "The method '" + s.getLiteralValue() + "' is named twice");
    for (Expression one : LibraryCode.each(value)) if (one instanceof StringLiteral s && raw(s).matches("\\w+\\(\\)")) { r.add(DEPENDS, value, "The name of a method stands here without '()'"); return; }
    // One place has one message: it tells all the names that no method has.
    Set<String> gone = new LinkedHashSet<>(), other = new LinkedHashSet<>();
    for (String name : texts(value)) {
      // Patterns and names with a class aren't looked up.
      if (!name.chars().allMatch(Character::isJavaIdentifierPart)) continue; List<IMethodBinding> named = all.stream().filter(m -> m.getName().equals(name)).toList();
      if (named.isEmpty()) gone.add("'" + name + "'"); else if (named.stream().noneMatch(m -> test ? isTest(m) : kinds(n).stream().anyMatch(one -> Code.hasAnnotation(m, NG + one)))) other.add("'" + name + "'");
    }
    if (!gone.isEmpty()) r.add(DEPENDS, value, "Not a method of this class: " + String.join(", ", gone)); else if (!other.isEmpty()) r.add(DEPENDS, value, (test ? "Not a test: " : "Not a method with '@" + kind + "': ") + String.join(", ", other));
  }
  /** The annotations for the time before or after the tests that a method has. */
  private static List<String> kinds(NormalAnnotation n) {
    List<String> all = new ArrayList<>(); if (n.getParent() instanceof BodyDeclaration d) for (Object item : d.modifiers()) if (item instanceof Annotation a && a.resolveTypeBinding() != null && SETTING.contains(a.resolveTypeBinding().getName())) all.add(a.resolveTypeBinding().getName()); return all;
  }
  private static boolean isTest(IMethodBinding m) {
    if (Code.hasAnnotation(m, TEST)) return !Boolean.FALSE.equals(told(m, TEST, "enabled")); for (String name : SETTING) if (Code.hasAnnotation(m, NG + name)) return false; if (!Modifier.isPublic(m.getModifiers()) || Code.hasAnnotation(m, PROVIDER) || Code.hasAnnotation(m, NG + "Factory")) return false;
    for (ITypeBinding t = m.getDeclaringClass(); t != null; t = t.getSuperclass()) if (Code.hasAnnotation(t, TEST)) return true; return false;
  }
}
