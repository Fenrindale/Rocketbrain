import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.eclipse.jdt.core.dom.*;

/** What Type Info shows: the expressions around a place, the smallest first, and the type of each (docs/desktop-04850-editor-keys.md). */
final class Types {
  record Shown(int start, int end, String type) {}
  private static final String UNKNOWN = "<unknown>";

  static List<Shown> at(CompilationUnit unit, String text, int at) {
    // Right behind a name or a closing bracket the caret still belongs to it.
    if (at > 0 && !(at < text.length() && Character.isJavaIdentifierPart(text.charAt(at))) && (Character.isJavaIdentifierPart(text.charAt(at - 1)) || ")]".indexOf(text.charAt(at - 1)) >= 0)) at--;
    List<Shown> found = new ArrayList<>(); if (at >= text.length()) return found;
    for (ASTNode node = NodeFinder.perform(unit, at, 1); node != null; node = node.getParent()) {
      // A parameter of a lambda without a type stands for a value; other declared names don't.
      if (node instanceof VariableDeclarationFragment own && own.getParent() instanceof LambdaExpression) { IVariableBinding value = own.resolveBinding(); add(found, own.getName(), value == null ? UNKNOWN : name(value.getType())); }
      else if (node instanceof Expression e && isValue(e)) add(found, e, typeOf(e));
    }
    return found;
  }
  private static void add(List<Shown> found, ASTNode node, String type) { found.add(new Shown(node.getStartPosition(), node.getStartPosition() + node.getLength(), type)); }

  /** Whether an expression of the tree is one of the language: names of members, types, labels and declarations are not. */
  private static boolean isValue(Expression e) {
    if (e instanceof Annotation || e instanceof VariableDeclarationExpression) return false; if (!(e instanceof Name name)) return true;
    ASTNode up = name.getParent(); StructuralPropertyDescriptor role = name.getLocationInParent();
    if (name instanceof SimpleName simple && simple.isDeclaration() || up instanceof Type || up instanceof ImportDeclaration || up instanceof PackageDeclaration || up instanceof Annotation || up instanceof MemberValuePair && role == MemberValuePair.NAME_PROPERTY || up instanceof AbstractTagElement || up instanceof MemberRef || up instanceof MethodRef) return false;
    if (up instanceof QualifiedName outer) { if (role == QualifiedName.NAME_PROPERTY) return false; Name top = outer; while (top.getParent() instanceof QualifiedName more) top = more; ASTNode over = top.getParent(); return !(over instanceof ImportDeclaration || over instanceof PackageDeclaration || over instanceof Type || over instanceof Annotation); }
    return !(role == MethodInvocation.NAME_PROPERTY || role == SuperMethodInvocation.NAME_PROPERTY || role == FieldAccess.NAME_PROPERTY || role == SuperFieldAccess.NAME_PROPERTY || role == ExpressionMethodReference.NAME_PROPERTY || role == TypeMethodReference.NAME_PROPERTY
      || role == SuperMethodReference.NAME_PROPERTY || role == LabeledStatement.LABEL_PROPERTY || role == BreakStatement.LABEL_PROPERTY || role == ContinueStatement.LABEL_PROPERTY || up instanceof ThisExpression);
  }
  private static String typeOf(Expression e) {
    if (e instanceof Name name && !(name.resolveBinding() instanceof IVariableBinding)) return UNKNOWN; ITypeBinding type = e.resolveTypeBinding(); if (type == null) return UNKNOWN;
    return e instanceof LambdaExpression || e instanceof MethodReference ? function(type) : name(type);
  }
  /** The functional interface of a lambda is written without wildcards: what it takes or gives is one certain type. */
  private static String function(ITypeBinding type) {
    if (!type.isParameterizedType()) return name(type);
    return type.getErasure().getName() + Arrays.stream(type.getTypeArguments()).map(item -> { ITypeBinding bound = item.isWildcardType() ? item.getBound() : item.isCapture() ? item.getWildcard().getBound() : item; return bound == null ? "Object" : name(bound); }).collect(Collectors.joining(", ", "<", ">"));
  }
  static String name(ITypeBinding type) {
    if (type == null || type.isRecovered()) return UNKNOWN; if (type.isPrimitive() || type.isNullType()) return type.getName(); if (type.isArray()) return name(type.getComponentType()) + "[]";
    if (type.isCapture()) return "capture of " + name(type.getWildcard()); if (type.isWildcardType()) return type.getBound() == null ? "?" : (type.isUpperbound() ? "? extends " : "? super ") + name(type.getBound());
    if (type.isAnonymous()) return name(type.getInterfaces().length > 0 ? type.getInterfaces()[0] : type.getSuperclass()); if (type.isIntersectionType()) return Arrays.stream(type.getTypeBounds()).map(Types::name).collect(Collectors.joining(" & "));
    return type.isParameterizedType() ? type.getErasure().getName() + Arrays.stream(type.getTypeArguments()).map(Types::name).collect(Collectors.joining(", ", "<", ">")) : type.isGenericType() ? type.getErasure().getName() : type.isRawType() ? type.getErasure().getName() : type.getName();
  }
}
