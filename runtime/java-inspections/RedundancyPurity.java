import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Expressions that give the same value twice and do nothing else. */
final class RedundancyPurity {
  private final CompilationUnit unit; private final Map<IMethodBinding, Boolean> known = new HashMap<>();
  RedundancyPurity(CompilationUnit unit) { this.unit = unit; }

  private static final Set<String> VALUES = Set.of("java.lang.String", "java.lang.Math", "java.lang.StrictMath", "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte", "java.lang.Character", "java.lang.Boolean", "java.lang.Double", "java.lang.Float");
  // The original doesn't count these, though most of them only read as well.
  private static final Pattern OTHERS = Pattern.compile("random|(?:lastI|i)ndexOf|getChars|intern|join|repeat|concat|codePoint(?:Count|Before)|offsetByCodePoints|copyValueOf|chars|codePoints|lines|toChars|getName|getType|getNumericValue|digit|clamp|to(?:Hex|Octal|Binary)String|parseUnsigned\\w*|\\w+Exact");
  /** Calls of other classes that only read: a class, or the package of some, and the names of the methods. */
  private static final List<Map.Entry<String, Pattern>> READS = List.of(
    of("java.time.LocalDate", "of|parse|until|toString|hashCode|lengthOfMonth"), of("java.time.LocalTime", "plus\\w*|minus\\w*"), of("java.time.DayOfWeek", "plus|minus"), of("java.time.Month", "plus|minus"),
    of("java.time.", "get(?!Month$|DayOfWeek$)\\w*|is\\w+|lengthOfYear|length|(?:min|max)Length|toLocal\\w+|to\\w+Of(?:Day|Year)|to\\w+Part|toDays|toEpochDay|toTotalMonths"),
    of("java.math.", "(?!hashCode$|toString$)\\w+"), of("java.util.ArrayList", "get\\w*"), of("java.util.List", "get\\w*|reversed"), of("java.util.Map.Entry", "getKey|getValue"), of("java.util.BitSet", "get|length|size|cardinality|(?:next|previous)\\w+"), of("java.util.regex.Matcher", "group|groupCount"), of("java.util.regex.Pattern", "flags|pattern|toString"),
    of("java.util.Collections", "min|max|frequency|nCopies|(?:unmodifiable|synchronized|empty|singleton)\\w*"), of("java.util.Arrays", "asList|binarySearch|copyOf|toString"), of("java.util.Objects", "toString"), of("java.util.Comparator", "compare"), of("java.util.Optional", "orElse"), of("java.util.OptionalInt", "orElse"), of("java.util.OptionalLong", "orElse"), of("java.util.OptionalDouble", "orElse"),
    of("java.util.UUID", "get\\w+|hashCode|variant|version|toString"), of("java.util.Locale", "get(?!Default|Available)\\w+|to\\w+"), of("java.util.Currency", "getDefaultFractionDigits"), of("java.util.Date", "getTime"), of("java.util.StringJoiner", "length"), of("java.nio.Buffer", "remaining|position|limit|capacity"), of("java.net.URI", "get\\w+"), of("java.net.URL", "get(?!Content)\\w+"),
    of("java.io.File", "getName|getPath|getParent|getAbsolutePath"), of("java.nio.file.Path", "getNameCount|getFileName|getParent|toString"), of("java.lang.Class", "get(?!Enum|Resource)\\w+"), of("java.lang.Package", "getName"), of("java.lang.reflect.", "getName|getModifiers|getParameterCount"), of("java.lang.Enum", "name|ordinal"), of("java.lang.StackTraceElement", "get\\w+"),
    of("java.lang.Throwable", "getMessage"), of("java.lang.Thread", "getId|threadId|getStackTrace"), of("java.text.SimpleDateFormat", "toPattern"), of("java.lang.Object", "getClass"), of("java.lang.System", "lineSeparator"));
  /** More of them that count in the body of a method, though not in a comparison itself, mostly because they can throw. */
  private static final List<Map.Entry<String, Pattern>> INSIDE = List.of(
    of("java.util.LinkedList", "get|getFirst|getLast|element|reversed"), of("java.util.Deque", "getFirst|getLast|element|reversed"), of("java.util.TreeSet", "first|last|comparator|headSet|tailSet|descendingSet"), of("java.util.TreeMap", "firstEntry|lastEntry"), of("java.util.regex.Matcher", "hitEnd"), of("java.util.Collections", "reverseOrder|disjoint"), of("java.util.Arrays", "equals|deepEquals"),
    of("java.util.Objects", "equals|isNull|nonNull|requireNonNull(?:Else)?"), of("java.util.Optional", "get|orElseThrow|stream|toString|isPresent|isEmpty"), of("java.io.File", "getParentFile|getAbsoluteFile|isAbsolute|toPath"), of("java.nio.file.Path", "getRoot|toFile|toAbsolutePath|normalize|resolve|isAbsolute|startsWith|endsWith"), of("java.lang.Class", "is(?:Interface|Array|Instance|AssignableFrom|Enum|Primitive)"), of("java.lang.Thread", "currentThread"));
  /** Classes whose objects can be made without a trace. The original doesn't count others of these packages. */
  private static final Pattern MADE = Pattern.compile("java\\.lang\\.(?:Object|String(?:Builder|Buffer)?|Integer|Long|Short|Byte|Character|Boolean|Double|Float|ref\\.WeakReference)|java\\.math\\.Big\\w+|java\\.io\\.(?:File|String(?:Reader|Writer)|ByteArrayInputStream)|java\\.awt\\.(?:Point|Dimension|Color|Insets)"
    + "|java\\.util\\.(?:ArrayList|LinkedList|Vector|Stack|ArrayDeque|(?:Linked|Tree)?Hash(?:Map|Set)|Tree(?:Map|Set)|Hashtable|IdentityHashMap|WeakHashMap|BitSet|Date|UUID|AbstractMap\\.SimpleEntry|zip\\.CRC32|concurrent\\.(?:atomic\\.\\w+|ConcurrentHashMap|ConcurrentLinkedQueue|CopyOnWriteArrayList|CompletableFuture|locks\\.ReentrantLock))");
  private static Map.Entry<String, Pattern> of(String type, String names) { return Map.entry(type, Pattern.compile(names)); }

  /** Whether a call only reads. */
  boolean isPure(MethodInvocation m) { return isPure(m.resolveMethodBinding(), false); }
  private boolean isPure(IMethodBinding b, boolean isInside) {
    if (b == null) return false; ITypeBinding in = b.getDeclaringClass(); String type = Code.name(in), name = b.getName(); ITypeBinding[] given = b.getParameterTypes(); int count = given.length;
    if (VALUES.contains(type)) return !OTHERS.matcher(name).matches() && !(name.equals("toString") && count > 0 && !type.equals("java.lang.Boolean")) && !(type.equals("java.lang.Character") && name.matches("to(?:Upper|Lower)Case|is(?!\\w*Surrogate|ISOControl|\\w+CodePoint)\\w+")) && !(name.equals("valueOf") && !type.equals("java.lang.String") && Code.is(given[0], "java.lang.String"));
    if (count == 0 && (name.equals("size") || name.equals("isEmpty")) && (Code.isA(in, "java.util.Collection") || Code.isA(in, "java.util.Map")) || name.matches("length|charAt|subSequence") && Code.isA(in, "java.lang.CharSequence")) return true;
    if (count == 0 && (name.matches("keySet|values|entrySet") && Code.isA(in, "java.util.Map") || (name.equals("toArray") || isInside && name.matches("stream|parallelStream|spliterator")) && Code.isA(in, "java.util.Collection") || name.matches("peek(?:First|Last)?") && Code.isA(in, "java.util.Queue"))) return true; if (count == 1 && (name.equals("compareTo") && type.startsWith("java.") || isInside && (name.equals("equals") && type.startsWith("java.") || name.matches("contains(?:All)?") && Code.isA(in, "java.util.Collection") || name.matches("contains(?:Key|Value)") && Code.isA(in, "java.util.Map"))) || !isInside && name.equals("toString") && type.equals("java.lang.Enum")) return true;
    if (Modifier.isStatic(b.getModifiers()) && (name.equals("of") || name.equals("copyOf")) && Code.is(in, "java.util.List", "java.util.Set", "java.util.Map") || count == 0 && (name.equals("toString") || name.equals("capacity") && type.endsWith("Buffer")) && Code.is(in, "java.lang.StringBuilder", "java.lang.StringBuffer")) return true;
    return isAmong(READS, type, name) || isInside && isAmong(INSIDE, type, name) || isOwn(b.getMethodDeclaration());
  }
  private static boolean isAmong(List<Map.Entry<String, Pattern>> all, String type, String name) { for (Map.Entry<String, Pattern> one : all) if ((one.getKey().endsWith(".") ? type.startsWith(one.getKey()) && type.indexOf('.', one.getKey().length()) < 0 : type.equals(one.getKey())) && one.getValue().matcher(name).matches()) return true; return false; }
  /** Whether a method of this file only reads: one that gives back a field, or one that no other class replaces and that changes nothing but its own variables. */
  private boolean isOwn(IMethodBinding b) {
    if (known.containsKey(b)) return known.get(b); int flags = b.getModifiers(); ITypeBinding in = b.getDeclaringClass(); boolean isFixed = Modifier.isStatic(flags) || Modifier.isPrivate(flags) || Modifier.isFinal(flags) || Modifier.isFinal(in.getModifiers()) || in.isRecord() || isLast(in);
    if (!(unit.findDeclaringNode(b) instanceof MethodDeclaration d)) { if (in.isRecord() && b.getParameterTypes().length == 0) for (IVariableBinding v : in.getDeclaredFields()) if (!Modifier.isStatic(v.getModifiers()) && v.getName().equals(b.getName())) return true; return false; }
    if (d.getBody() == null) return false; Expression only = Code.only(d.getBody()) instanceof ReturnStatement r ? r.getExpression() : null; IVariableBinding field = Code.own(only); if (!isFixed) return field != null && field.isField() && b.getParameterTypes().length == 0 && !field.getType().isArray() || isAsAbove(b, in);
    known.put(b, true); boolean pure = !(field != null && Modifier.isVolatile(field.getModifiers())) && isPure(d.getBody(), true); known.put(b, pure); return pure;
  }
  /** Whether no class can replace a method of this one, or none does in the only file that could. */
  private boolean isLast(ITypeBinding type) {
    if (type.isAnonymous()) return true; if (!type.isEnum() && !type.isLocal() && !Modifier.isPrivate(type.getModifiers())) return false; boolean[] found = { false };
    unit.accept(new ASTVisitor() { @Override public void preVisit(ASTNode n) { ITypeBinding one = n instanceof AbstractTypeDeclaration t ? t.resolveBinding() : n instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; found[0] |= one != null && one.getTypeDeclaration() != type.getTypeDeclaration() && one.getErasure().isSubTypeCompatible(type.getErasure()); } }); return !found[0];
  }
  /** Whether a method does what one of the library asks for that only reads: compareTo of any class counts as if it did. */
  private boolean isAsAbove(IMethodBinding b, ITypeBinding in) {
    if (in == null) return false; if (!in.isFromSource() && !Code.is(in, "java.lang.Throwable")) for (IMethodBinding one : in.getErasure().getDeclaredMethods()) if (b.overrides(one) && isPure(one, false)) return true;
    for (ITypeBinding one : in.getInterfaces()) if (isAsAbove(b, one)) return true; return isAsAbove(b, in.getSuperclass());
  }
  /** Whether a constructor does nothing but fill the new object. */
  private boolean isMade(IMethodBinding b) {
    if (b == null) return false; ITypeBinding type = b.getDeclaringClass(), above = type.getSuperclass(); String name = Code.name(type); ITypeBinding[] given = b.getParameterTypes();
    if (MADE.matcher(name).matches()) return !(given.length > 0 && (given[0].isArray() && name.equals("java.lang.String") && given[0].getComponentType().getName().equals("char") || name.equals("java.util.BitSet")));
    b = b.getMethodDeclaration(); if (known.containsKey(b)) return known.get(b); boolean plain = above == null || Code.is(above, "java.lang.Object"); if (!type.isFromSource() || type.isEnum()) return false;
    ASTNode node = unit.findDeclaringNode(b), own = unit.findDeclaringNode(type.getTypeDeclaration()); if (!(own instanceof TypeDeclaration || own instanceof RecordDeclaration || own instanceof AnonymousClassDeclaration)) return false;
    for (Object item : own instanceof AnonymousClassDeclaration a ? a.bodyDeclarations() : ((AbstractTypeDeclaration) own).bodyDeclarations()) if (item instanceof BodyDeclaration part && !Modifier.isStatic(part.getModifiers()) && (part instanceof Initializer || part instanceof FieldDeclaration f && f.fragments().stream().anyMatch(d -> acts(((VariableDeclaration) d).getInitializer())))) return false;
    if (!(node instanceof MethodDeclaration d)) return !type.isRecord() && (plain || java.util.Arrays.stream(above.getDeclaredMethods()).anyMatch(m -> m.isConstructor() && m.getParameterTypes().length == 0 && isMade(m) && (m.isDefaultConstructor() || !above.isFromSource() || own instanceof AnonymousClassDeclaration)));
    if (!plain && !type.isRecord()) return false; known.put(b, true); boolean pure = isPure(d.getBody(), true); known.put(b, pure); return pure;
  }
  private static boolean acts(Object e) {
    boolean[] acts = { false }; if (e != null) ((ASTNode) e).accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { acts[0] |= n instanceof MethodInvocation || n instanceof ClassInstanceCreation || n instanceof SuperMethodInvocation || n instanceof Assignment || n instanceof PostfixExpression || n instanceof PrefixExpression p && (p.getOperator() == PrefixExpression.Operator.INCREMENT || p.getOperator() == PrefixExpression.Operator.DECREMENT); return !acts[0]; } }); return acts[0];
  }
  boolean isPure(Expression e) { return e == null || isPure(e, false); }
  /** In a method, its own variables can change, and the elements of an array it makes; in a constructor, the fields of the new object. */
  boolean isPure(ASTNode of, boolean isMethod) {
    boolean[] pure = { true }; int[] calls = { 0 };
    of.accept(new ASTVisitor() {
      /** The original gives a method up at its second call, whatever that is. */
      private boolean call(boolean isPure) { return isPure && (!isMethod || ++calls[0] == 1) || not(); }
      private boolean not() { pure[0] = false; return false; }
      private boolean set(Expression to) {
        if (!isMethod) return not(); to = Code.bare(to); if (to instanceof ArrayAccess part) return Code.bare(part.getArray()) instanceof SimpleName s && s.resolveBinding() instanceof IVariableBinding v && !v.isField() && !v.isParameter() && isArray(v) || not();
        IVariableBinding v = Code.own(to); return v != null && (!v.isField() || of.getParent() instanceof MethodDeclaration d && d.isConstructor() && !Modifier.isStatic(v.getModifiers()) && v.getDeclaringClass().isEqualTo(d.resolveBinding().getDeclaringClass())) || not();
      }
      /** Whether a variable only gets arrays that are made without their elements. */
      private boolean isArray(IVariableBinding v) {
        boolean[] made = { true }; of.accept(new ASTVisitor() {
          private void look(Expression e) { made[0] &= Code.bare(e) instanceof ArrayCreation a && a.getInitializer() == null; }
          @Override public boolean visit(VariableDeclarationFragment d) { if (d.getInitializer() != null && v.isEqualTo(d.resolveBinding())) look(d.getInitializer()); return true; }
          @Override public boolean visit(Assignment a) { if (v.isEqualTo(Code.variable(a.getLeftHandSide()))) look(a.getRightHandSide()); return true; }
        }); return made[0];
      }
      @Override public boolean preVisit2(ASTNode n) { return pure[0]; }
      @Override public boolean visit(Assignment n) { return set(n.getLeftHandSide()); } @Override public boolean visit(PostfixExpression n) { return set(n.getOperand()); }
      @Override public boolean visit(PrefixExpression n) { return n.getOperator() != PrefixExpression.Operator.INCREMENT && n.getOperator() != PrefixExpression.Operator.DECREMENT || set(n.getOperand()); }
      @Override public boolean visit(MethodInvocation n) { return call(isPure(n.resolveMethodBinding(), isMethod)); } @Override public boolean visit(SuperMethodInvocation n) { return not(); }
      @Override public boolean visit(ClassInstanceCreation n) { return call(isMade(n.resolveConstructorBinding()) && (isMethod || n.getAnonymousClassDeclaration() == null)); }
      @Override public boolean visit(ConstructorInvocation n) { return call(isMade(n.resolveConstructorBinding())); } @Override public boolean visit(SuperConstructorInvocation n) { return not(); }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
      @Override public boolean visit(LambdaExpression n) { return !isMethod && not(); } @Override public boolean visit(SwitchExpression n) { return isMethod || not(); } @Override public boolean visit(ThrowStatement n) { return not(); } @Override public boolean visit(TypeDeclarationStatement n) { return false; }
    });
    return pure[0];
  }
}
