import org.eclipse.jdt.core.dom.*;

/** A value that is the same wherever it stands. key: tells it from others, also 1 from 1L. code: as it is written. */
record DeclarationValue(String key, String code) {
  /** Null when the expression can give something else each time. */
  static DeclarationValue of(Expression given) {
    Expression e = Code.bare(given); if (e == null) return null; if (e instanceof NullLiteral) return new DeclarationValue("null", "null");
    if (e instanceof TypeLiteral t) { ITypeBinding own = t.getType().resolveBinding(); return own == null ? null : named(own.getErasure().getQualifiedName() + ".class", e); }
    IVariableBinding v = Code.variable(e); boolean isField = v != null && v.isField() && v.getDeclaringClass() != null;
    if (isField && Modifier.isStatic(v.getModifiers())) return Modifier.isFinal(v.getModifiers()) || v.isEnumConstant() ? named(v.getDeclaringClass().getErasure().getQualifiedName() + "." + v.getName(), e) : null;
    if (v != null && !Modifier.isFinal(v.getModifiers())) return null; Object value = e.resolveConstantExpressionValue(); if (value == null) return null;
    String code = switch (value) {
      case String s -> { StringLiteral text = e.getAST().newStringLiteral(); text.setLiteralValue(s); yield text.getEscapedValue(); } case Character c -> { CharacterLiteral text = e.getAST().newCharacterLiteral(); text.setCharValue(c); yield text.getEscapedValue(); }
      case Long l -> l + "L"; case Float f -> f + "f"; case Byte b -> "(byte)" + b; case Short s -> "(short)" + s; default -> value.toString();
    }; return new DeclarationValue(code, code);
  }
  private static DeclarationValue named(String name, Expression e) { return new DeclarationValue(name, e.toString()); }
  /** Several values for one parameter. */
  DeclarationValue and(DeclarationValue next) { return new DeclarationValue(key + ", " + next.key, code + ", " + next.code); }
}
