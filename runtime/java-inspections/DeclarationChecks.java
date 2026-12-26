import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections that look at classes, members and the text around them. */
final class DeclarationChecks extends ASTVisitor {
  private final Report r; private final StatementChecks statements; private final DeclarationEdits edits; private final DeclarationText texts; private final DeclarationFields fields; private final DeclarationMethods methods; private final DeclarationSerial serial; private final DeclarationInner inner;
  DeclarationChecks(Report report, StatementChecks statements) {
    r = report; this.statements = statements; edits = new DeclarationEdits(r); texts = new DeclarationText(r); fields = new DeclarationFields(r, edits); methods = new DeclarationMethods(r, edits); serial = new DeclarationSerial(r, edits); inner = new DeclarationInner(r, edits);
  }
  /** What stands outside of the tree: comments, and escapes anywhere. */
  void comments() { texts.comments(); }

  // ---- modifiers
  private static final Modifier.ModifierKeyword PUBLIC = Modifier.ModifierKeyword.PUBLIC_KEYWORD, STATIC = Modifier.ModifierKeyword.STATIC_KEYWORD, FINAL = Modifier.ModifierKeyword.FINAL_KEYWORD, ABSTRACT = Modifier.ModifierKeyword.ABSTRACT_KEYWORD, PRIVATE = Modifier.ModifierKeyword.PRIVATE_KEYWORD, PROTECTED = Modifier.ModifierKeyword.PROTECTED_KEYWORD, STRICTFP = Modifier.ModifierKeyword.STRICTFP_KEYWORD, TRANSIENT = Modifier.ModifierKeyword.TRANSIENT_KEYWORD;
  private void unneeded(String id, BodyDeclaration n, Modifier.ModifierKeyword word, String why) { Modifier m = r.on(id) ? DeclarationEdits.modifier(n.modifiers(), word) : null; if (m != null) edits.without(r.add(id, m, why), "Remove '" + word + "' modifier", m); }
  private void unnecessary(BodyDeclaration n, Modifier.ModifierKeyword word, String where) { unneeded("UnnecessaryModifier", n, word, "The modifier '" + word + "' is not needed " + where); }
  /** Whether no class can stand below: nothing in it can be overridden, and 'protected' reaches as far as no modifier. */
  private static boolean isClosed(ASTNode n) { return n instanceof TypeDeclaration t && Modifier.isFinal(t.getModifiers()) || n instanceof RecordDeclaration || n instanceof ImplicitTypeDeclaration || n instanceof AnonymousClassDeclaration && n.getParent() instanceof ClassInstanceCreation; }
  private void type(AbstractTypeDeclaration n) {
    if (Common.isInterface(n.getParent())) { unnecessary(n, PUBLIC, "for a class inside an interface"); unnecessary(n, STATIC, "for a class inside an interface"); }
    else if (!(n.getParent() instanceof CompilationUnit) && !(n instanceof TypeDeclaration t && !t.isInterface())) unnecessary(n, STATIC, "here: " + (n instanceof EnumDeclaration ? "an enum" : n instanceof RecordDeclaration ? "a record" : "an interface") + " inside a class is always static");
    if (Common.isInterface(n)) unnecessary(n, ABSTRACT, "for an interface"); if (n instanceof RecordDeclaration) unnecessary(n, FINAL, "for a record"); strict(n);
    if (n.resolveBinding() != null) { fields.type(n, n.resolveBinding(), n.bodyDeclarations()); serial.type(n, n.resolveBinding(), n.getName(), n.bodyDeclarations()); } hidden(n, n.bodyDeclarations());
  }
  private void strict(BodyDeclaration n) { if (r.level >= 17) unnecessary(n, STRICTFP, "since Java 17"); }
  /** Members that are protected in a class without subclasses. */
  private void hidden(ASTNode owner, List<?> members) {
    if (!r.on("ProtectedMemberInFinalClass") || !(isClosed(owner) || owner instanceof EnumDeclaration e && e.enumConstants().stream().allMatch(item -> ((EnumConstantDeclaration) item).getAnonymousClassDeclaration() == null))) return;
    for (Object item : members) {
      BodyDeclaration n = (BodyDeclaration) item; if (n instanceof AbstractTypeDeclaration || n instanceof MethodDeclaration m && (m.isConstructor() ? isBound(owner, m) : m.resolveBinding() == null || !isFirst(m.resolveBinding()))) continue; Modifier m = DeclarationEdits.modifier(n.modifiers(), PROTECTED); if (m == null) continue;
      Report.Problem problem = r.add("ProtectedMemberInFinalClass", m, "A class without subclasses needs no 'protected' member"); String title = "Weaken visibility"; if (isEnclosed(owner)) problem.fix(title, m, "private"); else edits.without(problem, title, m);
    }
  }
  /** The constructor that takes the components of a record has to be as open as the record. */
  private static boolean isBound(ASTNode owner, MethodDeclaration m) { return owner instanceof RecordDeclaration n && (n.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED)) != 0 && (m.isCompactConstructor() || m.resolveBinding() != null && m.resolveBinding().isCanonicalConstructor()); }
  /** Whether the file around a class holds everything that can use its members. */
  private static boolean isEnclosed(ASTNode n) { for (ASTNode up = n; up != null; up = up.getParent()) if (up instanceof AnonymousClassDeclaration || up instanceof ImplicitTypeDeclaration || up instanceof TypeDeclarationStatement || up instanceof AbstractTypeDeclaration t && Modifier.isPrivate(t.getModifiers())) return true; return false; }
  /** Whether nothing above declares the method, as far as the classes above are known. */
  private static boolean isFirst(IMethodBinding m) { return Code.overridden(m) == null && Common.isKnown(m.getDeclaringClass()); }

  // ---- classes
  @Override public boolean visit(EnumDeclaration n) { type(n); return true; }
  @Override public boolean visit(AnnotationTypeDeclaration n) { type(n); return true; }
  @Override public boolean visit(RecordDeclaration n) { type(n); methods.constructor(n); return true; }
  @Override public boolean visit(ImplicitTypeDeclaration n) { type(n); return true; }
  @Override public boolean visit(TypeDeclaration n) {
    type(n); if (n.resolveBinding() != null) inner.type(n, n.resolveBinding());
    if (n.getSuperclassType() != null && isObject(n.getSuperclassType())) bare("ExtendsObject", n.getName().getStartPosition(), Code.end(n.getName()), n.getSuperclassType(), n.typeParameters().isEmpty() ? Code.end(n.getName()) : Code.end((ASTNode) n.typeParameters().get(n.typeParameters().size() - 1)));
    return true;
  }
  @Override public boolean visit(AnonymousClassDeclaration n) {
    if (n.resolveBinding() == null) return true; fields.type(n, n.resolveBinding(), n.bodyDeclarations()); if (n.getParent() instanceof ClassInstanceCreation c) serial.type(n, n.resolveBinding(), name(c.getType()), n.bodyDeclarations()); hidden(n, n.bodyDeclarations()); return true;
  }
  private static ASTNode name(Type t) { return t instanceof ParameterizedType p ? name(p.getType()) : t instanceof SimpleType s && s.getName() instanceof QualifiedName q ? q.getName() : t instanceof QualifiedType q ? q.getName() : t; }
  private static boolean isObject(Type t) { ITypeBinding own = t.resolveBinding(); return own != null && own.getQualifiedName().equals("java.lang.Object"); }
  /** Takes "extends Object" away. from: the place behind what comes before the word. */
  private void bare(String id, int at, int end, Type object, int from) {
    int word = r.text.indexOf("extends", from); if (word < 0 || word > object.getStartPosition()) return; int before = word, behind = word + 7; while (Character.isWhitespace(r.text.charAt(before - 1))) before--; String title = "Remove redundant 'extends Object'"; Report.Problem problem = r.add(id, at, end, "Everything extends 'Object' anyway");
    if (r.text.substring(behind, object.getStartPosition()).isBlank()) problem.fix(title, before, Code.end(object), ""); else problem.fix(title, before, behind, "").fix(title, object, "");
  }
  @Override public boolean visit(TypeParameter n) { if (n.typeBounds().size() == 1 && isObject((Type) n.typeBounds().get(0)) && !isNoted((Type) n.typeBounds().get(0))) bare("TypeParameterExtendsObject", n.getName().getStartPosition(), Code.end(n.getName()), (Type) n.typeBounds().get(0), Code.end(n.getName())); return true; }
  @Override public boolean visit(WildcardType n) { if (n.getBound() != null && n.isUpperBound() && isObject(n.getBound()) && !isNoted(n.getBound())) { int at = r.text.indexOf('?', n.annotations().isEmpty() ? n.getStartPosition() : Code.end((ASTNode) n.annotations().get(n.annotations().size() - 1))); bare("TypeParameterExtendsObject", at, at + 1, n.getBound(), at + 1); } return true; }
  private boolean isNoted(Type t) { return t instanceof AnnotatableType a && !a.annotations().isEmpty() && !r.on("TypeParameterExtendsObject.!ignoreAnnotatedObject"); }
  @Override public boolean visit(Initializer n) { if (n.getBody().statements().isEmpty() && r.on("EmptyInitializer")) { List<ASTNode> above = edits.above(n), beside = edits.beside(n); edits.line(r.add("EmptyInitializer", n.getBody().getStartPosition(), n.getBody().getStartPosition() + 1, "The initializer does nothing"), "Delete empty class initializer", above.isEmpty() ? n.getStartPosition() : above.get(0).getStartPosition(), Code.end(beside.isEmpty() ? n : beside.get(beside.size() - 1))); } return true; }

  // ---- variables
  @Override public boolean visit(FieldDeclaration n) {
    if (Common.isInterface(n.getParent())) for (Modifier.ModifierKeyword word : List.of(PUBLIC, STATIC, FINAL)) unnecessary(n, word, "for a field of an interface"); else if (Modifier.isStatic(n.getModifiers())) unnecessary(n, TRANSIENT, "for a static field: it is never written with an object");
    for (Object item : n.fragments()) { VariableDeclarationFragment f = (VariableDeclarationFragment) item; edits.array(n.getType(), f.getName(), f.extraDimensions(), n, n.fragments()); IVariableBinding v = f.resolveBinding(); if (v == null) continue; if (f == n.fragments().get(0)) optional(v, n.getType(), "field"); if (Modifier.isPrivate(v.getModifiers())) statements.contents(n.getParent(), f, v); }
    return true;
  }
  @Override public boolean visit(VariableDeclarationStatement n) { for (Object item : n.fragments()) edits.array(n.getType(), ((VariableDeclarationFragment) item).getName(), ((VariableDeclarationFragment) item).extraDimensions(), n, n.fragments()); return true; }
  @Override public boolean visit(VariableDeclarationExpression n) { for (Object item : n.fragments()) edits.array(n.getType(), ((VariableDeclarationFragment) item).getName(), ((VariableDeclarationFragment) item).extraDimensions(), n, n.fragments()); return true; }
  @Override public boolean visit(SingleVariableDeclaration n) { edits.array(n.getType(), n.getName(), n.extraDimensions(), n, List.of()); if (n.getParent() instanceof MethodDeclaration m && !n.isVarargs() && n.resolveBinding() != null && m.resolveBinding() != null && isFirst(m.resolveBinding())) optional(n.resolveBinding(), n.getType(), "parameter"); return true; }
  /** Brackets behind the name change nothing here. */
  private void optional(IVariableBinding v, Type type, String what) { ITypeBinding own = type.resolveBinding(); if (own != null && !own.isTypeVariable() && Code.is(own, "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble")) r.add("OptionalUsedAsFieldOrParameterType", type, "'" + own.getErasure().getName() + "' is the type of the " + what + " '" + v.getName() + "'"); }
  @Override public boolean visit(Assignment n) { fields.change(n.getLeftHandSide(), n.getRightHandSide(), n.getOperator() != Assignment.Operator.ASSIGN); return true; }
  @Override public boolean visit(PostfixExpression n) { fields.change(n.getOperand(), null, true); return true; }
  @Override public boolean visit(PrefixExpression n) { if (n.getOperator() == PrefixExpression.Operator.INCREMENT || n.getOperator() == PrefixExpression.Operator.DECREMENT) fields.change(n.getOperand(), null, true); return true; }

  // ---- loggers
  private static final String FACTORIES = "org.apache.log4j.Logger,org.slf4j.LoggerFactory,org.apache.commons.logging.LogFactory,java.util.logging.Logger,org.apache.logging.log4j.LogManager", GETTERS = "getLogger,getLogger,getLog,getLogger,getLogger";
  @Override public boolean visit(MethodInvocation n) {
    if (!r.on("LoggerInitializedWithForeignClass") || n.arguments().size() != 1 || n.resolveMethodBinding() == null) return true; String[] classes = r.value("LoggerInitializedWithForeignClass.loggerFactoryClassNames", FACTORIES).split("\\s*,\\s*"), names = r.value("LoggerInitializedWithForeignClass.loggerFactoryMethodNames", GETTERS).split("\\s*,\\s*"); boolean isAsked = false;
    for (int i = 0; i < Math.min(classes.length, names.length); i++) isAsked |= names[i].equals(n.getName().getIdentifier()) && Code.is(n.resolveMethodBinding().getDeclaringClass(), classes[i]); if (!isAsked) return true;
    Expression argument = Code.bare((Expression) n.arguments().get(0)); if (Code.calls(argument, "java.lang.Class", "getName")) argument = Code.receiver(argument); if (!(argument instanceof TypeLiteral t) || t.getType().resolveBinding() == null || t.getType().isPrimitiveType() || t.getType().isArrayType()) return true;
    ASTNode up = n; ASTNode around = null; while (up != null && around == null) { up = up.getParent(); if (up instanceof AbstractTypeDeclaration) around = up; } if (!(around instanceof AbstractTypeDeclaration in) || in.resolveBinding() == null) return true; ITypeBinding own = in.resolveBinding(), asked = t.getType().resolveBinding().getErasure(); if (own.getErasure().isEqualTo(asked)) return true;
    ASTNode field = n; while (field != null && !(field instanceof EnumConstantDeclaration || field.getParent() instanceof FieldDeclaration)) field = field.getParent(); if ((field == null || field.getParent() instanceof FieldDeclaration f && !Modifier.isFinal(f.getModifiers()) && !Common.isInterface(f.getParent())) && !r.on("LoggerInitializedWithForeignClass.!ignoreNotFinalField")) return true;
    if (r.on("LoggerInitializedWithForeignClass.ignoreNonPublicClasses") && !Modifier.isPublic(own.getModifiers())) return true; if (r.on("LoggerInitializedWithForeignClass.ignoreSuperClass")) for (ITypeBinding wider = own.getSuperclass(); wider != null; wider = wider.getSuperclass()) if (wider.getErasure().isEqualTo(asked)) return true;
    boolean isAround = false; for (ITypeBinding wider = own.getDeclaringClass(); wider != null; wider = wider.getDeclaringClass()) isAround |= wider.getErasure().isEqualTo(asked); String name = in.getName() + ".class";
    Report.Problem problem = r.add("LoggerInitializedWithForeignClass", t, "The logger is named after the class '" + asked.getName() + "', not after '" + in.getName() + "'").fix("Replace with '" + name + "'", t, name); if (isAround) problem.offered(); return true;
  }

  // ---- methods
  @Override public boolean visit(MethodDeclaration n) {
    IMethodBinding own = n.resolveBinding(); ASTNode parent = n.getParent(); int modifiers = n.getModifiers(); boolean isSafe = Code.hasAnnotation(own, "java.lang.SafeVarargs");
    if (Common.isInterface(parent)) { unnecessary(n, PUBLIC, "for a method of an interface"); unnecessary(n, ABSTRACT, "for a method of an interface"); } strict(n);
    if (parent instanceof EnumDeclaration && n.isConstructor()) unnecessary(n, PRIVATE, "for the constructor of an enum"); if (r.level >= 25 && isMain(n, own)) main(n, own);
    if (Modifier.isPrivate(modifiers)) unneeded("FinalPrivateMethod", n, FINAL, "A private method can't be overridden anyway"); if (Modifier.isStatic(modifiers) && !Common.isInterface(parent)) unneeded("FinalStaticMethod", n, FINAL, "A static method can't be overridden, only hidden"); if (isClosed(parent) && !(isSafe && !Modifier.isStatic(modifiers))) unneeded("FinalMethodInFinalClass", n, FINAL, "A method of a class without subclasses can't be overridden anyway");
    edits.array(n.getReturnType2(), n.getName(), n.extraDimensions(), null, List.of()); methods.thrown(n); if (own == null) return true;
    if (n.getName().getIdentifier().equals("finalize") && n.parameters().isEmpty() && Modifier.isPublic(modifiers) && !own.getDeclaringClass().isInterface() && !isOpen(own.getDeclaringClass(), own)) r.add("FinalizeNotProtected", n.getName(), "'finalize()' is public").fix("Make 'protected'", DeclarationEdits.modifier(n.modifiers(), PUBLIC), "protected");
    methods.same(n); return true;
  }
  /** Whether a class or interface above has the same method and shows it to everyone. */
  private static boolean isOpen(ITypeBinding t, IMethodBinding own) { List<ITypeBinding> up = new java.util.ArrayList<>(List.of(t.getInterfaces())); if (t.getSuperclass() != null) up.add(t.getSuperclass()); for (ITypeBinding one : up) { for (IMethodBinding m : one.getDeclaredMethods()) if (m.getName().equals(own.getName()) && m.getParameterTypes().length == 0 && Modifier.isPublic(m.getModifiers())) return true; if (isOpen(one, own)) return true; } return false; }
  /** Whether a program can start here. Without 'static' the class needs a constructor that takes nothing. */
  private static boolean isMain(MethodDeclaration n, IMethodBinding own) {
    if (own == null || !own.getName().equals("main") || !Code.isPrimitive(own.getReturnType(), "void") || own.getParameterTypes().length > 1 || own.getParameterTypes().length == 1 && !own.getParameterTypes()[0].getQualifiedName().equals("java.lang.String[]")) return false;
    ITypeBinding in = own.getDeclaringClass(); if (in.isInterface() || in.isEnum() || in.isAnonymous() || in.isMember() && (!Modifier.isStatic(in.getModifiers()) || in.getDeclaringClass().isInterface())) return false; if (Modifier.isStatic(n.getModifiers())) return true;
    for (IMethodBinding made : in.getDeclaredMethods()) if (made.isConstructor() && made.getParameterTypes().length == 0 && !Modifier.isPrivate(made.getModifiers())) return true; return false;
  }
  private void main(MethodDeclaration n, IMethodBinding own) {
    if (!r.on("UnnecessaryModifier")) return; List<SimpleName> calls = new java.util.ArrayList<>(); r.unit.accept(new ASTVisitor(true) { @Override public boolean visit(SimpleName s) { if (s != n.getName() && s.getIdentifier().equals("main") && s.resolveBinding() instanceof IMethodBinding m && m.getMethodDeclaration().isEqualTo(own)) calls.add(s); return false; } });
    // Without a class around it, the method can do without 'static' too, unless a static one calls it.
    if (n.getParent() instanceof ImplicitTypeDeclaration && !Modifier.isPrivate(n.getModifiers()) && DeclarationEdits.modifier(n.modifiers(), STATIC) instanceof Modifier m) {
      Report.Problem problem = r.add("UnnecessaryModifier", m, "The modifier 'static' is not needed for 'main' since Java 25"); if (calls.stream().allMatch(s -> Code.body(s) instanceof MethodDeclaration from && !Modifier.isStatic(from.getModifiers()))) edits.without(problem, "Remove 'static' modifier", m);
    }
    // Who calls the method needs to reach it.
    if (calls.isEmpty()) for (Modifier.ModifierKeyword word : List.of(PUBLIC, PROTECTED)) if (DeclarationEdits.modifier(n.modifiers(), word) instanceof Modifier m) {
      // What overrides a method has to stay as open as that one.
      Report.Problem problem = r.add("UnnecessaryModifier", m, "The modifier '" + word + "' is not needed for 'main' since Java 25"); if (Code.overridden(own) == null) edits.without(problem, "Remove '" + word + "' modifier", m);
    }
  }
  @Override public boolean visit(AnnotationTypeMemberDeclaration n) { unnecessary(n, PUBLIC, "for a method of an interface"); unnecessary(n, ABSTRACT, "for a method of an interface"); edits.array(n); return true; }

  // ---- annotations
  @Override public boolean visit(NormalAnnotation n) { for (Object item : n.values()) if (item instanceof MemberValuePair pair && pair.resolveMemberValuePairBinding() != null) methods.usual(pair.resolveMemberValuePairBinding().getMethodBinding(), pair, pair.getValue(), n.values()); return true; }
  @Override public boolean visit(SingleMemberAnnotation n) { IAnnotationBinding a = n.resolveAnnotationBinding(); if (a != null && a.getDeclaredMemberValuePairs().length == 1) methods.usual(a.getDeclaredMemberValuePairs()[0].getMethodBinding(), n.getValue(), n.getValue(), List.of(n.getValue())); return true; }

  // ---- literals
  @Override public boolean visit(NumberLiteral n) {
    String token = n.getToken(); if (token.endsWith("l")) r.add("LongLiteralsEndingWithLowercaseL", n, "The small 'l' at the end of '" + token + "' looks like a 1").fix("Replace 'l' with 'L'", n, token.substring(0, token.length() - 1) + "L");
    if (r.on("OctalLiteral") && token.matches("0[0-7_]+[lL]?")) {
      boolean isLong = token.matches(".*[lL]"); String digits = token.replaceAll("[_lL]", ""), plain = token.replaceFirst("^[0_]+(?=\\d)", ""); long value; try { value = Long.parseUnsignedLong(digits, 8); } catch (NumberFormatException e) { return true; } if (!isLong) value = (int) value;
      r.add("OctalLiteral", n, "'" + token + "' is an octal number: " + value).fix("Convert octal literal to decimal literal", n, value + (isLong ? "L" : "")).other().fix("Remove leading zero to make decimal", n, plain);
    }
    return true;
  }
  @Override public boolean visit(StringLiteral n) { texts.string(n); return true; }
  @Override public boolean visit(CharacterLiteral n) { texts.character(n); return true; }
  @Override public boolean visit(TextBlock n) { texts.block(n); return true; }
}
