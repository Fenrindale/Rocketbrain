import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The number for a serializable class that names none, computed as the serialization specification says. Like the original it takes a class inside
 * of another one by its name in the code, with its "static", and it counts the helpers that Java wrote into classes before version 11: only for classes that stand by themselves this is the number Java uses as well. */
final class LanguageSerial {
  private LanguageSerial() {}
  private record Member(String name, int modifiers, String signature) {}
  private static final int METHOD = Modifier.PUBLIC | Modifier.PRIVATE | Modifier.PROTECTED | Modifier.STATIC | Modifier.FINAL | Modifier.SYNCHRONIZED | Modifier.NATIVE | Modifier.ABSTRACT | Modifier.STRICTFP, FIELD = Modifier.PUBLIC | Modifier.PRIVATE | Modifier.PROTECTED | Modifier.STATIC | Modifier.FINAL | Modifier.VOLATILE | Modifier.TRANSIENT;

  static Long number(ASTNode n, ITypeBinding own) {
    try {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream(); DataOutputStream out = new DataOutputStream(bytes); String name = name(n); out.writeUTF(name);
      out.writeInt(own.getModifiers() & (Modifier.PUBLIC | Modifier.PRIVATE | Modifier.PROTECTED | Modifier.FINAL | Modifier.ABSTRACT | Modifier.STATIC)); String[] above = Arrays.stream(own.getInterfaces()).map(i -> i.getErasure().getBinaryName()).sorted().toArray(String[]::new); for (String one : above) out.writeUTF(one);
      List<Member> fields = new ArrayList<>(), constructors = new ArrayList<>(), methods = new ArrayList<>(); boolean[] starts = { false };
      for (IVariableBinding f : own.getDeclaredFields()) { int m = f.getModifiers() & FIELD; if (!Modifier.isPrivate(m) || !Modifier.isStatic(m) && !Modifier.isTransient(m)) fields.add(new Member(f.getName(), m, signature(f.getType()))); }
      for (IMethodBinding m : own.getDeclaredMethods()) {
        if (m.isDefaultConstructor()) { constructors.add(new Member("<init>", m.getModifiers() & Modifier.PUBLIC, "()V")); continue; } if (Modifier.isPrivate(m.getModifiers())) continue; (m.isConstructor() ? constructors : methods).add(new Member(m.isConstructor() ? "<init>" : m.getName(), m.getModifiers() & METHOD, signature(m).replace('/', '.')));
        if (!m.isConstructor() && !Modifier.isStatic(m.getModifiers())) bridges(m, own, methods, new HashSet<>());
      }
      helpers(n, own, name, methods); if (asserts(n)) { starts[0] = true; fields.add(new Member("$assertionsDisabled", Modifier.STATIC | Modifier.FINAL, "Z")); }
      for (Object item : n instanceof AbstractTypeDeclaration d ? d.bodyDeclarations() : ((AnonymousClassDeclaration) n).bodyDeclarations()) { if (item instanceof Initializer i) starts[0] |= Modifier.isStatic(i.getModifiers()); else if (item instanceof FieldDeclaration f && Modifier.isStatic(f.getModifiers())) for (Object v : f.fragments()) { VariableDeclarationFragment one = (VariableDeclarationFragment) v; starts[0] |= one.getInitializer() != null && (one.resolveBinding() == null || one.resolveBinding().getConstantValue() == null); } }
      fields.sort(Comparator.comparing(Member::name)); for (Member f : fields) write(out, f); if (starts[0]) write(out, new Member("<clinit>", Modifier.STATIC, "()V"));
      constructors.sort(Comparator.comparing(Member::signature)); for (Member m : constructors) write(out, m); methods.sort(Comparator.comparing(Member::name).thenComparing(Member::signature)); for (Member m : methods) write(out, m);
      byte[] hash = MessageDigest.getInstance("SHA").digest(bytes.toByteArray()); long number = 0; for (int i = Math.min(hash.length, 8) - 1; i >= 0; i--) number = number << 8 | hash[i] & 0xff; return number;
    } catch (java.io.IOException | java.security.GeneralSecurityException e) { return null; }
  }
  /** Whether other files can name a class. */
  private static boolean isNamed(ASTNode n) { for (ASTNode up = n; up != null; up = LanguageScope.holder(up)) if (!(up instanceof AbstractTypeDeclaration) || up.getParent() instanceof TypeDeclarationStatement) return false; return true; }
  /** A class that only its method knows has the name of the class around it and a number: it comes behind what it holds itself, and type parameters count as well. */
  private static String name(ASTNode n) {
    if (isNamed(n)) { ITypeBinding own = LanguageScope.type(n).getErasure(); return own.isMember() ? own.getQualifiedName() : own.getBinaryName(); } ASTNode in = LanguageScope.holder(n); int[] number = { 0 }; boolean[] done = { false };
    in.accept(new ASTVisitor() { @Override public void postVisit(ASTNode one) { if (!done[0] && one != in && (one instanceof TypeParameter || one instanceof AnonymousClassDeclaration || one instanceof AbstractTypeDeclaration && !isNamed(one))) { number[0]++; done[0] = one == n; } } }); return name(in) + "$" + number[0] + (n instanceof AbstractTypeDeclaration d ? d.getName().getIdentifier() : "");
  }
  /** The compiler adds a method for each other form of one that a class overrides. */
  private static void bridges(IMethodBinding m, ITypeBinding in, List<Member> all, Set<String> seen) {
    List<ITypeBinding> above = new ArrayList<>(Arrays.asList(in.getInterfaces())); if (in.getSuperclass() != null) above.add(in.getSuperclass());
    for (ITypeBinding up : above) { if (!seen.add(up.getKey())) continue; for (IMethodBinding other : up.getDeclaredMethods()) if (other.getName().equals(m.getName()) && m.overrides(other)) { Member own = new Member(m.getName(), m.getModifiers() & (Modifier.PUBLIC | Modifier.PROTECTED), signature(other.getMethodDeclaration()).replace('/', '.')); if (all.stream().noneMatch(one -> one.name().equals(own.name()) && one.signature().equals(own.signature()))) all.add(own); } bridges(m, up, all, seen); }
  }
  private static boolean asserts(ASTNode n) { boolean[] found = { false }; n.accept(new ASTVisitor() { @Override public boolean visit(AssertStatement s) { found[0] = true; return false; } }); return found[0]; }
  /** The methods through which the classes inside of a class once reached its private members. */
  private static void helpers(ASTNode n, ITypeBinding own, String name, List<Member> all) {
    List<IBinding> known = new ArrayList<>(); Set<Member> made = new LinkedHashSet<>(); n.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName at) {
        IBinding b = at.resolveBinding(); IVariableBinding v = b instanceof IVariableBinding one && one.isField() ? one.getVariableDeclaration() : null; IMethodBinding m = b instanceof IMethodBinding one && !one.isConstructor() ? one.getMethodDeclaration() : null; ITypeBinding in = v != null ? v.getDeclaringClass() : m != null ? m.getDeclaringClass() : null;
        if (in == null || at.isDeclaration() || !in.isEqualTo(own) || !Modifier.isPrivate(b.getModifiers()) || v != null && v.getConstantValue() != null || LanguageScope.holder(at) == n) return false; IBinding of = v != null ? v : m; if (!known.contains(of)) known.add(of);
        ASTNode up = v == null ? null : Code.outmost(Code.reference(at)).getParent(); int code = up instanceof Assignment && Code.isWritten(at) ? 2 : up instanceof PrefixExpression p && Code.isWritten(at) ? p.getOperator() == PrefixExpression.Operator.INCREMENT ? 4 : 6 : up instanceof PostfixExpression p ? p.getOperator() == PostfixExpression.Operator.INCREMENT ? 8 : 10 : 0;
        String given = (Modifier.isStatic(b.getModifiers()) ? "" : "L" + name + ";") + (m != null ? signature(m).substring(1) : (code == 2 ? signature(v.getType()) : "") + ")" + signature(v.getType())); made.add(new Member("access$" + known.indexOf(of) + (code < 10 ? "0" : "") + code, Modifier.STATIC, ("(" + given).replace('/', '.'))); return false;
      }
    }); all.addAll(made);
  }
  private static void write(DataOutputStream out, Member m) throws java.io.IOException { out.writeUTF(m.name()); out.writeInt(m.modifiers()); out.writeUTF(m.signature()); }
  private static String signature(IMethodBinding m) { StringBuilder all = new StringBuilder("("); for (ITypeBinding p : m.getParameterTypes()) all.append(signature(p)); return all.append(")").append(m.isConstructor() ? "V" : signature(m.getReturnType())).toString(); }
  private static String signature(ITypeBinding t) { ITypeBinding own = t.getErasure(); return own.isPrimitive() ? own.getBinaryName() : own.isArray() ? own.getBinaryName().replace('.', '/') : "L" + own.getBinaryName().replace('.', '/') + ";"; }
}
