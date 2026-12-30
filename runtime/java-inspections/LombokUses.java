import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What the members that Lombok makes do with a field. They stand in no tree, only the annotations do. */
final class LombokUses {
  static final int READ = 1, WRITE = 2, BOTH = READ | WRITE;
  // These take and give each field of their class, static ones as well.
  private static final Set<String> WHOLE = Set.of("Data", "Value", "Builder", "experimental.SuperBuilder");
  private LombokUses() { }

  /** The bits READ and WRITE for a field with or without a value of its own. */
  static int of(IVariableBinding v, boolean isGiven) {
    ITypeBinding in = v.getDeclaringClass(); if (in == null) return 0; int ways = 0, flags = v.getModifiers(); boolean isFinal = Modifier.isFinal(flags), isNeeded = isFinal && !isGiven;
    for (IAnnotationBinding a : v.getAnnotations()) ways |= switch (name(a)) { case "Getter", "experimental.Delegate", "Delegate" -> READ; case "Setter" -> isFinal ? 0 : WRITE; case "With", "experimental.Wither" -> BOTH; default -> 0; };
    for (IAnnotationBinding a : in.getAnnotations()) {
      String name = name(a); if (WHOLE.contains(name)) return BOTH; if (Modifier.isStatic(flags)) continue;
      ways |= switch (name) {
        case "Getter" -> READ; case "Setter" -> isFinal ? 0 : WRITE; case "With", "experimental.Wither" -> BOTH;
        case "ToString" -> isAsked(v, a, name) ? READ : 0; case "EqualsAndHashCode" -> !Modifier.isTransient(flags) && isAsked(v, a, name) ? READ : 0;
        case "AllArgsConstructor" -> isFinal && isGiven ? 0 : WRITE; case "RequiredArgsConstructor" -> isNeeded || !isGiven && has(v, "NonNull") ? WRITE : 0; case "NoArgsConstructor" -> isNeeded && isOn(a, "force") ? WRITE : 0;
        default -> 0;
      };
    }
    return ways;
  }
  static boolean isRead(IVariableBinding v, boolean isGiven) { return (of(v, isGiven) & READ) != 0; }
  static boolean isWritten(IVariableBinding v, boolean isGiven) { return (of(v, isGiven) & WRITE) != 0; }

  /** The name of an annotation of Lombok without its package, or else nothing. */
  private static String name(IAnnotationBinding a) { String name = a.getAnnotationType() == null ? "" : a.getAnnotationType().getQualifiedName(); return name.startsWith("lombok.") ? name.substring(7) : ""; }
  private static boolean has(IVariableBinding v, String name) { for (IAnnotationBinding a : v.getAnnotations()) if (name(a).equals(name)) return true; return false; }
  private static boolean isOn(IAnnotationBinding a, String option) { for (IMemberValuePairBinding one : a.getDeclaredMemberValuePairs()) if (one.getName().equals(option)) return Boolean.TRUE.equals(one.getValue()); return false; }
  private static boolean isAsked(IVariableBinding v, IAnnotationBinding a, String name) { return isOn(a, "onlyExplicitlyIncluded") ? has(v, name + ".Include") : !has(v, name + ".Exclude"); }
}
