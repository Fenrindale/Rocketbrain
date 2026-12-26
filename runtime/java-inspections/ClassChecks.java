import java.util.List;
import org.eclipse.jdt.core.dom.*;

/** Inspections about classes and their members: structure, access, threads, serialization, reflection. */
final class ClassChecks extends ASTVisitor {
  private final List<ASTVisitor> parts;
  ClassChecks(Report r) { parts = List.of(new ClassShapes(r), new ClassCloning(r), new ClassSuper(r), new ClassThreads(r), new ClassUpdaters(r), new ClassStart(r), new ClassSerial(r), new ClassErrors(r), new ClassScopes(r), new ClassNaming(r), new ClassTexts(r), new ClassComments(r), new ClassReflection(r), new ClassHandles(r)); }
  /** Each part goes over the file by itself, so that trouble in one of them costs nothing of the others. */
  @Override public boolean visit(CompilationUnit n) { for (ASTVisitor part : parts) Checks.look(n, part); return false; }
}
