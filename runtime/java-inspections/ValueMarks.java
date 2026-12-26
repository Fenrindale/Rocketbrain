import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Annotations that say whether something can be null. */
final class ValueMarks {
  private ValueMarks() {}
  static String name(Annotation a) { return a.getTypeName() instanceof QualifiedName q ? q.getName().getIdentifier() : ((SimpleName) a.getTypeName()).getIdentifier(); }
  static boolean isNever(Annotation a) { return ValueKnown.NEVER.contains(name(a)) && !isOf(a, "android"); }
  static boolean isMaybe(Annotation a) { return ValueKnown.MAYBE.contains(name(a)); }
  /** The annotations of a declaration, and those that belong to its type itself. */
  static List<Annotation> of(List<?> modifiers, Type type) {
    List<Annotation> all = new ArrayList<>(); for (Object o : modifiers) if (o instanceof Annotation a) all.add(a); if (type == null) return all; if (type instanceof ParameterizedType p) type = p.getType();
    if (type instanceof ArrayType a) { all.removeIf(ValueMarks::isExact); if (!a.dimensions().isEmpty()) for (Object o : ((Dimension) a.dimensions().get(0)).annotations()) all.add((Annotation) o); } else if (type instanceof AnnotatableType a) for (Object o : a.annotations()) all.add((Annotation) o); return all;
  }
  /** The one that counts when there are several: that of an array before that of what is in it, one of a type before one of a declaration, else the first. */
  static Annotation deciding(List<?> modifiers, Type type) { List<Annotation> all = of(modifiers, type), own = of(modifiers, null); all.removeAll(own); for (boolean isExact : new boolean[] { true, false }) if (!isExact || !(type instanceof ArrayType)) for (Annotation a : own) if (isExact(a) == isExact) all.add(a); return all.stream().filter(a -> isNever(a) || isMaybe(a)).findFirst().orElse(null); }
  static Annotation first(List<Annotation> all, boolean isNever) { for (Annotation a : all) if (isNever ? isNever(a) : isMaybe(a)) return a; return null; }
  /** Whether a class around a place says that everything in it is there. */
  static boolean isMarked(ASTNode n) {
    for (ASTNode up = n.getParent(); up != null; up = up.getParent()) if (up instanceof BodyDeclaration d) for (Object o : d.modifiers()) if (o instanceof Annotation a && name(a).startsWith("Null")) { if (name(a).equals("NullMarked")) return true; if (name(a).equals("NullUnmarked")) return false; }
    if (n.getRoot() instanceof CompilationUnit u && u.getPackage() != null && u.getPackage().resolveBinding() instanceof IPackageBinding p) for (IAnnotationBinding a : p.getAnnotations()) if (a.getName().equals("NullMarked")) return true; return false;
  }
  /** Whether an annotation is one of JSpecify, which speak of a type and never of a declaration. */
  static boolean isExact(Annotation a) { return (isNever(a) || isMaybe(a)) && isOf(a, "org.jspecify."); }
  static boolean isOf(Annotation a, String of) { return a.resolveAnnotationBinding() != null && a.resolveAnnotationBinding().getAnnotationType() != null && a.resolveAnnotationBinding().getAnnotationType().getQualifiedName().startsWith(of); }
  /** The annotation of the same family that says the opposite, where the family has one. */
  static String twin(Annotation a) { return a.resolveTypeBinding() == null ? null : twin(a.resolveTypeBinding(), isMaybe(a)); }
  static String twin(ITypeBinding t, boolean isMaybe) {
    if (t.getPackage() == null) return null; String in = t.getPackage().getName(), never = switch (in) { case "org.jetbrains.annotations" -> "NotNull"; case "javax.annotation", "jakarta.annotation" -> "Nonnull"; case "androidx.annotation", "org.jspecify.annotations", "org.springframework.lang", "org.eclipse.jdt.annotation", "org.checkerframework.checker.nullness.qual", "edu.umd.cs.findbugs.annotations" -> "NonNull"; default -> null; };
    return never == null ? null : "~" + in + "." + (isMaybe ? never : "Nullable");
  }
  /** Takes an annotation away, with the space behind it. */
  static void remove(Report r, Report.Problem p, String title, Annotation a) { String text = r.text; int to = Code.end(a); while (to < text.length() && Character.isWhitespace(text.charAt(to))) to++; p.fix(title, a.getStartPosition(), to, ""); }
}
