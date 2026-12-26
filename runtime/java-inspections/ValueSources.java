import java.lang.ref.SoftReference;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.jdt.core.JavaCore;
import org.eclipse.jdt.core.dom.*;

/** The code behind methods and fields of other files. It is read without looking up its names, so it costs little. */
final class ValueSources {
  private ValueSources() {}
  private static final class Kept { final long time; SoftReference<CompilationUnit> unit; Kept(long time) { this.time = time; } }
  private static final Map<String, Kept> UNITS = new HashMap<>(); private static final int MOST = 2_000_000; private static Field own;

  /** The file that declares a type, null for one of a library. The compiler knows it, its public interface doesn't tell. */
  private static String file(ITypeBinding t) {
    try { if (own == null) { Field f = t.getClass().getDeclaredField("binding"); f.setAccessible(true); own = f; } return own.get(t) instanceof org.eclipse.jdt.internal.compiler.lookup.SourceTypeBinding s && s.getFileName() != null ? new String(s.getFileName()) : null; } catch (ReflectiveOperationException | RuntimeException e) { return null; }
  }
  private static synchronized CompilationUnit unit(String file) {
    try {
      Path path = Path.of(file); long time = Files.getLastModifiedTime(path).toMillis(); Kept kept = UNITS.get(file); if (kept != null && kept.time == time) { if (kept.unit == null) return null; CompilationUnit u = kept.unit.get(); if (u != null) return u; }
      kept = new Kept(time); UNITS.put(file, kept); if (Files.size(path) > MOST) return null; ASTParser parser = ASTParser.newParser(AST.getJLSLatest()); Map<String, String> options = JavaCore.getDefaultOptions(); JavaCore.setComplianceOptions(JavaCore.latestSupportedJavaVersion(), options); parser.setCompilerOptions(options); parser.setSource(Files.readString(path).toCharArray());
      CompilationUnit u = (CompilationUnit) parser.createAST(null); kept.unit = new SoftReference<>(u); return u;
    } catch (java.io.IOException | RuntimeException e) { return null; }
  }
  static AbstractTypeDeclaration type(ITypeBinding t) {
    t = t.getTypeDeclaration(); if (!t.isFromSource() || t.isAnonymous() || t.isLocal() || t.isArray() || t.isTypeVariable()) return null; ITypeBinding outer = t.getDeclaringClass(); List<?> all; if (outer != null) { AbstractTypeDeclaration in = type(outer); if (in == null) return null; all = in.bodyDeclarations(); } else { String file = file(t); CompilationUnit u = file == null ? null : unit(file); if (u == null) return null; all = u.types(); }
    for (Object o : all) if (o instanceof AbstractTypeDeclaration d && d.getName().getIdentifier().equals(t.getErasure().getName())) return d; return null;
  }
  private static String name(Type t) { return t instanceof SimpleType s ? Common.last(s.getName()) : t instanceof ParameterizedType p ? name(p.getType()) : t instanceof ArrayType a ? name(a.getElementType()) + "[]".repeat(a.getDimensions()) : t instanceof QualifiedType q ? q.getName().getIdentifier() : t instanceof NameQualifiedType q ? q.getName().getIdentifier() : String.valueOf(t); }
  static MethodDeclaration method(IMethodBinding m) {
    AbstractTypeDeclaration t = m.getDeclaringClass() == null ? null : type(m.getDeclaringClass()); if (t == null) return null; ITypeBinding[] want = m.getParameterTypes(); MethodDeclaration found = null; int n = 0;
    for (Object o : t.bodyDeclarations()) if (o instanceof MethodDeclaration d && d.getName().getIdentifier().equals(m.getName()) && d.isConstructor() == m.isConstructor() && d.parameters().size() == want.length) {
      boolean fits = true; for (int i = 0; i < want.length; i++) { SingleVariableDeclaration p = (SingleVariableDeclaration) d.parameters().get(i); String name = name(p.getType()) + "[]".repeat(p.getExtraDimensions() + (p.isVarargs() ? 1 : 0)), own = want[i].isTypeVariable() ? want[i].getName() : want[i].getErasure().getName(); fits &= name.equals(own) || want[i].isCapture(); } if (fits) { found = d; n++; }
    }
    return n == 1 ? found : null;
  }
  static VariableDeclarationFragment field(IVariableBinding v) {
    AbstractTypeDeclaration t = v.getDeclaringClass() == null ? null : type(v.getDeclaringClass()); if (t == null) return null; for (Object o : t.bodyDeclarations()) if (o instanceof FieldDeclaration d) for (Object f : d.fragments()) if (((VariableDeclarationFragment) f).getName().getIdentifier().equals(v.getName())) return (VariableDeclarationFragment) f; return null;
  }
}
