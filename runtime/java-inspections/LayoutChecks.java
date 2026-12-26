import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Inspections about statements, blocks, lambdas and declarations that can be written another way. */
final class LayoutChecks extends ASTVisitor {
  private final Report r; private final LayoutHelp h; private final LayoutLambdas lambdas; private final LayoutConditions conditions; private final LayoutVariables variables; private final LayoutOptionals optionals; private final LayoutReturns returns; private final LayoutOptionalChains chains; private final LayoutFuse fuse; private final LayoutStreams streams;
  LayoutChecks(Report report) { r = report; h = new LayoutHelp(r); lambdas = new LayoutLambdas(h); conditions = new LayoutConditions(h); variables = new LayoutVariables(h); optionals = new LayoutOptionals(h); returns = new LayoutReturns(h); chains = new LayoutOptionalChains(h); fuse = new LayoutFuse(h); streams = new LayoutStreams(h); }
  @Override public boolean visit(CompilationUnit n) { new LayoutFields(h).check(n); return true; }
  @Override public boolean visit(ReturnStatement n) { returns.check(n); return true; }
  @Override public boolean visit(MethodInvocation n) { if (r.on("OptionalToIf")) chains.check(n); if (r.on("FuseStreamOperations")) fuse.check(n); if (r.on("StreamToLoop")) streams.check(n); return true; }
  @Override public boolean visit(ConditionalExpression n) { optionals.nullable(n); optionals.present(n); return true; }

  @Override public boolean visit(IfStatement n) {
    conditions.simplify(n); optionals.present(n); Statement yes = n.getThenStatement(), no = n.getElseStatement(); if (no == null) { branch(n, n.getStartPosition(), "if", yes, h.end(yes)); return true; }
    branch(n, n.getStartPosition(), "if", yes, h.end(yes)); branch(n, h.find("else", Code.end(yes)), "else", no, h.end(no)); return true;
  }
  @Override public boolean visit(ForStatement n) { branch(n, n.getStartPosition(), "for", n.getBody(), h.end(n)); variables(n); return true; }
  @Override public boolean visit(EnhancedForStatement n) { branch(n, n.getStartPosition(), "for", n.getBody(), h.end(n)); return true; }
  @Override public boolean visit(WhileStatement n) { branch(n, n.getStartPosition(), "while", n.getBody(), h.end(n)); return true; }
  @Override public boolean visit(DoStatement n) { branch(n, n.getStartPosition(), "do", n.getBody(), h.end(n)); return true; }

  /** The part of a statement from one of its words to the end of what the word governs. */
  private void branch(Statement whole, int from, String word, Statement body, int to) { if (body instanceof Block b) braces(whole, from, word, b, to); else bare(whole, from, word, body, to); }
  /** An "else" that would belong to another "if" without the braces. */
  private static boolean dangles(Statement s) { return s instanceof IfStatement i ? i.getElseStatement() == null || dangles(i.getElseStatement()) : s instanceof LabeledStatement l ? dangles(l.getBody()) : s instanceof ForStatement || s instanceof EnhancedForStatement || s instanceof WhileStatement ? dangles(Code.loopBody(s)) : false; }

  private void braces(Statement whole, int from, String word, Block body, int to) {
    if (!r.on("SingleStatementInBlock") || body.statements().size() != 1) return; Statement one = (Statement) body.statements().get(0); if (one instanceof VariableDeclarationStatement || one instanceof TypeDeclarationStatement || one.getNodeType() == ASTNode.RECORD_DECLARATION) return;
    if (word.equals("if") && whole instanceof IfStatement i && i.getElseStatement() != null && dangles(one)) return; int end = h.end(one), start = one.getStartPosition(); String message = "The block of '" + word + "' has only one statement";
    if (h.breaks(start, end)) { unwrap(r.add("SingleStatementInBlock", from, start, message), whole, word, body, one, to); unwrap(r.add("SingleStatementInBlock", end, to, message), whole, word, body, one, to); }
    else unwrap(r.add("SingleStatementInBlock", from, to, message), whole, word, body, one, to);
  }
  private void unwrap(Report.Problem p, Statement whole, String word, Block body, Statement one, int to) {
    String name = "Remove braces from '" + word + "' statement", in = h.indent(whole); int from = body.getStartPosition(), end = word.equals("do") ? h.find("while", Code.end(body)) : Math.max(to, Code.end(body)), stop = h.end(one); h.before(p, name, whole, h.lost(from, end, one.getStartPosition(), stop));
    // What follows in the same line goes to the next one, where "else" and what a comment would swallow need it.
    boolean isElse = word.equals("if") && whole instanceof IfStatement i && i.getElseStatement() != null, open = h.isOpen(stop); int next = end; if (isElse || word.equals("do") || open) while (next < r.text.length() && (Character.isWhitespace(r.text.charAt(next)) && (isElse || r.text.charAt(next) != '\n' && r.text.charAt(next) != '\r'))) next++;
    String after = isElse || open && !h.endsLine(end) ? h.end + in : word.equals("do") ? " " : ""; p.fix(name, from, next, h.moved(one.getStartPosition(), stop, in) + after);
  }

  private void bare(Statement whole, int from, String word, Statement body, int to) {
    if (!r.on("ControlFlowStatementWithoutBraces")) return; int end = h.end(body), start = body.getStartPosition(); String message = "The code of '" + word + "' has no braces";
    if ((body instanceof IfStatement || Code.isLoop(body)) && h.breaks(start, end)) { wrap(r.add("ControlFlowStatementWithoutBraces", from, start, message), whole, word, body); if (to > end) wrap(r.add("ControlFlowStatementWithoutBraces", end, to, message), whole, word, body); }
    else wrap(r.add("ControlFlowStatementWithoutBraces", from, to, message), whole, word, body);
  }
  private void wrap(Report.Problem p, Statement whole, String word, Statement body) {
    int start = body.getStartPosition(), end = h.end(body), first = start; boolean own = h.startsLine(start); String in = h.indent(whole), code = own ? r.text(start, end) : h.moved(start, end, in + h.step());
    if (own) { while (first > 0 && Character.isWhitespace(r.text.charAt(first - 1))) first--; if (h.isOpen(first)) first = start; } String deeper = own ? h.indent(start) : in + h.step();
    int next = end; if (whole instanceof IfStatement i && i.getThenStatement() == body && i.getElseStatement() != null) { int other = h.find("else", end); if (h.isBlank(end, other)) next = other; }
    p.fix("Add braces to '" + word + "' statement", first, next, (first < start ? " " : "") + "{" + h.end + deeper + code + h.end + in + "}" + (next > end ? " " : ""));
  }

  @Override public boolean visit(Block n) { if (r.on("UnnecessaryBlockStatement")) alone(n); return true; }
  /** Braces that hold nothing together. */
  private void alone(Block n) {
    boolean inSwitch = n.getParent() instanceof SwitchStatement || n.getParent() instanceof SwitchExpression; if (!inSwitch && !(n.getParent() instanceof Block)) return; List<?> all = inSwitch ? n.getParent() instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) n.getParent()).statements() : ((Block) n.getParent()).statements(); int at = all.indexOf(n);
    if (inSwitch && (at == 0 || all.get(at - 1) instanceof SwitchCase c && c.isSwitchLabeledRule() || r.on("UnnecessaryBlockStatement.ignoreSwitchBranches") && all.get(at - 1) instanceof SwitchCase)) return;
    Set<String> own = new HashSet<>(); for (Object item : n.statements()) if (item instanceof VariableDeclarationStatement d) for (Object f : d.fragments()) own.add(((VariableDeclaration) f).getName().getIdentifier()); List<?> later = all.subList(at + 1, all.size());
    // Where the code around it means a field with that name the braces keep the two apart.
    if (!own.isEmpty()) for (Object item : all.subList(0, at)) if (isNamed((ASTNode) item, own, n)) return;
    boolean[] state = { false, false }; Set<String> names = new HashSet<>(own); for (Object item : n.statements()) if (item instanceof TypeDeclarationStatement t) names.add(t.getDeclaration().getName().getIdentifier()); else for (IVariableBinding v : Intentions.binds(item instanceof IfStatement i && i.getElseStatement() == null && Code.leaves(i.getThenStatement()) ? i.getExpression() : item instanceof WhileStatement w ? w.getExpression() : null)) names.add(v.getName());
    if (!names.isEmpty()) for (Object item : later) ((ASTNode) item).accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName x) {
        if (!names.contains(x.getIdentifier())) return false; ASTNode up = x.getParent(); boolean local = x.isDeclaration() && up instanceof VariableDeclarationFragment && (up.getParent() instanceof VariableDeclarationStatement || up.getParent() instanceof VariableDeclarationExpression), field = !x.isDeclaration() && x.resolveBinding() instanceof IVariableBinding v && v.isField() && isOwn(v, x);
        state[0] |= own.contains(x.getIdentifier()) && (local || field); state[1] |= field || x.resolveBinding() instanceof ITypeBinding t && t.isLocal() || x.isDeclaration() && x.resolveBinding() instanceof IVariableBinding v && !v.isField() && Code.around(x, AbstractTypeDeclaration.class) == Code.around(n, AbstractTypeDeclaration.class) && Code.around(x, AnonymousClassDeclaration.class) == Code.around(n, AnonymousClassDeclaration.class); return false;
      }
    });
    if (state[0]) return; Report.Problem p = r.add("UnnecessaryBlockStatement", n.getStartPosition(), n.getStartPosition() + 1, "The braces around these statements aren't needed"); if (state[1]) return;
    int from = n.getStartPosition() + 1, to = Code.end(n) - 1; while (from < to && Character.isWhitespace(r.text.charAt(from))) from++; while (to > from && Character.isWhitespace(r.text.charAt(to - 1))) to--;
    int start = n.getStartPosition(), end = Code.end(n); if (from == to && h.startsLine(start) && h.endsLine(end)) { while (start > 0 && Character.isWhitespace(r.text.charAt(start - 1)) && r.text.charAt(start - 1) != '\n') start--; if (end < r.text.length()) end = Math.min(r.text.length(), r.text.indexOf('\n', end) < 0 ? r.text.length() : r.text.indexOf('\n', end) + 1); }
    p.fix("Unwrap block", start, end, h.moved(from, to, h.indent(n)) + (h.isOpen(to) && !h.endsLine(end) ? h.line(n) : ""));
  }

  private static boolean isNamed(ASTNode code, Set<String> names, ASTNode at) { boolean[] found = { false }; code.accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { found[0] |= names.contains(x.getIdentifier()) && !x.isDeclaration() && x.resolveBinding() instanceof IVariableBinding v && v.isField() && isOwn(v, at); return false; } }); return found[0]; }
  /** A field that the code at a place reaches by its short name. */
  private static boolean isOwn(IVariableBinding v, ASTNode at) { for (ASTNode up = at; up != null; up = up.getParent()) { ITypeBinding t = up instanceof AbstractTypeDeclaration d ? d.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; if (t != null && v.getDeclaringClass() != null && LayoutTypes.isBelow(t, v.getDeclaringClass())) return true; } return false; }

  @Override public boolean visit(SwitchCase n) {
    if (!r.on("SwitchLabeledRuleCanBeCodeBlock") || !n.isSwitchLabeledRule()) return true; List<?> all = n.getParent() instanceof SwitchStatement s ? s.statements() : ((SwitchExpression) n.getParent()).statements(); int at = all.indexOf(n) + 1; if (at == all.size() || all.get(at) instanceof Block || all.get(at) instanceof SwitchCase) return true;
    Statement body = (Statement) all.get(at); Expression e = body instanceof YieldStatement y ? y.getExpression() : body instanceof ThrowStatement t ? t.getExpression() : Code.expression(body); if (e == null) return true; boolean value = n.getParent() instanceof SwitchExpression && !(body instanceof ThrowStatement); String in = h.indent(n); int end = h.find(";", Code.end(e)) + 1;
    r.add("SwitchLabeledRuleCanBeCodeBlock", n.getStartPosition(), end, "The code of the rule can stand in a block").fix(value ? "Wrap labeled rule's result expression with code block" : "Wrap labeled rule's statement with code block", body.getStartPosition(), end, h.block((value ? "yield " : "") + h.moved(body.getStartPosition(), end, in + h.step()), in)); return true;
  }

  @Override public boolean visit(ArrayInitializer n) {
    if (!r.on("ArrayCreationWithoutNewKeyword") || n.getParent() instanceof ArrayCreation || n.resolveTypeBinding() == null || !n.resolveTypeBinding().isArray() || n.getParent() instanceof ArrayInitializer a && (a.resolveTypeBinding() == null || a.resolveTypeBinding().getDimensions() < 2)) return true; ASTNode up = n.getParent(); while (up instanceof ArrayInitializer) up = up.getParent(); if (up instanceof Annotation || up instanceof MemberValuePair || up instanceof AnnotationTypeMemberDeclaration) return true;
    ITypeBinding t = n.resolveTypeBinding(), element = t.getElementType().getErasure(); String brackets = "[]".repeat(t.getDimensions()), full = element.isPrimitive() || element.isLocal() ? element.getName() : element.getQualifiedName(); if (full.isEmpty()) return true;
    r.add("ArrayCreationWithoutNewKeyword", n, "The array is made without 'new'").fix("Add 'new " + full + brackets + "'", n.getStartPosition(), n.getStartPosition(), "new " + written(up, element) + brackets); return true;
  }
  /** The element type of an array as its declaration writes it, without type arguments. */
  private String written(ASTNode around, ITypeBinding element) {
    while (around != null && !(around instanceof VariableDeclarationStatement) && !(around instanceof FieldDeclaration) && !(around instanceof VariableDeclarationExpression) && !(around instanceof ArrayCreation)) around = around.getParent();
    Type type = around instanceof VariableDeclarationStatement s ? s.getType() : around instanceof FieldDeclaration f ? f.getType() : around instanceof VariableDeclarationExpression e ? e.getType() : around instanceof ArrayCreation a ? a.getType() : null; if (type instanceof ArrayType a) type = a.getElementType(); if (type instanceof ParameterizedType p) type = p.getType();
    return type != null && type.resolveBinding() != null && !type.resolveBinding().isTypeVariable() && type.resolveBinding().getErasure().isEqualTo(element) && type instanceof SimpleType s && s.getName().isSimpleName() && s.annotations().isEmpty() ? r.text(type) : LayoutTypes.text(element, around == null ? r.unit : around);
  }

  @Override public boolean visit(LambdaExpression n) { lambdas.check(n); return true; }
  @Override public boolean visit(ExpressionMethodReference n) { lambdas.check(n); return true; }
  @Override public boolean visit(TypeMethodReference n) { lambdas.check(n); return true; }
  @Override public boolean visit(SuperMethodReference n) { lambdas.check(n); return true; }
  @Override public boolean visit(CreationReference n) { lambdas.check(n); return true; }

  @Override public boolean visit(TryStatement n) { if (r.on("TryStatementWithMultipleResources")) resources(n); return true; }
  private void resources(TryStatement n) {
    List<?> all = n.resources(); if (all.size() < 2) return; int open = h.find("(", n.getStartPosition() + 3), close = h.find(")", h.end(Code.end((ASTNode) all.get(all.size() - 1)))) + 1; Block body = n.getBody(); String in = h.indent(n), code = null, message = "This 'try' has " + all.size() + " resources", name = "Split 'try' statement with multiple resources";
    int from = body.getStartPosition() + 1, to = Code.end(body) - 1; while (from < to && Character.isWhitespace(r.text.charAt(from))) from++; while (to > from && Character.isWhitespace(r.text.charAt(to - 1))) to--; int[] kept = new int[all.size() * 2 + 2]; kept[0] = body.getStartPosition(); kept[1] = Code.end(n);
    for (int i = all.size() - 1; i >= 0; i--) { ASTNode one = (ASTNode) all.get(i); kept[i * 2 + 2] = one.getStartPosition(); kept[i * 2 + 3] = Code.end(one); String level = in + h.step().repeat(i); code = "try (" + r.text(one) + ") " + h.block(code == null ? h.moved(from, to, level + h.step()) : code, level); }
    for (int[] place : new int[][] { { n.getStartPosition(), n.getStartPosition() + 3 }, { open, close } }) { Report.Problem p = r.add("TryStatementWithMultipleResources", place[0], place[1], message); h.before(p, name, n, h.lost(n.getStartPosition(), Code.end(n), kept)); p.fix(name, n.getStartPosition(), Code.end(body), code); }
  }

  @Override public boolean visit(CatchClause n) {
    if (!r.on("MultiCatchCanBeSplit") || !(n.getException().getType() instanceof UnionType types)) return true; SingleVariableDeclaration v = n.getException(); int from = types.getStartPosition(), to = Code.end(types); String head = r.text(Code.end(n) - n.getLength(), from), tail = r.text(to, Code.end(n)); List<String> parts = new ArrayList<>();
    StringBuilder words = new StringBuilder(); for (Comment c : h.comments(from, to)) words.append(r.text(c)).append(c.isLineComment() ? h.line(n) : " ");
    for (Object item : types.types()) { Type type = (Type) item; ITypeBinding t = type.resolveBinding(); parts.add(head + words + (type instanceof SimpleType s && s.getName().isQualifiedName() && t != null && !t.isMember() && s.annotations().isEmpty() ? "~" + t.getQualifiedName() : r.text(type)) + tail); }
    String all = String.join(" ", parts), message = "The types of this 'catch' can have sections of their own"; r.add("MultiCatchCanBeSplit", n.getStartPosition(), n.getStartPosition() + 5, message).fix("Split multi-catch into separate 'catch' blocks", n, all); r.add("MultiCatchCanBeSplit", v, message).fix("Split multi-catch into separate 'catch' blocks", n, all); return true;
  }

  private static final String SPLIT = "Split into separate declarations";
  @Override public boolean visit(FieldDeclaration n) {
    List<?> all = n.fragments(); if (all.size() < 2 || !r.on("MultipleVariablesInDeclaration")) return true; boolean isQuiet = onlyDimensions(all);
    for (int i = 0; i < all.size(); i++) { VariableDeclaration v = (VariableDeclaration) all.get(i); Report.Problem p = r.add("MultipleVariablesInDeclaration", h.start(i == 0 ? n : v), i == all.size() - 1 ? h.end(n) : h.end(v), "One declaration has " + all.size() + " variables"); if (isQuiet) p.offered(); split(p, n, n.modifiers(), n.getType(), all); } return true;
  }
  @Override public boolean visit(VariableDeclarationStatement n) {
    variables.join(n); if (n.fragments().size() > 1 && r.on("MultipleVariablesInDeclaration")) { Report.Problem p = r.add("MultipleVariablesInDeclaration", n.getStartPosition(), h.end(n), "One declaration has " + n.fragments().size() + " variables"); if (onlyDimensions(n.fragments())) p.offered(); split(p, n, n.modifiers(), n.getType(), n.fragments()); }
    return true;
  }
  private boolean onlyDimensions(List<?> all) { return r.on("MultipleVariablesInDeclaration.onlyWarnArrayDimensions") && all.stream().map(v -> ((VariableDeclaration) v).getExtraDimensions()).distinct().count() == 1; }
  private void split(Report.Problem p, ASTNode n, List<?> modifiers, Type type, List<?> all) {
    String line = h.line(n);
    for (int i = 0; i < all.size(); i++) {
      VariableDeclaration v = (VariableDeclaration) all.get(i); String head = h.head(modifiers, type, v) + " "; if (i == 0) { if (!v.extraDimensions().isEmpty()) p.fix(SPLIT, type.getStartPosition(), Code.end(v), r.text(type) + h.head(List.of(), type, v).substring(r.text(type).length()) + " " + h.declared(v)); continue; }
      int comma = h.find(",", Code.end((ASTNode) all.get(i - 1))), start = v.getStartPosition(); boolean plain = h.isBlank(comma + 1, start); if (plain) p.fix(SPLIT, comma, Code.end(v), ";" + line + head + h.declared(v)); else { p.fix(SPLIT, comma, comma + 1, ";"); for (Comment c : h.comments(comma, start)) { int from = h.lineStart(c.getStartPosition()); if (from > comma && h.isBlank(from, c.getStartPosition())) p.fix(SPLIT, from, c.getStartPosition(), h.indent(n)); } int from = start; while (Character.isWhitespace(r.text.charAt(from - 1))) from--; p.fix(SPLIT, from, Code.end(v), line + head + h.declared(v)); }
    }
  }
  /** The variables of a loop: those that aren't needed there are declared in front of it. */
  private void variables(ForStatement n) {
    if (!r.on("MultipleVariablesInDeclaration") || n.initializers().size() != 1 || !(n.initializers().get(0) instanceof VariableDeclarationExpression d) || d.fragments().size() < 2) return; List<?> all = d.fragments(); int end = h.find(";", Code.end(d)) + 1;
    Report.Problem p = r.add("MultipleVariablesInDeclaration", d.getStartPosition(), end, "One declaration has " + all.size() + " variables"); if (r.on("MultipleVariablesInDeclaration.ignoreForLoopDeclarations") || onlyDimensions(all)) p.offered(); if (!h.comments(d.getStartPosition(), end).isEmpty()) return;
    // One that needs another of them has to come last.
    boolean leans = false; for (int i = 1; i < all.size(); i++) for (int k = 0; k < i; k++) leans |= !Code.uses((ASTNode) all.get(i), Code.variable(((VariableDeclaration) all.get(k)).getName())).isEmpty(); int stays = leans ? all.size() - 1 : 0; List<String> before = new ArrayList<>(); String own = "";
    for (int i = 0; i < all.size(); i++) { VariableDeclaration v = (VariableDeclaration) all.get(i); String code = h.head(d.modifiers(), d.getType(), v) + " " + h.declared(v); if (i == stays) own = code; else before.add(code + ";"); }
    ASTNode whole = n; while (whole.getParent() instanceof LabeledStatement l) whole = l; ASTNode up = whole.getParent(); boolean isTwice = all.stream().anyMatch(x -> isTwice((VariableDeclaration) x, n));
    if (!isTwice && (up instanceof Block || up instanceof SwitchStatement || up instanceof SwitchExpression)) { p.fix(SPLIT, whole.getStartPosition(), whole.getStartPosition(), String.join(h.line(whole), before) + h.line(whole)); p.fix(SPLIT, d, own); return; }
    String in = h.indent(whole), deeper = in + h.step(), loop = r.text(whole.getStartPosition(), d.getStartPosition()) + own + r.text(Code.end(d), Code.end(n)); p.fix(SPLIT, n, "{" + h.end + deeper + String.join(h.end + deeper, before) + h.end + deeper + Intentions.moved(loop, in, deeper) + h.end + in + "}");
  }

  /** Whether the code around a loop has another variable with the name of one of the loop. */
  private static boolean isTwice(VariableDeclaration v, ForStatement n) {
    ASTNode around = n; while (!(around instanceof BodyDeclaration || around instanceof LambdaExpression)) around = around.getParent(); boolean[] found = { false };
    around.accept(new ASTVisitor() { @Override public void preVisit(ASTNode x) { found[0] |= x != v && x instanceof VariableDeclaration o && o.getName().getIdentifier().equals(v.getName().getIdentifier()); } }); return found[0];
  }

  @Override public boolean visit(Assignment n) {
    if (r.on("ReplaceAssignmentWithOperatorAssignment")) shorter(n); return true;
  }
  private void shorter(Assignment n) {
    if (n.getOperator() != Assignment.Operator.ASSIGN) return; Expression to = n.getLeftHandSide(), value = Code.bare(n.getRightHandSide()); ITypeBinding type = Code.type(to); if (value instanceof CastExpression c && type != null && c.getType().resolveBinding() != null && c.getType().resolveBinding().isEqualTo(type)) value = Code.bare(c.getExpression());
    if (!(value instanceof InfixExpression e)) return; InfixExpression.Operator sign = e.getOperator(); boolean lazy = sign == InfixExpression.Operator.CONDITIONAL_AND || sign == InfixExpression.Operator.CONDITIONAL_OR; if (sign == InfixExpression.Operator.EQUALS || sign == InfixExpression.Operator.NOT_EQUALS || Intentions.rank(sign) == 10) return;
    if (lazy && r.on("ReplaceAssignmentWithOperatorAssignment.ignoreLazyOperators") || (sign == InfixExpression.Operator.XOR || sign == InfixExpression.Operator.REMAINDER) && r.on("ReplaceAssignmentWithOperatorAssignment.ignoreObscureOperators")) return;
    List<Expression> all = Common.operands(e); if (all.size() > 2 && !(lazy || (sign == InfixExpression.Operator.PLUS || sign == InfixExpression.Operator.TIMES || sign == InfixExpression.Operator.AND || sign == InfixExpression.Operator.OR || sign == InfixExpression.Operator.XOR) && isExact(Code.type(e)))) return; if (!LayoutHelp.same(to, all.get(0))) return;
    // && and || have no assignment of their own: & and | do the same to the variable.
    String own = lazy ? sign.toString().substring(1) : sign.toString(), code = own + "="; int from = all.get(1).getStartPosition(), end = Code.end(e);
    Report.Problem p = r.add("ReplaceAssignmentWithOperatorAssignment", n, "The value is computed from the variable itself: '" + code + "' says it shorter"); String name = "Replace '=' with '" + code + "'"; h.before(p, name, LayoutHelp.anchor(n), h.lost(n.getStartPosition(), Code.end(n), to.getStartPosition(), Code.end(to), from, end)); p.fix(name, n, r.text(to) + " " + code + " " + r.text(from, end));
  }
  /** Whole numbers and truth values: the order in which they are added doesn't matter. */
  private static boolean isExact(ITypeBinding t) { return t != null && (Code.isWhole(t) || Code.isPrimitive(t, "boolean") || Code.isBox(t) && !Code.is(t, "java.lang.Double", "java.lang.Float")); }
}
