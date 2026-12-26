import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.PatternSyntaxException;
import org.eclipse.jdt.core.dom.*;

/** The names of classes that hold tests. */
final class ClassNaming extends ASTVisitor {
  private static final String ID = "NewClassNamingConvention", NG = "org.testng.annotations.", MARK = "org.junit.platform.commons.annotation.Testable"; private final Report r;
  ClassNaming(Report report) { r = report; }

  @Override public boolean visit(TypeDeclaration n) { look(n); return true; }
  @Override public boolean visit(RecordDeclaration n) { look(n); return true; }
  @Override public boolean visit(EnumDeclaration n) { look(n); return true; }
  private void look(AbstractTypeDeclaration n) {
    if (!r.on(ID) || r.on("NewClassNamingConvention.!JUnitTestClassNamingConvention") || !(n.resolveBinding() instanceof ITypeBinding t) || !isTest(t)) return; String name = n.getName().getIdentifier(), pattern = r.value("NewClassNamingConvention.JUnitTestClassNamingConvention.m_regex", "[A-Z][A-Za-z\\d]*Test(s|Case)?|Test[A-Z][A-Za-z\\d]*|IT(.*)|(.*)IT(Case)?"); int least = r.number("NewClassNamingConvention.JUnitTestClassNamingConvention.m_minLength", 5), most = r.number("NewClassNamingConvention.JUnitTestClassNamingConvention.m_maxLength", 255);
    boolean fits; try { fits = name.matches(pattern); } catch (PatternSyntaxException e) { return; } String told = name.length() < least ? "has only " + name.length() + " letters, " + least + " are wanted" : name.length() > most ? "has " + name.length() + " letters, " + most + " are allowed" : fits ? null : "doesn't look like '" + pattern + "'";
    if (told != null) r.add(ID, n.getName(), "The name of the test class '" + name + "' " + told);
  }
  /** JUnit and TestNG each have their own view of what can be run; what a class has from above counts too. */
  private static boolean isTest(ITypeBinding t) {
    if (t.isInterface() || t.isAnnotation() || Modifier.isAbstract(t.getModifiers()) || Modifier.isPrivate(t.getModifiers()) || t.isMember() && !Modifier.isStatic(t.getModifiers())) return false; boolean isPublic = Modifier.isPublic(t.getModifiers()), isMade = true, isAny = false;
    for (IMethodBinding m : t.getDeclaredMethods()) if (m.isConstructor() && !m.isDefaultConstructor()) { isMade = isAny ? isMade || Modifier.isPublic(m.getModifiers()) : Modifier.isPublic(m.getModifiers()); isAny = true; }
    if (isPublic && isMade && Code.isA(t, "junit.framework.TestCase")) return true; if (has(t, "org.junit.jupiter.api.extension.ExtendWith", 0)) return true;
    Set<ITypeBinding> all = new LinkedHashSet<>(); above(t, all); boolean isRun = isPublic && (isRun(t) || !Code.hasAnnotation(t, NG + "Test"));
    for (ITypeBinding up : all) {
      if (isRun && isRun(up) || has(up, MARK, 0)) return true;
      for (IMethodBinding m : up.getDeclaredMethods()) { int own = m.getModifiers(); if (isRun && (isRun(m) || Code.hasAnnotation(m, NG + "Factory")) || isPublic && isMade && Code.hasAnnotation(m, "org.junit.Test") || !Modifier.isPrivate(own) && !Modifier.isStatic(own) && !Modifier.isAbstract(own) && has(m, MARK, 0)) return true; }
      for (ITypeBinding in : up.getDeclaredTypes()) if (in.isClass() && !up.isInterface() && !Modifier.isStatic(in.getModifiers()) && !Modifier.isPrivate(in.getModifiers()) && has(in, "org.junit.jupiter.api.Nested", 0)) return true;
    }
    return false;
  }
  /** Marked for TestNG, and not switched off. */
  private static boolean isRun(IBinding b) { for (IAnnotationBinding a : b.getAnnotations()) if (Code.is(a.getAnnotationType(), NG + "Test")) { for (IMemberValuePairBinding p : a.getDeclaredMemberValuePairs()) if (p.getName().equals("enabled") && Boolean.FALSE.equals(p.getValue())) return false; return true; } return false; }
  private static void above(ITypeBinding t, Set<ITypeBinding> all) { if (t == null || !all.add(t)) return; above(t.getSuperclass(), all); for (ITypeBinding i : t.getInterfaces()) above(i, all); }
  /** An annotation stands there itself, or on another annotation that does. */
  private static boolean has(IBinding b, String name, int depth) { for (IAnnotationBinding a : b.getAnnotations()) { ITypeBinding kind = a.getAnnotationType(); if (kind != null && (Code.is(kind, name) || depth < 5 && !kind.getQualifiedName().startsWith("java.") && has(kind, name, depth + 1))) return true; } return false; }
}
