import org.eclipse.jdt.core.dom.*;

/** Members that serialization knows by their name. */
final class ClassSerial extends ASTVisitor {
  private static final String IGNORED = "SerializableRecordContainsIgnoredMembers", WRONG = "SerialAnnotationUsedOnWrongMember"; private final Report r;
  ClassSerial(Report report) { r = report; }

  @Override public boolean visit(FieldDeclaration n) {
    if (!r.on(IGNORED, WRONG)) return true; ITypeBinding in = owner(n); if (in == null) return true; boolean isKnown = true; // The annotation speaks of the first variable.
    for (Object item : n.fragments()) {
      IVariableBinding v = ((VariableDeclarationFragment) item).resolveBinding(); if (v == null) return true; boolean isTable = isTable(v), isOther = isOther(in); if (item == n.fragments().get(0)) isKnown = Code.isA(in, "java.io.Serializable") && (v.getName().equals("serialVersionUID") && has(v.getModifiers(), Modifier.STATIC | Modifier.FINAL) && Code.isPrimitive(v.getType(), "long") || isTable && !isOther);
      if (in.isRecord() && isTable && !isOther && Code.isA(in, "java.io.Serializable")) ignored(((VariableDeclarationFragment) item).getName(), v.getName());
    }
    if (!isKnown) wrong(n); return true;
  }
  @Override public boolean visit(MethodDeclaration n) {
    if (!r.on(IGNORED, WRONG) || n.isConstructor()) return true; IMethodBinding m = n.resolveBinding(); ITypeBinding in = owner(n); if (m == null || in == null) return true; boolean isOther = isOther(in), isStream = isStream(m);
    if (!(Code.isA(in, "java.io.Serializable") && (isStream && !isOther || isReplacing(m)))) wrong(n); if (in.isRecord() && Code.isA(in, "java.io.Serializable") && (isStream || isOther && isExternal(m))) ignored(n.getName(), m.getName() + "()"); return true;
  }
  private static ITypeBinding owner(ASTNode n) { return n.getParent() instanceof AbstractTypeDeclaration t ? t.resolveBinding() : n.getParent() instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; }
  private static boolean isOther(ITypeBinding t) { return Code.isA(t, "java.io.Externalizable"); }
  private static boolean has(int modifiers, int wanted) { return (modifiers & wanted) == wanted; }
  private static boolean isTable(IVariableBinding v) { return v.getName().equals("serialPersistentFields") && has(v.getModifiers(), Modifier.PRIVATE | Modifier.STATIC | Modifier.FINAL) && v.getType().isArray() && Code.is(v.getType().getComponentType(), "java.io.ObjectStreamField"); }
  private static boolean isStream(IMethodBinding m) {
    ITypeBinding[] given = m.getParameterTypes(); if (!Modifier.isPrivate(m.getModifiers()) || !Code.isPrimitive(m.getReturnType(), "void")) return false;
    return switch (m.getName()) { case "writeObject" -> given.length == 1 && Code.is(given[0], "java.io.ObjectOutputStream"); case "readObject" -> given.length == 1 && Code.is(given[0], "java.io.ObjectInputStream"); case "readObjectNoData" -> given.length == 0; default -> false; };
  }
  private static boolean isReplacing(IMethodBinding m) { return (m.getName().equals("writeReplace") || m.getName().equals("readResolve")) && m.getParameterTypes().length == 0 && Code.is(m.getReturnType(), "java.lang.Object"); }
  private static boolean isExternal(IMethodBinding m) {
    ITypeBinding[] given = m.getParameterTypes(); return Modifier.isPublic(m.getModifiers()) && Code.isPrimitive(m.getReturnType(), "void") && given.length == 1 && (m.getName().equals("writeExternal") && Code.is(given[0], "java.io.ObjectOutput") || m.getName().equals("readExternal") && Code.is(given[0], "java.io.ObjectInput"));
  }
  private void ignored(SimpleName at, String name) { if (r.on(IGNORED)) r.add(IGNORED, at, "Nobody asks for '" + name + "' when a record is written or read"); }
  private void wrong(BodyDeclaration n) {
    if (!r.on(WRONG)) return; for (Object item : n.modifiers()) if (item instanceof Annotation a && Code.is(a.resolveTypeBinding(), "java.io.Serial")) { int to = Code.end(a); while (to < r.text.length() && Character.isWhitespace(r.text.charAt(to))) to++; ClassImports.leave(r, r.add(WRONG, a, "Serialization doesn't know this member, so '@Serial' says something wrong").fix("Remove annotation", a.getStartPosition(), to, ""), "Remove annotation", a); }
  }
}
