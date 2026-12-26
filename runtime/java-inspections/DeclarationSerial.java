import java.util.ArrayList;
import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Classes whose objects are written to a stream: the members that the serialization looks for by name. */
final class DeclarationSerial {
  private final Report r; private final DeclarationEdits edits;
  DeclarationSerial(Report report, DeclarationEdits edits) { r = report; this.edits = edits; }

  /** at: the name of the class, or of the type an anonymous class is made from. */
  void type(ASTNode owner, ITypeBinding own, ASTNode at, List<?> members) {
    if (own.isEnum() || !r.on("MissingSerialAnnotation", "SerialVersionUIDNotStaticFinal", "NonSerializableWithSerialVersionUIDField", "ExternalizableWithoutPublicNoArgConstructor")) return; boolean isWritten = Code.isA(own, "java.io.Serializable"), isExternal = Code.isA(own, "java.io.Externalizable");
    for (Object item : members) {
      if (item instanceof FieldDeclaration n) for (Object one : n.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) one; if (f.resolveBinding() != null) field(owner, own, at, n, f, f.resolveBinding(), isWritten, isExternal); }
      else if (isWritten && item instanceof MethodDeclaration n && n.resolveBinding() != null && isCalled(n.resolveBinding(), own, isExternal)) missing(n, n.getName(), "method");
    }
    if (isExternal && !own.isInterface() && !own.isRecord() && !Modifier.isAbstract(own.getModifiers())) made(owner, own, at, members);
  }

  private void field(ASTNode owner, ITypeBinding own, ASTNode at, FieldDeclaration n, VariableDeclarationFragment f, IVariableBinding v, boolean isWritten, boolean isExternal) {
    String name = v.getName(); int m = v.getModifiers(); boolean isFixed = Modifier.isStatic(m) && Modifier.isFinal(m), isLong = Code.isPrimitive(v.getType(), "long");
    if (name.equals("serialPersistentFields") && isWritten && !isExternal && !own.isRecord() && isFixed && Modifier.isPrivate(m) && v.getType().isArray() && Code.is(v.getType().getElementType(), "java.io.ObjectStreamField")) missing(n, f.getName(), "field"); if (!name.equals("serialVersionUID")) return;
    if (isWritten && isFixed && isLong) missing(n, f.getName(), "field"); if (!isWritten) { if (Common.isKnown(own)) needless(owner, own, at, n, f); return; } if (own.isInterface() || own.isRecord() || isFixed && isLong && Modifier.isPrivate(m)) return;
    Report.Problem problem = r.add("SerialVersionUIDNotStaticFinal", f.getName(), "'serialVersionUID' of '" + own.getName() + "' is not 'private static final long'"); if (!isLong) return; String title = "Make serialVersionUID 'private static final'"; List<?> all = n.modifiers();
    // Plain words side by side are written anew: what is there keeps its order.
    if (!all.isEmpty() && all.stream().allMatch(item -> item instanceof Modifier) && r.text(((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(all.size() - 1))).indexOf('/') < 0) { problem.fix(title, ((ASTNode) all.get(0)).getStartPosition(), Code.end((ASTNode) all.get(all.size() - 1)), "private" + (Modifier.isStatic(m) ? "" : " static") + (Modifier.isFinal(m) || Modifier.isStatic(m) ? "" : " final") + all.stream().map(Object::toString).filter(word -> !word.matches("p[a-z]+")).map(word -> " " + word + (word.equals("static") && !Modifier.isFinal(m) ? " final" : "")).collect(java.util.stream.Collectors.joining())); return; }
    List<String> words = new ArrayList<>(); Modifier seen = null;
    for (Object item : n.modifiers()) if (item instanceof Modifier one && (one.isPublic() || one.isProtected())) seen = one; if (seen != null) problem.fix(title, seen, "private"); else if (!Modifier.isPrivate(m)) words.add("private"); if (!Modifier.isStatic(m)) words.add("static"); if (!Modifier.isFinal(m)) words.add("final"); edits.with(problem, title, n, words.toArray(String[]::new));
  }
  private void needless(ASTNode owner, ITypeBinding own, ASTNode at, FieldDeclaration n, VariableDeclarationFragment f) {
    for (ASTNode type : above(owner)) if (((Type) type).resolveBinding() == null || ((Type) type).resolveBinding().isRecovered()) return; Report.Problem problem = r.add("NonSerializableWithSerialVersionUIDField", at, "The class has a 'serialVersionUID', but it isn't 'Serializable'"), last = problem;
    if (owner instanceof AbstractTypeDeclaration type && !own.isInterface() && !own.isAnnotation()) { List<?> faces = type instanceof TypeDeclaration t ? t.superInterfaceTypes() : ((RecordDeclaration) type).superInterfaceTypes(); int to = faces.isEmpty() ? r.text.indexOf('{', head(type)) : Code.end((ASTNode) faces.get(faces.size() - 1)); if (to < 0) return; while (Character.isWhitespace(r.text.charAt(to - 1))) to--; problem.fix("Extend Class from", to, to, (faces.isEmpty() ? " implements " : ", ") + "~java.io.Serializable"); last = problem.other(); }
    String title = "Safe delete 'serialVersionUID'"; List<?> group = n.fragments(); int index = group.indexOf(f); if (group.size() == 1) edits.line(last, title, n); else if (index > 0) last.fix(title, Code.end((ASTNode) group.get(index - 1)), Code.end(f), ""); else last.fix(title, f.getStartPosition(), ((ASTNode) group.get(1)).getStartPosition(), "");
  }
  private static List<ASTNode> above(ASTNode owner) {
    List<ASTNode> all = new ArrayList<>(); if (owner instanceof TypeDeclaration t) { if (t.getSuperclassType() != null) all.add(t.getSuperclassType()); for (Object one : t.superInterfaceTypes()) all.add((ASTNode) one); } else if (owner instanceof RecordDeclaration t) for (Object one : t.superInterfaceTypes()) all.add((ASTNode) one); return all;
  }
  /** Where the last part of a declaration before its body ends. */
  private static int head(AbstractTypeDeclaration n) { int to = Code.end(n.getName()); if (n instanceof TypeDeclaration t) { for (Object one : t.typeParameters()) to = Math.max(to, Code.end((ASTNode) one)); if (t.getSuperclassType() != null) to = Math.max(to, Code.end(t.getSuperclassType())); } if (n instanceof RecordDeclaration t) for (Object one : t.recordComponents()) to = Math.max(to, Code.end((ASTNode) one)); return to; }

  /** Whether a stream calls the method, though nothing names it. */
  private static boolean isCalled(IMethodBinding m, ITypeBinding in, boolean isExternal) {
    ITypeBinding[] given = m.getParameterTypes(); boolean isHidden = !isExternal && !in.isRecord() && Modifier.isPrivate(m.getModifiers()) && Code.isPrimitive(m.getReturnType(), "void");
    return switch (m.getName()) {
      case "writeObject" -> isHidden && given.length == 1 && Code.is(given[0], "java.io.ObjectOutputStream"); case "readObject" -> isHidden && given.length == 1 && Code.is(given[0], "java.io.ObjectInputStream"); case "readObjectNoData" -> isHidden && given.length == 0;
      case "readResolve", "writeReplace" -> given.length == 0 && Code.is(m.getReturnType(), "java.lang.Object") && !m.getReturnType().isArray(); default -> false;
    };
  }
  private void missing(BodyDeclaration n, SimpleName name, String what) {
    if (r.level < 14 || !r.on("MissingSerialAnnotation") || n.modifiers().stream().anyMatch(item -> item instanceof Annotation a && a.getTypeName().getFullyQualifiedName().endsWith("Serial"))) return; int at = edits.next(n.getJavadoc() == null ? n.getStartPosition() : Code.end(n.getJavadoc()));
    r.add("MissingSerialAnnotation", name, "The " + what + " '" + name + "' belongs to the serialization: '@Serial' lets the compiler check it").fix("Add annotation", at, at, "@~java.io.Serial" + r.line(at));
  }

  /** Reading an external object begins with the public constructor that takes nothing. */
  private void made(ASTNode owner, ITypeBinding own, ASTNode at, List<?> members) {
    MethodDeclaration last = null, bare = null; for (Object item : members) if (item instanceof MethodDeclaration m && m.isConstructor()) { last = m; if (m.parameters().isEmpty()) bare = m; } else if (item instanceof MethodDeclaration m && m.getName().getIdentifier().equals("writeReplace") && m.parameters().isEmpty() && m.resolveBinding() != null && Code.is(m.resolveBinding().getReturnType(), "java.lang.Object")) return;
    if (bare != null ? Modifier.isPublic(bare.getModifiers()) : last == null && Modifier.isPublic(own.getModifiers())) return;
    Report.Problem problem = r.add("ExternalizableWithoutPublicNoArgConstructor", at, "'" + at + "' is 'Externalizable', but has no public constructor without parameters"); if (!(owner instanceof AbstractTypeDeclaration n)) return;
    if (bare != null) { Modifier seen = null; for (Object item : bare.modifiers()) if (item instanceof Modifier m && (m.isPrivate() || m.isProtected())) seen = m; if (seen != null) problem.fix("Make constructor 'public'", seen, "public"); else edits.with(problem, "Make constructor 'public'", bare, "public"); return; }
    // It goes behind the fields and constructors that begin the class.
    ASTNode before = null; for (Object item : members) if (item instanceof FieldDeclaration || item instanceof Initializer || item instanceof MethodDeclaration m && m.isConstructor()) before = (ASTNode) item; else break; List<ASTNode> notes = before == null ? List.of() : edits.beside(before); int place = !notes.isEmpty() ? Code.end(notes.get(notes.size() - 1)) : before != null ? Code.end(before) : r.text.indexOf('{', head(n)) + 1; String line = r.line(n.getStartPosition()) + "    "; problem.fix("Add Default Constructor", place, place, (before == null ? "" : line.substring(0, line.indexOf('\n') + 1)) + line + "public " + n.getName() + "() {" + line + "}" + (before == null ? line.substring(0, line.indexOf('\n') + 1) : ""));
  }
}
