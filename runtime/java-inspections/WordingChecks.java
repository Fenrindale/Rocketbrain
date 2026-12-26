import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Inspections about expressions, annotations and names that can be written another way. */
final class WordingChecks extends ASTVisitor {
  private final Report r;
  private final WordingFlow flow; private final WordingNull guards;
  private final boolean parentheses, order, modifiers, anywhere, simple, spaces, permits, diamonds;
  WordingChecks(Report report) { r = report; flow = new WordingFlow(r); guards = r.on("ObjectsEqualsCanBeSimplified", "UnnecessaryToStringCall") ? new WordingNull(r, flow) : null; parentheses = r.on("UnnecessaryParentheses"); order = r.on("UnclearBinaryExpression"); modifiers = r.on("MissortedModifiers"); anywhere = r.on("MissortedModifiers.!m_requireAnnotationsFirst"); simple = r.on("SimplifiableAnnotation"); spaces = r.on("EscapedSpace"); permits = r.on("FillPermitsList"); diamonds = r.on("DiamondCanBeReplacedWithExplicitTypeArguments"); }

  @Override public boolean visit(CompilationUnit n) { if (r.on("UnnecessaryFullyQualifiedName", "UnnecessarilyQualifiedInnerClassAccess")) n.accept(new WordingNames(r)); if (r.on("ConstantExpression")) n.accept(new WordingConstants(r, flow)); return true; }
  @Override public boolean visit(StringLiteral n) { if (spaces) new WordingText(r).spaces(n); return true; }
  @Override public boolean visit(CharacterLiteral n) { if (spaces) new WordingText(r).spaces(n); return true; }
  @Override public boolean visit(TextBlock n) { WordingText text = new WordingText(r); if (spaces) text.spaces(n); if (r.on("TrailingWhitespacesInTextBlock")) text.trailing(n); return true; }

  @Override public boolean visit(MethodInvocation n) { if (guards != null) guards.call(n); return true; }

  // ---- Parentheses

  private static final Pattern COMMENT = Pattern.compile("//.*|/\\*(?s:.*?)\\*/");

  @Override public boolean visit(ParenthesizedExpression n) { unclear(n); if (parentheses) unneeded(n); return true; }
  private void unneeded(ParenthesizedExpression n) {
    if (n.getParent() instanceof ParenthesizedExpression) return;
    Expression inner = Code.bare(n); boolean needed = WordingOperators.isNeeded(n, inner); if (needed && (n.getExpression() == inner || n.getLocationInParent() == ArrayAccess.ARRAY_PROPERTY)) return;
    if (r.on("UnnecessaryParentheses.ignoreClarifyingParentheses") && n.getExpression() == inner && WordingOperators.isClarifying(n, inner)) return;
    if (r.on("UnnecessaryParentheses.ignoreParenthesesOnConditionals") && n.getLocationInParent() == ConditionalExpression.EXPRESSION_PROPERTY) return;
    Report.Problem p = r.add("UnnecessaryParentheses", n, "Nothing changes without the parentheses around '" + r.text(inner) + "'"); if (WordingOperators.isSubtraction(n, inner)) return;
    List<int[]> gone = new ArrayList<>(); without(WordingOperators.joined(n, inner), gone); String name = "Remove unnecessary parentheses";
    for (int[] part : gone) p.fix(name, part[0], part[1], part[0] > 0 && part[1] < r.text.length() && glues(r.text.charAt(part[0] - 1), r.text.charAt(part[1])) ? " " : "");
    comments(p, name, n, gone);
  }
  /** What goes when an expression loses all parentheses that it doesn't need. Those in blocks and classes within it stay. */
  private static void without(Expression e, List<int[]> gone) {
    e.accept(new ASTVisitor() {
      @Override public boolean visit(ParenthesizedExpression n) {
        Expression inner = Code.bare(n); int kept = WordingOperators.isNeeded(n, inner) || WordingOperators.isSubtraction(n, inner) ? 1 : 0;
        if (kept == 0 || n.getExpression() != inner) { gone.add(new int[] { n.getStartPosition() + kept, inner.getStartPosition() }); gone.add(new int[] { Code.end(inner), Code.end(n) - kept }); }
        inner.accept(this); return false;
      }
      @Override public boolean visit(SwitchExpression n) { return false; }
      @Override public boolean visit(Block n) { return false; }
      @Override public boolean visit(AnonymousClassDeclaration n) { return false; }
    });
  }
  /** Whether two signs next to each other would be read as one. */
  private static boolean glues(char one, char two) { return Character.isJavaIdentifierPart(one) && Character.isJavaIdentifierPart(two) || one == two && (one == '+' || one == '-'); }
  @Override public boolean visit(LambdaExpression n) {
    if (parentheses && n.hasParentheses() && n.parameters().size() == 1 && n.parameters().get(0) instanceof VariableDeclarationFragment only && !r.on("UnnecessaryParentheses.ignoreParenthesesOnLambdaParameter")) {
      int from = n.getStartPosition(), to = r.text.indexOf(')', Code.end(only)); for (Object item : r.unit.getCommentList()) { Comment c = (Comment) item; if (to >= c.getStartPosition() && to < Code.end(c)) to = r.text.indexOf(')', Code.end(c)); }
      if (to > 0) r.add("UnnecessaryParentheses", from, to + 1, "Nothing changes without the parentheses around '" + only.getName() + "'").fix("Remove unnecessary parentheses", from, to + 1, only.getName().getIdentifier());
    }
    return true;
  }
  /** Comments of the parts that a fix takes out are kept: in front of the statement, or of the expression where that is all there is. */
  private void comments(Report.Problem p, String name, ASTNode at, List<int[]> gone) {
    StringBuilder kept = new StringBuilder(); ASTNode place = at;
    while (!isAnchor(place)) place = place.getParent();
    boolean inside = place == at || !(place instanceof Statement || place instanceof BodyDeclaration);
    for (int[] part : gone) keep(kept, r.text(part[0], part[1]), r.line(place.getStartPosition()), inside ? " " : r.line(place.getStartPosition()));
    if (!kept.isEmpty()) p.fix(name, place.getStartPosition(), place.getStartPosition(), kept.toString());
  }

  /** Adds the comments of a part of the code, each with what separates it from what comes behind it. */
  static void keep(StringBuilder kept, String part, String line, String after) { for (Matcher comment = COMMENT.matcher(part); comment.find(); ) kept.append(comment.group().stripTrailing()).append(comment.group().startsWith("//") ? line : after); }
  private static boolean isAnchor(ASTNode n) {
    ASTNode up = n.getParent(); if (up == null || n instanceof BodyDeclaration || up instanceof Annotation || up instanceof MemberValuePair || n.getLocationInParent() == LambdaExpression.BODY_PROPERTY) return true;
    if (n instanceof VariableDeclarationFragment) return up instanceof VariableDeclarationStatement s && s.fragments().get(0) != n || up instanceof FieldDeclaration f && f.fragments().get(0) != n;
    return n instanceof Statement && !(up instanceof IfStatement || Code.isLoop(up));
  }

  // ---- Operators of different strength

  @Override public boolean visit(InfixExpression n) { unclear(n); return true; }
  @Override public boolean visit(ConditionalExpression n) { unclear(n); return true; }
  @Override public boolean visit(InstanceofExpression n) { unclear(n); return true; }
  @Override public boolean visit(PatternInstanceofExpression n) { unclear(n); if (r.on("PatternVariablesCanBeReplacedWithCast")) new WordingPattern(r).report(n); return true; }
  @Override public boolean visit(Assignment n) { unclear(n); return true; }
  private void unclear(Expression n) {
    if (!order || WordingOperators.isPart(n.getParent()) || !WordingOperators.isUnclear(n)) return;
    Report.Problem p = r.add("UnclearBinaryExpression", n, "Parentheses would show which operator comes first");
    for (Map.Entry<Integer, String> one : WordingOperators.clear(n).entrySet()) p.fix("Add clarifying parentheses", one.getKey(), one.getKey(), one.getValue());
  }

  // ---- Modifiers

  private static final List<String> ORDER = List.of("public", "protected", "private", "abstract", "default", "static", "sealed", "non-sealed", "final", "transient", "volatile", "synchronized", "native", "strictfp");

  @Override public void preVisit(ASTNode n) {
    if (permits && (n instanceof AbstractTypeDeclaration || n instanceof AnonymousClassDeclaration)) { above(n instanceof AbstractTypeDeclaration t ? t.resolveBinding() : ((AnonymousClassDeclaration) n).resolveBinding()); if (n instanceof TypeDeclaration t && Modifier.isSealed(t.getModifiers())) sealed.add(t); }
    if (!modifiers) return;
    if (n instanceof BodyDeclaration b) sort(n, b.modifiers()); else if (n instanceof SingleVariableDeclaration v) sort(n, v.modifiers()); else if (n instanceof VariableDeclarationStatement s) sort(n, s.modifiers()); else if (n instanceof VariableDeclarationExpression e) sort(n, e.modifiers());
  }
  private void sort(ASTNode at, List<?> all) {
    if (all.size() < 2) return;
    boolean isVoid = at instanceof MethodDeclaration m && m.getReturnType2() instanceof PrimitiveType t && t.getPrimitiveTypeCode() == PrimitiveType.VOID;
    // What says something about the type may stand in front of everything or next to the type.
    List<ASTNode> notes = new ArrayList<>(), words = new ArrayList<>(), types = new ArrayList<>(); boolean wrong = false, closed = false; int last = -1;
    for (Object item : all) {
      if (item instanceof Modifier word) { int own = ORDER.indexOf(word.getKeyword().toString()); wrong |= own < last || closed; last = own; words.add(word); }
      else if (item instanceof Annotation note && !isVoid && isFor(note, "TYPE_USE")) { closed |= !words.isEmpty() && !anywhere; types.add(note); }
      else { wrong |= !words.isEmpty() && !anywhere; notes.add((ASTNode) item); }
    }
    if (!wrong) return;
    words.sort(java.util.Comparator.comparingInt(word -> ORDER.indexOf(word.toString())));
    int from = ((ASTNode) all.get(0)).getStartPosition(), to = Code.end((ASTNode) all.get(all.size() - 1)); String line = r.line(from), after = at instanceof BodyDeclaration ? line : " ";
    StringBuilder text = new StringBuilder(); for (int i = 1; i < all.size(); i++) keep(text, r.text(Code.end((ASTNode) all.get(i - 1)), ((ASTNode) all.get(i)).getStartPosition()), line, after);
    for (ASTNode note : notes) text.append(r.text(note)).append(after);
    words.addAll(types); for (ASTNode word : words) text.append(r.text(word)).append(' ');
    r.add("MissortedModifiers", from, to, "The usual order is '" + String.join(" ", words.stream().map(r::text).toList()) + "'").fix("Sort modifiers", from, to, text.toString().stripTrailing());
  }
  /** Whether an annotation can stand at a kind of place, by the names of ElementType. */
  static boolean isFor(Annotation a, String kind) {
    ITypeBinding type = a.resolveTypeBinding(); if (type == null) return false; boolean limited = false;
    for (IAnnotationBinding on : type.getAnnotations()) if (on.getAnnotationType() != null && on.getAnnotationType().getQualifiedName().equals("java.lang.annotation.Target")) {
      limited = true; for (IMemberValuePairBinding pair : on.getAllMemberValuePairs()) for (Object one : pair.getValue() instanceof Object[] many ? many : new Object[] { pair.getValue() }) if (one instanceof IVariableBinding v && v.getName().equals(kind)) return true;
    }
    return !limited && !kind.equals("TYPE_USE");
  }

  // ---- Diamonds, records

  @Override public boolean visit(ParameterizedType n) {
    if (!diamonds || !n.typeArguments().isEmpty() || !(n.getParent() instanceof ClassInstanceCreation)) return true;
    int from = r.text.indexOf('<', Code.end(n.getType())); int to = r.text.indexOf('>', from) + 1; if (from < 0 || to == 0) return true; ITypeBinding type = n.resolveBinding();
    Report.Problem p = r.add("DiamondCanBeReplacedWithExplicitTypeArguments", from, to, "The compiler finds the types here; they can be written out"); if (type == null || type.getTypeArguments().length == 0) return true;
    List<String> all = new ArrayList<>(); for (ITypeBinding one : type.getTypeArguments()) { String text = r.lookup().written(one, n); if (text == null) return true; all.add(text); }
    p.fix("Replace '<>' with explicit type arguments", from, to, "<" + String.join(", ", all) + ">"); return true;
  }
  @Override public boolean visit(RecordDeclaration n) { if (r.on("RecordCanBeClass")) new WordingRecord(r, n).report(); return true; }

  // ---- Enum constants, sealed classes

  /** An array that names all constants of an enum in their order. */
  @Override public boolean visit(ArrayInitializer n) {
    if (!r.on("ArrayCanBeReplacedWithEnumValues") || n.getParent() instanceof MemberValuePair || n.getParent() instanceof Annotation || !(n.resolveTypeBinding() instanceof ITypeBinding array) || !(array.getComponentType() instanceof ITypeBinding type) || !type.isEnum()) return true;
    List<IVariableBinding> all = new ArrayList<>(); for (IVariableBinding field : type.getDeclaredFields()) if (field.isEnumConstant()) all.add(field);
    if (all.size() != n.expressions().size()) return true; all.sort(java.util.Comparator.comparingInt(IVariableBinding::getVariableId));
    for (int i = 0; i < all.size(); i++) if (!(Code.variable(Code.bare((Expression) n.expressions().get(i))) instanceof IVariableBinding own) || !all.get(i).isEqualTo(own.getVariableDeclaration())) return true;
    r.add("ArrayCanBeReplacedWithEnumValues", n.getParent() instanceof ArrayCreation ? n.getParent() : n, "These are all constants of '" + type.getName() + "' in their order").fix("Replace array with " + type.getName() + ".values()", n.getParent() instanceof ArrayCreation ? n.getParent() : n, r.lookup().shortest(type, n) + ".values()");
    return true;
  }

  private final List<TypeDeclaration> sealed = new ArrayList<>(); private final Map<String, List<ITypeBinding>> below = new HashMap<>();
  /** Remembers what stands directly below each class. */
  private void above(ITypeBinding t) {
    if (t == null) return; List<ITypeBinding> up = new ArrayList<>(List.of(t.getInterfaces())); if (t.getSuperclass() != null) up.add(t.getSuperclass());
    for (ITypeBinding one : up) below.computeIfAbsent(Lookup.id(one), id -> new ArrayList<>()).add(t);
  }
  /** Whether a class with a name stands inside of a method: it must not be below a sealed class at all. */
  private static boolean isInCode(ITypeBinding t) { if (!t.isAnonymous()) for (ITypeBinding up = t; up != null; up = up.getDeclaringClass()) if (up.isLocal() || up.isAnonymous()) return true; return false; }
  @Override public void endVisit(CompilationUnit n) {
    for (TypeDeclaration t : sealed) {
      if (t.resolveBinding() == null || !(below.get(Lookup.id(t.resolveBinding())) instanceof List<ITypeBinding> found)) continue;
      Set<String> known = new HashSet<>(); TreeSet<String> all = new TreeSet<>(); for (Object item : t.permittedTypes()) { ITypeBinding one = ((Type) item).resolveBinding(); all.add(one == null || one.isRecovered() ? r.text((Type) item) : r.lookup().shortest(one, t)); if (one != null) known.add(Lookup.id(one)); }
      if (found.stream().allMatch(one -> known.contains(Lookup.id(one))) || found.stream().anyMatch(WordingChecks::isInCode)) continue; Report.Problem p = r.add("FillPermitsList", t.getName(), "Not every subclass in this file stands behind 'permits'");
      // An anonymous class can't be named there.
      if (found.stream().anyMatch(ITypeBinding::isAnonymous)) continue; for (ITypeBinding one : found) all.add(r.lookup().shortest(one, t)); String text = String.join(", ", all), fix = "Add missing subclasses to the permits clause"; List<?> old = t.permittedTypes();
      if (!old.isEmpty()) { p.fix(fix, ((ASTNode) old.get(0)).getStartPosition(), Code.end((ASTNode) old.get(old.size() - 1)), text); continue; }
      ASTNode last = t.getName(); for (Object item : t.typeParameters()) last = (ASTNode) item; int at = last == t.getName() ? Code.end(last) : r.text.indexOf('>', Code.end(last)) + 1; if (t.getSuperclassType() != null) at = Code.end(t.getSuperclassType()); for (Object item : t.superInterfaceTypes()) at = Code.end((ASTNode) item);
      p.fix(fix, at, at, " permits " + text);
    }
  }

  // ---- Annotations

  @Override public boolean visit(MarkerAnnotation n) { simpler(n); return true; }
  @Override public boolean visit(NormalAnnotation n) { simpler(n); return true; }
  @Override public boolean visit(SingleMemberAnnotation n) {
    ITypeBinding type = n.resolveTypeBinding();
    if (r.on("SingleElementAnnotation") && type != null) for (IMethodBinding m : type.getDeclaredMethods()) if (m.getName().equals("value")) r.add("SingleElementAnnotation", n.getValue(), "The name of the only element, 'value', is left out").fix("Add 'value='", n.getValue().getStartPosition(), n.getValue().getStartPosition(), "value = ");
    simpler(n); return true;
  }
  private void simpler(Annotation n) {
    if (!simple || n.resolveTypeBinding() == null || n.resolveTypeBinding().isRecovered()) return; String why = wordy(n); if (why == null) return;
    List<int[]> gone = new ArrayList<>(); spare(n, gone); StringBuilder kept = new StringBuilder(); int from = n.getStartPosition(); String line = r.line(from), after = n.getParent() instanceof BodyDeclaration ? line : " "; for (int[] part : gone) keep(kept, r.text(part[0], part[1]), line, after);
    Report.Problem p = r.add("SimplifiableAnnotation", n, why); for (int[] part : gone) p.fix("Simplify annotation", part[0], part[1], ""); if (!kept.isEmpty()) p.fix("Simplify annotation", from, from, kept.toString());
  }
  /** What an annotation has too much of, or null. */
  private String wordy(Annotation n) {
    if (Character.isWhitespace(r.text.charAt(n.getStartPosition() + 1)) || !(n instanceof MarkerAnnotation) && Character.isWhitespace(r.text.charAt(opening(n) - 1))) return "No white space is needed around the name";
    if (n instanceof NormalAnnotation a && a.values().isEmpty()) return "Nothing stands between the parentheses"; if (named(n) != null) return "The name 'value' can be left out";
    return given(n).stream().anyMatch(WordingChecks::isWrapped) ? "A single value needs no braces" : null;
  }
  /** Marks all that an annotation doesn't need, and what the annotations don't need that are its values. */
  private void spare(Annotation n, List<int[]> gone) {
    int name = n.getTypeName().getStartPosition(), end = Code.end(n.getTypeName()); if (name > n.getStartPosition() + 1) gone.add(new int[] { n.getStartPosition() + 1, name }); if (n instanceof MarkerAnnotation) return;
    if (given(n).isEmpty()) { gone.add(new int[] { end, Code.end(n) }); return; } int open = opening(n); if (Character.isWhitespace(r.text.charAt(open - 1))) gone.add(new int[] { end, open });
    if (named(n) instanceof MemberValuePair pair) gone.add(new int[] { pair.getStartPosition(), pair.getValue().getStartPosition() });
    for (Expression value : given(n)) if (value instanceof Annotation a) spare(a, gone); else if (isWrapped(value)) { ASTNode only = (ASTNode) ((ArrayInitializer) value).expressions().get(0); gone.add(new int[] { value.getStartPosition(), only.getStartPosition() }); gone.add(new int[] { Code.end(only), Code.end(value) }); }
  }
  private static List<Expression> given(Annotation n) { List<Expression> all = new ArrayList<>(); if (n instanceof SingleMemberAnnotation s) all.add(s.getValue()); else if (n instanceof NormalAnnotation a) for (Object item : a.values()) all.add(((MemberValuePair) item).getValue()); return all; }
  /** The only pair of an annotation, when its name can be left out. */
  private static MemberValuePair named(Annotation n) { return n instanceof NormalAnnotation a && a.values().size() == 1 && a.values().get(0) instanceof MemberValuePair pair && pair.getName().getIdentifier().equals("value") ? pair : null; }
  private static boolean isWrapped(Expression value) { return value instanceof ArrayInitializer array && array.expressions().size() == 1; }
  /** Where the parentheses of an annotation open: behind its name and the comments there. */
  private int opening(Annotation n) { return next(r.text, Code.end(n.getTypeName())); }
  /** The next place that is no white space and no comment. */
  static int next(String text, int at) { for (Matcher gap = GAP.matcher(text).region(at, text.length()); gap.lookingAt(); gap.region(at, text.length())) at = gap.end(); return at; }
  private static final Pattern GAP = Pattern.compile("\\s+|" + COMMENT.pattern());
}
