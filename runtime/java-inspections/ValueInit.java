import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Fields that promise to hold something, and still hold nothing when their object is made. */
final class ValueInit {
  private static final String ID = "NotNullFieldNotInitialized"; private final Report r; private FlowCode code;
  ValueInit(Report r) { this.r = r; }

  void field(FieldDeclaration d) {
    if (!r.on(ID) || d.getType() instanceof PrimitiveType || d.getParent() instanceof TypeDeclaration t && t.isInterface() || d.getParent() instanceof AnnotationTypeDeclaration) return; List<Annotation> all = ValueMarks.of(d.modifiers(), d.getType()); Annotation said = ValueMarks.deciding(d.modifiers(), d.getType()), never = said != null && ValueMarks.isNever(said) ? said : null; boolean isMarked = said == null && ValueMarks.isMarked(d); if (never == null && !isMarked || isFilled(d, all)) return;
    ASTNode in = d.getParent(); boolean isStatic = Modifier.isStatic(d.getModifiers()); for (Object o : d.fragments()) {
      VariableDeclarationFragment f = (VariableDeclarationFragment) o; IVariableBinding v = f.resolveBinding(); if (f.getInitializer() != null || v == null || isGiven(in, v, isStatic)) continue;
      Report.Problem p = r.add(ID, isMarked ? f.getName() : never, "'" + v.getName() + "' must not be null, but nothing gives it a value"); if (!isMarked) { ValueMarks.remove(r, p, "Remove non-null annotation", never); p = p.other(); }
      String value = value(v.getType()); if (!isStatic && in instanceof AbstractTypeDeclaration type && construct(p, type, v, value)) p = p.other(); p.fix("Initialize variable", Code.end(f), Code.end(f), " = " + value);
    }
  }
  /** What a field of a type can begin with. Null is no good value, but it leads to the place where a better one is missing. */
  private String value(ITypeBinding t) {
    if (t.isArray()) return "new " + FlowCode.type(t.getElementType().getErasure()) + "[0]" + "[]".repeat(t.getDimensions() - 1); String name = Code.name(t), empty = r.level < 9 ? "~java.util.Collections.empty" : null;
    return switch (name) {
      case "java.lang.String" -> "\"\""; case "java.lang.Integer", "java.lang.Short", "java.lang.Byte" -> "0"; case "java.lang.Long" -> "0L"; case "java.lang.Double" -> "0.0"; case "java.lang.Float" -> "0f";
      case "java.util.List", "java.util.Collection" -> empty != null ? empty + "List()" : "~java.util.List.of()"; case "java.util.Set" -> empty != null ? empty + "Set()" : "~java.util.Set.of()"; case "java.util.Map" -> empty != null ? empty + "Map()" : "~java.util.Map.of()";
      case "java.util.Optional", "java.util.OptionalInt", "java.util.OptionalLong", "java.util.OptionalDouble", "java.util.stream.Stream", "java.util.stream.IntStream", "java.util.stream.LongStream", "java.util.stream.DoubleStream" -> "~" + name + ".empty()"; default -> "null";
    };
  }
  /** Gives the value in every constructor that never touches the field, or in a new one. */
  private boolean construct(Report.Problem p, AbstractTypeDeclaration in, IVariableBinding v, String value) {
    String title = "Initialize in constructor", name = v.getName(); List<MethodDeclaration> all = constructors(in); if (code == null) code = new FlowCode(r); boolean isDone = false;
    if (all.isEmpty()) {
      ASTNode first = null, last = null; for (Object o : in.bodyDeclarations()) { last = (ASTNode) o; if (o instanceof MethodDeclaration || o instanceof AbstractTypeDeclaration) { first = last; break; } } if (in instanceof RecordDeclaration || last == null) return false;
      int at = first == null ? code.tail(last) : first.getStartPosition(); String line = r.line(last.getStartPosition()), how = in instanceof EnumDeclaration ? "" : Common.access(in.getModifiers()), text = how + in.getName().getIdentifier() + "() {" + line + code.step(last.getStartPosition()) + name + " = " + value + ";" + line + "}"; p.fix(title, at, at, first == null ? "\n" + line + text : text + "\n" + line); return true;
    }
    for (MethodDeclaration m : all) {
      List<?> body = m.getBody().statements(); if (isOther(m) || Common.isWrittenIn(m.getBody(), v)) continue; Statement end = body.isEmpty() ? null : (Statement) body.get(body.size() - 1); if (end instanceof ThrowStatement) continue; int at = end instanceof ReturnStatement ? end.getStartPosition() : end == null ? m.getBody().getStartPosition() + 1 : Code.end(end);
      boolean isHidden = m.parameters().stream().anyMatch(o -> ((VariableDeclaration) o).getName().getIdentifier().equals(name)); String line = r.line(m.getStartPosition()), set = (isHidden || isNamed(m.getBody(), name) ? "this." : "") + name + " = " + value + ";", before = line + code.step(m.getStartPosition()); p.fix(title, at, at, end instanceof ReturnStatement ? set + before : before + set + (r.text(at, Code.end(m)).strip().equals("}") && r.text(at, Code.end(m)).indexOf('\n') < 0 ? line : "")); isDone = true;
    }
    return isDone;
  }
  /** Whether a variable of the constructor itself has the same name. */
  private static boolean isNamed(Block b, String name) { boolean[] found = { false }; b.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { found[0] |= n instanceof VariableDeclaration d && d.getName().getIdentifier().equals(name); } }); return found[0]; }

  // ---- who gives the field its value
  private static List<MethodDeclaration> constructors(ASTNode in) { List<MethodDeclaration> all = new ArrayList<>(); if (in instanceof AbstractTypeDeclaration t) for (Object o : t.bodyDeclarations()) if (o instanceof MethodDeclaration m && m.isConstructor() && m.getBody() != null) all.add(m); return all; }
  private static boolean isOther(MethodDeclaration m) { return !m.getBody().statements().isEmpty() && m.getBody().statements().get(0) instanceof ConstructorInvocation; }
  private static List<?> members(ASTNode in) { return in instanceof AbstractTypeDeclaration t ? t.bodyDeclarations() : ((AnonymousClassDeclaration) in).bodyDeclarations(); }
  private boolean isGiven(ASTNode in, IVariableBinding v, boolean isStatic) {
    for (Object o : members(in)) if (o instanceof Initializer i && Modifier.isStatic(i.getModifiers()) == isStatic && gives(i.getBody(), v, null)) return true; if (isStatic) return false; if (!r.on(ID + ".!IGNORE_FIELDS_WRITTEN_IN_SETUP")) for (Object o : members(in)) if (o instanceof MethodDeclaration m && isSetUp(m) && gives(m.getBody(), v, null)) return true;
    List<MethodDeclaration> all = constructors(in); return !all.isEmpty() && all.stream().allMatch(m -> isOther(m) || gives(m.getBody(), v, in));
  }
  /** A method that runs before each test. */
  private static boolean isSetUp(MethodDeclaration m) {
    IMethodBinding b = m.resolveBinding(); if (b == null || m.getBody() == null || !(m.getParent() instanceof TypeDeclaration t)) return false; boolean isOpen = Modifier.isPublic(t.getModifiers());
    return isOpen && Code.hasAnnotation(b, "org.junit.Before") || Code.hasAnnotation(b, "org.junit.jupiter.api.BeforeEach") && (t.isPackageMemberTypeDeclaration() || !Modifier.isStatic(t.getModifiers())) || Code.hasAnnotation(b, "org.testng.annotations.BeforeMethod") || isOpen && m.getName().getIdentifier().equals("setUp") && m.parameters().isEmpty() && Code.isA(b.getDeclaringClass(), "junit.framework.TestCase");
  }
  private static final Set<String> FIELD = Set.of("Inject", "Resource", "Autowired", "Setter", "With"), ALL = Set.of("Data", "Value", "Builder", "SuperBuilder"), OWN = Set.of("AllArgsConstructor", "RequiredArgsConstructor", "Setter", "With");
  /** Something writes the field that no code shows: a framework, or code that is made from an annotation. */
  private boolean isFilled(FieldDeclaration d, List<Annotation> all) {
    if (r.on(ID + ".!IGNORE_IMPLICITLY_WRITTEN_FIELDS")) return false; if (all.stream().anyMatch(a -> FIELD.contains(ValueMarks.name(a)))) return true; boolean isStatic = Modifier.isStatic(d.getModifiers());
    if (d.getParent() instanceof AbstractTypeDeclaration t) for (Object o : t.modifiers()) if (o instanceof Annotation a && a.resolveAnnotationBinding() != null && a.resolveAnnotationBinding().getAnnotationType() != null && a.resolveAnnotationBinding().getAnnotationType().getQualifiedName().startsWith("lombok.") && (ALL.contains(ValueMarks.name(a)) || !isStatic && OWN.contains(ValueMarks.name(a)))) return true; return false;
  }

  /** Whether code has surely written a field when it comes to its end. in: the class whose own methods count too, when they are called. */
  private static boolean gives(Block code, IVariableBinding v, ASTNode in) { Walk w = new Walk(v, in); Boolean end = w.run(code, false); return !w.isLeft && !Boolean.FALSE.equals(end); }
  /** Goes through statements: true when the field is written, null when nobody gets to the end. */
  private static final class Walk {
    private final IVariableBinding v; private final ASTNode in; boolean isLeft; private List<Boolean> breaks = new ArrayList<>();
    Walk(IVariableBinding v, ASTNode in) { this.v = v; this.in = in; }
    private static Boolean both(Boolean a, Boolean b) { return a == null ? b : b == null ? a : (Boolean) (a && b); }
    private static Boolean all(Collection<Boolean> all) { Boolean out = null; for (Boolean b : all) out = both(out, b); return out; }
    private Boolean list(List<?> all, Boolean now) { for (Object s : all) { if (now == null) return null; now = run((Statement) s, now); } return now; }
    private Boolean loop(Statement body, boolean now, boolean isEndless) { List<Boolean> up = breaks; breaks = new ArrayList<>(); run(body, now); Boolean left = all(breaks); breaks = up; return isEndless ? left : (Boolean) now; }
    Boolean run(Statement s, boolean now) {
      return switch (s) {
        case Block b -> list(b.statements(), now);
        case IfStatement i -> { boolean asked = now || writes(i.getExpression()); yield both(run(i.getThenStatement(), asked), i.getElseStatement() == null ? asked : run(i.getElseStatement(), asked)); }
        case ReturnStatement x -> { isLeft |= !(now || writes(x.getExpression())); yield null; }
        case ThrowStatement x -> null; case ContinueStatement x -> null; case BreakStatement x -> { breaks.add(now); yield null; }
        case WhileStatement w -> loop(w.getBody(), now || writes(w.getExpression()), Common.isAlways(w.getExpression()));
        case ForStatement f -> loop(f.getBody(), now || f.initializers().stream().anyMatch(o -> writes((ASTNode) o)) || writes(f.getExpression()), f.getExpression() == null || Common.isAlways(f.getExpression()));
        case EnhancedForStatement f -> loop(f.getBody(), now || writes(f.getExpression()), false);
        case DoStatement d -> { List<Boolean> up = breaks; breaks = new ArrayList<>(); Boolean end = run(d.getBody(), now); if (end != null) end = end || writes(d.getExpression()); end = both(end, all(breaks)); breaks = up; yield end; }
        case LabeledStatement l -> { List<Boolean> up = breaks; breaks = new ArrayList<>(); Boolean end = both(run(l.getBody(), now), all(breaks)); breaks = up; yield end; }
        case SynchronizedStatement y -> run(y.getBody(), now || writes(y.getExpression()));
        case TryStatement t -> { boolean first = now || t.resources().stream().anyMatch(o -> writes((ASTNode) o)); Boolean end = run(t.getBody(), first); for (Object c : t.catchClauses()) end = both(end, run(((CatchClause) c).getBody(), now)); if (t.getFinally() == null) yield end; Boolean last = run(t.getFinally(), now); yield last == null ? null : last ? Boolean.TRUE : end; }
        case SwitchStatement w -> { boolean start = now || writes(w.getExpression()), isWhole = false; List<Boolean> up = breaks; breaks = new ArrayList<>(); Boolean at = null; for (Object o : w.statements()) { if (o instanceof SwitchCase c) { isWhole |= c.isDefault(); if (c.isSwitchLabeledRule() && at != null) breaks.add(at); at = both(at, start); if (c.isSwitchLabeledRule()) at = start; } else if (at != null) at = run((Statement) o, at); } Boolean end = both(at, all(breaks)); breaks = up; yield isWhole ? end : both(end, start); }
        default -> now || writes(s);
      };
    }
    /** Whether an expression surely writes the field. What only runs sometimes does not count. */
    private boolean writes(ASTNode e) {
      if (e == null) return false; boolean[] found = { false }; e.accept(new ASTVisitor() {
        private boolean some(Expression first) { first.accept(this); return false; }
        @Override public boolean visit(LambdaExpression n) { return false; } @Override public boolean visit(AnonymousClassDeclaration n) { return false; } @Override public boolean visit(TypeDeclarationStatement n) { return false; } @Override public boolean visit(SwitchExpression n) { return some(n.getExpression()); }
        @Override public boolean visit(ConditionalExpression n) { found[0] |= writes(n.getThenExpression()) && writes(n.getElseExpression()); return some(n.getExpression()); }
        @Override public boolean visit(InfixExpression n) { return n.getOperator() == InfixExpression.Operator.CONDITIONAL_AND || n.getOperator() == InfixExpression.Operator.CONDITIONAL_OR ? some(n.getLeftOperand()) : true; }
        @Override public boolean visit(Assignment n) { Expression to = Code.bare(n.getLeftHandSide()); found[0] |= (to instanceof SimpleName || to instanceof FieldAccess f && f.getExpression() instanceof ThisExpression) && Code.variable(to) instanceof IVariableBinding x && x.getVariableDeclaration().isEqualTo(v); return true; }
        @Override public boolean visit(MethodInvocation n) { if (in != null && n.getParent() instanceof ExpressionStatement x && x.getParent() instanceof Block b && b.getParent() instanceof MethodDeclaration && (n.getExpression() == null || n.getExpression() instanceof ThisExpression) && Code.method(n) instanceof IMethodBinding m) for (Object o : members(in)) if (o instanceof MethodDeclaration d && d.getBody() != null && d.resolveBinding() != null && d.resolveBinding().isEqualTo(m.getMethodDeclaration())) found[0] |= gives(d.getBody(), v, null); return true; }
      }); return found[0];
    }
  }
}
