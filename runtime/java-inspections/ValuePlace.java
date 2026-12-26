import org.eclipse.jdt.core.dom.ITypeBinding;

/** Something that keeps a value from one statement to the next. */
final class ValuePlace {
  /** REST: what is left when the value of a place is divided. VIEW: the keys of a map, a text as an array and the like, which have as many things in them as the place. RESULT: what a method without parameters gives. */
  enum Kind { LOCAL, FIELD, THIS, ELEMENT, SIZE, REST, VIEW, RESULT }
  final int number; final Kind kind; final Object what; final ValuePlace of; final ITypeBinding type; final ValueFact usual;
  /** Whether only the code itself can give it another value: a variable, or a final field of such. */
  final boolean isFixed;
  ValuePlace(int number, Kind kind, Object what, ValuePlace of, ITypeBinding type, ValueFact usual, boolean isFixed) { this.number = number; this.kind = kind; this.what = what; this.of = of; this.type = type; this.usual = usual; this.isFixed = isFixed; }
  boolean isFrom(ValuePlace p) { for (ValuePlace up = this; up != null; up = up.of) if (up == p) return true; return false; }
  /** Whether it comes from the result of a method that can give another one after a change. */
  boolean isResult() { for (ValuePlace up = this; up != null; up = up.of) if (up.kind == Kind.RESULT && !up.isFixed) return true; return false; }
  /** The same for a method that is not from the JDK: it can read any field. */
  boolean isOwnResult() { for (ValuePlace up = this; up != null; up = up.of) if (up.kind == Kind.RESULT && !up.isFixed && up.what instanceof String key && key.contains(";") && !key.startsWith("Ljava/")) return true; return false; }
  ValuePlace root() { ValuePlace up = this; while (up.of != null) up = up.of; return up; }
}
